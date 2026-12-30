import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  ByokProvider,
  GEMINI_KEY_GUIDE_URL,
  GROQ_KEY_GUIDE_URL,
  getByokKey,
  removeByokKey,
  retryLiveAi,
  saveByokKey,
  setPreferredByokProvider,
  testGeminiByokKey,
  testGroqByokKey,
  useByokState,
} from '../lib/byokClient';
import { inputClass, primaryButtonClass, secondaryButtonClass } from './ui';

export function ByokModal({
  open,
  initialProvider = 'gemini',
  onClose,
  onNotify,
}: {
  open: boolean;
  initialProvider?: ByokProvider;
  onClose: () => void;
  onNotify?: (type: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const byok = useByokState();
  const [provider, setProvider] = useState<ByokProvider>(initialProvider);
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setProvider(initialProvider);
      setKeyInput('');
      setShowKey(false);
      setStatusMsg(null);
    }
  }, [open, initialProvider]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isGemini = provider === 'gemini';
  const hasSavedKey = isGemini ? byok.hasGeminiKey : byok.hasGroqKey;
  const meta = isGemini ? byok.gemini : byok.groq;
  const providerLabel = isGemini ? 'Google Gemini' : 'Groq';

  const switchProvider = (next: ByokProvider) => {
    setProvider(next);
    setKeyInput('');
    setShowKey(false);
    setStatusMsg(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (trimmed.length < 12) {
      setStatusMsg({ type: 'error', text: `Paste a valid ${providerLabel} API key before saving.` });
      return;
    }
    try {
      saveByokKey(provider, trimmed);
      setKeyInput('');
      setShowKey(false);
      setStatusMsg({
        type: 'info',
        text: `${providerLabel} key saved in this browser only. Click "Test Connection" to verify it directly with ${providerLabel}.`,
      });
      onNotify?.('success', `${providerLabel} API key saved locally in this browser.`);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save API key.',
      });
    }
  };

  const handleTest = async () => {
    const candidate = keyInput.trim() || getByokKey(provider) || '';
    if (candidate.length < 12) {
      setStatusMsg({
        type: 'error',
        text: `Save or paste a ${providerLabel} API key first to test the connection.`,
      });
      return;
    }
    // Never send key to backend; test directly browser -> provider
    setTesting(true);
    setStatusMsg(null);
    try {
      const result = isGemini
        ? await testGeminiByokKey(candidate)
        : await testGroqByokKey(candidate);

      if (result.ok) {
        // Save the key automatically if the user pasted & tested a new key that succeeded
        if (keyInput.trim().length >= 12) {
          saveByokKey(provider, keyInput.trim(), result.model);
          setKeyInput('');
          setShowKey(false);
          // Re-mark verified after saving
          if (isGemini) {
            await testGeminiByokKey();
          } else {
            await testGroqByokKey();
          }
        }
        setStatusMsg({ type: 'success', text: result.message });
        onNotify?.('success', `${providerLabel} connection verified.`);
      } else {
        setStatusMsg({ type: 'error', text: result.message });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleRemove = () => {
    removeByokKey(provider);
    setKeyInput('');
    setShowKey(false);
    setStatusMsg({ type: 'info', text: `${providerLabel} API key removed from this browser.` });
    onNotify?.('info', `${providerLabel} API key removed from browser storage.`);
  };

  const activeProviderText =
    byok.activeProvider === 'gemini_byok'
      ? 'Google Gemini (Your Key)'
      : byok.activeProvider === 'groq_byok'
      ? 'Groq (Your Key)'
      : byok.activeProvider === 'demo'
      ? 'Instant Demo Mode (Cooldown)'
      : 'Default Server AI';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="byok-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-xl rounded-2xl border border-slate-200 dark:border-[#22304D] bg-white dark:bg-[#0B1120] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-violet-600/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <KeyRound className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="byok-modal-title" className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                Add Free API Key (BYOK)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Active route: <span className="font-medium text-slate-700 dark:text-slate-200">{activeProviderText}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API key settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#17223B] transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Demo Mode recovery strip */}
          {byok.demoFallbackActive && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Currently in <strong>Instant Demo Mode</strong>
                  {byok.cooldownSecondsRemaining > 0 ? ` (${byok.cooldownSecondsRemaining}s cooldown)` : ''}. Save a key below or retry live AI.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  retryLiveAi();
                  setStatusMsg({ type: 'info', text: 'Demo Mode cleared. The next request will retry live AI.' });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-[#0F1629] px-3 py-1.5 font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Live AI
              </button>
            </div>
          )}

          {/* Provider selector */}
          <div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Select AI Provider
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'gemini' as const,
                    title: 'Google Gemini',
                    subtitle: 'Primary · Free tier available',
                    saved: byok.hasGeminiKey,
                    connected: byok.gemini.connected,
                  },
                  {
                    id: 'groq' as const,
                    title: 'Groq (Llama 70B)',
                    subtitle: 'Fast fallback · OpenAI-compatible',
                    saved: byok.hasGroqKey,
                    connected: byok.groq.connected,
                  },
                ]
              ).map((item) => {
                const selected = provider === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchProvider(item.id)}
                    className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                      selected
                        ? 'border-violet-500 bg-violet-600/8 dark:bg-violet-500/12'
                        : 'border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#0F1629] hover:border-slate-300 dark:hover:border-[#2E4068]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          item.connected
                            ? 'bg-emerald-500'
                            : item.saved
                            ? 'bg-amber-500'
                            : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                        title={item.connected ? 'Verified' : item.saved ? 'Saved (untested)' : 'Not added'}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Connection Status */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0F1629] px-4 py-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {meta.connected ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <KeyRound className="h-4 w-4 text-slate-400 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {hasSavedKey
                    ? meta.connected
                      ? `${providerLabel} connected (${meta.fingerprint || '••••'})`
                      : `${providerLabel} key saved (${meta.fingerprint || '••••'}) — not verified yet`
                    : `No ${providerLabel} key saved in this browser`}
                </div>
                <div className="text-slate-500 dark:text-slate-400 truncate">
                  Model: <span className="font-mono">{meta.model}</span>
                  {meta.testedAt ? ` · Verified ${new Date(meta.testedAt).toLocaleTimeString()}` : ''}
                </div>
              </div>
            </div>
            {hasSavedKey && (
              <button
                type="button"
                onClick={handleRemove}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Key
              </button>
            )}
          </div>

          {/* Priority preference when both keys exist */}
          {byok.hasGeminiKey && byok.hasGroqKey && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                Preferred BYOK order:
              </span>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942]">
                {(
                  [
                    { id: 'auto', label: 'Gemini → Groq' },
                    { id: 'groq', label: 'Groq → Gemini' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreferredByokProvider(opt.id)}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                      (byok.preferredProvider === 'groq' ? 'groq' : 'auto') === opt.id
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Key input form */}
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label
                htmlFor="byok-modal-key-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {hasSavedKey ? `Replace ${providerLabel} API key` : `Enter ${providerLabel} API key`}
              </label>
              <div className="relative">
                <input
                  id="byok-modal-key-input"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder={isGemini ? 'AIza...' : 'gsk_...'}
                  className={`${inputClass()} font-mono pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {statusMsg && (
              <div
                role="status"
                className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                  statusMsg.type === 'success'
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                    : statusMsg.type === 'error'
                    ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                    : 'border-slate-200 dark:border-[#243456] bg-slate-50 dark:bg-[#0F1629] text-slate-700 dark:text-slate-300'
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            {!statusMsg && meta.lastError && hasSavedKey && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/25 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                Last check: {meta.lastError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={keyInput.trim().length < 12 || testing}
                className={primaryButtonClass()}
              >
                Save Key
              </button>
              <button
                type="button"
                disabled={testing || (!hasSavedKey && keyInput.trim().length < 12)}
                onClick={() => void handleTest()}
                className={secondaryButtonClass()}
              >
                {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Test Connection
              </button>
              {hasSavedKey && (
                <button
                  type="button"
                  onClick={handleRemove}
                  className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline px-2 py-1 ml-auto cursor-pointer"
                >
                  Remove Key
                </button>
              )}
            </div>
          </form>

          {/* Setup Guide */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#0F1629] p-4 space-y-2.5">
            {isGemini ? (
              <>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Get a Google Gemini API key in 3 steps
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <li>
                    Open{' '}
                    <a
                      href={GEMINI_KEY_GUIDE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline font-medium"
                    >
                      https://aistudio.google.com/app/apikey
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </li>
                  <li>Sign in and create an API key.</li>
                  <li>Copy and paste the key into TASKVERSE AI.</li>
                </ol>
              </>
            ) : (
              <>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Get a Groq API key
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Create a key from the official Groq Console:{' '}
                  <a
                    href={GROQ_KEY_GUIDE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline font-medium"
                  >
                    https://console.groq.com/keys
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </p>
              </>
            )}
          </div>

          {/* Storage & Security Disclosure */}
          <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 text-[11px] text-amber-950 dark:text-amber-100/90 leading-relaxed space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              Where your key is stored & security notice
            </div>
            <p>
              Keys are stored strictly in this browser&apos;s <code className="font-mono">localStorage</code>,
              separated by provider. They are <strong>never</strong> sent to the TASKVERSE backend,
              Firestore, analytics, logs, or telemetry, and are sent directly from your browser to
              the selected provider only when you use it.
            </p>
            <p>
              <strong>Important:</strong> Browser <code className="font-mono">localStorage</code> is{' '}
              <strong>not encrypted</strong> and can be exposed by malicious browser scripts/extensions
              or shared device access. Remove your key anytime on shared computers. Usage is subject
              to your provider&apos;s rate limits, billing, and policies — unlimited access is not guaranteed.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
