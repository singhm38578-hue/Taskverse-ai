import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { AppSettings, BYOKStatus, UserAccount } from '../types';
import { NoticeStrip, PageHeader, cardClass, inputClass, primaryButtonClass, secondaryButtonClass } from '../components/ui';

export function SettingsPage({
  settings,
  user,
  getAuthHeaders,
  onRefreshProviderStatus,
  onUpdateSettings,
  onResetDemoData,
  onNotify,
}: {
  settings: AppSettings;
  user: UserAccount | null;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onRefreshProviderStatus?: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetDemoData: () => void;
  onNotify: (type: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [byokStatus, setByokStatus] = useState<BYOKStatus | null>(null);
  const [byokLoading, setByokLoading] = useState(false);
  const [byokBusy, setByokBusy] = useState(false);
  const [byokInput, setByokInput] = useState('');
  const [byokError, setByokError] = useState('');
  const [byokSuccess, setByokSuccess] = useState('');

  const loadByokStatus = useCallback(async () => {
    if (!user || !getAuthHeaders) {
      setByokStatus(null);
      return;
    }
    setByokLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setByokStatus(null);
        return;
      }
      const res = await fetch('/api/byok/status', { headers });
      if (res.ok) {
        const data = (await res.json()) as BYOKStatus;
        setByokStatus(data);
      }
    } catch {
      // keep previous status quietly
    } finally {
      setByokLoading(false);
    }
  }, [user, getAuthHeaders]);

  useEffect(() => {
    void loadByokStatus();
  }, [loadByokStatus]);

  const handleConnectKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!getAuthHeaders || !user) {
      setByokError('Sign in first to connect a personal AI Engine API key.');
      return;
    }
    const trimmed = byokInput.trim();
    if (trimmed.length < 20) {
      setByokError('Enter a valid AI Engine API key (at least 20 characters).');
      return;
    }
    setByokError('');
    setByokSuccess('');
    setByokBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/byok/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ apiKey: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setByokError(data?.error || 'Could not validate this API key.');
        return;
      }
      // Clear input immediately so key never lingers in React state
      setByokInput('');
      setByokStatus(data as BYOKStatus);
      setByokSuccess('API key validated server-side and encrypted securely.');
      onNotify('success', 'Personal AI Engine API key connected.');
      onRefreshProviderStatus?.();
    } catch {
      setByokError('Server unreachable while validating API key.');
    } finally {
      setByokBusy(false);
    }
  };

  const handleDisconnectKey = async () => {
    if (!getAuthHeaders || !user) return;
    setByokError('');
    setByokSuccess('');
    setByokBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/byok/disconnect', {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        setByokError(data?.error || 'Failed to remove API key.');
        return;
      }
      setByokStatus(data as BYOKStatus);
      setByokSuccess('Personal AI Engine API key removed from server vault.');
      onNotify('info', 'Personal AI Engine API key removed.');
      onRefreshProviderStatus?.();
    } catch {
      setByokError('Server unreachable while removing API key.');
    } finally {
      setByokBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="User Settings"
        description="Manage appearance, governance defaults, personal AI Engine API key (BYOK), and local demo workspace state."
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

      {/* BYOK — API Key Settings */}
      <section className={`${cardClass()} p-6 space-y-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <KeyRound className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                API Key Settings (Bring Your Own Key)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Connect your own AI Engine API key. Keys are validated server-side, encrypted with AES-256-GCM, and never stored in Firestore or browser storage.
              </p>
            </div>
          </div>
        </div>

        <NoticeStrip
          tone="info"
          title="Quota & Terms Responsibility"
          message={
            byokStatus?.disclaimer ||
            'If you connect your own AI Engine API key, usage is billed against your provider account. You are responsible for your own provider quotas, billing limits, and terms of service.'
          }
        />

        {!user ? (
          <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0B1120] p-4 text-xs text-slate-600 dark:text-slate-300">
            Sign in with your Firebase account or local server account to securely connect and manage a personal API key.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0B1120] px-4 py-3 text-sm">
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  className={`h-4 w-4 ${
                    byokStatus?.connected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400'
                  }`}
                />
                {byokLoading ? (
                  <span className="text-xs text-slate-500">Checking key status…</span>
                ) : byokStatus?.connected ? (
                  <div>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      Connected ({byokStatus.keyFingerprint})
                    </span>
                    <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                      Verified for {byokStatus.modelVerified} ·{' '}
                      {byokStatus.persistenceMode === 'persistent_encrypted'
                        ? 'Encrypted server vault'
                        : 'Encrypted in server memory (clears on restart)'}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    No personal key connected — live requests use the server-configured key if available.
                  </span>
                )}
              </div>

              {byokStatus?.connected && (
                <button
                  type="button"
                  disabled={byokBusy}
                  onClick={handleDisconnectKey}
                  className={`${secondaryButtonClass()} text-rose-600 dark:text-rose-400`}
                >
                  {byokBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Remove Key
                </button>
              )}
            </div>

            <form onSubmit={handleConnectKey} className="space-y-3">
              <div>
                <label
                  htmlFor="byok-api-key"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {byokStatus?.connected ? 'Replace personal AI Engine API key' : 'Connect personal AI Engine API key'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="byok-api-key"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={byokInput}
                    onChange={(e) => setByokInput(e.target.value)}
                    placeholder="Paste your AI Engine API key (validated server-side)"
                    className={`${inputClass()} flex-1 font-mono`}
                  />
                  <button
                    type="submit"
                    disabled={byokBusy || byokInput.trim().length < 20}
                    className={`${primaryButtonClass()} shrink-0`}
                  >
                    {byokBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Validate & Connect
                  </button>
                </div>
              </div>
              {byokError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{byokError}</p>
              )}
              {byokSuccess && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400">{byokSuccess}</p>
              )}
            </form>
          </div>
        )}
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
