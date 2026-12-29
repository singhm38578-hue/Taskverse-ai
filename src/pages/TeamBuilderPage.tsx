import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Layers,
  Loader2,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  AIAgent,
  AgentOutput,
  ExecutionMode,
  PageRoute,
  ProviderHealthInfo,
  TaskItem,
  TaskPriority,
  TeamProposal,
  Workspace,
  WorkspaceRole,
} from '../types';
import {
  AI_TEAM_CATEGORIES,
  AI_TEAM_TEMPLATES,
  AITeamCategory,
  AITeamRecord,
  AITeamRoleBlueprint,
  AITeamTemplate,
  canManageAITeam,
  getAgentAvatarTone,
  getAgentInitials,
} from '../data/aiTeamTemplates';
import { AITeamDashboard } from '../components/AITeamDashboard';
import { CopyPromptButton } from '../components/CopyPromptButton';
import {
  NoticeStrip,
  PageHeader,
  cardClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

export interface DraftTeamRole {
  draftId: string;
  existingAgentId?: string;
  name: string;
  assignedRole: string;
  department: string;
  description: string;
  instructions: string;
  capabilities: string[];
  tools: string[];
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  selected: boolean;
}

export interface CreateAITeamPayload {
  name: string;
  goal: string;
  category: AITeamCategory;
  templateId?: string;
  leaderDraftId: string;
  roles: DraftTeamRole[];
}

function rolesFromTemplate(tpl: AITeamTemplate): DraftTeamRole[] {
  return tpl.roles.map((r: AITeamRoleBlueprint) => ({
    draftId: `role-${r.id}-${Date.now()}`,
    name: r.name,
    assignedRole: r.role,
    department: r.department,
    description: r.description,
    instructions: r.instructions,
    capabilities: r.capabilities,
    tools: r.tools,
    permissions: r.permissions,
    dailyTaskLimit: r.dailyTaskLimit,
    monthlyCreditCap: r.monthlyCreditCap,
    selected: true,
  }));
}

export function TeamBuilderPage({
  workspace,
  actorRole = 'Owner',
  existingAgents,
  aiTeams,
  tasks,
  outputs,
  providerStatus,
  defaultMode,
  initialTemplateId,
  initialTab,
  onClearInitialTemplate,
  onCreateTeam,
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
  workspace: Workspace;
  actorRole?: WorkspaceRole;
  existingAgents: AIAgent[];
  aiTeams: AITeamRecord[];
  tasks: TaskItem[];
  outputs: AgentOutput[];
  providerStatus: ProviderHealthInfo | null;
  defaultMode: ExecutionMode;
  initialTemplateId?: string | null;
  initialTab?: 'builder' | 'templates' | 'teams';
  onClearInitialTemplate?: () => void;
  onCreateTeam: (payload: CreateAITeamPayload) => Promise<string | null>;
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
  const canManage = canManageAITeam(actorRole);
  const [tab, setTab] = useState<'builder' | 'templates' | 'teams'>(
    initialTemplateId ? 'builder' : initialTab || (aiTeams.length > 0 ? 'teams' : 'builder')
  );
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(aiTeams[0]?.id || null);

  const [teamName, setTeamName] = useState('');
  const [teamGoal, setTeamGoal] = useState('');
  const [teamCategory, setTeamCategory] = useState<AITeamCategory>('Marketing');
  const [activeTemplateId, setActiveTemplateId] = useState<string | undefined>(undefined);
  const [draftRoles, setDraftRoles] = useState<DraftTeamRole[]>(() => {
    const starter = AI_TEAM_TEMPLATES[0];
    return rolesFromTemplate(starter);
  });
  const [leaderDraftId, setLeaderDraftId] = useState<string>('');
  const [builderError, setBuilderError] = useState('');
  const [planning, setPlanning] = useState(false);
  const [creating, setCreating] = useState(false);

  // Add custom role inline
  const [customRoleName, setCustomRoleName] = useState('');
  const [customRoleTitle, setCustomRoleTitle] = useState('');
  const [expandedInstructionIds, setExpandedInstructionIds] = useState<Record<string, boolean>>({});

  const toggleRoleInstructions = (draftId: string) => {
    setExpandedInstructionIds((prev) => ({ ...prev, [draftId]: !prev[draftId] }));
  };

  const applyTemplate = (tpl: AITeamTemplate, jumpToReview = false) => {
    const roles = rolesFromTemplate(tpl);
    const defaultLead =
      tpl.roles.findIndex((r) => r.isDefaultLeader) >= 0
        ? roles[tpl.roles.findIndex((r) => r.isDefaultLeader)].draftId
        : roles[0]?.draftId || '';
    setTeamName(tpl.name);
    setTeamGoal(tpl.defaultGoal);
    setTeamCategory(tpl.category);
    setActiveTemplateId(tpl.id);
    setDraftRoles(roles);
    setLeaderDraftId(defaultLead);
    setBuilderError('');
    setTab('builder');
    setStep(jumpToReview ? 4 : 1);
  };

  useEffect(() => {
    if (!initialTemplateId) return;
    const found = AI_TEAM_TEMPLATES.find((t) => t.id === initialTemplateId);
    if (found) {
      applyTemplate(found, false);
    }
    onClearInitialTemplate?.();
  }, [initialTemplateId]);

  const selectedRoles = draftRoles.filter((r) => r.selected);
  const effectiveLeaderId =
    leaderDraftId && selectedRoles.some((r) => r.draftId === leaderDraftId)
      ? leaderDraftId
      : selectedRoles[0]?.draftId || '';

  const handleAutoDraftFromGoal = async () => {
    const desc = teamGoal.trim().length >= 10
      ? teamGoal.trim()
      : `${teamName.trim() || teamCategory} AI team to manage operations and deliverables.`;
    setPlanning(true);
    setBuilderError('');
    try {
      const res = await fetch('/api/planner/propose-team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: desc }),
      });
      const data = (await res.json()) as TeamProposal & { error?: string };
      if (!res.ok) {
        setBuilderError(data?.error || 'Could not auto-draft roles.');
        return;
      }
      const mapped: DraftTeamRole[] = (data.agents || []).map((a) => ({
        draftId: `prop-${a.tempId}-${Date.now()}`,
        name: a.name,
        assignedRole: a.role,
        department: a.department,
        description: a.description,
        instructions: `You are ${a.name}, acting as ${a.role}. ${a.description}`,
        capabilities: a.tools,
        tools: a.tools,
        permissions: a.permissions,
        dailyTaskLimit: a.dailyTaskLimit,
        monthlyCreditCap: a.monthlyCreditCap,
        selected: a.selected,
      }));
      if (mapped.length > 0) {
        setDraftRoles(mapped);
        setLeaderDraftId(mapped[0].draftId);
      }
    } catch {
      setBuilderError('Planner endpoint unreachable. You can still configure roles manually or pick a template.');
    } finally {
      setPlanning(false);
    }
  };

  const handleAddExistingAgent = (agentId: string) => {
    const ag = existingAgents.find((a) => a.id === agentId);
    if (!ag) return;
    if (draftRoles.some((r) => r.existingAgentId === ag.id)) return;
    const nextRole: DraftTeamRole = {
      draftId: `existing-${ag.id}`,
      existingAgentId: ag.id,
      name: ag.name,
      assignedRole: ag.role,
      department: ag.department,
      description: ag.description,
      instructions: ag.instructions,
      capabilities: ag.capabilities || [],
      tools: ag.tools || [],
      permissions: ag.permissions || [],
      dailyTaskLimit: ag.dailyTaskLimit || 20,
      monthlyCreditCap: ag.monthlyCreditCap || 250,
      selected: true,
    };
    setDraftRoles((prev) => [...prev, nextRole]);
    if (!effectiveLeaderId) setLeaderDraftId(nextRole.draftId);
  };

  const handleAddCustomRole = () => {
    if (customRoleName.trim().length < 2) {
      setBuilderError('Enter a name (at least 2 characters) for the custom AI role.');
      return;
    }
    setBuilderError('');
    const id = `custom-${Date.now()}`;
    const newRole: DraftTeamRole = {
      draftId: id,
      name: customRoleName.trim(),
      assignedRole: customRoleTitle.trim() || 'Specialist Agent',
      department: teamCategory,
      description: `Custom ${customRoleTitle.trim() || 'specialist'} supporting ${teamName || 'this AI team'}.`,
      instructions: `You are ${customRoleName.trim()}, acting as ${customRoleTitle.trim() || 'Specialist Agent'}. Team goal: ${teamGoal || 'Support workspace objectives.'}`,
      capabilities: ['Structured analysis', 'Draft deliverables'],
      tools: ['Task Planner', 'Draft Editor'],
      permissions: ['Draft internal deliverables', 'Requires human approval for external actions'],
      dailyTaskLimit: 20,
      monthlyCreditCap: 250,
      selected: true,
    };
    setDraftRoles((prev) => [...prev, newRole]);
    if (!effectiveLeaderId) setLeaderDraftId(id);
    setExpandedInstructionIds((prev) => ({ ...prev, [id]: true }));
    setCustomRoleName('');
    setCustomRoleTitle('');
  };

  const handleRemoveDraftRole = (draftId: string) => {
    setDraftRoles((prev) => prev.filter((r) => r.draftId !== draftId));
    if (leaderDraftId === draftId) setLeaderDraftId('');
  };

  const handleNextStep = () => {
    setBuilderError('');
    if (step === 1) {
      if (teamName.trim().length < 2) {
        setBuilderError('Enter a team name (at least 2 characters).');
        return;
      }
      if (teamGoal.trim().length < 6) {
        setBuilderError('Describe your team goal or work (at least 6 characters).');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (selectedRoles.length === 0) {
        setBuilderError('Select at least one AI agent role for this team.');
        return;
      }
      setStep(3);
    } else if (step === 3) {
      if (!effectiveLeaderId) {
        setBuilderError('Choose a team leader or AI Team Manager.');
        return;
      }
      setStep(4);
    }
  };

  const handleLaunchTeam = async () => {
    if (selectedRoles.length === 0) {
      setBuilderError('Select at least one AI agent before launching.');
      return;
    }
    setCreating(true);
    setBuilderError('');
    try {
      const createdTeamId = await onCreateTeam({
        name: teamName.trim(),
        goal: teamGoal.trim(),
        category: teamCategory,
        templateId: activeTemplateId,
        leaderDraftId: effectiveLeaderId,
        roles: selectedRoles,
      });
      if (createdTeamId) {
        setSelectedTeamId(createdTeamId);
        setTab('teams');
        setStep(1);
      } else {
        setBuilderError('Could not save team. Check your permissions and try again.');
      }
    } catch (err) {
      setBuilderError(err instanceof Error ? err.message : 'Failed to create AI team.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Team Builder & Teams"
        description={`Design intelligent AI teams in ${workspace.name}, pick ready-made templates, assign roles, and manage live execution results.`}
        actions={
          <button
            type="button"
            onClick={() => {
              setTab('builder');
              setStep(1);
              setActiveTemplateId(undefined);
            }}
            className={primaryButtonClass()}
          >
            <Plus className="h-4 w-4" />
            Build Your AI Team
          </button>
        }
      />

      {/* Primary Section Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
        <button
          type="button"
          onClick={() => setTab('builder')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'builder'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Guided Builder
        </button>
        <button
          type="button"
          onClick={() => setTab('templates')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'templates'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Team Templates ({AI_TEAM_TEMPLATES.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('teams')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'teams'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          My AI Teams ({aiTeams.length})
        </button>
      </div>

      {/* TAB 1: Guided 4-Step AI Team Builder */}
      {tab === 'builder' && (
        <div className="space-y-6">
          {/* Stepper */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { n: 1 as const, label: '1. Team & Goal' },
              { n: 2 as const, label: '2. Agents & Roles' },
              { n: 3 as const, label: '3. Team Leader' },
              { n: 4 as const, label: '4. Review & Launch' },
            ].map((s) => (
              <button
                key={s.n}
                type="button"
                onClick={() => {
                  setBuilderError('');
                  if (s.n < step) {
                    setStep(s.n);
                    return;
                  }
                  if (s.n >= 2 && (teamName.trim().length < 2 || teamGoal.trim().length < 6)) {
                    setBuilderError('Enter a team name (2+ chars) and team goal (6+ chars) before continuing.');
                    return;
                  }
                  if (s.n >= 3 && selectedRoles.length === 0) {
                    setBuilderError('Select at least one AI member role before continuing.');
                    return;
                  }
                  setStep(s.n);
                }}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold text-left transition-colors cursor-pointer ${
                  step === s.n
                    ? 'border-violet-600 bg-violet-600/10 text-violet-700 dark:text-violet-300'
                    : step > s.n
                    ? 'border-emerald-600/40 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] text-slate-500 dark:text-slate-400'
                }`}
              >
                {step > s.n ? <Check className="inline h-3.5 w-3.5 mr-1" /> : null}
                {s.label}
              </button>
            ))}
          </div>

          {builderError && (
            <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-xs text-rose-900 dark:text-rose-100">
              {builderError}
            </div>
          )}

          {/* Step 1 */}
          {step === 1 && (
            <section className={`${cardClass()} p-6 space-y-5`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Define your AI Team
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Give your team a clear name, goal, and category — or start from a template.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('templates')}
                  className={secondaryButtonClass()}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Browse 10 Templates
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="tb-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Team Name
                  </label>
                  <input
                    id="tb-name"
                    type="text"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="e.g. Growth Marketing Squad"
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label htmlFor="tb-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Team Category
                  </label>
                  <select
                    id="tb-cat"
                    value={teamCategory}
                    onChange={(e) => setTeamCategory(e.target.value as AITeamCategory)}
                    className={inputClass()}
                  >
                    {AI_TEAM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="tb-goal" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Goal or Work Description
                </label>
                <textarea
                  id="tb-goal"
                  rows={3}
                  value={teamGoal}
                  onChange={(e) => setTeamGoal(e.target.value)}
                  placeholder="Describe what this AI team should plan, automate, or produce together..."
                  className={inputClass()}
                />
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={handleNextStep} className={primaryButtonClass()}>
                  Next: Choose Agents & Roles
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}

          {/* Step 2 */}
          {step === 2 && (
            <section className={`${cardClass()} p-6 space-y-5`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Choose AI Agents & Assign Roles ({selectedRoles.length} selected)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Edit assigned roles, add existing workspace agents, create custom roles, or auto-draft roles from your goal.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={planning}
                  onClick={() => void handleAutoDraftFromGoal()}
                  className={secondaryButtonClass()}
                >
                  {planning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Auto-Draft Roles
                </button>
              </div>

              <NoticeStrip
                tone="info"
                title="Role Auto-Draft Uses Server Planner"
                message="Auto-Draft creates blueprint suggestions using the Demo Planner endpoint. You control which agents are included before launching."
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {draftRoles.map((role) => (
                  <div
                    key={role.draftId}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      role.selected
                        ? 'border-violet-500/60 bg-violet-50/30 dark:bg-violet-950/15'
                        : 'border-slate-200 dark:border-[#1E2942] opacity-65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`h-8 w-8 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 ${getAgentAvatarTone(
                            role.name
                          )}`}
                          aria-hidden="true"
                        >
                          {getAgentInitials(role.name)}
                        </div>
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {role.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={role.selected}
                            onChange={() =>
                              setDraftRoles((prev) =>
                                prev.map((r) =>
                                  r.draftId === role.draftId ? { ...r, selected: !r.selected } : r
                                )
                              )
                            }
                            className="h-4 w-4 accent-violet-600"
                          />
                          Include
                        </label>
                        {draftRoles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftRole(role.draftId)}
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            title={`Remove ${role.name}`}
                            aria-label={`Remove ${role.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Assigned Role
                      </label>
                      <input
                        type="text"
                        value={role.assignedRole}
                        onChange={(e) =>
                          setDraftRoles((prev) =>
                            prev.map((r) =>
                              r.draftId === role.draftId ? { ...r, assignedRole: e.target.value } : r
                            )
                          )
                        }
                        className={inputClass()}
                      />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {role.description}
                    </p>
                    {role.capabilities.length > 0 && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Skills: {role.capabilities.join(' · ')}
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-200/80 dark:border-[#1E2942]">
                      <button
                        type="button"
                        onClick={() => toggleRoleInstructions(role.draftId)}
                        className="w-full flex items-center justify-between gap-2 text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline min-h-[36px] cursor-pointer"
                      >
                        <span>Responsibilities, Skills & Instructions</span>
                        {expandedInstructionIds[role.draftId] ? (
                          <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                        )}
                      </button>
                      {expandedInstructionIds[role.draftId] && (
                        <div className="mt-2 space-y-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Responsibilities / Purpose
                            </label>
                            <textarea
                              rows={2}
                              value={role.description}
                              onChange={(e) =>
                                setDraftRoles((prev) =>
                                  prev.map((r) =>
                                    r.draftId === role.draftId
                                      ? { ...r, description: e.target.value }
                                      : r
                                  )
                                )
                              }
                              className={inputClass()}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Skills (comma-separated)
                            </label>
                            <input
                              type="text"
                              value={role.capabilities.join(', ')}
                              onChange={(e) =>
                                setDraftRoles((prev) =>
                                  prev.map((r) =>
                                    r.draftId === role.draftId
                                      ? {
                                          ...r,
                                          capabilities: e.target.value
                                            .split(',')
                                            .map((x) => x.trim())
                                            .filter(Boolean),
                                        }
                                      : r
                                  )
                                )
                              }
                              placeholder="e.g. Copywriting, SEO, Campaign Strategy"
                              className={inputClass()}
                            />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                Instructions & Personality
                              </label>
                              <CopyPromptButton text={role.instructions} label="Copy Prompt" size="xs" />
                            </div>
                            <textarea
                              rows={3}
                              aria-label={`Task instructions for ${role.name}`}
                              value={role.instructions}
                              onChange={(e) =>
                                setDraftRoles((prev) =>
                                  prev.map((r) =>
                                    r.draftId === role.draftId
                                      ? { ...r, instructions: e.target.value }
                                      : r
                                  )
                                )
                              }
                              placeholder="Define deliverables, tone, constraints, and formatting rules for this role..."
                              className={inputClass()}
                            />
                            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {role.instructions.trim().length} chars · Used when executing assigned tasks
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Existing or Custom Role */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-[#1E2942]">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Add Existing Workspace Agent
                  </div>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleAddExistingAgent(e.target.value);
                        e.target.value = '';
                      }
                    }}
                    className={inputClass()}
                  >
                    <option value="">Select an agent from workspace...</option>
                    {existingAgents.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name} ({ag.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Add Custom AI Role
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customRoleName}
                      onChange={(e) => setCustomRoleName(e.target.value)}
                      placeholder="Agent name"
                      className={inputClass()}
                    />
                    <input
                      type="text"
                      value={customRoleTitle}
                      onChange={(e) => setCustomRoleTitle(e.target.value)}
                      placeholder="Role title"
                      className={inputClass()}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomRole}
                      className={secondaryButtonClass()}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button type="button" onClick={() => setStep(1)} className={secondaryButtonClass()}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button type="button" onClick={handleNextStep} className={primaryButtonClass()}>
                  Next: Choose Team Leader
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}

          {/* Step 3 */}
          {step === 3 && (
            <section className={`${cardClass()} p-6 space-y-5`}>
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Designate Team Leader / AI Team Manager
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Choose which AI agent coordinates responsibilities, synthesizes results, and leads this team.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {selectedRoles.map((r) => {
                  const isLead = r.draftId === effectiveLeaderId;
                  return (
                    <button
                      key={r.draftId}
                      type="button"
                      onClick={() => setLeaderDraftId(r.draftId)}
                      className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                        isLead
                          ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/20'
                          : 'border-slate-200 dark:border-[#1E2942] bg-slate-50/60 dark:bg-[#090E1C] hover:border-violet-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`h-8 w-8 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 ${getAgentAvatarTone(
                              r.name
                            )}`}
                            aria-hidden="true"
                          >
                            {getAgentInitials(r.name)}
                          </div>
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {r.name}
                          </span>
                        </div>
                        {isLead && <Crown className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />}
                      </div>
                      <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        {r.assignedRole}
                      </div>
                      <div className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        {isLead ? 'Selected Team Leader' : 'Click to set as leader'}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button type="button" onClick={() => setStep(2)} className={secondaryButtonClass()}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button type="button" onClick={handleNextStep} className={primaryButtonClass()}>
                  Next: Review & Launch
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}

          {/* Step 4: Review & Launch */}
          {step === 4 && (
            <section className={`${cardClass()} p-6 space-y-5`}>
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Review Your AI Team Before Launch
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Confirm your team details and role assignments. Launching saves this team in {workspace.name} and opens your AI Team Dashboard.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-5 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-violet-700 dark:text-violet-400">{teamCategory}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400">{selectedRoles.length} AI Agents</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Leader: {selectedRoles.find((r) => r.draftId === effectiveLeaderId)?.name || 'Auto-selected'}
                    </span>
                  </div>
                  <div className="text-xl font-semibold text-slate-900 dark:text-slate-100">{teamName}</div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{teamGoal}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-[#1E2942] text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Combined Daily Limit</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {selectedRoles.reduce((sum, r) => sum + (r.dailyTaskLimit || 0), 0)} tasks / day
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Monthly Credit Cap</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {selectedRoles.reduce((sum, r) => sum + (r.monthlyCreditCap || 0), 0).toLocaleString()} credits
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Safety Guardrail</div>
                    <div className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      Human approval for external actions
                    </div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-[#1E2942] rounded-xl border border-slate-200 dark:border-[#1E2942] overflow-hidden">
                {selectedRoles.map((r) => {
                  const isLead = r.draftId === effectiveLeaderId;
                  return (
                    <div key={r.draftId} className="px-4 py-3.5 flex flex-col gap-1.5 bg-white dark:bg-[#0F1629]">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                            <span className="truncate">{r.name}</span>
                            {isLead && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                <Crown className="h-3 w-3" />
                                AI Team Manager
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{r.assignedRole}</div>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                          {r.existingAgentId ? 'Existing Agent' : 'New Agent'} · {r.dailyTaskLimit}/day
                        </span>
                      </div>
                      {r.instructions && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          Instructions: {r.instructions}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button type="button" onClick={() => setStep(3)} className={secondaryButtonClass()}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleLaunchTeam()}
                  className={primaryButtonClass()}
                >
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
                  {creating ? 'Launching Team…' : 'Save & Launch AI Team'}
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: 10 Ready-Made Team Templates */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {AI_TEAM_TEMPLATES.map((tpl) => (
            <div key={tpl.id} className={`${cardClass()} p-6 flex flex-col justify-between`}>
              <div>
                <div className="text-xs font-semibold text-violet-700 dark:text-violet-400">
                  {tpl.category} · {tpl.roles.length} Roles
                </div>
                <h2 className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {tpl.name}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tpl.purpose}
                </p>
                <ul className="mt-4 pt-3 border-t border-slate-200 dark:border-[#1E2942] space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {tpl.roles.map((r) => (
                    <li key={r.id}>
                      • <span className="font-medium text-slate-800 dark:text-slate-200">{r.name}</span> — {r.role}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => applyTemplate(tpl, false)}
                className={`${primaryButtonClass()} w-full mt-5`}
              >
                Use Template
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: AI Team Dashboard */}
      {tab === 'teams' && (
        <div className="space-y-4">
          {aiTeams.length > 0 && tasks.filter((t) => aiTeams.some((tm) => tm.id === t.projectId)).length === 0 && (
            <div className={`${cardClass()} p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Ready for your first team task
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    1. Pick a team below · 2. Assign a concrete goal to an agent or whole team · 3. Run in Live AI Engine or Simulated Demo mode and review the result.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ai-manager')}
                className={`${secondaryButtonClass()} text-xs`}
              >
                Open AI Manager
              </button>
            </div>
          )}
          <AITeamDashboard
            teams={aiTeams}
            agents={existingAgents}
            tasks={tasks}
            outputs={outputs}
            providerStatus={providerStatus}
            defaultMode={defaultMode}
            actorRole={actorRole}
            canManage={canManage}
            selectedTeamId={selectedTeamId}
            onSelectTeam={(id) => setSelectedTeamId(id)}
            onStartNewTeam={() => {
              setTab('builder');
              setStep(1);
            }}
            onUpdateTeam={onUpdateTeam}
            onArchiveTeam={onArchiveTeam}
            onAddTeamMember={onAddTeamMember}
            onUpdateTeamMember={onUpdateTeamMember}
            onRemoveTeamMember={onRemoveTeamMember}
            onCreateTeamTask={onCreateTeamTask}
            onRunTask={onRunTask}
            onRunTeamSprint={onRunTeamSprint}
            onMarkTaskCompleted={onMarkTaskCompleted}
            onSelectTask={onSelectTask}
            onSelectAgent={onSelectAgent}
            onNavigate={onNavigate}
          />
        </div>
      )}
    </div>
  );
}
