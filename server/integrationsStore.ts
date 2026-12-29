import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getProviderStatus } from './aiEngine.ts';
import type { TriggerEventType } from './workflowEngine.ts';

export type IntegrationHealthState = 'connected' | 'partial' | 'unconfigured';

export interface IntegrationStatusItem {
  id: string;
  name: string;
  category: 'AI' | 'Database & Auth' | 'Automation' | 'External Connectors';
  status: IntegrationHealthState;
  configured: boolean;
  summary: string;
  capabilities: string[];
  setupNote?: string;
}

export interface WebhookRecord {
  id: string;
  workspaceId: string;
  name: string;
  eventType: TriggerEventType;
  tokenHash: string;
  tokenHint: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  lastTriggeredAt?: string;
  triggerCount: number;
}

export interface PublicWebhookView {
  id: string;
  workspaceId: string;
  name: string;
  eventType: TriggerEventType;
  tokenHint: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  lastTriggeredAt?: string;
  triggerCount: number;
  endpointPath: string;
}

interface IntegrationsStoreShape {
  webhooks: WebhookRecord[];
}

const MAX_WEBHOOKS_PER_WORKSPACE = 20;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'integrations-store.json');

let storeCache: IntegrationsStoreShape | null = null;

function ensureLoaded(): IntegrationsStoreShape {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<IntegrationsStoreShape>;
      if (Array.isArray(parsed.webhooks)) {
        storeCache = { webhooks: parsed.webhooks };
        return storeCache;
      }
    }
  } catch {
    // Non-fatal fallback
  }
  storeCache = { webhooks: [] };
  return storeCache;
}

function persistStore(): void {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(storeCache, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal in read-only or ephemeral containers
  }
}

function hashToken(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function toPublicView(rec: WebhookRecord): PublicWebhookView {
  return {
    id: rec.id,
    workspaceId: rec.workspaceId,
    name: rec.name,
    eventType: rec.eventType,
    tokenHint: rec.tokenHint,
    active: rec.active,
    createdBy: rec.createdBy,
    createdAt: rec.createdAt,
    lastTriggeredAt: rec.lastTriggeredAt,
    triggerCount: rec.triggerCount,
    endpointPath: `/api/webhooks/inbound/${rec.id}`,
  };
}

function hasEnv(keys: string[]): boolean {
  return keys.some((k) => Boolean(process.env[k] && process.env[k]!.trim().length > 4));
}

export function getIntegrationsStatus(userId?: string): IntegrationStatusItem[] {
  const ai = getProviderStatus(userId);
  const byokPersistent = hasEnv(['BYOK_ENCRYPTION_KEY']);
  const smtpConfigured = hasEnv(['SMTP_HOST', 'SENDGRID_API_KEY', 'RESEND_API_KEY']);
  const slackConfigured = hasEnv(['SLACK_WEBHOOK_URL', 'SLACK_BOT_TOKEN']);
  const stripeConfigured = hasEnv(['STRIPE_SECRET_KEY']);

  return [
    {
      id: 'gemini-ai',
      name: 'AI Engine',
      category: 'AI',
      status: ai.configured ? 'connected' : 'unconfigured',
      configured: ai.configured,
      summary: ai.configured
        ? `Centralized server-side execution active (${ai.model}).`
        : 'No server AI Engine API key or personal BYOK key active.',
      capabilities: ['AI Manager planning', 'Specialized agents', 'Prompt-to-workflow', 'Voice turns'],
      setupNote: ai.configured ? undefined : 'Configure an AI Engine API key server-side or connect a BYOK key in Settings.',
    },
    {
      id: 'byok-vault',
      name: 'BYOK Encrypted Key Vault',
      category: 'AI',
      status: byokPersistent ? 'connected' : 'partial',
      configured: true,
      summary: byokPersistent
        ? 'AES-256-GCM encryption active with persistent BYOK_ENCRYPTION_KEY.'
        : 'AES-256-GCM active in ephemeral server memory (keys clear on restart).',
      capabilities: ['Per-user AI Engine API keys', 'Server-side validation', 'Masked fingerprints'],
      setupNote: byokPersistent ? undefined : 'Set BYOK_ENCRYPTION_KEY in production secrets for persistent vault storage.',
    },
    {
      id: 'firebase-cloud',
      name: 'Firebase Auth & Cloud Firestore',
      category: 'Database & Auth',
      status: 'connected',
      configured: true,
      summary: 'Configured client Auth (Google/Email) and Firestore workspace sync with RS256 server token verification.',
      capabilities: ['Workspace isolation', 'Real-time collaboration sync', 'RS256 ID token verification'],
    },
    {
      id: 'inbound-webhooks',
      name: 'Inbound Webhooks',
      category: 'Automation',
      status: 'connected',
      configured: true,
      summary: 'Signed token-verified inbound endpoints that dispatch real events into active workspace workflows.',
      capabilities: ['SHA-256 hashed secrets', 'One-time token reveal', 'Idempotent event dispatch'],
    },
    {
      id: 'email-outbound',
      name: 'Outbound Email (SMTP / Provider)',
      category: 'External Connectors',
      status: smtpConfigured ? 'partial' : 'unconfigured',
      configured: false,
      summary: smtpConfigured
        ? 'Provider env var detected, but outbound mailer driver is not wired yet.'
        : 'Not configured. External email workflow nodes honestly block execution until connected.',
      capabilities: ['Approval notifications', 'Customer follow-up dispatch'],
      setupNote: 'Connect an email delivery provider (e.g. Resend / SendGrid / SMTP) server-side to enable outbound sending.',
    },
    {
      id: 'slack-outbound',
      name: 'Slack Messaging Connector',
      category: 'External Connectors',
      status: slackConfigured ? 'partial' : 'unconfigured',
      configured: false,
      summary: slackConfigured
        ? 'Slack env var detected, but outbound webhook client is not enabled yet.'
        : 'Not configured. External Slack workflow nodes remain safely locked.',
      capabilities: ['Channel alerts', 'Approval requests in Slack'],
      setupNote: 'Add a verified Slack bot/webhook connector server-side to enable channel posting.',
    },
    {
      id: 'payments-outbound',
      name: 'Billing & Payments Provider',
      category: 'External Connectors',
      status: stripeConfigured ? 'partial' : 'unconfigured',
      configured: false,
      summary: stripeConfigured
        ? 'Payment key detected, but checkout/webhook billing routes are not active yet.'
        : 'Not configured. Pricing page displays plan readiness only; no charges are processed.',
      capabilities: ['Plan subscriptions', 'Usage overage invoicing'],
      setupNote: 'Connect Stripe/billing webhooks to activate paid subscriptions.',
    },
  ];
}

export function listWebhooks(workspaceId: string): PublicWebhookView[] {
  const store = ensureLoaded();
  return store.webhooks
    .filter((w) => w.workspaceId === workspaceId)
    .map(toPublicView);
}

export function createWebhook(input: {
  workspaceId: string;
  name: string;
  eventType: TriggerEventType;
  createdBy: string;
}): { ok: true; webhook: PublicWebhookView; secret: string } | { ok: false; error: string } {
  const workspaceId = input.workspaceId.trim().slice(0, 80);
  const name = input.name.trim().slice(0, 100);
  if (!workspaceId) return { ok: false, error: 'workspaceId is required.' };
  if (name.length < 2) return { ok: false, error: 'Webhook name must be at least 2 characters.' };

  const store = ensureLoaded();
  const count = store.webhooks.filter((w) => w.workspaceId === workspaceId).length;
  if (count >= MAX_WEBHOOKS_PER_WORKSPACE) {
    return { ok: false, error: `Maximum ${MAX_WEBHOOKS_PER_WORKSPACE} webhooks per workspace.` };
  }

  const secret = `tvwh_${crypto.randomBytes(24).toString('base64url')}`;
  const rec: WebhookRecord = {
    id: `wh-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    workspaceId,
    name,
    eventType: input.eventType,
    tokenHash: hashToken(secret),
    tokenHint: `${secret.slice(0, 8)}...${secret.slice(-4)}`,
    active: true,
    createdBy: input.createdBy.trim().slice(0, 80) || 'Owner',
    createdAt: new Date().toISOString(),
    triggerCount: 0,
  };

  store.webhooks.unshift(rec);
  persistStore();
  return { ok: true, webhook: toPublicView(rec), secret };
}

export function deleteWebhook(workspaceId: string, hookId: string): boolean {
  const store = ensureLoaded();
  const before = store.webhooks.length;
  store.webhooks = store.webhooks.filter(
    (w) => !(w.id === hookId && w.workspaceId === workspaceId)
  );
  if (store.webhooks.length === before) return false;
  persistStore();
  return true;
}

export function verifyWebhookSecret(
  hookId: string,
  presentedSecret: string
): { ok: true; webhook: WebhookRecord } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const rec = store.webhooks.find((w) => w.id === hookId);
  if (!rec) return { ok: false, status: 404, error: 'Webhook endpoint not found.' };
  if (!rec.active) return { ok: false, status: 403, error: 'Webhook endpoint is paused.' };
  if (!presentedSecret || presentedSecret.length < 12) {
    return { ok: false, status: 401, error: 'Missing webhook token. Pass X-Taskverse-Webhook-Token or Authorization: Bearer <secret>.' };
  }

  const expected = Buffer.from(rec.tokenHash, 'hex');
  const actual = Buffer.from(hashToken(presentedSecret.trim()), 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return { ok: false, status: 401, error: 'Invalid webhook token.' };
  }

  return { ok: true, webhook: rec };
}

export function markWebhookTriggered(hookId: string): void {
  const store = ensureLoaded();
  const rec = store.webhooks.find((w) => w.id === hookId);
  if (!rec) return;
  rec.lastTriggeredAt = new Date().toISOString();
  rec.triggerCount += 1;
  persistStore();
}
