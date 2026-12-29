import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from './firebase';

const MAX_LIST = 50;

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required before accessing Firestore.');
  }
  return uid;
}

function clamp(val: string, max: number): string {
  return String(val || '').trim().slice(0, max);
}

// ---------------------------------------------------------------------------
// 1. Users (owner-only profile read/update)
// ---------------------------------------------------------------------------
export async function getUserProfile(uid: string) {
  requireUid();
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateOwnUserSettings(patch: {
  displayName?: string;
  theme?: 'dark' | 'light';
  defaultTimezone?: string;
  requireApprovalBeforeExternal?: boolean;
  notifyOnTaskReview?: boolean;
}) {
  const uid = requireUid();
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.displayName) payload.displayName = clamp(patch.displayName, 80);
  if (patch.theme) payload['settings.theme'] = patch.theme;
  if (patch.defaultTimezone) payload['settings.defaultTimezone'] = clamp(patch.defaultTimezone, 64);
  if (typeof patch.requireApprovalBeforeExternal === 'boolean') {
    payload['settings.requireApprovalBeforeExternal'] = patch.requireApprovalBeforeExternal;
  }
  if (typeof patch.notifyOnTaskReview === 'boolean') {
    payload['settings.notifyOnTaskReview'] = patch.notifyOnTaskReview;
  }
  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// 2. Workspaces & 3. Workspace Members
// ---------------------------------------------------------------------------
export async function createWorkspaceRecord(input: {
  id: string;
  name: string;
  industry: string;
  description: string;
}) {
  const uid = requireUid();
  const maxWsLen = Math.max(8, 127 - uid.length);
  const wsId = clamp(input.id, maxWsLen).replace(/[^a-zA-Z0-9_-]/g, '-');
  const wsPath = `workspaces/${wsId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', wsId), {
      id: wsId,
      name: clamp(input.name, 100),
      industry: clamp(input.industry, 80),
      description: clamp(input.description, 400),
      ownerId: uid,
      memberIds: [uid],
      plan: 'Free Demo',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspace_members', `${wsId}_${uid}`), {
      workspaceId: wsId,
      userId: uid,
      displayName: clamp(auth.currentUser?.displayName || 'Owner', 80),
      email: clamp(auth.currentUser?.email || '', 160),
      role: 'Owner',
      status: 'Active',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, wsPath);
  }
}

export async function listUserWorkspaces() {
  const uid = requireUid();
  const path = 'workspaces';
  try {
    const q = query(collection(db, path), where('memberIds', 'array-contains', uid), limit(MAX_LIST));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listWorkspaceMembers(workspaceId: string) {
  requireUid();
  const path = 'workspace_members';
  try {
    const q = query(collection(db, path), where('workspaceId', '==', workspaceId), limit(MAX_LIST));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Scoped Workspace Collection Helpers (4–12)
// ---------------------------------------------------------------------------
async function listByWorkspace(colName: string, workspaceId: string) {
  requireUid();
  try {
    const q = query(collection(db, colName), where('workspaceId', '==', workspaceId), limit(MAX_LIST));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

async function createInWorkspace(colName: string, workspaceId: string, data: Record<string, unknown>) {
  const uid = requireUid();
  try {
    const ref = await addDoc(collection(db, colName), {
      ...data,
      workspaceId: clamp(workspaceId, 80),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colName);
  }
}

// 4. agents
export const listAgents = (workspaceId: string) => listByWorkspace('agents', workspaceId);
export const createAgent = (workspaceId: string, agent: { name: string; role: string; description: string; status: string }) =>
  createInWorkspace('agents', workspaceId, {
    name: clamp(agent.name, 80),
    role: clamp(agent.role, 80),
    description: clamp(agent.description, 500),
    status: clamp(agent.status, 32),
  });

// 5. projects
export const listProjects = (workspaceId: string) => listByWorkspace('projects', workspaceId);
export const createProject = (workspaceId: string, project: { name: string; description: string; status: string; targetDate: string }) =>
  createInWorkspace('projects', workspaceId, {
    name: clamp(project.name, 120),
    description: clamp(project.description, 800),
    status: clamp(project.status, 32),
    targetDate: clamp(project.targetDate, 32),
  });

// 6. tasks
export const listTasks = (workspaceId: string) => listByWorkspace('tasks', workspaceId);
export const createTask = (workspaceId: string, task: { title: string; description: string; priority: string; status: string; projectId?: string }) =>
  createInWorkspace('tasks', workspaceId, {
    title: clamp(task.title, 160),
    description: clamp(task.description, 1500),
    priority: clamp(task.priority, 20),
    status: clamp(task.status, 32),
    projectId: clamp(task.projectId || '', 80),
  });

// 7. workflows
export const listWorkflows = (workspaceId: string) => listByWorkspace('workflows', workspaceId);
export const createWorkflowDoc = (workspaceId: string, wf: { name: string; description: string; status: string; triggerType: string }) =>
  createInWorkspace('workflows', workspaceId, {
    name: clamp(wf.name, 120),
    description: clamp(wf.description, 500),
    status: clamp(wf.status, 32),
    triggerType: clamp(wf.triggerType, 40),
  });

// 8. workflow_executions
export const listWorkflowExecutions = (workspaceId: string) => listByWorkspace('workflow_executions', workspaceId);
export const logWorkflowExecution = (workspaceId: string, exec: { workflowId: string; status: string; triggerEvent: string; durationMs: number }) =>
  createInWorkspace('workflow_executions', workspaceId, {
    workflowId: clamp(exec.workflowId, 80),
    status: clamp(exec.status, 32),
    triggerEvent: clamp(exec.triggerEvent, 40),
    durationMs: Math.max(0, Math.min(3600000, Math.round(exec.durationMs || 0))),
  });

// 9. messages
export const listMessages = (workspaceId: string) => listByWorkspace('messages', workspaceId);
export const createMessage = (workspaceId: string, msg: { body: string; channelType: 'workspace' | 'project'; projectId?: string }) =>
  createInWorkspace('messages', workspaceId, {
    body: clamp(msg.body, 2000),
    channelType: msg.channelType,
    projectId: clamp(msg.projectId || '', 80),
  });

// 10. notifications
export const listNotifications = (workspaceId: string) => listByWorkspace('notifications', workspaceId);
export const createNotification = (workspaceId: string, notif: { title: string; detail: string; type: string }) =>
  createInWorkspace('notifications', workspaceId, {
    title: clamp(notif.title, 160),
    detail: clamp(notif.detail, 500),
    type: clamp(notif.type, 40),
    read: false,
  });

// 11. activity_logs
export const listActivityLogs = (workspaceId: string) => listByWorkspace('activity_logs', workspaceId);
export const createActivityLog = (workspaceId: string, entry: { action: string; category: string; outcome: string; detail: string }) =>
  createInWorkspace('activity_logs', workspaceId, {
    action: clamp(entry.action, 160),
    category: clamp(entry.category, 40),
    outcome: clamp(entry.outcome, 40),
    detail: clamp(entry.detail, 600),
  });

// 12. usage_records
export const listUsageRecords = (workspaceId: string) => listByWorkspace('usage_records', workspaceId);
export const createUsageRecord = (workspaceId: string, usage: { operation: string; provider: string; model: string; estimatedTokens: number; isSimulated: boolean }) =>
  createInWorkspace('usage_records', workspaceId, {
    operation: clamp(usage.operation, 40),
    provider: clamp(usage.provider, 40),
    model: clamp(usage.model, 60),
    estimatedTokens: Math.max(0, Math.min(2000000, Math.round(usage.estimatedTokens || 0))),
    isSimulated: Boolean(usage.isSimulated),
  });

// ---------------------------------------------------------------------------
// 13–15. Voice Command Center (conversations, messages, meetings)
// Returns honest { saved: boolean, error?: string } without faking success.
// ---------------------------------------------------------------------------
export async function saveVoiceConversationDoc(conv: {
  id: string;
  workspaceId: string;
  mode: 'voice_command' | 'ai_manager' | 'team_meeting';
  title: string;
  language: string;
  agentId?: string;
  status: 'active' | 'completed' | 'stopped';
  turnCount: number;
  summary?: string;
}): Promise<{ saved: boolean; error?: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { saved: false, error: 'Not signed in to Firebase Auth — kept in local session only.' };
  }
  const safeId = clamp(conv.id, 100);
  const safeWs = clamp(conv.workspaceId, 80);
  try {
    const ref = doc(db, 'voice_conversations', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: clamp(conv.title, 160),
        status: conv.status,
        turnCount: Math.max(0, Math.min(100, Math.round(conv.turnCount))),
        summary: clamp(conv.summary || '', 1500),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        id: safeId,
        workspaceId: safeWs,
        userId: uid,
        mode: conv.mode,
        title: clamp(conv.title, 160),
        language: clamp(conv.language, 16),
        status: conv.status,
        turnCount: Math.max(0, Math.min(100, Math.round(conv.turnCount))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (conv.agentId) payload.agentId = clamp(conv.agentId, 80);
      if (conv.summary) payload.summary = clamp(conv.summary, 1500);
      await setDoc(ref, payload);
    }
    return { saved: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { saved: false, error: msg.slice(0, 200) };
  }
}

export async function saveVoiceMessageDoc(msg: {
  id: string;
  conversationId: string;
  workspaceId: string;
  speakerType: 'user' | 'manager' | 'agent' | 'system';
  speakerName: string;
  agentId?: string;
  text: string;
  language: string;
  mode: 'voice_command' | 'ai_manager' | 'team_meeting';
}): Promise<{ saved: boolean; error?: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { saved: false, error: 'Not signed in to Firebase Auth — kept in local session only.' };
  }
  const safeId = clamp(msg.id, 100);
  try {
    const payload: Record<string, unknown> = {
      conversationId: clamp(msg.conversationId, 100),
      workspaceId: clamp(msg.workspaceId, 80),
      userId: uid,
      speakerType: msg.speakerType,
      speakerName: clamp(msg.speakerName, 80),
      text: clamp(msg.text, 3000),
      language: clamp(msg.language, 16),
      mode: msg.mode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (msg.agentId) payload.agentId = clamp(msg.agentId, 80);
    await setDoc(doc(db, 'voice_messages', safeId), payload);
    return { saved: true };
  } catch (err) {
    const msgErr = err instanceof Error ? err.message : String(err);
    return { saved: false, error: msgErr.slice(0, 200) };
  }
}

export async function saveVoiceMeetingDoc(meeting: {
  id: string;
  conversationId: string;
  workspaceId: string;
  objective: string;
  language: string;
  participantAgentIds: string[];
  summary: string;
  status: 'completed' | 'stopped' | 'blocked';
  turnCount: number;
  totalEstimatedTokens: number;
}): Promise<{ saved: boolean; error?: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { saved: false, error: 'Not signed in to Firebase Auth — kept in local session only.' };
  }
  const safeId = clamp(meeting.id, 100);
  try {
    await setDoc(doc(db, 'voice_meetings', safeId), {
      id: safeId,
      conversationId: clamp(meeting.conversationId, 100),
      workspaceId: clamp(meeting.workspaceId, 80),
      userId: uid,
      objective: clamp(meeting.objective, 800),
      language: clamp(meeting.language, 16),
      participantAgentIds: meeting.participantAgentIds.slice(0, 6).map((id) => clamp(id, 80)),
      summary: clamp(meeting.summary, 3000),
      status: meeting.status,
      turnCount: Math.max(0, Math.min(10, Math.round(meeting.turnCount))),
      totalEstimatedTokens: Math.max(0, Math.min(500000, Math.round(meeting.totalEstimatedTokens))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { saved: true };
  } catch (err) {
    const msgErr = err instanceof Error ? err.message : String(err);
    return { saved: false, error: msgErr.slice(0, 200) };
  }
}

