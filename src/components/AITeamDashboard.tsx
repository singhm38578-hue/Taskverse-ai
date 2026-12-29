import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  History,
  Loader2,
  Pencil,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  AIAgent,
  AgentOutput,
  ExecutionMode,
  PageRoute,
  ProviderHealthInfo,
  TaskItem,
  TaskPriority,
  WorkspaceRole,
} from '../types';
import {
  AI_TEAM_CATEGORIES,
  AITeamCategory,
  AITeamRecord,
  getAgentAvatarTone,
  getAgentInitials,
} from '../data/aiTeamTemplates';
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
import { CopyPromptButton } from './CopyPromptButton';
import { TeamDiscussionPanel } from './TeamDiscussionPanel';

export function AITeamDashboard({
  teams,
  agents,
  tasks,
  outputs,
  providerStatus,
  defaultMode,
  actorRole = 'Owner',
  canManage = true,
  selectedTeamId,
  onSelectTeam,
  onStartNewTeam,
  onUpdateTeam,
  onArchiveTeam,
  onAddTeamMember,
  onUpdateTeamMember,
  onRemoveTeamMember,
  onCreateTeamTask,
  onRunTask,
  onRunTeamSprint,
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
  actorRole?: WorkspaceRole;
  canManage?: boolean;
  selectedTeamId: string | null;
  onSelectTeam: (teamId: string) => void;
  onStartNewTeam: () => void;
  onUpdateTeam?: (
    teamId: string,
    patch: { name: string; goal: string; category: AITeamCategory; leaderAgentId: string }
  ) => Promise<boolean>;
  onArchiveTeam?: (teamId: string) => Promise<boolean>;
  onAddTeamMember?: (
    teamId: string,
    input:
      | { kind: 'existing'; agentId: string; assignedRole?: string; setAsLeader?: boolean }
      | {
          kind: 'new';
          name: string;
          assignedRole: string;
          description: string;
          instructions: string;
          capabilities: string[];
          communicationStyle?: string;
          setAsLeader?: boolean;
        }
  ) => Promise<boolean>;
  onUpdateTeamMember?: (
    teamId: string,
    agentId: string,
    patch: {
      name: string;
      assignedRole: string;
      description: string;
      instructions: string;
      capabilities: string[];
      communicationStyle?: string;
      setAsLeader?: boolean;
    }
  ) => Promise<boolean>;
  onRemoveTeamMember?: (teamId: string, agentId: string) => Promise<boolean>;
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
    dependencies?: string[];
  }) => Promise<TaskItem | null> | TaskItem | null | void;
  onRunTask: (taskId: string, mode: ExecutionMode) => Promise<boolean>;
  onRunTeamSprint?: (
    teamId: string,
    mode: ExecutionMode,
    onProgress?: (state: { current: number; total: number; title: string }) => void
  ) => Promise<{ succeeded: number; failed: number; haltedTitle?: string }>;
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
  const userToggledModeRef = useRef(false);
  const [execMode, setExecMode] = useState<ExecutionMode>(
    providerStatus?.configured ? defaultMode : 'demo_simulated'
  );

  // Sync execution mode once /api/ai/status resolves unless the user already picked manually
  useEffect(() => {
    if (userToggledModeRef.current || providerStatus === null) return;
    setExecMode(providerStatus.configured ? defaultMode : 'demo_simulated');
  }, [providerStatus, defaultMode]);

  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [sprintRunning, setSprintRunning] = useState(false);
  const [sprintProgress, setSprintProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);
  const [formError, setFormError] = useState('');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [expandedHistoryAgentId, setExpandedHistoryAgentId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [panelError, setPanelError] = useState('');

  // Team Edit / Archive state
  const [editingTeam, setEditingTeam] = useState(false);
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamGoal, setEditTeamGoal] = useState('');
  const [editTeamCategory, setEditTeamCategory] = useState<AITeamCategory>('Marketing');
  const [editTeamLeaderId, setEditTeamLeaderId] = useState('');
  const [savingTeam, setSavingTeam] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);

  // Add Member state
  const [addingMember, setAddingMember] = useState(false);
  const [addMemberKind, setAddMemberKind] = useState<'new' | 'existing'>('new');
  const [existingAgentPick, setExistingAgentPick] = useState('');
  const [newMemName, setNewMemName] = useState('');
  const [newMemRole, setNewMemRole] = useState('');
  const [newMemDesc, setNewMemDesc] = useState('');
  const [newMemSkills, setNewMemSkills] = useState('');
  const [newMemStyle, setNewMemStyle] = useState('');
  const [newMemInstructions, setNewMemInstructions] = useState('');
  const [newMemLeader, setNewMemLeader] = useState(false);
  const [savingMember, setSavingMember] = useState(false);

  // Edit / Remove Member state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editMemName, setEditMemName] = useState('');
  const [editMemRole, setEditMemRole] = useState('');
  const [editMemDesc, setEditMemDesc] = useState('');
  const [editMemSkills, setEditMemSkills] = useState('');
  const [editMemStyle, setEditMemStyle] = useState('');
  const [editMemInstructions, setEditMemInstructions] = useState('');
  const [editMemLeader, setEditMemLeader] = useState(false);
  const [confirmRemoveMemberId, setConfirmRemoveMemberId] = useState<string | null>(null);

  // Reset inline drawers when switching teams
  useEffect(() => {
    setEditingTeam(false);
    setConfirmArchive(false);
    setAddingMember(false);
    setEditingMemberId(null);
    setConfirmRemoveMemberId(null);
    setExpandedHistoryAgentId(null);
    setPanelError('');
    setFormError('');
  }, [activeTeam?.id]);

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

  const availableExistingAgents = useMemo(() => {
    if (!activeTeam) return [];
    const memberSet = new Set(activeTeam.members.map((m) => m.agentId));
    return agents.filter((a) => !memberSet.has(a.id));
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

  const teamTaskIds = useMemo(() => new Set(teamTasks.map((t) => t.id)), [teamTasks]);

  const queuedRunnableTasks = useMemo(
    () =>
      teamTasks.filter(
        (t) =>
          t.status === 'Pending' ||
          t.status === 'To Do' ||
          t.status === 'Backlog' ||
          t.status === 'Failed' ||
          (t.status === 'Blocked' && (!t.requiresHumanApproval || t.approvalGranted))
      ),
    [teamTasks]
  );

  const completedWithOutputs = useMemo(
    () =>
      teamTasks.filter((t) => {
        const hasOut = t.latestOutputId
          ? outputs.some((o) => o.id === t.latestOutputId)
          : outputs.some((o) => o.taskId === t.id);
        return hasOut;
      }),
    [teamTasks, outputs]
  );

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
    teamTasks.length > 0
      ? Math.round(((completedCount + inReviewCount * 0.6) / teamTasks.length) * 100)
      : 0;

  const getAgentRuntimeStatus = (agentId: string): { label: string; tone: string } => {
    const aTasks = teamTasks.filter((t) => t.assigneeType === 'agent' && t.assigneeId === agentId);
    if (aTasks.some((t) => t.status === 'Running' || t.id === runningTaskId)) {
      return { label: 'Working', tone: 'text-violet-700 dark:text-violet-400' };
    }
    if (aTasks.some((t) => t.status === 'Failed')) {
      return { label: 'Needs Retry', tone: 'text-rose-700 dark:text-rose-400' };
    }
    if (aTasks.some((t) => t.status === 'In Review')) {
      return { label: 'Output Ready', tone: 'text-amber-700 dark:text-amber-400' };
    }
    if (aTasks.some((t) => t.status === 'Pending' || t.status === 'To Do' || t.status === 'Backlog')) {
      return { label: 'Queued', tone: 'text-sky-700 dark:text-sky-400' };
    }
    if (
      aTasks.length > 0 &&
      aTasks.every((t) => t.status === 'Completed' || t.status === 'Approved')
    ) {
      return { label: 'Completed', tone: 'text-emerald-700 dark:text-emerald-400' };
    }
    return { label: 'Ready', tone: 'text-emerald-700 dark:text-emerald-400' };
  };

  const getAgentOutputs = (agentId: string): AgentOutput[] =>
    outputs
      .filter((o) => o.agentId === agentId && (teamTaskIds.has(o.taskId) || !activeTeam))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const openEditTeam = () => {
    if (!activeTeam) return;
    setEditTeamName(activeTeam.name);
    setEditTeamGoal(activeTeam.goal);
    setEditTeamCategory(activeTeam.category);
    setEditTeamLeaderId(activeTeam.leaderAgentId);
    setConfirmArchive(false);
    setPanelError('');
    setEditingTeam(true);
  };

  const handleSaveTeamEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !onUpdateTeam) return;
    if (editTeamName.trim().length < 2) {
      setPanelError('Team name must be at least 2 characters.');
      return;
    }
    if (editTeamGoal.trim().length < 6) {
      setPanelError('Team goal must be at least 6 characters.');
      return;
    }
    setSavingTeam(true);
    setPanelError('');
    try {
      const ok = await onUpdateTeam(activeTeam.id, {
        name: editTeamName.trim(),
        goal: editTeamGoal.trim(),
        category: editTeamCategory,
        leaderAgentId: editTeamLeaderId || activeTeam.leaderAgentId,
      });
      if (ok) setEditingTeam(false);
    } finally {
      setSavingTeam(false);
    }
  };

  const handleConfirmArchiveTeam = async () => {
    if (!activeTeam || !onArchiveTeam) return;
    setArchiving(true);
    setPanelError('');
    try {
      const ok = await onArchiveTeam(activeTeam.id);
      if (ok) {
        setConfirmArchive(false);
        setEditingTeam(false);
        const nextTeam = teams.find((t) => t.id !== activeTeam.id);
        if (nextTeam) onSelectTeam(nextTeam.id);
      }
    } finally {
      setArchiving(false);
    }
  };

  const handleSaveNewMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !onAddTeamMember) return;
    setPanelError('');

    if (addMemberKind === 'existing') {
      if (!existingAgentPick) {
        setPanelError('Select a workspace agent to add.');
        return;
      }
      setSavingMember(true);
      try {
        const ok = await onAddTeamMember(activeTeam.id, {
          kind: 'existing',
          agentId: existingAgentPick,
          assignedRole: newMemRole.trim() || undefined,
          setAsLeader: newMemLeader,
        });
        if (ok) {
          setAddingMember(false);
          setExistingAgentPick('');
          setNewMemRole('');
          setNewMemLeader(false);
        }
      } finally {
        setSavingMember(false);
      }
      return;
    }

    if (newMemName.trim().length < 2) {
      setPanelError('Enter an AI member name (at least 2 characters).');
      return;
    }
    setSavingMember(true);
    try {
      const ok = await onAddTeamMember(activeTeam.id, {
        kind: 'new',
        name: newMemName.trim(),
        assignedRole: newMemRole.trim() || 'Specialist Agent',
        description: newMemDesc.trim(),
        instructions: newMemInstructions.trim(),
        capabilities: newMemSkills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        communicationStyle: newMemStyle.trim() || undefined,
        setAsLeader: newMemLeader,
      });
      if (ok) {
        setAddingMember(false);
        setNewMemName('');
        setNewMemRole('');
        setNewMemDesc('');
        setNewMemSkills('');
        setNewMemStyle('');
        setNewMemInstructions('');
        setNewMemLeader(false);
      }
    } finally {
      setSavingMember(false);
    }
  };

  const openEditMember = (member: (typeof teamMembers)[number]) => {
    setEditingMemberId(member.agentId);
    setEditMemName(member.agent?.name || member.agentName);
    setEditMemRole(member.assignedRole);
    setEditMemDesc(member.agent?.description || '');
    setEditMemSkills((member.agent?.capabilities || []).join(', '));
    setEditMemStyle(member.agent?.communicationStyle || '');
    setEditMemInstructions(member.agent?.instructions || '');
    setEditMemLeader(member.isLeader);
    setConfirmRemoveMemberId(null);
    setPanelError('');
  };

  const handleSaveMemberEdit = async (e: React.FormEvent, agentId: string) => {
    e.preventDefault();
    if (!activeTeam || !onUpdateTeamMember) return;
    if (editMemName.trim().length < 2) {
      setPanelError('Member name must be at least 2 characters.');
      return;
    }
    setSavingMember(true);
    setPanelError('');
    try {
      const ok = await onUpdateTeamMember(activeTeam.id, agentId, {
        name: editMemName.trim(),
        assignedRole: editMemRole.trim() || 'Specialist Agent',
        description: editMemDesc.trim(),
        instructions: editMemInstructions.trim(),
        capabilities: editMemSkills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        communicationStyle: editMemStyle.trim() || undefined,
        setAsLeader: editMemLeader,
      });
      if (ok) setEditingMemberId(null);
    } finally {
      setSavingMember(false);
    }
  };

  const handleRemoveMember = async (agentId: string) => {
    if (!activeTeam || !onRemoveTeamMember) return;
    setSavingMember(true);
    setPanelError('');
    try {
      const ok = await onRemoveTeamMember(activeTeam.id, agentId);
      if (ok) {
        setConfirmRemoveMemberId(null);
        if (editingMemberId === agentId) setEditingMemberId(null);
      }
    } finally {
      setSavingMember(false);
    }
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

    const targets =
      assignScope === 'team'
        ? teamMembers
        : teamMembers.filter((m) => m.agentId === effectiveTargetAgentId);

    const dup = targets.find((m) => {
      const title = `${assignScope === 'team' ? `[${m.assignedRole}] ` : ''}${taskTitle.trim()}`.toLowerCase();
      return teamTasks.some(
        (t) =>
          t.assigneeId === m.agentId &&
          t.title.trim().toLowerCase() === title &&
          t.status !== 'Completed' &&
          t.status !== 'Approved' &&
          t.status !== 'Rejected'
      );
    });
    if (dup) {
      setFormError(
        `An active task with this title is already assigned to ${dup.agentName}. Rename the task or complete the existing one first.`
      );
      return;
    }

    setFormError('');
    setAssigning(true);
    try {
      const dueDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      for (const m of targets) {
        const prefix = assignScope === 'team' ? `[${m.assignedRole}] ` : '';
        await onCreateTeamTask({
          projectId: activeTeam.id,
          title: `${prefix}${taskTitle.trim()}`,
          description:
            taskDesc.trim() ||
            `Team goal: ${activeTeam.goal}\nRole responsibility: ${m.assignedRole}\nCoordinate with sibling team outputs where relevant.`,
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
    if (runningTaskId || sprintRunning) return;
    setRunningTaskId(taskId);
    setExpandedTaskId(taskId);
    try {
      await onRunTask(taskId, execMode);
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleRunSprint = async () => {
    if (!activeTeam || !onRunTeamSprint || sprintRunning || runningTaskId) return;
    setSprintRunning(true);
    setSprintProgress(null);
    try {
      await onRunTeamSprint(activeTeam.id, execMode, (prog) => setSprintProgress(prog));
    } finally {
      setSprintRunning(false);
      setSprintProgress(null);
    }
  };

  const handleManagerSynthesis = async () => {
    if (!activeTeam || synthesizing || sprintRunning || runningTaskId) return;
    const leader =
      teamMembers.find((m) => m.agentId === activeTeam.leaderAgentId) || teamMembers[0];
    if (!leader) return;

    const missing = teamTasks.filter((t) => {
      const hasOut = t.latestOutputId
        ? outputs.some((o) => o.id === t.latestOutputId)
        : outputs.some((o) => o.taskId === t.id);
      return !hasOut;
    });

    const summaryTitle = `[Manager Review] ${activeTeam.name} Summary (${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})`;
    const briefLines = [
      `Review all completed work for "${activeTeam.name}".`,
      `Team Goal: ${activeTeam.goal}`,
      `Completed deliverables shared in context: ${completedWithOutputs.length} of ${teamTasks.length} tasks.`,
      missing.length > 0
        ? `Incomplete/missing tasks to flag: ${missing.map((t) => `${t.title} (${t.status})`).join('; ')}.`
        : 'All assigned tasks have outputs ready for review.',
      'Deliver ONE organized final response with: 1) Executive Summary, 2) Key Findings by AI Member, 3) Missing Gaps or Risks, 4) Next Recommended Actions.',
    ];

    setSynthesizing(true);
    try {
      const created = await onCreateTeamTask({
        projectId: activeTeam.id,
        title: summaryTitle,
        description: briefLines.join('\n'),
        assigneeType: 'agent',
        assigneeId: leader.agentId,
        assigneeName: leader.agentName,
        priority: 'High',
        dueDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        requiresHumanApproval: false,
      });
      if (created && created.id) {
        setExpandedTaskId(created.id);
        setRunningTaskId(created.id);
        await onRunTask(created.id, execMode);
      }
    } finally {
      setRunningTaskId(null);
      setSynthesizing(false);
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
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer min-h-[36px] ${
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
          {/* Team Summary Header + Edit / Archive Controls */}
          <section className={`${cardClass()} p-5 sm:p-6 space-y-4`}>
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
                {!canManage && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Signed in as {actorRole} — view-only access. Guests and Viewers cannot edit or archive AI teams.
                  </p>
                )}
              </div>

              <div className="flex flex-col items-start md:items-end gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  {canManage && onUpdateTeam && (
                    <button
                      type="button"
                      onClick={openEditTeam}
                      className={secondaryButtonClass()}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit Team
                    </button>
                  )}
                  {canManage && onArchiveTeam && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmArchive((v) => !v);
                        setEditingTeam(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2A3856] px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer min-h-[36px]"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </button>
                  )}
                </div>
                <div className="md:text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Team Progress</div>
                  <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {progressPct}%
                  </div>
                  <div className="mt-1 h-2 w-36 rounded-full bg-slate-200 dark:bg-[#1E2942] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-violet-600 transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {panelError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
              >
                {panelError}
              </div>
            )}

            {/* Inline Archive Confirmation */}
            {confirmArchive && (
              <div className="rounded-xl border border-slate-200 dark:border-[#2A3856] bg-slate-50 dark:bg-[#090E1C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Archive &ldquo;{activeTeam.name}&rdquo;?
                  </span>{' '}
                  It will be removed from active teams while preserving all tasks, outputs, and AI agents safely.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmArchive(false)}
                    className={secondaryButtonClass()}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={archiving}
                    onClick={() => void handleConfirmArchiveTeam()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer disabled:opacity-60"
                  >
                    {archiving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
                    Confirm Archive
                  </button>
                </div>
              </div>
            )}

            {/* Inline Edit Team Form */}
            {editingTeam && (
              <form
                onSubmit={handleSaveTeamEdit}
                className="rounded-xl border border-violet-500/40 bg-violet-50/30 dark:bg-violet-950/15 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Edit Team Settings
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingTeam(false)}
                    className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    aria-label="Close edit team form"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Team Name
                    </label>
                    <input
                      type="text"
                      value={editTeamName}
                      onChange={(e) => setEditTeamName(e.target.value)}
                      className={inputClass()}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Category
                    </label>
                    <select
                      value={editTeamCategory}
                      onChange={(e) => setEditTeamCategory(e.target.value as AITeamCategory)}
                      className={inputClass()}
                    >
                      {AI_TEAM_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Team Purpose / Goal
                  </label>
                  <textarea
                    rows={2}
                    value={editTeamGoal}
                    onChange={(e) => setEditTeamGoal(e.target.value)}
                    className={inputClass()}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      AI Team Leader
                    </label>
                    <select
                      value={editTeamLeaderId}
                      onChange={(e) => setEditTeamLeaderId(e.target.value)}
                      className={inputClass()}
                    >
                      {teamMembers.map((m) => (
                        <option key={m.agentId} value={m.agentId}>
                          {m.agentName} — {m.assignedRole}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingTeam(false)}
                      className={secondaryButtonClass()}
                    >
                      Cancel
                    </button>
                    <button type="submit" disabled={savingTeam} className={primaryButtonClass()}>
                      {savingTeam && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save Team
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <StatTile label="Team Agents" value={teamMembers.length} subtext="Active specialists" tone="violet" />
              <StatTile label="Pending / Running" value={pendingCount} subtext="Queued or executing" />
              <StatTile label="In Review" value={inReviewCount} subtext="Outputs ready" tone={inReviewCount > 0 ? 'amber' : 'default'} />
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
            <section className={`lg:col-span-7 ${cardClass()} p-5 sm:p-6 space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Team AI Agents ({teamMembers.length})
                </h3>
                <div className="flex items-center gap-3">
                  {canManage && onAddTeamMember && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingMember((v) => !v);
                        setEditingMemberId(null);
                        setPanelError('');
                      }}
                      className={secondaryButtonClass()}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Member
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('agents')}
                    className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    All Agents
                  </button>
                </div>
              </div>

              {/* Inline Add AI Member Drawer */}
              {addingMember && (
                <form
                  onSubmit={handleSaveNewMember}
                  className="rounded-xl border border-violet-500/40 bg-violet-50/30 dark:bg-violet-950/15 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Add AI Member to {activeTeam.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddingMember(false)}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      aria-label="Close add member form"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C]">
                    <button
                      type="button"
                      onClick={() => setAddMemberKind('new')}
                      className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        addMemberKind === 'new'
                          ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Create New AI Member
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMemberKind('existing')}
                      className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        addMemberKind === 'existing'
                          ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Existing Agent ({availableExistingAgents.length})
                    </button>
                  </div>

                  {addMemberKind === 'existing' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        value={existingAgentPick}
                        onChange={(e) => setExistingAgentPick(e.target.value)}
                        className={inputClass()}
                      >
                        <option value="">Choose workspace agent...</option>
                        {availableExistingAgents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.role})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newMemRole}
                        onChange={(e) => setNewMemRole(e.target.value)}
                        placeholder="Override role title (optional)"
                        className={inputClass()}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={newMemName}
                          onChange={(e) => setNewMemName(e.target.value)}
                          placeholder="AI member name (e.g. Data Scout)"
                          className={inputClass()}
                        />
                        <input
                          type="text"
                          value={newMemRole}
                          onChange={(e) => setNewMemRole(e.target.value)}
                          placeholder="Role (e.g. Pricing Analyst)"
                          className={inputClass()}
                        />
                      </div>
                      <input
                        type="text"
                        value={newMemDesc}
                        onChange={(e) => setNewMemDesc(e.target.value)}
                        placeholder="Specific responsibilities..."
                        className={inputClass()}
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={newMemSkills}
                          onChange={(e) => setNewMemSkills(e.target.value)}
                          placeholder="Skills (comma-separated)"
                          className={inputClass()}
                        />
                        <input
                          type="text"
                          value={newMemStyle}
                          onChange={(e) => setNewMemStyle(e.target.value)}
                          placeholder="Personality / tone (e.g. Concise & analytical)"
                          className={inputClass()}
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={newMemInstructions}
                        onChange={(e) => setNewMemInstructions(e.target.value)}
                        placeholder="Instructions for how this AI member should execute tasks..."
                        className={inputClass()}
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newMemLeader}
                        onChange={(e) => setNewMemLeader(e.target.checked)}
                        className="h-4 w-4 accent-violet-600"
                      />
                      Set as Team Leader
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAddingMember(false)}
                        className={secondaryButtonClass()}
                      >
                        Cancel
                      </button>
                      <button type="submit" disabled={savingMember} className={primaryButtonClass()}>
                        {savingMember && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Add to Team
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {teamMembers.map((member) => {
                  const runtime = getAgentRuntimeStatus(member.agentId);
                  const aTasks = teamTasks.filter((t) => t.assigneeId === member.agentId);
                  const memberOutputs = getAgentOutputs(member.agentId);
                  const isEditingThis = editingMemberId === member.agentId;
                  const isHistoryOpen = expandedHistoryAgentId === member.agentId;
                  const isConfirmRemove = confirmRemoveMemberId === member.agentId;

                  return (
                    <div
                      key={member.agentId}
                      className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/60 dark:bg-[#090E1C] p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`h-9 w-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${getAgentAvatarTone(
                              member.agentName
                            )}`}
                            aria-hidden="true"
                          >
                            {getAgentInitials(member.agentName)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {member.agentName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                              <span>{member.assignedRole}</span>
                              {member.isLeader && (
                                <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 font-semibold">
                                  <Crown className="h-3 w-3" />
                                  Lead
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className={`text-[11px] font-semibold shrink-0 ${runtime.tone}`}>
                          {runtime.label}
                        </span>
                      </div>

                      {member.agent?.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {member.agent.description}
                        </p>
                      )}

                      {member.agent?.capabilities && member.agent.capabilities.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          Skills: {member.agent.capabilities.slice(0, 4).join(' · ')}
                        </div>
                      )}

                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {aTasks.length} task{aTasks.length === 1 ? '' : 's'} · {memberOutputs.length} saved response{memberOutputs.length === 1 ? '' : 's'}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 border-t border-slate-200/70 dark:border-[#1E2942]">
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
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHistoryAgentId(isHistoryOpen ? null : member.agentId)
                          }
                          className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-violet-700 dark:hover:text-violet-400 cursor-pointer"
                        >
                          <History className="h-3 w-3" />
                          History
                          {isHistoryOpen ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>
                        {canManage && onUpdateTeamMember && (
                          <button
                            type="button"
                            onClick={() =>
                              isEditingThis ? setEditingMemberId(null) : openEditMember(member)
                            }
                            className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                        )}
                        {member.agent && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectAgent(member.agentId);
                              onNavigate('agent-details');
                            }}
                            className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            Full Profile
                          </button>
                        )}
                        {canManage && onRemoveTeamMember && teamMembers.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmRemoveMemberId(isConfirmRemove ? null : member.agentId)
                            }
                            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer ml-auto"
                            title={`Remove ${member.agentName} from team`}
                            aria-label={`Remove ${member.agentName} from team`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Inline Remove Confirmation */}
                      {isConfirmRemove && (
                        <div className="rounded-lg border border-slate-200 dark:border-[#2A3856] bg-white dark:bg-[#0F1629] p-2.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-700 dark:text-slate-300">
                            Remove from team?{member.isLeader ? ' A new leader will be auto-selected.' : ''}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveMemberId(null)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-[#2A3856] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingMember}
                              onClick={() => void handleRemoveMember(member.agentId)}
                              className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer disabled:opacity-60"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Inline Edit Member Form */}
                      {isEditingThis && (
                        <form
                          onSubmit={(e) => void handleSaveMemberEdit(e, member.agentId)}
                          className="rounded-lg border border-violet-500/40 bg-white dark:bg-[#0F1629] p-3 space-y-2"
                        >
                          <input
                            type="text"
                            value={editMemName}
                            onChange={(e) => setEditMemName(e.target.value)}
                            placeholder="Agent name"
                            className={inputClass()}
                          />
                          <input
                            type="text"
                            value={editMemRole}
                            onChange={(e) => setEditMemRole(e.target.value)}
                            placeholder="Assigned role"
                            className={inputClass()}
                          />
                          <textarea
                            rows={2}
                            value={editMemDesc}
                            onChange={(e) => setEditMemDesc(e.target.value)}
                            placeholder="Responsibilities"
                            className={inputClass()}
                          />
                          <input
                            type="text"
                            value={editMemSkills}
                            onChange={(e) => setEditMemSkills(e.target.value)}
                            placeholder="Skills (comma-separated)"
                            className={inputClass()}
                          />
                          <input
                            type="text"
                            value={editMemStyle}
                            onChange={(e) => setEditMemStyle(e.target.value)}
                            placeholder="Personality / communication style"
                            className={inputClass()}
                          />
                          <textarea
                            rows={2}
                            value={editMemInstructions}
                            onChange={(e) => setEditMemInstructions(e.target.value)}
                            placeholder="Instructions"
                            className={inputClass()}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editMemLeader}
                                onChange={(e) => setEditMemLeader(e.target.checked)}
                                className="h-3.5 w-3.5 accent-violet-600"
                              />
                              Team Leader
                            </label>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingMemberId(null)}
                                className="px-2.5 py-1 text-[11px] rounded-md border border-slate-200 dark:border-[#2A3856] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={savingMember}
                                className="px-2.5 py-1 text-[11px] rounded-md bg-violet-600 text-white font-semibold cursor-pointer disabled:opacity-60"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        </form>
                      )}

                      {/* Expandable Individual Response History */}
                      {isHistoryOpen && (
                        <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-3 space-y-2">
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            Response History ({memberOutputs.length})
                          </div>
                          {memberOutputs.length === 0 ? (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              No saved outputs yet. Assign and run a task to build this agent&apos;s history.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                              {memberOutputs.map((out) => (
                                <div
                                  key={out.id}
                                  className="rounded-md bg-slate-50 dark:bg-[#090E1C] p-2 border border-slate-200/70 dark:border-[#1E2942] space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                                    <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                                      {out.taskTitle}
                                    </span>
                                    <span className="shrink-0">{formatShortDate(out.createdAt)}</span>
                                  </div>
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">
                                    {out.content}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Assign Task Form */}
            <form onSubmit={handleAssignSubmit} className={`lg:col-span-5 ${cardClass()} p-5 sm:p-6 space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Assign Work
                </h3>
                <select
                  value={execMode}
                  onChange={(e) => {
                    userToggledModeRef.current = true;
                    setExecMode(e.target.value as ExecutionMode);
                  }}
                  className="rounded-md border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-200"
                  aria-label="Execution mode"
                >
                  <option value="live">Live AI Engine</option>
                  <option value="demo_simulated">Simulated Demo</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C]">
                <button
                  type="button"
                  onClick={() => setAssignScope('single')}
                  className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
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
                  className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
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

          {/* Team Tasks & Collaboration Results */}
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Team Work &amp; Execution Results ({teamTasks.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mode: <span className="font-semibold">{execMode === 'live' ? 'Live AI Engine' : 'Simulated Demo Preview'}</span> · Completed sibling outputs are shared automatically so agents collaborate in context.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onRunTeamSprint && queuedRunnableTasks.length > 0 && (
                  <button
                    type="button"
                    disabled={sprintRunning || Boolean(runningTaskId) || synthesizing}
                    onClick={() => void handleRunSprint()}
                    className={primaryButtonClass()}
                  >
                    {sprintRunning ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    {sprintRunning && sprintProgress
                      ? `Running ${sprintProgress.current}/${sprintProgress.total}…`
                      : `Run Queued (${queuedRunnableTasks.length})`}
                  </button>
                )}

                {completedWithOutputs.length > 0 && (
                  <button
                    type="button"
                    disabled={synthesizing || sprintRunning || Boolean(runningTaskId)}
                    onClick={() => void handleManagerSynthesis()}
                    className={secondaryButtonClass()}
                  >
                    {synthesizing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Crown className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    )}
                    {synthesizing ? 'Synthesizing…' : 'Manager Review & Summary'}
                  </button>
                )}
              </div>
            </div>

            {sprintRunning && sprintProgress && (
              <div className="px-5 sm:px-6 py-3 bg-violet-50/60 dark:bg-violet-950/20 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-3 text-xs">
                <span className="text-violet-800 dark:text-violet-200 font-medium truncate">
                  Step {sprintProgress.current} of {sprintProgress.total}: {sprintProgress.title}
                </span>
                <div className="h-1.5 w-32 rounded-full bg-violet-200 dark:bg-violet-900 overflow-hidden shrink-0">
                  <div
                    className="h-full bg-violet-600 transition-all"
                    style={{
                      width: `${Math.round((sprintProgress.current / Math.max(sprintProgress.total, 1)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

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
                    <div key={task.id} className="px-5 sm:px-6 py-4 space-y-3">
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
                            disabled={isRunning || sprintRunning || Boolean(runningTaskId)}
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
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {latestOutput.latencyMs}ms · {formatShortDate(latestOutput.createdAt)}
                              </span>
                              <CopyPromptButton text={latestOutput.content} label="Copy Output" size="xs" />
                            </div>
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

          {/* Integrated Agent-to-Agent Discussions, Brainstorming & Debates */}
          {activeTeam && (
            <TeamDiscussionPanel
              workspaceId={activeTeam.workspaceId}
              teamId={activeTeam.id}
              teamName={activeTeam.name}
              agents={teamMembers.map((m) => m.agent).filter((a): a is AIAgent => Boolean(a))}
              initialSelectedIds={teamMembers.map((m) => m.agentId)}
              canManage={canManage}
              canDeleteAny={
                actorRole === 'Owner' || actorRole === 'Admin' || actorRole === 'Manager'
              }
              onCreateTask={(item) => {
                const matched =
                  teamMembers.find(
                    (m) =>
                      item.assigneeRole &&
                      (m.assignedRole.toLowerCase().includes(item.assigneeRole.toLowerCase()) ||
                        m.agentName.toLowerCase().includes(item.assigneeRole.toLowerCase()))
                  ) || teamMembers[0];
                if (!matched) return;
                void onCreateTeamTask({
                  projectId: activeTeam.id,
                  title: item.title,
                  description: item.description,
                  assigneeType: 'agent',
                  assigneeId: matched.agentId,
                  assigneeName: matched.agentName,
                  priority: item.priority,
                  dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
                  requiresHumanApproval: true,
                });
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
