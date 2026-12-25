import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { getProviderStatus } from './aiEngine.ts';
import { listWebhooks } from './integrationsStore.ts';

export type IntegrationCenterCategory =
  | 'Email'
  | 'Calendar'
  | 'Cloud Storage'
  | 'Project Management'
  | 'Communication'
  | 'Documents'
  | 'CRM'
  | 'Social Media'
  | 'Developer Tools'
  | 'Webhooks'
  | 'Custom APIs';

export const INTEGRATION_CENTER_CATEGORIES: IntegrationCenterCategory[] = [
  'Email',
  'Calendar',
  'Cloud Storage',
  'Project Management',
  'Communication',
  'Documents',
  'CRM',
  'Social Media',
  'Developer Tools',
  'Webhooks',
  'Custom APIs',
];

export type CatalogConnectionStatus =
  | 'connected'
  | 'partial'
  | 'disconnected'
  | 'requires_credentials';

export interface CatalogIntegrationItem {
  id: string;
  name: string;
  category: IntegrationCenterCategory;
  status: CatalogConnectionStatus;
  authKind: 'oauth' | 'api_key' | 'webhook' | 'built_in' | 'custom_api';
  summary: string;
  capabilities: string[];
  permissions: string[];
  externalAccountRequired: boolean;
  paidPlanNote?: string;
  setupNote?: string;
  aiToolEnabled: boolean;
  requiresApprovalForWrite: boolean;
}

export type CustomApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type CustomApiAuthType = 'none' | 'bearer' | 'api_key' | 'basic';

interface EncryptedPayload {
  iv: string;
  authTag: string;
  ciphertext: string;
  hint: string;
}

export interface CustomApiConnectionRecord {
  id: string;
  workspaceId: string;
  ownerId: string;
  name: string;
  category: IntegrationCenterCategory;
  description: string;
  baseUrl: string;
  method: CustomApiMethod;
  authType: CustomApiAuthType;
  authHeaderName: string;
  defaultParams: Record<string, string>;
  encryptedSecret?: EncryptedPayload;
  permissions: string[];
  requiresApproval: boolean;
  status: 'connected' | 'disconnected' | 'error' | 'expired';
  lastVerifiedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCustomApiView {
  id: string;
  workspaceId: string;
  name: string;
  category: IntegrationCenterCategory;
  description: string;
  baseUrl: string;
  method: CustomApiMethod;
  authType: CustomApiAuthType;
  authHeaderName: string;
  defaultParams: Record<string, string>;
  hasSecret: boolean;
  secretHint: string | null;
  permissions: string[];
  requiresApproval: boolean;
  status: 'connected' | 'disconnected' | 'error' | 'expired';
  persistenceMode: 'persistent_encrypted' | 'memory_encrypted';
  lastVerifiedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationLogEntry {
  id: string;
  workspaceId: string;
  integrationId: string;
  integrationName: string;
  action: 'connect' | 'verify' | 'execute' | 'webhook_trigger' | 'disconnect' | 'reconnect' | 'delete' | 'blocked';
  status: 'success' | 'error' | 'blocked';
  httpStatus?: number;
  durationMs?: number;
  summary: string;
  actorName: string;
  createdAt: string;
}

interface StoreShape {
  connections: CustomApiConnectionRecord[];
  logs: IntegrationLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'integrations-center.json');
const MAX_CONNECTIONS_PER_WS = 25;
const MAX_LOGS = 500;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_CALLS = 20;

const ALLOWED_METHODS = new Set<CustomApiMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_PERMISSIONS = new Set<string>([
  'read_data',
  'write_data',
  'trigger_workflows',
  'send_notifications',
  'require_human_approval',
]);

// Reuse existing BYOK_ENCRYPTION_KEY when present; fallback to ephemeral in-memory key (never written to disk)
const ENV_KEY = process.env.BYOK_ENCRYPTION_KEY?.trim() || '';
const HAS_PERSISTENT_KEY = ENV_KEY.length >= 16;
const MASTER_KEY: Buffer = HAS_PERSISTENT_KEY
  ? crypto.createHash('sha256').update(ENV_KEY).digest()
  : crypto.randomBytes(32);

const memorySecrets = new Map<string, EncryptedPayload>();
const rateBuckets = new Map<string, number[]>();
let storeCache: StoreShape | null = null;

function ensureLoaded(): StoreShape {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      storeCache = {
        connections: Array.isArray(parsed.connections) ? parsed.connections : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
      return storeCache;
    }
  } catch {
    // Non-fatal fallback
  }
  storeCache = { connections: [], logs: [] };
  return storeCache;
}

function persistStore(): void {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    // Never write encrypted secrets to disk if only using ephemeral memory key
    const diskPayload: StoreShape = {
      connections: storeCache.connections.map((c) =>
        HAS_PERSISTENT_KEY ? c : { ...c, encryptedSecret: undefined }
      ),
      logs: storeCache.logs.slice(0, MAX_LOGS),
    };
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(diskPayload, null, 2), { mode: 0o600, encoding: 'utf8' });
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal in ephemeral containers
  }
}

function encryptSecret(secret: string): EncryptedPayload {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
  const enc = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const hint = secret.length <= 6 ? '••••' : `${secret.slice(0, 2)}••••${secret.slice(-3)}`;
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: enc.toString('base64'),
    hint,
  };
}

function decryptSecret(rec: CustomApiConnectionRecord): string | null {
  const payload = HAS_PERSISTENT_KEY ? rec.encryptedSecret : memorySecrets.get(rec.id) || rec.encryptedSecret;
  if (!payload) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      MASTER_KEY,
      Buffer.from(payload.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

function toPublicView(rec: CustomApiConnectionRecord): PublicCustomApiView {
  const stored = HAS_PERSISTENT_KEY ? rec.encryptedSecret : memorySecrets.get(rec.id);
  return {
    id: rec.id,
    workspaceId: rec.workspaceId,
    name: rec.name,
    category: rec.category,
    description: rec.description,
    baseUrl: rec.baseUrl,
    method: rec.method,
    authType: rec.authType,
    authHeaderName: rec.authHeaderName,
    defaultParams: rec.defaultParams,
    hasSecret: Boolean(stored),
    secretHint: stored ? stored.hint : null,
    permissions: rec.permissions,
    requiresApproval: rec.requiresApproval,
    status: rec.status,
    persistenceMode: HAS_PERSISTENT_KEY ? 'persistent_encrypted' : 'memory_encrypted',
    lastVerifiedAt: rec.lastVerifiedAt,
    lastError: rec.lastError,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

export function redactSecrets(raw: string, extraSecret?: string | null): string {
  let out = raw;
  if (extraSecret && extraSecret.length >= 6) {
    out = out.split(extraSecret).join('[REDACTED]');
  }
  out = out
    .replace(/\b(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,}|ghp_[0-9A-Za-z]{20,}|tvwh_[0-9A-Za-z_-]{16,})\b/g, '[REDACTED]')
    .replace(/("(?:authorization|api[_-]?key|token|secret|password|cookie)"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[REDACTED]');
  return out.slice(0, 1200);
}

export function recordIntegrationLog(entry: Omit<IntegrationLogEntry, 'id' | 'createdAt'>): void {
  const store = ensureLoaded();
  store.logs.unshift({
    ...entry,
    id: `ilog-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    summary: redactSecrets(entry.summary),
    createdAt: new Date().toISOString(),
  });
  if (store.logs.length > MAX_LOGS) store.logs.splice(MAX_LOGS);
  persistStore();
}

export function listIntegrationLogs(workspaceId: string, limit = 60): IntegrationLogEntry[] {
  const store = ensureLoaded();
  return store.logs
    .filter((l) => l.workspaceId === workspaceId)
    .slice(0, Math.min(120, Math.max(1, limit)));
}

function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80:')) {
      return true;
    }
    if (low.startsWith('::ffff:')) {
      return isPrivateIp(low.slice('::ffff:'.length));
    }
    return false;
  }
  return true;
}

export async function validateSafeExternalUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Enter a valid absolute URL (https://...).' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTPS URLs are permitted for external API integrations.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Do not embed usernames or passwords inside the URL.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, error: 'Private, loopback, or internal hostnames are blocked.' };
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      return { ok: false, error: 'Private or loopback IP addresses are blocked.' };
    }
    return { ok: true, url: parsed };
  }

  try {
    const resolved = await dns.promises.lookup(host, { all: true });
    if (!resolved.length) {
      return { ok: false, error: 'Hostname could not be resolved.' };
    }
    for (const addr of resolved) {
      if (isPrivateIp(addr.address)) {
        return { ok: false, error: 'Hostname resolves to a private or blocked IP address.' };
      }
    }
  } catch {
    return { ok: false, error: 'Could not verify hostname DNS safely. Check the URL and try again.' };
  }

  return { ok: true, url: parsed };
}

export function checkIntegrationRateLimit(workspaceId: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const bucket = (rateBuckets.get(workspaceId) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (bucket.length >= RATE_LIMIT_MAX_CALLS) {
    const oldest = bucket[0];
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000)),
    };
  }
  bucket.push(now);
  rateBuckets.set(workspaceId, bucket);
  return { allowed: true };
}

function hasEnv(keys: string[]): boolean {
  return keys.some((k) => Boolean(process.env[k] && process.env[k]!.trim().length > 4));
}

export function getFullIntegrationCatalog(workspaceId: string, userId?: string): CatalogIntegrationItem[] {
  const ai = getProviderStatus(userId);
  const byokPersistent = hasEnv(['BYOK_ENCRYPTION_KEY']);
  const webhooksCount = listWebhooks(workspaceId).filter((w) => w.active).length;
  const customApis = listCustomConnections(workspaceId);
  const connectedCustomCount = customApis.filter((c) => c.status === 'connected').length;

  return [
    {
      id: 'email-gmail-smtp',
      name: 'Gmail / SMTP / Resend',
      category: 'Email',
      status: hasEnv(['SMTP_HOST', 'SENDGRID_API_KEY', 'RESEND_API_KEY']) ? 'partial' : 'requires_credentials',
      authKind: 'oauth',
      summary: 'Receive emails to create tasks or draft/send replies behind human approval.',
      capabilities: ['Receive email trigger', 'Draft reply behind approval', 'Task completion email alerts'],
      permissions: ['read_data', 'send_notifications', 'require_human_approval'],
      externalAccountRequired: true,
      paidPlanNote: 'Transactional email providers (Resend/SendGrid) may require verified domains or paid volume tiers.',
      setupNote: 'Requires Google OAuth (Gmail scope) or SMTP/Resend server credentials. Do not modify production secrets without approval.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'calendar-google',
      name: 'Google Calendar',
      category: 'Calendar',
      status: 'requires_credentials',
      authKind: 'oauth',
      summary: 'Schedule approved events and inspect team availability before planning milestones.',
      capabilities: ['Read free/busy slots', 'Create event after human approval'],
      permissions: ['read_data', 'write_data', 'require_human_approval'],
      externalAccountRequired: true,
      setupNote: 'Requires Google Workspace OAuth consent and Calendar scopes enabled on your Cloud project.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'storage-drive-s3',
      name: 'Google Drive / Cloud Storage',
      category: 'Cloud Storage',
      status: 'requires_credentials',
      authKind: 'oauth',
      summary: 'Read authorized documents and export approved deliverables to team folders.',
      capabilities: ['Read authorized files', 'Export Markdown/PDF briefs'],
      permissions: ['read_data', 'write_data', 'require_human_approval'],
      externalAccountRequired: true,
      paidPlanNote: 'Cloud storage buckets above free tiers require provider billing.',
      setupNote: 'Requires Google Drive OAuth or signed storage bucket credentials.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'pm-jira-linear',
      name: 'Linear / Jira / Trello',
      category: 'Project Management',
      status: 'requires_credentials',
      authKind: 'api_key',
      summary: 'Sync task backlogs, create tickets from AI plans, and mirror review statuses.',
      capabilities: ['Create issue', 'Update status after review', 'Sync comments'],
      permissions: ['read_data', 'write_data', 'require_human_approval'],
      externalAccountRequired: true,
      setupNote: 'Use the Custom API Builder with a scoped HTTPS token if you want to call Linear/Jira REST APIs right now.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'comm-slack-discord',
      name: 'Slack / Discord / Teams',
      category: 'Communication',
      status: hasEnv(['SLACK_WEBHOOK_URL', 'SLACK_BOT_TOKEN']) ? 'partial' : 'requires_credentials',
      authKind: 'oauth',
      summary: 'Deliver task completion alerts and human-approval prompts to team channels.',
      capabilities: ['Channel notifications', 'Approval escalation alerts'],
      permissions: ['send_notifications', 'require_human_approval'],
      externalAccountRequired: true,
      setupNote: 'Connect a verified Slack/Discord HTTPS webhook URL via Custom API Builder or OAuth bot credentials.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'docs-gdocs-notion',
      name: 'Google Docs / Notion',
      category: 'Documents',
      status: 'requires_credentials',
      authKind: 'oauth',
      summary: 'Summarize authorized docs and publish structured meeting briefs after approval.',
      capabilities: ['Summarize authorized doc', 'Append meeting notes'],
      permissions: ['read_data', 'write_data', 'require_human_approval'],
      externalAccountRequired: true,
      setupNote: 'Requires Google Docs OAuth or a scoped Notion integration token.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'crm-hubspot-salesforce',
      name: 'HubSpot / Salesforce CRM',
      category: 'CRM',
      status: 'requires_credentials',
      authKind: 'oauth',
      summary: 'Read authorized contact notes and draft follow-up updates for sales review.',
      capabilities: ['Read lead context', 'Draft deal notes behind approval'],
      permissions: ['read_data', 'write_data', 'require_human_approval'],
      externalAccountRequired: true,
      paidPlanNote: 'Salesforce API access and HubSpot advanced automation tiers require paid CRM plans.',
      setupNote: 'Requires external CRM OAuth app registration and scoped read/write permissions.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'social-linkedin-x',
      name: 'LinkedIn / X / Instagram',
      category: 'Social Media',
      status: 'requires_credentials',
      authKind: 'oauth',
      summary: 'Prepare approved social posts and publish only after explicit platform authorization.',
      capabilities: ['Draft post payloads', 'Publish after approval'],
      permissions: ['write_data', 'require_human_approval'],
      externalAccountRequired: true,
      paidPlanNote: 'X (Twitter) write API tiers and Meta/LinkedIn partner approvals require paid or approved developer apps.',
      setupNote: 'Requires external platform developer approval and OAuth tokens.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'dev-gemini-ai',
      name: 'Gemini AI Execution Engine',
      category: 'Developer Tools',
      status: ai.configured ? 'connected' : 'requires_credentials',
      authKind: 'built_in',
      summary: ai.configured
        ? `Live server-side Gemini execution connected (${ai.model}).`
        : 'No server GEMINI_API_KEY or BYOK key active. Simulated Demo Mode remains available.',
      capabilities: ['AI Team Manager planning', 'Agent execution', 'Prompt-to-workflow'],
      permissions: ['read_data', 'trigger_workflows'],
      externalAccountRequired: false,
      aiToolEnabled: ai.configured,
      requiresApprovalForWrite: false,
      setupNote: ai.configured ? undefined : 'Add a BYOK Gemini key in Settings or configure GEMINI_API_KEY on the server.',
    },
    {
      id: 'dev-byok-vault',
      name: 'BYOK Encrypted Key Vault',
      category: 'Developer Tools',
      status: byokPersistent ? 'connected' : 'partial',
      authKind: 'built_in',
      summary: byokPersistent
        ? 'AES-256-GCM encrypted vault active with persistent BYOK_ENCRYPTION_KEY.'
        : 'AES-256-GCM active in ephemeral server memory (cleared on restart).',
      capabilities: ['Encrypted token storage', 'Masked fingerprints', 'Per-user isolation'],
      permissions: ['read_data'],
      externalAccountRequired: false,
      aiToolEnabled: false,
      requiresApprovalForWrite: false,
      setupNote: byokPersistent ? undefined : 'Set BYOK_ENCRYPTION_KEY for persistent encrypted disk storage across restarts.',
    },
    {
      id: 'dev-firebase-cloud',
      name: 'Firebase Auth & Cloud Firestore',
      category: 'Developer Tools',
      status: 'connected',
      authKind: 'built_in',
      summary: 'Active Google/Email authentication, RS256 server token checks, and workspace sync.',
      capabilities: ['User authentication', 'Workspace isolation', 'Real-time sync'],
      permissions: ['read_data', 'write_data'],
      externalAccountRequired: false,
      aiToolEnabled: true,
      requiresApprovalForWrite: false,
    },
    {
      id: 'dev-github',
      name: 'GitHub Repository API',
      category: 'Developer Tools',
      status: 'requires_credentials',
      authKind: 'oauth',
      summary: 'Inspect pull requests, create issue drafts, and summarize commits with approval.',
      capabilities: ['Read issues/PRs', 'Draft release notes'],
      permissions: ['read_data', 'write_data', 'require_human_approval'],
      externalAccountRequired: true,
      setupNote: 'Connect a fine-grained GitHub token via Custom API Builder (api.github.com) or OAuth App.',
      aiToolEnabled: false,
      requiresApprovalForWrite: true,
    },
    {
      id: 'webhooks-inbound',
      name: 'Signed Inbound Webhooks',
      category: 'Webhooks',
      status: 'connected',
      authKind: 'webhook',
      summary: `${webhooksCount} active webhook endpoint${webhooksCount === 1 ? '' : 's'} dispatching real events into workspace workflows.`,
      capabilities: ['SHA-256 hashed secrets', 'Timing-safe verification', 'Workflow trigger dispatch'],
      permissions: ['trigger_workflows'],
      externalAccountRequired: false,
      aiToolEnabled: true,
      requiresApprovalForWrite: false,
    },
    {
      id: 'custom-api-builder',
      name: 'Custom HTTPS REST API Builder',
      category: 'Custom APIs',
      status: connectedCustomCount > 0 ? 'connected' : customApis.length > 0 ? 'partial' : 'disconnected',
      authKind: 'custom_api',
      summary: `${connectedCustomCount} verified / ${customApis.length} configured HTTPS endpoint${customApis.length === 1 ? '' : 's'} with SSRF protection and AES-256-GCM secrets.`,
      capabilities: ['GET/POST/PUT/PATCH/DELETE', 'Encrypted auth credentials', 'Live verification & logs'],
      permissions: ['read_data', 'write_data', 'trigger_workflows', 'require_human_approval'],
      externalAccountRequired: false,
      aiToolEnabled: connectedCustomCount > 0,
      requiresApprovalForWrite: true,
    },
  ];
}

export function listCustomConnections(workspaceId: string): PublicCustomApiView[] {
  const store = ensureLoaded();
  return store.connections
    .filter((c) => c.workspaceId === workspaceId)
    .map(toPublicView);
}

export async function createCustomConnection(input: {
  workspaceId: string;
  ownerId: string;
  actorName: string;
  name: string;
  category: string;
  description: string;
  baseUrl: string;
  method: string;
  authType: string;
  authHeaderName?: string;
  secretValue?: string;
  defaultParams?: Record<string, unknown>;
  permissions?: unknown;
  requiresApproval?: boolean;
}): Promise<{ ok: true; connection: PublicCustomApiView } | { ok: false; status: number; error: string }> {
  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) return { ok: false, status: 400, error: 'Integration name must be at least 2 characters.' };

  const urlCheck = await validateSafeExternalUrl(input.baseUrl);
  if (!urlCheck.ok) return { ok: false, status: 400, error: urlCheck.error };

  const method = (input.method || 'GET').toUpperCase() as CustomApiMethod;
  if (!ALLOWED_METHODS.has(method)) return { ok: false, status: 400, error: 'Unsupported HTTP method.' };

  const rawAuth = (input.authType || 'none').toLowerCase();
  const authType: CustomApiAuthType =
    rawAuth === 'bearer' || rawAuth === 'api_key' || rawAuth === 'basic' ? rawAuth : 'none';

  const category = INTEGRATION_CENTER_CATEGORIES.includes(input.category as IntegrationCenterCategory)
    ? (input.category as IntegrationCenterCategory)
    : 'Custom APIs';

  const store = ensureLoaded();
  const wsCount = store.connections.filter((c) => c.workspaceId === input.workspaceId).length;
  if (wsCount >= MAX_CONNECTIONS_PER_WS) {
    return { ok: false, status: 429, error: `Maximum ${MAX_CONNECTIONS_PER_WS} custom API connections per workspace.` };
  }

  const perms = Array.isArray(input.permissions)
    ? [...new Set(input.permissions.filter((p): p is string => typeof p === 'string' && ALLOWED_PERMISSIONS.has(p)))]
    : ['read_data', 'require_human_approval'];

  const params: Record<string, string> = {};
  if (input.defaultParams && typeof input.defaultParams === 'object') {
    for (const [k, v] of Object.entries(input.defaultParams).slice(0, 12)) {
      const ck = k.trim().slice(0, 60);
      if (ck && typeof v === 'string') params[ck] = v.slice(0, 300);
    }
  }

  const id = `capi-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const trimmedSecret = (input.secretValue || '').trim();
  const encrypted = authType !== 'none' && trimmedSecret ? encryptSecret(trimmedSecret) : undefined;
  if (encrypted && !HAS_PERSISTENT_KEY) memorySecrets.set(id, encrypted);

  const rec: CustomApiConnectionRecord = {
    id,
    workspaceId: input.workspaceId,
    ownerId: input.ownerId,
    name,
    category,
    description: input.description.trim().slice(0, 300),
    baseUrl: urlCheck.url.toString(),
    method,
    authType,
    authHeaderName: (input.authHeaderName || (authType === 'api_key' ? 'X-API-Key' : 'Authorization')).trim().slice(0, 60),
    defaultParams: params,
    encryptedSecret: encrypted,
    permissions: perms.length > 0 ? perms : ['read_data', 'require_human_approval'],
    requiresApproval: input.requiresApproval ?? method !== 'GET',
    status: 'disconnected',
    createdAt: now,
    updatedAt: now,
  };

  store.connections.unshift(rec);
  persistStore();

  recordIntegrationLog({
    workspaceId: rec.workspaceId,
    integrationId: rec.id,
    integrationName: rec.name,
    action: 'connect',
    status: 'success',
    summary: `Configured ${rec.method} endpoint (${urlCheck.url.hostname}) with ${rec.authType} auth.`,
    actorName: input.actorName,
  });

  return { ok: true, connection: toPublicView(rec) };
}

function buildAuthHeaders(rec: CustomApiConnectionRecord): { headers: Record<string, string>; secret: string | null } {
  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain;q=0.9',
    'User-Agent': 'TASKVERSE-AI-Integrations/1.0',
  };
  if (rec.authType === 'none') return { headers, secret: null };
  const secret = decryptSecret(rec);
  if (!secret) return { headers, secret: null };

  if (rec.authType === 'bearer') {
    headers.Authorization = `Bearer ${secret}`;
  } else if (rec.authType === 'api_key') {
    const headerKey = rec.authHeaderName || 'X-API-Key';
    if (/^[a-zA-Z0-9-]+$/.test(headerKey)) headers[headerKey] = secret;
  } else if (rec.authType === 'basic') {
    headers.Authorization = `Basic ${Buffer.from(secret, 'utf8').toString('base64')}`;
  }
  return { headers, secret };
}

export async function runCustomConnectionRequest(input: {
  workspaceId: string;
  connectionId: string;
  action: 'verify' | 'execute';
  actorName: string;
  approvalGranted?: boolean;
  queryParams?: Record<string, unknown>;
  bodyPayload?: unknown;
}): Promise<{
  ok: true;
  connection: PublicCustomApiView;
  httpStatus: number;
  durationMs: number;
  responsePreview: string;
} | { ok: false; status: number; code?: string; error: string; connection?: PublicCustomApiView }> {
  const store = ensureLoaded();
  const rec = store.connections.find(
    (c) => c.id === input.connectionId && c.workspaceId === input.workspaceId
  );
  if (!rec) return { ok: false, status: 404, error: 'Integration connection not found.' };

  if (input.action === 'execute' && rec.status === 'disconnected') {
    return {
      ok: false,
      status: 409,
      code: 'DISCONNECTED',
      error: 'Integration is disconnected. Reconnect or verify before executing.',
    };
  }

  if (input.action === 'execute' && rec.requiresApproval && !input.approvalGranted) {
    recordIntegrationLog({
      workspaceId: rec.workspaceId,
      integrationId: rec.id,
      integrationName: rec.name,
      action: 'blocked',
      status: 'blocked',
      summary: `Blocked ${rec.method} execution pending explicit human approval.`,
      actorName: input.actorName,
    });
    return {
      ok: false,
      status: 403,
      code: 'HUMAN_APPROVAL_REQUIRED',
      error: 'This integration action requires explicit human approval before executing.',
    };
  }

  const rl = checkIntegrationRateLimit(rec.workspaceId);
  if (!rl.allowed) {
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: `Integration rate limit exceeded. Retry in ${rl.retryAfterSeconds}s.`,
    };
  }

  const urlCheck = await validateSafeExternalUrl(rec.baseUrl);
  if (!urlCheck.ok) {
    rec.status = 'error';
    rec.lastError = urlCheck.error;
    rec.updatedAt = new Date().toISOString();
    persistStore();
    return { ok: false, status: 400, error: urlCheck.error, connection: toPublicView(rec) };
  }

  const targetUrl = new URL(urlCheck.url.toString());
  const mergedParams: Record<string, string> = { ...rec.defaultParams };
  if (input.queryParams && typeof input.queryParams === 'object') {
    for (const [k, v] of Object.entries(input.queryParams).slice(0, 12)) {
      if (k.trim() && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
        mergedParams[k.trim().slice(0, 60)] = String(v).slice(0, 300);
      }
    }
  }
  for (const [k, v] of Object.entries(mergedParams)) {
    targetUrl.searchParams.set(k, v);
  }

  const { headers, secret } = buildAuthHeaders(rec);
  const fetchOpts: RequestInit = {
    method: rec.method,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  };

  if (rec.method !== 'GET' && rec.method !== 'DELETE' && input.bodyPayload !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchOpts.body = JSON.stringify(input.bodyPayload).slice(0, 32_000);
  }

  const startedAt = Date.now();
  try {
    const res = await fetch(targetUrl.toString(), fetchOpts);
    const durationMs = Math.max(1, Date.now() - startedAt);
    const rawBody = await res.text();
    const preview = redactSecrets(rawBody, secret);

    if (res.status === 401 || res.status === 403) {
      rec.status = 'expired';
      rec.lastError = `Authentication rejected (HTTP ${res.status}). Reconnect with updated credentials.`;
    } else if (res.ok) {
      rec.status = 'connected';
      rec.lastVerifiedAt = new Date().toISOString();
      rec.lastError = undefined;
    } else {
      rec.status = 'error';
      rec.lastError = `Remote endpoint returned HTTP ${res.status}.`;
    }
    rec.updatedAt = new Date().toISOString();
    persistStore();

    recordIntegrationLog({
      workspaceId: rec.workspaceId,
      integrationId: rec.id,
      integrationName: rec.name,
      action: input.action,
      status: res.ok ? 'success' : 'error',
      httpStatus: res.status,
      durationMs,
      summary: res.ok
        ? `${rec.method} succeeded (HTTP ${res.status}, ${durationMs}ms).`
        : `${rec.method} returned HTTP ${res.status}: ${preview.slice(0, 140)}`,
      actorName: input.actorName,
    });

    if (!res.ok) {
      return {
        ok: false,
        status: res.status === 401 || res.status === 403 ? 401 : 502,
        error: rec.lastError || `Remote HTTP ${res.status}`,
        connection: toPublicView(rec),
      };
    }

    return {
      ok: true,
      connection: toPublicView(rec),
      httpStatus: res.status,
      durationMs,
      responsePreview: preview,
    };
  } catch (err) {
    const durationMs = Math.max(1, Date.now() - startedAt);
    const msg = err instanceof Error ? err.message : 'Network error calling remote endpoint.';
    rec.status = 'error';
    rec.lastError = msg.slice(0, 200);
    rec.updatedAt = new Date().toISOString();
    persistStore();

    recordIntegrationLog({
      workspaceId: rec.workspaceId,
      integrationId: rec.id,
      integrationName: rec.name,
      action: input.action,
      status: 'error',
      durationMs,
      summary: `${rec.method} failed (${durationMs}ms): ${msg}`,
      actorName: input.actorName,
    });

    return { ok: false, status: 502, error: msg, connection: toPublicView(rec) };
  }
}

export function disconnectCustomConnection(
  workspaceId: string,
  connectionId: string,
  actorName: string
): { ok: true; connection: PublicCustomApiView } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const rec = store.connections.find((c) => c.id === connectionId && c.workspaceId === workspaceId);
  if (!rec) return { ok: false, status: 404, error: 'Integration connection not found.' };

  rec.encryptedSecret = undefined;
  memorySecrets.delete(rec.id);
  rec.status = 'disconnected';
  rec.lastError = undefined;
  rec.updatedAt = new Date().toISOString();
  persistStore();

  recordIntegrationLog({
    workspaceId: rec.workspaceId,
    integrationId: rec.id,
    integrationName: rec.name,
    action: 'disconnect',
    status: 'success',
    summary: 'Disconnected integration and wiped stored credentials.',
    actorName,
  });

  return { ok: true, connection: toPublicView(rec) };
}

export function reconnectCustomConnection(
  workspaceId: string,
  connectionId: string,
  secretValue: string,
  actorName: string
): { ok: true; connection: PublicCustomApiView } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const rec = store.connections.find((c) => c.id === connectionId && c.workspaceId === workspaceId);
  if (!rec) return { ok: false, status: 404, error: 'Integration connection not found.' };

  const clean = secretValue.trim();
  if (rec.authType !== 'none' && clean.length < 4) {
    return { ok: false, status: 400, error: 'Provide a valid credential token to reconnect.' };
  }
  if (rec.authType !== 'none') {
    const encrypted = encryptSecret(clean);
    rec.encryptedSecret = encrypted;
    if (!HAS_PERSISTENT_KEY) memorySecrets.set(rec.id, encrypted);
  }
  rec.status = 'disconnected';
  rec.lastError = undefined;
  rec.updatedAt = new Date().toISOString();
  persistStore();

  recordIntegrationLog({
    workspaceId: rec.workspaceId,
    integrationId: rec.id,
    integrationName: rec.name,
    action: 'reconnect',
    status: 'success',
    summary: 'Rotated credentials securely. Run Verify to confirm live connectivity.',
    actorName,
  });

  return { ok: true, connection: toPublicView(rec) };
}

export function deleteCustomConnection(
  workspaceId: string,
  connectionId: string,
  actorName: string
): boolean {
  const store = ensureLoaded();
  const target = store.connections.find((c) => c.id === connectionId && c.workspaceId === workspaceId);
  if (!target) return false;
  store.connections = store.connections.filter(
    (c) => !(c.id === connectionId && c.workspaceId === workspaceId)
  );
  memorySecrets.delete(connectionId);
  persistStore();

  recordIntegrationLog({
    workspaceId,
    integrationId: connectionId,
    integrationName: target.name,
    action: 'delete',
    status: 'success',
    summary: 'Deleted custom API integration and removed encrypted credentials.',
    actorName,
  });

  return true;
}

export function getAIToolsSummary(workspaceId: string, userId?: string) {
  const catalog = getFullIntegrationCatalog(workspaceId, userId);
  const connected = catalog.filter((i) => i.status === 'connected');
  const customApis = listCustomConnections(workspaceId).filter((c) => c.status === 'connected');
  return {
    connectedCount: connected.length,
    availableTools: [
      ...connected.filter((c) => c.aiToolEnabled).map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        requiresApproval: c.requiresApprovalForWrite,
        permissions: c.permissions,
      })),
      ...customApis.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        requiresApproval: c.requiresApproval,
        permissions: c.permissions,
      })),
    ],
    unavailableCount: catalog.filter((i) => i.status === 'requires_credentials').length,
  };
}
