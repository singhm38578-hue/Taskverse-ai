import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  Play,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AgentSkillDef,
  ExecutionMode,
  GlobalMarketplaceAgent,
  GlobalMarketplaceCategory,
  MarketplacePermissionOption,
} from '../types';
import { inputClass, primaryButtonClass, secondaryButtonClass } from './ui';

export function CustomAgentBuilderModal({
  open,
  mode,
  initialAgent,
  workspaceId,
  categories,
  skills,
  permissions,
  defaultExecutionMode,
  providerConfigured,
  getAuthHeaders,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  initialAgent: GlobalMarketplaceAgent | null;
  workspaceId: string;
  categories: GlobalMarketplaceCategory[];
  skills: AgentSkillDef[];
  permissions: MarketplacePermissionOption[];
  defaultExecutionMode: ExecutionMode;
  providerConfigured: boolean;
  getAuthHeaders: () => Promise<Record<string, string>> | Record<string, string>;
  onClose: () => void;
  onSaved: (agent: GlobalMarketplaceAgent) => void;
}) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [category, setCategory] = useState<GlobalMarketplaceCategory>('Business');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [capabilitiesText, setCapabilitiesText] = useState('');
  const [supportedTasksText, setSupportedTasksText] = useState('');
  const [inputRequirement, setInputRequirement] = useState('');
  const [outputRequirement, setOutputRequirement] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([
    'draft_content',
    'require_human_approval',
  ]);
  const [dailyTaskLimit, setDailyTaskLimit] = useState(20);
  const [monthlyCreditCap, setMonthlyCreditCap] = useState(250);
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [confirmPublicPermission, setConfirmPublicPermission] = useState(false);

  const [testPrompt, setTestPrompt] = useState('');
  const [testMode, setTestMode] = useState<ExecutionMode>(
    providerConfigured ? defaultExecutionMode : 'demo_simulated'
  );
  const [testing, setTesting] = useState(false);
  const [testOutput, setTestOutput] = useState<{
    text: string;
    isSimulated: boolean;
    provider: string;
    durationMs?: number;
  } | null>(null);
  const [testError, setTestError] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setTestError('');
    setTestOutput(null);
    if (mode === 'edit' && initialAgent) {
      setName(initialAgent.name);
      setRole(initialAgent.role);
      setCategory(initialAgent.category);
      setDescription(initialAgent.description);
      setInstructions(initialAgent.instructions);
      setCapabilitiesText(initialAgent.capabilities.join(', '));
      setSupportedTasksText(initialAgent.supportedTasks.join('\n'));
      setInputRequirement(initialAgent.inputRequirement);
      setOutputRequirement(initialAgent.outputRequirement);
      setSelectedSkillIds(initialAgent.skillIds);
      setSelectedPermissions(initialAgent.permissions);
      setDailyTaskLimit(initialAgent.dailyTaskLimit);
      setMonthlyCreditCap(initialAgent.monthlyCreditCap);
      setVisibility(initialAgent.visibility);
      setConfirmPublicPermission(initialAgent.visibility === 'public');
      setTestPrompt(
        initialAgent.supportedTasks[0]
          ? `Run a quick sample task: ${initialAgent.supportedTasks[0]}`
          : 'Draft a short structured response demonstrating your role.'
      );
    } else {
      setName('');
      setRole('Specialist Agent');
      setCategory(categories[0] || 'Business');
      setDescription('');
      setInstructions(
        'Act as a structured specialist assistant. Ground responses strictly in provided context, avoid placeholders, and flag external actions for human approval.'
      );
      setCapabilitiesText('Structured analysis, Draft generation');
      setSupportedTasksText('Summarize provided context\nDraft structured recommendation');
      setInputRequirement('Provide goal, context notes, and any constraints.');
      setOutputRequirement('Clear Markdown deliverable ready for human review.');
      setSelectedSkillIds([]);
      setSelectedPermissions(['draft_content', 'analyze_text', 'require_human_approval']);
      setDailyTaskLimit(20);
      setMonthlyCreditCap(250);
      setVisibility('private');
      setConfirmPublicPermission(false);
      setTestPrompt('Summarize key priorities for a new product launch and list 3 next steps.');
    }
  }, [open, mode, initialAgent, categories]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleSkill = (skill: AgentSkillDef) => {
    setSelectedSkillIds((prev) => {
      if (prev.includes(skill.id)) return prev.filter((id) => id !== skill.id);
      // Automatically offer required permissions when attaching a skill so it can actually execute
      setSelectedPermissions((pPrev) => [
        ...new Set([...pPrev, ...skill.requiredPermissions]),
      ]);
      return [...prev, skill.id].slice(0, 6);
    });
  };

  const togglePermission = (permId: string) => {
    setSelectedPermissions((prev) =>
      prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
    );
  };

  const handleTestBeforeSave = async () => {
    setTestError('');
    setTestOutput(null);
    if (name.trim().length < 2) {
      setTestError('Enter an agent name before running a test.');
      return;
    }
    if (instructions.trim().length < 15) {
      setTestError('Provide instructions (at least 15 characters) before testing.');
      return;
    }
    if (testPrompt.trim().length < 5) {
      setTestError('Enter a test prompt (at least 5 characters).');
      return;
    }

    setTesting(true);
    try {
      const skillSnippets = selectedSkillIds
        .map((id) => skills.find((s) => s.id === id))
        .filter((s): s is AgentSkillDef => Boolean(s))
        .map((s) => `[Skill: ${s.name}] ${s.instructionSnippet}`)
        .join('\n');
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/execution/run-task', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          taskId: `builder-test-${Date.now()}`,
          workspaceId,
          taskTitle: `Test Draft Agent: ${name.trim()}`,
          taskDescription: testPrompt.trim(),
          mode: testMode,
          agent: {
            name: name.trim(),
            role: role.trim() || 'Specialist Agent',
            instructions: `${instructions.trim()}\n\n${skillSnippets}`.slice(0, 1600),
            capabilities: capabilitiesText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 12),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestError(data?.error || 'Test execution failed.');
        return;
      }
      setTestOutput({
        text: data.output || data.content || JSON.stringify(data, null, 2),
        isSimulated: Boolean(data.isSimulated),
        provider: data.provider || (testMode === 'live' ? 'AI Engine' : 'Simulated Demo'),
        durationMs: data.durationMs,
      });
    } catch {
      setTestError('Network error reaching execution service.');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setError('');
    if (name.trim().length < 2) {
      setError('Agent name must be at least 2 characters.');
      return;
    }
    if (description.trim().length < 10) {
      setError('Description must be at least 10 characters.');
      return;
    }
    if (instructions.trim().length < 15) {
      setError('Instructions must be at least 15 characters.');
      return;
    }
    if (visibility === 'public' && !confirmPublicPermission) {
      setError('Check the explicit permission confirmation box before publishing publicly.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        workspaceId,
        name: name.trim(),
        role: role.trim() || 'Specialist Agent',
        category,
        description: description.trim(),
        instructions: instructions.trim(),
        capabilities: capabilitiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        supportedTasks: supportedTasksText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        skillIds: selectedSkillIds,
        inputRequirement: inputRequirement.trim(),
        outputRequirement: outputRequirement.trim(),
        permissions: selectedPermissions.length > 0 ? selectedPermissions : ['draft_content', 'require_human_approval'],
        dailyTaskLimit,
        monthlyCreditCap,
        visibility,
        confirmPublicPermission,
      };

      const url =
        mode === 'edit' && initialAgent
          ? `/api/marketplace/agents/${encodeURIComponent(initialAgent.id)}`
          : '/api/marketplace/agents';
      const method = mode === 'edit' && initialAgent ? 'PATCH' : 'POST';

      const authHeaders = await getAuthHeaders();
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not save custom agent. Check that you are signed in.');
        return;
      }
      if (data.agent) {
        onSaved(data.agent as GlobalMarketplaceAgent);
        onClose();
      }
    } catch {
      setError('Unable to reach marketplace server. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-agent-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] bg-white/95 dark:bg-[#0F1629]/95 backdrop-blur">
          <div>
            <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-400">
              Custom Agent Builder
            </div>
            <h2
              id="custom-agent-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              {mode === 'edit' ? `Edit ${initialAgent?.name || 'Agent'}` : 'Create Custom AI Agent'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom agent builder"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#17223B] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-xs text-rose-900 dark:text-rose-100"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cab-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Agent Name *
              </label>
              <input
                id="cab-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Launch Brief Specialist"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="cab-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Role Title
              </label>
              <input
                id="cab-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Marketing Strategist"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="cab-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Category *
              </label>
              <select
                id="cab-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as GlobalMarketplaceCategory)}
                className={inputClass()}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="cab-limit" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Daily Limit
                </label>
                <input
                  id="cab-limit"
                  type="number"
                  min={1}
                  max={100}
                  value={dailyTaskLimit}
                  onChange={(e) => setDailyTaskLimit(Number(e.target.value) || 20)}
                  className={inputClass()}
                />
              </div>
              <div>
                <label htmlFor="cab-cap" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Credit Cap/mo
                </label>
                <input
                  id="cab-cap"
                  type="number"
                  min={10}
                  max={5000}
                  value={monthlyCreditCap}
                  onChange={(e) => setMonthlyCreditCap(Number(e.target.value) || 250)}
                  className={inputClass()}
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="cab-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Description *
            </label>
            <textarea
              id="cab-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what this agent does and who should use it..."
              className={inputClass()}
            />
          </div>

          <div>
            <label htmlFor="cab-inst" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Agent Instructions * (validated for safety — no API keys or overrides)
            </label>
            <textarea
              id="cab-inst"
              rows={4}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Define how this agent should think, structure deliverables, and handle uncertainty..."
              className={inputClass()}
            />
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {instructions.trim().length} / 2,400 chars
            </div>
          </div>

          {/* Capabilities & IO */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cab-caps" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Capabilities (comma-separated)
              </label>
              <input
                id="cab-caps"
                type="text"
                value={capabilitiesText}
                onChange={(e) => setCapabilitiesText(e.target.value)}
                placeholder="Campaign planning, QA checks, JSON export"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="cab-tasks" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Supported Tasks (one per line)
              </label>
              <textarea
                id="cab-tasks"
                rows={2}
                value={supportedTasksText}
                onChange={(e) => setSupportedTasksText(e.target.value)}
                placeholder="Draft launch brief&#10;Review onboarding copy"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="cab-in" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Input Requirement
              </label>
              <input
                id="cab-in"
                type="text"
                value={inputRequirement}
                onChange={(e) => setInputRequirement(e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="cab-out" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Output Requirement
              </label>
              <input
                id="cab-out"
                type="text"
                value={outputRequirement}
                onChange={(e) => setOutputRequirement(e.target.value)}
                className={inputClass()}
              />
            </div>
          </div>

          {/* Skills Selection */}
          <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-[#1E2942]">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              Attach Reusable Skills ({selectedSkillIds.length}/6)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {skills.map((skill) => {
                const checked = selectedSkillIds.includes(skill.id);
                return (
                  <label
                    key={skill.id}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                      checked
                        ? 'border-violet-500 bg-violet-50/50 dark:bg-violet-950/20'
                        : 'border-slate-200 dark:border-[#1E2942] bg-slate-50/50 dark:bg-[#090E1C]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSkill(skill)}
                      className="mt-0.5 h-4 w-4 accent-violet-600 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {skill.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {skill.description}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Permissions Allowlist */}
          <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-[#1E2942]">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Safe Execution Permissions
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {permissions.map((perm) => (
                <label
                  key={perm.id}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-[#1E2942] px-3 py-2.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedPermissions.includes(perm.id)}
                    onChange={() => togglePermission(perm.id)}
                    className="mt-0.5 h-4 w-4 accent-violet-600 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{perm.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{perm.description}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Test Agent Before Saving */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-[#1E2942]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Test Agent Before Saving
              </div>
              <select
                value={testMode}
                onChange={(e) => setTestMode(e.target.value as ExecutionMode)}
                className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="demo_simulated">Simulated Demo Mode</option>
                <option value="live" disabled={!providerConfigured}>
                  Live AI Engine {providerConfigured ? '' : '(not configured)'}
                </option>
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder="Enter a sample prompt to test this agent..."
                className={inputClass()}
              />
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTestBeforeSave()}
                className={secondaryButtonClass()}
              >
                {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {testing ? 'Testing…' : 'Run Test'}
              </button>
            </div>
            {testError && (
              <div className="text-xs text-rose-700 dark:text-rose-400">{testError}</div>
            )}
            {testOutput && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Test passed · {testOutput.isSimulated ? 'Simulated Demo' : testOutput.provider}
                  </span>
                  {testOutput.durationMs ? <span className="tabular-nums">{testOutput.durationMs}ms</span> : null}
                </div>
                <pre className="whitespace-pre-wrap text-xs text-slate-800 dark:text-slate-200 max-h-40 overflow-y-auto font-sans leading-relaxed">
                  {testOutput.text}
                </pre>
              </div>
            )}
          </div>

          {/* Visibility & Explicit Community Publishing Permission */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-[#1E2942]">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Visibility & Sharing
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer min-h-[38px]">
                <input
                  type="radio"
                  name="cab-visibility"
                  checked={visibility === 'private'}
                  onChange={() => {
                    setVisibility('private');
                    setConfirmPublicPermission(false);
                  }}
                  className="accent-violet-600"
                />
                <Lock className="h-3.5 w-3.5" />
                Private (only you)
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer min-h-[38px]">
                <input
                  type="radio"
                  name="cab-visibility"
                  checked={visibility === 'public'}
                  onChange={() => setVisibility('public')}
                  className="accent-violet-600"
                />
                <Sparkles className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                Public Marketplace
              </label>
            </div>
            {visibility === 'public' && (
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/25 p-3 text-xs text-amber-950 dark:text-amber-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmPublicPermission}
                  onChange={(e) => setConfirmPublicPermission(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-violet-600 shrink-0"
                />
                <span>
                  I explicitly confirm these instructions contain no private workspace data, secrets, or API keys, and I grant permission to share this agent publicly in the Global Marketplace.
                </span>
              </label>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-[#1E2942]">
            <button type="button" onClick={onClose} className={secondaryButtonClass()}>
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className={primaryButtonClass()}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? 'Saving…' : mode === 'edit' ? 'Save Changes' : 'Save Agent'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
