import { AlertTriangle, CheckCircle2, Cloud, Loader2, RefreshCw, UploadCloud } from 'lucide-react';
import { MigrationProgress, MigrationRecord } from '../lib/firestoreMigrator';

export function CloudSyncBanner({
  cloudStatus,
  cloudError,
  hasLocalDataToMigrate,
  migrationRecord,
  migrationProgress,
  onStartMigration,
  onRetrySync,
  onDismiss,
}: {
  cloudStatus: 'idle' | 'loading' | 'connected' | 'error';
  cloudError: string | null;
  hasLocalDataToMigrate: boolean;
  migrationRecord: MigrationRecord | null;
  migrationProgress: MigrationProgress | null;
  onStartMigration: () => void;
  onRetrySync: () => void;
  onDismiss: () => void;
}) {
  const isMigrating =
    migrationProgress?.phase === 'validating' ||
    migrationProgress?.phase === 'migrating' ||
    migrationProgress?.phase === 'verifying';

  if (migrationProgress && (isMigrating || migrationProgress.phase === 'failed' || migrationProgress.phase === 'completed')) {
    const pct =
      migrationProgress.total > 0
        ? Math.min(100, Math.round((migrationProgress.processed / migrationProgress.total) * 100))
        : 10;
    const isErr = migrationProgress.phase === 'failed';
    const isDone = migrationProgress.phase === 'completed';

    return (
      <div
        className={`mb-5 rounded-xl border px-4 py-3 text-xs ${
          isErr
            ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200'
            : isDone
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200'
            : 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800/70 dark:bg-violet-950/40 dark:text-violet-200'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            {isMigrating ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0 mt-0.5" />
            ) : isErr ? (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="font-semibold">
                {isErr
                  ? 'Cloud Migration Needs Attention'
                  : isDone
                  ? 'Cloud Migration Verified'
                  : 'Migrating Local Data to Firestore…'}
              </div>
              <p className="mt-0.5 opacity-90">{migrationProgress.message}</p>
              {isMigrating && (
                <div className="mt-2 h-1.5 w-full max-w-sm rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-violet-600 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
              {isErr && migrationProgress.errors.length > 0 && (
                <ul className="mt-1.5 list-disc pl-4 space-y-0.5 opacity-90">
                  {migrationProgress.errors.slice(0, 3).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isErr && (
              <button
                type="button"
                onClick={onStartMigration}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-rose-600 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            )}
            {(isDone || isErr) && (
              <button
                type="button"
                onClick={onDismiss}
                className="text-[11px] underline underline-offset-2 opacity-80 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (cloudStatus === 'error' && cloudError) {
    return (
      <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Firestore Cloud Sync Unavailable</div>
            <p className="mt-0.5 opacity-90">{cloudError}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetrySync}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-400 dark:border-amber-700 px-2.5 py-1.5 text-[11px] font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer shrink-0"
        >
          <RefreshCw className="h-3 w-3" />
          Retry Sync
        </button>
      </div>
    );
  }

  if (cloudStatus === 'loading') {
    return (
      <div className="mb-5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 dark:border-[#1E2942] dark:bg-[#0F1629] dark:text-slate-300 flex items-center gap-2">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-600 dark:text-violet-400" />
        <span>Syncing authorized workspace data from Cloud Firestore…</span>
      </div>
    );
  }

  if (migrationRecord?.status === 'partial_failed') {
    return (
      <div className="mb-5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold">Previous Cloud Migration Incomplete</div>
              <p className="mt-0.5 opacity-90">
                {migrationRecord.errors[0] ||
                  `${migrationRecord.migrated} record(s) migrated, ${migrationRecord.skipped} skipped. Local backup is preserved.`}
              </p>
              {migrationRecord.errors.length > 1 && (
                <ul className="mt-1 list-disc pl-4 space-y-0.5 opacity-90">
                  {migrationRecord.errors.slice(1, 3).map((errText, idx) => (
                    <li key={idx}>{errText}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onStartMigration}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-rose-600 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Retry Migration
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="text-[11px] underline underline-offset-2 opacity-80 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (cloudStatus === 'connected' && hasLocalDataToMigrate && migrationRecord?.status !== 'completed') {
    return (
      <div className="mb-5 rounded-xl border border-violet-300 bg-violet-50 px-4 py-3 text-xs text-violet-900 dark:border-violet-800/70 dark:bg-violet-950/40 dark:text-violet-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Cloud className="h-4 w-4 shrink-0 mt-0.5 text-violet-600 dark:text-violet-400" />
          <div>
            <div className="font-semibold">Local Workspace Data Ready to Migrate</div>
            <p className="mt-0.5 opacity-90">
              One-time safe copy to Firestore. Duplicate records are skipped automatically, and your
              local backup is never deleted until cloud verification passes.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onStartMigration}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-violet-500 cursor-pointer shrink-0"
        >
          <UploadCloud className="h-3.5 w-3.5" />
          Migrate to Cloud
        </button>
      </div>
    );
  }

  return null;
}
