import { useState } from 'react';
import {
  Play,
  Pause,
  Power,
  Copy,
  Trash2,
  RotateCcw,
  XCircle,
  Check,
  X,
  Clock,
  ShieldCheck,
  KeyRound,
  Plus,
  PlugZap,
} from 'lucide-react';
import {
  ExecutionMode,
  PageRoute,
  WorkflowDraft,
  WorkflowEngineState,
  WorkflowExecutionRecord,
  WorkspaceRole,
} from '../types';
import { WORKFLOW_TEMPLATES } from '../data/workflowTemplates';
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
import { ViralShareCardButton } from '../components/ViralShareCardModal';

export function WorkflowsDashboardPage({
  workspaceId,
  engineState,
  actorRole,
  onOpenInBuilder,
  onUseTemplate,
  onToggleActive,
  onDuplicate,
  onDelete,
  onRunManual,
  onRetryExecution,
  onPauseExecution,
  onResumeExecution,
  onCancelExecution,
  onDecideApproval,
  onSaveSchedule,
  onRegisterSecretMeta,
  onNavigate,
}: {
  workspaceId: string;
  engineState: WorkflowEngineState | null;
  actorRole: WorkspaceRole;
  onOpenInBuilder: (workflowId: string) => void;
  onUseTemplate: (draft: WorkflowDraft) => Promise<void>;
  onToggleActive: (id: string, active: boolean) => Promise<string | null>;
  onDuplicate: (id: string) => Promise<WorkflowDraft | null>;
  onDelete: (id: string) => Promise<string | null>;
  onRunManual: (id: string, mode: ExecutionMode) => Promise<void>;
  onRetryExecution: (execId: string) => Promise<void>;
  onPauseExecution?: (execId: string) => Promise<void>;
  onResumeExecution?: (execId: string) => Promise<void>;
  onCancelExecution: (execId: string) => Promise<void>;
  onDecideApproval: (
    approvalId: string,
    decision: 'Approved' | 'Rejected' | 'Changes Requested',
    comment: string
  ) => Promise<string | null>;
  onSaveSchedule: (data: {
    workflowId: string;
    workflowName: string;
    frequency: 'once' | 'daily' | 'weekly';
    timeOfDay: string;
    timezone: string;
    status: 'Paused' | 'Manual Only';
  }) => Promise<void>;
  onRegisterSecretMeta: (name: string, scope: string) => Promise<string | null>;
  onNavigate: (route: PageRoute) => void;
}) {
  const [tab, setTab] = useState<'overview' | 'templates' | 'approvals' | 'schedules' | 'secrets'>('overview');
  const [selectedExecId, setSelectedExecId] = useState<string | null>(null);
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [secName, setSecName] = useState('');
  const [secScope, setSecScope] = useState('');

  if (!engineState) {
    return (
      <EmptyState
        title="Loading Workflow Engine..."
        description="Fetching persisted workflows, executions, schedules, and approvals from the server."
      />
    );
  }

  const {
    workflows,
    workflow_executions: executions,
    workflow_execution_steps: steps,
    workflow_approvals: approvals,
    workflow_schedules: schedules,
    workflow_events: events,
    workflow_secrets_metadata: secrets,
    quotas,
    schedulerInfo,
    integrations = [],
  } = engineState;

  const activeCount = workflows.filter((w) => w.status === 'Active').length;
  const draftCount = workflows.filter((w) => w.status === 'Draft' || w.status === 'Validated Draft').length;
  const successCount = executions.filter((e) => e.status === 'Completed').length;
  const failedCount = executions.filter((e) => e.status === 'Failed' || e.status === 'Blocked').length;
  const pendingApprovals = approvals.filter((a) => a.status === 'Pending');

  const activeExec: WorkflowExecutionRecord | undefined =
    executions.find((e) => e.id === selectedExecId) || executions[0];
  const activeSteps = activeExec
    ? steps.filter((s) => s.executionId === activeExec.id).sort((a, b) => a.orderIndex - b.orderIndex)
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflow Dashboard"
        description="Monitor active automations, persistent node-by-node executions, pending human approvals, schedules, templates, quotas, and secret metadata."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('automation')}
            className={primaryButtonClass()}
          >
            <Plus className="h-4 w-4" />
            Open Workflow Builder
          </button>
        }
      />

      {/* Primary KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <StatTile label="Total Workflows" value={workflows.length} subtext="Workspace automations" />
        <StatTile label="Active" value={activeCount} subtext={`Max ${quotas.maxActiveWorkflows} active`} tone="emerald" />
        <StatTile label="Drafts" value={draftCount} subtext="Not yet listening" />
        <StatTile label="Successful Runs" value={successCount} subtext="Completed runs" tone="emerald" />
        <StatTile
          label="Failed / Blocked"
          value={failedCount}
          subtext="Eligible for safe retry"
          tone={failedCount > 0 ? 'rose' : 'default'}
        />
        <StatTile
          label="Pending Approvals"
          value={pendingApprovals.length}
          subtext="Paused at human gate"
          tone={pendingApprovals.length > 0 ? 'amber' : 'default'}
        />
      </div>

      {/* Quotas & Honest Mode Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <NoticeStrip
          tone="info"
          title="Cost Control & Quotas"
          message={`Executions this hour: ${quotas.executionsThisHour}/${quotas.maxExecutionsPerHour} · Max retries: ${quotas.maxRetriesPerExecution}. Internal actions are free; Live Gemini AI nodes consume configured API quota.`}
        />
        <NoticeStrip
          tone="warning"
          title="Scheduler Mode"
          message={schedulerInfo.note}
        />
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-sm text-rose-900 dark:text-rose-100">
          {errorMsg}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C] w-fit max-w-full">
        {(
          [
            ['overview', 'Workflows & Executions'],
            ['approvals', `Approvals (${pendingApprovals.length})`],
            ['templates', `Templates (${WORKFLOW_TEMPLATES.length})`],
            ['schedules', `Schedules (${schedules.length})`],
            ['secrets', 'Integrations & Secrets'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === id
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Workspace Workflows ({workflows.length})
              </h2>
            </div>
            {workflows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No workflows yet"
                  description="Create one in Automation Studio or pick from the 8 templates tab."
                  actionLabel="Browse Templates"
                  onAction={() => setTab('templates')}
                />
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {workflows.map((wf) => (
                  <div key={wf.id} className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <button
                          type="button"
                          onClick={() => onOpenInBuilder(wf.id)}
                          className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-violet-700 dark:hover:text-violet-400 cursor-pointer"
                        >
                          {wf.name}
                        </button>
                        <span
                          className={`text-xs font-semibold ${
                            wf.status === 'Active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : wf.status === 'Paused'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {wf.status}
                        </span>
                      </div>
                      <div className="mt-1">
                        <MetaLine
                          items={[
                            `Trigger: ${wf.triggerType || 'manual'}`,
                            wf.executionStrategy === 'parallel' ? 'Parallel Waves' : 'Sequential',
                            `${wf.nodes.length} nodes`,
                            `v${wf.version || 1}`,
                            wf.lastRunAt ? `Last run ${formatTimeAgo(wf.lastRunAt)}` : 'Never run',
                          ]}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRunManual(wf.id, wf.executionMode || 'demo_simulated')}
                        className={primaryButtonClass()}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Run
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg('');
                          const err = await onToggleActive(wf.id, wf.status !== 'Active');
                          if (err) setErrorMsg(err);
                        }}
                        className={secondaryButtonClass()}
                      >
                        <Power className="h-3.5 w-3.5" />
                        {wf.status === 'Active' ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInBuilder(wf.id)}
                        className={secondaryButtonClass()}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${wf.name}`}
                        onClick={() => onDuplicate(wf.id)}
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${wf.name}`}
                        onClick={async () => {
                          const err = await onDelete(wf.id);
                          if (err) setErrorMsg(err);
                        }}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Persistent Execution Timeline + Node Step Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className={`lg:col-span-5 ${cardClass()} overflow-hidden`}>
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Persistent Executions ({executions.length})
                </h3>
              </div>
              {executions.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Run a workflow to record persistent execution state here.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942] max-h-[420px] overflow-y-auto">
                  {executions.map((exec) => (
                    <button
                      key={exec.id}
                      type="button"
                      onClick={() => setSelectedExecId(exec.id)}
                      className={`w-full text-left px-5 py-3.5 cursor-pointer ${
                        activeExec?.id === exec.id
                          ? 'bg-violet-600/10 dark:bg-violet-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-[#141E36]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {exec.workflowName}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ${
                            exec.status === 'Completed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : exec.status === 'Waiting Approval' || exec.status === 'Paused'
                              ? 'text-amber-700 dark:text-amber-400'
                              : exec.status === 'Failed' || exec.status === 'Blocked' || exec.status === 'Rejected'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {exec.status}
                        </span>
                      </div>
                      <div className="mt-1">
                        <MetaLine
                          items={[
                            exec.triggerEvent,
                            `${exec.durationMs}ms`,
                            `Retries: ${exec.retryCount}/${exec.maxRetries}`,
                            formatTimeAgo(exec.startedAt),
                          ]}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className={`lg:col-span-7 ${cardClass()} overflow-hidden`}>
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeExec ? `Execution Details — ${activeExec.workflowName}` : 'Execution Details'}
                </h3>
                {activeExec && (
                  <div className="flex items-center gap-2">
                    {(activeExec.status === 'Failed' || activeExec.status === 'Blocked') && (
                      <button
                        type="button"
                        onClick={() => onRetryExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Safe Retry
                      </button>
                    )}
                    {activeExec.status === 'Running' && onPauseExecution && (
                      <button
                        type="button"
                        onClick={() => onPauseExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 cursor-pointer"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </button>
                    )}
                    {activeExec.status === 'Paused' && onResumeExecution && (
                      <button
                        type="button"
                        onClick={() => onResumeExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </button>
                    )}
                    {(activeExec.status === 'Waiting Approval' || activeExec.status === 'Running' || activeExec.status === 'Paused') && (
                      <button
                        type="button"
                        onClick={() => onCancelExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!activeExec ? (
                <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Select an execution to inspect node statuses, inputs, outputs, and error logs.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {activeExec.errorMessage && (
                    <div className="px-5 py-3 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-100 space-y-1">
                      <div>
                        <strong>Failure Reason: </strong>
                        {activeExec.errorMessage}
                      </div>
                      {(activeExec.retryAfterAt || activeExec.nextRetryBackoffMs) && (
                        <div className="text-[11px] opacity-90">
                          <strong>Retry Backoff: </strong>
                          {activeExec.nextRetryBackoffMs
                            ? `${Math.round(activeExec.nextRetryBackoffMs / 1000)}s exponential delay`
                            : 'Configured'}
                          {activeExec.retryAfterAt
                            ? ` · Next safe retry after ${formatShortDate(activeExec.retryAfterAt)}`
                            : ''}
                        </div>
                      )}
                    </div>
                  )}
                  {activeSteps.map((s) => (
                    <div key={s.id} className="px-5 py-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.orderIndex}. {s.nodeLabel} · {s.nodeType}
                        </span>
                        <MetaLine
                          items={[
                            s.status,
                            s.costClass === 'internal_free'
                              ? 'Free internal'
                              : s.costClass === 'live_ai_metered'
                              ? 'Live AI'
                              : 'Simulated',
                            `${s.durationMs}ms`,
                            `Attempts: ${s.attempts}`,
                          ]}
                        />
                      </div>
                      {s.outputSnapshot && (
                        <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#090E1C] rounded-lg p-3">
                          {s.outputSnapshot}
                        </pre>
                      )}
                      {s.errorMessage && (
                        <p className="text-xs text-rose-700 dark:text-rose-400">{s.errorMessage}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {activeExec && (
                <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C]/60 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Share this workflow result as a PNG card
                  </span>
                  <ViralShareCardButton
                    compact
                    payload={{
                      kind: 'workflow',
                      title: activeExec.workflowName,
                      subtitle: `Status: ${activeExec.status} · Trigger: ${activeExec.triggerEvent} · ${activeExec.durationMs}ms`,
                      summary:
                        activeSteps.find((s) => s.outputSnapshot)?.outputSnapshot ||
                        `Completed ${activeSteps.filter((s) => s.status === 'Completed').length}/${activeSteps.length} workflow steps with ${activeExec.status} status.`,
                      highlights: activeSteps
                        .slice(0, 3)
                        .map((s) => `${s.nodeLabel}: ${s.status}`),
                      scoreLabel: activeExec.status,
                    }}
                  />
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* APPROVALS TAB */}
      {tab === 'approvals' && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Workflow Human Approvals ({approvals.length})
            </h2>
          </div>
          {approvals.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No workflow approval gates have paused yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {approvals.map((ap) => (
                <div key={ap.id} className="px-6 py-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ap.workflowName} — {ap.nodeLabel}
                      </div>
                      <MetaLine
                        items={[
                          `Reviewer role: ${ap.reviewerRole}`,
                          `Status: ${ap.status}`,
                          `Deadline: ${formatShortDate(ap.deadlineAt)}`,
                          `Requested ${formatTimeAgo(ap.requestedAt)}`,
                        ]}
                      />
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Acting as {actorRole}
                    </span>
                  </div>

                  {ap.status === 'Pending' || ap.status === 'Changes Requested' ? (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={approvalNotes[ap.id] || ''}
                        onChange={(e) =>
                          setApprovalNotes((prev) => ({ ...prev, [ap.id]: e.target.value }))
                        }
                        placeholder="Comment (required when rejecting or requesting changes)..."
                        className={inputClass()}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg('');
                            const err = await onDecideApproval(ap.id, 'Approved', approvalNotes[ap.id] || 'Approved.');
                            if (err) setErrorMsg(err);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve & Resume
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg('');
                            const err = await onDecideApproval(ap.id, 'Changes Requested', approvalNotes[ap.id] || '');
                            if (err) setErrorMsg(err);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Request Changes
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg('');
                            const err = await onDecideApproval(ap.id, 'Rejected', approvalNotes[ap.id] || '');
                            if (err) setErrorMsg(err);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject & Stop
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="pt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    {ap.history.map((h, i) => (
                      <div key={i}>
                        {h.decision} by {h.actor} ({h.role}) · {formatTimeAgo(h.timestamp)}
                        {h.comment ? ` — ${h.comment}` : ''}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TEMPLATES TAB */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {WORKFLOW_TEMPLATES.map((tpl) => (
            <article key={tpl.id} className={`${cardClass()} p-6 flex flex-col justify-between gap-4`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {tpl.name}
                  </h3>
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                    Template
                  </span>
                </div>
                <div className="mt-1">
                  <MetaLine items={[tpl.category, `Trigger: ${tpl.triggerType}`]} />
                </div>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tpl.description}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-200 dark:border-[#1E2942]">
                <button
                  type="button"
                  onClick={() => onUseTemplate(tpl.buildDraft(workspaceId))}
                  className={primaryButtonClass()}
                >
                  Use Template (Configure Draft)
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* SCHEDULES TAB */}
      {tab === 'schedules' && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center gap-2">
            <Clock className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Workflow Schedules ({schedules.length})
            </h2>
          </div>
          {schedules.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Add a Schedule node to a workflow (or use the Weekly Business Summary template) to calculate timezone-aware next run times.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {schedules.map((s) => (
                <div key={s.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {s.workflowName}
                    </div>
                    <MetaLine
                      items={[
                        `${s.frequency} at ${s.timeOfDay}`,
                        `TZ: ${s.timezone}`,
                        `Status: ${s.status}`,
                        s.nextRunAt ? `Next: ${formatShortDate(s.nextRunAt)} (manual only — no background cron)` : 'Paused',
                      ]}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const parent = workflows.find((w) => w.id === s.workflowId);
                        void onRunManual(s.workflowId, parent?.executionMode || 'demo_simulated');
                      }}
                      className={primaryButtonClass()}
                    >
                      Run Now
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveSchedule({
                          workflowId: s.workflowId,
                          workflowName: s.workflowName,
                          frequency: s.frequency,
                          timeOfDay: s.timeOfDay,
                          timezone: s.timezone,
                          status: s.status === 'Paused' ? 'Manual Only' : 'Paused',
                        })
                      }
                      className={secondaryButtonClass()}
                    >
                      {s.status === 'Paused' ? 'Resume' : 'Pause'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* INTEGRATIONS, SECRETS METADATA & EVENTS TAB */}
      {tab === 'secrets' && (
        <div className="space-y-6">
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PlugZap className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Integration Connectors ({integrations.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Open Integrations Center
              </button>
            </div>
            {integrations.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No external connectors reported by the server. External email/Slack/webhook actions remain blocked until authorized.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-slate-200 dark:bg-[#1E2942]">
                {integrations.map((conn) => (
                  <div key={conn.id} className="bg-white dark:bg-[#0D1426] px-5 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {conn.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {conn.category}{conn.requiresApprovalForWrite ? ' · Approval for writes' : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        conn.status === 'connected'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : conn.status === 'partial'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {conn.status === 'connected'
                        ? 'Connected'
                        : conn.status === 'partial'
                        ? 'Partial'
                        : conn.status === 'requires_credentials'
                        ? 'Needs Credentials'
                        : conn.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className={`${cardClass()} p-6 space-y-4`}>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Workflow Secrets Metadata (Values Never Exposed)
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {secrets.map((sec) => (
                <div key={sec.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {sec.name}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">{sec.scope}</div>
                  </div>
                  <span
                    className={`font-semibold shrink-0 ${
                      sec.configured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {sec.configured ? 'Configured (env)' : 'Missing'}
                  </span>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!secName.trim()) return;
                const err = await onRegisterSecretMeta(secName.trim(), secScope.trim());
                if (err) setErrorMsg(err);
                else {
                  setSecName('');
                  setSecScope('');
                }
              }}
              className="pt-3 border-t border-slate-200 dark:border-[#1E2942] space-y-2.5"
            >
              <input
                type="text"
                value={secName}
                onChange={(e) => setSecName(e.target.value)}
                placeholder="ENV_VAR_NAME (metadata only)"
                className={`${inputClass()} font-mono text-xs`}
              />
              <input
                type="text"
                value={secScope}
                onChange={(e) => setSecScope(e.target.value)}
                placeholder="Scope description"
                className={inputClass()}
              />
              <button type="submit" className={secondaryButtonClass()}>
                Track Secret Metadata
              </button>
            </form>
          </section>

          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Dispatched Workspace Events ({events.length})
              </h2>
            </div>
            {events.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Creating tasks, projects, or finishing AI runs records real events here.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942] max-h-[360px] overflow-y-auto">
                {events.map((ev) => (
                  <div key={ev.id} className="px-6 py-3.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {ev.summary}
                    </div>
                    <MetaLine
                      items={[
                        ev.eventType,
                        `${ev.matchedWorkflowIds.length} matched`,
                        ev.duplicateSkipped ? 'Duplicate skipped' : null,
                        formatTimeAgo(ev.timestamp),
                      ]}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
          </div>
        </div>
      )}
    </div>
  );
}
