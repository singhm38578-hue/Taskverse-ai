import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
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
  errors: string[];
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
 * Pure validator & mapper (safe to unit-test without network/Firestore).
 * Produces idempotent deterministic document IDs and enforces schema bounds.
 * Never trusts client-provided Owner/Admin privilege on unknown records.
 */
export function prepareMigrationWrites(
  localState: Partial<AppState>,
  ownerUid: string,
  ownerEmail: string,
  ownerName: string
): { writes: PreparedWrite[]; workspaceIds: string[]; validationWarnings: string[] } {
  const warnings: string[] = [];
  const workspaces = Array.isArray(localState.workspaces) ? localState.workspaces : [];
  if (workspaces.length === 0) {
    return { writes: [], workspaceIds: [], validationWarnings: ['No local workspaces found to migrate.'] };
  }

  const wsIdMap = new Map<string, string>();
  const writes: PreparedWrite[] = [];
  const migratedWsIds: string[] = [];

  for (const ws of workspaces.slice(0, 10)) {
    const rawId = String(ws.id || '').trim();
    const safeWsId = sanitizeDocId(rawId, 'ws');
    wsIdMap.set(rawId, safeWsId);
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
  const validProjectIds = new Set<string>();
  for (const prj of (localState.projects || []).slice(0, 100)) {
    const wsId = mapWs(prj.workspaceId);
    if (!wsId || !prj.name) {
      warnings.push(`Skipped invalid project (${String(prj.id || 'unknown')}).`);
      continue;
    }
    const id = sanitizeDocId(prj.id, 'prj');
    validProjectIds.add(id);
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
  for (const task of (localState.tasks || []).slice(0, 200)) {
    const wsId = mapWs(task.workspaceId);
    if (!wsId || !task.title) {
      warnings.push(`Skipped invalid task (${String(task.id || 'unknown')}).`);
      continue;
    }
    const id = sanitizeDocId(task.id, 'tsk');
    const data: Record<string, unknown> = {
      workspaceId: wsId,
      title: clampStr(task.title, 160),
      description: clampStr(task.description, 1500),
      priority: ['Low', 'Medium', 'High', 'Urgent'].includes(task.priority) ? task.priority : 'Medium',
      status: task.status || 'To Do',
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
      const pid = sanitizeDocId(task.projectId, 'prj');
      if (validProjectIds.has(pid)) data.projectId = pid;
    }
    if (task.boardStatus) data.boardStatus = task.boardStatus;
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
    const id = sanitizeDocId(msg.id, 'msg');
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
      data.projectId = sanitizeDocId(msg.projectId, 'prj');
    }
    writes.push({ collection: 'messages', id, data });
  }

  // Notifications
  for (const ntf of (localState.notifications || []).slice(0, 100)) {
    const wsId = mapWs(ntf.workspaceId);
    if (!wsId || !ntf.title) continue;
    const id = sanitizeDocId(ntf.id, 'ntf');
    writes.push({
      collection: 'notifications',
      id,
      data: {
        workspaceId: wsId,
        type: ntf.type || 'project_updated',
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
    const id = sanitizeDocId(rev.id, 'rev');
    writes.push({
      collection: 'reviews',
      id,
      data: {
        id,
        workspaceId: wsId,
        taskId: sanitizeDocId(rev.taskId, 'tsk'),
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
  for (const log of (localState.auditLogs || []).slice(0, 100)) {
    const wsId = mapWs(log.workspaceId);
    if (!wsId || !log.action) continue;
    const id = sanitizeDocId(log.id, 'aud');
    writes.push({
      collection: 'activity_logs',
      id,
      data: {
        workspaceId: wsId,
        actor: clampStr(log.actor || ownerName, 80),
        actorRole: normalizeCloudRole(log.actorRole),
        action: clampStr(log.action, 160),
        category: log.category || 'Workspace',
        outcome: log.outcome || 'Recorded',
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

  return { writes: uniqueWrites, workspaceIds: migratedWsIds, validationWarnings: warnings };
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

  const { writes, workspaceIds, validationWarnings } = prepareMigrationWrites(
    localState,
    user.uid,
    user.email || '',
    user.displayName || user.email?.split('@')[0] || 'Workspace Owner'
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
  const errors: string[] = [...validationWarnings];
  const toCreate: PreparedWrite[] = [];

  // Phase 1: check ONLY workspace docs first (child getDoc on non-existent workspaces throws
  // permission-denied in Firestore rules because resource.data is null!).
  const existingWsIds = new Set<string>();
  const wsWrites = uniqueWrites.filter((w) => w.collection === 'workspaces');
  const otherWrites = uniqueWrites.filter((w) => w.collection !== 'workspaces');

  for (let i = 0; i < wsWrites.length; i += 1) {
    const item = wsWrites[i];
    const opLabel = `get ${item.collection}/${item.id}`;
    try {
      const snap = await getDoc(doc(db, item.collection, item.id));
      if (snap.exists()) {
        existingWsIds.add(item.id);
        skipped += 1;
      } else {
        toCreate.push(item);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission-denied') || msg.toLowerCase().includes('insufficient permissions')) {
        // Doc may either not exist yet (Firestore denies get when rule checks resource.data.memberIds)
        // OR belong to another user. Let the atomic batch create validate ownership securely.
        toCreate.push(item);
        errors.push(`Pre-check skipped (${opLabel}): rules blocked read — batch will verify ownership strictly.`);
      } else {
        toCreate.push(item);
      }
    }
  }

  for (let i = 0; i < otherWrites.length; i += 1) {
    const item = otherWrites[i];
    const wsId = String(item.data.workspaceId || '');
    // Skip child duplicate getDoc if workspace is brand-new (cannot have cloud duplicates yet)
    if (!existingWsIds.has(wsId)) {
      toCreate.push(item);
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
      if (msg.toLowerCase().includes('permission-denied') || msg.toLowerCase().includes('insufficient permissions')) {
        const failMsg = `Firestore rule denied "${opLabel}". Verify membership in workspace "${wsId}" and deploy updated firestore.rules. Local backup preserved.`;
        const failRec: MigrationRecord = {
          status: 'partial_failed',
          uid: user.uid,
          completedAt: new Date().toISOString(),
          migrated: 0,
          skipped,
          workspaceIds,
          errors: [failMsg],
        };
        saveMigrationRecord(user.uid, failRec);
        onProgress({
          phase: 'failed',
          message: failMsg,
          total: uniqueWrites.length,
          processed: wsWrites.length + i + 1,
          migrated: 0,
          skipped,
          errors: failRec.errors,
        });
        return failRec;
      }
      toCreate.push(item);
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
  const chunks: PreparedWrite[][] = [];
  if (bootstrapBatch.length > 0) chunks.push(bootstrapBatch);
  for (let i = 0; i < childWrites.length; i += CHUNK_SIZE) {
    chunks.push(childWrites.slice(i, i + CHUNK_SIZE));
  }

  let processed = skipped;
  for (let c = 0; c < chunks.length; c += 1) {
    const chunk = chunks[c];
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
      migrated += chunk.length;
      processed += chunk.length;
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
      const errDetail = `Batch ${c + 1} (${sampleTargets}${chunk.length > 4 ? ', …' : ''}) failed: ${msg.slice(0, 200)}`;
      errors.push(errDetail);
      const failRec: MigrationRecord = {
        status: 'partial_failed',
        uid: user.uid,
        completedAt: new Date().toISOString(),
        migrated,
        skipped,
        workspaceIds,
        errors,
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
    errors,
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
