import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Brain, Loader2, Plus, Trash2 } from 'lucide-react';
import { AIAgent, AgentOutput, AgentStatus, PageRoute, TaskItem } from '../types';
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

export function AgentDetailsPage({
  agent,
  workspaceId,
  actorName,
  tasks,
  outputs,
  onUpdateAgent,
  onDeleteAgent,
  onSelectTask,
  onNavigate,
}: {
  agent: AIAgent | undefined;
  workspaceId: string;
  actorName?: string;
  tasks: TaskItem[];
  outputs: AgentOutput[];
  onUpdateAgent: (id: string, patch: Partial<AIAgent>) => void;
  onDeleteAgent: (id: string) => void;
  onSelectTask: (id: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [dailyLimit, setDailyLimit] = useState(agent?.dailyTaskLimit ?? 20);
  const [creditCap, setCreditCap] = useState(agent?.monthlyCreditCap ?? 250);
  const [status, setStatus] = useState<AgentStatus>(agent?.status ?? 'Ready');
  const [instructions, setInstructions] = useState(agent?.instructions ?? '');
  const [capabilitiesRaw, setCapabilitiesRaw] = useState(
    (agent?.capabilities || []).join(', ')
  );
  const [requireApproval, setRequireApproval] = useState(
    agent?.requiresApprovalForExternal ?? true
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [memoryEntries, setMemoryEntries] = useState<
    { id: string; category: 'fact' | 'brand' | 'rule' | 'preference'; content: string; createdBy: string; createdAt: string }[]
  >([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memorySaving, setMemorySaving] = useState(false);
  const [memoryCategory, setMemoryCategory] = useState<'fact' | 'brand' | 'rule' | 'preference'>('rule');
  const [memoryInput, setMemoryInput] = useState('');
  const [memoryError, setMemoryError] = useState('');

  const agentId = agent?.id;
  const loadMemory = useCallback(async () => {
    if (!agentId) return;
    setMemoryLoading(true);
    setMemoryError('');
    try {
      const res = await fetch(
        `/api/agents/${encodeURIComponent(agentId)}/memory?workspaceId=${encodeURIComponent(workspaceId)}`
      );
      if (!res.ok) throw new Error('Failed to load memory.');
      const data = await res.json();
      setMemoryEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      setMemoryError('Could not load agent memory from server.');
    } finally {
      setMemoryLoading(false);
    }
  }, [agentId, workspaceId]);

  useEffect(() => {
    void loadMemory();
  }, [loadMemory]);

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentId) return;
    const trimmed = memoryInput.trim();
    if (trimmed.length < 3) {
      setMemoryError('Enter at least 3 characters.');
      return;
    }
    setMemorySaving(true);
    setMemoryError('');
    try {
      const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/memory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          category: memoryCategory,
          content: trimmed,
          createdBy: actorName || 'Workspace Member',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMemoryError(data?.error || 'Could not save memory note.');
        return;
      }
      setMemoryEntries(Array.isArray(data.entries) ? data.entries : []);
      setMemoryInput('');
    } catch {
      setMemoryError('Server unreachable while saving memory.');
    } finally {
      setMemorySaving(false);
    }
  };

  const handleDeleteMemory = async (memoryId: string) => {
    if (!agentId) return;
    setMemoryError('');
    try {
      const res = await fetch(
        `/api/agents/${encodeURIComponent(agentId)}/memory/${encodeURIComponent(memoryId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        setMemoryError(data?.error || 'Could not delete memory entry.');
        return;
      }
      setMemoryEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      setMemoryError('Server unreachable while removing memory.');
    }
  };

  if (!agent) {
    return (
      <EmptyState
        title="No agent selected"
        description="Choose an agent from My AI Agents to configure its instructions, guardrails, and output history."
        actionLabel="Back to My AI Agents"
        onAction={() => onNavigate('agents')}
      />
    );
  }

  const assignedTasks = tasks.filter((t) => t.assigneeType === 'agent' && t.assigneeId === agent.id);
  const agentOutputs = outputs.filter((o) => o.agentId === agent.id);

  const handleSave = () => {
    const capabilities = capabilitiesRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);
    onUpdateAgent(agent.id, {
      dailyTaskLimit: Math.max(1, Math.min(500, dailyLimit)),
      monthlyCreditCap: Math.max(0, Math.min(50000, creditCap)),
      status,
      instructions: instructions.trim() || agent.instructions,
      capabilities: capabilities.length > 0 ? capabilities : agent.capabilities,
      requiresApprovalForExternal: requireApproval,
    });
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('agents')}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to My AI Agents
      </button>

      <PageHeader
        title={agent.name}
        description={agent.description}
        actions={
          !confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className={secondaryButtonClass()}
            >
              <Trash2 className="h-4 w-4" />
              Remove Agent
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteAgent(agent.id);
                  onNavigate('agents');
                }}
                className="inline-flex items-center rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-rose-500 cursor-pointer"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className={secondaryButtonClass()}
              >
                Cancel
              </button>
            </div>
          )
        }
      />

      <MetaLine
        items={[
          agent.role,
          agent.department,
          `Status: ${agent.status}`,
          `Model: ${agent.modelPreference || 'gemini-helium'}`,
          `Created ${formatShortDate(agent.createdAt)}`,
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <section className={`${cardClass()} p-6 space-y-4`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              System Instructions & Capabilities
            </h2>
            <div>
              <label htmlFor="ag-inst" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Instructions passed to the execution engine
              </label>
              <textarea
                id="ag-inst"
                rows={4}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="ag-caps" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Capabilities (comma-separated)
              </label>
              <input
                id="ag-caps"
                type="text"
                value={capabilitiesRaw}
                onChange={(e) => setCapabilitiesRaw(e.target.value)}
                className={inputClass()}
              />
            </div>
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <section className={`${cardClass()} p-6`}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Available Tools
              </h3>
              <ul className="mt-3 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {agent.tools.map((t) => (
                  <li key={t}>• {t}</li>
                ))}
              </ul>
            </section>
            <section className={`${cardClass()} p-6`}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Permission Boundaries
              </h3>
              <ul className="mt-3 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {agent.permissions.map((p) => (
                  <li key={p}>• {p}</li>
                ))}
              </ul>
            </section>
          </div>

          <section className={`${cardClass()} p-6 space-y-4`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <Brain className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  Agent Memory & Context ({memoryEntries.length}/30)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Pinned workspace facts, brand voice, and rules automatically injected into this agent&apos;s live task & workflow runs.
                </p>
              </div>
            </div>

            <form onSubmit={handleAddMemory} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={memoryCategory}
                  onChange={(e) => setMemoryCategory(e.target.value as 'fact' | 'brand' | 'rule' | 'preference')}
                  className={`${inputClass()} sm:w-36 shrink-0`}
                  aria-label="Memory category"
                >
                  <option value="rule">Rule</option>
                  <option value="brand">Brand</option>
                  <option value="fact">Fact</option>
                  <option value="preference">Preference</option>
                </select>
                <input
                  type="text"
                  maxLength={600}
                  value={memoryInput}
                  onChange={(e) => setMemoryInput(e.target.value)}
                  placeholder="e.g. Always cite internal SLA deadlines and keep tone concise."
                  className={`${inputClass()} flex-1`}
                />
                <button
                  type="submit"
                  disabled={memorySaving || memoryInput.trim().length < 3}
                  className={`${primaryButtonClass()} shrink-0`}
                >
                  {memorySaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Pin
                </button>
              </div>
              {memoryError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{memoryError}</p>
              )}
            </form>

            {memoryLoading ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-2">Loading memory…</div>
            ) : memoryEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#23314F] px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                No memory notes pinned yet. Add rules or brand facts so this agent stays consistent across runs.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942] rounded-lg border border-slate-200 dark:border-[#1E2942] overflow-hidden">
                {memoryEntries.map((entry) => (
                  <div key={entry.id} className="px-4 py-3 flex items-start justify-between gap-3 bg-slate-50/60 dark:bg-[#090E1C]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold uppercase text-violet-700 dark:text-violet-400">
                          {entry.category}
                        </span>
                        <span>· {entry.createdBy}</span>
                        <span>· {formatShortDate(entry.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                        {entry.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMemory(entry.id)}
                      aria-label="Delete memory note"
                      className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer pt-0.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Task History ({assignedTasks.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Open Task Manager
              </button>
            </div>
            {assignedTasks.length === 0 ? (
              <div className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                No tasks assigned to this agent yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {assignedTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectTask(t.id);
                      onNavigate('task-details');
                    }}
                    className="w-full text-left px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-[#141E36] flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {t.title}
                      </div>
                      <MetaLine items={[t.priority, `Due ${t.dueDate}`, `Attempts: ${t.attempts || 0}`]} />
                    </div>
                    <span className="text-xs text-slate-600 dark:text-slate-300 shrink-0">
                      {t.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Output History ({agentOutputs.length})
              </h3>
            </div>
            {agentOutputs.length === 0 ? (
              <div className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                No outputs generated by this agent yet. Run a task in AI Manager or Task Details.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {agentOutputs.map((out) => (
                  <div key={out.id} className="px-6 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {out.taskTitle}
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {out.isSimulated ? 'Simulated' : out.model} · {formatShortDate(out.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">
                      {out.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="lg:col-span-5">
          <section className={`${cardClass()} p-6 space-y-4`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Guardrails & Settings
            </h2>

            <div>
              <label htmlFor="ag-status" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Agent Status
              </label>
              <select
                id="ag-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AgentStatus)}
                className={inputClass()}
              >
                <option value="Ready">Ready</option>
                <option value="Blueprint">Blueprint</option>
                <option value="Awaiting Backend">Awaiting Backend</option>
                <option value="Paused">Paused</option>
                <option value="Archived">Archived</option>
              </select>
            </div>

            <div>
              <label htmlFor="ag-limit" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Daily Task Limit
              </label>
              <input
                id="ag-limit"
                type="number"
                min={1}
                max={500}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Number(e.target.value))}
                className={`${inputClass()} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="ag-cap" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Monthly Credit Cap
              </label>
              <input
                id="ag-cap"
                type="number"
                min={0}
                max={50000}
                value={creditCap}
                onChange={(e) => setCreditCap(Number(e.target.value))}
                className={`${inputClass()} font-mono tabular-nums`}
              />
            </div>

            <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-violet-600"
              />
              <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Require explicit human approval before executing external actions.
              </span>
            </label>

            <button
              type="button"
              onClick={handleSave}
              className={`${primaryButtonClass()} w-full mt-2`}
            >
              Save Agent Configuration
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
