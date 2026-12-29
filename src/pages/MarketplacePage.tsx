import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Copy,
  Edit3,
  Flag,
  Layers,
  Loader2,
  Lock,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { WORKFLOW_TEMPLATES, type WorkflowTemplateDef } from '../data/workflowTemplates';
import type {
  AIAgent,
  AgentSkillDef,
  ExecutionMode,
  GlobalMarketplaceAgent,
  GlobalMarketplaceCategory,
  MarketplacePermissionOption,
  MarketplaceTemplate,
  ProviderHealthInfo,
  WorkflowDraft,
} from '../types';
import { CustomAgentBuilderModal } from '../components/CustomAgentBuilderModal';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatTimeAgo,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const DEFAULT_CATEGORIES: GlobalMarketplaceCategory[] = [
  'Business',
  'Marketing',
  'Sales',
  'Research',
  'Content Creation',
  'Social Media',
  'Customer Support',
  'Programming',
  'Design',
  'Productivity',
  'Data Analysis',
  'Personal Assistant',
];

const WORKFLOW_CATEGORIES: ('All' | WorkflowTemplateDef['category'])[] = [
  'All',
  'Customer',
  'Content',
  'Marketing',
  'Support',
  'Projects',
  'Research',
  'Governance',
  'Reporting',
];

export function MarketplacePage({
  workspaceId,
  agents,
  aiTeams = [],
  providerStatus = null,
  defaultExecutionMode = 'demo_simulated',
  isAuthenticated = false,
  getAuthHeaders,
  onInstallTemplate,
  onAddMarketplaceAgentToTeam,
  onUseWorkflowTemplate,
  onUpdateAgent,
  onNotify,
}: {
  workspaceId: string;
  agents: AIAgent[];
  aiTeams?: { id: string; name: string }[];
  providerStatus?: ProviderHealthInfo | null;
  defaultExecutionMode?: ExecutionMode;
  isAuthenticated?: boolean;
  getAuthHeaders?: () => Promise<Record<string, string>> | Record<string, string>;
  onInstallTemplate: (template: MarketplaceTemplate) => void;
  onAddMarketplaceAgentToTeam?: (input: {
    marketplaceAgent: GlobalMarketplaceAgent;
    assignedRole: string;
    teamProjectId?: string;
  }) => void;
  onUseWorkflowTemplate?: (draft: WorkflowDraft) => Promise<void> | void;
  onUpdateAgent?: (id: string, patch: Partial<AIAgent>) => void;
  onNotify?: (type: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const safeAuthHeaders = useCallback(
    async () => (getAuthHeaders ? await getAuthHeaders() : {}),
    [getAuthHeaders]
  );

  const [tab, setTab] = useState<'discover' | 'mine' | 'skills' | 'workflows'>('discover');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [catalog, setCatalog] = useState<GlobalMarketplaceAgent[]>([]);
  const [categories, setCategories] = useState<GlobalMarketplaceCategory[]>(DEFAULT_CATEGORIES);
  const [skills, setSkills] = useState<AgentSkillDef[]>([]);
  const [permissions, setPermissions] = useState<MarketplacePermissionOption[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | GlobalMarketplaceCategory>('All');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [wfCategory, setWfCategory] = useState<'All' | WorkflowTemplateDef['category']>('All');

  // Builder Modal
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderMode, setBuilderMode] = useState<'create' | 'edit'>('create');
  const [editingAgent, setEditingAgent] = useState<GlobalMarketplaceAgent | null>(null);

  // Detail / Test / Rate / Report / Team Modal
  const [selectedAgent, setSelectedAgent] = useState<GlobalMarketplaceAgent | null>(null);
  const [installRole, setInstallRole] = useState('');
  const [installTeamId, setInstallTeamId] = useState('');
  const [testInput, setTestInput] = useState('');
  const [testMode, setTestMode] = useState<ExecutionMode>(
    providerStatus?.configured ? defaultExecutionMode : 'demo_simulated'
  );
  const [testingAgent, setTestingAgent] = useState(false);
  const [agentTestResult, setAgentTestResult] = useState<{
    text: string;
    isSimulated: boolean;
    provider: string;
  } | null>(null);
  const [agentTestError, setAgentTestError] = useState('');

  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<'unsafe_instructions' | 'spam' | 'misleading' | 'inappropriate' | 'other'>('misleading');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Skills Interactive Runner
  const [targetAgentId, setTargetAgentId] = useState<string>(agents[0]?.id || '');
  const [activeSkillId, setActiveSkillId] = useState<string>('');
  const [skillInputJson, setSkillInputJson] = useState<string>('{}');
  const [skillRunning, setSkillRunning] = useState(false);
  const [skillRunOutput, setSkillRunOutput] = useState<{
    ok: boolean;
    text: string;
    durationMs?: number;
  } | null>(null);

  const fetchMarketplace = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const headers = await safeAuthHeaders();
      const [agentsRes, skillsRes] = await Promise.all([
        fetch('/api/marketplace/agents', { headers }),
        fetch('/api/marketplace/skills'),
      ]);
      const agentsData = await agentsRes.json();
      const skillsData = await skillsRes.json();
      if (!agentsRes.ok) {
        setLoadError(agentsData?.error || 'Could not load marketplace catalog.');
        return;
      }
      if (Array.isArray(agentsData.agents)) setCatalog(agentsData.agents);
      if (Array.isArray(agentsData.categories) && agentsData.categories.length > 0) {
        setCategories(agentsData.categories);
      }
      if (Array.isArray(agentsData.permissions)) setPermissions(agentsData.permissions);
      if (skillsRes.ok && Array.isArray(skillsData.skills)) {
        setSkills(skillsData.skills);
        if (!activeSkillId && skillsData.skills[0]) {
          setActiveSkillId(skillsData.skills[0].id);
          setSkillInputJson(JSON.stringify(skillsData.skills[0].sampleInput || {}, null, 2));
        }
      }
    } catch {
      setLoadError('Unable to reach marketplace server. Please check your connection and retry.');
    } finally {
      setLoading(false);
    }
  }, [safeAuthHeaders, activeSkillId]);

  useEffect(() => {
    void fetchMarketplace();
  }, [fetchMarketplace]);

  const filteredDiscover = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((a) => {
      if (selectedCategory !== 'All' && a.category !== selectedCategory) return false;
      if (verifiedOnly && a.verifiedExecutionStatus !== 'verified') return false;
      if (q) {
        const skillNames = a.skillIds
          .map((id) => skills.find((s) => s.id === id)?.name || '')
          .join(' ');
        const text = [
          a.name,
          a.role,
          a.category,
          a.description,
          a.capabilities.join(' '),
          a.supportedTasks.join(' '),
          skillNames,
        ]
          .join(' ')
          .toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, searchQuery, selectedCategory, verifiedOnly, skills]);

  const myAgents = useMemo(() => catalog.filter((a) => a.isOwner && !a.isOfficial), [catalog]);

  const filteredWorkflows =
    wfCategory === 'All'
      ? WORKFLOW_TEMPLATES
      : WORKFLOW_TEMPLATES.filter((w) => w.category === wfCategory);

  const selectedWorkspaceAgent = agents.find((a) => a.id === targetAgentId) || agents[0];
  const activeSkill = skills.find((s) => s.id === activeSkillId) || skills[0];

  const openAgentDetails = (ag: GlobalMarketplaceAgent) => {
    setSelectedAgent(ag);
    setInstallRole(ag.role);
    setInstallTeamId('');
    setTestInput(
      ag.supportedTasks[0]
        ? `Sample request: ${ag.supportedTasks[0]}`
        : `Demonstrate your ${ag.category} capabilities in a short structured response.`
    );
    setAgentTestResult(null);
    setAgentTestError('');
    setReportOpen(false);
    setReportDetails('');
    setRatingScore(ag.userRating || 5);
    setRatingComment('');
  };

  const handleSavedAgent = (saved: GlobalMarketplaceAgent) => {
    setCatalog((prev) => {
      const idx = prev.findIndex((a) => a.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    if (selectedAgent?.id === saved.id) setSelectedAgent(saved);
    setTab('mine');
    onNotify?.('success', `Saved "${saved.name}" (${saved.visibility}).`);
  };

  const handleDuplicate = async (ag: GlobalMarketplaceAgent) => {
    if (!isAuthenticated) {
      onNotify?.('warning', 'Sign in to duplicate marketplace agents into your custom library.');
      return;
    }
    try {
      const headers = await safeAuthHeaders();
      const res = await fetch(`/api/marketplace/agents/${encodeURIComponent(ag.id)}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify?.('warning', data?.error || 'Could not duplicate agent.');
        return;
      }
      if (data.agent) {
        handleSavedAgent(data.agent as GlobalMarketplaceAgent);
        onNotify?.('success', `Created private copy "${data.agent.name}".`);
      }
    } catch {
      onNotify?.('warning', 'Network error duplicating agent.');
    }
  };

  const handleDelete = async (ag: GlobalMarketplaceAgent) => {
    try {
      const headers = await safeAuthHeaders();
      const res = await fetch(`/api/marketplace/agents/${encodeURIComponent(ag.id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify?.('warning', data?.error || 'Could not delete agent.');
        return;
      }
      setCatalog((prev) => prev.filter((item) => item.id !== ag.id));
      if (selectedAgent?.id === ag.id) setSelectedAgent(null);
      onNotify?.('success', `Deleted "${ag.name}".`);
    } catch {
      onNotify?.('warning', 'Network error deleting agent.');
    }
  };

  const handleRunAgentTest = async () => {
    if (!selectedAgent) return;
    setAgentTestError('');
    setAgentTestResult(null);
    setTestingAgent(true);
    try {
      const headers = await safeAuthHeaders();
      const res = await fetch(`/api/marketplace/agents/${encodeURIComponent(selectedAgent.id)}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          workspaceId,
          taskInput: testInput.trim(),
          mode: testMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAgentTestError(data?.error || 'Agent execution test failed.');
        return;
      }
      setAgentTestResult({
        text: data.result?.output || data.result?.content || JSON.stringify(data.result, null, 2),
        isSimulated: Boolean(data.result?.isSimulated),
        provider: data.result?.provider || (testMode === 'live' ? 'AI Engine' : 'Simulated Demo'),
      });
      if (data.agent) {
        setCatalog((prev) => prev.map((a) => (a.id === data.agent.id ? data.agent : a)));
        setSelectedAgent(data.agent);
      }
    } catch {
      setAgentTestError('Unable to reach agent execution endpoint.');
    } finally {
      setTestingAgent(false);
    }
  };

  const handleAddToTeam = async (ag: GlobalMarketplaceAgent) => {
    const roleToAssign = installRole.trim() || ag.role;
    if (isAuthenticated) {
      try {
        const headers = await safeAuthHeaders();
        const res = await fetch(`/api/marketplace/agents/${encodeURIComponent(ag.id)}/install`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ workspaceId }),
        });
        const data = await res.json();
        if (res.ok && data.agent) {
          setCatalog((prev) => prev.map((a) => (a.id === data.agent.id ? data.agent : a)));
          if (selectedAgent?.id === ag.id) setSelectedAgent(data.agent);
        }
      } catch {
        // non-blocking install counter sync
      }
    }

    if (onAddMarketplaceAgentToTeam) {
      onAddMarketplaceAgentToTeam({
        marketplaceAgent: ag,
        assignedRole: roleToAssign,
        teamProjectId: installTeamId || undefined,
      });
    } else {
      onInstallTemplate({
        id: ag.id,
        category: 'Operations',
        name: ag.name,
        role: roleToAssign,
        description: ag.description,
        instructions: ag.instructions,
        capabilities: ag.capabilities.slice(0, 12),
        responsibilities: ag.supportedTasks.slice(0, 6),
        tools: ag.capabilities.slice(0, 4),
        permissions: ag.permissions,
        dailyTaskLimit: ag.dailyTaskLimit,
        monthlyCreditCap: ag.monthlyCreditCap,
        estimatedDemoCredits: 10,
      });
    }
  };

  const handleSubmitRating = async () => {
    if (!selectedAgent) return;
    if (!isAuthenticated) {
      onNotify?.('warning', 'Sign in to submit a genuine community rating.');
      return;
    }
    setSubmittingRating(true);
    try {
      const headers = await safeAuthHeaders();
      const res = await fetch(`/api/marketplace/agents/${encodeURIComponent(selectedAgent.id)}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ score: ratingScore, comment: ratingComment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify?.('warning', data?.error || 'Could not submit rating.');
        return;
      }
      if (data.agent) {
        setCatalog((prev) => prev.map((a) => (a.id === data.agent.id ? data.agent : a)));
        setSelectedAgent(data.agent);
        setRatingComment('');
        onNotify?.('success', 'Thank you — your rating was saved.');
      }
    } catch {
      onNotify?.('warning', 'Network error saving rating.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!selectedAgent) return;
    if (!isAuthenticated) {
      onNotify?.('warning', 'Sign in to report an inappropriate agent.');
      return;
    }
    setSubmittingReport(true);
    try {
      const headers = await safeAuthHeaders();
      const res = await fetch(`/api/marketplace/agents/${encodeURIComponent(selectedAgent.id)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ reason: reportReason, details: reportDetails.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify?.('warning', data?.error || 'Could not submit report.');
        return;
      }
      setReportOpen(false);
      setReportDetails('');
      setCatalog((prev) =>
        prev.map((a) =>
          a.id === selectedAgent.id ? { ...a, reportCount: data.reportCount ?? a.reportCount + 1 } : a
        )
      );
      setSelectedAgent((prev) =>
        prev ? { ...prev, reportCount: data.reportCount ?? prev.reportCount + 1 } : prev
      );
      onNotify?.('success', 'Report submitted for safety review.');
    } catch {
      onNotify?.('warning', 'Network error submitting report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleExecuteSkillLive = async () => {
    if (!activeSkill) return;
    setSkillRunOutput(null);
    let parsedInput: Record<string, unknown>;
    try {
      parsedInput = JSON.parse(skillInputJson) as Record<string, unknown>;
    } catch {
      setSkillRunOutput({ ok: false, text: 'Invalid JSON in skill input box.' });
      return;
    }
    setSkillRunning(true);
    try {
      const headers = await safeAuthHeaders();
      const res = await fetch(`/api/marketplace/skills/${encodeURIComponent(activeSkill.id)}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ input: parsedInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSkillRunOutput({
          ok: false,
          text: data?.error || 'Skill execution failed.',
        });
        return;
      }
      setSkillRunOutput({
        ok: true,
        text: data.formattedPreview || JSON.stringify(data.output, null, 2),
        durationMs: data.durationMs,
      });
    } catch {
      setSkillRunOutput({ ok: false, text: 'Network error executing skill.' });
    } finally {
      setSkillRunning(false);
    }
  };

  const handleAttachSkillToWorkspaceAgent = (skill: AgentSkillDef) => {
    if (!selectedWorkspaceAgent || !onUpdateAgent) {
      onNotify?.('warning', 'Create or select a workspace AI agent first to attach this skill.');
      return;
    }
    const existingCaps = selectedWorkspaceAgent.capabilities || [];
    const nextCaps = existingCaps.includes(skill.name)
      ? existingCaps
      : [...existingCaps, skill.name].slice(0, 12);
    const alreadyHasInst = selectedWorkspaceAgent.instructions.includes(skill.instructionSnippet);
    const nextInst = alreadyHasInst
      ? selectedWorkspaceAgent.instructions
      : `${selectedWorkspaceAgent.instructions}\n\n[Skill: ${skill.name}]\n${skill.instructionSnippet}`.slice(0, 2200);
    onUpdateAgent(selectedWorkspaceAgent.id, {
      capabilities: nextCaps,
      instructions: nextInst,
    });
    onNotify?.(
      'success',
      alreadyHasInst
        ? `"${skill.name}" is already attached to ${selectedWorkspaceAgent.name}.`
        : `Attached "${skill.name}" to ${selectedWorkspaceAgent.name}.`
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Global AI Agent Marketplace"
        description="Discover real AI agents across 12 categories, test them before adding to your team, build and publish custom agents with explicit permission, and run schema-validated skills."
        actions={
          <button
            type="button"
            onClick={() => {
              if (!isAuthenticated) {
                onNotify?.('warning', 'Sign in first to create and save custom marketplace agents.');
                return;
              }
              setBuilderMode('create');
              setEditingAgent(null);
              setBuilderOpen(true);
            }}
            className={primaryButtonClass()}
          >
            <Plus className="h-4 w-4" />
            Create Custom Agent
          </button>
        }
      />

      <NoticeStrip
        tone="info"
        title="Real Permissions & Honest Verification"
        message="Private agents remain strictly visible only to their owner. Verified execution status turns active only after a real execution succeeds, and community ratings come solely from signed-in users."
      />

      {/* Primary Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
        <button
          type="button"
          onClick={() => setTab('discover')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'discover'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          Discover Agents ({catalog.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('mine')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'mine'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          My Custom Agents ({myAgents.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('skills')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'skills'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Real Skills ({skills.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('workflows')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'workflows'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Workflow Templates ({WORKFLOW_TEMPLATES.length})
        </button>
      </div>

      {loading ? (
        <LoadingState label="Loading marketplace catalog and skills…" />
      ) : loadError ? (
        <ErrorState
          title="Could not load marketplace"
          message={loadError}
          onRetry={() => void fetchMarketplace()}
        />
      ) : (
        <>
          {/* DISCOVER TAB */}
          {tab === 'discover' && (
            <div className="space-y-5">
              {/* Search & Filter Controls */}
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search agents by name, role, capability, or skill…"
                    className={`${inputClass()} pl-9`}
                  />
                </div>
                <select
                  aria-label="Filter by category"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as 'All' | GlobalMarketplaceCategory)}
                  className={`${inputClass()} sm:w-52`}
                >
                  <option value="All">All 12 Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 px-3 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedOnly}
                    onChange={(e) => setVerifiedOnly(e.target.checked)}
                    className="h-4 w-4 accent-violet-600"
                  />
                  Verified runs only
                </label>
              </div>

              {filteredDiscover.length === 0 ? (
                <EmptyState
                  title="No matching agents found"
                  description="Try clearing your search filter or create a custom AI agent tailored to your workflow."
                  actionLabel="Reset filters"
                  onAction={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                    setVerifiedOnly(false);
                  }}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredDiscover.map((ag) => (
                    <article
                      key={ag.id}
                      className={`${cardClass()} p-5 flex flex-col justify-between gap-4 hover:border-violet-500/60 transition-colors`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-violet-700 dark:text-violet-400 truncate">
                            {ag.category}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                            {ag.visibility === 'private' ? 'Private' : ag.isOfficial ? 'Official' : 'Community'}
                          </span>
                        </div>
                        <h2 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {ag.name}
                        </h2>
                        <div className="mt-1">
                          <MetaLine
                            items={[
                              ag.role,
                              ag.verifiedExecutionStatus === 'verified' ? `Verified (${ag.executionCount} runs)` : 'Unverified',
                              ag.averageRating !== null ? `★ ${ag.averageRating} (${ag.ratingCount})` : 'No ratings yet',
                            ]}
                          />
                        </div>
                        <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                          {ag.description}
                        </p>
                        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#1E2942] space-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <div className="truncate">
                            <span className="font-medium text-slate-700 dark:text-slate-200">Capabilities: </span>
                            {ag.capabilities.slice(0, 3).join(', ') || 'General'}
                          </div>
                          <div className="truncate">
                            <span className="font-medium text-slate-700 dark:text-slate-200">Skills: </span>
                            {ag.skillIds.length > 0
                              ? ag.skillIds.map((sid) => skills.find((s) => s.id === sid)?.name || sid).join(', ')
                              : 'None attached'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openAgentDetails(ag)}
                          className={`${primaryButtonClass()} flex-1 text-xs`}
                        >
                          View & Add to Team
                        </button>
                        <button
                          type="button"
                          title="Duplicate as private custom agent"
                          onClick={() => void handleDuplicate(ag)}
                          className={`${secondaryButtonClass()} px-3`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MY CUSTOM AGENTS TAB */}
          {tab === 'mine' && (
            <div className="space-y-4">
              {!isAuthenticated ? (
                <EmptyState
                  title="Sign in to manage your custom agents"
                  description="Your private and published custom agents are tied to your account for ownership and access control."
                />
              ) : myAgents.length === 0 ? (
                <EmptyState
                  title="No custom agents created yet"
                  description="Build your first custom AI agent with tailored instructions, real skills, and explicit public/private sharing controls."
                  actionLabel="Create Custom Agent"
                  onAction={() => {
                    setBuilderMode('create');
                    setEditingAgent(null);
                    setBuilderOpen(true);
                  }}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {myAgents.map((ag) => (
                    <article key={ag.id} className={`${cardClass()} p-5 flex flex-col justify-between gap-4`}>
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-violet-700 dark:text-violet-400">{ag.category}</span>
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {ag.visibility === 'public' ? 'Public' : 'Private'}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          {ag.name}
                        </h3>
                        <div className="mt-1">
                          <MetaLine
                            items={[
                              ag.verifiedExecutionStatus === 'verified' ? 'Verified' : 'Unverified',
                              `${ag.executionCount} test runs`,
                              formatTimeAgo(ag.updatedAt),
                            ]}
                          />
                        </div>
                        <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                          {ag.description}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-[#1E2942]">
                        <button
                          type="button"
                          onClick={() => openAgentDetails(ag)}
                          className={`${primaryButtonClass()} text-xs flex-1`}
                        >
                          Open / Test
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${ag.name}`}
                          onClick={() => {
                            setBuilderMode('edit');
                            setEditingAgent(ag);
                            setBuilderOpen(true);
                          }}
                          className={`${secondaryButtonClass()} px-3`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Duplicate ${ag.name}`}
                          onClick={() => void handleDuplicate(ag)}
                          className={`${secondaryButtonClass()} px-3`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${ag.name}`}
                          onClick={() => void handleDelete(ag)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* REAL SKILLS TAB */}
          {tab === 'skills' && (
            <div className="space-y-5">
              <div className={`${cardClass()} p-4 flex flex-col sm:flex-row sm:items-center gap-3`}>
                <label htmlFor="skill-target-agent" className="text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                  Attach skill to workspace agent:
                </label>
                <select
                  id="skill-target-agent"
                  value={selectedWorkspaceAgent?.id || ''}
                  onChange={(e) => setTargetAgentId(e.target.value)}
                  className={`${inputClass()} sm:max-w-xs`}
                >
                  {agents.length === 0 ? (
                    <option value="">No agents available</option>
                  ) : (
                    agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.role})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {skills.map((skill) => {
                    const active = activeSkill?.id === skill.id;
                    return (
                      <div
                        key={skill.id}
                        className={`${cardClass()} p-5 flex flex-col justify-between gap-4 ${
                          active ? 'border-violet-600' : ''
                        }`}
                      >
                        <div>
                          <div className="text-xs font-medium text-violet-700 dark:text-violet-400">
                            {skill.category} · Real Handler
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                            {skill.name}
                          </h3>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {skill.description}
                          </p>
                          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#1E2942] space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <div>
                              <span className="font-semibold text-slate-700 dark:text-slate-200">Input: </span>
                              {skill.inputSchema.map((f) => `${f.name} (${f.type})`).join(', ')}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-700 dark:text-slate-200">Output: </span>
                              {skill.outputSchema.map((f) => f.name).join(', ')}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-700 dark:text-slate-200">Permissions: </span>
                              {skill.requiredPermissions.join(', ')}
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSkillId(skill.id);
                              setSkillInputJson(JSON.stringify(skill.sampleInput || {}, null, 2));
                              setSkillRunOutput(null);
                            }}
                            className={`${secondaryButtonClass()} flex-1 text-xs`}
                          >
                            <Play className="h-3.5 w-3.5" />
                            Test Skill
                          </button>
                          <button
                            type="button"
                            disabled={!selectedWorkspaceAgent}
                            onClick={() => handleAttachSkillToWorkspaceAgent(skill)}
                            className={`${primaryButtonClass()} text-xs`}
                          >
                            Attach
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Skill Execution Tester */}
                <div className={`lg:col-span-5 ${cardClass()} p-5 space-y-4 h-fit lg:sticky lg:top-20`}>
                  <div>
                    <div className="text-xs font-semibold text-violet-700 dark:text-violet-400">
                      Interactive Skill Runner
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {activeSkill ? activeSkill.name : 'Select a skill'}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Executes the real server handler with input schema validation and error handling.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="skill-json-in" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Input JSON Payload
                    </label>
                    <textarea
                      id="skill-json-in"
                      rows={7}
                      value={skillInputJson}
                      onChange={(e) => setSkillInputJson(e.target.value)}
                      className={`${inputClass()} font-mono text-xs`}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={skillRunning || !activeSkill}
                    onClick={() => void handleExecuteSkillLive()}
                    className={`${primaryButtonClass()} w-full`}
                  >
                    {skillRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                    {skillRunning ? 'Executing…' : 'Execute Skill'}
                  </button>
                  {skillRunOutput && (
                    <div
                      className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                        skillRunOutput.ok
                          ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-900 dark:text-slate-100'
                          : 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-100'
                      }`}
                    >
                      <div className="font-semibold flex items-center justify-between">
                        <span>{skillRunOutput.ok ? 'Execution Succeeded' : 'Execution Error'}</span>
                        {skillRunOutput.durationMs ? (
                          <span className="tabular-nums opacity-75">{skillRunOutput.durationMs}ms</span>
                        ) : null}
                      </div>
                      <pre className="whitespace-pre-wrap font-mono text-[11px] max-h-60 overflow-y-auto leading-relaxed">
                        {skillRunOutput.text}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* WORKFLOW TEMPLATES TAB */}
          {tab === 'workflows' && (
            <>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
                {WORKFLOW_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setWfCategory(cat)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      wfCategory === cat
                        ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredWorkflows.map((tpl) => {
                  const preview = tpl.buildDraft(workspaceId);
                  return (
                    <div key={tpl.id} className={`${cardClass()} p-6 flex flex-col justify-between`}>
                      <div>
                        <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          {tpl.category}
                        </div>
                        <h2 className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {tpl.name}
                        </h2>
                        <div className="mt-1">
                          <MetaLine
                            items={[
                              `Trigger: ${tpl.triggerType.replace(/_/g, ' ')}`,
                              `${preview.nodes.length} nodes`,
                            ]}
                          />
                        </div>
                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {tpl.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onUseWorkflowTemplate?.(tpl.buildDraft(workspaceId))}
                        className={`${primaryButtonClass()} w-full mt-6`}
                      >
                        <Plus className="h-4 w-4" />
                        Install in Automation Studio
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {/* Agent Detail, Test, Add-to-Team, Ratings & Report Modal */}
      {selectedAgent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedAgent(null);
          }}
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] shadow-2xl">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] bg-white/95 dark:bg-[#0F1629]/95 backdrop-blur">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-violet-700 dark:text-violet-400 font-semibold">
                  <span>{selectedAgent.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedAgent.visibility === 'private' ? 'Private' : 'Public'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedAgent.verifiedExecutionStatus === 'verified'
                      ? `Verified (${selectedAgent.executionCount} runs)`
                      : 'Unverified'}
                  </span>
                </div>
                <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {selectedAgent.name}
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  By {selectedAgent.ownerDisplayName} · {selectedAgent.role}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close agent details"
                onClick={() => setSelectedAgent(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#17223B] shrink-0 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedAgent.description}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-3.5 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Input Requirement</div>
                  <div className="text-slate-600 dark:text-slate-400">{selectedAgent.inputRequirement}</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-3.5 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Output Requirement</div>
                  <div className="text-slate-600 dark:text-slate-400">{selectedAgent.outputRequirement}</div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Supported Tasks: </span>
                  <span className="text-slate-600 dark:text-slate-400">
                    {selectedAgent.supportedTasks.join(' · ') || 'General tasks'}
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-slate-600 dark:text-slate-400">
                    Permissions: {selectedAgent.permissions.join(', ')}
                  </span>
                </div>
              </div>

              {/* Add to AI Team / Workspace */}
              <div className="rounded-xl border border-violet-200 dark:border-violet-800/50 bg-violet-50/50 dark:bg-violet-950/20 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Users className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  Add to Workspace & Optional AI Team
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Assigned Role
                    </label>
                    <input
                      type="text"
                      value={installRole}
                      onChange={(e) => setInstallRole(e.target.value)}
                      className={inputClass()}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Assign to Team (optional)
                    </label>
                    <select
                      value={installTeamId}
                      onChange={(e) => setInstallTeamId(e.target.value)}
                      className={inputClass()}
                    >
                      <option value="">Workspace Agent Library only</option>
                      {aiTeams.map((tm) => (
                        <option key={tm.id} value={tm.id}>
                          Team: {tm.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleAddToTeam(selectedAgent)}
                  className={`${primaryButtonClass()} w-full`}
                >
                  <Plus className="h-4 w-4" />
                  {installTeamId ? 'Add Agent & Assign to Team' : 'Add Agent to Workspace'}
                </button>
              </div>

              {/* Run Real Execution Verification Test */}
              <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-[#1E2942]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Test Execution (Updates Verified Status)
                  </span>
                  <select
                    value={testMode}
                    onChange={(e) => setTestMode(e.target.value as ExecutionMode)}
                    className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-1 text-xs"
                  >
                    <option value="demo_simulated">Simulated Demo</option>
                    <option value="live" disabled={!providerStatus?.configured}>
                      Live AI Engine {providerStatus?.configured ? '' : '(not configured)'}
                    </option>
                  </select>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    className={inputClass()}
                  />
                  <button
                    type="button"
                    disabled={testingAgent}
                    onClick={() => void handleRunAgentTest()}
                    className={secondaryButtonClass()}
                  >
                    {testingAgent ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                    Test
                  </button>
                </div>
                {agentTestError && (
                  <div className="text-xs text-rose-700 dark:text-rose-400">{agentTestError}</div>
                )}
                {agentTestResult && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified execution · {agentTestResult.isSimulated ? 'Simulated Demo' : agentTestResult.provider}
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-slate-200 max-h-40 overflow-y-auto leading-relaxed">
                      {agentTestResult.text}
                    </pre>
                  </div>
                )}
              </div>

              {/* Community Ratings (Only Genuine User Ratings) */}
              {selectedAgent.visibility === 'public' && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-[#1E2942]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                      <Star className="h-4 w-4 text-amber-500" />
                      Community Ratings ({selectedAgent.ratingCount})
                    </span>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      {selectedAgent.averageRating !== null
                        ? `${selectedAgent.averageRating} / 5`
                        : 'No ratings yet'}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Rating score"
                      value={ratingScore}
                      onChange={(e) => setRatingScore(Number(e.target.value))}
                      className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-2 text-xs sm:w-28"
                    >
                      <option value={5}>5 — Great</option>
                      <option value={4}>4 — Good</option>
                      <option value={3}>3 — Fair</option>
                      <option value={2}>2 — Weak</option>
                      <option value={1}>1 — Poor</option>
                    </select>
                    <input
                      type="text"
                      value={ratingComment}
                      onChange={(e) => setRatingComment(e.target.value)}
                      placeholder="Share genuine feedback (optional)…"
                      className={inputClass()}
                    />
                    <button
                      type="button"
                      disabled={submittingRating}
                      onClick={() => void handleSubmitRating()}
                      className={secondaryButtonClass()}
                    >
                      Rate
                    </button>
                  </div>
                  {selectedAgent.ratings.length > 0 && (
                    <div className="divide-y divide-slate-200 dark:divide-[#1E2942] rounded-lg border border-slate-200 dark:border-[#1E2942]">
                      {selectedAgent.ratings.slice(0, 4).map((r) => (
                        <div key={r.userId} className="px-3 py-2 text-xs">
                          <div className="flex items-center justify-between font-medium text-slate-800 dark:text-slate-200">
                            <span>{r.userName}</span>
                            <span className="tabular-nums text-amber-600 dark:text-amber-400">★ {r.score}/5</span>
                          </div>
                          {r.comment && (
                            <p className="mt-0.5 text-slate-600 dark:text-slate-400">{r.comment}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Owner Actions & Report */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-[#1E2942]">
                <div className="flex items-center gap-2">
                  {selectedAgent.isOwner && !selectedAgent.isOfficial && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setBuilderMode('edit');
                          setEditingAgent(selectedAgent);
                          setBuilderOpen(true);
                        }}
                        className={`${secondaryButtonClass()} text-xs`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(selectedAgent)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 px-3 min-h-[40px] text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setReportOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 cursor-pointer min-h-[36px]"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Report Agent
                </button>
              </div>

              {reportOpen && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/25 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-rose-900 dark:text-rose-100 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    Report inappropriate or unsafe agent
                  </div>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value as typeof reportReason)}
                    className={inputClass()}
                  >
                    <option value="unsafe_instructions">Unsafe instructions</option>
                    <option value="misleading">Misleading claims</option>
                    <option value="spam">Spam</option>
                    <option value="inappropriate">Inappropriate content</option>
                    <option value="other">Other</option>
                  </select>
                  <textarea
                    rows={2}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Briefly explain the issue (at least 5 characters)…"
                    className={inputClass()}
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReportOpen(false)}
                      className={secondaryButtonClass()}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={submittingReport}
                      onClick={() => void handleSubmitReport()}
                      className={primaryButtonClass()}
                    >
                      Submit Report
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Agent Builder Modal */}
      <CustomAgentBuilderModal
        open={builderOpen}
        mode={builderMode}
        initialAgent={editingAgent}
        workspaceId={workspaceId}
        categories={categories}
        skills={skills}
        permissions={permissions}
        defaultExecutionMode={defaultExecutionMode}
        providerConfigured={Boolean(providerStatus?.configured)}
        getAuthHeaders={safeAuthHeaders}
        onClose={() => setBuilderOpen(false)}
        onSaved={handleSavedAgent}
      />
    </div>
  );
}
