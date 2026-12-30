import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  AIAgent,
  AIMetricsSnapshot,
  ExecutionLog,
  PageRoute,
  ProviderHealthInfo,
  TaskItem,
  UsageRecord,
  UserAccount,
  WorkflowExecutionRecord,
  Workspace,
} from '../types';
import {
  NoticeStrip,
  PageHeader,
  StatTile,
  cardClass,
  formatShortDate,
  secondaryButtonClass,
} from '../components/ui';

export function UsageCostPage({
  workspace,
  agents,
  tasks = [],
  executionLogs = [],
  workflowExecutions = [],
  usageRecords,
  providerStatus,
  user,
  getAuthHeaders,
  onNavigate,
}: {
  workspace: Workspace;
  agents: AIAgent[];
  tasks?: TaskItem[];
  executionLogs?: ExecutionLog[];
  workflowExecutions?: WorkflowExecutionRecord[];
  usageRecords: UsageRecord[];
  providerStatus: ProviderHealthInfo | null;
  user?: UserAccount | null;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onNavigate: (route: PageRoute) => void;
}) {
  const [metrics, setMetrics] = useState<AIMetricsSnapshot | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState('');

  const loadMetrics = useCallback(async () => {
    if (!user || !getAuthHeaders) {
      setMetrics(null);
      return;
    }
    setMetricsLoading(true);
    setMetricsError('');
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setMetrics(null);
        return;
      }
      const res = await fetch(
        `/api/ai/metrics?workspaceId=${encodeURIComponent(workspace.id)}`,
        { headers }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMetricsError(data?.error || 'Could not load server metrics.');
        return;
      }
      const data = (await res.json()) as AIMetricsSnapshot;
      setMetrics(data);
    } catch {
      setMetricsError('Server unreachable while fetching live AI metrics.');
    } finally {
      setMetricsLoading(false);
    }
  }, [workspace.id, user, getAuthHeaders]);

  useEffect(() => {
    void loadMetrics();
  }, [loadMetrics]);

  const liveRecords = usageRecords.filter((u) => !u.isSimulated);
  const simRecords = usageRecords.filter((u) => u.isSimulated);
  const localSuccess = liveRecords.filter((u) => u.outcome === 'success').length;
  const localFailed = liveRecords.filter((u) => u.outcome === 'error').length;
  const localRetries = liveRecords.reduce((s, r) => s + (r.retryCount || 0), 0);
  const local429 = liveRecords.filter(
    (r) => r.errorCode === 'RATE_LIMIT_WAIT' || r.errorCode === 'DAILY_QUOTA_EXHAUSTED' || r.errorCode === 'QUOTA_EXHAUSTED'
  ).length;

  const totalRequests = metrics?.totalRequests ?? liveRecords.length;
  const successfulRequests = metrics?.successfulRequests ?? localSuccess;
  const failedRequests = metrics?.failedRequests ?? localFailed;
  const rateLimitErrors = metrics?.rateLimitErrors ?? local429;
  const retryCount = metrics?.totalRetries ?? localRetries;
  const queueWaiting = metrics?.queueWaiting ?? providerStatus?.queueWaiting ?? 0;
  const modelName = metrics?.model ?? providerStatus?.model ?? 'gemini-3.5-flash-lite';
  const providerName = metrics?.provider ?? providerStatus?.provider ?? 'unconfigured';
  const totalInputTokens =
    metrics?.estimatedInputTokens ?? liveRecords.reduce((s, r) => s + r.estimatedInputTokens, 0);
  const totalOutputTokens =
    metrics?.estimatedOutputTokens ?? liveRecords.reduce((s, r) => s + r.estimatedOutputTokens, 0);

  // Workforce task & automation analytics derived from real workspace state
  const completedTasks = tasks.filter((t) => t.status === 'Completed' || t.status === 'Approved').length;
  const failedTasks = tasks.filter((t) => t.status === 'Failed' || t.status === 'Rejected').length;
  const inReviewTasks = tasks.filter((t) => t.status === 'In Review').length;
  const pendingTasks = tasks.filter((t) => t.status === 'Pending' || t.status === 'To Do' || t.status === 'Backlog' || t.status === 'Blocked').length;
  const terminalTasks = completedTasks + failedTasks;
  const taskSuccessRate = terminalTasks > 0 ? Math.round((completedTasks / terminalTasks) * 100) : null;

  const timedLogs = executionLogs.filter((l) => typeof l.latencyMs === 'number' && l.latencyMs > 0);
  const avgTaskLatencyMs =
    timedLogs.length > 0
      ? Math.round(timedLogs.reduce((sum, l) => sum + (l.latencyMs || 0), 0) / timedLogs.length)
      : null;

  const wfCompleted = workflowExecutions.filter((e) => e.status === 'Completed').length;
  const wfFailed = workflowExecutions.filter((e) => e.status === 'Failed' || e.status === 'Blocked').length;
  const wfPaused = workflowExecutions.filter((e) => e.status === 'Paused').length;
  const wfWaiting = workflowExecutions.filter((e) => e.status === 'Waiting Approval').length;
  const wfCancelled = workflowExecutions.filter((e) => e.status === 'Cancelled' || e.status === 'Rejected').length;

  const agentPerf = agents.map((agent) => {
    const aTasks = tasks.filter((t) => t.assigneeId === agent.id);
    const done = aTasks.filter((t) => t.status === 'Completed' || t.status === 'Approved' || t.status === 'In Review').length;
    const failed = aTasks.filter((t) => t.status === 'Failed').length;
    const aLogs = executionLogs.filter((l) => l.agentId === agent.id && typeof l.latencyMs === 'number' && l.latencyMs > 0);
    const avgMs = aLogs.length > 0 ? Math.round(aLogs.reduce((s, l) => s + (l.latencyMs || 0), 0) / aLogs.length) : null;
    return { id: agent.id, name: agent.name, role: agent.role, assigned: aTasks.length, done, failed, avgMs };
  }).filter((row) => row.assigned > 0 || row.avgMs !== null);

  const errorFeed = [
    ...tasks
      .filter((t) => t.status === 'Failed' && t.errorMessage)
      .map((t) => ({
        id: `task-${t.id}`,
        source: `Task: ${t.title}`,
        actor: t.assigneeName,
        message: t.errorMessage || 'Task execution failed.',
        timestamp: t.reassignedAt || t.createdAt,
        route: 'tasks' as PageRoute,
      })),
    ...workflowExecutions
      .filter((e) => (e.status === 'Failed' || e.status === 'Blocked') && e.errorMessage)
      .map((e) => ({
        id: `wf-${e.id}`,
        source: `Workflow: ${e.workflowName}`,
        actor: e.executionMode === 'live' ? 'Live Run' : 'Simulated',
        message: e.errorMessage || 'Workflow step failed.',
        timestamp: e.completedAt || e.startedAt,
        route: 'workflows' as PageRoute,
      })),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 12);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usage & Cost Dashboard"
        description="Monitor central AI Engine queue health, per-agent request counts, 429 rate limits, retries, and verified usage estimates."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadMetrics()}
              disabled={metricsLoading}
              className={secondaryButtonClass()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${metricsLoading ? 'animate-spin' : ''}`} />
              Refresh Queue
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className={secondaryButtonClass()}
            >
              API Key Settings
            </button>
          </div>
        }
      />

      <NoticeStrip
        tone="info"
        title="Billing & Cost Accuracy Notice"
        message={
          metrics?.costDisclaimer ||
          'Provider billing API data is not connected, so exact monetary cost (USD/INR) cannot be confirmed here. Do not assume ₹0 cost without checking your provider billing console.'
        }
      />

      {metricsError && (
        <NoticeStrip tone="warning" title="Metrics Fetch Error" message={metricsError} />
      )}

      {!user && (
        <NoticeStrip
          tone="info"
          title="Showing Local Session Records Only"
          message="Sign in to view authenticated server-side queue metrics, retry counts, and 429 rate-limit telemetry for your workspace."
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Total AI Requests"
          value={totalRequests}
          subtext={`${successfulRequests} ok · ${failedRequests} failed`}
          tone="violet"
        />
        <StatTile
          label="429 / Quota Errors"
          value={rateLimitErrors}
          subtext={
            metrics
              ? `${metrics.quotaExhaustedErrors} daily quota exhausted`
              : 'Track server rate-limit hits'
          }
          tone={rateLimitErrors > 0 ? 'amber' : 'default'}
        />
        <StatTile
          label="Retry Count"
          value={retryCount}
          subtext={`Max ${metrics?.maxRetries ?? providerStatus?.maxRetries ?? 2} retries / request`}
        />
        <StatTile
          label="Queue Waiting"
          value={queueWaiting}
          subtext={
            metrics?.queueActive || providerStatus?.queueActive
              ? `Processing sequentially (${metrics?.minDelayMs ?? providerStatus?.minDelayMs ?? 1500}ms spacing)`
              : `Idle · max queue ${metrics?.maxQueueLength ?? providerStatus?.maxQueueLength ?? 25}`
          }
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Provider & Model"
          value={providerName === 'gemini' ? 'AI Engine' : 'Unconfigured'}
          subtext={modelName}
        />
        <StatTile
          label="Est. Live Tokens"
          value={(totalInputTokens + totalOutputTokens).toLocaleString()}
          subtext={`${totalInputTokens.toLocaleString()} in · ${totalOutputTokens.toLocaleString()} out`}
        />
        <StatTile
          label="Estimated Cost"
          value="Unverified"
          subtext="Check Google Cloud / AI Studio billing"
        />
        <StatTile
          label="Simulated Demo Runs"
          value={simRecords.length}
          subtext="Local preview only (no live API call)"
        />
      </div>

      {/* Workforce Performance & Reliability */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Completed Tasks"
          value={completedTasks}
          subtext={`${inReviewTasks} in review · ${pendingTasks} pending`}
          tone="emerald"
        />
        <StatTile
          label="Failed Tasks"
          value={failedTasks}
          subtext={taskSuccessRate !== null ? `${taskSuccessRate}% success rate` : 'No finalized runs yet'}
          tone={failedTasks > 0 ? 'rose' : 'default'}
        />
        <StatTile
          label="Avg Execution Time"
          value={avgTaskLatencyMs !== null ? `${avgTaskLatencyMs}ms` : '—'}
          subtext={timedLogs.length > 0 ? `Across ${timedLogs.length} timed run(s)` : 'Run a task to measure latency'}
        />
        <StatTile
          label="Workflow Runs"
          value={workflowExecutions.length}
          subtext={`${wfCompleted} ok · ${wfFailed} failed · ${wfPaused} paused · ${wfWaiting} awaiting · ${wfCancelled} stopped`}
        />
      </div>

      {/* Agent Performance Table */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Agent Performance ({agentPerf.length})
          </h2>
          <button type="button" onClick={() => onNavigate('execution-logs')} className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer">
            Execution History
          </button>
        </div>
        {agentPerf.length === 0 ? (
          <div className="px-6 py-6 text-sm text-slate-500 dark:text-slate-400">
            Assign and execute tasks for your AI agents to populate performance metrics here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3">Agent</th>
                  <th className="px-6 py-3">Role</th>
                  <th className="px-6 py-3 text-right">Assigned</th>
                  <th className="px-6 py-3 text-right">Delivered</th>
                  <th className="px-6 py-3 text-right">Failed</th>
                  <th className="px-6 py-3 text-right">Avg Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
                {agentPerf.map((row) => (
                  <tr key={row.id}>
                    <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">{row.name}</td>
                    <td className="px-6 py-3">{row.role}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">{row.assigned}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{row.done}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">{row.failed}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">{row.avgMs !== null ? `${row.avgMs}ms` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Error Monitoring Feed */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Error Monitoring ({errorFeed.length})
          </h2>
          <button type="button" onClick={() => onNavigate('workflow-doctor')} className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer">
            Open Workflow Doctor
          </button>
        </div>
        {errorFeed.length === 0 ? (
          <div className="px-6 py-6 text-sm text-emerald-700 dark:text-emerald-400">
            No failed tasks or blocked workflow runs detected in this workspace.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {errorFeed.map((item) => (
              <div key={item.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                    {item.source} · <span className="font-normal text-slate-500 dark:text-slate-400">{item.actor}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">{item.message}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-xs">
                  <span className="font-mono text-slate-500">{formatShortDate(item.timestamp)}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.route)}
                    className="font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    Inspect
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Requests by Agent (Server-Tracked) */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Requests by Agent ({metrics?.byAgent.length || 0})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Limits: {metrics?.userRateLimitPerHour ?? providerStatus?.rateLimitPerHour ?? 25}/hr user ·{' '}
            {metrics?.workspaceRateLimitPerHour ?? providerStatus?.workspaceRateLimitPerHour ?? 60}/hr workspace
          </span>
        </div>
        {!metrics || metrics.byAgent.length === 0 ? (
          <div className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
            {user
              ? 'No live server-side AI requests recorded in this workspace session yet.'
              : 'Sign in to view server-verified per-agent usage breakdown.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3">Agent / Surface</th>
                  <th className="px-6 py-3 text-right">Total</th>
                  <th className="px-6 py-3 text-right">Success</th>
                  <th className="px-6 py-3 text-right">Failed</th>
                  <th className="px-6 py-3 text-right">429s</th>
                  <th className="px-6 py-3 text-right">Retries</th>
                  <th className="px-6 py-3 text-right">Est. Tokens</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
                {metrics.byAgent.map((row) => (
                  <tr key={row.agentName}>
                    <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {row.agentName}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">{row.total}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {row.success}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {row.failed}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {row.rateLimitErrors}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">{row.retries}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">
                      {row.estimatedTokens.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Usage Records Ledger */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Recent Server Requests ({metrics?.recentRequests.length ?? 0}) / Local Ledger ({usageRecords.length})
          </h2>
        </div>
        {metrics && metrics.recentRequests.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3">Agent / Op</th>
                  <th className="px-6 py-3">Model / Key</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Retries</th>
                  <th className="px-6 py-3 text-right">Queue Wait</th>
                  <th className="px-6 py-3 text-right">Latency</th>
                  <th className="px-6 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
                {metrics.recentRequests.slice(0, 25).map((rec) => (
                  <tr key={`${rec.requestId}-${rec.timestamp}`}>
                    <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {rec.agentName}
                      <span className="block text-[11px] font-normal text-slate-500">
                        {rec.operation.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-xs">
                      {rec.model} · {rec.keySource === 'byok' ? 'BYOK' : rec.keySource === 'platform' ? 'Server' : 'None'}
                    </td>
                    <td
                      className={`px-6 py-3 text-xs font-semibold ${
                        rec.status === 'success'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : rec.status === 'cancelled'
                          ? 'text-slate-500'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {rec.status}
                      {rec.errorCode ? ` (${rec.errorCode})` : ''}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">{rec.retryCount}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">{rec.queueWaitMs}ms</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">{rec.latencyMs}ms</td>
                    <td className="px-6 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                      {formatShortDate(rec.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : usageRecords.length === 0 ? (
          <div className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
            No AI planning or task execution usage recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3">Operation</th>
                  <th className="px-6 py-3">Provider / Model</th>
                  <th className="px-6 py-3">Outcome</th>
                  <th className="px-6 py-3 text-right">Est. Tokens</th>
                  <th className="px-6 py-3 text-right">Latency</th>
                  <th className="px-6 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
                {usageRecords.slice(0, 20).map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {rec.operation.replace(/_/g, ' ')}
                    </td>
                    <td className="px-6 py-3 text-xs">
                      {rec.isSimulated ? 'Simulated' : rec.provider} · {rec.model}
                    </td>
                    <td
                      className={`px-6 py-3 text-xs font-semibold ${
                        rec.outcome === 'success'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {rec.outcome}
                      {rec.errorCode ? ` (${rec.errorCode})` : ''}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">
                      {(rec.estimatedInputTokens + rec.estimatedOutputTokens).toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums">
                      {rec.latencyMs}ms
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                      {formatShortDate(rec.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Per-Agent Caps */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Agent Cost Control Caps
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-6 py-3">Agent</th>
                <th className="px-6 py-3">Role</th>
                <th className="px-6 py-3 text-right">Daily Limit</th>
                <th className="px-6 py-3 text-right">Monthly Credit Cap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
              {agents.map((agent) => (
                <tr key={agent.id}>
                  <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {agent.name}
                  </td>
                  <td className="px-6 py-3">{agent.role}</td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums">
                    {agent.dailyTaskLimit}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums">
                    {agent.monthlyCreditCap}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
