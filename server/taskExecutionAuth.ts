import type { VerifiedCaller } from './authMiddleware.ts';

export type TaskExecutionMode = 'live' | 'demo_simulated';
export type AgentAccessStatus = 'ok' | 'unverified' | 'mismatch' | 'forbidden' | 'unavailable';

export interface ExecutionAuthFailure {
  ok: false;
  status: number;
  code: string;
  error: string;
}

export interface ExecutionAuthSuccess {
  ok: true;
  userId: string;
  workspaceId: string;
  agentMemoryContext: string | undefined;
  privateContextLoaded: boolean;
}

export type ExecutionAuthResult = ExecutionAuthSuccess | ExecutionAuthFailure;

export interface ResolveExecutionOptions {
  mode: TaskExecutionMode;
  rawWorkspaceId: unknown;
  rawAgentId: unknown;
  hasAuthHeader: boolean;
  authenticate: () => Promise<VerifiedCaller | null>;
  verifyMembership: (
    workspaceId: string,
    caller: VerifiedCaller
  ) => Promise<{ allowed: boolean; code?: string; reason?: string }>;
  checkAgentAccess?: (
    workspaceId: string,
    agentId: string,
    caller: VerifiedCaller
  ) => Promise<AgentAccessStatus>;
  readAgentMemory: (workspaceId: string, agentId: string) => string;
  readLearningContext: (workspaceId: string, agentId: string) => string;
}

const WORKSPACE_ID_RE = /^[a-zA-Z0-9_-]{1,100}$/;
const AGENT_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
  'taskverse-ai-118c5';

export async function checkFirestoreAgentWorkspace(
  workspaceId: string,
  agentId: string,
  caller: VerifiedCaller,
  fetchImpl: typeof fetch = fetch
): Promise<AgentAccessStatus> {
  if (!agentId || caller.authSource !== 'firebase_auth') return 'ok';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/(default)/documents`;
  try {
    const res = await fetchImpl(`${baseUrl}/agents/${encodeURIComponent(agentId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${caller.rawToken}` },
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 200) {
      const doc = (await res.json()) as {
        fields?: { workspaceId?: { stringValue?: string } };
      };
      const docWorkspaceId = doc.fields?.workspaceId?.stringValue;
      if (docWorkspaceId && docWorkspaceId !== workspaceId) {
        return 'mismatch';
      }
      return 'ok';
    }
    if (res.status === 403 || res.status === 404) {
      // Missing docs and foreign docs both return 403 under existing().workspaceId rules;
      // memory lookups remain strictly composite-scoped to (workspaceId, agentId).
      return 'unverified';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function resolveExecutionAuthorizationAndContext(
  opts: ResolveExecutionOptions
): Promise<ExecutionAuthResult> {
  const workspaceId = typeof opts.rawWorkspaceId === 'string' ? opts.rawWorkspaceId.trim() : '';
  const agentId = typeof opts.rawAgentId === 'string' ? opts.rawAgentId.trim() : '';

  // Unauthenticated demo_simulated preview: never access any private workspace memory/learning store.
  if (opts.mode === 'demo_simulated' && !opts.hasAuthHeader) {
    return {
      ok: true,
      userId: 'demo-simulated',
      workspaceId: 'demo-preview',
      agentMemoryContext: undefined,
      privateContextLoaded: false,
    };
  }

  // All live requests and authenticated demo_simulated requests must verify caller identity,
  // workspace membership, and agent workspace alignment. Fail closed on any error.
  let caller: VerifiedCaller | null = null;
  try {
    caller = await opts.authenticate();
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'AUTHZ_UNAVAILABLE',
      error: 'Authentication could not be verified right now. Please try again in a moment.',
    };
  }
  if (!caller) {
    return {
      ok: false,
      status: 401,
      code: opts.hasAuthHeader ? 'AUTH_INVALID' : 'AUTH_REQUIRED',
      error: opts.hasAuthHeader
        ? 'Invalid or expired authentication token. Please sign in again.'
        : 'Authentication required. Please sign in to execute live agent tasks.',
    };
  }

  if (!workspaceId || !WORKSPACE_ID_RE.test(workspaceId)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_WORKSPACE_ID',
      error: 'A valid workspaceId is required.',
    };
  }

  if (agentId && !AGENT_ID_RE.test(agentId)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_AGENT_ID',
      error: 'Invalid agentId format.',
    };
  }

  let membership: { allowed: boolean; code?: string; reason?: string };
  try {
    membership = await opts.verifyMembership(workspaceId, caller);
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'AUTHZ_UNAVAILABLE',
      error: 'Workspace authorization could not be verified right now. Please try again in a moment.',
    };
  }
  if (!membership.allowed) {
    const isUnavailable = membership.code === 'AUTHZ_UNAVAILABLE';
    return {
      ok: false,
      status: isUnavailable ? 503 : 403,
      code: membership.code || 'WORKSPACE_FORBIDDEN',
      error: membership.reason || 'Access denied: you are not authorized for this workspace.',
    };
  }

  if (agentId && opts.checkAgentAccess) {
    let agentStatus: AgentAccessStatus;
    try {
      agentStatus = await opts.checkAgentAccess(workspaceId, agentId, caller);
    } catch {
      return {
        ok: false,
        status: 503,
        code: 'AUTHZ_UNAVAILABLE',
        error: 'Agent authorization could not be verified right now. Please try again in a moment.',
      };
    }
    if (agentStatus === 'forbidden') {
      return {
        ok: false,
        status: 403,
        code: 'PRIVATE_AGENT_FORBIDDEN',
        error: 'You do not have access to execute this private agent.',
      };
    }
    if (agentStatus === 'mismatch') {
      return {
        ok: false,
        status: 403,
        code: 'AGENT_WORKSPACE_MISMATCH',
        error: 'The requested agent does not belong to the authorized workspace.',
      };
    }
    if (agentStatus === 'unavailable') {
      return {
        ok: false,
        status: 503,
        code: 'AUTHZ_UNAVAILABLE',
        error: 'Agent authorization could not be verified right now. Please try again in a moment.',
      };
    }
  }

  // demo_simulated never loads or embeds private persisted workspace memory/learning context.
  if (opts.mode === 'demo_simulated') {
    return {
      ok: true,
      userId: caller.uid,
      workspaceId,
      agentMemoryContext: undefined,
      privateContextLoaded: false,
    };
  }

  // Live execution: load strictly composite-scoped (workspaceId, agentId) private context
  // only after caller auth, workspace membership, and agent checks all succeeded.
  const rawMemoryContext = agentId ? opts.readAgentMemory(workspaceId, agentId) : '';
  const learningContext = agentId ? opts.readLearningContext(workspaceId, agentId) : '';
  const combined = [rawMemoryContext, learningContext].filter(Boolean).join('\n\n');

  return {
    ok: true,
    userId: caller.uid,
    workspaceId,
    agentMemoryContext: combined || undefined,
    privateContextLoaded: Boolean(combined),
  };
}
