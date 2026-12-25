import { useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Play,
  Plus,
  Send,
  Sparkles,
  Users,
  AlertTriangle,
} from 'lucide-react';
import {
  AIAgent,
  AgentOutput,
  ExecutionMode,
  PageRoute,
  ProviderHealthInfo,
  TaskItem,
  TaskPriority,
} from '../types';
import { AITeamRecord } from '../data/aiTeamTemplates';
import {
  EmptyState,
  MetaLine,
  StatTile,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui';

export function AITeamDashboard({
  teams,
  agents,
  tasks,
  outputs,
  providerStatus,
  defaultMode,
  selectedTeamId,
  onSelectTeam,
  onStartNewTeam,
  onCreateTeamTask,
  onRunTask,
  onMarkTaskCompleted,
  onSelectTask,
  onSelectAgent,
  onNavigate,
}: {
  teams: AITeamRecord[];
  agents: AIAgent[];
  tasks: TaskItem[];
  outputs: AgentOutput[];
  providerStatus: ProviderHealthInfo | null;
  defaultMode: ExecutionMode;
  selectedTeamId: string | null;
  onSelectTeam: (teamId: string) => void;
  onStartNewTeam: () => void;
  onCreateTeamTask: (input: {
    projectId: string;
    title: string;
    description: string;
    assigneeType: 'agent';
    assigneeId: string;
    assigneeName: string;
    priority: TaskPriority;
    dueDate: string;
    requiresHumanApproval: boolean;
  }) => Promise<TaskItem | null> | TaskItem | null | void;
  onRunTask: (taskId: string, mode: ExecutionMode) => Promise<boolean>;
  onMarkTaskCompleted?: (taskId: string) => void;
  onSelectTask: (id: string) => void;
  onSelectAgent: (id: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const activeTeam = teams.find((t) => t.id === selectedTeamId) || teams[0] || null;

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('High');
  const [assignScope, setAssignScope] = useState<'single' | 'team'>('single');
  const [targetAgentId, setTargetAgentId] = useState('');
  const [execMode, setExecMode] = useState<ExecutionMode>(
    providerStatus?.configured ? defaultMode : 'demo_simulated'
  );
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  const teamMembers = useMemo(() => {
    if (!activeTeam) return [];
    return activeTeam.members.map((m) => {
      const liveAgent = agents.find((a) => a.id === m.agentId);
      return {
        ...m,
        agent: liveAgent,
        status: liveAgent?.status || 'Ready',
      };
    });
  }, [activeTeam, agents]);

  const effectiveTargetAgentId =
    targetAgentId && teamMembers.some((m) => m.agentId === targetAgentId)
      ? targetAgentId
      : teamMembers[0]?.agentId || '';

  const teamTasks = useMemo(() => {
    if (!activeTeam) return [];
    return tasks
      .filter((t) => t.projectId === activeTeam.id)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [activeTeam, tasks]);

  const completedCount = teamTasks.filter(
    (t) => t.status === 'Completed' || t.status === 'Approved'
  ).length;
  const inReviewCount = teamTasks.filter(
    (t) => t.status === 'In Review' || t.status === 'Changes Requested'
  ).length;
  const pendingCount = teamTasks.filter(
    (t) =>
      t.status === 'Pending' ||
      t.status === 'To Do' ||
      t.status === 'Backlog' ||
      t.status === 'In Progress' ||
      t.status === 'Running'
  ).length;
  const failedOrBlocked = teamTasks.filter(
    (t) => t.status === 'Failed' || t.status === 'Blocked' || t.status === 'Rejected'
  ).length;
  const progressPct =
    teamTasks.length > 0 ? Math.round(((completedCount + inReviewCount * 0.6) / teamTasks.length) * 100) : 0;

  const getAgentRuntimeStatus = (agentId: string): { label: string; tone: string } => {
    const aTasks = teamTasks.filter((t) => t.assigneeType === 'agent' && t.assigneeId === agentId);
    if (aTasks.some((t) => t.status === 'Running' || t.id === runningTaskId)) {
      return { label: 'Running', tone: 'text-violet-700 dark:text-violet-400' };
    }
    if (aTasks.some((t) => t.status === 'Failed')) {
      return { label: 'Needs Retry', tone: 'text-rose-700 dark:text-rose-400' };
    }
    if (aTasks.some((t) => t.status === 'In Review')) {
      return { label: 'Output Ready', tone: 'text-amber-700 dark:text-amber-400' };
    }
    if (aTasks.some((t) => t.status === 'Pending' || t.status === 'To Do')) {
      return { label: 'Task Queued', tone: 'text-sky-700 dark:text-sky-400' };
    }
    if (aTasks.length > 0 && aTasks.every((t) => t.status === 'Completed' || t.status === 'Approved')) {
      return { label: 'Completed', tone: 'text-emerald-700 dark:text-emerald-400' };
    }
    return { label: 'Ready', tone: 'text-emerald-700 dark:text-emerald-400' };
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam) return;
    if (taskTitle.trim().length < 3) {
      setFormError('Enter a task title (at least 3 characters).');
      return;
    }
    if (teamMembers.length === 0) {
      setFormError('This team has no AI agents assigned.');
      return;
    }
    setFormError('');
    setAssigning(true);
    try {
      const dueDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      const targets =
        assignScope === 'team'
          ? teamMembers
          : teamMembers.filter((m) => m.agentId === effectiveTargetAgentId);

      for (const m of targets) {
        const prefix = assignScope === 'team' ? `[${m.assignedRole}] ` : '';
        await onCreateTeamTask({
          projectId: activeTeam.id,
          title: `${prefix}${taskTitle.trim()}`,
          description:
            taskDesc.trim() ||
            `Team goal: ${activeTeam.goal}\nRole responsibility: ${m.assignedRole}`,
          assigneeType: 'agent',
          assigneeId: m.agentId,
          assigneeName: m.agentName,
          priority: taskPriority,
          dueDate,
          requiresHumanApproval: false,
        });
      }
      setTaskTitle('');
      setTaskDesc('');
    } finally {
      setAssigning(false);
    }
  };

  const handleExecuteTask = async (taskId: string) => {
    setRunningTaskId(taskId);
    setExpandedTaskId(taskId);
    try {
      await onRunTask(taskId, execMode);
    } finally {
      setRunningTaskId(null);
    }
  };

  if (teams.length === 0) {
    return (
      <EmptyState
        title="No AI teams launched yet"
        description="Build a custom AI team or choose one of our 10 ready-made team templates to assign roles, delegate work, and track real AI execution results."
        actionLabel="+ Build Your AI Team"
        onAction={onStartNewTeam}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Team Switcher Bar */}
      <div className={`${cardClass()} p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
        <div className="flex flex-wrap items-center gap-2">
          {teams.map((team) => {
            const active = team.id === activeTeam?.id;
            return (
              <button
                key={team.id}
                type="button"
                onClick={() => onSelectTeam(team.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 dark:bg-[#090E1C] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#1E2942] hover:border-violet-500'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>{team.name}</span>
                <span className="opacity-75">({team.members.length})</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onStartNewTeam} className={secondaryButtonClass()}>
          <Plus className="h-4 w-4" />
          New AI Team
        </button>
      </div>

      {activeTeam && (
        <>
          {/* Team Summary Header */}
          <section className={`${cardClass()} p-6 space-y-4`}>
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-violet-700 dark:text-violet-400">
                    {activeTeam.category} Team
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {activeTeam.persistence === 'firestore_cloud'
                      ? 'Synced to Cloud Firestore'
                      : 'Saved in Local Workspace'}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                    <Crown className="h-3 w-3" />
                    Leader: {activeTeam.leaderName}
                  </span>
                </div>
                <h2 className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {activeTeam.name}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
                  {activeTeam.goal}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-xs text-slate-500 dark:text-slate-400">Team Progress</div>
                <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {progressPct}%
                </div>
                <div className="mt-1.5 h-2 w-36 rounded-full bg-slate-200 dark:bg-[#1E2942] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-violet-600 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <StatTile label="Team Agents" value={teamMembers.length} subtext="Active specialists" tone="violet" />
              <StatTile label="Pending / Running" value={pendingCount} subtext="Queued or executing" />
              <StatTile label="In Review" value={inReviewCount} subtext="Real outputs ready" tone={inReviewCount > 0 ? 'amber' : 'default'} />
              <StatTile
                label="Completed"
                value={completedCount}
                subtext={failedOrBlocked > 0 ? `${failedOrBlocked} failed/blocked` : 'Approved & done'}
                tone={completedCount > 0 ? 'emerald' : 'default'}
              />
            </div>
          </section>

          {/* Agents Grid + Task Delegation Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className={`lg:col-span-7 ${cardClass()} p-6 space-y-4`}>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Team AI Agents ({teamMembers.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('agents')}
                  className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                >
                  Open All Agents
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {teamMembers.map((member) => {
                  const runtime = getAgentRuntimeStatus(member.agentId);
                  const aTasks = teamTasks.filter((t) => t.assigneeId === member.agentId);
                  return (
                    <div
                      key={member.agentId}
                      className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/60 dark:bg-[#090E1C] p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Bot className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {member.agentName}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <span>{member.assignedRole}</span>
                            {member.isLeader && (
                              <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 font-semibold">
                                <Crown className="h-3 w-3" />
                                Lead
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`text-[11px] font-semibold shrink-0 ${runtime.tone}`}>
                          {runtime.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {aTasks.length} assigned task{aTasks.length === 1 ? '' : 's'}
                      </div>
                      <div className="flex items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAssignScope('single');
                            setTargetAgentId(member.agentId);
                          }}
                          className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                        >
                          Assign Task
                        </button>
                        {member.agent && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectAgent(member.agentId);
                              onNavigate('agent-details');
                            }}
                            className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            Configure
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Assign Task Form */}
            <form onSubmit={handleAssignSubmit} className={`lg:col-span-5 ${cardClass()} p-6 space-y-4`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Assign Work
                </h3>
                <select
                  value={execMode}
                  onChange={(e) => setExecMode(e.target.value as ExecutionMode)}
                  className="rounded-md border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                  aria-label="Execution mode"
                >
                  <option value="live">Live Gemini</option>
                  <option value="demo_simulated">Simulated Demo</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C]">
                <button
                  type="button"
                  onClick={() => setAssignScope('single')}
                  className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    assignScope === 'single'
                      ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Individual Agent
                </button>
                <button
                  type="button"
                  onClick={() => setAssignScope('team')}
                  className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    assignScope === 'team'
                      ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Whole Team ({teamMembers.length})
                </button>
              </div>

              {assignScope === 'single' && (
                <div>
                  <label htmlFor="team-target-agent" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Assign to Agent
                  </label>
                  <select
                    id="team-target-agent"
                    value={effectiveTargetAgentId}
                    onChange={(e) => setTargetAgentId(e.target.value)}
                    className={inputClass()}
                  >
                    {teamMembers.map((m) => (
                      <option key={m.agentId} value={m.agentId}>
                        {m.agentName} — {m.assignedRole}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="team-task-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Task Title
                </label>
                <input
                  id="team-task-title"
                  type="text"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder={
                    assignScope === 'team'
                      ? 'e.g. Launch Q1 product awareness sprint'
                      : 'e.g. Draft landing page headline options'
                  }
                  className={inputClass()}
                />
              </div>

              <div>
                <label htmlFor="team-task-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Instructions / Brief
                </label>
                <textarea
                  id="team-task-desc"
                  rows={3}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Describe expected output, audience, tone, or success criteria."
                  className={inputClass()}
                />
              </div>

              <div className="flex items-center gap-3">
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                  className={`${inputClass()} max-w-[140px]`}
                  aria-label="Task priority"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
                <button
                  type="submit"
                  disabled={assigning}
                  className={`${primaryButtonClass()} flex-1`}
                >
                  {assigning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  {assignScope === 'team' ? 'Assign to Whole Team' : 'Assign Task'}
                </button>
              </div>
              {formError && <p className="text-xs text-rose-600 dark:text-rose-400">{formError}</p>}
            </form>
          </div>

          {/* Team Tasks & Real Results */}
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Team Work & Execution Results ({teamTasks.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real execution mode: <span className="font-semibold">{execMode === 'live' ? 'Live Gemini AI' : 'Simulated Demo Preview'}</span>. Tasks never mark completed until backend execution finishes and you approve.
                </p>
              </div>
            </div>

            {teamTasks.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No tasks assigned to this team yet. Assign your first task above to start executing.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {teamTasks.map((task) => {
                  const latestOutput = task.latestOutputId
                    ? outputs.find((o) => o.id === task.latestOutputId)
                    : outputs.find((o) => o.taskId === task.id);
                  const isRunning = runningTaskId === task.id || task.status === 'Running';
                  const isDone = task.status === 'Completed' || task.status === 'Approved';
                  const expanded = expandedTaskId === task.id;
                  return (
                    <div key={task.id} className="px-6 py-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {task.title}
                            </span>
                            <span
                              className={`text-xs font-semibold ${
                                isDone
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : task.status === 'In Review'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : task.status === 'Failed' || task.status === 'Blocked'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : isRunning
                                  ? 'text-violet-700 dark:text-violet-400'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {isRunning ? 'Running…' : task.status}
                            </span>
                          </div>
                          <div className="mt-1">
                            <MetaLine
                              items={[
                                task.assigneeName,
                                task.priority,
                                task.dueDate ? `Due ${task.dueDate}` : null,
                                latestOutput
                                  ? latestOutput.isSimulated
                                    ? 'Simulated Output'
                                    : `${latestOutput.model}`
                                  : null,
                              ]}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => void handleExecuteTask(task.id)}
                            className={secondaryButtonClass()}
                          >
                            {isRunning ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            {latestOutput ? 'Re-run' : 'Run Task'}
                          </button>
                          {latestOutput && (
                            <button
                              type="button"
                              onClick={() => setExpandedTaskId(expanded ? null : task.id)}
                              className={secondaryButtonClass()}
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              {expanded ? 'Hide Result' : 'View Result'}
                            </button>
                          )}
                          {task.status === 'In Review' && onMarkTaskCompleted && (
                            <button
                              type="button"
                              onClick={() => onMarkTaskCompleted(task.id)}
                              className={primaryButtonClass()}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTask(task.id);
                              onNavigate('task-details');
                            }}
                            className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer px-1"
                          >
                            Details
                          </button>
                        </div>
                      </div>

                      {task.errorMessage && (
                        <div className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{task.errorMessage}</span>
                        </div>
                      )}

                      {expanded && latestOutput && (
                        <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {latestOutput.agentName} ({latestOutput.agentRole}) ·{' '}
                              {latestOutput.isSimulated ? 'Simulated Demo Output' : `Live ${latestOutput.model}`}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {latestOutput.latencyMs}ms · {formatShortDate(latestOutput.createdAt)}
                            </span>
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-slate-200 leading-relaxed max-h-80 overflow-y-auto">
                            {latestOutput.content}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
