import { collection, doc, getDoc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { AppState } from '../types';
import { auth, db } from './firebase';
import {
  clampStr,
  deterministicInviteId,
  deterministicMemberId,
  normalizeCloudRole,
  sanitizeDocId,
} from './firestoreCloud';

const MIGRATION_STATUS_PREFIX = 'taskverse_cloud_migration_v1_';
const CHUNK_SIZE = 350; // Stay safely under Firestore 500-op batch limit

export interface MigrationProgress {
  phase: 'idle' | 'validating' | 'migrating' | 'verifying' | 'completed' | 'failed';
  message: string;
  total: number;
  processed: number;
  migrated: number;
  skipped: number;
  errors: string[];
}

export interface MigrationRecord {
  status: 'completed' | 'partial_failed';
  uid: string;
  completedAt: string;
  migrated: number;
  skipped: number;
  workspaceIds: string[];
  workspaceIdMap?: Record<string, string>;
  completedBatchKeys?: string[];
  errors: string[];
  warnings?: string[];
  /** Matches completedAt when the user explicitly dismisses a saved past failure notice. Never marks migration complete. */
  dismissedForTimestamp?: string;
}

export interface WorkspaceMigrationDiagnostic {
  localWorkspaceId: string;
  targetCloudWorkspaceId: string;
  expectedMembershipId: string;
  existsInUserWorkspacesQuery: boolean;
  workspaceDocStatus: 'owned' | 'foreign_owner' | 'missing_or_denied' | 'error';
  memberDocStatus: 'active_owner' | 'active_member' | 'inactive' | 'missing_or_denied' | 'error';
  workspaceOwnerId?: string;
  workspaceErrorCode?: string;
  memberUserId?: string;
  memberRole?: string;
  memberStatus?: string;
  memberErrorCode?: string;
  note: string;
}

function extractFirestoreErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const c = String((err as { code?: unknown }).code || '').trim();
    if (c) return c;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (msg.includes('permission-denied') || msg.includes('insufficient permissions')) {
    return 'permission-denied';
  }
  if (msg.includes('not-found')) return 'not-found';
  if (msg.includes('unavailable') || msg.includes('offline')) return 'unavailable';
  if (msg.includes('unauthenticated')) return 'unauthenticated';
  return 'unknown';
}

export interface CloudMigrationDiagnostic {
  checkedAt: string;
  uid: string;
  readOnly: true;
  ownedCloudWorkspaceIds: string[];
  workspaces: WorkspaceMigrationDiagnostic[];
  error?: string;
}

export interface PreparedWrite {
  collection: string;
  id: string;
  data: Record<string, unknown>;
}

export function getMigrationRecord(uid: string): MigrationRecord | null {
  try {
    const raw = window.localStorage.getItem(`${MIGRATION_STATUS_PREFIX}${uid}`);
    return raw ? (JSON.parse(raw) as MigrationRecord) : null;
  } catch {
    return null;
  }
}

function saveMigrationRecord(uid: string, rec: MigrationRecord) {
  try {
    window.localStorage.setItem(`${MIGRATION_STATUS_PREFIX}${uid}`, JSON.stringify(rec));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Returns true when a persisted partial_failed record matches an older pre-fix format
 * (e.g. generic "Batch 1 failed: ..." without target doc IDs, or stale unowned seed mapping).
 */
export function isLegacyMigrationErrorRecord(rec: MigrationRecord | null): boolean {
  if (!rec || rec.status !== 'partial_failed') return false;
  const firstErr = rec.errors[0] || '';
  const hasGenericPreFixBatchMsg =
    /^Batch\s+\d+\s+failed:/i.test(firstErr.trim());
  const hasStaleSeedMap = Object.values(rec.workspaceIdMap || {}).some((mapped) =>
    KNOWN_SHARED_SEED_WS_IDS.has(sanitizeDocId(String(mapped || ''), 'ws'))
  );
  return hasGenericPreFixBatchMsg || hasStaleSeedMap;
}

/**
 * Returns true only if the user explicitly dismissed this exact saved failure notice timestamp.
 * Any subsequent migration failure with a new completedAt timestamp immediately reappears.
 */
export function isMigrationNoticeDismissed(rec: MigrationRecord | null): boolean {
  if (!rec || rec.status !== 'partial_failed') return false;
  return Boolean(rec.dismissedForTimestamp && rec.dismissedForTimestamp === rec.completedAt);
}

/**
 * Persists dismissal of a saved past failure notice WITHOUT altering status, errors,
 * or claiming migration succeeded.
 */
export function dismissPreviousMigrationNotice(uid: string): MigrationRecord | null {
  const existing = getMigrationRecord(uid);
  if (!existing || existing.status !== 'partial_failed') return existing;
  const updated: MigrationRecord = {
    ...existing,
    dismissedForTimestamp: existing.completedAt,
  };
  saveMigrationRecord(uid, updated);
  return updated;
}

/**
 * Strictly read-only diagnostic check against Cloud Firestore.
 * NEVER writes, creates, updates, deletes, or retries migration.
 */
export async function inspectCloudMigrationState(
  localState: Partial<AppState>,
  uid: string
): Promise<CloudMigrationDiagnostic> {
  const checkedAt = new Date().toISOString();
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    return {
      checkedAt,
      uid,
      readOnly: true,
      ownedCloudWorkspaceIds: [],
      workspaces: [],
      error: 'Sign in with Firebase Auth matching this workspace account to run read-only verification.',
    };
  }

  const previousRecord = getMigrationRecord(uid);
  const ownedCloudWorkspaceIds = new Set<string>();
  try {
    const wsQuery = query(collection(db, 'workspaces'), where('memberIds', 'array-contains', uid));
    const snap = await getDocs(wsQuery);
    snap.docs.forEach((d) => ownedCloudWorkspaceIds.add(d.id));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const code = extractFirestoreErrorCode(err);
    return {
      checkedAt,
      uid,
      readOnly: true,
      ownedCloudWorkspaceIds: [],
      workspaces: [],
      error: `Read-only workspace query blocked [code: ${code}]: ${msg.slice(0, 200)}`,
    };
  }
  // Fallback query by ownerId in case an existing workspace's memberIds array ever drifted
  try {
    const ownerQuery = query(collection(db, 'workspaces'), where('ownerId', '==', uid));
    const ownerSnap = await getDocs(ownerQuery);
    ownerSnap.docs.forEach((d) => ownedCloudWorkspaceIds.add(d.id));
  } catch {
    // Non-fatal on older published rules
  }

  const { workspaceIdMap } = prepareMigrationWrites(
    localState,
    uid,
    user.email || '',
    user.displayName || user.email?.split('@')[0] || 'Workspace Owner',
    {
      ownedCloudWorkspaceIds,
      existingWorkspaceIdMap: previousRecord?.workspaceIdMap,
    }
  );

  const diagnostics: WorkspaceMigrationDiagnostic[] = [];
  for (const [localWorkspaceId, targetCloudWorkspaceId] of Object.entries(workspaceIdMap)) {
    const expectedMembershipId = deterministicMemberId(targetCloudWorkspaceId, uid);
    const existsInQuery = ownedCloudWorkspaceIds.has(targetCloudWorkspaceId);

    let workspaceDocStatus: WorkspaceMigrationDiagnostic['workspaceDocStatus'] = 'missing_or_denied';
    let memberDocStatus: WorkspaceMigrationDiagnostic['memberDocStatus'] = 'missing_or_denied';
    let workspaceOwnerId: string | undefined;
    let workspaceErrorCode: string | undefined;
    let memberUserId: string | undefined;
    let memberRole: string | undefined;
    let memberStatus: string | undefined;
    let memberErrorCode: string | undefined;
    let note = '';

    try {
      const wsSnap = await getDoc(doc(db, 'workspaces', targetCloudWorkspaceId));
      if (wsSnap.exists()) {
        workspaceOwnerId = String(wsSnap.data()?.ownerId || '');
        workspaceDocStatus = workspaceOwnerId === uid ? 'owned' : 'foreign_owner';
      } else {
        workspaceErrorCode = 'not-found';
      }
    } catch (err) {
      workspaceErrorCode = extractFirestoreErrorCode(err);
      workspaceDocStatus = workspaceErrorCode === 'permission-denied' ? 'missing_or_denied' : 'error';
    }

    try {
      const mSnap = await getDoc(doc(db, 'workspace_members', expectedMembershipId));
      if (mSnap.exists()) {
        const data = mSnap.data();
        memberUserId = String(data?.userId || '');
        memberRole = String(data?.role || '');
        memberStatus = String(data?.status || '');
        if (memberStatus === 'Active') {
          memberDocStatus = memberRole === 'Owner' ? 'active_owner' : 'active_member';
        } else {
          memberDocStatus = 'inactive';
        }
      } else {
        memberErrorCode = 'not-found';
      }
    } catch (err) {
      memberErrorCode = extractFirestoreErrorCode(err);
      memberDocStatus = memberErrorCode === 'permission-denied' ? 'missing_or_denied' : 'error';
    }

    if (workspaceDocStatus === 'owned' && memberDocStatus === 'active_owner') {
      note = 'Cloud workspace and Active Owner membership both exist. Prior failure notice may be stale.';
    } else if (workspaceDocStatus === 'owned' && memberDocStatus === 'missing_or_denied') {
      note = `Workspace exists under your UID (${uid}), but workspace_members/${expectedMembershipId} returned ${memberErrorCode || 'missing/denied'} (firestore.rules:539 returns permission-denied on missing docs).`;
    } else if (workspaceDocStatus === 'foreign_owner') {
      note = `Workspace "${targetCloudWorkspaceId}" belongs to ownerId "${workspaceOwnerId}" rather than your UID "${uid}". Do not overwrite.`;
    } else if (memberDocStatus === 'inactive') {
      note = `Membership doc workspace_members/${expectedMembershipId} exists (role: ${memberRole || 'unknown'}, userId: ${memberUserId || 'unknown'}) but status is "${memberStatus || 'missing'}" instead of "Active".`;
    } else {
      note = `Target workspace "${targetCloudWorkspaceId}" was not found in your memberIds query (get workspaces/${targetCloudWorkspaceId}: ${workspaceErrorCode || 'not-found'}). Either migration has not succeeded yet or published firestore.rules blocked access.`;
    }

    diagnostics.push({
      localWorkspaceId,
      targetCloudWorkspaceId,
      expectedMembershipId,
      existsInUserWorkspacesQuery: existsInQuery,
      workspaceDocStatus,
      memberDocStatus,
      workspaceOwnerId,
      workspaceErrorCode,
      memberUserId,
      memberRole,
      memberStatus,
      memberErrorCode,
      note,
    });
  }

  return {
    checkedAt,
    uid,
    readOnly: true,
    ownedCloudWorkspaceIds: [...ownedCloudWorkspaceIds],
    workspaces: diagnostics,
  };
}

/**
 * Pure validator & mapper (safe to unit-test without network/Firestore).
 * Produces idempotent deterministic document IDs and enforces schema bounds.
 * Never trusts client-provided Owner/Admin privilege on unknown records.
 */
export interface PrepareMigrationOptions {
  /** Cloud workspace IDs confirmed to already belong to ownerUid via memberIds query. */
  ownedCloudWorkspaceIds?: Set<string>;
  /** Override raw-to-cloud workspace ID mapping when preserving an already-migrated mapping. */
  existingWorkspaceIdMap?: Record<string, string>;
}

export const KNOWN_SHARED_SEED_WS_IDS = new Set(['ws-studio-north']);

export function shortUidTag(uid: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < uid.length; i += 1) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function scopeDocIdForUser(rawId: string, prefix: string, uid: string, shouldScope: boolean): string {
  const safe = sanitizeDocId(rawId, prefix);
  if (!shouldScope) return safe.slice(0, 78);
  const tag = shortUidTag(uid);
  if (safe.includes(`-${tag}-`) || safe.endsWith(`-${tag}`)) return safe.slice(0, 78);
  const base = safe.slice(0, Math.max(8, 77 - tag.length));
  return `${base}-${tag}`;
}

/**
 * Returns the workspace ID to send to authenticated backend APIs.
 * Cloud-backed workspaces always use their real Firestore workspace ID.
 * Unmigrated local shared seed IDs (e.g. ws-studio-north) are deterministically
 * scoped to the authenticated Firebase UID so they never collide with another account.
 */
export function resolveApiWorkspaceId(
  rawWorkspaceId: string,
  firebaseUid: string | null | undefined,
  isCloudReady: boolean
): string {
  const safe = sanitizeDocId(rawWorkspaceId, 'ws');
  if (isCloudReady || !firebaseUid) return safe;
  if (KNOWN_SHARED_SEED_WS_IDS.has(safe)) {
    return scopeDocIdForUser(safe, 'ws', firebaseUid, true);
  }
  return safe;
}

export function prepareMigrationWrites(
  localState: Partial<AppState>,
  ownerUid: string,
  ownerEmail: string,
  ownerName: string,
  options?: PrepareMigrationOptions
): {
  writes: PreparedWrite[];
  workspaceIds: string[];
  workspaceIdMap: Record<string, string>;
  validationWarnings: string[];
} {
  const warnings: string[] = [];
  const workspaces = Array.isArray(localState.workspaces) ? localState.workspaces : [];
  if (workspaces.length === 0) {
    return {
      writes: [],
      workspaceIds: [],
      workspaceIdMap: {},
      validationWarnings: ['No local workspaces found to migrate.'],
    };
  }

  const ownedSet = options?.ownedCloudWorkspaceIds || new Set<string>();
  const priorMap = options?.existingWorkspaceIdMap || {};
  const wsIdMap = new Map<string, string>();
  const wsScopedFlag = new Map<string, boolean>();
  const writes: PreparedWrite[] = [];
  const migratedWsIds: string[] = [];
  const exportedWsMap: Record<string, string> = {};

  for (const ws of workspaces.slice(0, 10)) {
    const rawId = String(ws.id || '').trim();
    const safeRawId = sanitizeDocId(rawId, 'ws');
    const priorMapped = priorMap[rawId];
    const priorSafe = priorMapped ? sanitizeDocId(priorMapped, 'ws') : '';
    const priorIsUnownedSharedSeed =
      Boolean(priorSafe) && KNOWN_SHARED_SEED_WS_IDS.has(priorSafe) && !ownedSet.has(priorSafe);
    let safeWsId: string;
    let scoped = false;

    if (ownedSet.has(safeRawId)) {
      safeWsId = safeRawId;
    } else if (priorSafe && !priorIsUnownedSharedSeed) {
      safeWsId = priorSafe;
      scoped = safeWsId !== safeRawId;
    } else if (KNOWN_SHARED_SEED_WS_IDS.has(safeRawId)) {
      // Avoid colliding on global hardcoded seed IDs across different accounts
      safeWsId = scopeDocIdForUser(safeRawId, 'ws', ownerUid, true);
      scoped = true;
      warnings.push(
        priorIsUnownedSharedSeed
          ? `Replaced stale unowned mapping "${priorSafe}" with user-scoped cloud ID "${safeWsId}" to prevent cross-account permission failure.`
          : `Mapped shared seed workspace "${safeRawId}" to user-scoped cloud ID "${safeWsId}" to prevent cross-account collision.`
      );
    } else {
      safeWsId = safeRawId;
    }

    const maxWsLen = Math.max(8, 127 - sanitizeDocId(ownerUid, 'usr').length);
    safeWsId = safeWsId.slice(0, maxWsLen);
    wsIdMap.set(rawId, safeWsId);
    wsScopedFlag.set(safeWsId, scoped);
    exportedWsMap[rawId] = safeWsId;
    migratedWsIds.push(safeWsId);

    writes.push({
      collection: 'workspaces',
      id: safeWsId,
      data: {
        id: safeWsId,
        name: clampStr(ws.name, 100) || 'Migrated Workspace',
        industry: clampStr(ws.industry, 80) || 'General',
        description: clampStr(ws.description, 400),
        ownerId: ownerUid,
        ownerEmail: clampStr(ownerEmail, 160),
        memberIds: [ownerUid],
        plan: 'Free Demo Plan', // Never allow migrating elevated paid plans from client storage
        agentLimit: Math.max(1, Math.min(500, Number(ws.agentLimit || 8))),
        demoCreditsTotal: Math.max(0, Math.min(100000, Number(ws.demoCreditsTotal || 100))),
        demoCreditsUsed: Math.max(
          0,
          Math.min(Number(ws.demoCreditsTotal || 100), Number(ws.demoCreditsUsed || 0))
        ),
        liveCreditsTotal: 0,
        liveCreditsUsed: 0,
        dailyAiRunLimit: Math.max(1, Math.min(10000, Number(ws.dailyAiRunLimit || 25))),
      },
    });

    // Always bootstrap the migrating authenticated user as Owner using deterministic ID
    writes.push({
      collection: 'workspace_members',
      id: deterministicMemberId(safeWsId, ownerUid),
      data: {
        workspaceId: safeWsId,
        userId: ownerUid,
        displayName: clampStr(ownerName || 'Workspace Owner', 80),
        email: clampStr(ownerEmail, 160),
        title: 'Workspace Owner',
        role: 'Owner',
        status: 'Active',
        canApproveExternal: true,
      },
    });
  }

  const mapWs = (wsId: unknown): string | null => {
    const key = String(wsId || '');
    return wsIdMap.get(key) || null;
  };

  // Projects
  const projectIdMap = new Map<string, string>();
  for (const prj of (localState.projects || []).slice(0, 100)) {
    const wsId = mapWs(prj.workspaceId);
    if (!wsId || !prj.name) {
      warnings.push(`Skipped invalid project (${String(prj.id || 'unknown')}).`);
      continue;
    }
    const rawPid = sanitizeDocId(prj.id, 'prj');
    const id = scopeDocIdForUser(rawPid, 'prj', ownerUid, Boolean(wsScopedFlag.get(wsId)));
    projectIdMap.set(rawPid, id);
    const status =
      prj.status === 'Active' || prj.status === 'On Hold' || prj.status === 'Completed'
        ? prj.status
        : 'Planning';
    writes.push({
      collection: 'projects',
      id,
      data: {
        workspaceId: wsId,
        name: clampStr(prj.name, 120),
        description: clampStr(prj.description, 800),
        status,
        ownerName: clampStr(prj.ownerName || ownerName, 80),
        memberIds: Array.isArray(prj.memberIds) ? prj.memberIds.slice(0, 50) : [],
        agentIds: Array.isArray(prj.agentIds) ? prj.agentIds.slice(0, 50) : [],
        sharedNotes: clampStr(prj.sharedNotes, 4000),
        targetDate: clampStr(prj.targetDate, 32),
        createdBy: ownerUid,
      },
    });
  }

  // Tasks
  const taskIdMap = new Map<string, string>();
  for (const task of (localState.tasks || []).slice(0, 200)) {
    const wsId = mapWs(task.workspaceId);
    if (!wsId || !task.title) {
      warnings.push(`Skipped invalid task (${String(task.id || 'unknown')}).`);
      continue;
    }
    const rawTid = sanitizeDocId(task.id, 'tsk');
    const id = scopeDocIdForUser(rawTid, 'tsk', ownerUid, Boolean(wsScopedFlag.get(wsId)));
    taskIdMap.set(rawTid, id);
    const validTaskStatuses = new Set([
      'Backlog', 'To Do', 'Pending', 'In Progress', 'Running',
      'In Review', 'Approved', 'Rejected', 'Changes Requested',
      'Blocked', 'Completed', 'Failed',
    ]);
    const validBoardStatuses = new Set([
      'Backlog', 'To Do', 'In Progress', 'In Review', 'Completed', 'Blocked',
    ]);
    const normalizedStatus = validTaskStatuses.has(String(task.status || '')) ? task.status : 'To Do';
    const data: Record<string, unknown> = {
      workspaceId: wsId,
      title: clampStr(task.title, 160),
      description: clampStr(task.description, 1500),
      priority: ['Low', 'Medium', 'High', 'Urgent'].includes(task.priority) ? task.priority : 'Medium',
      status: normalizedStatus,
      assigneeType: task.assigneeType === 'human' ? 'human' : 'agent',
      assigneeId: clampStr(task.assigneeId, 128),
      assigneeName: clampStr(task.assigneeName || 'Unassigned', 80),
      demoCreditsEstimated: Math.max(0, Math.min(5000, Number(task.demoCreditsEstimated || 0))),
      dueDate: clampStr(task.dueDate, 32),
      dependencies: Array.isArray(task.dependencies) ? task.dependencies.slice(0, 30) : [],
      requiresHumanApproval: Boolean(task.requiresHumanApproval),
      approvalGranted: Boolean(task.approvalGranted),
      attempts: Math.max(0, Math.min(100, Number(task.attempts || 0))),
      createdBy: ownerUid,
    };
    if (task.projectId) {
      const pid = projectIdMap.get(sanitizeDocId(task.projectId, 'prj'));
      if (pid) data.projectId = pid;
    }
    if (task.boardStatus && validBoardStatuses.has(String(task.boardStatus))) {
      data.boardStatus = task.boardStatus;
    }
    if (task.reviewNote) data.reviewNote = clampStr(task.reviewNote, 1000);
    if (task.revisionInstructions) data.revisionInstructions = clampStr(task.revisionInstructions, 1000);
    if (task.deliverableSummary) data.deliverableSummary = clampStr(task.deliverableSummary, 2000);
    writes.push({ collection: 'tasks', id, data });
  }

  // Team Chat Messages (immutable body)
  for (const msg of (localState.messages || []).slice(0, 200)) {
    const wsId = mapWs(msg.workspaceId);
    if (!wsId || !msg.body?.trim()) {
      continue;
    }
    const id = scopeDocIdForUser(msg.id, 'msg', ownerUid, Boolean(wsScopedFlag.get(wsId)));
    const channelType = msg.channelType === 'project' && msg.projectId ? 'project' : 'workspace';
    const data: Record<string, unknown> = {
      workspaceId: wsId,
      channelType,
      body: clampStr(msg.body, 2000),
      senderId: ownerUid,
      senderName: clampStr(msg.senderName || ownerName, 80),
      senderRole: normalizeCloudRole(msg.senderRole),
      readByIds: [ownerUid],
      createdBy: ownerUid,
    };
    if (channelType === 'project' && msg.projectId) {
      const rawPid = sanitizeDocId(msg.projectId, 'prj');
      data.projectId = projectIdMap.get(rawPid) || scopeDocIdForUser(rawPid, 'prj', ownerUid, Boolean(wsScopedFlag.get(wsId)));
    }
    writes.push({ collection: 'messages', id, data });
  }

  // Notifications
  const validNotificationTypes = new Set([
    'member_joined', 'task_assigned', 'task_reassigned', 'agent_started',
    'agent_completed', 'review_requested', 'review_decided', 'project_updated', 'message_received',
  ]);
  for (const ntf of (localState.notifications || []).slice(0, 100)) {
    const wsId = mapWs(ntf.workspaceId);
    if (!wsId || !ntf.title) continue;
    const id = scopeDocIdForUser(ntf.id, 'ntf', ownerUid, Boolean(wsScopedFlag.get(wsId)));
    const safeType = validNotificationTypes.has(String(ntf.type || '')) ? ntf.type : 'project_updated';
    writes.push({
      collection: 'notifications',
      id,
      data: {
        workspaceId: wsId,
        type: safeType,
        title: clampStr(ntf.title, 160),
        detail: clampStr(ntf.detail, 500),
        targetRoute: clampStr(ntf.targetRoute || 'dashboard', 40),
        ...(ntf.targetId ? { targetId: clampStr(ntf.targetId, 128) } : {}),
        read: Boolean(ntf.read),
        createdBy: ownerUid,
      },
    });
  }

  // Reviews (append-only)
  for (const rev of (localState.reviews || []).slice(0, 100)) {
    const wsId = mapWs(rev.workspaceId);
    if (!wsId || !rev.taskId || !rev.notes) continue;
    const scoped = Boolean(wsScopedFlag.get(wsId));
    const id = scopeDocIdForUser(rev.id, 'rev', ownerUid, scoped);
    const rawTid = sanitizeDocId(rev.taskId, 'tsk');
    writes.push({
      collection: 'reviews',
      id,
      data: {
        id,
        workspaceId: wsId,
        taskId: taskIdMap.get(rawTid) || scopeDocIdForUser(rawTid, 'tsk', ownerUid, scoped),
        taskTitle: clampStr(rev.taskTitle || rev.taskId, 160),
        ...(rev.agentId ? { agentId: clampStr(rev.agentId, 80) } : {}),
        ...(rev.agentName ? { agentName: clampStr(rev.agentName, 80) } : {}),
        reviewerUid: ownerUid,
        reviewerName: clampStr(rev.reviewerName || ownerName, 80),
        reviewerRole: normalizeCloudRole(rev.reviewerRole),
        decision:
          rev.decision === 'Rejected' || rev.decision === 'Changes Requested'
            ? rev.decision
            : 'Approved',
        notes: clampStr(rev.notes, 1000),
        ...(rev.revisionInstructions
          ? { revisionInstructions: clampStr(rev.revisionInstructions, 1000) }
          : {}),
        ...(rev.outputSnapshot ? { outputSnapshot: clampStr(rev.outputSnapshot, 500) } : {}),
      },
    });
  }

  // Invitations (deterministic ID prevents duplicate pending invites; never migrate Owner invites)
  for (const inv of (localState.invitations || []).slice(0, 50)) {
    const wsId = mapWs(inv.workspaceId);
    const email = clampStr(inv.email, 160).toLowerCase();
    if (!wsId || !email || !email.includes('@')) continue;
    if (inv.status !== 'Pending In-App') continue;
    const role = normalizeCloudRole(inv.role);
    if (role === 'Owner') continue;
    const id = deterministicInviteId(wsId, email);
    writes.push({
      collection: 'invitations',
      id,
      data: {
        id,
        workspaceId: wsId,
        email,
        name: clampStr(inv.name || email.split('@')[0], 80),
        role,
        invitedBy: clampStr(inv.invitedBy || ownerName, 80),
        invitedByUid: ownerUid,
        status: 'Pending In-App',
        deliveryMode: 'in_app_only',
        emailSent: false,
        resendCount: 0,
      },
    });
  }

  // Activity Logs (append-only)
  const validAuditCategories = new Set([
    'Auth', 'Workspace', 'Agent', 'Workflow', 'Team',
    'Security', 'Approval', 'Execution', 'Project', 'Collaboration',
  ]);
  const validAuditOutcomes = new Set(['Allowed', 'Blocked', 'Pending Approval', 'Recorded']);
  for (const log of (localState.auditLogs || []).slice(0, 100)) {
    const wsId = mapWs(log.workspaceId);
    if (!wsId || !log.action) continue;
    const id = scopeDocIdForUser(log.id, 'aud', ownerUid, Boolean(wsScopedFlag.get(wsId)));
    const safeCategory = validAuditCategories.has(String(log.category || '')) ? log.category : 'Workspace';
    const safeOutcome = validAuditOutcomes.has(String(log.outcome || '')) ? log.outcome : 'Recorded';
    writes.push({
      collection: 'activity_logs',
      id,
      data: {
        workspaceId: wsId,
        actor: clampStr(log.actor || ownerName, 80),
        actorRole: normalizeCloudRole(log.actorRole),
        action: clampStr(log.action, 160),
        category: safeCategory,
        outcome: safeOutcome,
        detail: clampStr(log.detail, 600),
        createdBy: ownerUid,
      },
    });
  }

  const seen = new Set<string>();
  const uniqueWrites: PreparedWrite[] = [];
  for (const w of writes) {
    const key = `${w.collection}/${w.id}`;
    if (seen.has(key)) {
      warnings.push(`Collapsed duplicate local record: ${key}`);
      continue;
    }
    seen.add(key);
    uniqueWrites.push(w);
  }

  return {
    writes: uniqueWrites,
    workspaceIds: migratedWsIds,
    workspaceIdMap: exportedWsMap,
    validationWarnings: warnings,
  };
}

/**
 * Safe, idempotent, recoverable one-time migration from localStorage to Firestore.
 * NEVER deletes original localStorage data until read-back verification confirms success.
 */
export async function runLocalToFirestoreMigration(
  localState: Partial<AppState>,
  onProgress: (p: MigrationProgress) => void
): Promise<MigrationRecord> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Firebase Auth before migrating local data to Firestore.');
  }

  onProgress({
    phase: 'validating',
    message: 'Validating local workspace records…',
    total: 0,
    processed: 0,
    migrated: 0,
    skipped: 0,
    errors: [],
  });

  const previousRecord = getMigrationRecord(user.uid);
  const completedBatches = new Set<string>(previousRecord?.completedBatchKeys || []);

  // Phase 0: List workspaces the authenticated user already belongs to (never throws on missing doc!)
  const ownedCloudWorkspaceIds = new Set<string>();
  try {
    const wsQuery = query(collection(db, 'workspaces'), where('memberIds', 'array-contains', user.uid));
    const snap = await getDocs(wsQuery);
    snap.docs.forEach((d) => ownedCloudWorkspaceIds.add(d.id));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const code = extractFirestoreErrorCode(err);
    const failMsg = `Ownership pre-check failed (list workspaces) [code: ${code}]: ${msg.slice(0, 200)}. No data was written. Local backup preserved.`;
    const failRec: MigrationRecord = {
      status: 'partial_failed',
      uid: user.uid,
      completedAt: new Date().toISOString(),
      migrated: 0,
      skipped: 0,
      workspaceIds: previousRecord?.workspaceIds || [],
      workspaceIdMap: previousRecord?.workspaceIdMap,
      completedBatchKeys: [...completedBatches],
      errors: [failMsg],
    };
    saveMigrationRecord(user.uid, failRec);
    onProgress({
      phase: 'failed',
      message: failMsg,
      total: 0,
      processed: 0,
      migrated: 0,
      skipped: 0,
      errors: failRec.errors,
    });
    return failRec;
  }
  try {
    const ownerQuery = query(collection(db, 'workspaces'), where('ownerId', '==', user.uid));
    const ownerSnap = await getDocs(ownerQuery);
    ownerSnap.docs.forEach((d) => ownedCloudWorkspaceIds.add(d.id));
  } catch {
    // Non-fatal on older published rules
  }

  const { writes, workspaceIds, workspaceIdMap, validationWarnings } = prepareMigrationWrites(
    localState,
    user.uid,
    user.email || '',
    user.displayName || user.email?.split('@')[0] || 'Workspace Owner',
    {
      ownedCloudWorkspaceIds,
      existingWorkspaceIdMap: previousRecord?.workspaceIdMap,
    }
  );

  // Deduplicate by (collection, id)
  const seen = new Set<string>();
  const uniqueWrites = writes.filter((w) => {
    const key = `${w.collection}/${w.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  let migrated = 0;
  let skipped = 0;
  const warnings: string[] = [...validationWarnings];
  const errors: string[] = [];
  const toCreate: PreparedWrite[] = [];

  // Phase 1: Skip workspaces already owned by this user; never blindly overwrite existing cloud docs
  const existingWsIds = new Set<string>();
  const wsWrites = uniqueWrites.filter((w) => w.collection === 'workspaces');
  const otherWrites = uniqueWrites.filter((w) => w.collection !== 'workspaces');

  for (const item of wsWrites) {
    if (ownedCloudWorkspaceIds.has(item.id)) {
      existingWsIds.add(item.id);
      skipped += 1;
    } else {
      toCreate.push(item);
    }
  }

  // Build existing doc ID sets via one query per (workspace, collection) instead of N getDoc probes
  // Avoids permission-denied errors on missing docs under strict rules and drastically cuts read units
  const existingDocKeys = new Set<string>();
  const childCollections = new Set<string>(otherWrites.map((w) => w.collection));
  for (const wsId of existingWsIds) {
    for (const colName of childCollections) {
      if (colName === 'workspace_members') continue; // checked directly below for exact ownership status
      try {
        const snap = await getDocs(query(collection(db, colName), where('workspaceId', '==', wsId)));
        snap.docs.forEach((d) => existingDocKeys.add(`${colName}/${d.id}`));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const code = extractFirestoreErrorCode(err);
        if (code === 'permission-denied') {
          const failMsg = `Firestore rule denied listing "${colName}" for workspace "${wsId}" [code: ${code}]: ${msg.slice(0, 180)}. Confirm published firestore.rules match local schema. Local backup preserved.`;
          errors.push(failMsg);
          const failRec: MigrationRecord = {
            status: 'partial_failed',
            uid: user.uid,
            completedAt: new Date().toISOString(),
            migrated,
            skipped,
            workspaceIds,
            workspaceIdMap,
            completedBatchKeys: [...completedBatches],
            errors,
            warnings,
          };
          saveMigrationRecord(user.uid, failRec);
          onProgress({
            phase: 'failed',
            message: failMsg,
            total: uniqueWrites.length,
            processed: wsWrites.length,
            migrated,
            skipped,
            errors,
          });
          return failRec;
        }
        errors.push(`Skipped duplicate list error (${colName} in ${wsId}): ${msg.slice(0, 120)}`);
      }
    }
  }

  for (let i = 0; i < otherWrites.length; i += 1) {
    const item = otherWrites[i];
    const wsId = String(item.data.workspaceId || '');
    // Skip duplicate lookup if workspace is brand-new (cannot have cloud duplicates yet)
    if (!existingWsIds.has(wsId)) {
      toCreate.push(item);
      continue;
    }
    if (item.collection !== 'workspace_members') {
      if (existingDocKeys.has(`${item.collection}/${item.id}`)) {
        skipped += 1;
      } else {
        toCreate.push(item);
      }
      continue;
    }
    const opLabel = `get ${item.collection}/${item.id}`;
    try {
      const snap = await getDoc(doc(db, item.collection, item.id));
      if (snap.exists()) {
        skipped += 1;
      } else {
        toCreate.push(item);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = extractFirestoreErrorCode(err);
      if (code === 'permission-denied') {
        let diagSuffix = '';
        try {
          const wsSnap = await getDoc(doc(db, 'workspaces', wsId));
          if (wsSnap.exists()) {
            const wsOwnerId = String(wsSnap.data()?.ownerId || '');
            diagSuffix =
              wsOwnerId === user.uid
                ? ` Workspace "${wsId}" exists and is owned by your UID (${user.uid}), so "${item.id}" appears missing or inactive in Firestore. Publish the updated firestore.rules so missing owner memberships can be repaired cleanly.`
                : ` Workspace "${wsId}" exists under ownerId "${wsOwnerId}" rather than your UID (${user.uid}).`;
          }
        } catch {
          // keep base message if workspace read also fails
        }
        const failMsg = `Firestore rule denied "${opLabel}" [code: ${code}]. Verify membership in workspace "${wsId}" and confirm published firestore.rules match local schema.${diagSuffix} Local backup preserved.`;
        errors.push(failMsg);
        const failRec: MigrationRecord = {
          status: 'partial_failed',
          uid: user.uid,
          completedAt: new Date().toISOString(),
          migrated,
          skipped,
          workspaceIds,
          workspaceIdMap,
          completedBatchKeys: [...completedBatches],
          errors,
          warnings,
        };
        saveMigrationRecord(user.uid, failRec);
        onProgress({
          phase: 'failed',
          message: failMsg,
          total: uniqueWrites.length,
          processed: wsWrites.length + i + 1,
          migrated,
          skipped,
          errors,
        });
        return failRec;
      }
      errors.push(`Skipped pre-check error (${opLabel}): ${msg.slice(0, 120)}`);
    }
    if (i % 10 === 0 || i === otherWrites.length - 1) {
      onProgress({
        phase: 'validating',
        message: `Checking cloud duplicates (${wsWrites.length + i + 1}/${uniqueWrites.length})…`,
        total: uniqueWrites.length,
        processed: wsWrites.length + i + 1,
        migrated: 0,
        skipped,
        errors,
      });
    }
  }

  // Phase 2: commit chunked atomic batches (workspaces + owner membership go FIRST in batch 0!)
  const bootstrapBatch = toCreate.filter(
    (w) => w.collection === 'workspaces' || w.collection === 'workspace_members'
  );
  const childWrites = toCreate.filter(
    (w) => w.collection !== 'workspaces' && w.collection !== 'workspace_members'
  );
  const chunks: { key: string; items: PreparedWrite[] }[] = [];
  if (bootstrapBatch.length > 0) {
    chunks.push({ key: 'bootstrap', items: bootstrapBatch });
  }
  for (let i = 0; i < childWrites.length; i += CHUNK_SIZE) {
    const slice = childWrites.slice(i, i + CHUNK_SIZE);
    chunks.push({ key: `children_${Math.floor(i / CHUNK_SIZE)}_${slice[0].collection}_${slice[0].id}`, items: slice });
  }

  let processed = skipped;
  for (let c = 0; c < chunks.length; c += 1) {
    const chunkObj = chunks[c];
    const chunk = chunkObj.items;
    if (completedBatches.has(chunkObj.key)) {
      skipped += chunk.length;
      processed += chunk.length;
      continue;
    }
    const batch = writeBatch(db);
    for (const item of chunk) {
      const ref = doc(db, item.collection, item.id);
      const stamped: Record<string, unknown> = { ...item.data };
      if (item.collection === 'workspace_members') {
        stamped.joinedAt = serverTimestamp();
      } else {
        stamped.createdAt = serverTimestamp();
        stamped.updatedAt = serverTimestamp();
      }
      batch.set(ref, stamped);
    }
    try {
      await batch.commit();
      completedBatches.add(chunkObj.key);
      migrated += chunk.length;
      processed += chunk.length;
      saveMigrationRecord(user.uid, {
        status: 'partial_failed',
        uid: user.uid,
        completedAt: new Date().toISOString(),
        migrated,
        skipped,
        workspaceIds,
        workspaceIdMap,
        completedBatchKeys: [...completedBatches],
        errors,
        warnings,
      });
      onProgress({
        phase: 'migrating',
        message: `Migrating batch ${c + 1}/${chunks.length} (${migrated} written, ${skipped} skipped)…`,
        total: uniqueWrites.length,
        processed,
        migrated,
        skipped,
        errors,
      });
    } catch (err) {
      const sampleTargets = chunk.slice(0, 4).map((x) => `${x.collection}/${x.id}`).join(', ');
      const msg = err instanceof Error ? err.message : String(err);
      const code = extractFirestoreErrorCode(err);
      const isPermDenied = code === 'permission-denied';
      const hint =
        isPermDenied && chunkObj.key === 'bootstrap'
          ? ' Possible causes: (1) a workspace or membership doc with the same ID already exists in Firestore with a different ownerId/memberIds, (2) published firestore.rules differ from local firestore.rules, or (3) required timestamp/field validation was rejected. No existing cloud docs were overwritten.'
          : '';
      const errDetail = `Batch ${c + 1} (${sampleTargets}${chunk.length > 4 ? ', …' : ''}) failed [code: ${code}]: ${msg.slice(0, 200)}${hint}`;
      errors.push(errDetail);
      const failRec: MigrationRecord = {
        status: 'partial_failed',
        uid: user.uid,
        completedAt: new Date().toISOString(),
        migrated,
        skipped,
        workspaceIds,
        workspaceIdMap,
        completedBatchKeys: [...completedBatches],
        errors,
        warnings,
      };
      saveMigrationRecord(user.uid, failRec);
      onProgress({
        phase: 'failed',
        message: `Migration stopped on batch ${c + 1} (${sampleTargets}). Original local data was preserved safely.`,
        total: uniqueWrites.length,
        processed,
        migrated,
        skipped,
        errors,
      });
      return failRec;
    }
  }

  // Phase 3: read-back verification on primary workspace document before marking complete
  onProgress({
    phase: 'verifying',
    message: 'Verifying migrated workspace records in Firestore…',
    total: uniqueWrites.length,
    processed: uniqueWrites.length,
    migrated,
    skipped,
    errors,
  });

  if (workspaceIds.length > 0) {
    try {
      const check = await getDoc(doc(db, 'workspaces', workspaceIds[0]));
      if (!check.exists()) {
        const errMsg = 'Verification failed: primary workspace could not be read back from Firestore.';
        const failRec: MigrationRecord = {
          status: 'partial_failed',
          uid: user.uid,
          completedAt: new Date().toISOString(),
          migrated,
          skipped,
          workspaceIds,
          workspaceIdMap,
          completedBatchKeys: [...completedBatches],
          errors: [...errors, errMsg],
        };
        saveMigrationRecord(user.uid, failRec);
        onProgress({
          phase: 'failed',
          message: errMsg,
          total: uniqueWrites.length,
          processed: uniqueWrites.length,
          migrated,
          skipped,
          errors: failRec.errors,
        });
        return failRec;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = extractFirestoreErrorCode(err);
      const errMsg = `Verification read-back blocked for workspaces/${workspaceIds[0]} [code: ${code}]: ${msg.slice(0, 180)}`;
      const failRec: MigrationRecord = {
        status: 'partial_failed',
        uid: user.uid,
        completedAt: new Date().toISOString(),
        migrated,
        skipped,
        workspaceIds,
        workspaceIdMap,
        completedBatchKeys: [...completedBatches],
        errors: [...errors, errMsg],
      };
      saveMigrationRecord(user.uid, failRec);
      onProgress({
        phase: 'failed',
        message: errMsg,
        total: uniqueWrites.length,
        processed: uniqueWrites.length,
        migrated,
        skipped,
        errors: failRec.errors,
      });
      return failRec;
    }
  }

  const record: MigrationRecord = {
    status: 'completed',
    uid: user.uid,
    completedAt: new Date().toISOString(),
    migrated,
    skipped,
    workspaceIds,
    workspaceIdMap,
    completedBatchKeys: [...completedBatches],
    errors,
    warnings,
  };
  saveMigrationRecord(user.uid, record);
  onProgress({
    phase: 'completed',
    message: `Cloud migration verified (${migrated} written, ${skipped} already existed). Local backup preserved.`,
    total: uniqueWrites.length,
    processed: uniqueWrites.length,
    migrated,
    skipped,
    errors,
  });
  return record;
}
