import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BrainCircuit,
  Briefcase,
  Compass,
  GitBranch,
  MessageSquare,
  Mic,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  AIAgent,
  ExecutionLog,
  HumanMember,
  PageRoute,
  Project,
  ProviderHealthInfo,
  TaskItem,
  TaskStatus,
  UsageRecord,
  WorkflowExecutionRecord,
  Workspace,
} from '../types';
import {
  MetaLine,
  NoticeStrip,
  PageHeader,
  StatTile,
  cardClass,
  formatTimeAgo,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

export function DashboardPage({
  workspace,
  agents,
  members,
  projects,
  tasks,
  executionLogs,
  usageRecords,
  providerStatus,
  unreadNotifications,
  aiTeamsCount = 0,
  workflowExecutions = [],
  onNavigate,
  onSelectAgent,
  onSelectTask,
  onQuickVoiceCommand,
  onStartRoast,
  onStartOnboarding,
  workflowStats,
}: {
  workspace: Workspace;
  agents: AIAgent[];
  members: HumanMember[];
  projects: Project[];
  tasks: TaskItem[];
  executionLogs: ExecutionLog[];
  usageRecords: UsageRecord[];
  providerStatus: ProviderHealthInfo | null;
  unreadNotifications: number;
  aiTeamsCount?: number;
  workflowExecutions?: WorkflowExecutionRecord[];
  onNavigate: (route: PageRoute) => void;
  onSelectAgent: (id: string) => void;
  onSelectTask: (id: string) => void;
  onQuickVoiceCommand?: () => void;
  onStartRoast?: () => void;
  onStartOnboarding?: () => void;
  workflowStats?: { total: number; active: number; pendingApprovals: number };
}) {
  const [taskFilter, setTaskFilter] = useState<'All' | 'Pending' | 'In Review' | 'Completed' | 'Failed'>('All');

  const runningTasks = tasks.filter((t) => t.status === 'Running' || t.status === 'In Progress').length;
  const pendingTasks = tasks.filter((t) =>
    t.status === 'Pending' || t.status === 'To Do' || t.status === 'Backlog' || t.status === 'In Progress' || t.status === 'Running'
  ).length;
  const inReviewTasks = tasks.filter(
    (t) => t.status === 'In Review' || t.status === 'Changes Requested'
  ).length;
  const totalPendingApprovals = inReviewTasks + (workflowStats?.pendingApprovals ?? 0);
  const completedTasks = tasks.filter((t) => t.status === 'Completed' || t.status === 'Approved').length;
  const failedTasks = tasks.filter(
    (t) => t.status === 'Failed' || t.status === 'Blocked' || t.status === 'Rejected'
  ).length;
  const activeAgents = agents.filter((a) => a.status === 'Ready' || a.status === 'Blueprint').length;
  const activeProjects = projects.filter((p) => p.status === 'Active' || p.status === 'Planning').length;

  const pausedWorkflowRuns = workflowExecutions.filter((w) => w.status === 'Paused').length;
  const runningWorkflowRuns = workflowExecutions.filter((w) => w.status === 'Running').length;
  const failedWorkflowRuns = workflowExecutions.filter((w) => w.status === 'Failed' || w.status === 'Blocked').length;

  const liveRuns = usageRecords.filter((u) => !u.isSimulated).length;
  const simRuns = usageRecords.filter((u) => u.isSimulated).length;
  const totalTokens = usageRecords.reduce(
    (sum, u) => sum + u.estimatedInputTokens + u.estimatedOutputTokens,
    0
  );

  const recentActivity = useMemo(() => {
    const taskItems = executionLogs.map((log) => ({
      id: `task-${log.id}`,
      title: log.taskTitle,
      source: 'Task' as const,
      actor: log.agentName,
      status: log.status,
      mode: log.isSimulated ? 'Simulated' : log.provider,
      timestamp: log.timestamp,
      route: 'execution-logs' as PageRoute,
    }));
    const wfItems = workflowExecutions.map((run) => ({
      id: `wf-${run.id}`,
      title: run.workflowName,
      source: 'Automation' as const,
      actor: run.executionStrategy === 'parallel' ? 'Parallel Waves' : 'Sequential',
      status: run.status,
      mode: run.executionMode === 'demo_simulated' ? 'Simulated' : 'Live AI',
      timestamp: run.startedAt,
      route: 'workflows' as PageRoute,
    }));
    return [...taskItems, ...wfItems]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 6);
  }, [executionLogs, workflowExecutions]);

  const visibleTasks = tasks.filter((t) => {
    if (taskFilter === 'All') return true;
    if (taskFilter === 'Pending') {
      return (
        t.status === 'Pending' ||
        t.status === 'To Do' ||
        t.status === 'Backlog' ||
        t.status === 'In Progress' ||
        t.status === 'Running'
      );
    }
    if (taskFilter === 'In Review') {
      return t.status === 'In Review' || t.status === 'Changes Requested';
    }
    if (taskFilter === 'Completed') return t.status === 'Completed' || t.status === 'Approved';
    if (taskFilter === 'Failed') {
      return t.status === 'Failed' || t.status === 'Blocked' || t.status === 'Rejected';
    }
    return t.status === (taskFilter as TaskStatus);
  });

  const workloadRows = useMemo(() => {
    const map = new Map<string, { name: string; type: 'Human' | 'AI'; open: number; done: number }>();
    members.forEach((m) => {
      map.set(`human:${m.id}`, { name: m.name, type: 'Human', open: 0, done: 0 });
    });
    agents.forEach((a) => {
      map.set(`agent:${a.id}`, { name: a.name, type: 'AI', open: 0, done: 0 });
    });
    tasks.forEach((t) => {
      const key = `${t.assigneeType}:${t.assigneeId}`;
      const row = map.get(key) || {
        name: t.assigneeName,
        type: t.assigneeType === 'human' ? 'Human' : 'AI',
        open: 0,
        done: 0,
      };
      if (t.status === 'Completed' || t.status === 'Approved') {
        row.done += 1;
      } else {
        row.open += 1;
      }
      map.set(key, row);
    });
    return Array.from(map.values())
      .filter((r) => r.open > 0 || r.done > 0)
      .sort((a, b) => b.open - a.open || b.done - a.done)
      .slice(0, 8);
  }, [members, agents, tasks]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collaboration & Execution Dashboard"
        description={`Unified Phase 3 command center for ${workspace.name}. Track human teammates, AI agents, projects, review queues, and execution activity.`}
        actions={
          <>
            <button
              type="button"
              onClick={() => (onStartRoast ? onStartRoast() : onNavigate('meeting-room'))}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-rose-600 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white hover:from-orange-400 hover:to-rose-500 transition-all whitespace-nowrap cursor-pointer"
            >
              <span aria-hidden="true">🔥</span>
              Roast My Business Idea
            </button>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className={secondaryButtonClass()}
            >
              <Briefcase className="h-4 w-4" />
              Projects
            </button>
            <button
              type="button"
              onClick={() => onNavigate('team-builder')}
              className={secondaryButtonClass()}
            >
              <Sparkles className="h-4 w-4" />
              Build My AI Team
            </button>
            <button
              type="button"
              onClick={() => (onQuickVoiceCommand ? onQuickVoiceCommand() : onNavigate('voice-command'))}
              className={secondaryButtonClass()}
              aria-label="Open Voice Command Center with microphone"
            >
              <Mic className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              Voice Command
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai-manager')}
              className={primaryButtonClass()}
            >
              <BrainCircuit className="h-4 w-4" />
              AI Manager
            </button>
          </>
        }
      />

      {providerStatus?.configured ? (
        <NoticeStrip
          tone="info"
          title={`Live AI Engine Connected (${providerStatus.model})`}
          message="Server-side Gemini execution is active with timeout, rate-limit, and human approval safeguards."
        />
      ) : (
        <NoticeStrip
          tone="warning"
          title="AI Provider Not Configured"
          message="No live GEMINI_API_KEY detected on server. Simulated Demo Mode remains available inside AI Manager and Task Details, clearly labeled as simulated."
        />
      )}

      {/* Quick Actions Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('team-builder')}
          className={secondaryButtonClass()}
        >
          <Plus className="h-4 w-4 text-violet-600 dark:text-violet-400" />
          Build AI Team
        </button>
        <button
          type="button"
          onClick={() => onNavigate('automation')}
          className={secondaryButtonClass()}
        >
          <GitBranch className="h-4 w-4 text-violet-600 dark:text-violet-400" />
          Create Automation
        </button>
        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className={secondaryButtonClass()}
        >
          <Briefcase className="h-4 w-4" />
          Projects
        </button>
        {onStartOnboarding && (
          <button
            type="button"
            onClick={onStartOnboarding}
            className={secondaryButtonClass()}
          >
            <Compass className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            Guided Setup
          </button>
        )}
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatTile
          label="Active AI Teams"
          value={aiTeamsCount}
          subtext={`${activeAgents} active AI agents`}
          tone="violet"
        />
        <StatTile
          label="Running Tasks"
          value={runningTasks}
          subtext={`${pendingTasks} open total`}
          tone={runningTasks > 0 ? 'violet' : 'default'}
        />
        <StatTile
          label="Pending Approvals"
          value={totalPendingApprovals}
          subtext={`${inReviewTasks} tasks · ${workflowStats?.pendingApprovals ?? 0} flows`}
          tone={totalPendingApprovals > 0 ? 'amber' : 'default'}
        />
        <StatTile
          label="Completed Tasks"
          value={completedTasks}
          subtext="Finished or approved"
          tone="emerald"
        />
        <StatTile
          label="Failed Tasks"
          value={failedTasks}
          subtext="Blocked, failed or rejected"
          tone={failedTasks > 0 ? 'rose' : 'default'}
        />
        <StatTile
          label="Active Projects"
          value={activeProjects}
          subtext={`${members.length} human members`}
        />
      </div>

      {/* Automation Status & Collaboration Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${cardClass()} p-5 flex items-center justify-between gap-3`}>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Automation Status</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {workflowStats?.active ?? 0} active · {workflowStats?.total ?? 0} total
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {runningWorkflowRuns} running · {pausedWorkflowRuns} paused · {failedWorkflowRuns} failed
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('workflows')}
            className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer shrink-0 min-h-[36px]"
          >
            Flows
          </button>
        </div>

        <div className={`${cardClass()} p-5 flex items-center justify-between gap-3`}>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">AI Usage & Credits</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {liveRuns} live · {simRuns} demo
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              ~{totalTokens.toLocaleString()} est. tokens
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('usage')}
            className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer shrink-0 min-h-[36px]"
          >
            Ledger
          </button>
        </div>

        <div className={`${cardClass()} p-5 flex items-center justify-between gap-3`}>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Failed / Blocked Tasks</div>
            <div className={`mt-1 text-xl font-semibold tabular-nums ${failedTasks > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}>
              {failedTasks}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Eligible for retry or approval
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reviews')}
            className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer shrink-0"
          >
            Reviews
          </button>
        </div>

        <div className={`${cardClass()} p-5 flex items-center justify-between gap-3`}>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Team Updates</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {unreadNotifications} unread
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Notifications & project chat
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('team-chat')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer shrink-0"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Chat
          </button>
        </div>
      </div>

      {/* Filterable Task Queue + Team Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`lg:col-span-7 ${cardClass()} overflow-hidden`}>
          <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Unified Human + AI Task Queue
            </h2>
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C]">
              {(['All', 'Pending', 'In Review', 'Completed', 'Failed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTaskFilter(tab)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    taskFilter === tab
                      ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {visibleTasks.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No tasks in "{taskFilter}". Create a plan in AI Manager or add a task on a project board.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {visibleTasks.slice(0, 6).map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    onSelectTask(task.id);
                    onNavigate('task-details');
                  }}
                  className="w-full text-left px-6 py-4 hover:bg-slate-50 dark:hover:bg-[#141E36] flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </div>
                    <div className="mt-1">
                      <MetaLine
                        items={[
                          task.assigneeName,
                          task.assigneeType === 'human' ? 'Human' : 'AI Agent',
                          task.priority,
                        ]}
                      />
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      task.status === 'Completed' || task.status === 'Approved'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : task.status === 'In Review' || task.status === 'Changes Requested'
                        ? 'text-amber-700 dark:text-amber-400'
                        : task.status === 'Failed' || task.status === 'Blocked'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {task.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={`lg:col-span-5 ${cardClass()} overflow-hidden`}>
          <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Team Workload
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
            >
              Members
            </button>
          </div>
          {workloadRows.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No assigned tasks yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {workloadRows.map((row) => {
                const total = row.open + row.done;
                const pct = total > 0 ? Math.round((row.done / total) * 100) : 0;
                return (
                  <div key={`${row.type}-${row.name}`} className="px-6 py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {row.name}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {row.type} · {row.open} open · {row.done} done
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1E2942] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.type === 'AI' ? 'bg-violet-600' : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Activity & AI Workforce */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`lg:col-span-5 ${cardClass()} overflow-hidden`}>
          <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('execution-logs')}
              className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
            >
              View logs
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No recent task or automation activity yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('ai-manager')}
                className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Run your first task in AI Manager
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {recentActivity.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className="w-full text-left px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-[#141E36] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                      {item.source}
                    </span>
                  </div>
                  <div className="mt-1">
                    <MetaLine
                      items={[
                        item.actor,
                        item.status,
                        item.mode,
                        formatTimeAgo(item.timestamp),
                      ]}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={`lg:col-span-7 ${cardClass()} p-6`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Specialized AI Workforce ({agents.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
            >
              All agents
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {agents.slice(0, 8).map((agent) => (
              <button
                key={agent.id}
                type="button"
                onClick={() => {
                  onSelectAgent(agent.id);
                  onNavigate('agent-details');
                }}
                className="text-left rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-3.5 hover:border-violet-500 transition-colors cursor-pointer"
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {agent.name}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {agent.role}
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
