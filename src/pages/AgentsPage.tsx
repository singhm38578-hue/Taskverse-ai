import React, { useMemo, useState } from 'react';
import { Search, Sparkles, ArrowRight, Plus } from 'lucide-react';
import { AIAgent, PageRoute } from '../types';
import {
  EmptyState,
  MetaLine,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';
import { resolveAgentIdentity } from '../data/avatarIdentities';

export function AgentsPage({
  agents,
  onSelectAgent,
  onCreateCustomAgent,
  onNavigate,
}: {
  agents: AIAgent[];
  onSelectAgent: (id: string) => void;
  onCreateCustomAgent: (data: {
    name: string;
    role: string;
    department: string;
    description: string;
    instructions: string;
    capabilities: string[];
    dailyTaskLimit: number;
    monthlyCreditCap: number;
    requiresApprovalForExternal: boolean;
  }) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('All');
  const [showCustom, setShowCustom] = useState(false);

  const [name, setName] = useState('');
  const [role, setRole] = useState('Custom Specialist Agent');
  const [department, setDepartment] = useState('Operations');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [capabilitiesRaw, setCapabilitiesRaw] = useState('Drafting, Analysis, Structured Reports');
  const [dailyLimit, setDailyLimit] = useState(15);
  const [creditCap, setCreditCap] = useState(200);
  const [requireApproval, setRequireApproval] = useState(true);
  const [error, setError] = useState('');

  const departments = useMemo(
    () => ['All', ...Array.from(new Set(agents.map((a) => a.department)))],
    [agents]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      const matchDept = dept === 'All' || a.department === dept;
      const matchQuery =
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q);
      return matchDept && matchQuery;
    });
  }, [agents, search, dept]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Agent name must be at least 2 characters.');
      return;
    }
    if (instructions.trim().length < 10) {
      setError('Provide clear agent instructions (at least 10 characters).');
      return;
    }
    setError('');
    const capabilities = capabilitiesRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    onCreateCustomAgent({
      name: name.trim(),
      role: role.trim() || 'Custom Specialist Agent',
      department: department.trim() || 'Operations',
      description: description.trim() || 'Custom agent configured by workspace owner.',
      instructions: instructions.trim(),
      capabilities: capabilities.length > 0 ? capabilities : ['Structured drafting'],
      dailyTaskLimit: Math.max(1, Math.min(200, dailyLimit)),
      monthlyCreditCap: Math.max(0, Math.min(50000, creditCap)),
      requiresApprovalForExternal: requireApproval,
    });
    setName('');
    setDescription('');
    setInstructions('');
    setShowCustom(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My AI Agents"
        description="Manage your 8 specialized Phase 2 agents and create custom agents with tailored instructions, capabilities, and approval guardrails."
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowCustom((v) => !v)}
              className={secondaryButtonClass()}
            >
              <Plus className="h-4 w-4" />
              {showCustom ? 'Close Form' : 'Create Custom Agent'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('team-builder')}
              className={primaryButtonClass()}
            >
              <Sparkles className="h-4 w-4" />
              Build My AI Team
            </button>
          </>
        }
      />

      {showCustom && (
        <form onSubmit={handleCreate} className={`${cardClass()} p-6 space-y-4`}>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Create Custom AI Agent
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="ca-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Agent Name
              </label>
              <input
                id="ca-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Procurement Analyst"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="ca-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Role Title
              </label>
              <input
                id="ca-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="ca-dept" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Department
              </label>
              <input
                id="ca-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={inputClass()}
              />
            </div>
          </div>

          <div>
            <label htmlFor="ca-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Description
            </label>
            <input
              id="ca-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Briefly describe what this agent helps deliver."
              className={inputClass()}
            />
          </div>

          <div>
            <label htmlFor="ca-inst" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              System Instructions
            </label>
            <textarea
              id="ca-inst"
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Define how this agent should reason, structure outputs, and what it must escalate to humans."
              className={inputClass()}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label htmlFor="ca-caps" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Capabilities (comma-separated)
              </label>
              <input
                id="ca-caps"
                type="text"
                value={capabilitiesRaw}
                onChange={(e) => setCapabilitiesRaw(e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="ca-lim" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Daily Task Limit
              </label>
              <input
                id="ca-lim"
                type="number"
                min={1}
                max={200}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Number(e.target.value))}
                className={`${inputClass()} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="ca-cap" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Monthly Credit Cap
              </label>
              <input
                id="ca-cap"
                type="number"
                min={0}
                max={50000}
                value={creditCap}
                onChange={(e) => setCreditCap(Number(e.target.value))}
                className={`${inputClass()} font-mono tabular-nums`}
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
              className="h-4 w-4 rounded accent-violet-600"
            />
            Require explicit human approval before external actions
          </label>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center gap-3">
            <button type="submit" className={primaryButtonClass()}>
              Create Agent
            </button>
            <button type="button" onClick={() => setShowCustom(false)} className={secondaryButtonClass()}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative max-w-sm w-full">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by agent name or role..."
            className={`${inputClass()} pl-9`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942]">
          {departments.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDept(d)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dept === d
                  ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching AI agents"
          description="Adjust your filters, create a custom agent, or open the AI Team Builder."
          actionLabel="Create Custom Agent"
          onAction={() => setShowCustom(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((agent) => {
            const identity = resolveAgentIdentity(agent);
            return (
            <div key={agent.id} className={`${cardClass()} p-6 flex flex-col justify-between`}>
              <div>
                <div className="flex items-start gap-3.5">
                  <div
                    className="h-11 w-11 rounded-xl shrink-0 flex items-center justify-center text-sm font-bold text-white shadow-inner border border-white/15"
                    style={{
                      background: `linear-gradient(135deg, ${identity.palette.bgFrom}, ${identity.palette.accent})`,
                    }}
                    aria-hidden="true"
                  >
                    {identity.displayName.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {identity.displayName}
                    </h2>
                    <div className="mt-1">
                      <MetaLine
                        items={[
                          identity.roleTitle,
                          identity.personalityLabel,
                          `Voice: ${identity.voiceName}`,
                        ]}
                      />
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {agent.description}
                </p>

                <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Capabilities: {agent.capabilities.join(' · ')}
                </div>

                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-[#1E2942]">
                  <MetaLine
                    items={[
                      `${agent.dailyTaskLimit} tasks/day`,
                      `${agent.monthlyCreditCap} cap/mo`,
                      agent.requiresApprovalForExternal ? 'Approval required' : 'Direct allowed',
                      `Added ${formatShortDate(agent.createdAt)}`,
                    ]}
                  />
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {agent.modelPreference || 'gemini-3.5-flash-lite'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAgent(agent.id);
                    onNavigate('agent-details');
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                >
                  Configure & History
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
