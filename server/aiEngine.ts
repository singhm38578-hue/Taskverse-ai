import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { getBYOKStatusForUser, getDecryptedBYOKForUser } from './byokStore.ts';

// ---------------------------------------------------------------------------
// Centralized Configuration (env-configurable; never hardcode backup keys)
// ---------------------------------------------------------------------------
const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

function resolveModelName(): string {
  const raw = (process.env.GEMINI_MODEL || process.env.AI_MODEL || '').trim();
  if (!raw) return 'gemini-3.5-flash-lite';
  if (DEPRECATED_MODELS.has(raw.toLowerCase())) {
    console.warn(`[AI] Configured model "${raw}" is deprecated; falling back to gemini-3.5-flash-lite.`);
    return 'gemini-3.5-flash-lite';
  }
  return raw;
}

function resolveEffectiveModel(override?: string): string {
  if (!override) return MODEL_NAME;
  const clean = override.trim();
  if (!clean || !/^[a-z0-9][a-z0-9._-]{2,64}$/i.test(clean)) return MODEL_NAME;
  if (DEPRECATED_MODELS.has(clean.toLowerCase())) {
    console.warn(`[AI] Requested model "${clean}" is deprecated; falling back to ${MODEL_NAME}.`);
    return MODEL_NAME;
  }
  return clean;
}

function parseIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

export const MODEL_NAME = resolveModelName();
export const REQUEST_TIMEOUT_MS = parseIntEnv('AI_REQUEST_TIMEOUT_MS', 55_000, 5_000, 120_000);
export const MIN_REQUEST_DELAY_MS = parseIntEnv('AI_MIN_DELAY_MS', 1_500, 0, 15_000);
export const MAX_QUEUE_LENGTH = parseIntEnv('AI_MAX_QUEUE_LENGTH', 25, 1, 200);
export const MAX_RETRIES = parseIntEnv('AI_MAX_RETRIES', 2, 0, 2);
export const USER_RATE_LIMIT_PER_HOUR = parseIntEnv('AI_USER_RATE_LIMIT_PER_HOUR', 25, 1, 500);
export const WORKSPACE_RATE_LIMIT_PER_HOUR = parseIntEnv('AI_WORKSPACE_RATE_LIMIT_PER_HOUR', 60, 1, 2000);

const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const BASE_BACKOFF_MS = 1_200;
const MAX_BACKOFF_MS = 12_000;
const MAX_METRIC_RECORDS = 500;

export interface ProviderStatus {
  configured: boolean;
  provider: 'gemini' | 'unconfigured';
  model: string;
  message: string;
  rateLimitPerHour: number;
  workspaceRateLimitPerHour: number;
  timeoutSeconds: number;
  minDelayMs: number;
  maxQueueLength: number;
  maxRetries: number;
  queueWaiting: number;
  queueActive: boolean;
  cooldownActive?: boolean;
  cooldownSecondsRemaining?: number;
  cooldownCode?: string | null;
  cooldownReason?: string | null;
  byokConnected?: boolean;
  byokFingerprint?: string | null;
}

export interface AvailableAgentInput {
  id: string;
  name: string;
  role: string;
  description?: string;
}

export interface PlannedTaskStep {
  stepIndex: number;
  title: string;
  description: string;
  assignedRole: string;
  assignedAgentId?: string;
  assignedAgentName?: string;
  dependsOnStepIndices: number[];
  requiresHumanApproval: boolean;
  estimatedTokens: number;
}

export interface PlanGenerationResult {
  requestId?: string;
  objective: string;
  summary: string;
  steps: PlannedTaskStep[];
  provider: 'gemini' | 'demo_simulated';
  model: string;
  isSimulated: boolean;
  latencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  retryCount?: number;
  queueWaitMs?: number;
  keySource?: 'platform' | 'byok' | 'none';
}

export interface TaskExecutionInput {
  taskId: string;
  taskTitle: string;
  taskDescription: string;
  agentName: string;
  agentRole: string;
  agentInstructions: string;
  agentCapabilities: string[];
  dependencyOutputs: { taskTitle: string; agentName: string; output: string }[];
  revisionInstructions?: string;
  mode: 'live' | 'demo_simulated';
  requestId?: string;
  userId?: string;
  workspaceId?: string;
  operation?: string;
  agentMemoryContext?: string;
}

export interface TaskExecutionResult {
  requestId?: string;
  outputText: string;
  provider: 'gemini' | 'demo_simulated';
  model: string;
  isSimulated: boolean;
  latencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  retryCount?: number;
  queueWaitMs?: number;
  keySource?: 'platform' | 'byok' | 'none';
  warnings: string[];
}

export interface GeminiExecutionContext {
  requestId?: string;
  userId: string;
  workspaceId: string;
  agentName: string;
  operation:
    | 'manager_plan'
    | 'agent_execution'
    | 'voice_command'
    | 'voice_agent_chat'
    | 'voice_meeting_turn'
    | 'voice_meeting_summary'
    | 'workflow_agent'
    | 'workflow_doctor'
    | 'workflow_generation'
    | 'byok_validation';
  input: string;
  systemInstruction?: string;
  responseFormat?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
  timeoutMs?: number;
  maxOutputTokens?: number;
  cacheTtlMs?: number;
  label?: string;
  bypassRateLimit?: boolean;
  modelOverride?: string;
}

export interface GeminiExecutionResponse {
  requestId: string;
  outputText: string;
  provider: 'gemini';
  model: string;
  latencyMs: number;
  queueWaitMs: number;
  retryCount: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  keySource: 'platform' | 'byok';
}

export interface AIMetricEntry {
  requestId: string;
  userId: string;
  workspaceId: string;
  agentName: string;
  operation: string;
  provider: 'gemini';
  model: string;
  keySource: 'platform' | 'byok' | 'none';
  status: 'success' | 'error' | 'cancelled';
  errorCode?: string;
  httpStatus?: number;
  retryCount: number;
  queueWaitMs: number;
  latencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  timestamp: string;
}

export interface AIMetricsSnapshot {
  provider: 'gemini' | 'unconfigured';
  model: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  cancelledRequests: number;
  rateLimitErrors: number;
  quotaExhaustedErrors: number;
  totalRetries: number;
  queueWaiting: number;
  queueActive: boolean;
  maxQueueLength: number;
  minDelayMs: number;
  maxRetries: number;
  userRateLimitPerHour: number;
  workspaceRateLimitPerHour: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: null;
  estimatedCostInr: null;
  costDisclaimer: string;
  byAgent: {
    agentName: string;
    total: number;
    success: number;
    failed: number;
    rateLimitErrors: number;
    retries: number;
    estimatedTokens: number;
  }[];
  recentRequests: Omit<AIMetricEntry, 'userId'>[];
}

// ---------------------------------------------------------------------------
// API Key Resolution (Platform env key OR caller's decrypted BYOK key)
// ---------------------------------------------------------------------------
export function getGeminiApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY?.trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY' || raw.length < 10) return null;
  return raw;
}

let cachedPlatformClient: GoogleGenAI | null = null;
let cachedPlatformKey: string | null = null;

function resolveClientForUser(userId?: string): { client: GoogleGenAI; keySource: 'platform' | 'byok' } {
  // Never store BYOK keys or clients in shared global caches
  if (userId) {
    const byokKey = getDecryptedBYOKForUser(userId);
    if (byokKey) {
      return {
        client: new GoogleGenAI({
          apiKey: byokKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        }),
        keySource: 'byok',
      };
    }
  }

  const platformKey = getGeminiApiKey();
  if (!platformKey) {
    const err = new Error(
      'AI Engine API key is not configured on the server and no personal BYOK key is connected. Add a key in Settings > API Key Settings or Settings > Secrets to run live AI.'
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 503;
    err.code = 'AI_PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  if (!cachedPlatformClient || cachedPlatformKey !== platformKey) {
    cachedPlatformClient = new GoogleGenAI({
      apiKey: platformKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedPlatformKey = platformKey;
  }
  return { client: cachedPlatformClient, keySource: 'platform' };
}

let cachedPlatformAudioClient: GoogleGenAI | null = null;
let cachedPlatformAudioKey: string | null = null;

/**
 * Dedicated v1beta Gemini client for TTS / audio endpoints (`gemini-3.8-flash-lite-tts`).
 * Reuses the exact same server-side GEMINI_API_KEY or user BYOK key without exposing it.
 */
export function resolveAudioClientForUser(userId?: string): { client: GoogleGenAI; keySource: 'platform' | 'byok' } {
  if (userId) {
    const byokKey = getDecryptedBYOKForUser(userId);
    if (byokKey) {
      return {
        client: new GoogleGenAI({
          apiKey: byokKey,
          apiVersion: 'v1beta',
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        }),
        keySource: 'byok',
      };
    }
  }

  const platformKey = getGeminiApiKey();
  if (!platformKey) {
    const err = new Error(
      'AI Engine API key is not configured on the server and no personal BYOK key is connected.'
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 503;
    err.code = 'AI_PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  if (!cachedPlatformAudioClient || cachedPlatformAudioKey !== platformKey) {
    cachedPlatformAudioClient = new GoogleGenAI({
      apiKey: platformKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedPlatformAudioKey = platformKey;
  }
  return { client: cachedPlatformAudioClient, keySource: 'platform' };
}

export function getProviderStatus(userId?: string): ProviderStatus {
  const platformKey = getGeminiApiKey();
  const byok = userId ? getBYOKStatusForUser(userId) : null;
  const configured = Boolean(platformKey || byok?.connected);

  if (!configured) {
    return {
      configured: false,
      provider: 'unconfigured',
      model: MODEL_NAME,
      message:
        'No live AI provider key detected on server. Configure an AI Engine API key in Settings > Secrets or connect your own key in Settings > API Key Settings. Simulated Demo Mode remains available.',
      rateLimitPerHour: USER_RATE_LIMIT_PER_HOUR,
      workspaceRateLimitPerHour: WORKSPACE_RATE_LIMIT_PER_HOUR,
      timeoutSeconds: Math.round(REQUEST_TIMEOUT_MS / 1000),
      minDelayMs: MIN_REQUEST_DELAY_MS,
      maxQueueLength: MAX_QUEUE_LENGTH,
      maxRetries: MAX_RETRIES,
      queueWaiting: globalQueue.length,
      queueActive: queueRunning,
      cooldownActive: getProviderCooldownState().active,
      cooldownSecondsRemaining: getProviderCooldownState().secondsRemaining,
      cooldownCode: getProviderCooldownState().code,
      cooldownReason: getProviderCooldownState().reason,
      byokConnected: false,
      byokFingerprint: null,
    };
  }

  const cd = getProviderCooldownState();
  return {
    configured: true,
    provider: 'gemini',
    model: MODEL_NAME,
    message: cd.active
      ? `AI Engine cooling down for ${cd.secondsRemaining}s (${cd.reason || 'rate limit'}).`
      : byok?.connected
      ? `Central AI Engine ready using ${MODEL_NAME} with your connected BYOK key (${byok.keyFingerprint}).`
      : `Central AI Engine ready using ${MODEL_NAME} (queued, sequential, max ${MAX_RETRIES} retries).`,
    rateLimitPerHour: USER_RATE_LIMIT_PER_HOUR,
    workspaceRateLimitPerHour: WORKSPACE_RATE_LIMIT_PER_HOUR,
    timeoutSeconds: Math.round(REQUEST_TIMEOUT_MS / 1000),
    minDelayMs: MIN_REQUEST_DELAY_MS,
    maxQueueLength: MAX_QUEUE_LENGTH,
    maxRetries: MAX_RETRIES,
    queueWaiting: globalQueue.length,
    queueActive: queueRunning,
    cooldownActive: cd.active,
    cooldownSecondsRemaining: cd.secondsRemaining,
    cooldownCode: cd.code,
    cooldownReason: cd.reason,
    byokConnected: Boolean(byok?.connected),
    byokFingerprint: byok?.keyFingerprint ?? null,
  };
}

// ---------------------------------------------------------------------------
// Provider 429 / Quota Cooldown Circuit Breaker & Short-TTL Response Cache
// ---------------------------------------------------------------------------
let providerCooldownUntilMs = 0;
let providerCooldownCode: string | null = null;
let providerCooldownReason: string | null = null;

export function getProviderCooldownState(): {
  active: boolean;
  secondsRemaining: number;
  code: string | null;
  reason: string | null;
} {
  const now = Date.now();
  if (providerCooldownUntilMs <= now) {
    providerCooldownUntilMs = 0;
    providerCooldownCode = null;
    providerCooldownReason = null;
    return { active: false, secondsRemaining: 0, code: null, reason: null };
  }
  return {
    active: true,
    secondsRemaining: Math.max(1, Math.ceil((providerCooldownUntilMs - now) / 1000)),
    code: providerCooldownCode,
    reason: providerCooldownReason,
  };
}

export function recordProviderCooldown(opts: {
  durationMs: number;
  code: string;
  reason: string;
}): void {
  const clamped = Math.max(3_000, Math.min(300_000, Math.round(opts.durationMs)));
  const targetUntil = Date.now() + clamped;
  if (targetUntil > providerCooldownUntilMs) {
    providerCooldownUntilMs = targetUntil;
    providerCooldownCode = opts.code;
    providerCooldownReason = opts.reason.slice(0, 180);
  }
}

export function clearProviderCooldown(): void {
  providerCooldownUntilMs = 0;
  providerCooldownCode = null;
  providerCooldownReason = null;
}

const MAX_RESPONSE_CACHE_ENTRIES = 120;
const responseCache = new Map<string, { expiresAt: number; response: GeminiExecutionResponse }>();

function buildResponseCacheKey(ctx: GeminiExecutionContext): string {
  const payload = JSON.stringify({
    op: ctx.operation,
    model: resolveEffectiveModel(ctx.modelOverride),
    sys: ctx.systemInstruction || '',
    inp: ctx.input,
    fmt: ctx.responseFormat || null,
    max: ctx.maxOutputTokens || null,
  });
  const digest = crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24);
  return `${ctx.userId}:${ctx.workspaceId}:${ctx.operation}:${digest}`;
}

function pruneResponseCache() {
  const now = Date.now();
  for (const [k, v] of responseCache.entries()) {
    if (v.expiresAt <= now) responseCache.delete(k);
  }
  while (responseCache.size > MAX_RESPONSE_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (!oldestKey) break;
    responseCache.delete(oldestKey);
  }
}

// ---------------------------------------------------------------------------
// Per-User and Per-Workspace Rate Limiting (Server-Side)
// ---------------------------------------------------------------------------
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  bucketKey: string,
  maxRequests = USER_RATE_LIMIT_PER_HOUR
): { allowed: boolean; remaining: number; resetMinutes: number } {
  const now = Date.now();
  const prev = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (prev.length >= maxRequests) {
    const oldest = prev[0];
    const resetMinutes = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 60000));
    rateBuckets.set(bucketKey, prev);
    return { allowed: false, remaining: 0, resetMinutes };
  }
  prev.push(now);
  rateBuckets.set(bucketKey, prev);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - prev.length),
    resetMinutes: 60,
  };
}

export function checkUserAndWorkspaceRateLimit(
  userId: string,
  workspaceId: string
): { allowed: boolean; scope?: 'user' | 'workspace'; remaining: number; resetMinutes: number; message?: string } {
  const now = Date.now();
  const userKey = `user:${userId}`;
  const wsKey = `ws:${workspaceId}`;

  const userPrev = (rateBuckets.get(userKey) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (userPrev.length >= USER_RATE_LIMIT_PER_HOUR) {
    const resetMinutes = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - userPrev[0])) / 60000));
    rateBuckets.set(userKey, userPrev);
    return {
      allowed: false,
      scope: 'user',
      remaining: 0,
      resetMinutes,
      message: `Per-user hourly AI limit reached (${USER_RATE_LIMIT_PER_HOUR}/hr). Try again in ${resetMinutes} min.`,
    };
  }

  const wsPrev = (rateBuckets.get(wsKey) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (wsPrev.length >= WORKSPACE_RATE_LIMIT_PER_HOUR) {
    const resetMinutes = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - wsPrev[0])) / 60000));
    rateBuckets.set(wsKey, wsPrev);
    return {
      allowed: false,
      scope: 'workspace',
      remaining: 0,
      resetMinutes,
      message: `Workspace hourly AI limit reached (${WORKSPACE_RATE_LIMIT_PER_HOUR}/hr). Try again in ${resetMinutes} min.`,
    };
  }

  userPrev.push(now);
  wsPrev.push(now);
  rateBuckets.set(userKey, userPrev);
  rateBuckets.set(wsKey, wsPrev);

  return {
    allowed: true,
    remaining: Math.min(USER_RATE_LIMIT_PER_HOUR - userPrev.length, WORKSPACE_RATE_LIMIT_PER_HOUR - wsPrev.length),
    resetMinutes: 60,
  };
}

// ---------------------------------------------------------------------------
// Idempotency / Duplicate Request Prevention
// ---------------------------------------------------------------------------
const inFlightKeys = new Set<string>();

export function acquireIdempotencyKey(key: string): boolean {
  if (!key) return true;
  if (inFlightKeys.has(key)) return false;
  inFlightKeys.add(key);
  return true;
}

export function releaseIdempotencyKey(key: string): void {
  if (!key) return;
  inFlightKeys.delete(key);
}

// ---------------------------------------------------------------------------
// Metrics Ledger (Scoped by User & Workspace; Zero Secrets Stored)
// ---------------------------------------------------------------------------
const metricRecords: AIMetricEntry[] = [];

function recordMetric(entry: AIMetricEntry): void {
  metricRecords.unshift(entry);
  if (metricRecords.length > MAX_METRIC_RECORDS) {
    metricRecords.length = MAX_METRIC_RECORDS;
  }
}

export function getAIMetrics(workspaceId: string, userId?: string): AIMetricsSnapshot {
  const scoped = metricRecords.filter(
    (m) => m.workspaceId === workspaceId && (!userId || m.userId === userId)
  );
  const byAgentMap = new Map<
    string,
    { agentName: string; total: number; success: number; failed: number; rateLimitErrors: number; retries: number; estimatedTokens: number }
  >();

  let successfulRequests = 0;
  let failedRequests = 0;
  let cancelledRequests = 0;
  let rateLimitErrors = 0;
  let quotaExhaustedErrors = 0;
  let totalRetries = 0;
  let estimatedInputTokens = 0;
  let estimatedOutputTokens = 0;

  for (const r of scoped) {
    totalRetries += r.retryCount;
    estimatedInputTokens += r.estimatedInputTokens;
    estimatedOutputTokens += r.estimatedOutputTokens;
    if (r.status === 'success') successfulRequests += 1;
    else if (r.status === 'cancelled') cancelledRequests += 1;
    else failedRequests += 1;

    if (r.httpStatus === 429 || r.errorCode === 'RATE_LIMIT_WAIT' || r.errorCode === 'QUOTA_EXHAUSTED') {
      rateLimitErrors += 1;
    }
    if (r.errorCode === 'DAILY_QUOTA_EXHAUSTED') {
      rateLimitErrors += 1;
      quotaExhaustedErrors += 1;
    }

    const key = r.agentName || r.operation || 'Unknown';
    const existing = byAgentMap.get(key) || {
      agentName: key,
      total: 0,
      success: 0,
      failed: 0,
      rateLimitErrors: 0,
      retries: 0,
      estimatedTokens: 0,
    };
    existing.total += 1;
    if (r.status === 'success') existing.success += 1;
    else if (r.status !== 'cancelled') existing.failed += 1;
    if (
      r.httpStatus === 429 ||
      r.errorCode === 'RATE_LIMIT_WAIT' ||
      r.errorCode === 'QUOTA_EXHAUSTED' ||
      r.errorCode === 'DAILY_QUOTA_EXHAUSTED'
    ) {
      existing.rateLimitErrors += 1;
    }
    existing.retries += r.retryCount;
    existing.estimatedTokens += r.estimatedInputTokens + r.estimatedOutputTokens;
    byAgentMap.set(key, existing);
  }

  return {
    provider: getGeminiApiKey() || (userId && getBYOKStatusForUser(userId).connected) ? 'gemini' : 'unconfigured',
    model: MODEL_NAME,
    totalRequests: scoped.length,
    successfulRequests,
    failedRequests,
    cancelledRequests,
    rateLimitErrors,
    quotaExhaustedErrors,
    totalRetries,
    queueWaiting: globalQueue.length,
    queueActive: queueRunning,
    maxQueueLength: MAX_QUEUE_LENGTH,
    minDelayMs: MIN_REQUEST_DELAY_MS,
    maxRetries: MAX_RETRIES,
    userRateLimitPerHour: USER_RATE_LIMIT_PER_HOUR,
    workspaceRateLimitPerHour: WORKSPACE_RATE_LIMIT_PER_HOUR,
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedCostUsd: null,
    estimatedCostInr: null,
    costDisclaimer:
      'Actual billing cost is unavailable because AI Engine provider billing API data is not connected. Do not assume ₹0 cost without verifying your provider billing console.',
    byAgent: Array.from(byAgentMap.values()).sort((a, b) => b.total - a.total),
    recentRequests: scoped.slice(0, 50).map(({ userId: _u, ...rest }) => rest),
  };
}

// ---------------------------------------------------------------------------
// Error Classification & Retry-After / Daily Quota Parsing
// ---------------------------------------------------------------------------
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function makeCodedError(message: string, statusCode: number, code: string, retryAfterSeconds?: number) {
  const err = new Error(message) as Error & {
    statusCode?: number;
    code?: string;
    retryAfterSeconds?: number;
  };
  err.statusCode = statusCode;
  err.code = code;
  if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds)) {
    err.retryAfterSeconds = retryAfterSeconds;
  }
  return err;
}

function extractRetryAfterMs(err: unknown): number | null {
  const e = err as {
    headers?: Headers | Record<string, string | string[] | undefined>;
    response?: { headers?: Headers | Record<string, string | string[] | undefined> };
    message?: string;
    retryAfterSeconds?: number;
  };
  if (typeof e?.retryAfterSeconds === 'number' && e.retryAfterSeconds > 0) {
    return Math.min(MAX_BACKOFF_MS, Math.round(e.retryAfterSeconds * 1000));
  }

  const readHeader = (headers?: Headers | Record<string, string | string[] | undefined>): string | null => {
    if (!headers) return null;
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get('retry-after');
    }
    const rec = headers as Record<string, string | string[] | undefined>;
    for (const k of Object.keys(rec)) {
      if (k.toLowerCase() === 'retry-after') {
        const v = rec[k];
        return Array.isArray(v) ? v[0] ?? null : v ?? null;
      }
    }
    return null;
  };

  const headerVal = readHeader(e?.headers) || readHeader(e?.response?.headers);
  if (headerVal) {
    const asNum = Number(headerVal);
    if (Number.isFinite(asNum) && asNum >= 0) {
      return Math.min(MAX_BACKOFF_MS, Math.round(asNum * 1000));
    }
    const asDate = Date.parse(headerVal);
    if (!Number.isNaN(asDate)) {
      const delta = asDate - Date.now();
      if (delta > 0) return Math.min(MAX_BACKOFF_MS, delta);
    }
  }

  const msg = e?.message || '';
  const retryMatch = msg.match(/retry in\s+([0-9]+(?:\.[0-9]+)?)\s*s/i);
  if (retryMatch) {
    return Math.min(MAX_BACKOFF_MS, Math.round(Number(retryMatch[1]) * 1000));
  }
  return null;
}

export function classifyUpstreamError(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
  isDailyQuota: boolean;
  retryAfterMs: number | null;
} {
  const e = err as { statusCode?: number; status?: number; code?: string; message?: string; name?: string };
  const msg = e?.message || 'Unexpected AI execution error.';
  const lower = msg.toLowerCase();
  const statusHint = e?.status || e?.statusCode || 0;

  if (e?.code === 'REQUEST_CANCELLED' || e?.name === 'AbortError' || lower.includes('cancelled by user')) {
    return {
      status: 499,
      code: 'REQUEST_CANCELLED',
      message: 'AI request was cancelled.',
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: null,
    };
  }
  if (e?.code === 'QUEUE_FULL') {
    return {
      status: 503,
      code: 'QUEUE_FULL',
      message: msg,
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: 5000,
    };
  }
  if (e?.code === 'DUPLICATE_REQUEST') {
    return {
      status: 409,
      code: 'DUPLICATE_REQUEST',
      message: msg,
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: null,
    };
  }
  if (e?.code === 'AI_PROVIDER_NOT_CONFIGURED') {
    return {
      status: 503,
      code: 'AI_PROVIDER_NOT_CONFIGURED',
      message: msg,
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: null,
    };
  }
  if (e?.code === 'EXECUTION_TIMEOUT') {
    return {
      status: 504,
      code: 'EXECUTION_TIMEOUT',
      message: msg,
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: null,
    };
  }

  // Never retry auth / invalid key / malformed request errors
  if (
    msg.includes('API_KEY_INVALID') ||
    statusHint === 401 ||
    (statusHint === 400 && lower.includes('api key'))
  ) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message:
        'The AI Engine API key appears invalid. Verify your server key in Settings > Secrets or reconnect your key in Settings > API Key Settings.',
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: null,
    };
  }
  if (msg.includes('PERMISSION_DENIED') || statusHint === 403) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'AI provider denied permission. Check your API key permissions and billing tier.',
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: null,
    };
  }
  if (statusHint === 400 || msg.includes('INVALID_ARGUMENT')) {
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      message: msg.slice(0, 280),
      retryable: false,
      isDailyQuota: false,
      retryAfterMs: null,
    };
  }

  // Quota & 429 handling
  const is429 =
    statusHint === 429 ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests');

  if (is429) {
    const isDailyQuota =
      /per.?day|daily quota|free daily|limit:\s*0\b|requests per day|rpd|quota exceeded for quota metric.*day/i.test(
        msg
      );
    if (isDailyQuota) {
      return {
        status: 429,
        code: 'DAILY_QUOTA_EXHAUSTED',
        message:
          'Daily AI Engine quota is exhausted. Retrying will not succeed until quota resets (midnight Pacific), you upgrade your billing tier, or you connect your own API key in Settings.',
        retryable: false,
        isDailyQuota: true,
        retryAfterMs: null,
      };
    }
    const retryAfterMs = extractRetryAfterMs(err);
    const waitSec = retryAfterMs ? Math.max(1, Math.ceil(retryAfterMs / 1000)) : 5;
    return {
      status: 429,
      code: 'RATE_LIMIT_WAIT',
      message: `AI Engine rate limit (429) reached. Please wait approximately ${waitSec}s before trying again (automatic retries exhausted).`,
      retryable: true,
      isDailyQuota: false,
      retryAfterMs,
    };
  }

  // Transient upstream 5xx errors
  if (statusHint === 500 || statusHint === 502 || statusHint === 503 || statusHint === 504 || lower.includes('overloaded')) {
    return {
      status: statusHint || 503,
      code: 'UPSTREAM_TRANSIENT_ERROR',
      message: `AI provider temporarily unavailable (${statusHint || 503}). Please wait briefly and try again.`,
      retryable: true,
      isDailyQuota: false,
      retryAfterMs: extractRetryAfterMs(err),
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_AI_ERROR',
    message: msg.slice(0, 320),
    retryable: false,
    isDailyQuota: false,
    retryAfterMs: null,
  };
}

export function mapUpstreamError(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
} {
  const c = classifyUpstreamError(err);
  return {
    status: c.status,
    code: c.code,
    message: c.message,
    retryAfterSeconds: c.retryAfterMs ? Math.ceil(c.retryAfterMs / 1000) : undefined,
  };
}

export async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        makeCodedError(
          `${label} timed out after ${Math.round(ms / 1000)}s. You can safely retry this request.`,
          504,
          'EXECUTION_TIMEOUT'
        )
      );
    }, ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(makeCodedError('Request cancelled by user.', 499, 'REQUEST_CANCELLED'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(makeCodedError('Request cancelled by user.', 499, 'REQUEST_CANCELLED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// ---------------------------------------------------------------------------
// Global Sequential Server-Side Request Queue + Cancellation Registry
// ---------------------------------------------------------------------------
interface QueueItem {
  requestId: string;
  userId: string;
  workspaceId: string;
  agentName: string;
  operation: string;
  enqueuedAt: number;
  maxRetries: number;
  minDelayMs: number;
  timeoutMs: number;
  controller: AbortController;
  cancelled: boolean;
  run: (attempt: number, signal: AbortSignal) => Promise<unknown>;
  resolve: (value: { result: unknown; retryCount: number; queueWaitMs: number; latencyMs: number }) => void;
  reject: (err: unknown) => void;
}

const globalQueue: QueueItem[] = [];
const registeredRequests = new Map<string, { item: QueueItem; userId: string }>();
let queueRunning = false;
let lastFinishedAt = 0;

function removeFromQueue(requestId: string): boolean {
  const idx = globalQueue.findIndex((q) => q.requestId === requestId);
  if (idx >= 0) {
    globalQueue.splice(idx, 1);
    return true;
  }
  return false;
}

export function cancelGeminiRequest(requestId: string, requesterUid: string): {
  cancelled: boolean;
  status: 'cancelled_queued' | 'cancelled_in_flight' | 'not_found' | 'forbidden';
} {
  const entry = registeredRequests.get(requestId);
  if (!entry) return { cancelled: false, status: 'not_found' };
  if (entry.userId !== requesterUid) return { cancelled: false, status: 'forbidden' };

  entry.item.cancelled = true;
  entry.item.controller.abort();

  const wasQueued = removeFromQueue(requestId);
  if (wasQueued) {
    registeredRequests.delete(requestId);
    entry.item.reject(makeCodedError('Request cancelled while waiting in queue.', 499, 'REQUEST_CANCELLED'));
    return { cancelled: true, status: 'cancelled_queued' };
  }
  return { cancelled: true, status: 'cancelled_in_flight' };
}

async function processNextInQueue(): Promise<void> {
  if (queueRunning) return;
  queueRunning = true;

  while (globalQueue.length > 0) {
    const item = globalQueue.shift()!;
    if (item.cancelled || item.controller.signal.aborted) {
      registeredRequests.delete(item.requestId);
      item.reject(makeCodedError('Request cancelled by user.', 499, 'REQUEST_CANCELLED'));
      continue;
    }

    // Enforce global minimum spacing delay between sequential upstream requests
    const sinceLast = Date.now() - lastFinishedAt;
    if (lastFinishedAt > 0 && item.minDelayMs > 0 && sinceLast < item.minDelayMs) {
      try {
        await sleepWithAbort(item.minDelayMs - sinceLast, item.controller.signal);
      } catch (cancelErr) {
        registeredRequests.delete(item.requestId);
        item.reject(cancelErr);
        continue;
      }
    }

    const queueWaitMs = Date.now() - item.enqueuedAt;
    const execStart = Date.now();
    let retryCount = 0;

    try {
      let lastErr: unknown = null;
      let succeeded = false;
      let output: unknown;

      for (let attempt = 0; attempt <= item.maxRetries; attempt += 1) {
        if (item.cancelled || item.controller.signal.aborted) {
          throw makeCodedError('Request cancelled by user.', 499, 'REQUEST_CANCELLED');
        }
        try {
          output = await withTimeout(
            item.run(attempt, item.controller.signal),
            item.timeoutMs,
            `${item.agentName} (${item.operation})`
          );
          if (item.cancelled || item.controller.signal.aborted) {
            throw makeCodedError('Request cancelled by user.', 499, 'REQUEST_CANCELLED');
          }
          succeeded = true;
          break;
        } catch (err) {
          lastErr = err;
          const classified = classifyUpstreamError(err);
          const canRetry =
            classified.retryable &&
            !classified.isDailyQuota &&
            attempt < item.maxRetries &&
            !item.cancelled &&
            !item.controller.signal.aborted;

          if (!canRetry) {
            throw err;
          }

          retryCount += 1;
          const jitterMs = Math.floor(Math.random() * 450);
          const expDelay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, attempt)) + jitterMs;
          const delayMs = classified.retryAfterMs !== null ? classified.retryAfterMs + Math.floor(Math.random() * 250) : expDelay;

          console.warn(
            `[AI-QUEUE] req=${item.requestId} op=${item.operation} agent="${item.agentName}" status=${classified.status} code=${classified.code} retry=${retryCount}/${item.maxRetries} waitMs=${delayMs}`
          );

          await sleepWithAbort(delayMs, item.controller.signal);
        }
      }

      if (succeeded) {
        const latencyMs = Date.now() - execStart;
        console.log(
          `[AI-QUEUE] req=${item.requestId} op=${item.operation} agent="${item.agentName}" status=ok retries=${retryCount} queueWaitMs=${queueWaitMs} latencyMs=${latencyMs}`
        );
        item.resolve({ result: output, retryCount, queueWaitMs, latencyMs });
      } else {
        throw lastErr || new Error('AI request failed after retries.');
      }
    } catch (err) {
      const normalizedErr =
        item.cancelled || item.controller.signal.aborted
          ? makeCodedError('Request cancelled by user.', 499, 'REQUEST_CANCELLED')
          : err;
      const classified = classifyUpstreamError(normalizedErr);
      if (classified.isDailyQuota) {
        recordProviderCooldown({
          durationMs: 120_000,
          code: classified.code,
          reason: 'Daily AI Engine quota exhausted — pausing automatic requests.',
        });
      } else if (classified.status === 429) {
        const waitMs = classified.retryAfterMs !== null ? Math.max(8_000, classified.retryAfterMs) : 15_000;
        recordProviderCooldown({
          durationMs: waitMs,
          code: classified.code,
          reason: `Provider rate limit hit (429). Cooling down for ${Math.ceil(waitMs / 1000)}s.`,
        });
      }
      console.warn(
        `[AI-QUEUE] req=${item.requestId} op=${item.operation} agent="${item.agentName}" status=${classified.status} code=${classified.code} retries=${retryCount} queueWaitMs=${queueWaitMs}`
      );
      const enriched = normalizedErr as Error & { retryCount?: number; queueWaitMs?: number };
      if (enriched && typeof enriched === 'object') {
        enriched.retryCount = retryCount;
        enriched.queueWaitMs = queueWaitMs;
      }
      item.reject(normalizedErr);
    } finally {
      lastFinishedAt = Date.now();
      registeredRequests.delete(item.requestId);
    }
  }

  queueRunning = false;
}

export interface QueuedExecutionOptions<T> {
  requestId?: string;
  userId: string;
  workspaceId: string;
  agentName: string;
  operation: string;
  maxRetries?: number;
  minDelayMs?: number;
  timeoutMs?: number;
  run: (attempt: number, signal: AbortSignal) => Promise<T>;
}

/**
 * Shared global sequential FIFO scheduler with duplicate ID detection,
 * queue length cap, cancellation, timeout, Retry-After support, and max retries.
 */
export function runThroughQueueAndRetry<T>(
  opts: QueuedExecutionOptions<T>
): Promise<{ result: T; retryCount: number; queueWaitMs: number; latencyMs: number; requestId: string }> {
  const requestId = (opts.requestId || '').trim() || `req_${crypto.randomUUID().slice(0, 12)}`;

  if (registeredRequests.has(requestId)) {
    return Promise.reject(
      makeCodedError(
        'A request with this ID is already queued or running. Duplicate requests are blocked.',
        409,
        'DUPLICATE_REQUEST'
      )
    );
  }

  if (globalQueue.length >= MAX_QUEUE_LENGTH) {
    return Promise.reject(
      makeCodedError(
        `The AI queue is currently busy (${globalQueue.length}/${MAX_QUEUE_LENGTH} waiting). Please wait a few seconds and try again.`,
        503,
        'QUEUE_FULL',
        5
      )
    );
  }

  const controller = new AbortController();
  return new Promise((resolve, reject) => {
    const item: QueueItem = {
      requestId,
      userId: opts.userId,
      workspaceId: opts.workspaceId,
      agentName: opts.agentName,
      operation: opts.operation,
      enqueuedAt: Date.now(),
      maxRetries: Math.min(2, Math.max(0, opts.maxRetries ?? MAX_RETRIES)),
      minDelayMs: opts.minDelayMs ?? MIN_REQUEST_DELAY_MS,
      timeoutMs: opts.timeoutMs ?? REQUEST_TIMEOUT_MS,
      controller,
      cancelled: false,
      run: opts.run,
      resolve: (val) => resolve({ ...(val as { result: T; retryCount: number; queueWaitMs: number; latencyMs: number }), requestId }),
      reject,
    };

    registeredRequests.set(requestId, { item, userId: opts.userId });
    globalQueue.push(item);
    void processNextInQueue();
  });
}

// ---------------------------------------------------------------------------
// Single Centralized Gemini API Call Gateway (ONLY place calling interactions.create)
// ---------------------------------------------------------------------------
export async function executeGeminiInteraction(
  ctx: GeminiExecutionContext
): Promise<GeminiExecutionResponse> {
  // 1) Serve short-TTL cache hit before consuming quota or hitting queue
  const useCache = typeof ctx.cacheTtlMs === 'number' && ctx.cacheTtlMs > 0;
  const cacheKey = useCache ? buildResponseCacheKey(ctx) : '';
  if (useCache) {
    pruneResponseCache();
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.response,
        queueWaitMs: 0,
        latencyMs: 0,
        retryCount: 0,
      };
    }
  }

  // 2) Respect active provider 429/quota cooldown circuit breaker
  const cooldown = getProviderCooldownState();
  if (cooldown.active) {
    throw makeCodedError(
      `${cooldown.reason || 'AI Engine rate limit active.'} Please wait ${cooldown.secondsRemaining}s before resuming.`,
      429,
      cooldown.code || 'RATE_LIMIT_WAIT',
      cooldown.secondsRemaining
    );
  }

  const effectiveModel = resolveEffectiveModel(ctx.modelOverride);

  if (!ctx.bypassRateLimit) {
    const limit = checkUserAndWorkspaceRateLimit(ctx.userId, ctx.workspaceId);
    if (!limit.allowed) {
      recordMetric({
        requestId: ctx.requestId || `rl_${crypto.randomUUID().slice(0, 8)}`,
        userId: ctx.userId,
        workspaceId: ctx.workspaceId,
        agentName: ctx.agentName,
        operation: ctx.operation,
        provider: 'gemini',
        model: effectiveModel,
        keySource: 'none',
        status: 'error',
        errorCode: 'RATE_LIMIT_WAIT',
        httpStatus: 429,
        retryCount: 0,
        queueWaitMs: 0,
        latencyMs: 0,
        estimatedInputTokens: 0,
        estimatedOutputTokens: 0,
        timestamp: new Date().toISOString(),
      });
      throw makeCodedError(limit.message || 'Rate limit reached.', 429, 'RATE_LIMIT_WAIT', limit.resetMinutes * 60);
    }
  }

  let client: GoogleGenAI;
  let keySource: 'platform' | 'byok';
  try {
    const resolved = resolveClientForUser(ctx.userId);
    client = resolved.client;
    keySource = resolved.keySource;
  } catch (err) {
    const c = classifyUpstreamError(err);
    recordMetric({
      requestId: ctx.requestId || `nc_${crypto.randomUUID().slice(0, 8)}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      agentName: ctx.agentName,
      operation: ctx.operation,
      provider: 'gemini',
      model: effectiveModel,
      keySource: 'none',
      status: 'error',
      errorCode: c.code,
      httpStatus: c.status,
      retryCount: 0,
      queueWaitMs: 0,
      latencyMs: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      timestamp: new Date().toISOString(),
    });
    throw err;
  }

  const inputTokens = estimateTokens((ctx.systemInstruction || '') + ctx.input);

  const clampedMaxOutput =
    typeof ctx.maxOutputTokens === 'number' && Number.isFinite(ctx.maxOutputTokens)
      ? Math.max(64, Math.min(4096, Math.round(ctx.maxOutputTokens)))
      : undefined;

  try {
    const queued = await runThroughQueueAndRetry({
      requestId: ctx.requestId,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      agentName: ctx.agentName,
      operation: ctx.operation,
      timeoutMs: ctx.timeoutMs || REQUEST_TIMEOUT_MS,
      run: async () => {
        const interaction = await client.interactions.create({
          model: effectiveModel,
          input: ctx.input,
          ...(ctx.systemInstruction ? { system_instruction: ctx.systemInstruction } : {}),
          ...(ctx.responseFormat ? { response_format: ctx.responseFormat } : {}),
          ...(clampedMaxOutput
            ? { generation_config: { max_output_tokens: clampedMaxOutput } }
            : {}),
          store: false,
        });
        return interaction;
      },
    });

    const outputText = queued.result.output_text?.trim() || '';
    if (!outputText) {
      throw makeCodedError('The AI model returned an empty response.', 502, 'EMPTY_MODEL_OUTPUT');
    }

    const outputTokens = estimateTokens(outputText);
    recordMetric({
      requestId: queued.requestId,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      agentName: ctx.agentName,
      operation: ctx.operation,
      provider: 'gemini',
      model: effectiveModel,
      keySource,
      status: 'success',
      httpStatus: 200,
      retryCount: queued.retryCount,
      queueWaitMs: queued.queueWaitMs,
      latencyMs: queued.latencyMs,
      estimatedInputTokens: inputTokens,
      estimatedOutputTokens: outputTokens,
      timestamp: new Date().toISOString(),
    });

    const finalResult: GeminiExecutionResponse = {
      requestId: queued.requestId,
      outputText,
      provider: 'gemini',
      model: effectiveModel,
      latencyMs: queued.latencyMs,
      queueWaitMs: queued.queueWaitMs,
      retryCount: queued.retryCount,
      estimatedInputTokens: inputTokens,
      estimatedOutputTokens: outputTokens,
      keySource,
    };
    if (useCache) {
      responseCache.set(cacheKey, {
        expiresAt: Date.now() + (ctx.cacheTtlMs as number),
        response: finalResult,
      });
      pruneResponseCache();
    }
    return finalResult;
  } catch (err) {
    const c = classifyUpstreamError(err);
    const meta = err as { retryCount?: number; queueWaitMs?: number };
    recordMetric({
      requestId: ctx.requestId || `err_${crypto.randomUUID().slice(0, 8)}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      agentName: ctx.agentName,
      operation: ctx.operation,
      provider: 'gemini',
      model: effectiveModel,
      keySource,
      status: c.code === 'REQUEST_CANCELLED' ? 'cancelled' : 'error',
      errorCode: c.code,
      httpStatus: c.status,
      retryCount: meta?.retryCount ?? 0,
      queueWaitMs: meta?.queueWaitMs ?? 0,
      latencyMs: 0,
      estimatedInputTokens: inputTokens,
      estimatedOutputTokens: 0,
      timestamp: new Date().toISOString(),
    });
    throw err;
  }
}

/**
 * Validates a user-supplied BYOK Gemini API key strictly server-side with a
 * minimal stateless call. Never logs or returns the submitted key.
 */
export async function validateGeminiApiKey(
  candidateKey: string
): Promise<{ valid: boolean; model: string; error?: string; code?: string }> {
  const testClient = new GoogleGenAI({
    apiKey: candidateKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  try {
    const res = await withTimeout(
      testClient.interactions.create({
        model: MODEL_NAME,
        input: 'Reply with OK.',
        store: false,
      }),
      15_000,
      'BYOK key validation'
    );
    if (!res.output_text?.trim()) {
      return { valid: false, model: MODEL_NAME, code: 'EMPTY_RESPONSE', error: 'Key reached AI Engine, but no output was returned.' };
    }
    return { valid: true, model: MODEL_NAME };
  } catch (err) {
    const c = classifyUpstreamError(err);
    // Do not include candidate key anywhere in error response
    const safeError =
      c.code === 'API_KEY_INVALID'
        ? 'Provider rejected this API key as invalid. Double-check the key in your AI provider console.'
        : c.code === 'PERMISSION_DENIED'
        ? 'This API key does not have permission to call the configured AI Engine model.'
        : c.code === 'DAILY_QUOTA_EXHAUSTED'
        ? 'This API key is valid format but its daily quota is currently exhausted.'
        : c.code === 'RATE_LIMIT_WAIT'
        ? 'This API key is currently rate-limited (429). Wait briefly and try again.'
        : c.message;
    return { valid: false, model: MODEL_NAME, code: c.code, error: safeError };
  }
}

// ---------------------------------------------------------------------------
// Agent Role Matcher & Simulated Demo Fallbacks (Clearly Labeled)
// ---------------------------------------------------------------------------
function matchAgent(role: string, availableAgents: AvailableAgentInput[]): AvailableAgentInput | undefined {
  const r = role.toLowerCase();
  const exact = availableAgents.find((a) => a.role.toLowerCase() === r);
  if (exact) return exact;
  return availableAgents.find(
    (a) =>
      a.role.toLowerCase().includes(r) ||
      r.includes(a.role.toLowerCase()) ||
      (r.includes('research') && a.role.toLowerCase().includes('research')) ||
      (r.includes('analyst') && a.role.toLowerCase().includes('analyst')) ||
      (r.includes('data') && a.role.toLowerCase().includes('data')) ||
      (r.includes('writer') && a.role.toLowerCase().includes('writer')) ||
      (r.includes('marketing') && a.role.toLowerCase().includes('marketing')) ||
      (r.includes('support') && a.role.toLowerCase().includes('support')) ||
      (r.includes('developer') && a.role.toLowerCase().includes('developer')) ||
      (r.includes('project') && a.role.toLowerCase().includes('project')) ||
      (r.includes('manager') && a.role.toLowerCase().includes('manager'))
  );
}

function buildSimulatedPlan(
  objective: string,
  availableAgents: AvailableAgentInput[]
): PlanGenerationResult {
  const lower = objective.toLowerCase();
  const isTech = /(code|api|app|software|bug|feature|deploy|database|developer)/.test(lower);
  const isMarketing = /(campaign|social|launch|seo|ads|email|newsletter|marketing|brand)/.test(lower);
  const isSupport = /(support|ticket|refund|customer|faq|onboarding|helpdesk)/.test(lower);

  const rawSteps: {
    title: string;
    description: string;
    role: string;
    deps: number[];
    approval: boolean;
    est: number;
  }[] = isTech
    ? [
        { title: 'Gather technical requirements & constraints', description: `Break down "${objective}" into user requirements, architecture risks, and acceptance criteria.`, role: 'Research Agent', deps: [], approval: false, est: 450 },
        { title: 'Draft implementation architecture & API contract', description: 'Propose modular component structure, endpoints, and validation rules.', role: 'Developer Assistant Agent', deps: [1], approval: false, est: 650 },
        { title: 'Prepare QA checklist & rollout summary', description: 'Review edge cases, security boundaries, and produce final handoff checklist.', role: 'Project Manager Agent', deps: [2], approval: true, est: 400 },
      ]
    : isMarketing
    ? [
        { title: 'Research target audience & competitor angles', description: `Organize key positioning takeaways and messaging gaps for: "${objective}".`, role: 'Research Agent', deps: [], approval: false, est: 500 },
        { title: 'Design campaign strategy & channel plan', description: 'Build target segments, KPI goals, and rollout schedule based on research notes.', role: 'Marketing Agent', deps: [1], approval: false, est: 550 },
        { title: 'Draft publish-ready copy assets', description: 'Write launch messaging, emails, and landing copy aligned to campaign strategy.', role: 'Content Writer Agent', deps: [2], approval: true, est: 600 },
        { title: 'Final quality & approval readiness review', description: 'Verify deliverables, flag any external publishing steps, and summarize sign-off items.', role: 'Project Manager Agent', deps: [3], approval: false, est: 350 },
      ]
    : isSupport
    ? [
        { title: 'Audit support themes & policy constraints', description: `Identify recurring friction points and required escalation rules for: "${objective}".`, role: 'Customer Support Agent', deps: [], approval: false, est: 450 },
        { title: 'Quantify resolution metrics & bottlenecks', description: 'Analyze categories, response-time priorities, and self-serve deflection opportunities.', role: 'Data Analysis Agent', deps: [1], approval: false, est: 500 },
        { title: 'Write updated response playbooks', description: 'Draft clear, policy-aligned replies and escalation templates for human review.', role: 'Content Writer Agent', deps: [2], approval: true, est: 550 },
      ]
    : [
        { title: 'Collect & structure background research', description: `Gather key facts, entities, and comparison dimensions needed for: "${objective}".`, role: 'Research Agent', deps: [], approval: false, est: 600 },
        { title: 'Analyze findings, pricing & strategic gaps', description: 'Compare collected research, highlight tradeoffs, and rank recommendations.', role: 'Business Analyst Agent', deps: [1], approval: false, est: 650 },
        { title: 'Prepare structured executive report', description: 'Synthesize analysis into a concise, decision-ready business report.', role: 'Content Writer Agent', deps: [2], approval: false, est: 700 },
        { title: 'Review task completion & action checklist', description: 'Audit report completeness against the objective and surface items requiring human approval.', role: 'Project Manager Agent', deps: [3], approval: false, est: 400 },
      ];

  const steps: PlannedTaskStep[] = rawSteps.map((s, idx) => {
    const matched = matchAgent(s.role, availableAgents);
    return {
      stepIndex: idx + 1,
      title: s.title,
      description: s.description,
      assignedRole: matched?.role || s.role,
      assignedAgentId: matched?.id,
      assignedAgentName: matched?.name || s.role,
      dependsOnStepIndices: s.deps,
      requiresHumanApproval: s.approval,
      estimatedTokens: s.est,
    };
  });

  return {
    objective,
    summary: `[SIMULATED DEMO PLAN] Created a ${steps.length}-step sequential execution plan without calling a live LLM. Approve the plan below to queue tasks.`,
    steps,
    provider: 'demo_simulated',
    model: 'demo-planner-v2',
    isSimulated: true,
    latencyMs: 12,
    estimatedInputTokens: estimateTokens(objective),
    estimatedOutputTokens: steps.reduce((sum, s) => sum + s.estimatedTokens, 0),
    retryCount: 0,
    queueWaitMs: 0,
    keySource: 'none',
  };
}

// ---------------------------------------------------------------------------
// AI Team Manager Execution Plan Generator (Routed Through Central Gateway)
// ---------------------------------------------------------------------------
export async function generateWorkPlan(
  objective: string,
  availableAgents: AvailableAgentInput[],
  mode: 'live' | 'demo_simulated',
  meta?: { requestId?: string; userId?: string; workspaceId?: string }
): Promise<PlanGenerationResult> {
  if (mode === 'demo_simulated') {
    return buildSimulatedPlan(objective, availableAgents);
  }

  const roster = availableAgents
    .map((a) => `- ${a.name} (Role: ${a.role})${a.description ? `: ${a.description}` : ''}`)
    .join('\n');

  const prompt = [
    `User objective: "${objective}"`,
    '',
    'Available specialized AI agents:',
    roster || '- Research Agent\n- Business Analyst Agent\n- Content Writer Agent\n- Project Manager Agent',
    '',
    'Break this objective into 3 to 5 sequential, concrete tasks with explicit step dependencies (1-based stepIndex).',
    'Assign each task to the best-matching role from the roster above.',
    'Mark requiresHumanApproval=true only if the task involves external publishing, sending external messages, spending money, or irreversible actions.',
  ].join('\n');

  const response = await executeGeminiInteraction({
    requestId: meta?.requestId,
    userId: meta?.userId || 'system',
    workspaceId: meta?.workspaceId || 'ws-default',
    agentName: 'AI Team Manager',
    operation: 'manager_plan',
    input: prompt,
    systemInstruction:
      'You are the AI Manager for TASKVERSE AI. Produce realistic, concise sequential execution plans with clear dependencies. Do not claim any task has been executed yet.',
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'Brief 1-2 sentence overview of the execution plan.' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                stepIndex: { type: 'integer', description: '1-based sequential index.' },
                title: { type: 'string', description: 'Concise action-oriented task name.' },
                description: { type: 'string', description: 'Clear deliverable scope and instructions.' },
                assignedRole: { type: 'string', description: 'Matching specialized agent role.' },
                dependsOnStepIndices: {
                  type: 'array',
                  items: { type: 'integer' },
                  description: 'Earlier stepIndex numbers required before starting.',
                },
                requiresHumanApproval: {
                  type: 'boolean',
                  description: 'True if external messaging, publishing, spending, or irreversible action.',
                },
                estimatedTokens: { type: 'integer', description: 'Approximate token budget estimate.' },
              },
              required: [
                'stepIndex',
                'title',
                'description',
                'assignedRole',
                'dependsOnStepIndices',
                'requiresHumanApproval',
                'estimatedTokens',
              ],
            },
          },
        },
        required: ['summary', 'steps'],
      },
    },
    label: 'AI Manager planning',
  });

  let parsed: { summary?: string; steps?: PlannedTaskStep[] };
  try {
    parsed = JSON.parse(response.outputText);
  } catch {
    throw new Error('AI provider returned malformed JSON for the execution plan.');
  }

  const rawSteps = Array.isArray(parsed.steps) ? parsed.steps.slice(0, 6) : [];
  if (rawSteps.length === 0) {
    throw new Error('AI provider did not return any executable steps.');
  }

  const normalizedSteps: PlannedTaskStep[] = rawSteps.map((s, idx) => {
    const stepIndex = idx + 1;
    const matched = matchAgent(s.assignedRole || '', availableAgents);
    const deps = Array.isArray(s.dependsOnStepIndices)
      ? s.dependsOnStepIndices.filter((d) => Number.isInteger(d) && d >= 1 && d < stepIndex)
      : idx > 0
      ? [idx]
      : [];
    return {
      stepIndex,
      title: String(s.title || `Step ${stepIndex}`).slice(0, 120),
      description: String(s.description || '').slice(0, 600),
      assignedRole: matched?.role || String(s.assignedRole || 'Research Agent'),
      assignedAgentId: matched?.id,
      assignedAgentName: matched?.name || String(s.assignedRole || 'Specialist Agent'),
      dependsOnStepIndices: deps,
      requiresHumanApproval: Boolean(s.requiresHumanApproval),
      estimatedTokens: Math.max(100, Math.min(8000, Number(s.estimatedTokens) || 500)),
    };
  });

  return {
    requestId: response.requestId,
    objective,
    summary: String(parsed.summary || `Generated ${normalizedSteps.length}-step execution plan.`),
    steps: normalizedSteps,
    provider: 'gemini',
    model: response.model,
    isSimulated: false,
    latencyMs: response.latencyMs,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
    retryCount: response.retryCount,
    queueWaitMs: response.queueWaitMs,
    keySource: response.keySource,
  };
}

// ---------------------------------------------------------------------------
// Specialized Agent Task Execution (Routed Through Central Gateway)
// ---------------------------------------------------------------------------
export async function executeAgentTask(input: TaskExecutionInput): Promise<TaskExecutionResult> {
  const started = Date.now();

  if (input.mode === 'demo_simulated') {
    const depNote =
      input.dependencyOutputs.length > 0
        ? `\n\nUpstream inputs acknowledged:\n${input.dependencyOutputs
            .map((d) => `- ${d.taskTitle} (${d.agentName}): ${d.output.slice(0, 140).replace(/\s+/g, ' ')}...`)
            .join('\n')}`
        : '';

    const revNote = input.revisionInstructions?.trim()
      ? `\n\nRevision Instructions Addressed:\n${input.revisionInstructions.trim().slice(0, 600)}`
      : '';

    const outputText = [
      `[SIMULATED OUTPUT — NOT GENERATED BY A LIVE AI MODEL]`,
      ``,
      `Agent: ${input.agentName} (${input.agentRole})`,
      `Task: ${input.taskTitle}`,
      ``,
      `Objective Scope:`,
      input.taskDescription,
      depNote,
      revNote,
      ``,
      `Simulated Deliverable Outline:`,
      `1. Key findings structured around the requested objective.`,
      `2. Recommended actions prioritized by operational impact and risk.`,
      `3. Items flagged for human verification before any external action.`,
      ``,
      `Note: Configure an AI Engine API key in Settings > Secrets or connect your own key in Settings > API Key Settings to generate real AI outputs.`,
    ].join('\n');

    return {
      outputText,
      provider: 'demo_simulated',
      model: 'demo-simulator-v2',
      isSimulated: true,
      latencyMs: Date.now() - started,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      retryCount: 0,
      queueWaitMs: 0,
      keySource: 'none',
      warnings: ['This output is simulated for preview only and did not call a live AI model.'],
    };
  }

  const contextBlock =
    input.dependencyOutputs.length > 0
      ? `\n\nVerified outputs from prerequisite tasks:\n${input.dependencyOutputs
          .map(
            (d, i) =>
              `--- Dependency ${i + 1}: ${d.taskTitle} (by ${d.agentName}) ---\n${d.output.slice(0, 3500)}`
          )
          .join('\n\n')}`
      : '';

  const revBlock = input.revisionInstructions?.trim()
    ? `\n\nHuman Reviewer Revision Instructions (address every item carefully):\n${input.revisionInstructions.trim().slice(0, 1200)}`
    : '';

  const prompt = [
    `Task Title: ${input.taskTitle}`,
    `Task Instructions: ${input.taskDescription}`,
    contextBlock,
    revBlock,
    '',
    'Produce a clear, structured, actionable deliverable using plain headings and bullet points. If real-time web browsing or external account access is unavailable to you, explicitly state what should be verified by a human rather than inventing live URLs or unverified facts.',
  ].join('\n');

  const memoryBlock = input.agentMemoryContext?.trim()
    ? `\n\nPinned Workspace Agent Memory & Guidelines (follow strictly):\n${input.agentMemoryContext.trim().slice(0, 3200)}`
    : '';

  const systemInstruction = [
    `You are ${input.agentName}, acting as a ${input.agentRole} inside TASKVERSE AI.`,
    input.agentInstructions,
    `Capabilities: ${input.agentCapabilities.join(', ')}.`,
    'Never claim to have sent emails, published posts, spent money, or modified external accounts. Only produce structured work output for human review.',
    memoryBlock,
  ].join('\n');

  const op =
    input.operation === 'workflow_agent' || input.operation === 'workflow_doctor'
      ? input.operation
      : 'agent_execution';

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: input.agentName || input.agentRole,
    operation: op,
    input: prompt,
    systemInstruction,
    label: `Agent "${input.agentName}" execution`,
  });

  return {
    requestId: response.requestId,
    outputText: response.outputText,
    provider: 'gemini',
    model: response.model,
    isSimulated: false,
    latencyMs: response.latencyMs,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
    retryCount: response.retryCount,
    queueWaitMs: response.queueWaitMs,
    keySource: response.keySource,
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Deterministic Agent Output Validation & Quality Gate
// ---------------------------------------------------------------------------
export interface OutputValidationCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface OutputValidationResult {
  valid: boolean;
  score: number;
  status: 'Passed' | 'Needs Review' | 'Failed';
  checks: OutputValidationCheck[];
  warnings: string[];
  summary: string;
  isSimulated: boolean;
  checkedAt: string;
}

const VALIDATION_STOPWORDS = new Set([
  'about', 'after', 'again', 'also', 'always', 'and', 'another', 'because', 'before',
  'being', 'below', 'between', 'both', 'build', 'could', 'create', 'draft', 'each',
  'from', 'have', 'into', 'just', 'like', 'make', 'more', 'most', 'need', 'next',
  'only', 'other', 'over', 'prepare', 'should', 'some', 'such', 'task', 'than',
  'that', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through',
  'under', 'using', 'very', 'want', 'what', 'when', 'where', 'which', 'while', 'with',
  'work', 'would', 'your',
]);

const FORBIDDEN_EXTERNAL_CLAIMS: { pattern: RegExp; label: string }[] = [
  { pattern: /\b(i\s+have\s+sent|email\s+(has\s+been|was)\s+sent|successfully\s+emailed)\b/i, label: 'Claims an external email was sent' },
  { pattern: /\b(i\s+have\s+published|successfully\s+published\s+(to|on)|post\s+is\s+now\s+live)\b/i, label: 'Claims external content was published' },
  { pattern: /\b(charged\s+the\s+card|payment\s+has\s+been\s+processed|funds\s+have\s+been\s+transferred)\b/i, label: 'Claims a financial transaction occurred' },
  { pattern: /\b(updated\s+your\s+slack|posted\s+to\s+slack|sent\s+a\s+slack\s+message)\b/i, label: 'Claims a Slack message was sent' },
];

const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\bTODO\b/,
  /\bTBD\b/,
  /lorem ipsum/i,
  /\[insert\s+[^\]]+\]/i,
  /as an ai language model,?\s+i cannot/i,
];

function extractValidationKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !VALIDATION_STOPWORDS.has(w));
  return Array.from(new Set(words)).slice(0, 12);
}

export function validateAgentOutput(input: {
  objective?: string;
  taskTitle: string;
  taskDescription?: string;
  outputText: string;
  expectedFormat?: 'markdown' | 'json' | 'bullet_summary';
  isSimulated?: boolean;
}): OutputValidationResult {
  const output = (input.outputText || '').trim();
  const checks: OutputValidationCheck[] = [];
  const warnings: string[] = [];
  const isSimulated = Boolean(input.isSimulated) || output.includes('[SIMULATED OUTPUT');

  // 1. Non-empty & substantive length
  const hasMinLength = output.length >= 40;
  checks.push({
    id: 'length',
    label: 'Substantive content length',
    passed: hasMinLength,
    detail: hasMinLength
      ? `${output.length} characters returned.`
      : `Output is too short (${output.length} chars; minimum 40 required).`,
  });
  if (hasMinLength && output.length < 120) {
    warnings.push('Output is brief (< 120 chars); review whether additional detail is required.');
  }

  // 2. Placeholder / stub detection
  const matchedPlaceholder = PLACEHOLDER_PATTERNS.find((re) => re.test(output));
  checks.push({
    id: 'no_placeholders',
    label: 'No unresolved placeholders or stubs',
    passed: !matchedPlaceholder,
    detail: matchedPlaceholder
      ? `Detected placeholder/stub pattern matching ${matchedPlaceholder}.`
      : 'No TODO/TBD/template placeholders detected.',
  });

  // 3. Forbidden external-action claim guard
  const externalClaims = FORBIDDEN_EXTERNAL_CLAIMS.filter((c) => c.pattern.test(output)).map((c) => c.label);
  checks.push({
    id: 'no_false_external_actions',
    label: 'Safe external-action boundaries',
    passed: externalClaims.length === 0,
    detail:
      externalClaims.length === 0
        ? 'Does not falsely claim emails, payments, posts, or Slack calls were executed.'
        : `Flagged: ${externalClaims.join('; ')}.`,
  });
  if (externalClaims.length > 0) {
    warnings.push('Human review required: output claims an external side effect that is not connected.');
  }

  // 4. Format compliance check
  if (input.expectedFormat === 'json') {
    let jsonValid = false;
    try {
      const fenced = output.match(/```(?:json)?\s*([\s\S]*?)```/i);
      JSON.parse(fenced ? fenced[1].trim() : output);
      jsonValid = true;
    } catch {
      jsonValid = false;
    }
    checks.push({
      id: 'format_json',
      label: 'Valid JSON output format',
      passed: jsonValid,
      detail: jsonValid ? 'Parsed as valid JSON.' : 'Expected valid JSON payload but JSON.parse failed.',
    });
  } else if (input.expectedFormat === 'bullet_summary') {
    const bulletLines = output.split('\n').filter((line) => /^\s*([-*•]|\d+\.)\s+\S/.test(line)).length;
    const ok = bulletLines >= 2;
    checks.push({
      id: 'format_bullets',
      label: 'Structured bullet/numbered summary',
      passed: ok,
      detail: ok ? `Detected ${bulletLines} structured list item(s).` : 'Fewer than 2 structured list items found.',
    });
  } else {
    const lines = output.split('\n').filter((l) => l.trim().length > 0).length;
    checks.push({
      id: 'structure',
      label: 'Readable structured output',
      passed: lines >= 2 || output.length >= 80,
      detail: `${lines} non-empty line(s) formatted for review.`,
    });
  }

  // 5. Objective / task relevance keyword coverage
  const keywords = extractValidationKeywords(`${input.objective || ''} ${input.taskTitle} ${input.taskDescription || ''}`);
  if (keywords.length > 0) {
    const lower = output.toLowerCase();
    const matched = keywords.filter((kw) => lower.includes(kw));
    const ratio = matched.length / keywords.length;
    const ok = ratio >= 0.25 || matched.length >= 2;
    checks.push({
      id: 'relevance',
      label: 'Objective keyword coverage',
      passed: ok,
      detail: `Matched ${matched.length}/${keywords.length} key terms (${Math.round(ratio * 100)}%).`,
    });
    if (!ok) {
      warnings.push('Low overlap with task/objective keywords. Verify the deliverable answers the prompt.');
    }
  }

  // 6. Live vs Simulated honesty check
  checks.push({
    id: 'honesty_label',
    label: 'Execution provenance check',
    passed: true,
    detail: isSimulated
      ? 'Output is honestly labeled as Simulated Demo (not produced by a live AI model).'
      : 'Output originates from a live execution response.',
  });
  if (isSimulated) {
    warnings.push('Simulated Demo output passed structural checks only; switch to Live AI Engine for real AI deliverables.');
  }

  const passedCount = checks.filter((c) => c.passed).length;
  const rawScore = Math.round((passedCount / checks.length) * 100);
  const criticalFail = !hasMinLength || externalClaims.length > 0;
  const score = isSimulated ? Math.min(rawScore, 90) : rawScore;
  const status: OutputValidationResult['status'] = criticalFail
    ? 'Failed'
    : passedCount === checks.length && !isSimulated
    ? 'Passed'
    : 'Needs Review';

  const summary = criticalFail
    ? `Validation failed (${score}/100): resolve flagged issues before approving.`
    : status === 'Passed'
    ? `All ${checks.length} quality checks passed (${score}/100). Ready for human approval.`
    : isSimulated
    ? `Structural checks scored ${score}/100 (Simulated Demo output — review before treating as final).`
    : `Needs review (${score}/100): ${checks.length - passedCount} check(s) flagged.`;

  return {
    valid: !criticalFail && passedCount >= Math.max(1, checks.length - 1),
    score,
    status,
    checks,
    warnings,
    summary,
    isSimulated,
    checkedAt: new Date().toISOString(),
  };
}

