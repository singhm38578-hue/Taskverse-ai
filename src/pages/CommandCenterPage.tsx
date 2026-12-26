import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Ban,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {
  AIAgent,
  CommandCenterDateRange,
  CommandCenterExportDataset,
  CommandCenterSnapshotView,
  ExecutionLog,
  ExecutionMode,
  PageRoute,
  Project,
  TaskItem,
  TaskStatus,
  WorkspaceRole,
} from '../types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  StatTile,
  cardClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

type CommandTab = 'overview' | 'monitoring' | 'analytics' | 'automations' | 'reports';

export interface CommandCenterTeamOption {
  id: string;
  name: string;
  workspaceId: string;
  agentIds?: string[];
}

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'No timed runs';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatRate(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(1)}%`;
}

function statusTone(status: string): string {
  const s = status.toLowerCase();
  if (s === 'completed' || s === 'approved' || s === 'success' || s === 'allowed' || s === 'active') {
    return 'text-emerald-700 dark:text-emerald-400';
  }
  if (s === 'failed' || s === 'rejected' || s === 'error') {
    return 'text-rose-700 dark:text-rose-400';
  }
  if (s === 'blocked' || s === 'paused' || s === 'waiting approval' || s === 'pending' || s === 'in review') {
    return 'text-amber-700 dark:text-amber-400';
  }
  if (s === 'running' || s === 'in progress') {
    return 'text-violet-700 dark:text-violet-400';
  }
  return 'text-slate-600 dark:text-slate-400';
}

export function CommandCenterPage({
  workspaceId,
  workspaceName,
  actorRole,
  isAuthenticated,
  getAuthHeaders,
  teams,
  agents,
  projects,
  tasks,
  executionLogs,
  defaultExecutionMode,
  onRunTask,
  onUpdateTaskStatus,
  onSelectAgent,
  onSelectProject,
  onSelectTask,
  onRefreshWorkflows,
  onNavigate,
  onNotify,
}: {
  workspaceId: string;
  workspaceName: string;
  actorRole: WorkspaceRole;
  isAuthenticated: boolean;
  getAuthHeaders: () => Promise<Record<string, string>> | Record<string, string>;
  teams: CommandCenterTeamOption[];
  agents: AIAgent[];
  projects: Project[];
  tasks: TaskItem[];
  executionLogs: ExecutionLog[];
  defaultExecutionMode: ExecutionMode;
  onRunTask: (taskId: string, mode: ExecutionMode) => Promise<boolean>;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => void;
  onSelectAgent: (agentId: string) => void;
  onSelectProject: (projectId: string) => void;
  onSelectTask: (taskId: string) => void;
  onRefreshWorkflows?: () => Promise<void> | void;
  onNavigate: (route: PageRoute) => void;
  onNotify: (type: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<CommandTab>('overview');
  const [dateRange, setDateRange] = useState<CommandCenterDateRange>('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [teamId, setTeamId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [agentId, setAgentId] = useState('');

  const [snapshot, setSnapshot] = useState<CommandCenterSnapshotView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [exportingDataset, setExportingDataset] = useState<CommandCenterExportDataset | null>(null);
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);
  const [expandedExecId, setExpandedExecId] = useState<string | null>(null);

  const buildPayload = useCallback(() => ({
    workspaceId,
    filters: {
      dateRange,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      teamId: teamId || undefined,
      projectId: projectId || undefined,
      agentId: agentId || undefined,
    },
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      workspaceId: t.workspaceId,
      agentIds: t.agentIds || [],
    })),
    agents: agents.map((a) => ({
      id: a.id,
      workspaceId: a.workspaceId,
      name: a.name,
      role: a.role,
      department: a.department,
      status: a.status,
      createdAt: a.createdAt,
    })),
    projects: projects.map((p) => ({
      id: p.id,
      workspaceId: p.workspaceId,
      name: p.name,
      status: p.status,
      agentIds: p.agentIds,
      updatedAt: p.updatedAt,
    })),
    tasks: tasks.map((t) => ({
      id: t.id,
      workspaceId: t.workspaceId,
      projectId: t.projectId,
      title: t.title,
      assigneeType: t.assigneeType,
      assigneeId: t.assigneeId,
      assigneeName: t.assigneeName,
      priority: t.priority,
      status: t.status,
      requiresHumanApproval: t.requiresHumanApproval,
      approvalGranted: t.approvalGranted,
      errorMessage: t.errorMessage,
      attempts: t.attempts,
      createdAt: t.createdAt,
      dueDate: t.dueDate,
    })),
    executionLogs: executionLogs.map((l) => ({
      id: l.id,
      workspaceId: l.workspaceId,
      taskId: l.taskId,
      taskTitle: l.taskTitle,
      agentId: l.agentId,
      agentName: l.agentName,
      status: l.status,
      provider: l.provider,
      model: l.model,
      isSimulated: l.isSimulated,
      message: l.message,
      errorDetail: l.errorDetail,
      latencyMs: l.latencyMs,
      timestamp: l.timestamp,
    })),
  }), [workspaceId, dateRange, startDate, endDate, teamId, projectId, agentId, teams, agents, projects, tasks, executionLogs]);

  const fetchOverview = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError('');
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/command-center/overview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(buildPayload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not load Command Center data.');
      }
      setSnapshot(data as CommandCenterSnapshotView);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Command Center service.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, getAuthHeaders, buildPayload]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const runWorkflowControl = async (
    action: 'pause' | 'resume' | 'cancel' | 'retry',
    execId: string
  ) => {
    const key = `${action}:${execId}`;
    setBusyActionKey(key);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/command-center/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          workspaceId,
          actorRole,
          action,
          targetId: execId,
          availableAgents: agents.map((a) => ({
            id: a.id,
            name: a.name,
            role: a.role,
            instructions: a.instructions,
            capabilities: a.capabilities,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('warning', data?.error || `Could not ${action} execution.`);
      } else {
        onNotify(
          'success',
          action === 'pause'
            ? 'Execution paused.'
            : action === 'cancel'
            ? 'Execution cancelled.'
            : `Execution ${action} completed (${data.execution?.status || 'updated'}).`
        );
        if (onRefreshWorkflows) await onRefreshWorkflows();
      }
      await fetchOverview();
    } catch {
      onNotify('warning', 'Server unreachable while sending control action.');
    } finally {
      setBusyActionKey(null);
    }
  };

  const recordTaskAudit = async (taskId: string, detail: string) => {
    try {
      const authHeaders = await getAuthHeaders();
      await fetch('/api/command-center/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          workspaceId,
          actorRole,
          action: 'record_task_action',
          targetId: taskId,
          detail,
        }),
      });
    } catch {
      // Non-fatal audit sync
    }
  };

  const handleRetryTask = async (taskId: string) => {
    setBusyActionKey(`retry-task:${taskId}`);
    try {
      await onRunTask(taskId, defaultExecutionMode);
      await recordTaskAudit(taskId, `Retried agent task via Command Center (${defaultExecutionMode}).`);
      await fetchOverview();
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleCancelTask = async (taskId: string) => {
    setBusyActionKey(`cancel-task:${taskId}`);
    try {
      onUpdateTaskStatus(taskId, 'Blocked');
      await recordTaskAudit(taskId, 'Marked task as Blocked/Cancelled via Command Center.');
      onNotify('info', 'Task cancelled and moved to Blocked.');
      await fetchOverview();
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleExportCsv = async (dataset: CommandCenterExportDataset) => {
    setExportingDataset(dataset);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/command-center/export-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          ...buildPayload(),
          dataset,
          actorRole,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onNotify('warning', data?.error || 'Could not export CSV report.');
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : `taskverse-${dataset}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', `Exported ${filename}.`);
      await fetchOverview();
    } catch {
      onNotify('warning', 'Failed to download CSV export.');
    } finally {
      setExportingDataset(null);
    }
  };

  const maxDailyCount = useMemo(() => {
    if (!snapshot) return 1;
    const peak = Math.max(
      1,
      ...snapshot.taskAnalytics.dailyActivity.map(
        (d) => d.tasksCompleted + d.tasksFailed + d.workflowRuns
      )
    );
    return peak;
  }, [snapshot]);

  const tabItems: { id: CommandTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'monitoring', label: 'Live Monitoring' },
    { id: 'analytics', label: 'Task & Agent Analytics' },
    { id: 'automations', label: 'Automations & Control' },
    { id: 'reports', label: 'Reports & Audit' },
  ];

  const resetFilters = () => {
    setDateRange('30d');
    setStartDate('');
    setEndDate('');
    setTeamId('');
    setProjectId('');
    setAgentId('');
  };

  if (!isAuthenticated) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="AI Workforce Command Center"
          description="Monitor and manage AI teams, tasks, automations, analytics, and authorized controls for your workspace."
        />
        <EmptyState
          title="Sign in to access Command Center"
          description="Command Center metrics, execution controls, audit logs, and CSV exports require an authenticated workspace member session."
          actionLabel="Sign in"
          onAction={() => onNavigate('auth')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Workforce Command Center"
        description={`Unified real-time snapshot for ${workspaceName}. All counts, rates, and controls read from stored workspace and server execution records.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingDataset === 'overview'}
              onClick={() => void handleExportCsv('overview')}
              className={secondaryButtonClass()}
            >
              {exportingDataset === 'overview' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Export CSV
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchOverview()}
              className={primaryButtonClass()}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Global Filter Bar */}
      <div className={`${cardClass()} p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end`}>
        <div>
          <label htmlFor="cc-range" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Date range
          </label>
          <select
            id="cc-range"
            value={dateRange}
            onChange={(e) => {
              setDateRange(e.target.value as CommandCenterDateRange);
              setStartDate('');
              setEndDate('');
            }}
            className={`${inputClass()} min-h-[40px]`}
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All recorded history</option>
          </select>
        </div>

        <div>
          <label htmlFor="cc-start" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            From date
          </label>
          <input
            id="cc-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={`${inputClass()} min-h-[40px]`}
          />
        </div>

        <div>
          <label htmlFor="cc-end" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            To date
          </label>
          <input
            id="cc-end"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={`${inputClass()} min-h-[40px]`}
          />
        </div>

        <div>
          <label htmlFor="cc-team" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            AI Team
          </label>
          <select
            id="cc-team"
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className={`${inputClass()} min-h-[40px]`}
          >
            <option value="">All teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="cc-project" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Project
          </label>
          <select
            id="cc-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={`${inputClass()} min-h-[40px]`}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="cc-agent" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Agent
          </label>
          <select
            id="cc-agent"
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            className={`${inputClass()} min-h-[40px]`}
          >
            <option value="">All agents</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        {(teamId || projectId || agentId || startDate || endDate || dateRange !== '30d') && (
          <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
            <button type="button" onClick={resetFilters} className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer">
              Reset all filters
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Command Center sections"
        className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full"
      >
        {tabItems.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <ErrorState title="Could not load Command Center" message={error} onRetry={() => void fetchOverview()} />
      )}

      {loading && !snapshot && <LoadingState label="Aggregating authorized workspace metrics…" />}

      {snapshot && (
        <>
          {/* TAB 1: Overview */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile label="Total AI Teams" value={snapshot.kpis.totalTeams} subtext="Configured workspace teams" />
                <StatTile
                  label="Active Agents"
                  value={snapshot.kpis.activeAgents}
                  subtext={`of ${snapshot.kpis.totalAgents} configured (no live presence)`}
                />
                <StatTile
                  label="Running Tasks"
                  value={snapshot.kpis.runningTasks}
                  subtext="Currently executing or in progress"
                  tone="violet"
                />
                <StatTile
                  label="Completed Tasks"
                  value={snapshot.kpis.completedTasks}
                  subtext={`Completion rate: ${formatRate(snapshot.taskAnalytics.completionRate)}`}
                  tone="emerald"
                />
                <StatTile
                  label="Failed Tasks"
                  value={snapshot.kpis.failedTasks}
                  subtext={`Failure rate: ${formatRate(snapshot.taskAnalytics.failureRate)}`}
                  tone={snapshot.kpis.failedTasks > 0 ? 'rose' : 'default'}
                />
                <StatTile
                  label="Pending Approvals"
                  value={snapshot.kpis.pendingApprovals}
                  subtext="Workflow & task reviews awaiting decision"
                  tone={snapshot.kpis.pendingApprovals > 0 ? 'amber' : 'default'}
                />
                <StatTile
                  label="Active Automations"
                  value={snapshot.kpis.activeAutomations}
                  subtext={`of ${snapshot.kpis.totalWorkflows} total workflows`}
                />
                <StatTile
                  label="Workflow Runs"
                  value={snapshot.automationAnalytics.totalRuns}
                  subtext={`${snapshot.automationAnalytics.successfulRuns} succeeded · ${snapshot.automationAnalytics.failedRuns} failed`}
                />
              </div>

              <NoticeStrip
                tone="info"
                title="Honest Telemetry Scope"
                message={`${snapshot.capabilities.presenceNote} Background cron scheduler is inactive — scheduled workflows calculate next run times for manual execution.`}
              />

              {/* Weekly Comparison */}
              <section className={`${cardClass()} p-5 space-y-3`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Historical Comparison ({snapshot.taskAnalytics.weeklyComparison.label})
                  </h2>
                  <MetaLine items={[`Updated ${formatDateTime(snapshot.generatedAt)}`]} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 border-t border-slate-200 dark:border-[#1E2942]">
                  <div className="pt-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Tasks Completed</div>
                    <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                      <span className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                        {snapshot.taskAnalytics.weeklyComparison.currentCompleted}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        vs {snapshot.taskAnalytics.weeklyComparison.previousCompleted} prior ({snapshot.taskAnalytics.weeklyComparison.completedDelta >= 0 ? '+' : ''}
                        {snapshot.taskAnalytics.weeklyComparison.completedDelta})
                      </span>
                    </div>
                  </div>
                  <div className="pt-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Tasks Failed</div>
                    <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                      <span className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                        {snapshot.taskAnalytics.weeklyComparison.currentFailed}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        vs {snapshot.taskAnalytics.weeklyComparison.previousFailed} prior
                      </span>
                    </div>
                  </div>
                  <div className="pt-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Workflow Executions</div>
                    <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                      <span className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                        {snapshot.taskAnalytics.weeklyComparison.currentWorkflowRuns}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        vs {snapshot.taskAnalytics.weeklyComparison.previousWorkflowRuns} prior ({snapshot.taskAnalytics.weeklyComparison.workflowRunsDelta >= 0 ? '+' : ''}
                        {snapshot.taskAnalytics.weeklyComparison.workflowRunsDelta})
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Daily Activity Chart + Pending Approvals */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <section className={`${cardClass()} xl:col-span-7 p-5 space-y-4`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Daily Activity
                    </h2>
                    <MetaLine items={['Completed tasks', 'Failed tasks', 'Workflow runs']} />
                  </div>
                  <div className="h-48 flex items-end gap-1.5 overflow-x-auto pb-1">
                    {snapshot.taskAnalytics.dailyActivity.map((day) => {
                      const total = day.tasksCompleted + day.tasksFailed + day.workflowRuns;
                      const heightPct = total > 0 ? Math.max(8, Math.round((total / maxDailyCount) * 100)) : 3;
                      return (
                        <div
                          key={day.date}
                          className="flex-1 min-w-[24px] flex flex-col items-center gap-1.5 h-full justify-end"
                          title={`${day.date}: ${day.tasksCompleted} completed, ${day.tasksFailed} failed, ${day.workflowRuns} workflow runs`}
                        >
                          <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {total > 0 ? total : ''}
                          </span>
                          <div
                            className={`w-full rounded-t-md transition-colors ${
                              day.tasksFailed > 0 || day.workflowFailed > 0
                                ? 'bg-amber-500/80 dark:bg-amber-400/80'
                                : total > 0
                                ? 'bg-violet-600/85 dark:bg-violet-500/85'
                                : 'bg-slate-200 dark:bg-[#1E2942]'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {day.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className={`${cardClass()} xl:col-span-5 p-5 space-y-4`}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Pending Approvals ({snapshot.monitoring.pendingApprovals.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('reviews')}
                      className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      Reviews
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {snapshot.monitoring.pendingApprovals.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                      No workflow or task approvals are waiting right now.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                      {snapshot.monitoring.pendingApprovals.slice(0, 6).map((item) => (
                        <div key={`${item.kind}-${item.id}`} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {item.title}
                            </div>
                            <MetaLine items={[item.kind, item.reviewerRole, formatDateTime(item.requestedAt)]} />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (item.kind === 'task') {
                                onSelectTask(item.id);
                                onNavigate('task-details');
                              } else {
                                onNavigate('workflows');
                              }
                            }}
                            className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline shrink-0 cursor-pointer"
                          >
                            Review
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Recent Activity Feed */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Recent Activity
                  </h2>
                  <MetaLine items={[`${snapshot.recentActivity.length} recorded events`]} />
                </div>
                {snapshot.recentActivity.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                    No activity recorded yet in this workspace. Run a task, workflow, or integration to populate this stream.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/70 dark:bg-[#090E1C] border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400 font-medium">
                          <th className="py-2.5 px-4">Time</th>
                          <th className="py-2.5 px-4">Source</th>
                          <th className="py-2.5 px-4">Item</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4">Actor</th>
                          <th className="py-2.5 px-4">Detail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                        {snapshot.recentActivity.slice(0, 15).map((ev) => (
                          <tr key={ev.id} className="hover:bg-slate-50/60 dark:hover:bg-[#131C33]/40">
                            <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-slate-500 dark:text-slate-400">
                              {formatDateTime(ev.timestamp)}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                              {ev.source.replace('_', ' ')}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-[200px] truncate">
                              {ev.title}
                            </td>
                            <td className={`py-2.5 px-4 font-semibold whitespace-nowrap ${statusTone(ev.status)}`}>
                              {ev.status}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                              {ev.actor}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-md truncate">
                              {ev.detail}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: Live Monitoring */}
          {activeTab === 'monitoring' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="AI Execution Queue"
                  value={snapshot.capabilities.aiQueueActive ? 'Active' : 'Idle'}
                  subtext={`${snapshot.capabilities.aiQueueWaiting} request${snapshot.capabilities.aiQueueWaiting === 1 ? '' : 's'} waiting`}
                  tone={snapshot.capabilities.aiQueueActive ? 'violet' : 'default'}
                />
                <StatTile
                  label="Executing Tasks"
                  value={snapshot.monitoring.currentlyExecutingTasks.length}
                  subtext="Status: Running or In Progress"
                />
                <StatTile
                  label="Queued Tasks"
                  value={snapshot.monitoring.queuedTasks.length}
                  subtext="Backlog, To Do, Pending, or Blocked"
                />
                <StatTile
                  label="Failed Executions"
                  value={snapshot.monitoring.failedExecutions.length}
                  subtext="Workflow & task failures in range"
                  tone={snapshot.monitoring.failedExecutions.length > 0 ? 'rose' : 'default'}
                />
              </div>

              <NoticeStrip
                tone="warning"
                title="Live Presence Status"
                message="Agents are never marked as online unless real heartbeat presence tracking is configured. Status below reflects configured availability or active task execution only."
              />

              {/* Executing Tasks */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Currently Executing Tasks
                  </h2>
                </div>
                {snapshot.monitoring.currentlyExecutingTasks.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                    No tasks are executing right now. Start an AI Manager plan or agent task to monitor progress here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {snapshot.monitoring.currentlyExecutingTasks.map((t) => (
                      <div key={t.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.title}</div>
                          <MetaLine items={[t.assigneeName, t.priority, t.status, formatDateTime(t.startedOrUpdatedAt)]} />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTask(t.id);
                              onNavigate('task-details');
                            }}
                            className={secondaryButtonClass()}
                          >
                            View Task
                          </button>
                          <button
                            type="button"
                            disabled={busyActionKey === `cancel-task:${t.id}`}
                            onClick={() => void handleCancelTask(t.id)}
                            className={secondaryButtonClass()}
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Failed Executions */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Failed Executions & Recovery
                  </h2>
                </div>
                {snapshot.monitoring.failedExecutions.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                    No failed workflow or task executions in the selected date range.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {snapshot.monitoring.failedExecutions.map((f) => (
                      <div key={`${f.kind}-${f.id}`} className="px-5 py-4 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{f.title}</span>
                            <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                              Failed {f.kind}
                            </span>
                          </div>
                          <MetaLine items={[f.actorOrAgent, formatDateTime(f.timestamp)]} />
                          <p className="text-xs text-rose-700 dark:text-rose-300 break-words">{f.errorMessage}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {f.canRetry && (
                            <button
                              type="button"
                              disabled={busyActionKey === `retry:${f.id}` || busyActionKey === `retry-task:${f.id}`}
                              onClick={() =>
                                f.kind === 'workflow'
                                  ? void runWorkflowControl('retry', f.id)
                                  : void handleRetryTask(f.id)
                              }
                              className={primaryButtonClass()}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Retry
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (f.kind === 'task') {
                                onSelectTask(f.id);
                                onNavigate('task-details');
                              } else {
                                setActiveTab('automations');
                              }
                            }}
                            className={secondaryButtonClass()}
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Queued Tasks */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Task Queue ({snapshot.monitoring.queuedTasks.length})
                  </h2>
                </div>
                {snapshot.monitoring.queuedTasks.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                    No queued or blocked tasks match your current filters.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/70 dark:bg-[#090E1C] border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400 font-medium">
                          <th className="py-2.5 px-4">Task</th>
                          <th className="py-2.5 px-4">Assignee</th>
                          <th className="py-2.5 px-4">Priority</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                        {snapshot.monitoring.queuedTasks.map((qt) => (
                          <tr key={qt.id}>
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                              {qt.title}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{qt.assigneeName}</td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{qt.priority}</td>
                            <td className={`py-2.5 px-4 font-semibold ${statusTone(qt.status)}`}>{qt.status}</td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTask(qt.id);
                                  onNavigate('task-details');
                                }}
                                className="text-violet-700 dark:text-violet-400 hover:underline font-medium cursor-pointer"
                              >
                                Open
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCancelTask(qt.id)}
                                className="text-slate-500 hover:text-rose-600 font-medium cursor-pointer"
                              >
                                Cancel
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: Task & Agent Analytics */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Task Completion Rate"
                  value={formatRate(snapshot.taskAnalytics.completionRate)}
                  subtext={`${snapshot.taskAnalytics.completedTasks} of ${snapshot.taskAnalytics.totalTasks} tasks`}
                  tone="emerald"
                />
                <StatTile
                  label="Task Failure Rate"
                  value={formatRate(snapshot.taskAnalytics.failureRate)}
                  subtext={`${snapshot.taskAnalytics.failedTasks} failed tasks`}
                  tone={snapshot.taskAnalytics.failedTasks > 0 ? 'rose' : 'default'}
                />
                <StatTile
                  label="Average Execution Time"
                  value={formatDuration(snapshot.taskAnalytics.avgExecutionMs)}
                  subtext={`From ${snapshot.taskAnalytics.timedRunsCount} timed runs`}
                />
                <StatTile
                  label="Pending / Queued"
                  value={snapshot.taskAnalytics.pendingTasks}
                  subtext="Not started, review, or blocked"
                />
              </div>

              {/* Tasks by Project */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Tasks by Project
                  </h2>
                </div>
                {snapshot.taskAnalytics.tasksByProject.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                    No tasks found in the selected date range and filters.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/70 dark:bg-[#090E1C] border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400 font-medium">
                          <th className="py-2.5 px-4">Project</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                          <th className="py-2.5 px-4 text-right">Completed</th>
                          <th className="py-2.5 px-4 text-right">Running</th>
                          <th className="py-2.5 px-4 text-right">Failed</th>
                          <th className="py-2.5 px-4 text-right">Pending</th>
                          <th className="py-2.5 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                        {snapshot.taskAnalytics.tasksByProject.map((row) => (
                          <tr key={row.projectId}>
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                              {row.projectName}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">{row.total}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {row.completed}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-violet-700 dark:text-violet-400">
                              {row.running}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                              {row.failed}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">{row.pending}</td>
                            <td className="py-2.5 px-4 text-right">
                              {row.projectId !== 'unassigned' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectProject(row.projectId);
                                    onNavigate('project-details');
                                  }}
                                  className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 hover:underline font-medium cursor-pointer"
                                >
                                  Open
                                  <ExternalLink className="h-3 w-3" />
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Agent Performance (NO unsupported performance scores!) */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Agent Performance & Error History
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Based strictly on stored task counts and recorded execution durations. No arbitrary scores are assigned.
                    </p>
                  </div>
                </div>
                {snapshot.agentPerformance.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                    No AI agents match the current filter.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {snapshot.agentPerformance.map((ap) => {
                      const expanded = expandedAgentId === ap.agentId;
                      return (
                        <div key={ap.agentId} className="p-4 space-y-3">
                          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {ap.name}
                                </span>
                                <span className="text-xs text-slate-500 dark:text-slate-400">{ap.role}</span>
                              </div>
                              <MetaLine
                                items={[
                                  ap.department,
                                  ap.presenceLabel,
                                  `Last run: ${ap.lastExecutionAt ? formatDateTime(ap.lastExecutionAt) : 'Never'}`,
                                ]}
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums shrink-0">
                              <div>
                                <span className="text-slate-500 dark:text-slate-400">Assigned: </span>
                                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {ap.assignedTasks}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500 dark:text-slate-400">Done: </span>
                                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                  {ap.completedTasks}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500 dark:text-slate-400">Failed: </span>
                                <span className="font-mono font-semibold text-rose-700 dark:text-rose-400">
                                  {ap.failedTasks}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500 dark:text-slate-400">Avg: </span>
                                <span className="font-mono text-slate-900 dark:text-slate-100">
                                  {formatDuration(ap.avgExecutionMs)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectAgent(ap.agentId);
                                  onNavigate('agent-details');
                                }}
                                className="text-violet-700 dark:text-violet-400 hover:underline font-medium cursor-pointer"
                              >
                                Profile
                              </button>
                              {ap.recentErrors.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedAgentId(expanded ? null : ap.agentId)}
                                  className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-medium cursor-pointer"
                                >
                                  Errors ({ap.recentErrors.length})
                                  {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                </button>
                              )}
                            </div>
                          </div>

                          {expanded && ap.recentErrors.length > 0 && (
                            <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 divide-y divide-rose-200 dark:divide-rose-900/40 text-xs">
                              {ap.recentErrors.map((err, idx) => (
                                <div key={`${ap.agentId}-err-${idx}`} className="px-3.5 py-2.5 space-y-0.5">
                                  <div className="font-medium text-rose-900 dark:text-rose-200">
                                    {err.taskTitle} · {formatDateTime(err.timestamp)}
                                  </div>
                                  <div className="text-rose-800 dark:text-rose-300 break-words">{err.message}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: Automations & Control */}
          {activeTab === 'automations' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Active Workflows"
                  value={snapshot.automationAnalytics.activeWorkflows}
                  subtext={`of ${snapshot.automationAnalytics.totalWorkflows} total`}
                />
                <StatTile
                  label="Successful Runs"
                  value={snapshot.automationAnalytics.successfulRuns}
                  subtext={`of ${snapshot.automationAnalytics.totalRuns} recorded runs`}
                  tone="emerald"
                />
                <StatTile
                  label="Failed Runs"
                  value={snapshot.automationAnalytics.failedRuns}
                  subtext={`${snapshot.automationAnalytics.totalRetries} retry attempts total`}
                  tone={snapshot.automationAnalytics.failedRuns > 0 ? 'rose' : 'default'}
                />
                <StatTile
                  label="Avg Duration"
                  value={formatDuration(snapshot.automationAnalytics.avgDurationMs)}
                  subtext={`Last run: ${formatDateTime(snapshot.automationAnalytics.lastExecutionAt)}`}
                />
              </div>

              <NoticeStrip
                tone="info"
                title="Scheduler Status"
                message={snapshot.capabilities.schedulerNote}
              />

              {/* Scheduled Workflows */}
              {snapshot.automationAnalytics.schedules.length > 0 && (
                <section className={`${cardClass()} overflow-hidden`}>
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Configured Schedules (Calculated Times — Manual Trigger)
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/70 dark:bg-[#090E1C] border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400 font-medium">
                          <th className="py-2.5 px-4">Workflow</th>
                          <th className="py-2.5 px-4">Frequency</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4">Timezone</th>
                          <th className="py-2.5 px-4">Last Run</th>
                          <th className="py-2.5 px-4">Calculated Next Run</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                        {snapshot.automationAnalytics.schedules.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                              {s.workflowName}
                            </td>
                            <td className="py-2.5 px-4">{s.frequency}</td>
                            <td className={`py-2.5 px-4 font-semibold ${statusTone(s.status)}`}>{s.status}</td>
                            <td className="py-2.5 px-4 font-mono">{s.timezone}</td>
                            <td className="py-2.5 px-4 font-mono tabular-nums">{formatDateTime(s.lastRunAt)}</td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {s.nextRunAt ? `${formatDateTime(s.nextRunAt)} (manual)` : 'Manual only'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Workflow Executions with Authorized Controls */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Workflow Execution History ({snapshot.automationAnalytics.executions.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('automation')}
                    className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    Open Automation Studio
                  </button>
                </div>
                {snapshot.automationAnalytics.executions.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                    No workflow executions recorded in this date range.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {snapshot.automationAnalytics.executions.map((ex) => {
                      const isExpanded = expandedExecId === ex.id;
                      return (
                        <div key={ex.id} className="p-4 space-y-3">
                          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {ex.workflowName}
                                </span>
                                <span className={`text-xs font-semibold ${statusTone(ex.status)}`}>{ex.status}</span>
                              </div>
                              <MetaLine
                                items={[
                                  ex.triggerEvent,
                                  ex.executionMode,
                                  `${ex.stepsCompleted}/${ex.stepsTotal} steps done`,
                                  `Retries: ${ex.retryCount}/${ex.maxRetries}`,
                                  formatDuration(ex.durationMs),
                                  formatDateTime(ex.startedAt),
                                ]}
                              />
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {ex.canPause && (
                                <button
                                  type="button"
                                  disabled={busyActionKey === `pause:${ex.id}`}
                                  onClick={() => void runWorkflowControl('pause', ex.id)}
                                  className={secondaryButtonClass()}
                                >
                                  <Pause className="h-3.5 w-3.5" />
                                  Pause
                                </button>
                              )}
                              {ex.canResume && (
                                <button
                                  type="button"
                                  disabled={busyActionKey === `resume:${ex.id}`}
                                  onClick={() => void runWorkflowControl('resume', ex.id)}
                                  className={primaryButtonClass()}
                                >
                                  <Play className="h-3.5 w-3.5" />
                                  Resume
                                </button>
                              )}
                              {ex.canRetry && (
                                <button
                                  type="button"
                                  disabled={busyActionKey === `retry:${ex.id}`}
                                  onClick={() => void runWorkflowControl('retry', ex.id)}
                                  className={primaryButtonClass()}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Retry
                                </button>
                              )}
                              {ex.canCancel && (
                                <button
                                  type="button"
                                  disabled={busyActionKey === `cancel:${ex.id}`}
                                  onClick={() => void runWorkflowControl('cancel', ex.id)}
                                  className={secondaryButtonClass()}
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Cancel
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setExpandedExecId(isExpanded ? null : ex.id)}
                                className={secondaryButtonClass()}
                              >
                                {isExpanded ? 'Hide Details' : 'Details'}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="rounded-lg border border-slate-200 dark:border-[#24324E] bg-slate-50 dark:bg-[#090E1C] p-3.5 text-xs space-y-1.5">
                              <div className="font-mono text-slate-600 dark:text-slate-300">
                                Execution ID: {ex.id} · Actor: {ex.actorName}
                              </div>
                              <div>
                                Steps: {ex.stepsTotal} total · {ex.stepsCompleted} completed · {ex.stepsFailed} failed
                              </div>
                              {ex.completedAt && (
                                <div>Completed at: {formatDateTime(ex.completedAt)}</div>
                              )}
                              {ex.errorMessage && (
                                <div className="text-rose-700 dark:text-rose-400 break-words">
                                  Error: {ex.errorMessage}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 5: Reports & Audit */}
          {activeTab === 'reports' && (
            <div className="space-y-6">
              <section className={`${cardClass()} p-6 space-y-4`}>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Authorized CSV Reports & Exports
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Exports reflect your current date range, team, project, and agent filters. Spreadsheet formula injection is automatically neutralized and every export is recorded in the audit log below.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {(
                    [
                      { id: 'overview', label: 'Overview KPIs CSV' },
                      { id: 'tasks', label: 'Tasks Report CSV' },
                      { id: 'workflows', label: 'Workflow Runs CSV' },
                      { id: 'agents', label: 'Agent Performance CSV' },
                      { id: 'audit', label: 'Audit Log CSV' },
                    ] as { id: CommandCenterExportDataset; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={exportingDataset === item.id}
                      onClick={() => void handleExportCsv(item.id)}
                      className={secondaryButtonClass()}
                    >
                      {exportingDataset === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {item.label}
                    </button>
                  ))}
                </div>
              </section>

              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Command Center Audit Log ({snapshot.auditLogs.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Persistent server record of pause, resume, cancel, retry, task controls, and CSV exports in this workspace.
                  </p>
                </div>
                {snapshot.auditLogs.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                    No control actions or report exports have been logged yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/70 dark:bg-[#090E1C] border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400 font-medium">
                          <th className="py-2.5 px-4">Time</th>
                          <th className="py-2.5 px-4">Actor</th>
                          <th className="py-2.5 px-4">Role</th>
                          <th className="py-2.5 px-4">Action</th>
                          <th className="py-2.5 px-4">Outcome</th>
                          <th className="py-2.5 px-4">Detail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                        {snapshot.auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-slate-500 dark:text-slate-400">
                              {formatDateTime(log.timestamp)}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {log.actorName}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                              {log.actorRole}
                            </td>
                            <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-600 dark:text-slate-300">
                              {log.action}
                            </td>
                            <td className={`py-2.5 px-4 font-semibold whitespace-nowrap ${statusTone(log.outcome)}`}>
                              {log.outcome}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-md break-words">
                              {log.detail}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
