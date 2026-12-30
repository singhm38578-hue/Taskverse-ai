import { useState } from 'react';
import { CheckCircle2, KeyRound, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { AppSettings, UserAccount } from '../types';
import { NoticeStrip, PageHeader, cardClass, inputClass, primaryButtonClass, secondaryButtonClass } from '../components/ui';
import {
  ByokProvider,
  removeByokKey,
  retryLiveAi,
  useByokState,
} from '../lib/byokClient';

export function SettingsPage({
  settings,
  user,
  onOpenByokModal,
  onUpdateSettings,
  onResetDemoData,
  onNotify,
}: {
  settings: AppSettings;
  user: UserAccount | null;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onRefreshProviderStatus?: () => void;
  onOpenByokModal?: (provider?: ByokProvider) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetDemoData: () => void;
  onNotify: (type: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const byok = useByokState();

  const activeRouteLabel =
    byok.activeProvider === 'gemini_byok'
      ? 'Google Gemini (Browser BYOK)'
      : byok.activeProvider === 'groq_byok'
      ? 'Groq (Browser BYOK)'
      : byok.activeProvider === 'demo'
      ? 'Instant Demo Mode (Cooldown)'
      : 'Default Server AI (Gemini)';

  const handleRemove = (provider: ByokProvider) => {
    removeByokKey(provider);
    onNotify(
      'info',
      `${provider === 'gemini' ? 'Google Gemini' : 'Groq'} API key removed from this browser.`
    );
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="User Settings"
        description="Manage appearance, governance defaults, AI Provider BYOK settings, and local workspace state."
      />

      {/* Profile Summary */}
      <section className={`${cardClass()} p-6`}>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Account Profile</h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Display Name</div>
            <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
              {user ? user.name : 'Demo Guest Owner'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Email</div>
            <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
              {user ? user.email : 'founder@taskverse.demo'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Auth Provider</div>
            <div className="mt-1 text-slate-700 dark:text-slate-300">
              {user?.authMode === 'firebase_auth'
                ? 'Firebase Authentication (RS256 verified)'
                : user?.authMode === 'local_session'
                ? 'Local Server scrypt Session'
                : 'Local Browser Demo Session'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Persistence Layer</div>
            <div className="mt-1 text-slate-700 dark:text-slate-300">
              Local workspace cache + Firestore SDK configured
            </div>
          </div>
        </div>
      </section>

      {/* AI Provider Settings (Unified Browser-Only BYOK) */}
      <section className={`${cardClass()} p-6 space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <KeyRound className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                AI Provider Settings (Bring Your Own Key)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Priority: Gemini BYOK → Groq BYOK → Default Server AI → Instant Demo Mode. Active route:{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {activeRouteLabel}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenByokModal?.('gemini')}
            className={primaryButtonClass()}
          >
            🔑 Add Free API Key
          </button>
        </div>

        <NoticeStrip
          tone="warning"
          title="Browser Storage Security Notice"
          message="Your personal Gemini and Groq API keys are stored only in this browser's unencrypted localStorage, separated by provider. They are NEVER sent to the TASKVERSE backend, Firestore, logs, or analytics — only directly from your browser to the chosen provider. Do not save keys on untrusted or shared devices; provider rate limits and policies apply."
        />

        {byok.demoFallbackActive && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-950 dark:text-amber-100">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                <strong>Instant Demo Mode active</strong>
                {byok.cooldownSecondsRemaining > 0
                  ? ` (${byok.cooldownSecondsRemaining}s cooldown remaining).`
                  : '.'}{' '}
                Add your own key or retry live AI.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                retryLiveAi();
                onNotify('info', 'Demo Mode cleared. Next AI request will retry live AI.');
              }}
              className={secondaryButtonClass()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Live AI
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              {
                id: 'gemini' as const,
                title: 'Google Gemini',
                saved: byok.hasGeminiKey,
                meta: byok.gemini,
              },
              {
                id: 'groq' as const,
                title: 'Groq (Llama 70B)',
                saved: byok.hasGroqKey,
                meta: byok.groq,
              },
            ]
          ).map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#0B1120] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </span>
                  {item.meta.connected ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Connected
                    </span>
                  ) : item.saved ? (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Saved (untested)
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Not configured
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {item.saved ? `Key ${item.meta.fingerprint || '••••'} · ` : ''}
                  {item.meta.model}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenByokModal?.(item.id)}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#0F1629] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B] cursor-pointer"
                >
                  {item.saved ? 'Manage / Test' : 'Add Key'}
                </button>
                {item.saved && (
                  <button
                    type="button"
                    onClick={() => handleRemove(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Appearance & Defaults */}
      <section className={`${cardClass()} p-6 space-y-5`}>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Interface & Governance Preferences
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#1E2942]">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Color Theme</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Choose dark navy console theme or crisp light mode.
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C] shrink-0">
            {(['dark', 'light'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  onUpdateSettings({ theme: t });
                  onNotify('info', `Switched to ${t === 'dark' ? 'Dark Navy' : 'Light'} mode.`);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                  settings.theme === t
                    ? 'bg-white dark:bg-[#1A2440] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {[
          {
            key: 'requireApprovalBeforeExternal' as const,
            title: 'Require explicit approval before external actions',
            desc: 'Prevents any agent or workflow node from triggering emails, webhooks, or posts without Owner/Admin sign-off.',
          },
          {
            key: 'strictCreditCap' as const,
            title: 'Enforce strict demo credit cap',
            desc: 'Stops draft credit reservations once the active workspace reaches 100% of allocated credits.',
          },
          {
            key: 'notifyOnTaskReview' as const,
            title: 'Surface review alerts on dashboard',
            desc: 'Highlights AI-generated deliverables awaiting human review in Recent Activity.',
          },
        ].map((item) => (
          <div
            key={item.key}
            className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-[#1E2942] last:border-b-0 last:pb-0"
          >
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {item.title}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings[item.key]}
              onClick={() => {
                onUpdateSettings({ [item.key]: !settings[item.key] });
                onNotify('success', 'Governance preference saved locally.');
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                settings[item.key] ? 'bg-violet-600' : 'bg-slate-300 dark:bg-[#2A3856]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                  settings[item.key] ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        ))}

        <div className="pt-2">
          <label htmlFor="pref-tz" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Default Reporting Timezone
          </label>
          <select
            id="pref-tz"
            value={settings.defaultTimezone}
            onChange={(e) => {
              onUpdateSettings({ defaultTimezone: e.target.value });
              onNotify('success', `Timezone updated to ${e.target.value}.`);
            }}
            className={`${inputClass()} max-w-xs`}
          >
            <option value="UTC">UTC (Coordinated Universal Time)</option>
            <option value="America/New_York">America/New_York (EST/EDT)</option>
            <option value="America/Los_Angeles">America/Los_Angeles (PST/PDT)</option>
            <option value="Europe/London">Europe/London (GMT/BST)</option>
            <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
            <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
          </select>
        </div>
      </section>

      {/* Reset Demo Data */}
      <section className={`${cardClass()} p-6`}>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Reset Local Demo Workspace
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Restores starter agents, tasks, workflows, and audit logs back to the initial Phase 1 seed
          state in your browser.
        </p>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className={`${secondaryButtonClass()} mt-4`}
          >
            Reset Demo Data
          </button>
        ) : (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onResetDemoData();
                setConfirmReset(false);
              }}
              className={primaryButtonClass()}
            >
              Confirm Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className={secondaryButtonClass()}
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
