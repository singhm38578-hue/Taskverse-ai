import { onAuthStateChanged } from 'firebase/auth';
import {
  Timestamp,
  Unsubscribe,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AuditLogEntry,
  BoardColumnStatus,
  ChatMessage,
  HumanMember,
  PageRoute,
  Project,
  ReviewRecord,
  TaskItem,
  TaskPriority,
  TaskStatus,
  Workspace,
  WorkspaceInvitation,
  WorkspaceNotification,
  WorkspaceRole,
} from '../types';
import { appCheck, auth, db } from './firebase';

const MAX_QUERY = 100;

export type CloudErrorKind =
  | 'permission_denied'
  | 'offline'
  | 'unauthenticated'
  | 'duplicate'
  | 'validation'
  | 'unknown';

export interface CloudErrorInfo {
  kind: CloudErrorKind;
  code?: string;
  message: string;
  raw: string;
  authUidMatches?: boolean;
  appCheckInitialized?: boolean;
}

export interface ClassifyErrorContext {
  expectedUid?: string;
  authUid?: string | null;
  appCheckInitialized?: boolean;
}

export function classifyFirestoreError(
  err: unknown,
  ctx?: ClassifyErrorContext
): CloudErrorInfo {
  const raw = err instanceof Error ? err.message : String(err);
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : undefined;
  const lower = `${code || ''} ${raw}`.toLowerCase();

  const resolvedAuthUid =
    ctx && 'authUid' in ctx ? ctx.authUid : auth.currentUser?.uid ?? null;
  const resolvedAppCheck =
    ctx && typeof ctx.appCheckInitialized === 'boolean'
      ? ctx.appCheckInitialized
      : Boolean(appCheck);
  const authUidMatches = ctx?.expectedUid
    ? resolvedAuthUid === ctx.expectedUid
    : resolvedAuthUid !== null;

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    if (ctx?.expectedUid && resolvedAuthUid !== ctx.expectedUid) {
      return {
        kind: 'unauthenticated',
        code: code || 'permission-denied',
        message:
          'Firebase Auth session is not ready or does not match the active account. Please wait a moment or sign in again.',
        raw: raw.slice(0, 240),
        authUidMatches: false,
        appCheckInitialized: resolvedAppCheck,
      };
    }
    const appCheckHint = resolvedAppCheck
      ? ''
      : ' Also check Firebase Console → App Check → Cloud Firestore enforcement (App Check is not initialized because VITE_FIREBASE_APP_CHECK_SITE_KEY is unset).';
    return {
      kind: 'permission_denied',
      code: code || 'permission-denied',
      message:
        `Firestore denied this operation. Confirm that the latest firestore.rules are published in Firebase Console (project taskverse-ai-118c5 → Firestore Database → Rules) and that your signed-in account has the required workspace role.${appCheckHint}`,
      raw: raw.slice(0, 240),
      authUidMatches,
      appCheckInitialized: resolvedAppCheck,
    };
  }
  if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
    return {
      kind: 'offline',
      code: code || 'unavailable',
      message: 'Cloud Firestore is temporarily unreachable. Check your internet connection and retry.',
      raw: raw.slice(0, 240),
    };
  }
  if (lower.includes('unauthenticated') || lower.includes('authentication required')) {
    return {
      kind: 'unauthenticated',
      code: code || 'unauthenticated',
      message: 'Sign in with Firebase Auth to access cloud workspace data.',
      raw: raw.slice(0, 240),
    };
  }
  if (lower.includes('already exists') || lower.includes('already-exists')) {
    return {
      kind: 'duplicate',
      code: code || 'already-exists',
      message: 'A matching record already exists in this workspace.',
      raw: raw.slice(0, 240),
    };
  }
  return {
    kind: 'unknown',
    code,
    message: raw.slice(0, 200) || 'Unexpected Firestore error.',
    raw: raw.slice(0, 240),
  };
}

export function sanitizeDocId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  return cleaned || `${fallbackPrefix}-${Date.now().toString(36)}`;
}

export function deterministicMemberId(workspaceId: string, userId: string): string {
  return `${sanitizeDocId(workspaceId, 'ws')}_${sanitizeDocId(userId, 'usr')}`.slice(0, 128);
}

/**
 * Deterministic email slug hash (FNV-1a 64-bit hex) so duplicate invitations
 * for the same normalized email in the same workspace resolve to the exact same doc ID.
 */
export function deterministicInviteId(workspaceId: string, email: string): string {
  const norm = String(email || '').trim().toLowerCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const hash = `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
  return `inv_${sanitizeDocId(workspaceId, 'ws').slice(0, 48)}_${hash}`;
}

export function clampStr(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

export function normalizeCloudRole(role: unknown): 'Owner' | 'Admin' | 'Manager' | 'Member' {
  if (role === 'Owner' || role === 'Admin' || role === 'Manager' || role === 'Member') {
    return role;
  }
  if (role === 'Reviewer') return 'Manager';
  return 'Member';
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function requireAuthUser() {
  const u = auth.currentUser;
  if (!u) {
    throw new Error('Authentication required before accessing Cloud Firestore.');
  }
  return u;
}

// ---------------------------------------------------------------------------
// Document Mappers (Firestore -> existing UI types)
// ---------------------------------------------------------------------------
function mapWorkspace(id: string, d: Record<string, unknown>): Workspace {
  const planRaw = String(d.plan || 'Free Demo Plan');
  const plan: Workspace['plan'] =
    planRaw === 'Growth Plan' || planRaw === 'Enterprise' ? planRaw : 'Free Demo Plan';
  return {
    id,
    name: clampStr(d.name, 100) || 'Untitled Workspace',
    industry: clampStr(d.industry, 80) || 'General',
    description: clampStr(d.description, 400),
    ownerId: clampStr(d.ownerId, 128) || undefined,
    ownerEmail: clampStr(d.ownerEmail, 160),
    plan,
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
    agentLimit: typeof d.agentLimit === 'number' ? d.agentLimit : 8,
    demoCreditsTotal: typeof d.demoCreditsTotal === 'number' ? d.demoCreditsTotal : 100,
    demoCreditsUsed: typeof d.demoCreditsUsed === 'number' ? d.demoCreditsUsed : 0,
    liveCreditsTotal: typeof d.liveCreditsTotal === 'number' ? d.liveCreditsTotal : 0,
    liveCreditsUsed: typeof d.liveCreditsUsed === 'number' ? d.liveCreditsUsed : 0,
    dailyAiRunLimit: typeof d.dailyAiRunLimit === 'number' ? d.dailyAiRunLimit : 25,
  };
}

function mapMember(id: string, d: Record<string, unknown>): HumanMember {
  return {
    id: clampStr(d.userId, 128) || id,
    workspaceId: clampStr(d.workspaceId, 80),
    name: clampStr(d.displayName, 80) || 'Member',
    email: clampStr(d.email, 160),
    role: normalizeCloudRole(d.role),
    title: clampStr(d.title, 80) || normalizeCloudRole(d.role),
    status: d.status === 'Active' ? 'Active' : 'Invited',
    canApproveExternal: Boolean(d.canApproveExternal ?? (d.role === 'Owner' || d.role === 'Admin')),
    joinedAt: toIsoString(d.joinedAt),
  };
}

function mapProject(id: string, d: Record<string, unknown>): Project {
  const statusRaw = String(d.status || 'Planning');
  const status: Project['status'] =
    statusRaw === 'Active' || statusRaw === 'On Hold' || statusRaw === 'Completed'
      ? statusRaw
      : 'Planning';
  return {
    id,
    workspaceId: clampStr(d.workspaceId, 80),
    name: clampStr(d.name, 120),
    description: clampStr(d.description, 800),
    status,
    ownerName: clampStr(d.ownerName, 80) || 'Workspace Member',
    memberIds: Array.isArray(d.memberIds) ? d.memberIds.filter((x): x is string => typeof x === 'string') : [],
    agentIds: Array.isArray(d.agentIds) ? d.agentIds.filter((x): x is string => typeof x === 'string') : [],
    sharedNotes: clampStr(d.sharedNotes, 4000),
    targetDate: clampStr(d.targetDate, 32),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

function mapTask(id: string, d: Record<string, unknown>): TaskItem {
  return {
    id,
    workspaceId: clampStr(d.workspaceId, 80),
    projectId: d.projectId ? clampStr(d.projectId, 80) : undefined,
    title: clampStr(d.title, 160),
    description: clampStr(d.description, 1500),
    assigneeType: d.assigneeType === 'human' ? 'human' : 'agent',
    assigneeId: clampStr(d.assigneeId, 128),
    assigneeName: clampStr(d.assigneeName, 80) || 'Unassigned',
    priority: (d.priority as TaskPriority) || 'Medium',
    status: (d.status as TaskStatus) || 'To Do',
    boardStatus: d.boardStatus as BoardColumnStatus | undefined,
    deliverableSummary: d.deliverableSummary ? clampStr(d.deliverableSummary, 2000) : undefined,
    reviewNote: d.reviewNote ? clampStr(d.reviewNote, 1000) : undefined,
    revisionInstructions: d.revisionInstructions ? clampStr(d.revisionInstructions, 1000) : undefined,
    attachmentNote: d.attachmentNote ? clampStr(d.attachmentNote, 500) : undefined,
    demoCreditsEstimated: typeof d.demoCreditsEstimated === 'number' ? d.demoCreditsEstimated : 0,
    dueDate: clampStr(d.dueDate, 32),
    createdAt: toIsoString(d.createdAt),
    reassignedAt: d.reassignedAt ? String(d.reassignedAt) : undefined,
    planId: d.planId ? clampStr(d.planId, 80) : undefined,
    stepOrder: typeof d.stepOrder === 'number' ? d.stepOrder : undefined,
    dependencies: Array.isArray(d.dependencies) ? d.dependencies.filter((x): x is string => typeof x === 'string') : [],
    requiresHumanApproval: Boolean(d.requiresHumanApproval),
    approvalGranted: Boolean(d.approvalGranted),
    errorMessage: d.errorMessage ? clampStr(d.errorMessage, 500) : undefined,
    latestOutputId: d.latestOutputId ? clampStr(d.latestOutputId, 80) : undefined,
    attempts: typeof d.attempts === 'number' ? d.attempts : 0,
    lastRunMode: d.lastRunMode === 'live' || d.lastRunMode === 'demo_simulated' ? d.lastRunMode : undefined,
  };
}

function mapMessage(id: string, d: Record<string, unknown>): ChatMessage {
  return {
    id,
    workspaceId: clampStr(d.workspaceId, 80),
    channelType: d.channelType === 'project' ? 'project' : 'workspace',
    projectId: d.projectId ? clampStr(d.projectId, 80) : undefined,
    senderId: clampStr(d.senderId || d.createdBy, 128),
    senderName: clampStr(d.senderName, 80) || 'Member',
    senderRole: normalizeCloudRole(d.senderRole),
    body: clampStr(d.body, 2000),
    readByIds: Array.isArray(d.readByIds) ? d.readByIds.filter((x): x is string => typeof x === 'string') : [],
    createdAt: toIsoString(d.createdAt),
  };
}

function mapNotification(id: string, d: Record<string, unknown>): WorkspaceNotification {
  return {
    id,
    workspaceId: clampStr(d.workspaceId, 80),
    type: (d.type as WorkspaceNotification['type']) || 'project_updated',
    title: clampStr(d.title, 160),
    detail: clampStr(d.detail, 500),
    targetRoute: (d.targetRoute as PageRoute) || 'dashboard',
    targetId: d.targetId ? clampStr(d.targetId, 128) : undefined,
    read: Boolean(d.read),
    createdAt: toIsoString(d.createdAt),
  };
}

function mapReview(id: string, d: Record<string, unknown>): ReviewRecord {
  const dec = String(d.decision || 'Approved');
  const decision: ReviewRecord['decision'] =
    dec === 'Rejected' || dec === 'Changes Requested' ? dec : 'Approved';
  return {
    id,
    workspaceId: clampStr(d.workspaceId, 80),
    taskId: clampStr(d.taskId, 128),
    taskTitle: clampStr(d.taskTitle, 160),
    agentId: d.agentId ? clampStr(d.agentId, 80) : undefined,
    agentName: d.agentName ? clampStr(d.agentName, 80) : undefined,
    reviewerName: clampStr(d.reviewerName, 80),
    reviewerRole: normalizeCloudRole(d.reviewerRole),
    decision,
    notes: clampStr(d.notes, 1000),
    revisionInstructions: d.revisionInstructions ? clampStr(d.revisionInstructions, 1000) : undefined,
    outputSnapshot: d.outputSnapshot ? clampStr(d.outputSnapshot, 500) : undefined,
    createdAt: toIsoString(d.createdAt),
  };
}

function mapInvitation(id: string, d: Record<string, unknown>): WorkspaceInvitation {
  const statusRaw = String(d.status || 'Pending In-App');
  const status: WorkspaceInvitation['status'] =
    statusRaw === 'Accepted' || statusRaw === 'Rejected' || statusRaw === 'Revoked'
      ? statusRaw
      : 'Pending In-App';
  return {
    id,
    workspaceId: clampStr(d.workspaceId, 80),
    email: clampStr(d.email, 160).toLowerCase(),
    name: clampStr(d.name, 80),
    role: normalizeCloudRole(d.role),
    invitedBy: clampStr(d.invitedBy, 80),
    status,
    deliveryMode: 'in_app_only',
    emailSent: false,
    resendCount: typeof d.resendCount === 'number' ? d.resendCount : 0,
    createdAt: toIsoString(d.createdAt),
    respondedAt: d.respondedAt ? toIsoString(d.respondedAt) : undefined,
  };
}

function mapActivityLog(id: string, d: Record<string, unknown>): AuditLogEntry {
  return {
    id,
    workspaceId: clampStr(d.workspaceId, 80),
    actor: clampStr(d.actor, 80) || 'Member',
    actorRole: normalizeCloudRole(d.actorRole),
    action: clampStr(d.action, 160),
    category: (d.category as AuditLogEntry['category']) || 'Workspace',
    outcome: (d.outcome as AuditLogEntry['outcome']) || 'Recorded',
    detail: clampStr(d.detail, 600),
    timestamp: toIsoString(d.createdAt),
  };
}

function sortByIsoDesc<T extends { createdAt?: string; timestamp?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.createdAt || a.timestamp || '';
    const tb = b.createdAt || b.timestamp || '';
    return tb.localeCompare(ta);
  });
}

// ---------------------------------------------------------------------------
// Real-Time Subscriptions (always return clean unsubscribe functions)
// ---------------------------------------------------------------------------
export interface WorkspaceSubscriptionAdapter {
  getCurrentUid: () => string | null;
  observeAuthUid: (cb: (uid: string | null) => void) => Unsubscribe;
  isAppCheckInitialized: () => boolean;
  subscribeByMemberIds: (
    uid: string,
    onSnap: (workspaces: Workspace[]) => void,
    onErr: (err: unknown) => void
  ) => Unsubscribe;
  subscribeByOwnerId: (
    uid: string,
    onSnap: (workspaces: Workspace[]) => void,
    onErr: (err: unknown) => void
  ) => Unsubscribe;
}

/**
 * Pure controller that only attaches Firestore workspace listeners when the
 * active Firebase Auth UID matches `uid`, preventing spurious permission-denied
 * errors during login hydration, reload, or sign-out races.
 */
export function runWorkspaceSubscriptionWithAuthGate(
  uid: string,
  adapter: WorkspaceSubscriptionAdapter,
  onData: (workspaces: Workspace[]) => void,
  onError: (err: CloudErrorInfo) => void
): Unsubscribe {
  let disposed = false;
  let activeQueryUnsub: Unsubscribe | null = null;
  let attachedUid: string | null = null;

  const stopQuery = () => {
    if (activeQueryUnsub) {
      try {
        activeQueryUnsub();
      } catch {
        // ignore unsubscribe errors
      }
      activeQueryUnsub = null;
    }
    attachedUid = null;
  };

  const makeCtx = () => ({
    expectedUid: uid,
    authUid: adapter.getCurrentUid(),
    appCheckInitialized: adapter.isAppCheckInitialized(),
  });

  const isStillAuthorized = () => !disposed && adapter.getCurrentUid() === uid;

  const subscribeByOwnerFallback = () => {
    if (!isStillAuthorized()) return;
    activeQueryUnsub = adapter.subscribeByOwnerId(
      uid,
      (workspaces) => {
        if (!isStillAuthorized()) return;
        onData(workspaces);
      },
      (err) => {
        if (!isStillAuthorized()) return;
        onError(classifyFirestoreError(err, makeCtx()));
      }
    );
  };

  const startListenersForUid = () => {
    if (!isStillAuthorized() || attachedUid === uid) return;
    stopQuery();
    attachedUid = uid;
    activeQueryUnsub = adapter.subscribeByMemberIds(
      uid,
      (workspaces) => {
        if (!isStillAuthorized()) return;
        onData(workspaces);
      },
      (err) => {
        if (!isStillAuthorized()) return;
        const classified = classifyFirestoreError(err, makeCtx());
        if (classified.kind === 'permission_denied') {
          stopQuery();
          attachedUid = uid;
          subscribeByOwnerFallback();
          return;
        }
        onError(classified);
      }
    );
  };

  if (adapter.getCurrentUid() === uid) {
    startListenersForUid();
  }

  const unsubAuth = adapter.observeAuthUid((currentUid) => {
    if (disposed) return;
    if (currentUid === uid) {
      startListenersForUid();
    } else {
      stopQuery();
    }
  });

  return () => {
    disposed = true;
    stopQuery();
    try {
      unsubAuth();
    } catch {
      // ignore unsubscribe errors
    }
  };
}

export function subscribeToUserWorkspaces(
  uid: string,
  onData: (workspaces: Workspace[]) => void,
  onError: (err: CloudErrorInfo) => void
): Unsubscribe {
  return runWorkspaceSubscriptionWithAuthGate(
    uid,
    {
      getCurrentUid: () => auth.currentUser?.uid ?? null,
      observeAuthUid: (cb) => onAuthStateChanged(auth, (fbUser) => cb(fbUser?.uid ?? null)),
      isAppCheckInitialized: () => Boolean(appCheck),
      subscribeByMemberIds: (targetUid, onSnap, onErr) => {
        const memberQuery = query(
          collection(db, 'workspaces'),
          where('memberIds', 'array-contains', targetUid),
          limit(MAX_QUERY)
        );
        return onSnapshot(
          memberQuery,
          (snap) => {
            onSnap(snap.docs.map((d) => mapWorkspace(d.id, d.data() as Record<string, unknown>)));
          },
          onErr
        );
      },
      subscribeByOwnerId: (targetUid, onSnap, onErr) => {
        const ownerQuery = query(
          collection(db, 'workspaces'),
          where('ownerId', '==', targetUid),
          limit(MAX_QUERY)
        );
        return onSnapshot(
          ownerQuery,
          (snap) => {
            onSnap(snap.docs.map((d) => mapWorkspace(d.id, d.data() as Record<string, unknown>)));
          },
          onErr
        );
      },
    },
    onData,
    onError
  );
}

export function subscribeToIncomingInvitationsForEmail(
  email: string,
  onData: (invitations: WorkspaceInvitation[]) => void,
  onError: (err: CloudErrorInfo) => void
): Unsubscribe {
  const norm = email.trim().toLowerCase();
  if (!norm) {
    onData([]);
    return () => {};
  }
  let disposed = false;
  let activeUnsub: Unsubscribe | null = null;

  const stopActive = () => {
    if (activeUnsub) {
      try {
        activeUnsub();
      } catch {
        // ignore unsubscribe errors
      }
      activeUnsub = null;
    }
  };

  const attach = () => {
    if (disposed || activeUnsub || !auth.currentUser) return;
    const q = query(
      collection(db, 'invitations'),
      where('email', '==', norm),
      where('status', '==', 'Pending In-App'),
      limit(25)
    );
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (disposed || !auth.currentUser) return;
        onData(sortByIsoDesc(snap.docs.map((d) => mapInvitation(d.id, d.data() as Record<string, unknown>))));
      },
      (err) => {
        if (disposed || !auth.currentUser) return;
        onError(classifyFirestoreError(err));
      }
    );
  };

  if (auth.currentUser) {
    attach();
  }
  const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
    if (disposed) return;
    if (fbUser) {
      attach();
    } else {
      stopActive();
    }
  });

  return () => {
    disposed = true;
    stopActive();
    try {
      unsubAuth();
    } catch {
      // ignore unsubscribe errors
    }
  };
}

export interface WorkspaceSnapshotCallbacks {
  onMembers: (items: HumanMember[]) => void;
  onProjects: (items: Project[]) => void;
  onTasks: (items: TaskItem[]) => void;
  onMessages: (items: ChatMessage[]) => void;
  onNotifications: (items: WorkspaceNotification[]) => void;
  onReviews: (items: ReviewRecord[]) => void;
  onInvitations: (items: WorkspaceInvitation[]) => void;
  onActivityLogs: (items: AuditLogEntry[]) => void;
  onError: (collectionName: string, err: CloudErrorInfo) => void;
}

export function subscribeToWorkspaceCollections(
  workspaceId: string,
  cb: WorkspaceSnapshotCallbacks
): () => void {
  const safeWs = sanitizeDocId(workspaceId, 'ws');
  const unsubs: Unsubscribe[] = [];

  const watch = <T>(
    colName: string,
    mapper: (id: string, d: Record<string, unknown>) => T,
    deliver: (items: T[]) => void,
    maxDocs = MAX_QUERY
  ) => {
    const q = query(collection(db, colName), where('workspaceId', '==', safeWs), limit(maxDocs));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          deliver(snap.docs.map((d) => mapper(d.id, d.data() as Record<string, unknown>)));
        },
        (err) => cb.onError(colName, classifyFirestoreError(err))
      )
    );
  };

  watch('workspace_members', mapMember, cb.onMembers);
  watch('projects', mapProject, (items) => cb.onProjects(sortByIsoDesc(items)));
  watch('tasks', mapTask, (items) => cb.onTasks(sortByIsoDesc(items)));
  watch('messages', mapMessage, (items) =>
    cb.onMessages(items.sort((a, b) => a.createdAt.localeCompare(b.createdAt)))
  );
  watch('notifications', mapNotification, (items) => cb.onNotifications(sortByIsoDesc(items)));
  watch('reviews', mapReview, (items) => cb.onReviews(sortByIsoDesc(items)), 40);
  watch('invitations', mapInvitation, (items) => cb.onInvitations(sortByIsoDesc(items)), 40);
  watch('activity_logs', mapActivityLog, (items) => cb.onActivityLogs(sortByIsoDesc(items)), 40);

  return () => {
    unsubs.forEach((u) => {
      try {
        u();
      } catch {
        // ignore unsubscribe errors
      }
    });
  };
}

// ---------------------------------------------------------------------------
// Atomic Cloud Writes (never trust client-provided roles or ownership)
// ---------------------------------------------------------------------------
export async function cloudCreateWorkspace(input: {
  id: string;
  name: string;
  industry: string;
  description: string;
}): Promise<Workspace> {
  const user = requireAuthUser();
  const maxWsLen = Math.max(8, 127 - sanitizeDocId(user.uid, 'usr').length);
  const wsId = sanitizeDocId(input.id, 'ws').slice(0, maxWsLen);
  const memberId = deterministicMemberId(wsId, user.uid);
  const logId = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const batch = writeBatch(db);

  batch.set(doc(db, 'workspaces', wsId), {
    id: wsId,
    name: clampStr(input.name, 100),
    industry: clampStr(input.industry, 80) || 'General',
    description: clampStr(input.description, 400),
    ownerId: user.uid,
    ownerEmail: clampStr(user.email || '', 160),
    memberIds: [user.uid],
    plan: 'Free Demo Plan',
    agentLimit: 8,
    demoCreditsTotal: 100,
    demoCreditsUsed: 0,
    liveCreditsTotal: 0,
    liveCreditsUsed: 0,
    dailyAiRunLimit: 25,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'workspace_members', memberId), {
    workspaceId: wsId,
    userId: user.uid,
    displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Owner', 80),
    email: clampStr(user.email || '', 160),
    title: 'Workspace Owner',
    role: 'Owner',
    status: 'Active',
    canApproveExternal: true,
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activity_logs', logId), {
    workspaceId: wsId,
    actor: clampStr(user.displayName || user.email || 'Owner', 80),
    actorRole: 'Owner',
    action: 'Created workspace',
    category: 'Workspace',
    outcome: 'Allowed',
    detail: `Initialized ${clampStr(input.name, 100)} (${clampStr(input.industry, 80)}).`,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  const nowIso = new Date().toISOString();
  return {
    id: wsId,
    name: clampStr(input.name, 100),
    industry: clampStr(input.industry, 80) || 'General',
    description: clampStr(input.description, 400),
    ownerId: user.uid,
    ownerEmail: clampStr(user.email || '', 160),
    plan: 'Free Demo Plan',
    createdAt: nowIso,
    updatedAt: nowIso,
    agentLimit: 8,
    demoCreditsTotal: 100,
    demoCreditsUsed: 0,
    liveCreditsTotal: 0,
    liveCreditsUsed: 0,
    dailyAiRunLimit: 25,
  };
}

export async function cloudUpdateWorkspace(
  workspaceId: string,
  patch: { name: string; industry: string; description: string }
): Promise<void> {
  requireAuthUser();
  const ref = doc(db, 'workspaces', sanitizeDocId(workspaceId, 'ws'));
  await updateDoc(ref, {
    name: clampStr(patch.name, 100),
    industry: clampStr(patch.industry, 80) || 'General',
    description: clampStr(patch.description, 400),
    updatedAt: serverTimestamp(),
  });
}

export async function cloudUpdateMember(
  workspaceId: string,
  targetUserId: string,
  patch: { role?: WorkspaceRole; canApproveExternal?: boolean; title?: string }
): Promise<void> {
  requireAuthUser();
  const ref = doc(db, 'workspace_members', deterministicMemberId(workspaceId, targetUserId));
  const payload: Record<string, unknown> = {};
  if (patch.role) payload.role = normalizeCloudRole(patch.role);
  if (typeof patch.canApproveExternal === 'boolean') {
    payload.canApproveExternal = patch.canApproveExternal;
  }
  if (patch.title) payload.title = clampStr(patch.title, 80);
  if (Object.keys(payload).length === 0) return;
  await updateDoc(ref, payload);
}

export async function cloudRemoveMember(workspaceId: string, targetUserId: string): Promise<void> {
  requireAuthUser();
  const wsId = sanitizeDocId(workspaceId, 'ws');
  const memberRef = doc(db, 'workspace_members', deterministicMemberId(wsId, targetUserId));
  const wsRef = doc(db, 'workspaces', wsId);
  const wsSnap = await getDoc(wsRef);
  const currentMembers = wsSnap.exists() && Array.isArray(wsSnap.data()?.memberIds)
    ? (wsSnap.data()!.memberIds as unknown[])
    : [];
  const batch = writeBatch(db);
  batch.delete(memberRef);
  if (currentMembers.includes(targetUserId)) {
    batch.update(wsRef, {
      memberIds: arrayRemove(targetUserId),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function cloudCreateInvitation(input: {
  workspaceId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  actorName: string;
}): Promise<WorkspaceInvitation> {
  const user = requireAuthUser();
  const wsId = sanitizeDocId(input.workspaceId, 'ws');
  const normEmail = clampStr(input.email, 160).toLowerCase();
  const invId = deterministicInviteId(wsId, normEmail);
  const role = normalizeCloudRole(input.role);
  if (role === 'Owner') {
    throw new Error('Cannot invite a second Owner. Choose Admin, Manager, or Member.');
  }

  const invRef = doc(db, 'invitations', invId);
  const existing = await getDoc(invRef);
  if (existing.exists() && existing.data().status === 'Pending In-App') {
    throw new Error(`A pending invitation already exists for ${normEmail}.`);
  }

  const batch = writeBatch(db);
  batch.set(invRef, {
    id: invId,
    workspaceId: wsId,
    email: normEmail,
    name: clampStr(input.name, 80),
    role,
    invitedBy: clampStr(input.actorName || user.displayName || 'Admin', 80),
    invitedByUid: user.uid,
    status: 'Pending In-App',
    deliveryMode: 'in_app_only',
    emailSent: false,
    resendCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'activity_logs', `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`), {
    workspaceId: wsId,
    actor: clampStr(input.actorName || user.displayName || 'Admin', 80),
    actorRole: 'Admin',
    action: `Created in-app invitation for ${normEmail}`,
    category: 'Team',
    outcome: 'Recorded',
    detail: `Role: ${role} · Email not sent (in-app ledger only).`,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  return {
    id: invId,
    workspaceId: wsId,
    email: normEmail,
    name: clampStr(input.name, 80),
    role,
    invitedBy: clampStr(input.actorName || user.displayName || 'Admin', 80),
    status: 'Pending In-App',
    deliveryMode: 'in_app_only',
    emailSent: false,
    resendCount: 0,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Atomic verified invitation acceptance:
 * 1) Updates invitation status -> Accepted (terminal)
 * 2) Creates deterministic workspace_members/{wsId}_{uid} with invite's exact role (never Owner)
 * 3) Appends caller UID to workspaces/{wsId}.memberIds
 */
export async function cloudAcceptInvitation(invitation: WorkspaceInvitation): Promise<void> {
  const user = requireAuthUser();
  if (!user.emailVerified) {
    throw new Error('Verify your email address in Firebase Auth before accepting this invitation.');
  }
  if ((user.email || '').trim().toLowerCase() !== invitation.email.trim().toLowerCase()) {
    throw new Error('This invitation was sent to a different email address.');
  }

  const wsId = sanitizeDocId(invitation.workspaceId, 'ws');
  const invId = sanitizeDocId(invitation.id, 'inv');
  const memberId = deterministicMemberId(wsId, user.uid);
  const role = normalizeCloudRole(invitation.role);
  if (role === 'Owner') {
    throw new Error('Invalid invitation role.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'invitations', invId), {
    status: 'Accepted',
    respondedByUid: user.uid,
    respondedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'workspace_members', memberId), {
    workspaceId: wsId,
    userId: user.uid,
    displayName: clampStr(user.displayName || invitation.name || 'Member', 80),
    email: clampStr(user.email || invitation.email, 160).toLowerCase(),
    title: role,
    role,
    status: 'Active',
    canApproveExternal: role === 'Admin',
    invitationId: invId,
    joinedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'workspaces', wsId), {
    memberIds: arrayUnion(user.uid),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function cloudUpdateInvitationStatus(
  invitation: WorkspaceInvitation,
  action: 'resend' | 'reject' | 'revoke'
): Promise<void> {
  const user = requireAuthUser();
  const invRef = doc(db, 'invitations', sanitizeDocId(invitation.id, 'inv'));
  if (action === 'resend') {
    await updateDoc(invRef, {
      resendCount: Math.min(50, (invitation.resendCount || 0) + 1),
      updatedAt: serverTimestamp(),
    });
    return;
  }
  if (action === 'reject') {
    await updateDoc(invRef, {
      status: 'Rejected',
      respondedByUid: user.uid,
      respondedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return;
  }
  await updateDoc(invRef, {
    status: 'Revoked',
    respondedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function cloudCreateProject(project: Project): Promise<void> {
  const user = requireAuthUser();
  const id = sanitizeDocId(project.id, 'prj');
  const wsId = sanitizeDocId(project.workspaceId, 'ws');
  const batch = writeBatch(db);
  batch.set(doc(db, 'projects', id), {
    workspaceId: wsId,
    name: clampStr(project.name, 120),
    description: clampStr(project.description, 800),
    status: project.status,
    ownerName: clampStr(project.ownerName, 80),
    memberIds: project.memberIds.slice(0, 50),
    agentIds: project.agentIds.slice(0, 50),
    sharedNotes: clampStr(project.sharedNotes, 4000),
    targetDate: clampStr(project.targetDate, 32),
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', `ntf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`), {
    workspaceId: wsId,
    type: 'project_updated',
    title: clampStr(`Project created: ${project.name}`, 160),
    detail: clampStr(`${project.memberIds.length} human members and ${project.agentIds.length} AI agents assigned.`, 500),
    targetRoute: 'project-details',
    targetId: id,
    read: false,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function cloudUpdateProject(projectId: string, patch: Partial<Project>): Promise<void> {
  requireAuthUser();
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = clampStr(patch.name, 120);
  if (patch.description !== undefined) payload.description = clampStr(patch.description, 800);
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.ownerName !== undefined) payload.ownerName = clampStr(patch.ownerName, 80);
  if (patch.memberIds !== undefined) payload.memberIds = patch.memberIds.slice(0, 50);
  if (patch.agentIds !== undefined) payload.agentIds = patch.agentIds.slice(0, 50);
  if (patch.sharedNotes !== undefined) payload.sharedNotes = clampStr(patch.sharedNotes, 4000);
  if (patch.targetDate !== undefined) payload.targetDate = clampStr(patch.targetDate, 32);
  await updateDoc(doc(db, 'projects', sanitizeDocId(projectId, 'prj')), payload);
}

export async function cloudCreateTask(task: TaskItem): Promise<void> {
  const user = requireAuthUser();
  const id = sanitizeDocId(task.id, 'tsk');
  const wsId = sanitizeDocId(task.workspaceId, 'ws');
  const payload: Record<string, unknown> = {
    workspaceId: wsId,
    title: clampStr(task.title, 160),
    description: clampStr(task.description, 1500),
    priority: task.priority,
    status: task.status,
    assigneeType: task.assigneeType,
    assigneeId: clampStr(task.assigneeId, 128),
    assigneeName: clampStr(task.assigneeName, 80),
    demoCreditsEstimated: Math.max(0, Math.min(5000, Number(task.demoCreditsEstimated || 0))),
    dueDate: clampStr(task.dueDate, 32),
    dependencies: (task.dependencies || []).slice(0, 30),
    requiresHumanApproval: Boolean(task.requiresHumanApproval),
    approvalGranted: Boolean(task.approvalGranted),
    attempts: Math.max(0, Math.min(100, Number(task.attempts || 0))),
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (task.projectId) payload.projectId = clampStr(task.projectId, 80);
  if (task.boardStatus) payload.boardStatus = task.boardStatus;
  if (task.planId) payload.planId = clampStr(task.planId, 80);
  if (typeof task.stepOrder === 'number') payload.stepOrder = task.stepOrder;
  await setDoc(doc(db, 'tasks', id), payload);
}

export async function cloudUpdateTaskStatus(
  taskId: string,
  status: TaskStatus,
  boardStatus?: BoardColumnStatus
): Promise<void> {
  requireAuthUser();
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (boardStatus) payload.boardStatus = boardStatus;
  await updateDoc(doc(db, 'tasks', sanitizeDocId(taskId, 'tsk')), payload);
}

export async function cloudUpdateTaskFields(taskId: string, patch: Partial<TaskItem>): Promise<void> {
  requireAuthUser();
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) payload.title = clampStr(patch.title, 160);
  if (patch.description !== undefined) payload.description = clampStr(patch.description, 1500);
  if (patch.priority !== undefined) payload.priority = patch.priority;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.boardStatus !== undefined) payload.boardStatus = patch.boardStatus;
  if (patch.projectId !== undefined) payload.projectId = clampStr(patch.projectId, 80);
  if (patch.assigneeType !== undefined) payload.assigneeType = patch.assigneeType;
  if (patch.assigneeId !== undefined) payload.assigneeId = clampStr(patch.assigneeId, 128);
  if (patch.assigneeName !== undefined) payload.assigneeName = clampStr(patch.assigneeName, 80);
  if (patch.reviewNote !== undefined) payload.reviewNote = clampStr(patch.reviewNote, 1000);
  if (patch.revisionInstructions !== undefined) {
    payload.revisionInstructions = clampStr(patch.revisionInstructions, 1000);
  }
  if (patch.attachmentNote !== undefined) payload.attachmentNote = clampStr(patch.attachmentNote, 500);
  if (patch.reassignedAt !== undefined) payload.reassignedAt = clampStr(patch.reassignedAt, 40);
  if (patch.deliverableSummary !== undefined) {
    payload.deliverableSummary = clampStr(patch.deliverableSummary, 2000);
  }
  if (patch.latestOutputId !== undefined) {
    payload.latestOutputId = clampStr(patch.latestOutputId, 80);
  }
  if (patch.errorMessage !== undefined) {
    payload.errorMessage = clampStr(patch.errorMessage, 500);
  }
  if (typeof patch.attempts === 'number' && Number.isFinite(patch.attempts)) {
    payload.attempts = Math.max(0, Math.min(100, Math.round(patch.attempts)));
  }
  if (patch.lastRunMode === 'live' || patch.lastRunMode === 'demo_simulated') {
    payload.lastRunMode = patch.lastRunMode;
  }
  if (typeof patch.approvalGranted === 'boolean') {
    payload.approvalGranted = patch.approvalGranted;
  }
  await updateDoc(doc(db, 'tasks', sanitizeDocId(taskId, 'tsk')), payload);
}

export async function cloudSendMessage(msg: ChatMessage): Promise<void> {
  const user = requireAuthUser();
  const id = sanitizeDocId(msg.id, 'msg');
  const wsId = sanitizeDocId(msg.workspaceId, 'ws');
  const payload: Record<string, unknown> = {
    workspaceId: wsId,
    channelType: msg.channelType,
    body: clampStr(msg.body, 2000),
    senderId: user.uid,
    senderName: clampStr(msg.senderName || user.displayName || 'Member', 80),
    senderRole: normalizeCloudRole(msg.senderRole),
    readByIds: [user.uid],
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (msg.channelType === 'project' && msg.projectId) {
    payload.projectId = clampStr(msg.projectId, 80);
  }
  await setDoc(doc(db, 'messages', id), payload);
}

export async function cloudMarkMessagesRead(messageIds: string[]): Promise<void> {
  const user = requireAuthUser();
  const batch = writeBatch(db);
  messageIds.slice(0, 50).forEach((id) => {
    batch.update(doc(db, 'messages', sanitizeDocId(id, 'msg')), {
      readByIds: arrayUnion(user.uid),
    });
  });
  await batch.commit();
}

export async function cloudMarkNotificationRead(notificationId: string): Promise<void> {
  requireAuthUser();
  await updateDoc(doc(db, 'notifications', sanitizeDocId(notificationId, 'ntf')), {
    read: true,
    updatedAt: serverTimestamp(),
  });
}

export async function cloudMarkAllNotificationsRead(notificationIds: string[]): Promise<void> {
  requireAuthUser();
  const batch = writeBatch(db);
  notificationIds.slice(0, 100).forEach((id) => {
    batch.update(doc(db, 'notifications', sanitizeDocId(id, 'ntf')), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
}

export async function cloudSubmitReview(input: {
  review: ReviewRecord;
  nextTaskStatus: TaskStatus;
  nextBoardStatus: BoardColumnStatus;
  notificationTitle: string;
  notificationDetail: string;
  auditAction: string;
  auditDetail: string;
}): Promise<void> {
  const user = requireAuthUser();
  const wsId = sanitizeDocId(input.review.workspaceId, 'ws');
  const revId = sanitizeDocId(input.review.id, 'rev');
  const taskId = sanitizeDocId(input.review.taskId, 'tsk');
  const batch = writeBatch(db);

  const reviewPayload: Record<string, unknown> = {
    id: revId,
    workspaceId: wsId,
    taskId,
    taskTitle: clampStr(input.review.taskTitle, 160),
    reviewerUid: user.uid,
    reviewerName: clampStr(input.review.reviewerName || user.displayName || 'Reviewer', 80),
    reviewerRole: normalizeCloudRole(input.review.reviewerRole),
    decision: input.review.decision,
    notes: clampStr(input.review.notes, 1000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.review.agentId) reviewPayload.agentId = clampStr(input.review.agentId, 80);
  if (input.review.agentName) reviewPayload.agentName = clampStr(input.review.agentName, 80);
  if (input.review.revisionInstructions) {
    reviewPayload.revisionInstructions = clampStr(input.review.revisionInstructions, 1000);
  }
  if (input.review.outputSnapshot) {
    reviewPayload.outputSnapshot = clampStr(input.review.outputSnapshot, 500);
  }
  batch.set(doc(db, 'reviews', revId), reviewPayload);

  const taskPatch: Record<string, unknown> = {
    status: input.nextTaskStatus,
    boardStatus: input.nextBoardStatus,
    reviewNote: clampStr(input.review.notes, 1000),
    updatedAt: serverTimestamp(),
  };
  if (input.review.revisionInstructions) {
    taskPatch.revisionInstructions = clampStr(input.review.revisionInstructions, 1000);
  }
  batch.update(doc(db, 'tasks', taskId), taskPatch);

  batch.set(doc(db, 'notifications', `ntf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`), {
    workspaceId: wsId,
    type: 'review_decided',
    title: clampStr(input.notificationTitle, 160),
    detail: clampStr(input.notificationDetail, 500),
    targetRoute: 'task-details',
    targetId: taskId,
    read: false,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activity_logs', `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`), {
    workspaceId: wsId,
    actor: clampStr(input.review.reviewerName, 80),
    actorRole: normalizeCloudRole(input.review.reviewerRole),
    action: clampStr(input.auditAction, 160),
    category: 'Approval',
    outcome: input.review.decision === 'Approved' ? 'Allowed' : 'Blocked',
    detail: clampStr(input.auditDetail, 600),
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function cloudAppendActivityLog(entry: {
  workspaceId: string;
  actor: string;
  actorRole: WorkspaceRole | 'System';
  action: string;
  category: AuditLogEntry['category'];
  outcome: AuditLogEntry['outcome'];
  detail: string;
}): Promise<void> {
  const user = requireAuthUser();
  const id = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  await setDoc(doc(db, 'activity_logs', id), {
    workspaceId: sanitizeDocId(entry.workspaceId, 'ws'),
    actor: clampStr(entry.actor, 80),
    actorRole: normalizeCloudRole(entry.actorRole),
    action: clampStr(entry.action, 160),
    category: entry.category,
    outcome: entry.outcome,
    detail: clampStr(entry.detail, 600),
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function verifyWorkspaceReadableInCloud(workspaceId: string): Promise<boolean> {
  const q = query(collection(db, 'projects'), where('workspaceId', '==', sanitizeDocId(workspaceId, 'ws')), limit(1));
  const snap = await getDocs(q);
  return snap.size >= 0;
}
