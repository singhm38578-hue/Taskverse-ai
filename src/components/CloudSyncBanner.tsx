import { AlertTriangle, CheckCircle2, Cloud, Loader2, RefreshCw, Search, UploadCloud } from 'lucide-react';
import {
  CloudMigrationDiagnostic,
  MigrationProgress,
  MigrationRecord,
  isLegacyMigrationErrorRecord,
} from '../lib/firestoreMigrator';

export function CloudSyncBanner({
  cloudStatus,
  cloudError,
  hasLocalDataToMigrate,
  migrationRecord,
  migrationProgress,
  migrationDiagnostic,
  diagnosticLoading,
  onStartMigration,
  onCheckCloudState,
  onRetrySync,
  onDismiss,
  onDismissCloudError,
  showMigrationPrompts = false,
}: {
  cloudStatus: 'idle' | 'loading' | 'connected' | 'error';
  cloudError: string | null;
  hasLocalDataToMigrate: boolean;
  migrationRecord: MigrationRecord | null;
  migrationProgress: MigrationProgress | null;
  migrationDiagnostic?: CloudMigrationDiagnostic | null;
  diagnosticLoading?: boolean;
  onStartMigration: () => void;
  onCheckCloudState?: () => void;
  onRetrySync: () => void;
  onDismiss: () => void;
  onDismissCloudError?: () => void;
  showMigrationPrompts?: boolean;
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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0 flex-1">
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
              <p className="mt-0.5 opacity-90 break-words">{migrationProgress.message}</p>
              {isMigrating && (
                <div className="mt-2 h-1.5 w-full max-w-sm rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-violet-600 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
              {isErr && migrationProgress.errors.length > 0 && (
                <ul className="mt-1.5 list-disc pl-4 space-y-0.5 opacity-90 break-words">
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
                className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 min-h-[36px] text-[11px] font-medium text-white hover:bg-rose-600 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            )}
            {(isDone || isErr) && (
              <button
                type="button"
                onClick={onDismiss}
                className="px-2 min-h-[36px] text-[11px] underline underline-offset-2 opacity-80 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (cloudError && (cloudStatus === 'error' || cloudStatus === 'connected')) {
    return (
      <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">
              {cloudStatus === 'error'
                ? 'Firestore Cloud Sync Unavailable'
                : 'Firestore Workspace Access Denied'}
            </div>
            <p className="mt-0.5 opacity-90 break-words">{cloudError}</p>
            {migrationDiagnostic && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-white/80 dark:border-amber-800/60 dark:bg-[#0B1120]/70 p-2.5 text-[11px] space-y-1.5">
                <div className="font-semibold">
                  Read-Only Cloud Check ({new Date(migrationDiagnostic.checkedAt).toLocaleTimeString()}) · UID:{' '}
                  <span className="font-mono text-[10px]">{migrationDiagnostic.uid}</span>
                </div>
                {migrationDiagnostic.error ? (
                  <p className="break-words">{migrationDiagnostic.error}</p>
                ) : migrationDiagnostic.workspaces.length === 0 ? (
                  <p>No local workspaces found to check.</p>
                ) : (
                  <ul className="space-y-1">
                    {migrationDiagnostic.workspaces.map((w) => (
                      <li key={w.localWorkspaceId} className="break-words">
                        <span className="font-mono text-[10px]">{w.targetCloudWorkspaceId}</span>
                        {' / '}
                        <span className="font-mono text-[10px]">{w.expectedMembershipId}</span>
                        {' — '}workspace: <strong>{w.workspaceDocStatus}</strong>
                        {w.workspaceErrorCode ? ` (${w.workspaceErrorCode})` : ''}, member:{' '}
                        <strong>{w.memberDocStatus}</strong>
                        {w.memberRole ? ` [${w.memberRole}/${w.memberStatus || 'unknown'}]` : ''}
                        {w.memberErrorCode ? ` (${w.memberErrorCode})` : ''}. {w.note}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onCheckCloudState && (
            <button
              type="button"
              onClick={onCheckCloudState}
              disabled={diagnosticLoading}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400 dark:border-amber-700 bg-white/70 dark:bg-amber-950/50 px-2.5 py-1.5 text-[11px] font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer disabled:opacity-60"
            >
              {diagnosticLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
              Check Cloud State
            </button>
          )}
          <button
            type="button"
            onClick={onRetrySync}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400 dark:border-amber-700 px-2.5 py-1.5 text-[11px] font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            Retry Sync
          </button>
          {onDismissCloudError && (
            <button
              type="button"
              onClick={onDismissCloudError}
              className="px-2 min-h-[32px] text-[11px] underline underline-offset-2 opacity-80 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!showMigrationPrompts) {
    return null;
  }

  if (migrationRecord?.status === 'partial_failed') {
    const isLegacyNotice = isLegacyMigrationErrorRecord(migrationRecord);
    const savedAt = migrationRecord.completedAt
      ? new Date(migrationRecord.completedAt).toLocaleString()
      : null;

    return (
      <div className="mb-5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>Previous Cloud Migration Incomplete</span>
                {isLegacyNotice && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-200/70 dark:bg-rose-900/60">
                    Saved from earlier run
                  </span>
                )}
              </div>
              <p className="mt-0.5 opacity-90 break-words">
                {migrationRecord.errors[0] ||
                  `${migrationRecord.migrated} record(s) migrated, ${migrationRecord.skipped} skipped. Local backup is preserved.`}
              </p>
              {savedAt && (
                <p className="mt-1 text-[10px] opacity-75">
                  Recorded in browser storage on {savedAt}. No automatic retry or cloud overwrite was performed.
                </p>
              )}
              {isLegacyNotice && (
                <p className="mt-1 text-[10px] opacity-80">
                  This message matches a previous version&apos;s migration format. Run a read-only check below before retrying.
                </p>
              )}
              {migrationRecord.errors.length > 1 && (
                <ul className="mt-1 list-disc pl-4 space-y-0.5 opacity-90 break-words">
                  {migrationRecord.errors.slice(1, 3).map((errText, idx) => (
                    <li key={idx}>{errText}</li>
                  ))}
                </ul>
              )}
              {migrationRecord.warnings && migrationRecord.warnings.length > 0 && (
                <p className="mt-1 text-[10px] opacity-75 break-words">
                  Note: {migrationRecord.warnings[0]}
                </p>
              )}
              {migrationDiagnostic && (
                <div className="mt-2 rounded-lg border border-rose-200 bg-white/80 dark:border-rose-800/60 dark:bg-[#0B1120]/70 p-2.5 text-[11px] space-y-1.5">
                  <div className="font-semibold">
                    Read-Only Cloud Check ({new Date(migrationDiagnostic.checkedAt).toLocaleTimeString()}) · UID:{' '}
                    <span className="font-mono text-[10px]">{migrationDiagnostic.uid}</span>
                  </div>
                  {migrationDiagnostic.error ? (
                    <p className="break-words">{migrationDiagnostic.error}</p>
                  ) : migrationDiagnostic.workspaces.length === 0 ? (
                    <p>No local workspaces found to check.</p>
                  ) : (
                    <ul className="space-y-1">
                      {migrationDiagnostic.workspaces.map((w) => (
                        <li key={w.localWorkspaceId} className="break-words">
                          <span className="font-mono text-[10px]">{w.targetCloudWorkspaceId}</span>
                          {' / '}
                          <span className="font-mono text-[10px]">{w.expectedMembershipId}</span>
                          {' — '}workspace: <strong>{w.workspaceDocStatus}</strong>
                          {w.workspaceErrorCode ? ` (${w.workspaceErrorCode})` : ''}, member:{' '}
                          <strong>{w.memberDocStatus}</strong>
                          {w.memberRole ? ` [${w.memberRole}/${w.memberStatus || 'unknown'}]` : ''}
                          {w.memberErrorCode ? ` (${w.memberErrorCode})` : ''}. {w.note}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onCheckCloudState && (
              <button
                type="button"
                onClick={onCheckCloudState}
                disabled={diagnosticLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-400 dark:border-rose-700 bg-white/70 dark:bg-rose-950/50 px-3 min-h-[36px] text-[11px] font-medium hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer disabled:opacity-60"
              >
                {diagnosticLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                Check Cloud State
              </button>
            )}
            <button
              type="button"
              onClick={onStartMigration}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 min-h-[36px] text-[11px] font-medium text-white hover:bg-rose-600 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Retry Migration
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="px-2 min-h-[36px] text-[11px] underline underline-offset-2 opacity-80 hover:opacity-100 cursor-pointer"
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
