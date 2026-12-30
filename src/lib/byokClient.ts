import { useEffect, useState } from 'react';

export type ByokProvider = 'gemini' | 'groq';
export type ActiveProviderKind = 'gemini_byok' | 'groq_byok' | 'server_gemini' | 'demo';

export const BYOK_STORAGE_KEYS = {
  geminiKey: 'taskverse_byok_gemini_key_v1',
  groqKey: 'taskverse_byok_groq_key_v1',
  meta: 'taskverse_byok_meta_v1',
} as const;

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';
export const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';

export const QUOTA_FALLBACK_MESSAGE =
  'High traffic! Switched to Instant Demo Mode — add your own Gemini or Groq API key to continue with live AI.';

export const GEMINI_KEY_GUIDE_URL = 'https://aistudio.google.com/app/apikey';
export const GROQ_KEY_GUIDE_URL = 'https://console.groq.com/keys';

const DEPRECATED_GEMINI_MODEL_RE = /(?:^|\/)gemini-(?:1\.0|1\.5|2\.0|pro(?:-vision)?$)/i;
const SAFE_GEMINI_LITE_PREFERENCES = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

const BYOK_MIN_DELAY_MS = 250;
const BYOK_REQUEST_TIMEOUT_MS = 25_000;
const DEFAULT_COOLDOWN_SEC = 30;
const MIN_COOLDOWN_SEC = 5;
const MAX_COOLDOWN_SEC = 300;

export interface ByokProviderMeta {
  connected: boolean;
  model: string;
  testedAt?: string;
  lastError?: string;
  fingerprint?: string;
}

export interface ByokMetaStore {
  preferredProvider: ByokProvider | 'auto';
  gemini: ByokProviderMeta;
  groq: ByokProviderMeta;
}

export interface ByokSnapshot {
  hasGeminiKey: boolean;
  hasGroqKey: boolean;
  preferredProvider: ByokProvider | 'auto';
  gemini: ByokProviderMeta;
  groq: ByokProviderMeta;
  activeProvider: ActiveProviderKind;
  demoFallbackActive: boolean;
  demoFallbackReason: string | null;
  demoFallbackProvider: string | null;
  cooldownUntil: number | null;
  cooldownSecondsRemaining: number;
}

export interface ByokTextResult {
  text: string;
  provider: 'gemini' | 'groq';
  model: string;
  latencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
}

export interface ByokTestResult {
  ok: boolean;
  provider: ByokProvider;
  model: string;
  message: string;
  latencyMs?: number;
  isQuotaError?: boolean;
  retryAfterSec?: number;
}

export class ByokError extends Error {
  status: number;
  code: string;
  isQuotaError: boolean;
  retryAfterSec?: number;
  provider: ByokProvider;

  constructor(opts: {
    message: string;
    provider: ByokProvider;
    status?: number;
    code?: string;
    isQuotaError?: boolean;
    retryAfterSec?: number;
  }) {
    super(opts.message);
    this.name = 'ByokError';
    this.provider = opts.provider;
    this.status = opts.status ?? 0;
    this.code = opts.code ?? 'BYOK_ERROR';
    this.isQuotaError = Boolean(opts.isQuotaError);
    this.retryAfterSec = opts.retryAfterSec;
  }
}

interface SessionFallbackState {
  active: boolean;
  reason: string | null;
  provider: string | null;
  cooldownUntil: number | null;
}

const sessionFallback: SessionFallbackState = {
  active: false,
  reason: null,
  provider: null,
  cooldownUntil: null,
};

const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Never break sibling subscribers
    }
  });
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const s = (globalThis as { localStorage?: Storage }).localStorage;
      if (s && typeof s.getItem === 'function') return s;
    }
  } catch {
    return null;
  }
  return null;
}

function defaultMeta(): ByokMetaStore {
  return {
    preferredProvider: 'auto',
    gemini: { connected: false, model: DEFAULT_GEMINI_MODEL },
    groq: { connected: false, model: DEFAULT_GROQ_MODEL },
  };
}

function readMeta(): ByokMetaStore {
  const storage = getStorage();
  if (!storage) return defaultMeta();
  try {
    const raw = storage.getItem(BYOK_STORAGE_KEYS.meta);
    if (!raw) return defaultMeta();
    const parsed = JSON.parse(raw) as Partial<ByokMetaStore>;
    const preferred =
      parsed.preferredProvider === 'gemini' || parsed.preferredProvider === 'groq'
        ? parsed.preferredProvider
        : 'auto';
    return {
      preferredProvider: preferred,
      gemini: {
        connected: Boolean(parsed.gemini?.connected),
        model:
          typeof parsed.gemini?.model === 'string' &&
          parsed.gemini.model.trim() &&
          !DEPRECATED_GEMINI_MODEL_RE.test(parsed.gemini.model)
            ? parsed.gemini.model.trim()
            : DEFAULT_GEMINI_MODEL,
        testedAt: typeof parsed.gemini?.testedAt === 'string' ? parsed.gemini.testedAt : undefined,
        lastError: typeof parsed.gemini?.lastError === 'string' ? parsed.gemini.lastError : undefined,
        fingerprint:
          typeof parsed.gemini?.fingerprint === 'string' ? parsed.gemini.fingerprint : undefined,
      },
      groq: {
        connected: Boolean(parsed.groq?.connected),
        model:
          typeof parsed.groq?.model === 'string' && parsed.groq.model.trim()
            ? parsed.groq.model.trim()
            : DEFAULT_GROQ_MODEL,
        testedAt: typeof parsed.groq?.testedAt === 'string' ? parsed.groq.testedAt : undefined,
        lastError: typeof parsed.groq?.lastError === 'string' ? parsed.groq.lastError : undefined,
        fingerprint:
          typeof parsed.groq?.fingerprint === 'string' ? parsed.groq.fingerprint : undefined,
      },
    };
  } catch {
    return defaultMeta();
  }
}

function writeMeta(meta: ByokMetaStore): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(BYOK_STORAGE_KEYS.meta, JSON.stringify(meta));
  } catch {
    // Ignore storage quota/security failures cleanly
  }
}

export function maskKeyFingerprint(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length < 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

export function getByokKey(provider: ByokProvider): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const keyName =
      provider === 'gemini' ? BYOK_STORAGE_KEYS.geminiKey : BYOK_STORAGE_KEYS.groqKey;
    const raw = storage.getItem(keyName);
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function saveByokKey(provider: ByokProvider, rawKey: string, model?: string): void {
  const trimmed = rawKey.trim();
  const storage = getStorage();
  if (!storage) {
    throw new Error('Browser storage is unavailable in this environment.');
  }
  if (trimmed.length < 12) {
    throw new Error('Please paste a valid API key before saving.');
  }
  const keyName =
    provider === 'gemini' ? BYOK_STORAGE_KEYS.geminiKey : BYOK_STORAGE_KEYS.groqKey;
  storage.setItem(keyName, trimmed);

  const meta = readMeta();
  const prev = meta[provider];
  const nextModel =
    model && model.trim() && (provider !== 'gemini' || !DEPRECATED_GEMINI_MODEL_RE.test(model))
      ? model.trim()
      : prev.model || (provider === 'gemini' ? DEFAULT_GEMINI_MODEL : DEFAULT_GROQ_MODEL);

  meta[provider] = {
    connected: false,
    model: nextModel,
    fingerprint: maskKeyFingerprint(trimmed),
    testedAt: undefined,
    lastError: undefined,
  };
  writeMeta(meta);

  // Adding a fresh key gives live AI an immediate clean chance without stale cooldown
  if (sessionFallback.active) {
    clearQuotaFallback();
  } else {
    notifyListeners();
  }
}

export function removeByokKey(provider: ByokProvider): void {
  const storage = getStorage();
  if (storage) {
    try {
      const keyName =
        provider === 'gemini' ? BYOK_STORAGE_KEYS.geminiKey : BYOK_STORAGE_KEYS.groqKey;
      storage.removeItem(keyName);
    } catch {
      // ignore
    }
  }
  const meta = readMeta();
  meta[provider] = {
    connected: false,
    model: provider === 'gemini' ? DEFAULT_GEMINI_MODEL : DEFAULT_GROQ_MODEL,
  };
  if (meta.preferredProvider === provider) {
    meta.preferredProvider = 'auto';
  }
  writeMeta(meta);
  notifyListeners();
}

export function removeAllByokKeys(): void {
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(BYOK_STORAGE_KEYS.geminiKey);
      storage.removeItem(BYOK_STORAGE_KEYS.groqKey);
      storage.removeItem(BYOK_STORAGE_KEYS.meta);
    } catch {
      // ignore
    }
  }
  notifyListeners();
}

export function setPreferredByokProvider(preferred: ByokProvider | 'auto'): void {
  const meta = readMeta();
  meta.preferredProvider = preferred;
  writeMeta(meta);
  notifyListeners();
}

export function sanitizeProviderError(raw: unknown, secretKeys: (string | null | undefined)[] = []): string {
  let text =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
      ? raw.message
      : 'The AI provider could not complete this request.';

  for (const secret of secretKeys) {
    if (secret && secret.trim().length >= 6) {
      text = text.split(secret.trim()).join('[REDACTED]');
    }
  }

  // Strip common provider key patterns and query parameters
  text = text
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/sk-[0-9A-Za-z_-]{16,}/g, '[REDACTED]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\s+at\s+\S+\s+\([^)]+\)/g, '')
    .trim();

  if (text.length > 220) {
    text = `${text.slice(0, 217)}…`;
  }
  return text || 'The AI provider could not complete this request.';
}

export function parseRetryAfterSec(
  headersOrResponse?: Response | Headers | null,
  body?: unknown
): number {
  let headerVal: string | null = null;
  try {
    if (headersOrResponse) {
      if (headersOrResponse instanceof Headers) {
        headerVal = headersOrResponse.get('retry-after');
      } else if ('headers' in headersOrResponse && headersOrResponse.headers) {
        headerVal = headersOrResponse.headers.get('retry-after');
      }
    }
  } catch {
    headerVal = null;
  }

  if (headerVal) {
    const num = Number(headerVal.trim());
    if (Number.isFinite(num) && num > 0) {
      return Math.min(MAX_COOLDOWN_SEC, Math.max(MIN_COOLDOWN_SEC, Math.ceil(num)));
    }
    const dt = Date.parse(headerVal);
    if (!Number.isNaN(dt)) {
      const diffSec = Math.ceil((dt - Date.now()) / 1000);
      if (diffSec > 0) {
        return Math.min(MAX_COOLDOWN_SEC, Math.max(MIN_COOLDOWN_SEC, diffSec));
      }
    }
  }

  if (body && typeof body === 'object') {
    const rec = body as Record<string, unknown>;
    const candidate = rec.retryAfterSeconds ?? rec.retryAfterSec ?? rec.retryAfter;
    const n = Number(candidate);
    if (Number.isFinite(n) && n > 0) {
      return Math.min(MAX_COOLDOWN_SEC, Math.max(MIN_COOLDOWN_SEC, Math.ceil(n)));
    }
  }

  return DEFAULT_COOLDOWN_SEC;
}

export function isQuotaOrRateLimitResponse(status: number, body: unknown): boolean {
  if (status === 429) return true;
  const text =
    typeof body === 'string'
      ? body
      : body && typeof body === 'object'
      ? JSON.stringify(body)
      : '';
  return /RESOURCE_EXHAUSTED|quota exceeded|rate[_\s-]?limit|too many requests|tokens per minute|requests per minute/i.test(
    text
  );
}

export function mapProviderHttpError(
  provider: ByokProvider,
  status: number,
  body: unknown,
  secretKey: string,
  response?: Response
): ByokError {
  const providerName = provider === 'gemini' ? 'Google Gemini' : 'Groq';
  const quotaHit = isQuotaOrRateLimitResponse(status, body);

  if (quotaHit) {
    const retryAfterSec = parseRetryAfterSec(response ?? null, body);
    return new ByokError({
      provider,
      status: status || 429,
      code: 'RATE_LIMIT',
      isQuotaError: true,
      retryAfterSec,
      message: `${providerName} rate limit or quota reached. Please wait ${retryAfterSec}s or switch providers.`,
    });
  }

  if (status === 401 || status === 403) {
    return new ByokError({
      provider,
      status,
      code: 'INVALID_KEY',
      message: `Your ${providerName} API key was rejected. Double-check the key and try again.`,
    });
  }

  if (status === 404) {
    return new ByokError({
      provider,
      status,
      code: 'MODEL_NOT_FOUND',
      message: `The selected ${providerName} model is unavailable for this key. Test the connection in BYOK settings to pick an available model.`,
    });
  }

  const rawMsg =
    body && typeof body === 'object'
      ? (() => {
          const rec = body as Record<string, unknown>;
          const errObj = rec.error;
          if (typeof errObj === 'string') return errObj;
          if (errObj && typeof errObj === 'object' && typeof (errObj as Record<string, unknown>).message === 'string') {
            return String((errObj as Record<string, unknown>).message);
          }
          if (typeof rec.message === 'string') return rec.message;
          return `${providerName} returned HTTP ${status}.`;
        })()
      : `${providerName} returned HTTP ${status}.`;

  return new ByokError({
    provider,
    status,
    code: 'PROVIDER_ERROR',
    message: sanitizeProviderError(rawMsg, [secretKey]),
  });
}

export function resolveProviderPriority(): ActiveProviderKind {
  if (sessionFallback.active) {
    return 'demo';
  }
  const hasGemini = Boolean(getByokKey('gemini'));
  const hasGroq = Boolean(getByokKey('groq'));
  const meta = readMeta();

  if (meta.preferredProvider === 'groq' && hasGroq) {
    return 'groq_byok';
  }
  if (meta.preferredProvider === 'gemini' && hasGemini) {
    return 'gemini_byok';
  }
  // Priority order: Gemini BYOK -> Groq BYOK -> Default Server Gemini -> Demo Mode
  if (hasGemini) return 'gemini_byok';
  if (hasGroq) return 'groq_byok';
  return 'server_gemini';
}

export function getByokSnapshot(): ByokSnapshot {
  const meta = readMeta();
  const hasGeminiKey = Boolean(getByokKey('gemini'));
  const hasGroqKey = Boolean(getByokKey('groq'));
  const cooldownSecondsRemaining =
    sessionFallback.cooldownUntil && sessionFallback.cooldownUntil > Date.now()
      ? Math.max(0, Math.ceil((sessionFallback.cooldownUntil - Date.now()) / 1000))
      : 0;

  return {
    hasGeminiKey,
    hasGroqKey,
    preferredProvider: meta.preferredProvider,
    gemini: {
      ...meta.gemini,
      fingerprint: hasGeminiKey ? meta.gemini.fingerprint || maskKeyFingerprint(getByokKey('gemini')!) : undefined,
    },
    groq: {
      ...meta.groq,
      fingerprint: hasGroqKey ? meta.groq.fingerprint || maskKeyFingerprint(getByokKey('groq')!) : undefined,
    },
    activeProvider: resolveProviderPriority(),
    demoFallbackActive: sessionFallback.active,
    demoFallbackReason: sessionFallback.reason,
    demoFallbackProvider: sessionFallback.provider,
    cooldownUntil: sessionFallback.cooldownUntil,
    cooldownSecondsRemaining,
  };
}

export function subscribeByokState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function recordQuotaFallback(
  providerLabel: string,
  retryAfterSec = DEFAULT_COOLDOWN_SEC,
  friendlyMessage = QUOTA_FALLBACK_MESSAGE
): void {
  const clamped = Math.min(MAX_COOLDOWN_SEC, Math.max(MIN_COOLDOWN_SEC, Math.ceil(retryAfterSec)));
  sessionFallback.active = true;
  sessionFallback.provider = providerLabel;
  sessionFallback.reason = friendlyMessage;
  sessionFallback.cooldownUntil = Date.now() + clamped * 1000;
  notifyListeners();
}

export function clearQuotaFallback(): void {
  sessionFallback.active = false;
  sessionFallback.provider = null;
  sessionFallback.reason = null;
  sessionFallback.cooldownUntil = null;
  notifyListeners();
}

export function retryLiveAi(): void {
  clearQuotaFallback();
}

export function useByokState(): ByokSnapshot {
  const [snap, setSnap] = useState<ByokSnapshot>(() => getByokSnapshot());

  useEffect(() => {
    const sync = () => setSnap(getByokSnapshot());
    const unsub = subscribeByokState(sync);
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === BYOK_STORAGE_KEYS.geminiKey ||
        e.key === BYOK_STORAGE_KEYS.groqKey ||
        e.key === BYOK_STORAGE_KEYS.meta ||
        e.key === null
      ) {
        sync();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }
    const timer =
      snap.cooldownUntil && snap.cooldownUntil > Date.now()
        ? window.setInterval(sync, 1000)
        : undefined;
    return () => {
      unsub();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
      if (timer) window.clearInterval(timer);
    };
  }, [snap.cooldownUntil]);

  return snap;
}

// Single-worker serialized BYOK request queue (prevents bursts, duplicate clicks & retry storms)
let queueTail: Promise<void> = Promise.resolve();
let lastDispatchAt = 0;
const inFlightByKey = new Map<string, Promise<unknown>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueByokRequest<T>(
  dedupeKey: string | undefined,
  fn: () => Promise<T>
): Promise<T> {
  if (dedupeKey && inFlightByKey.has(dedupeKey)) {
    return inFlightByKey.get(dedupeKey) as Promise<T>;
  }

  const run = queueTail.then(async () => {
    const elapsed = Date.now() - lastDispatchAt;
    if (elapsed < BYOK_MIN_DELAY_MS) {
      await sleep(BYOK_MIN_DELAY_MS - elapsed);
    }
    lastDispatchAt = Date.now();
    return fn();
  });

  // Never poison queueTail when a single request rejects
  queueTail = run.then(
    () => undefined,
    () => undefined
  );

  if (dedupeKey) {
    inFlightByKey.set(dedupeKey, run);
    run.finally(() => {
      if (inFlightByKey.get(dedupeKey) === run) {
        inFlightByKey.delete(dedupeKey);
      }
    });
  }

  return run;
}

function createLinkedSignal(
  outerSignal?: AbortSignal,
  timeoutMs = BYOK_REQUEST_TIMEOUT_MS
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('Request timed out.'));
  }, timeoutMs);

  const onOuterAbort = () => {
    controller.abort(outerSignal?.reason);
  };
  if (outerSignal) {
    if (outerSignal.aborted) {
      controller.abort(outerSignal.reason);
    } else {
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (outerSignal) {
        outerSignal.removeEventListener('abort', onOuterAbort);
      }
    },
  };
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

function pickSupportedGeminiModel(modelNames: string[]): string | null {
  const normalized = modelNames
    .map((m) => m.replace(/^models\//, '').trim())
    .filter((m) => m.length > 0 && !DEPRECATED_GEMINI_MODEL_RE.test(m));

  for (const pref of SAFE_GEMINI_LITE_PREFERENCES) {
    if (normalized.includes(pref)) return pref;
  }
  const flashLite = normalized.find((m) => /flash.*lite/i.test(m));
  if (flashLite) return flashLite;
  const flash = normalized.find((m) => /flash/i.test(m));
  return flash || null;
}

function pickSupportedGroqModel(modelIds: string[]): string | null {
  if (modelIds.includes(DEFAULT_GROQ_MODEL)) return DEFAULT_GROQ_MODEL;
  const llama70b = modelIds.find((id) => /llama.*70b/i.test(id));
  if (llama70b) return llama70b;
  const llama = modelIds.find((id) => /llama/i.test(id));
  return llama || null;
}

export async function testGeminiByokKey(rawKey?: string): Promise<ByokTestResult> {
  const key = (rawKey ?? getByokKey('gemini') ?? '').trim();
  const meta = readMeta();
  if (key.length < 12) {
    return {
      ok: false,
      provider: 'gemini',
      model: meta.gemini.model,
      message: 'Please enter a valid Google Gemini API key.',
    };
  }

  const startedAt = Date.now();
  const { signal, cleanup } = createLinkedSignal(undefined, 15_000);
  try {
    // 1. Check available models directly from browser using header auth (key never in URL)
    let chosenModel =
      meta.gemini.model && !DEPRECATED_GEMINI_MODEL_RE.test(meta.gemini.model)
        ? meta.gemini.model
        : DEFAULT_GEMINI_MODEL;

    const listRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
      signal,
    });
    const listBody = await listRes.json().catch(() => null);
    if (!listRes.ok) {
      const err = mapProviderHttpError('gemini', listRes.status, listBody, key, listRes);
      if (getByokKey('gemini') === key) {
        meta.gemini = { ...meta.gemini, connected: false, lastError: err.message };
        writeMeta(meta);
        notifyListeners();
      }
      return {
        ok: false,
        provider: 'gemini',
        model: chosenModel,
        message: err.message,
        isQuotaError: err.isQuotaError,
        retryAfterSec: err.retryAfterSec,
      };
    }

    const modelsArray = Array.isArray((listBody as { models?: unknown[] } | null)?.models)
      ? ((listBody as { models: { name?: string; supportedGenerationMethods?: string[] }[] }).models)
          .filter(
            (m) =>
              !m.supportedGenerationMethods ||
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m) => String(m.name || ''))
      : [];

    const picked = pickSupportedGeminiModel(modelsArray);
    if (picked) {
      chosenModel = picked;
    }

    // 2. Minimal generateContent ping
    const pingRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
        signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
        }),
      }
    );
    const pingBody = await pingRes.json().catch(() => null);
    if (!pingRes.ok) {
      const err = mapProviderHttpError('gemini', pingRes.status, pingBody, key, pingRes);
      if (getByokKey('gemini') === key) {
        meta.gemini = { ...meta.gemini, connected: false, model: chosenModel, lastError: err.message };
        writeMeta(meta);
        notifyListeners();
      }
      return {
        ok: false,
        provider: 'gemini',
        model: chosenModel,
        message: err.message,
        isQuotaError: err.isQuotaError,
        retryAfterSec: err.retryAfterSec,
      };
    }

    const latencyMs = Date.now() - startedAt;
    if (getByokKey('gemini') === key) {
      meta.gemini = {
        connected: true,
        model: chosenModel,
        fingerprint: maskKeyFingerprint(key),
        testedAt: new Date().toISOString(),
        lastError: undefined,
      };
      writeMeta(meta);
      clearQuotaFallback();
    }
    return {
      ok: true,
      provider: 'gemini',
      model: chosenModel,
      latencyMs,
      message: `Connected to Google Gemini (${chosenModel}) in ${latencyMs}ms.`,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Connection to Google Gemini timed out. Check your network and try again.'
        : sanitizeProviderError(err instanceof Error ? err.message : err, [key]);
    if (getByokKey('gemini') === key) {
      meta.gemini = { ...meta.gemini, connected: false, lastError: msg };
      writeMeta(meta);
      notifyListeners();
    }
    return {
      ok: false,
      provider: 'gemini',
      model: meta.gemini.model,
      message: msg,
    };
  } finally {
    cleanup();
  }
}

export async function testGroqByokKey(rawKey?: string): Promise<ByokTestResult> {
  const key = (rawKey ?? getByokKey('groq') ?? '').trim();
  const meta = readMeta();
  if (key.length < 12) {
    return {
      ok: false,
      provider: 'groq',
      model: meta.groq.model,
      message: 'Please enter a valid Groq API key.',
    };
  }

  const startedAt = Date.now();
  const { signal, cleanup } = createLinkedSignal(undefined, 15_000);
  try {
    const listRes = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
      signal,
    });
    const listBody = await listRes.json().catch(() => null);
    if (!listRes.ok) {
      const err = mapProviderHttpError('groq', listRes.status, listBody, key, listRes);
      if (getByokKey('groq') === key) {
        meta.groq = { ...meta.groq, connected: false, lastError: err.message };
        writeMeta(meta);
        notifyListeners();
      }
      return {
        ok: false,
        provider: 'groq',
        model: meta.groq.model,
        message: err.message,
        isQuotaError: err.isQuotaError,
        retryAfterSec: err.retryAfterSec,
      };
    }

    const ids = Array.isArray((listBody as { data?: unknown[] } | null)?.data)
      ? (listBody as { data: { id?: string }[] }).data
          .map((m) => String(m.id || '').trim())
          .filter(Boolean)
      : [];

    const chosenModel = pickSupportedGroqModel(ids) || DEFAULT_GROQ_MODEL;

    // Minimal completion ping to verify chat access
    const pingRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      signal,
      body: JSON.stringify({
        model: chosenModel,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 6,
        temperature: 0,
      }),
    });
    const pingBody = await pingRes.json().catch(() => null);
    if (!pingRes.ok) {
      const err = mapProviderHttpError('groq', pingRes.status, pingBody, key, pingRes);
      if (getByokKey('groq') === key) {
        meta.groq = { ...meta.groq, connected: false, model: chosenModel, lastError: err.message };
        writeMeta(meta);
        notifyListeners();
      }
      return {
        ok: false,
        provider: 'groq',
        model: chosenModel,
        message: err.message,
        isQuotaError: err.isQuotaError,
        retryAfterSec: err.retryAfterSec,
      };
    }

    const latencyMs = Date.now() - startedAt;
    if (getByokKey('groq') === key) {
      meta.groq = {
        connected: true,
        model: chosenModel,
        fingerprint: maskKeyFingerprint(key),
        testedAt: new Date().toISOString(),
        lastError: undefined,
      };
      writeMeta(meta);
      clearQuotaFallback();
    }
    return {
      ok: true,
      provider: 'groq',
      model: chosenModel,
      latencyMs,
      message: `Connected to Groq (${chosenModel}) in ${latencyMs}ms.`,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Connection to Groq timed out. Check your network and try again.'
        : sanitizeProviderError(err instanceof Error ? err.message : err, [key]);
    if (getByokKey('groq') === key) {
      meta.groq = { ...meta.groq, connected: false, lastError: msg };
      writeMeta(meta);
      notifyListeners();
    }
    return {
      ok: false,
      provider: 'groq',
      model: meta.groq.model,
      message: msg,
    };
  } finally {
    cleanup();
  }
}

export interface ByokTextCallParams {
  provider: ByokProvider;
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  jsonMode?: boolean;
  signal?: AbortSignal;
  dedupeKey?: string;
}

export async function runByokTextPrompt(params: ByokTextCallParams): Promise<ByokTextResult> {
  const key = getByokKey(params.provider);
  if (!key) {
    throw new ByokError({
      provider: params.provider,
      status: 401,
      code: 'NO_KEY',
      message: `No ${params.provider === 'gemini' ? 'Google Gemini' : 'Groq'} API key is saved in this browser.`,
    });
  }

  return enqueueByokRequest(params.dedupeKey, async () => {
    const startedAt = Date.now();
    const meta = readMeta();
    const model =
      params.provider === 'gemini'
        ? meta.gemini.model || DEFAULT_GEMINI_MODEL
        : meta.groq.model || DEFAULT_GROQ_MODEL;

    const { signal, cleanup } = createLinkedSignal(params.signal, BYOK_REQUEST_TIMEOUT_MS);
    try {
      if (params.provider === 'gemini') {
        const body: Record<string, unknown> = {
          contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
          generationConfig: {
            temperature: params.temperature ?? 0.6,
            maxOutputTokens: params.maxOutputTokens ?? 1024,
            ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        };
        if (params.systemPrompt?.trim()) {
          body.systemInstruction = { parts: [{ text: params.systemPrompt.trim() }] };
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key,
            },
            signal,
            body: JSON.stringify(body),
          }
        );

        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const err = mapProviderHttpError('gemini', res.status, data, key, res);
          if (err.isQuotaError) {
            recordQuotaFallback('Google Gemini (BYOK)', err.retryAfterSec);
          }
          throw err;
        }

        const candidates = (data as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null)?.candidates;
        const text =
          candidates?.[0]?.content?.parts
            ?.map((p) => (typeof p.text === 'string' ? p.text : ''))
            .join('')
            .trim() || '';

        if (!text) {
          throw new ByokError({
            provider: 'gemini',
            status: 502,
            code: 'EMPTY_RESPONSE',
            message: 'Google Gemini returned an empty response. Please try again.',
          });
        }

        const latencyMs = Date.now() - startedAt;
        return {
          text,
          provider: 'gemini',
          model,
          latencyMs,
          estimatedInputTokens: estimateTokens(`${params.systemPrompt || ''}\n${params.userPrompt}`),
          estimatedOutputTokens: estimateTokens(text),
        };
      }

      // Groq OpenAI-compatible direct browser call
      const messages: { role: 'system' | 'user'; content: string }[] = [];
      if (params.systemPrompt?.trim()) {
        messages.push({ role: 'system', content: params.systemPrompt.trim() });
      }
      messages.push({ role: 'user', content: params.userPrompt });

      const groqBody: Record<string, unknown> = {
        model,
        messages,
        temperature: params.temperature ?? 0.6,
        max_tokens: params.maxOutputTokens ?? 1024,
        ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      };

      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        signal,
        body: JSON.stringify(groqBody),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const err = mapProviderHttpError('groq', res.status, data, key, res);
        if (err.isQuotaError) {
          recordQuotaFallback('Groq (BYOK)', err.retryAfterSec);
        }
        throw err;
      }

      const text = String(
        (data as { choices?: { message?: { content?: string } }[] } | null)?.choices?.[0]?.message
          ?.content || ''
      ).trim();

      if (!text) {
        throw new ByokError({
          provider: 'groq',
          status: 502,
          code: 'EMPTY_RESPONSE',
          message: 'Groq returned an empty response. Please try again.',
        });
      }

      const latencyMs = Date.now() - startedAt;
      return {
        text,
        provider: 'groq',
        model,
        latencyMs,
        estimatedInputTokens: estimateTokens(`${params.systemPrompt || ''}\n${params.userPrompt}`),
        estimatedOutputTokens: estimateTokens(text),
      };
    } catch (err) {
      if (err instanceof ByokError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ByokError({
          provider: params.provider,
          status: 408,
          code: 'TIMEOUT_OR_ABORT',
          message: 'Request cancelled or timed out before the provider responded.',
        });
      }
      throw new ByokError({
        provider: params.provider,
        status: 0,
        code: 'NETWORK_ERROR',
        message: sanitizeProviderError(err instanceof Error ? err.message : err, [key]),
      });
    } finally {
      cleanup();
    }
  });
}

/**
 * Helper to execute an AI text task across the ordered BYOK provider chain:
 *   Gemini BYOK -> Groq BYOK (with preferredProvider respected).
 * Returns null if no BYOK key is saved so the caller uses the default server Gemini route.
 * On quota exhaustion across available BYOK keys, records session Demo Mode fallback.
 */
export async function tryByokTextChain(
  params: Omit<ByokTextCallParams, 'provider'>
): Promise<ByokTextResult | null> {
  const active = resolveProviderPriority();
  if (active === 'demo') return null;

  const hasGemini = Boolean(getByokKey('gemini'));
  const hasGroq = Boolean(getByokKey('groq'));
  if (!hasGemini && !hasGroq) return null;

  const order: ByokProvider[] =
    active === 'groq_byok'
      ? [...(hasGroq ? (['groq'] as const) : []), ...(hasGemini ? (['gemini'] as const) : [])]
      : [...(hasGemini ? (['gemini'] as const) : []), ...(hasGroq ? (['groq'] as const) : [])];

  let lastQuotaErr: ByokError | null = null;
  for (const prov of order) {
    try {
      return await runByokTextPrompt({ ...params, provider: prov });
    } catch (err) {
      if (err instanceof ByokError && err.isQuotaError) {
        lastQuotaErr = err;
        // Try next available BYOK provider once without retrying the exhausted one
        continue;
      }
      throw err;
    }
  }

  if (lastQuotaErr) {
    throw lastQuotaErr;
  }
  return null;
}

export function extractJsonFromText<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function generateInstantDemoReply(params: {
  speakerName?: string;
  role?: string;
  objective?: string;
  prompt?: string;
  kind?: 'meeting' | 'debate' | 'command' | 'plan' | 'task';
}): { text: string; isSimulated: true; demoLabel: 'DEMO' } {
  const speaker = params.speakerName || 'AI Team Manager';
  const focus = (params.prompt || params.objective || 'your request').trim().slice(0, 140);

  if (params.kind === 'debate') {
    return {
      isSimulated: true,
      demoLabel: 'DEMO',
      text: `[DEMO] ${speaker}: Here is a simulated preview perspective on "${focus}". In live AI mode, I would critique prior arguments and provide evidence-backed trade-offs. No live AI call or workspace action was executed. Add a Gemini or Groq API key to continue with live AI.`,
    };
  }
  if (params.kind === 'meeting') {
    return {
      isSimulated: true,
      demoLabel: 'DEMO',
      text: `[DEMO] ${speaker}: Live AI is currently in Instant Demo Mode while traffic cools down. Preview response for "${focus}": break the topic into owner, timeline, and open risks, then confirm live AI before committing changes. No real action was executed.`,
    };
  }
  if (params.kind === 'task') {
    return {
      isSimulated: true,
      demoLabel: 'DEMO',
      text: `[DEMO] Simulated preview deliverable — NOT generated by a live AI model.\n\nTask: ${focus}\n\n• Outline: Define acceptance criteria, risks, and owner handoffs.\n• Status: No live AI output, external API call, or automation ran.\n\nAdd your own Gemini or Groq API key (or wait for cooldown and retry live AI) to generate a real deliverable.`,
    };
  }
  return {
    isSimulated: true,
    demoLabel: 'DEMO',
    text: `[DEMO] ${speaker}: Instant Demo Mode preview for "${focus}". Real AI calls and workspace automations are paused until live AI is available again. Add a free Gemini or Groq API key to resume live AI immediately.`,
  };
}
