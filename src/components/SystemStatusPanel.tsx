import { useEffect, useState } from 'react';
import { CheckCircle2, CloudOff, Loader2, ShieldAlert } from 'lucide-react';
import { appCheck } from '../lib/firebase';
import { ProviderHealthInfo } from '../types';

export type SubsystemState = 'pass' | 'warn' | 'fail' | 'checking';

interface StatusRow {
  label: string;
  state: SubsystemState;
  detail: string;
}

function StatusBadge({ state }: { state: SubsystemState }) {
  if (state === 'checking') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
        <Loader2 className="h-3 w-3 animate-spin" />
        Checking
      </span>
    );
  }
  if (state === 'pass') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        Ready
      </span>
    );
  }
  if (state === 'warn') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
        <ShieldAlert className="h-3 w-3" />
        Limited
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 dark:text-rose-400">
      <CloudOff className="h-3 w-3" />
      Unavailable
    </span>
  );
}

export function SystemStatusPanel({
  authReady,
  isFirebaseAuthed,
  cloudStatus,
  cloudError,
  providerStatus,
  schedulerActive,
}: {
  authReady: boolean;
  isFirebaseAuthed: boolean;
  cloudStatus: 'idle' | 'loading' | 'connected' | 'error';
  cloudError: string | null;
  providerStatus: ProviderHealthInfo | null;
  schedulerActive: boolean;
}) {
  const [emailStatus, setEmailStatus] = useState<'checking' | 'not_configured' | 'configured_unverified' | 'error'>('checking');

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: { emailDeliveryStatus?: string }) => {
        if (!active) return;
        setEmailStatus(
          d.emailDeliveryStatus === 'configured_unverified'
            ? 'configured_unverified'
            : 'not_configured'
        );
      })
      .catch(() => {
        if (active) setEmailStatus('error');
      });
    return () => {
      active = false;
    };
  }, []);

  const micSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition) &&
    Boolean(window.isSecureContext || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const synthSupported =
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const rows: StatusRow[] = [
    {
      label: 'Authentication',
      state: !authReady ? 'checking' : isFirebaseAuthed ? 'pass' : 'warn',
      detail: !authReady
        ? 'Checking session…'
        : isFirebaseAuthed
        ? 'Firebase Auth session verified'
        : 'Signed out (Demo Mode)',
    },
    {
      label: 'Cloud Firestore',
      state: !isFirebaseAuthed
        ? 'warn'
        : cloudStatus === 'loading'
        ? 'checking'
        : cloudStatus === 'connected'
        ? 'pass'
        : cloudStatus === 'error'
        ? 'fail'
        : 'warn',
      detail: !isFirebaseAuthed
        ? 'Sign in to connect cloud DB'
        : cloudStatus === 'loading'
        ? 'Syncing workspaces…'
        : cloudStatus === 'connected'
        ? 'Connected & listening'
        : cloudError || 'Rules or network blocked',
    },
    {
      label: 'AI Provider',
      state: !providerStatus ? 'checking' : providerStatus.configured ? 'pass' : 'fail',
      detail: !providerStatus
        ? 'Probing /api/ai/status…'
        : providerStatus.configured
        ? `AI Engine (${providerStatus.model})`
        : providerStatus.message || 'Unconfigured',
    },
    {
      label: 'Email Delivery',
      state: emailStatus === 'checking' ? 'checking' : emailStatus === 'configured_unverified' ? 'warn' : 'warn',
      detail:
        emailStatus === 'checking'
          ? 'Checking /api/health…'
          : emailStatus === 'configured_unverified'
          ? 'Provider key set (unverified until first send)'
          : 'In-app invites only — add Resend/SendGrid key to send email',
    },
    {
      label: 'Firebase App Check',
      state: appCheck ? 'pass' : 'warn',
      detail: appCheck
        ? 'reCAPTCHA Enterprise initialized'
        : 'Site key unset (VITE_FIREBASE_APP_CHECK_SITE_KEY)',
    },
    {
      label: 'Microphone',
      state: micSupported ? 'pass' : 'warn',
      detail: micSupported
        ? 'SpeechRecognition available (HTTPS)'
        : 'Unsupported or requires HTTPS — text fallback ready',
    },
    {
      label: 'Voice Output',
      state: synthSupported ? 'pass' : 'warn',
      detail: synthSupported
        ? 'Browser SpeechSynthesis ready'
        : 'No TTS support in this browser',
    },
    {
      label: 'Automation Scheduler',
      state: schedulerActive ? 'pass' : 'warn',
      detail: schedulerActive
        ? 'Server workflow engine reachable'
        : 'Cron/scheduler external runner not active',
    },
  ];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Live System Status
        </h3>
        <span className="text-[10px] text-slate-500">Honest runtime checks (no simulated PASS)</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {rows.map((row) => (
          <div
            key={row.label}
            className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#0B1120] px-3 py-2 flex flex-col gap-0.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {row.label}
              </span>
              <StatusBadge state={row.state} />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={row.detail}>
              {row.detail}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
