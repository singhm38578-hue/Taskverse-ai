import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type SecuritySeverity = 'info' | 'warning' | 'high' | 'critical';

export type SecurityEventType =
  | 'auth_login'
  | 'auth_login_failed'
  | 'auth_lockout'
  | 'auth_register'
  | 'auth_logout'
  | 'session_revoked'
  | 'sessions_revoked_all'
  | 'unauthorized_access'
  | 'permission_denied'
  | 'workspace_access_denied'
  | 'invitation_created'
  | 'invitation_responded'
  | 'member_role_changed'
  | 'member_removed'
  | 'agent_policy_updated'
  | 'agent_action_blocked'
  | 'agent_burst_warning'
  | 'data_exported'
  | 'account_deleted'
  | 'security_settings_updated';

export interface SecurityAuditEvent {
  id: string;
  workspaceId?: string;
  userId?: string;
  actorName: string;
  actorRole: string;
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  target: string;
  detail: string;
  ipHash?: string;
  outcome: 'allowed' | 'blocked' | 'recorded';
  timestamp: string;
}

export interface AgentToolCategoryDef {
  id: string;
  label: string;
  risk: 'low' | 'medium' | 'high';
  description: string;
}

export const AGENT_TOOL_CATEGORIES: AgentToolCategoryDef[] = [
  { id: 'research', label: 'Web & Document Research', risk: 'low', description: 'Read-only analysis, summarization, and planning.' },
  { id: 'drafting', label: 'Content Drafting', risk: 'low', description: 'Create internal drafts without publishing externally.' },
  { id: 'analysis', label: 'Data & Metrics Analysis', risk: 'low', description: 'Inspect authorized workspace reports and tasks.' },
  { id: 'internal_tasks', label: 'Internal Task Updates', risk: 'medium', description: 'Create or update task progress inside the workspace.' },
  { id: 'external_email', label: 'External Email / Messaging', risk: 'high', description: 'Send outbound messages to external recipients.' },
  { id: 'file_delete', label: 'File or Record Deletion', risk: 'high', description: 'Delete shared files, projects, or records.' },
  { id: 'financial_payment', label: 'Payments & Billing Actions', risk: 'high', description: 'Initiate spending, refunds, or invoices.' },
  { id: 'production_deploy', label: 'Production Deployment', risk: 'high', description: 'Push code, webhooks, or live site updates.' },
  { id: 'security_change', label: 'Security & Role Changes', risk: 'high', description: 'Modify permissions, roles, or access policies.' },
];

const VALID_TOOL_IDS = new Set(AGENT_TOOL_CATEGORIES.map((c) => c.id));

export interface AgentSecurityPolicy {
  workspaceId: string;
  allowedToolCategories: string[];
  requireApprovalForExternal: boolean;
  requireApprovalForDelete: boolean;
  requireApprovalForSecurity: boolean;
  maxRunsPerMinute: number;
  blockUnknownTools: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface SecurityWarningItem {
  id: string;
  severity: SecuritySeverity;
  category: 'auth' | 'access' | 'permissions' | 'agent';
  title: string;
  detail: string;
  count: number;
  lastSeenAt: string;
}

interface SecurityStoreShape {
  events: SecurityAuditEvent[];
  agentPolicies: AgentSecurityPolicy[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'security-center.json');
const MAX_EVENTS = 1200;

let storeCache: SecurityStoreShape | null = null;

function ensureLoaded(): SecurityStoreShape {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as Partial<SecurityStoreShape>;
      storeCache = {
        events: Array.isArray(parsed.events) ? parsed.events : [],
        agentPolicies: Array.isArray(parsed.agentPolicies) ? parsed.agentPolicies : [],
      };
      return storeCache;
    }
  } catch {
    // Non-fatal fallback
  }
  storeCache = { events: [], agentPolicies: [] };
  return storeCache;
}

function persistStore(): void {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(storeCache, null, 2), { mode: 0o600, encoding: 'utf8' });
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal
  }
}

export function hashIpAddress(rawIp: string | undefined): string | undefined {
  if (!rawIp || typeof rawIp !== 'string') return undefined;
  return crypto.createHash('sha256').update(`tv-ip:${rawIp.trim()}`).digest('hex').slice(0, 12);
}

export function summarizeUserAgent(rawUa: string | undefined): string {
  if (!rawUa || typeof rawUa !== 'string') return 'API / Unknown client';
  const ua = rawUa.slice(0, 240);
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
    ? 'Chrome'
    : ua.includes('Firefox/')
    ? 'Firefox'
    : ua.includes('Safari/')
    ? 'Safari'
    : ua.includes('curl')
    ? 'curl'
    : 'Browser/Client';
  const os = ua.includes('Android')
    ? 'Android'
    : ua.includes('iPhone') || ua.includes('iPad')
    ? 'iOS'
    : ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac OS')
    ? 'macOS'
    : ua.includes('Linux')
    ? 'Linux'
    : 'Unknown OS';
  return `${browser} · ${os}`;
}

export function recordSecurityEvent(input: {
  workspaceId?: string;
  userId?: string;
  actorName: string;
  actorRole: string;
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  target: string;
  detail: string;
  ipHash?: string;
  outcome: 'allowed' | 'blocked' | 'recorded';
}): SecurityAuditEvent {
  const store = ensureLoaded();
  const entry: SecurityAuditEvent = {
    id: `sec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    workspaceId: input.workspaceId,
    userId: input.userId,
    actorName: input.actorName.slice(0, 80),
    actorRole: input.actorRole.slice(0, 40),
    eventType: input.eventType,
    severity: input.severity,
    target: input.target.slice(0, 140),
    detail: input.detail.slice(0, 360),
    ipHash: input.ipHash,
    outcome: input.outcome,
    timestamp: new Date().toISOString(),
  };
  store.events.unshift(entry);
  if (store.events.length > MAX_EVENTS) store.events.splice(MAX_EVENTS);
  persistStore();
  return entry;
}

export function listSecurityEvents(params: {
  workspaceId?: string;
  userId?: string;
  eventType?: string;
  severity?: string;
  limit?: number;
}): SecurityAuditEvent[] {
  const store = ensureLoaded();
  const max = Math.min(200, Math.max(1, params.limit || 100));
  return store.events
    .filter((ev) => {
      if (params.workspaceId && params.userId) {
        if (ev.workspaceId !== params.workspaceId && ev.userId !== params.userId) return false;
      } else if (params.workspaceId) {
        if (ev.workspaceId !== params.workspaceId) return false;
      } else if (params.userId) {
        if (ev.userId !== params.userId) return false;
      }
      if (params.eventType && ev.eventType !== params.eventType) return false;
      if (params.severity && ev.severity !== params.severity) return false;
      return true;
    })
    .slice(0, max);
}

// ---------------------------------------------------------------------------
// Login Failure Tracking & Brute-Force Lockout (In-Memory Sliding Window)
// ---------------------------------------------------------------------------
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

interface LoginFailureBucket {
  timestamps: number[];
  lockedUntil: number;
}

const loginFailures = new Map<string, LoginFailureBucket>();

function failureKey(email: string, ipHash?: string): string {
  return `${email.toLowerCase()}::${ipHash || 'local'}`;
}

export function checkLoginLockout(email: string, ipHash?: string): { locked: boolean; retryAfterSeconds: number } {
  const key = failureKey(email, ipHash);
  const bucket = loginFailures.get(key);
  if (!bucket) return { locked: false, retryAfterSeconds: 0 };
  const now = Date.now();
  if (bucket.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.ceil((bucket.lockedUntil - now) / 1000),
    };
  }
  return { locked: false, retryAfterSeconds: 0 };
}

export function recordLoginFailure(email: string, ipHash?: string): { locked: boolean; attemptsInWindow: number } {
  const key = failureKey(email, ipHash);
  const now = Date.now();
  const bucket = loginFailures.get(key) || { timestamps: [], lockedUntil: 0 };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < LOGIN_WINDOW_MS);
  bucket.timestamps.push(now);
  let locked = false;
  if (bucket.timestamps.length >= MAX_LOGIN_FAILURES) {
    bucket.lockedUntil = now + LOCKOUT_MS;
    locked = true;
  }
  loginFailures.set(key, bucket);
  return { locked, attemptsInWindow: bucket.timestamps.length };
}

export function clearLoginFailures(email: string, ipHash?: string): void {
  loginFailures.delete(failureKey(email, ipHash));
}

// ---------------------------------------------------------------------------
// Registration Rate Limiting (In-Memory IP-Hashed Sliding Window)
// Prevents bulk local account creation and email enumeration abuse.
// ---------------------------------------------------------------------------
const REGISTER_WINDOW_MS = 15 * 60 * 1000;
const MAX_REGISTRATIONS_PER_IP = 5;
const MAX_REGISTER_BUCKETS = 10_000;
const registrationAttempts = new Map<string, number[]>();

function pruneRegisterBucket(ipKey: string, now: number): number[] {
  const existing = registrationAttempts.get(ipKey);
  if (!existing) return [];
  const active = existing.filter((t) => now - t < REGISTER_WINDOW_MS);
  if (active.length === 0) {
    registrationAttempts.delete(ipKey);
  } else {
    registrationAttempts.set(ipKey, active);
  }
  return active;
}

export function checkRegistrationRateLimit(ipHash?: string): {
  limited: boolean;
  retryAfterSeconds: number;
  attemptsInWindow: number;
} {
  const key = ipHash || 'local';
  const now = Date.now();
  const active = pruneRegisterBucket(key, now);
  if (active.length >= MAX_REGISTRATIONS_PER_IP) {
    const oldest = active[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + REGISTER_WINDOW_MS - now) / 1000));
    return { limited: true, retryAfterSeconds, attemptsInWindow: active.length };
  }
  return { limited: false, retryAfterSeconds: 0, attemptsInWindow: active.length };
}

export function recordRegistrationAttempt(ipHash?: string): {
  limited: boolean;
  attemptsInWindow: number;
} {
  const key = ipHash || 'local';
  const now = Date.now();
  if (!registrationAttempts.has(key) && registrationAttempts.size >= MAX_REGISTER_BUCKETS) {
    // Evict oldest insertion entry to keep memory strictly bounded
    const oldestKey = registrationAttempts.keys().next().value;
    if (oldestKey !== undefined) registrationAttempts.delete(oldestKey);
  }
  const active = pruneRegisterBucket(key, now);
  active.push(now);
  registrationAttempts.set(key, active);
  return {
    limited: active.length > MAX_REGISTRATIONS_PER_IP,
    attemptsInWindow: active.length,
  };
}

export function clearRegistrationRateLimitsForTest(): void {
  registrationAttempts.clear();
}

// ---------------------------------------------------------------------------
// AI Agent Permission Boundaries & Burst Monitoring
// ---------------------------------------------------------------------------
const agentRunBuckets = new Map<string, number[]>(); // wsId:agentId -> timestamps

export function defaultAgentSecurityPolicy(workspaceId: string): AgentSecurityPolicy {
  return {
    workspaceId,
    allowedToolCategories: ['research', 'drafting', 'analysis', 'internal_tasks'],
    requireApprovalForExternal: true,
    requireApprovalForDelete: true,
    requireApprovalForSecurity: true,
    maxRunsPerMinute: 15,
    blockUnknownTools: true,
    updatedBy: 'System Default',
    updatedAt: new Date().toISOString(),
  };
}

export function getAgentSecurityPolicy(workspaceId: string): AgentSecurityPolicy {
  const store = ensureLoaded();
  const existing = store.agentPolicies.find((p) => p.workspaceId === workspaceId);
  return existing || defaultAgentSecurityPolicy(workspaceId);
}

export function updateAgentSecurityPolicy(input: {
  workspaceId: string;
  allowedToolCategories?: unknown;
  requireApprovalForExternal?: unknown;
  requireApprovalForDelete?: unknown;
  requireApprovalForSecurity?: unknown;
  maxRunsPerMinute?: unknown;
  blockUnknownTools?: unknown;
  actorId: string;
  actorName: string;
  actorRole: string;
}): AgentSecurityPolicy {
  const store = ensureLoaded();
  const prev = getAgentSecurityPolicy(input.workspaceId);
  const allowed = Array.isArray(input.allowedToolCategories)
    ? [...new Set(input.allowedToolCategories.filter((c): c is string => typeof c === 'string' && VALID_TOOL_IDS.has(c)))]
    : prev.allowedToolCategories;
  const maxRunsRaw = Number(input.maxRunsPerMinute);
  const maxRunsPerMinute = Number.isFinite(maxRunsRaw)
    ? Math.min(60, Math.max(1, Math.round(maxRunsRaw)))
    : prev.maxRunsPerMinute;

  const updated: AgentSecurityPolicy = {
    workspaceId: input.workspaceId,
    allowedToolCategories: allowed,
    requireApprovalForExternal:
      typeof input.requireApprovalForExternal === 'boolean'
        ? input.requireApprovalForExternal
        : prev.requireApprovalForExternal,
    requireApprovalForDelete:
      typeof input.requireApprovalForDelete === 'boolean'
        ? input.requireApprovalForDelete
        : prev.requireApprovalForDelete,
    requireApprovalForSecurity:
      typeof input.requireApprovalForSecurity === 'boolean'
        ? input.requireApprovalForSecurity
        : prev.requireApprovalForSecurity,
    maxRunsPerMinute,
    blockUnknownTools:
      typeof input.blockUnknownTools === 'boolean' ? input.blockUnknownTools : prev.blockUnknownTools,
    updatedBy: input.actorName.slice(0, 80),
    updatedAt: new Date().toISOString(),
  };

  const idx = store.agentPolicies.findIndex((p) => p.workspaceId === input.workspaceId);
  if (idx >= 0) store.agentPolicies[idx] = updated;
  else store.agentPolicies.push(updated);

  recordSecurityEvent({
    workspaceId: input.workspaceId,
    userId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    eventType: 'agent_policy_updated',
    severity: 'warning',
    target: `agent-policy:${input.workspaceId}`,
    detail: `Allowed tools: [${updated.allowedToolCategories.join(', ') || 'none'}], maxRuns/min: ${updated.maxRunsPerMinute}, approval gates: ext=${updated.requireApprovalForExternal}/del=${updated.requireApprovalForDelete}/sec=${updated.requireApprovalForSecurity}.`,
    outcome: 'allowed',
  });

  persistStore();
  return updated;
}

export function evaluateAgentAction(input: {
  workspaceId: string;
  agentId: string;
  agentName: string;
  toolCategory: string;
  humanApproved: boolean;
  actorId: string;
  actorName: string;
  actorRole: string;
}): { allowed: boolean; status: number; requiresApproval?: boolean; reason?: string; policy: AgentSecurityPolicy } {
  const policy = getAgentSecurityPolicy(input.workspaceId);
  const category = input.toolCategory.trim().toLowerCase();

  // 1) Check unknown tool categories
  if (!VALID_TOOL_IDS.has(category)) {
    if (policy.blockUnknownTools) {
      recordSecurityEvent({
        workspaceId: input.workspaceId,
        userId: input.actorId,
        actorName: input.actorName,
        actorRole: input.actorRole,
        eventType: 'agent_action_blocked',
        severity: 'warning',
        target: `${input.agentName} -> ${category || 'unknown'}`,
        detail: `Blocked unknown tool category "${category || 'unknown'}" under agent security policy.`,
        outcome: 'blocked',
      });
      return {
        allowed: false,
        status: 403,
        reason: `Tool category "${category || 'unknown'}" is not in the approved registry and was blocked.`,
        policy,
      };
    }
  }

  // 2) Check workspace allowlist
  if (!policy.allowedToolCategories.includes(category)) {
    recordSecurityEvent({
      workspaceId: input.workspaceId,
      userId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      eventType: 'agent_action_blocked',
      severity: 'high',
      target: `${input.agentName} -> ${category}`,
      detail: `Blocked disallowed tool category "${category}" for agent "${input.agentName}".`,
      outcome: 'blocked',
    });
    return {
      allowed: false,
      status: 403,
      reason: `Agent "${input.agentName}" is not permitted to use "${category}" in this workspace.`,
      policy,
    };
  }

  // 3) Sensitive action approval gates
  const needsApproval =
    (category === 'external_email' && policy.requireApprovalForExternal) ||
    (category === 'file_delete' && policy.requireApprovalForDelete) ||
    (category === 'security_change' && policy.requireApprovalForSecurity) ||
    category === 'financial_payment' ||
    category === 'production_deploy';

  if (needsApproval && !input.humanApproved) {
    recordSecurityEvent({
      workspaceId: input.workspaceId,
      userId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      eventType: 'agent_action_blocked',
      severity: 'warning',
      target: `${input.agentName} -> ${category}`,
      detail: `Sensitive agent action "${category}" paused pending explicit human approval.`,
      outcome: 'blocked',
    });
    return {
      allowed: false,
      status: 403,
      requiresApproval: true,
      reason: `Explicit human approval is required before an AI agent can execute "${category}".`,
      policy,
    };
  }

  // 4) Rate / burst monitoring
  const bucketKey = `${input.workspaceId}:${input.agentId}`;
  const now = Date.now();
  const prev = (agentRunBuckets.get(bucketKey) || []).filter((t) => now - t < 60_000);
  if (prev.length >= policy.maxRunsPerMinute) {
    recordSecurityEvent({
      workspaceId: input.workspaceId,
      userId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      eventType: 'agent_burst_warning',
      severity: 'high',
      target: `${input.agentName} (${input.agentId})`,
      detail: `Agent exceeded ${policy.maxRunsPerMinute} runs/minute rate boundary. Execution throttled.`,
      outcome: 'blocked',
    });
    return {
      allowed: false,
      status: 429,
      reason: `Agent execution rate limit reached (${policy.maxRunsPerMinute}/min). Pause and inspect activity.`,
      policy,
    };
  }
  prev.push(now);
  agentRunBuckets.set(bucketKey, prev);

  return { allowed: true, status: 200, policy };
}

// ---------------------------------------------------------------------------
// Observable Security Warnings (Derived strictly from real events in last 24h)
// ---------------------------------------------------------------------------
export function getSecurityWarnings(workspaceId: string, userId: string): SecurityWarningItem[] {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const recent = ensureLoaded().events.filter((ev) => {
    const t = new Date(ev.timestamp).getTime();
    if (!Number.isFinite(t) || t < cutoff) return false;
    return ev.workspaceId === workspaceId || ev.userId === userId || !ev.workspaceId;
  });

  const warnings: SecurityWarningItem[] = [];
  const pushGroup = (
    id: string,
    category: SecurityWarningItem['category'],
    title: string,
    events: SecurityAuditEvent[],
    minCount: number,
    severity: SecuritySeverity,
    detailBuilder: (count: number) => string
  ) => {
    if (events.length < minCount) return;
    warnings.push({
      id,
      severity,
      category,
      title,
      detail: detailBuilder(events.length),
      count: events.length,
      lastSeenAt: events[0].timestamp,
    });
  };

  const failedLogins = recent.filter((e) => e.eventType === 'auth_login_failed');
  const lockouts = recent.filter((e) => e.eventType === 'auth_lockout');
  const unauth = recent.filter(
    (e) => e.eventType === 'unauthorized_access' || e.eventType === 'workspace_access_denied'
  );
  const permDenied = recent.filter((e) => e.eventType === 'permission_denied');
  const agentBlocked = recent.filter((e) => e.eventType === 'agent_action_blocked');
  const agentBurst = recent.filter((e) => e.eventType === 'agent_burst_warning');

  pushGroup(
    'warn-lockout',
    'auth',
    'Temporary login lockout triggered',
    lockouts,
    1,
    'critical',
    (c) => `${c} account/IP lockout(s) activated after repeated failed sign-in attempts in the last 24h.`
  );
  pushGroup(
    'warn-login-fail',
    'auth',
    'Repeated authentication failures detected',
    failedLogins,
    3,
    'high',
    (c) => `${c} failed sign-in attempts recorded in the last 24h.`
  );
  pushGroup(
    'warn-unauth',
    'access',
    'Unauthorized access attempts blocked',
    unauth,
    1,
    'high',
    (c) => `${c} unauthenticated or cross-workspace request(s) were rejected with 401/403.`
  );
  pushGroup(
    'warn-perm',
    'permissions',
    'Role permission violations blocked',
    permDenied,
    1,
    'warning',
    (c) => `${c} action(s) exceeded the caller's server-verified workspace role.`
  );
  pushGroup(
    'warn-agent-burst',
    'agent',
    'Suspicious AI agent execution burst',
    agentBurst,
    1,
    'high',
    (c) => `${c} agent run(s) exceeded the workspace runs-per-minute boundary and were throttled.`
  );
  pushGroup(
    'warn-agent-blocked',
    'agent',
    'AI agent sensitive actions blocked',
    agentBlocked,
    1,
    'warning',
    (c) => `${c} agent tool request(s) were blocked by policy or paused awaiting human approval.`
  );

  return warnings;
}

export function purgeUserSecurityArtifacts(userId: string): void {
  const store = ensureLoaded();
  for (const ev of store.events) {
    if (ev.userId === userId) {
      ev.userId = undefined;
      ev.actorName = 'Deleted Account';
      ev.ipHash = undefined;
    }
  }
  persistStore();
}
