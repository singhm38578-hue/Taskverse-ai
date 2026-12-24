import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  History,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Stethoscope,
  Wrench,
  X,
  Plus,
  Search,
} from 'lucide-react';
import {
  DoctorRiskLevel,
  HumanMember,
  IncidentRecord,
  IncidentStatus,
  MonitoringSettings,
  PageRoute,
  ProviderHealthInfo,
  WorkflowDoctorState,
  WorkflowDraft,
  WorkspaceRole,
} from '../types';
import {
  EmptyState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  StatTile,
  cardClass,
  formatShortDate,
  formatTimeAgo,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

type DoctorTab =
  | 'overview'
  | 'failures'
  | 'incidents'
  | 'diagnostics'
  | 'repairs'
  | 'approvals'
  | 'recoveries'
  | 'health'
  | 'settings';

const TAB_ITEMS: { id: DoctorTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: Stethoscope },
  { id: 'failures', label: 'Failure Center', icon: AlertTriangle },
  { id: 'incidents', label: 'Incidents', icon: Search },
  { id: 'diagnostics', label: 'Diagnostics', icon: Activity },
  { id: 'repairs', label: 'Suggested Repairs', icon: Wrench },
  { id: 'approvals', label: 'Repair Approval', icon: ShieldCheck },
  { id: 'recoveries', label: 'Recovery History', icon: History },
  { id: 'health', label: 'Workflow Health', icon: Activity },
  { id: 'settings', label: 'Monitoring Settings', icon: Settings },
];

const INCIDENT_STATUSES: IncidentStatus[] = [
  'Open',
  'Investigating',
  'Awaiting Approval',
  'Recovering',
  'Resolved',
  'Closed',
];

function riskTone(level: DoctorRiskLevel): string {
  if (level === 'Critical') return 'text-rose-700 dark:text-rose-400';
  if (level === 'High') return 'text-amber-700 dark:text-amber-400';
  if (level === 'Medium') return 'text-violet-700 dark:text-violet-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

export function WorkflowDoctorPage({
  doctorState,
  workflows,
  members,
  actorRole,
  providerStatus,
  onScan,
  onDiagnose,
  onRequestApproval,
  onDecideApproval,
  onRollback,
  onRecover,
  onCancelRecovery,
  onCreateIncident,
  onUpdateIncident,
  onSaveSettings,
  onNavigate,
}: {
  doctorState: WorkflowDoctorState | null;
  workflows: WorkflowDraft[];
  members: HumanMember[];
  actorRole: WorkspaceRole;
  providerStatus: ProviderHealthInfo | null;
  onScan: () => Promise<void>;
  onDiagnose: (failureId: string, useAiAssist: boolean) => Promise<void>;
  onRequestApproval: (suggestionId: string) => Promise<void>;
  onDecideApproval: (
    approvalId: string,
    decision: 'Approved' | 'Rejected',
    comment: string,
    runControlledTest: boolean
  ) => Promise<string | null>;
  onRollback: (approvalId: string) => Promise<string | null>;
  onRecover: (failureId: string, recoveryType: 'safe_auto_retry' | 'manual_retry') => Promise<string | null>;
  onCancelRecovery: (attemptId: string) => Promise<void>;
  onCreateIncident: (data: {
    title: string;
    severity: DoctorRiskLevel;
    affectedWorkflowIds: string[];
    affectedWorkflowNames: string[];
    failureId?: string;
    assignedReviewer?: string;
    diagnosis: string;
  }) => Promise<void>;
  onUpdateIncident: (
    incidentId: string,
    patch: { status?: IncidentStatus; assignedReviewer?: string; resolutionNotes?: string; note?: string }
  ) => Promise<void>;
  onSaveSettings: (patch: Partial<MonitoringSettings>) => Promise<string | null>;
  onNavigate: (route: PageRoute) => void;
}) {
  const [tab, setTab] = useState<DoctorTab>('overview');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approvalComments, setApprovalComments] = useState<Record<string, string>>({});
  const [runTestOnApprove, setRunTestOnApprove] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState('');

  // Incident form state
  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<DoctorRiskLevel>('Medium');
  const [incWorkflowId, setIncWorkflowId] = useState('');
  const [incReviewer, setIncReviewer] = useState('');
  const [incDiagnosis, setIncDiagnosis] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [incNoteDraft, setIncNoteDraft] = useState('');

  // Settings local draft
  const [settingsDraft, setSettingsDraft] = useState<Partial<MonitoringSettings>>({});

  if (!doctorState) {
    return (
      <EmptyState
        title="Loading AI Workflow Doctor..."
        description="Reading real execution logs, failures, diagnostics, incidents, and health metrics from the server store."
      />
    );
  }

  const {
    workflow_failures: failures,
    workflow_diagnostics: diagnostics,
    repair_suggestions: suggestions,
    repair_approvals: approvals,
    recovery_attempts: recoveries,
    incidents,
    workflow_health_records: health,
    monitoring_settings: settings,
    doctor_notifications: doctorNotifs,
    doctor_audit_log: auditLog,
  } = doctorState;

  const pendingApprovals = approvals.filter((a) => a.status === 'Pending');
  const activeIncident: IncidentRecord | undefined =
    incidents.find((i) => i.id === selectedIncidentId) || incidents[0];

  const effectiveSettings = { ...settings, ...settingsDraft };

  const handleScanClick = async () => {
    setBusyId('scan');
    setErrorMsg('');
    try {
      await onScan();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Workflow Doctor"
        description="Monitor real workflow failures, inspect rule-based or optional AI diagnostics, approve before/after repairs, roll back snapshots, and track incidents."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onNavigate('workflows')} className={secondaryButtonClass()}>
              Workflow Dashboard
            </button>
            <button
              type="button"
              disabled={busyId === 'scan'}
              onClick={handleScanClick}
              className={primaryButtonClass()}
            >
              <RefreshCw className={`h-4 w-4 ${busyId === 'scan' ? 'animate-spin' : ''}`} />
              Scan Executions Now
            </button>
          </div>
        }
      />

      <NoticeStrip
        tone="info"
        title="Transparent Self-Healing Boundaries"
        message={`Storage: server JSON store (/data/workflows-store.json; Firebase declined). Diagnostics default to ₹0 rule-based analysis${
          providerStatus?.configured ? ` with optional ${providerStatus.model} assist` : ' (live AI unconfigured)'
        }. No unverified hypothesis is shown as confirmed, no workflow is silently modified, and irreversible/external actions are never auto-retried.`}
      />

      {errorMsg && <NoticeStrip tone="warning" title="Action Blocked" message={errorMsg} />}

      {/* 9-View Tab Rail */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-[#1E2942] pb-2 overflow-x-auto">
        {TAB_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const badge =
            item.id === 'failures'
              ? failures.filter((f) => f.recoveryStatus !== 'Recovered').length
              : item.id === 'approvals'
              ? pendingApprovals.length
              : item.id === 'incidents'
              ? incidents.filter((i) => i.status !== 'Resolved' && i.status !== 'Closed').length
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setErrorMsg('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#141E36]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
              {badge > 0 && (
                <span className={`font-mono tabular-nums ${active ? 'text-violet-100' : 'text-violet-700 dark:text-violet-300'}`}>
                  ({badge})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="System Health"
              value={health.systemHealthStatus}
              subtext={`${health.totalExecutions} real run(s) monitored`}
            />
            <StatTile
              label="Detected Failures"
              value={String(failures.length)}
              subtext={`${health.repeatedFailures} repeated node failure(s)`}
            />
            <StatTile
              label="Pending Repairs"
              value={String(pendingApprovals.length)}
              subtext="Awaiting Owner/Admin approval"
            />
            <StatTile
              label="Recovery Success Rate"
              value={health.recoverySuccessRate === null ? 'Not enough data' : `${health.recoverySuccessRate}%`}
              subtext={`${health.recoverySuccessCount}/${health.recoveryAttempts} recovery run(s)`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className={`${cardClass()} p-5 space-y-3`}>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Rule-Based Risk Warnings ({health.warnings.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Historical pattern alerts only — no machine-learning model is active.
              </p>
              {health.warnings.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  No recurring risk patterns detected from current execution history.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {health.warnings.slice(0, 5).map((w) => (
                    <div key={w.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {w.workflowName}
                        </span>
                        <span className={`text-xs font-semibold ${riskTone(w.severity)}`}>{w.severity}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{w.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className={`${cardClass()} p-5 space-y-3`}>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Doctor Notifications ({doctorNotifs.length})
              </h2>
              {doctorNotifs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  No critical failure, repair approval, or recovery notifications recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {doctorNotifs.slice(0, 6).map((n) => (
                    <div key={n.id} className="py-2.5">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{n.detail}</p>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">{formatTimeAgo(n.timestamp)}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* 2. FAILURE CENTER */}
      {tab === 'failures' && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Failure Center ({failures.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Detected strictly from real workflow executions and overdue approval nodes.
              </p>
            </div>
          </div>
          {failures.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No failures detected"
                description="Run workflows in Automation Studio or Workflow Dashboard; any real failed, blocked, or timed-out steps appear here automatically."
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {failures.map((f) => (
                <div key={f.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {f.workflowName} — {f.failedNodeLabel}
                      </div>
                      <MetaLine
                        items={[
                          f.errorCategory,
                          `Status: ${f.recoveryStatus}`,
                          f.isIrreversible ? 'Irreversible (retry locked)' : f.safeAutoRetryEligible ? 'Safe retry eligible' : 'Manual review',
                          formatTimeAgo(f.timestamp),
                        ]}
                      />
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{f.errorDetails}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === f.id}
                        onClick={async () => {
                          setBusyId(f.id);
                          await onDiagnose(f.id, false);
                          setBusyId(null);
                          setTab('diagnostics');
                        }}
                        className={secondaryButtonClass()}
                      >
                        Diagnose (Rules)
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `${f.id}-ai`}
                        onClick={async () => {
                          setBusyId(`${f.id}-ai`);
                          await onDiagnose(f.id, true);
                          setBusyId(null);
                          setTab('diagnostics');
                        }}
                        className={secondaryButtonClass()}
                      >
                        AI Diagnose
                      </button>
                      <button
                        type="button"
                        disabled={f.isIrreversible || !f.safeAutoRetryEligible}
                        onClick={async () => {
                          setErrorMsg('');
                          const err = await onRecover(f.id, 'safe_auto_retry');
                          if (err) setErrorMsg(err);
                          else setTab('recoveries');
                        }}
                        className={`${secondaryButtonClass()} disabled:opacity-40`}
                      >
                        Safe Retry
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIncTitle(`Failure: ${f.workflowName} (${f.failedNodeLabel})`);
                          setIncWorkflowId(f.workflowId);
                          setIncSeverity(f.isIrreversible ? 'High' : 'Medium');
                          setIncDiagnosis(f.errorDetails);
                          setTab('incidents');
                        }}
                        className={secondaryButtonClass()}
                      >
                        Create Incident
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. INCIDENTS */}
      {tab === 'incidents' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className={`${cardClass()} p-5 space-y-3`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Create Incident</h2>
            <input
              className={inputClass()}
              placeholder="Incident title"
              value={incTitle}
              onChange={(e) => setIncTitle(e.target.value)}
            />
            <select
              className={inputClass()}
              value={incSeverity}
              onChange={(e) => setIncSeverity(e.target.value as DoctorRiskLevel)}
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
            <select
              className={inputClass()}
              value={incWorkflowId}
              onChange={(e) => setIncWorkflowId(e.target.value)}
            >
              <option value="">Select affected workflow</option>
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              className={inputClass()}
              value={incReviewer}
              onChange={(e) => setIncReviewer(e.target.value)}
            >
              <option value="">Assign reviewer (optional)</option>
              {members.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
            <textarea
              className={inputClass()}
              rows={3}
              placeholder="Initial diagnosis summary"
              value={incDiagnosis}
              onChange={(e) => setIncDiagnosis(e.target.value)}
            />
            <button
              type="button"
              onClick={async () => {
                if (incTitle.trim().length < 3) {
                  setErrorMsg('Enter an incident title (at least 3 characters).');
                  return;
                }
                const wf = workflows.find((w) => w.id === incWorkflowId);
                await onCreateIncident({
                  title: incTitle.trim(),
                  severity: incSeverity,
                  affectedWorkflowIds: wf ? [wf.id] : [],
                  affectedWorkflowNames: wf ? [wf.name] : [],
                  assignedReviewer: incReviewer || undefined,
                  diagnosis: incDiagnosis.trim() || 'Under investigation.',
                });
                setIncTitle('');
                setIncDiagnosis('');
              }}
              className={`${primaryButtonClass()} w-full justify-center`}
            >
              <Plus className="h-4 w-4" />
              Create Incident
            </button>
          </section>

          <section className={`${cardClass()} p-5 lg:col-span-2 space-y-4`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Incidents ({incidents.length})
            </h2>
            {incidents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No incidents opened yet.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {incidents.map((inc) => (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => setSelectedIncidentId(inc.id)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        activeIncident?.id === inc.id
                          ? 'border-violet-500 bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300'
                          : 'border-slate-200 dark:border-[#2A3856] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {inc.title} · {inc.status}
                    </button>
                  ))}
                </div>

                {activeIncident && (
                  <div className="border-t border-slate-200 dark:border-[#1E2942] pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {activeIncident.title}
                        </h3>
                        <MetaLine
                          items={[
                            `Severity: ${activeIncident.severity}`,
                            `Reviewer: ${activeIncident.assignedReviewer || 'Unassigned'}`,
                            activeIncident.affectedWorkflowNames.join(', ') || 'No workflow linked',
                          ]}
                        />
                      </div>
                      <select
                        className="rounded-lg border border-slate-200 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        value={activeIncident.status}
                        onChange={(e) =>
                          onUpdateIncident(activeIncident.id, { status: e.target.value as IncidentStatus })
                        }
                      >
                        {INCIDENT_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{activeIncident.diagnosis}</p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        className={inputClass()}
                        placeholder="Add resolution note or investigation update"
                        value={incNoteDraft}
                        onChange={(e) => setIncNoteDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!incNoteDraft.trim()) return;
                          await onUpdateIncident(activeIncident.id, {
                            resolutionNotes: incNoteDraft.trim(),
                            note: incNoteDraft.trim(),
                          });
                          setIncNoteDraft('');
                        }}
                        className={secondaryButtonClass()}
                      >
                        Save Note
                      </button>
                    </div>
                    <div className="space-y-1.5 pt-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Resolution Timeline
                      </div>
                      {activeIncident.history.map((h, i) => (
                        <div key={i} className="text-xs text-slate-600 dark:text-slate-400">
                          <span className="font-medium text-slate-900 dark:text-slate-200">{h.action}</span> ·{' '}
                          {h.actor} ({h.role}) · {formatShortDate(h.timestamp)}
                          {h.note ? ` — ${h.note}` : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 4. DIAGNOSTIC REPORTS */}
      {tab === 'diagnostics' && (
        <section className={`${cardClass()} divide-y divide-slate-200 dark:divide-[#1E2942]`}>
          <div className="px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Diagnostic Reports ({diagnostics.length})
            </h2>
          </div>
          {diagnostics.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              Run "Diagnose (Rules)" or "AI Diagnose" on any record in the Failure Center to generate a report.
            </div>
          ) : (
            diagnostics.map((d) => (
              <div key={d.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {d.problemSummary}
                  </div>
                  <span className={`text-xs font-semibold ${riskTone(d.riskLevel)}`}>
                    {d.riskLevel} Risk · {d.confidence} Confidence
                  </span>
                </div>
                <MetaLine
                  items={[
                    `Engine: ${d.engine === 'ai_assisted' ? 'AI-Assisted' : 'Rule-Based (₹0)'}`,
                    d.verifiedCause ? 'Verified cause' : 'Unverified hypothesis',
                    formatTimeAgo(d.createdAt),
                  ]}
                />
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <strong>Probable root cause:</strong> {d.probableRootCause}
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <strong>Suggested solution:</strong> {d.suggestedSolution}
                </div>
                <ul className="list-disc pl-5 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                  {d.evidence.map((ev, i) => (
                    <li key={i}>{ev}</li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      )}

      {/* 5. SUGGESTED REPAIRS */}
      {tab === 'repairs' && (
        <section className={`${cardClass()} divide-y divide-slate-200 dark:divide-[#1E2942]`}>
          <div className="px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Suggested Repairs ({suggestions.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Proposed changes never modify workflows silently; submit patchable suggestions for Owner/Admin approval.
            </p>
          </div>
          {suggestions.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              No repair suggestions generated yet.
            </div>
          ) : (
            suggestions.map((s) => (
              <div key={s.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{s.title}</div>
                    <MetaLine items={[s.workflowName, `Risk: ${s.riskLevel}`, `Status: ${s.status}`]} />
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{s.description}</p>
                  </div>
                  {s.canAutoApplyPatch && s.status === 'Proposed' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onRequestApproval(s.id);
                        setTab('approvals');
                      }}
                      className={primaryButtonClass()}
                    >
                      Request Approval
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                  <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] overflow-x-auto text-slate-700 dark:text-slate-300">
                    Before:{'\n'}
                    {s.beforeSnapshot}
                  </pre>
                  <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] overflow-x-auto text-emerald-700 dark:text-emerald-300">
                    After:{'\n'}
                    {s.afterSnapshot}
                  </pre>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* 6. REPAIR APPROVAL */}
      {tab === 'approvals' && (
        <section className={`${cardClass()} divide-y divide-slate-200 dark:divide-[#1E2942]`}>
          <div className="px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Repair Approval Queue ({approvals.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Authorized roles (Owner / Admin) approve before/after changes. Original workflow versions are snapshotted for rollback.
            </p>
          </div>
          {approvals.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              No repair approval requests yet.
            </div>
          ) : (
            approvals.map((a) => (
              <div key={a.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{a.title}</div>
                    <MetaLine
                      items={[
                        a.workflowName,
                        `Risk: ${a.riskLevel}`,
                        `Status: ${a.status}`,
                        `Requested by ${a.requestedBy}`,
                      ]}
                    />
                  </div>
                  {a.rollbackAvailable && a.status === 'Approved' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const err = await onRollback(a.id);
                        if (err) setErrorMsg(err);
                      }}
                      className={secondaryButtonClass()}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Rollback to v{a.previousWorkflowVersion}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                  <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] overflow-x-auto">
                    {a.beforeSnapshot}
                  </pre>
                  <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] overflow-x-auto text-emerald-700 dark:text-emerald-300">
                    {a.afterSnapshot}
                  </pre>
                </div>

                {a.validationSummary && (
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Validation:</strong> {a.validationSummary}
                    {a.testRunStatus ? ` · Controlled test result: ${a.testRunStatus}` : ''}
                  </div>
                )}

                {a.status === 'Pending' && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <input
                      className={inputClass()}
                      placeholder="Reviewer comment (optional)"
                      value={approvalComments[a.id] || ''}
                      onChange={(e) =>
                        setApprovalComments((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                    />
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={runTestOnApprove[a.id] ?? true}
                        onChange={(e) =>
                          setRunTestOnApprove((prev) => ({ ...prev, [a.id]: e.target.checked }))
                        }
                      />
                      Run controlled test
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        const err = await onDecideApproval(
                          a.id,
                          'Approved',
                          approvalComments[a.id] || '',
                          runTestOnApprove[a.id] ?? true
                        );
                        if (err) setErrorMsg(err);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer shrink-0"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve & Apply
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        const err = await onDecideApproval(a.id, 'Rejected', approvalComments[a.id] || '', false);
                        if (err) setErrorMsg(err);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {/* 7. RECOVERY HISTORY */}
      {tab === 'recoveries' && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recovery History ({recoveries.length})
            </h2>
          </div>
          {recoveries.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              No recovery retries, verification tests, or rollbacks recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {recoveries.map((r) => (
                <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {r.workflowName} — {r.recoveryType}
                    </div>
                    <MetaLine
                      items={[
                        `Status: ${r.status}`,
                        `Attempt ${r.attemptNumber}/${r.maxRetries}`,
                        `Backoff: ${r.backoffMs}ms`,
                        formatTimeAgo(r.startedAt),
                      ]}
                    />
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{r.message}</div>
                  </div>
                  {r.status === 'Started' && (
                    <button
                      type="button"
                      onClick={() => onCancelRecovery(r.id)}
                      className={secondaryButtonClass()}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 8. WORKFLOW HEALTH */}
      {tab === 'health' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile label="Workflows Monitored" value={String(health.totalWorkflowsMonitored)} subtext="Active + Draft" />
            <StatTile label="Successful Runs" value={String(health.successfulExecutions)} subtext="Verified Completed" />
            <StatTile label="Failed / Blocked Runs" value={String(health.failedExecutions)} subtext="Real server executions" />
            <StatTile label="Open Incidents" value={String(health.openIncidents)} subtext={`${doctorState.workflow_snapshots_count} rollback snapshot(s)`} />
          </div>

          <section className={`${cardClass()} p-5 space-y-3`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Historical Failure Warnings ({health.warnings.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rule-based warnings derived from real execution logs — not machine-learning predictions.
            </p>
            {health.warnings.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Not enough failure patterns recorded to generate warnings.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {health.warnings.map((w) => (
                  <div key={w.id} className="py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {w.workflowName} · {w.pattern}
                      </span>
                      <span className={`text-xs font-semibold ${riskTone(w.severity)}`}>{w.severity}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{w.summary}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{w.disclaimer}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`${cardClass()} p-5 space-y-3`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Immutable Doctor Audit Log ({auditLog.length})
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942] max-h-80 overflow-y-auto">
              {auditLog.slice(0, 20).map((a) => (
                <div key={a.id} className="py-2 text-xs">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{a.action}</span> ·{' '}
                  <span className="text-slate-500">{a.actor} ({a.actorRole})</span> · {a.outcome} ·{' '}
                  <span className="font-mono text-slate-400">{formatTimeAgo(a.timestamp)}</span>
                  <div className="text-slate-500 dark:text-slate-400">{a.detail}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 9. MONITORING SETTINGS */}
      {tab === 'settings' && (
        <section className={`${cardClass()} p-6 space-y-5`}>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              System Monitoring Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Requires Owner or Admin role (current role: {actorRole}). Diagnostics used this hour:{' '}
              {settings.diagnosticsUsedThisHour}/{settings.maxDiagnosticsPerHour}.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={effectiveSettings.autoDetectEnabled}
                onChange={(e) => setSettingsDraft((p) => ({ ...p, autoDetectEnabled: e.target.checked }))}
              />
              Auto-detect failures when loading Doctor state
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={effectiveSettings.safeAutoRetryEnabled}
                onChange={(e) => setSettingsDraft((p) => ({ ...p, safeAutoRetryEnabled: e.target.checked }))}
              />
              Allow safe auto-retry (never retries irreversible/external actions)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={effectiveSettings.aiAssistedDiagnosticsAllowed}
                onChange={(e) => setSettingsDraft((p) => ({ ...p, aiAssistedDiagnosticsAllowed: e.target.checked }))}
              />
              Allow optional AI-assisted diagnostics (fallback to rule-based)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={effectiveSettings.notifyOnCriticalFailure}
                onChange={(e) => setSettingsDraft((p) => ({ ...p, notifyOnCriticalFailure: e.target.checked }))}
              />
              Notify on critical & repeated failures
            </label>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Max Auto Retries (0–3)</label>
              <input
                type="number"
                min={0}
                max={3}
                className={inputClass()}
                value={effectiveSettings.maxAutoRetries}
                onChange={(e) => setSettingsDraft((p) => ({ ...p, maxAutoRetries: Number(e.target.value) }))}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Base Backoff (ms)</label>
              <input
                type="number"
                min={250}
                max={15000}
                className={inputClass()}
                value={effectiveSettings.baseBackoffMs}
                onChange={(e) => setSettingsDraft((p) => ({ ...p, baseBackoffMs: Number(e.target.value) }))}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Max Diagnostics / Hour</label>
              <input
                type="number"
                min={5}
                max={100}
                className={inputClass()}
                value={effectiveSettings.maxDiagnosticsPerHour}
                onChange={(e) => setSettingsDraft((p) => ({ ...p, maxDiagnosticsPerHour: Number(e.target.value) }))}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                setErrorMsg('');
                const err = await onSaveSettings(settingsDraft);
                if (err) setErrorMsg(err);
                else setSettingsDraft({});
              }}
              className={primaryButtonClass()}
            >
              Save Monitoring Settings
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
