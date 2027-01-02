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
  ShieldAlert,
  KeyRound,
  Plus,
  PlugZap,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AIAgent,
  ExecutionMode,
  PageRoute,
  ProviderHealthInfo,
  WorkflowDraft,
  WorkflowEngineState,
  WorkflowExecutionRecord,
  WorkspaceRole,
} from '../types';
import { WORKFLOW_TEMPLATES } from '../data/workflowTemplates';
import {
  describeWorkflowFlow,
  getSensitiveWorkflowActions,
  toFriendlyError,
} from '../lib/uxCopy';
import { GuidedAutomationModal } from '../components/GuidedAutomationModal';
import { BusinessMarketingPanels } from '../components/BusinessMarketingPanels';
import {
  EmptyState,
  ErrorState,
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

const BEGINNER_TEMPLATE_IDS = new Set([
  'tpl-project-task-assignment',
  'tpl-customer-followup',
  'tpl-marketing-campaign',
  'tpl-weekly-summary',
]);

function statusTextClass(status: string): string {
  if (status === 'Active' || status === 'Completed') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'Running') return 'text-violet-700 dark:text-violet-400';
  if (status === 'Paused' || status === 'Waiting Approval') return 'text-amber-700 dark:text-amber-400';
  if (status === 'Failed' || status === 'Blocked' || status === 'Rejected') return 'text-rose-700 dark:text-rose-400';
  return 'text-slate-600 dark:text-slate-400';
}

export function WorkflowsDashboardPage({
  workspaceId,
  engineState,
  actorRole,
  agents = [],
  providerStatus = null,
  getAuthHeaders,
  onSaveWorkflow,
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
  agents?: AIAgent[];
  providerStatus?: ProviderHealthInfo | null;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onSaveWorkflow?: (wf: WorkflowDraft) => Promise<WorkflowDraft | null>;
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
  const [tab, setTab] = useState<'overview' | 'business' | 'marketing' | 'templates' | 'approvals' | 'schedules' | 'secrets'>('overview');
  const [selectedExecId, setSelectedExecId] = useState<string | null>(null);
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [errorState, setErrorState] = useState<{ summary: string; guidance: string } | null>(null);
  const [secName, setSecName] = useState('');
  const [secScope, setSecScope] = useState('');
  const [showGuidedModal, setShowGuidedModal] = useState(false);
  const [confirmRunWf, setConfirmRunWf] = useState<WorkflowDraft | null>(null);
  const [confirmDeleteWf, setConfirmDeleteWf] = useState<WorkflowDraft | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Draft' | 'Paused'>('All');

  const showFriendlyError = (raw: string | null | undefined) => {
    setErrorState(toFriendlyError(raw));
  };

  if (!engineState) {
    const starterList = WORKFLOW_TEMPLATES.filter((t) => BEGINNER_TEMPLATE_IDS.has(t.id));
    return (
      <div className="space-y-6">
        <PageHeader
          title="Automations"
          description="Build simple step-by-step automations, use ready-made templates, review results before running, and keep every action under your control."
          actions={
            <>
              <button
                type="button"
                onClick={() => (onSaveWorkflow ? setShowGuidedModal(true) : onNavigate('automation'))}
                className={`${primaryButtonClass()} min-h-[44px]`}
              >
                <Plus className="h-4 w-4" />
                Create Automation
              </button>
              <button
                type="button"
                onClick={() => onNavigate('automation')}
                className={`${secondaryButtonClass()} min-h-[44px]`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                Advanced Builder
              </button>
            </>
          }
        />
        <NoticeStrip
          tone="info"
          title="Sign in to sync saved automations"
          message="Your live saved automations, run history, and approvals load once you are signed in. You can still preview templates or open the guided creator below."
        />
        <section className={`${cardClass()} p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Social Media Automation Center</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Identify social profiles by URL, connect official OAuth accounts, generate AI captions, schedule with timezones, and approve before publishing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('social-command-center')}
            className={`${secondaryButtonClass()} shrink-0 min-h-[44px] whitespace-nowrap`}
          >
            <Share2 className="h-4 w-4" />
            Open Social Center
          </button>
        </section>
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Ready-Made Templates
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {starterList.map((tpl) => (
              <article key={tpl.id} className={`${cardClass()} p-4 sm:p-5 flex flex-col justify-between gap-3`}>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{tpl.category}</div>
                  <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{tpl.name}</h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{tpl.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onUseTemplate(tpl.buildDraft(workspaceId))}
                  className={`${secondaryButtonClass()} w-full min-h-[42px] text-xs`}
                >
                  Use Template
                </button>
              </article>
            ))}
          </div>
        </section>
        {showGuidedModal && onSaveWorkflow && (
          <GuidedAutomationModal
            workspaceId={workspaceId}
            agents={agents}
            providerStatus={providerStatus}
            getAuthHeaders={getAuthHeaders}
            onSaveWorkflow={onSaveWorkflow}
            onToggleActive={onToggleActive}
            onClose={() => setShowGuidedModal(false)}
            onCreated={() => setShowGuidedModal(false)}
          />
        )}
      </div>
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
  const runningCount = executions.filter((e) => e.status === 'Running').length;
  const successCount = executions.filter((e) => e.status === 'Completed').length;
  const failedCount = executions.filter((e) => e.status === 'Failed' || e.status === 'Blocked').length;
  const pendingApprovals = approvals.filter((a) => a.status === 'Pending');

  const visibleWorkflows = workflows.filter((w) => {
    if (statusFilter === 'All') return true;
    if (statusFilter === 'Draft') return w.status === 'Draft' || w.status === 'Validated Draft';
    return w.status === statusFilter;
  });

  const activeExec: WorkflowExecutionRecord | undefined =
    executions.find((e) => e.id === selectedExecId) || executions[0];
  const activeSteps = activeExec
    ? steps.filter((s) => s.executionId === activeExec.id).sort((a, b) => a.orderIndex - b.orderIndex)
    : [];

  const starterTemplates = WORKFLOW_TEMPLATES.filter((t) => BEGINNER_TEMPLATE_IDS.has(t.id));

  const requestRun = (wf: WorkflowDraft) => {
    const sensitive = getSensitiveWorkflowActions(wf.nodes);
    if (sensitive.length > 0) {
      setConfirmRunWf(wf);
      return;
    }
    void onRunManual(wf.id, wf.executionMode || 'demo_simulated');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automations"
        description="Build simple step-by-step automations, use ready-made templates, review results before running, and keep every action under your control."
        actions={
          <>
            <button
              type="button"
              onClick={() => (onSaveWorkflow ? setShowGuidedModal(true) : onNavigate('automation'))}
              className={`${primaryButtonClass()} min-h-[44px]`}
            >
              <Plus className="h-4 w-4" />
              Create Automation
            </button>
            <button
              type="button"
              onClick={() => onNavigate('automation')}
              className={`${secondaryButtonClass()} min-h-[44px]`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Advanced Builder
            </button>
          </>
        }
      />

      {/* Simple Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatTile label="Active" value={activeCount} subtext={`Max ${quotas.maxActiveWorkflows} active`} tone="emerald" />
        <StatTile label="Drafts" value={draftCount} subtext="Ready for review" />
        <StatTile
          label={runningCount > 0 ? 'Running / Completed' : 'Completed Runs'}
          value={runningCount > 0 ? `${runningCount} / ${successCount}` : successCount}
          subtext="Saved in history"
          tone={runningCount > 0 ? 'violet' : 'emerald'}
        />
        <StatTile
          label="Failed / Needs Action"
          value={failedCount + pendingApprovals.length}
          subtext={`${failedCount} failed · ${pendingApprovals.length} waiting approval`}
          tone={failedCount > 0 ? 'rose' : pendingApprovals.length > 0 ? 'amber' : 'default'}
        />
      </div>

      <section className={`${cardClass()} p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Social Media Automation Center</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Connect official OAuth accounts (Instagram, Facebook Pages, YouTube, LinkedIn, Pinterest, X), draft with AI, schedule posts by timezone, and publish with approval.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('social-command-center')}
          className={`${secondaryButtonClass()} shrink-0 min-h-[44px] whitespace-nowrap`}
        >
          <Share2 className="h-4 w-4" />
          Open Social Center
        </button>
      </section>

      {errorState && (
        <ErrorState
          title={errorState.summary}
          message={errorState.guidance}
          onRetry={() => setErrorState(null)}
          retryLabel="Dismiss"
        />
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C] overflow-x-auto max-w-full">
        {(
          [
            ['overview', 'My Automations'],
            ['business', 'Business & CRM'],
            ['marketing', 'Marketing'],
            ['templates', `Templates (${WORKFLOW_TEMPLATES.length})`],
            ['approvals', `Approvals (${pendingApprovals.length})`],
            ['schedules', `Schedules (${schedules.length})`],
            ['secrets', 'Connections'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-2 min-h-[40px] rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === id
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* BUSINESS & CRM TAB */}
      {tab === 'business' && (
        <BusinessMarketingPanels
          mode="business"
          workspaceId={workspaceId}
          actorRole={actorRole}
          getAuthHeaders={getAuthHeaders}
          onNavigate={onNavigate}
        />
      )}

      {/* MARKETING TAB */}
      {tab === 'marketing' && (
        <BusinessMarketingPanels
          mode="marketing"
          workspaceId={workspaceId}
          actorRole={actorRole}
          getAuthHeaders={getAuthHeaders}
          onNavigate={onNavigate}
        />
      )}

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Your Automations List */}
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Your Automations ({visibleWorkflows.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Acting as {actorRole} · Automations that send messages or change data always ask before running.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C] w-fit">
                {(['All', 'Active', 'Draft', 'Paused'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`px-2.5 py-1.5 min-h-[34px] rounded-md text-xs font-medium cursor-pointer ${
                      statusFilter === f
                        ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {visibleWorkflows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title={workflows.length === 0 ? 'No automations yet' : `No ${statusFilter.toLowerCase()} automations`}
                  description={
                    workflows.length === 0
                      ? 'Start from a ready-made template below or use the 4-step creator to build your first automation.'
                      : 'Switch filters or create a new automation.'
                  }
                  actionLabel="Create Automation"
                  onAction={() => (onSaveWorkflow ? setShowGuidedModal(true) : setTab('templates'))}
                />
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {visibleWorkflows.map((wf) => {
                  const summary = describeWorkflowFlow(wf);
                  const latestRun = executions.find((e) => e.workflowId === wf.id);
                  const displayStatus =
                    latestRun?.status === 'Running' ? 'Running' : wf.status;
                  return (
                    <div key={wf.id} className="px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => onOpenInBuilder(wf.id)}
                            className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-violet-700 dark:hover:text-violet-400 cursor-pointer text-left"
                          >
                            {wf.name}
                          </button>
                          <span className={`text-xs font-semibold ${statusTextClass(displayStatus)}`}>
                            {displayStatus}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {summary.triggerText} → {summary.actionSteps[0] || 'Record run'}
                          {summary.actionSteps.length > 1 ? ` (+${summary.actionSteps.length - 1} more)` : ''}
                        </p>
                        <MetaLine
                          items={[
                            latestRun ? `Last run: ${latestRun.status}` : 'Never run',
                            wf.lastRunAt ? formatTimeAgo(wf.lastRunAt) : null,
                            `${wf.nodes.length} steps`,
                          ]}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => requestRun(wf)}
                          className={`${primaryButtonClass()} min-h-[40px]`}
                        >
                          <Play className="h-3.5 w-3.5" />
                          Run
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorState(null);
                            const err = await onToggleActive(wf.id, wf.status !== 'Active');
                            if (err) showFriendlyError(err);
                          }}
                          className={`${secondaryButtonClass()} min-h-[40px]`}
                        >
                          <Power className="h-3.5 w-3.5" />
                          {wf.status === 'Active' ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInBuilder(wf.id)}
                          className={`${secondaryButtonClass()} min-h-[40px]`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          aria-label={`Duplicate ${wf.name}`}
                          onClick={() => void onDuplicate(wf.id)}
                          className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${wf.name}`}
                          onClick={() => setConfirmDeleteWf(wf)}
                          className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Quick-Start Templates right on the landing view */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Ready-Made Templates
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pick a starter workflow, review its steps, and activate when ready.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('templates')}
                className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                See all {WORKFLOW_TEMPLATES.length}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {starterTemplates.map((tpl) => (
                <article key={tpl.id} className={`${cardClass()} p-4 sm:p-5 flex flex-col justify-between gap-3`}>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {tpl.category}
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {tpl.name}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUseTemplate(tpl.buildDraft(workspaceId))}
                    className={`${secondaryButtonClass()} w-full min-h-[42px] text-xs`}
                  >
                    Use Template
                  </button>
                </article>
              ))}
            </div>
          </section>

          {/* Recent Runs & Step Details */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className={`lg:col-span-5 ${cardClass()} overflow-hidden`}>
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent Runs ({executions.length})
                </h3>
              </div>
              {executions.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Run an automation to see Completed, Running, or Failed history here.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942] max-h-[380px] overflow-y-auto">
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
                        <span className={`font-semibold shrink-0 ${statusTextClass(exec.status)}`}>
                          {exec.status}
                        </span>
                      </div>
                      <div className="mt-1">
                        <MetaLine
                          items={[
                            `${exec.durationMs}ms`,
                            exec.retryCount > 0 ? `Retry ${exec.retryCount}/${exec.maxRetries}` : null,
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
                  {activeExec ? `Run Details — ${activeExec.workflowName}` : 'Run Details'}
                </h3>
                {activeExec && (
                  <div className="flex flex-wrap items-center gap-2">
                    {(activeExec.status === 'Failed' || activeExec.status === 'Blocked') && (
                      <button
                        type="button"
                        onClick={() => onRetryExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 min-h-[36px] text-xs font-medium text-white hover:bg-violet-500 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </button>
                    )}
                    {activeExec.status === 'Running' && onPauseExecution && (
                      <button
                        type="button"
                        onClick={() => onPauseExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 px-3 py-1.5 min-h-[36px] text-xs font-medium text-amber-700 dark:text-amber-300 cursor-pointer"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </button>
                    )}
                    {activeExec.status === 'Paused' && onResumeExecution && (
                      <button
                        type="button"
                        onClick={() => onResumeExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 min-h-[36px] text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </button>
                    )}
                    {(activeExec.status === 'Waiting Approval' || activeExec.status === 'Running' || activeExec.status === 'Paused') && (
                      <button
                        type="button"
                        onClick={() => onCancelExecution(activeExec.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-1.5 min-h-[36px] text-xs font-medium text-rose-700 dark:text-rose-300 cursor-pointer"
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
                  Select a run on the left to inspect each step and outcome.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {activeExec.errorMessage && (() => {
                    const friendly = toFriendlyError(activeExec.errorMessage);
                    return (
                      <div className="px-5 py-3.5 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-100 space-y-1">
                        <div className="font-semibold">{friendly.summary}</div>
                        <div className="opacity-90">{friendly.guidance}</div>
                        {activeExec.retryAfterAt && (
                          <div className="opacity-75">
                            Next retry available after {formatShortDate(activeExec.retryAfterAt)}.
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {activeSteps.map((s) => (
                    <div key={s.id} className="px-5 py-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.orderIndex}. {s.nodeLabel}
                        </span>
                        <MetaLine
                          items={[
                            s.status,
                            `${s.durationMs}ms`,
                          ]}
                        />
                      </div>
                      {s.outputSnapshot && (
                        <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#090E1C] rounded-lg p-3">
                          {s.outputSnapshot}
                        </pre>
                      )}
                      {s.errorMessage && (
                        <p className="text-xs text-rose-700 dark:text-rose-400">
                          {toFriendlyError(s.errorMessage).summary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {activeExec && (
                <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C]/60 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Share this run summary as an image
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

          <NoticeStrip
            tone="info"
            title="Usage & Scheduler Note"
            message={`Runs this hour: ${quotas.executionsThisHour}/${quotas.maxExecutionsPerHour}. ${schedulerInfo.note}`}
          />
        </div>
      )}

      {/* APPROVALS TAB */}
      {tab === 'approvals' && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pending Approvals ({approvals.length})
            </h2>
          </div>
          {approvals.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No automations are waiting for your approval.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {approvals.map((ap) => (
                <div key={ap.id} className="px-5 sm:px-6 py-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ap.workflowName} — {ap.nodeLabel}
                      </div>
                      <MetaLine
                        items={[
                          `Reviewer: ${ap.reviewerRole}`,
                          ap.status,
                          `Due ${formatShortDate(ap.deadlineAt)}`,
                          formatTimeAgo(ap.requestedAt),
                        ]}
                      />
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Acting as {actorRole}
                    </span>
                  </div>

                  {(ap.status === 'Pending' || ap.status === 'Changes Requested') && (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={approvalNotes[ap.id] || ''}
                        onChange={(e) =>
                          setApprovalNotes((prev) => ({ ...prev, [ap.id]: e.target.value }))
                        }
                        placeholder="Add a note (required when rejecting or requesting changes)..."
                        className={inputClass()}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorState(null);
                            const err = await onDecideApproval(ap.id, 'Approved', approvalNotes[ap.id] || 'Approved.');
                            if (err) showFriendlyError(err);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 min-h-[40px] text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve &amp; Resume
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorState(null);
                            const err = await onDecideApproval(ap.id, 'Changes Requested', approvalNotes[ap.id] || '');
                            if (err) showFriendlyError(err);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 min-h-[40px] text-xs font-medium text-white hover:bg-amber-500 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Request Changes
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorState(null);
                            const err = await onDecideApproval(ap.id, 'Rejected', approvalNotes[ap.id] || '');
                            if (err) showFriendlyError(err);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 min-h-[40px] text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject &amp; Stop
                        </button>
                      </div>
                    </div>
                  )}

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
            <article key={tpl.id} className={`${cardClass()} p-5 sm:p-6 flex flex-col justify-between gap-4`}>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {tpl.category} · Trigger: {tpl.triggerType.replace(/_/g, ' ')}
                </div>
                <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {tpl.name}
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tpl.description}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-200 dark:border-[#1E2942]">
                <button
                  type="button"
                  onClick={() => onUseTemplate(tpl.buildDraft(workspaceId))}
                  className={`${primaryButtonClass()} min-h-[44px]`}
                >
                  Use Template
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* SCHEDULES TAB */}
      {tab === 'schedules' && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center gap-2">
            <Clock className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Schedules ({schedules.length})
            </h2>
          </div>
          {schedules.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No scheduled automations yet. Try the Weekly Business Summary template to set one up.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {schedules.map((s) => (
                <div key={s.id} className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {s.workflowName}
                    </div>
                    <MetaLine
                      items={[
                        `${s.frequency} at ${s.timeOfDay}`,
                        s.timezone,
                        s.status,
                        s.nextRunAt ? `Next: ${formatShortDate(s.nextRunAt)} (manual run until cron is connected)` : 'Paused',
                      ]}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const parent = workflows.find((w) => w.id === s.workflowId);
                        if (parent) requestRun(parent);
                        else void onRunManual(s.workflowId, 'demo_simulated');
                      }}
                      className={`${primaryButtonClass()} min-h-[40px]`}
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
                      className={`${secondaryButtonClass()} min-h-[40px]`}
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

      {/* CONNECTIONS / SECRETS TAB */}
      {tab === 'secrets' && (
        <div className="space-y-6">
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PlugZap className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Connected Services ({integrations.length})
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
                No external integrations connected yet. External email, Slack, and webhook steps remain safely blocked until authorized.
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
                        ? 'Needs Setup'
                        : conn.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className={`${cardClass()} p-5 sm:p-6 space-y-4`}>
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Required Key Names (values hidden)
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
                      {sec.configured ? 'Configured' : 'Not set'}
                    </span>
                  </div>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!secName.trim()) return;
                  const err = await onRegisterSecretMeta(secName.trim(), secScope.trim());
                  if (err) showFriendlyError(err);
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
                  placeholder="KEY_NAME (label only, never paste secret values)"
                  className={`${inputClass()} font-mono text-xs`}
                />
                <input
                  type="text"
                  value={secScope}
                  onChange={(e) => setSecScope(e.target.value)}
                  placeholder="What is this key used for?"
                  className={inputClass()}
                />
                <button type="submit" className={`${secondaryButtonClass()} min-h-[40px]`}>
                  Save Key Label
                </button>
              </form>
            </section>

            <section className={`${cardClass()} overflow-hidden`}>
              <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recent Events ({events.length})
                </h2>
              </div>
              {events.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Creating tasks, projects, or finishing AI runs records events here.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942] max-h-[360px] overflow-y-auto">
                  {events.map((ev) => (
                    <div key={ev.id} className="px-5 sm:px-6 py-3.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {ev.summary}
                      </div>
                      <MetaLine
                        items={[
                          ev.eventType.replace(/_/g, ' '),
                          `${ev.matchedWorkflowIds.length} matched`,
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

      {/* Guided 4-Step Automation Creator */}
      {showGuidedModal && onSaveWorkflow && (
        <GuidedAutomationModal
          workspaceId={workspaceId}
          agents={agents}
          providerStatus={providerStatus}
          getAuthHeaders={getAuthHeaders}
          onSaveWorkflow={onSaveWorkflow}
          onToggleActive={onToggleActive}
          onClose={() => setShowGuidedModal(false)}
          onCreated={() => {
            setShowGuidedModal(false);
            setStatusFilter('All');
            setTab('overview');
          }}
        />
      )}

      {/* Confirmation Modal Before Running Sensitive Automations */}
      {confirmRunWf && (() => {
        const sensitive = getSensitiveWorkflowActions(confirmRunWf.nodes);
        const summary = describeWorkflowFlow(confirmRunWf);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-run-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-6 space-y-4 shadow-xl">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h2 id="confirm-run-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Confirm before running
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    <strong>{confirmRunWf.name}</strong> will perform these actions:
                  </p>
                </div>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 border-y border-slate-200 dark:border-[#1E2942] py-3">
                {sensitive.map((w, i) => (
                  <li key={i}>
                    • <strong>{w.nodeLabel}:</strong> {w.reason}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Expected result: {summary.expectedResult}
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmRunWf(null)}
                  className={`${secondaryButtonClass()} min-h-[42px]`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const wf = confirmRunWf;
                    setConfirmRunWf(null);
                    void onRunManual(wf.id, wf.executionMode || 'demo_simulated');
                  }}
                  className={`${primaryButtonClass()} min-h-[42px]`}
                >
                  <Play className="h-3.5 w-3.5" />
                  Confirm &amp; Run
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirmation Modal Before Deleting */}
      {confirmDeleteWf && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-del-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-6 space-y-4 shadow-xl">
            <h2 id="confirm-del-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Delete "{confirmDeleteWf.name}"?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              This removes the automation from this workspace. Past run logs stay in history.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteWf(null)}
                className={`${secondaryButtonClass()} min-h-[42px]`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const wf = confirmDeleteWf;
                  setConfirmDeleteWf(null);
                  const err = await onDelete(wf.id);
                  if (err) showFriendlyError(err);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 min-h-[42px] text-sm font-medium text-white hover:bg-rose-500 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
