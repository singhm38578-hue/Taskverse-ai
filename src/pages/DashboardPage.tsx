import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BrainCircuit,
  Briefcase,
  CheckSquare,
  Compass,
  GitBranch,
  Mic,
  Users,
  Video,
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
  EmptyState,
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

  const openTasks = tasks.filter(
    (t) =>
      t.status === 'Pending' ||
      t.status === 'To Do' ||
      t.status === 'Backlog' ||
      t.status === 'In Progress' ||
      t.status === 'Running'
  ).length;
  const inReviewTasks = tasks.filter(
    (t) => t.status === 'In Review' || t.status === 'Changes Requested'
  ).length;
  const totalPendingApprovals = inReviewTasks + (workflowStats?.pendingApprovals ?? 0);
  const completedTasks = tasks.filter((t) => t.status === 'Completed' || t.status === 'Approved').length;
  const failedTasks = tasks.filter(
    (t) => t.status === 'Failed' || t.status === 'Blocked' || t.status === 'Rejected'
  ).length;
  const activeProjects = projects.filter((p) => p.status === 'Active' || p.status === 'Planning').length;
  const liveRuns = usageRecords.filter((u) => !u.isSimulated).length;

  const recentActivity = useMemo(() => {
    const taskItems = executionLogs.map((log) => ({
      id: `task-${log.id}`,
      title: log.taskTitle,
      source: 'Task' as const,
      actor: log.agentName,
      status: log.status,
      timestamp: log.timestamp,
      route: 'execution-logs' as PageRoute,
    }));
    const wfItems = workflowExecutions.map((run) => ({
      id: `wf-${run.id}`,
      title: run.workflowName,
      source: 'Automation' as const,
      actor: run.executionMode === 'demo_simulated' ? 'Demo mode' : 'Live run',
      status: run.status,
      timestamp: run.startedAt,
      route: 'workflows' as PageRoute,
    }));
    return [...taskItems, ...wfItems]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 5);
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
      if (t.status === 'Completed' || t.status === 'Approved') row.done += 1;
      else row.open += 1;
      map.set(key, row);
    });
    return Array.from(map.values())
      .filter((r) => r.open > 0 || r.done > 0)
      .sort((a, b) => b.open - a.open || b.done - a.done)
      .slice(0, 6);
  }, [members, agents, tasks]);

  const quickLinks: {
    label: string;
    detail: string;
    icon: React.ComponentType<{ className?: string }>;
    route: PageRoute;
  }[] = [
    { label: 'Projects', detail: `${activeProjects} active`, icon: Briefcase, route: 'projects' },
    { label: 'Tasks', detail: `${openTasks} open`, icon: CheckSquare, route: 'tasks' },
    { label: 'Team Members', detail: `${members.length} ${members.length === 1 ? 'member' : 'members'}`, icon: Users, route: 'team' },
    { label: 'Automations', detail: `${workflowStats?.active ?? 0} active`, icon: GitBranch, route: 'workflows' },
    { label: 'Meetings', detail: 'AI avatar room', icon: Video, route: 'meeting-room' },
  ];

  const isBrandNewWorkspace = projects.length === 0 && tasks.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={workspace.name}
        description="Your Workspace Home. Jump straight to projects, tasks, team members, automations, or meetings."
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('ai-manager')}
              className={`${primaryButtonClass()} min-h-[44px]`}
            >
              <BrainCircuit className="h-4 w-4" />
              AI Manager
            </button>
            <button
              type="button"
              onClick={() => (onQuickVoiceCommand ? onQuickVoiceCommand() : onNavigate('voice-command'))}
              className={`${secondaryButtonClass()} min-h-[44px]`}
              aria-label="Open Voice Command Center"
            >
              <Mic className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              Voice
            </button>
          </>
        }
      />

      {providerStatus !== null && !providerStatus.configured && (
        <NoticeStrip
          tone="warning"
          title="Demo Mode Active"
          message="No live AI key is detected on the server. You can still plan tasks, run simulated previews, and configure automations safely."
        />
      )}

      {/* Primary Workspace Navigation Shortcuts */}
      <nav aria-label="Workspace shortcuts" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {quickLinks.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`${cardClass()} p-4 text-left hover:border-violet-500/70 transition-colors min-h-[76px] flex flex-col justify-between cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2">
                <Icon className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </div>
              <div className="mt-2.5">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.label}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {item.detail}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Friendly Getting Started Card for Empty Workspaces */}
      {isBrandNewWorkspace && (
        <section className={`${cardClass()} p-5 sm:p-6 space-y-4`}>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Set up "{workspace.name}" in 3 quick steps
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Start with a project, add your first task, and invite teammates when you are ready.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className={`${primaryButtonClass()} min-h-[44px]`}
            >
              Create First Project
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className={`${secondaryButtonClass()} min-h-[44px]`}
            >
              Add First Task
            </button>
            <button
              type="button"
              onClick={() => onNavigate('invitations')}
              className={`${secondaryButtonClass()} min-h-[44px]`}
            >
              Invite Member
            </button>
            {onStartOnboarding && (
              <button
                type="button"
                onClick={onStartOnboarding}
                className={`${secondaryButtonClass()} min-h-[44px]`}
              >
                <Compass className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                Guided Setup
              </button>
            )}
          </div>
        </section>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatTile label="Open Tasks" value={openTasks} subtext={`${completedTasks} completed`} tone="violet" />
        <StatTile
          label="Waiting Approval"
          value={totalPendingApprovals}
          subtext={`${inReviewTasks} tasks · ${workflowStats?.pendingApprovals ?? 0} flows`}
          tone={totalPendingApprovals > 0 ? 'amber' : 'default'}
        />
        <StatTile
          label="Automations Active"
          value={workflowStats?.active ?? 0}
          subtext={`${workflowStats?.total ?? 0} total`}
          tone="emerald"
        />
        <StatTile
          label="Needs Attention"
          value={failedTasks}
          subtext={`${unreadNotifications} unread · ${liveRuns} live runs`}
          tone={failedTasks > 0 ? 'rose' : 'default'}
        />
      </div>

      {/* Tasks & Team Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`lg:col-span-7 ${cardClass()} overflow-hidden`}>
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tasks
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C] overflow-x-auto max-w-full">
              {(['All', 'Pending', 'In Review', 'Completed', 'Failed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTaskFilter(tab)}
                  className={`px-2.5 py-1.5 min-h-[34px] rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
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
            <div className="p-6">
              <EmptyState
                title={tasks.length === 0 ? 'No tasks yet' : `No tasks in "${taskFilter}"`}
                description={
                  tasks.length === 0
                    ? 'Create a task manually or let AI Manager break down a goal into tasks.'
                    : 'Switch filter tabs or add a new task.'
                }
                actionLabel="Open Tasks"
                onAction={() => onNavigate('tasks')}
              />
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
                  className="w-full text-left px-5 sm:px-6 py-4 hover:bg-slate-50 dark:hover:bg-[#141E36] flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </div>
                    <div className="mt-0.5">
                      <MetaLine
                        items={[
                          task.assigneeName,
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
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Team Workload
            </h2>
            <button
              type="button"
              onClick={() => onNavigate(members.length <= 1 ? 'invitations' : 'team')}
              className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
            >
              {members.length <= 1 ? 'Invite member' : 'Manage team'}
            </button>
          </div>
          {members.length <= 1 && workloadRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Just you so far"
                description="Invite teammates with specific roles so tasks, reviews, and automations can be shared."
                actionLabel="Invite Member"
                onAction={() => onNavigate('invitations')}
              />
            </div>
          ) : workloadRows.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Assign a task to a teammate or AI agent to see progress here.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {workloadRows.map((row) => {
                const total = row.open + row.done;
                const pct = total > 0 ? Math.round((row.done / total) * 100) : 0;
                return (
                  <div key={`${row.type}-${row.name}`} className="px-5 sm:px-6 py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {row.name}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {row.open} open · {row.done} done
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

      {/* Recent Activity & AI Team */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`lg:col-span-5 ${cardClass()} overflow-hidden`}>
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('execution-logs')}
              className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
            >
              History
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No recent runs yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('workflows')}
                className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Explore Automations
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {recentActivity.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className="w-full text-left px-5 sm:px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-[#141E36] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                      {item.source}
                    </span>
                  </div>
                  <div className="mt-0.5">
                    <MetaLine
                      items={[
                        item.status,
                        item.actor,
                        formatTimeAgo(item.timestamp),
                      ]}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={`lg:col-span-7 ${cardClass()} p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              AI Agents ({agents.length})
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('team-builder')}
                className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Build Team
              </button>
              <button
                type="button"
                onClick={() => onNavigate('agents')}
                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>
          </div>

          {agents.length === 0 ? (
            <EmptyState
              title="No AI agents yet"
              description="Generate a starter AI team tailored to your workspace goal."
              actionLabel="Build My AI Team"
              onAction={() => onNavigate('team-builder')}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {agents.slice(0, 6).map((agent) => (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => {
                    onSelectAgent(agent.id);
                    onNavigate('agent-details');
                  }}
                  className="text-left rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-3.5 hover:border-violet-500 transition-colors cursor-pointer min-h-[58px]"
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
          )}

          {onStartRoast && (
            <div className="pt-3 border-t border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Want quick feedback on your next idea?
              </span>
              <button
                type="button"
                onClick={onStartRoast}
                className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                Roast My Business Idea
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
