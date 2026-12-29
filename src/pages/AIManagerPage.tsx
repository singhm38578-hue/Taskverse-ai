import React, { useEffect, useRef, useState } from 'react';
import {
  BrainCircuit,
  Check,
  Play,
  RotateCcw,
  ShieldAlert,
  ArrowRight,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  Plug,
} from 'lucide-react';
import {
  AIAgent,
  AgentOutput,
  ExecutionMode,
  OutputValidationReport,
  PageRoute,
  PlanTaskDraft,
  ProviderHealthInfo,
  TaskItem,
  WorkPlan,
} from '../types';
import {
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';
import { ViralShareCardButton } from '../components/ViralShareCardModal';

const EXAMPLES = [
  'Research 10 competitors, compare their pricing and prepare a business report.',
  'Design a 30-day launch marketing campaign for a new B2B productivity app.',
  'Plan a customer support playbook to reduce ticket response times.',
  'Draft technical architecture and QA test checklist for an invoicing API.',
];

export function AIManagerPage({
  workspaceId,
  getAuthHeaders,
  agents,
  tasks,
  plans,
  outputs,
  providerStatus,
  defaultMode,
  onGeneratePlan,
  onCancelPlan,
  onApprovePlan,
  onRunTask,
  onRunSequence,
  onGrantApproval,
  onSelectTask,
  onNavigate,
}: {
  workspaceId?: string;
  getAuthHeaders?: () => Promise<Record<string, string>> | Record<string, string>;
  agents: AIAgent[];
  tasks: TaskItem[];
  plans: WorkPlan[];
  outputs: AgentOutput[];
  providerStatus: ProviderHealthInfo | null;
  defaultMode: ExecutionMode;
  onGeneratePlan: (objective: string, mode: ExecutionMode) => Promise<WorkPlan | null>;
  onCancelPlan?: () => void;
  onApprovePlan: (planId: string) => void;
  onRunTask: (taskId: string, mode: ExecutionMode) => Promise<boolean>;
  onRunSequence: (planId: string, mode: ExecutionMode) => Promise<void>;
  onGrantApproval: (taskId: string) => void;
  onSelectTask: (taskId: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [objective, setObjective] = useState(EXAMPLES[0]);
  const userToggledModeRef = useRef(false);
  const [mode, setMode] = useState<ExecutionMode>(
    providerStatus?.configured ? defaultMode : 'demo_simulated'
  );
  useEffect(() => {
    if (userToggledModeRef.current || providerStatus === null) return;
    setMode(providerStatus.configured ? defaultMode : 'demo_simulated');
  }, [providerStatus, defaultMode]);
  const [planning, setPlanning] = useState(false);
  const [runningSeqId, setRunningSeqId] = useState<string | null>(null);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [planError, setPlanError] = useState('');
  const [validatingTaskId, setValidatingTaskId] = useState<string | null>(null);
  const [validationReports, setValidationReports] = useState<Record<string, OutputValidationReport>>({});
  const [aiTools, setAiTools] = useState<{
    connectedCount: number;
    unavailableCount: number;
    availableTools: { id: string; name: string; category: string; requiresApproval: boolean }[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadTools = async () => {
      try {
        const headers = getAuthHeaders ? await getAuthHeaders() : {};
        const q = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
        const res = await fetch(`/api/integrations/ai-tools${q}`, { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && typeof data?.connectedCount === 'number') {
          setAiTools({
            connectedCount: data.connectedCount,
            unavailableCount: data.unavailableCount ?? 0,
            availableTools: Array.isArray(data.availableTools) ? data.availableTools : [],
          });
        }
      } catch {
        // Non-blocking informational strip
      }
    };
    void loadTools();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, getAuthHeaders]);

  const handleValidateOutput = async (planObjective: string, task: TaskItem, out: AgentOutput) => {
    setValidatingTaskId(task.id);
    try {
      const res = await fetch('/api/execution/validate-output', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objective: planObjective,
          taskTitle: task.title,
          taskDescription: task.description,
          outputText: out.content,
          expectedFormat: 'markdown',
          isSimulated: out.isSimulated,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setValidationReports((prev) => ({ ...prev, [task.id]: data as OutputValidationReport }));
      } else {
        setPlanError(data?.error || 'Could not validate agent output.');
      }
    } catch {
      setPlanError('Server unreachable while validating agent output.');
    } finally {
      setValidatingTaskId(null);
    }
  };

  const handleValidatePlanOutputs = async (plan: WorkPlan, planTasks: TaskItem[]) => {
    for (const task of planTasks) {
      const out = task.latestOutputId ? outputById.get(task.latestOutputId) : undefined;
      if (out) {
        await handleValidateOutput(plan.objective, task, out);
      }
    }
  };

  const handlePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (planning) return;
    if (objective.trim().length < 10) {
      setPlanError('Enter a clear work objective (at least 10 characters).');
      return;
    }
    setPlanError('');
    setPlanning(true);
    try {
      await onGeneratePlan(objective.trim(), mode);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate execution plan.';
      setPlanError(message);
    } finally {
      setPlanning(false);
    }
  };

  const handleSingleRun = async (taskId: string, runMode: ExecutionMode) => {
    if (runningTaskId || runningSeqId) return;
    setRunningTaskId(taskId);
    try {
      await onRunTask(taskId, runMode);
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleRunPlan = async (planId: string, runMode: ExecutionMode) => {
    if (runningSeqId || runningTaskId) return;
    setRunningSeqId(planId);
    try {
      await onRunSequence(planId, runMode);
    } finally {
      setRunningSeqId(null);
    }
  };

  const outputById = new Map(outputs.map((o) => [o.id, o]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Manager"
        description="Describe a business objective. The AI Manager breaks it into sequential tasks, maps specialized agents and dependencies, asks for your approval, and executes tasks in order."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('execution-logs')}
            className={secondaryButtonClass()}
          >
            Execution History
          </button>
        }
      />

      {/* Provider Status Banner */}
      {providerStatus !== null && !providerStatus.configured && (
        <NoticeStrip
          tone="warning"
          title="Live AI Provider Not Configured"
          message={
            providerStatus.message ||
            'No live AI key detected. Select Simulated Demo Mode to preview plans and agent handoffs honestly, or attach an AI Engine API key in Settings > Secrets for live execution.'
          }
        />
      )}

      {/* Connected Integrations & Permitted AI Tools Strip */}
      {aiTools && (
        <div className={`${cardClass()} px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3`}>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Plug className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
              <span>Connected Integrations & Permitted Tools</span>
            </div>
            <MetaLine
              items={[
                `${aiTools.availableTools.length} permitted AI tools`,
                `${aiTools.availableTools.filter((t) => t.requiresApproval).length} require human approval`,
                `${aiTools.unavailableCount} external apps need credentials`,
              ]}
            />
            {aiTools.availableTools.length > 0 && (
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                Ready: {aiTools.availableTools.map((t) => t.name).join(' · ')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('integrations')}
            className={secondaryButtonClass()}
          >
            Manage Integrations
          </button>
        </div>
      )}

      {/* Objective Input Form */}
      <form onSubmit={handlePlan} className={`${cardClass()} p-6 space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label
            htmlFor="mgr-objective"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Describe your work objective
          </label>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] shrink-0">
            <button
              type="button"
              onClick={() => {
                userToggledModeRef.current = true;
                setMode('live');
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                mode === 'live'
                  ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Live AI Engine
            </button>
            <button
              type="button"
              onClick={() => {
                userToggledModeRef.current = true;
                setMode('demo_simulated');
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                mode === 'demo_simulated'
                  ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Simulated Demo
            </button>
          </div>
        </div>

        <textarea
          id="mgr-objective"
          rows={3}
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder="Example: Research 10 competitors, compare their pricing and prepare a business report."
          className={inputClass()}
        />

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Examples:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setObjective(ex)}
              className="rounded-md border border-slate-200 dark:border-[#2A3856] bg-slate-50 dark:bg-[#090E1C] px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:border-violet-500 transition-colors cursor-pointer"
            >
              {ex.slice(0, 44)}{ex.length > 44 ? '...' : ''}
            </button>
          ))}
        </div>

        {planError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{planError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {agents.length} specialized agents available · Mode:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {mode === 'live' ? 'Live AI Engine (real API call)' : 'Simulated Demo (clearly labeled)'}
            </span>
          </span>
          <div className="flex items-center gap-2">
            {planning && onCancelPlan && (
              <button
                type="button"
                onClick={onCancelPlan}
                className={secondaryButtonClass()}
              >
                Cancel Request
              </button>
            )}
            <button type="submit" disabled={planning} className={primaryButtonClass()}>
              {planning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BrainCircuit className="h-4 w-4" />
              )}
              {planning ? 'Generating Plan...' : 'Generate Execution Plan'}
            </button>
          </div>
        </div>
      </form>

      {/* Plans List */}
      {plans.length === 0 ? (
        <div className={`${cardClass()} px-6 py-12 text-center`}>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No execution plans yet
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Submit a work objective above to generate a structured multi-agent execution plan with
            task dependencies and resource estimates.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {plans.map((plan) => {
            const isApproved = plan.status !== 'Awaiting Approval';
            const planTasks = plan.taskIds
              .map((id) => taskById.get(id))
              .filter((t): t is TaskItem => Boolean(t));
            const planRunMode: ExecutionMode = plan.isSimulated ? 'demo_simulated' : mode;
            const totalEstTokens = plan.draftSteps.reduce((s, x) => s + x.estimatedTokens, 0);

            return (
              <section key={plan.id} className={`${cardClass()} overflow-hidden`}>
                <div className="px-6 py-5 border-b border-slate-200 dark:border-[#1E2942] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-violet-700 dark:text-violet-400">
                      {plan.isSimulated
                        ? 'SIMULATED DEMO PLAN — Not generated by a live AI model'
                        : `Live Plan · ${plan.model}`}
                    </div>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {plan.objective}
                    </h2>
                    <div className="mt-1.5">
                      <MetaLine
                        items={[
                          `Status: ${plan.status}`,
                          `${plan.draftSteps.length} sequential steps`,
                          `Est. ~${totalEstTokens.toLocaleString()} tokens`,
                          formatShortDate(plan.createdAt),
                        ]}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {!isApproved ? (
                      <button
                        type="button"
                        onClick={() => onApprovePlan(plan.id)}
                        className={primaryButtonClass()}
                      >
                        <Check className="h-4 w-4" />
                        Approve Plan & Queue Tasks
                      </button>
                    ) : (
                      <>
                        {planTasks.some((t) => Boolean(t.latestOutputId && outputById.get(t.latestOutputId))) && (
                          <button
                            type="button"
                            disabled={validatingTaskId !== null}
                            onClick={() => void handleValidatePlanOutputs(plan, planTasks)}
                            className={secondaryButtonClass()}
                          >
                            {validatingTaskId !== null ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-4 w-4" />
                            )}
                            Validate Results
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={runningSeqId === plan.id || runningTaskId !== null}
                          onClick={() => handleRunPlan(plan.id, planRunMode)}
                          className={primaryButtonClass()}
                        >
                          {runningSeqId === plan.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                          {runningSeqId === plan.id ? 'Executing Sequentially...' : 'Run Approved Sequence'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#0B1120] space-y-3 text-sm text-slate-600 dark:text-slate-300">
                  <p>{plan.summary}</p>
                  {isApproved && planTasks.length > 0 && (() => {
                    const doneWithOut = planTasks.filter(
                      (t) =>
                        t.status === 'Completed' ||
                        t.status === 'Approved' ||
                        (t.status === 'In Review' && Boolean(t.latestOutputId))
                    ).length;
                    const failedCount = planTasks.filter((t) => t.status === 'Failed').length;
                    const pct = Math.round((doneWithOut / planTasks.length) * 100);
                    return (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                            Progress: {doneWithOut} / {planTasks.length} steps completed ({pct}%)
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {failedCount > 0
                              ? `${failedCount} failed — retry required`
                              : doneWithOut === planTasks.length
                              ? 'All steps produced outputs'
                              : `${planTasks.length - doneWithOut} remaining`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1E2942] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              failedCount > 0 ? 'bg-rose-500' : 'bg-violet-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Draft steps before approval */}
                {!isApproved ? (
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {plan.draftSteps.map((step: PlanTaskDraft) => (
                      <div key={step.stepIndex} className="px-6 py-4">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {step.stepIndex}. {step.title}
                            </div>
                            <div className="mt-1">
                              <MetaLine
                                items={[
                                  `Agent: ${step.assignedAgentName || step.assignedRole}`,
                                  step.dependsOnStepIndices.length > 0
                                    ? `Depends on step ${step.dependsOnStepIndices.join(', ')}`
                                    : 'No prerequisites',
                                  `~${step.estimatedTokens} est. tokens`,
                                  step.requiresHumanApproval ? 'Human approval required' : 'Auto-eligible',
                                ]}
                              />
                            </div>
                          </div>
                          {step.requiresHumanApproval && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Approval gate
                            </span>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {step.description}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  /* Approved executable task timeline */
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {planTasks.map((task, idx) => {
                      const out = task.latestOutputId ? outputById.get(task.latestOutputId) : undefined;
                      const depsUnmet = (task.dependencies || []).filter((depId) => {
                        const depTask = taskById.get(depId);
                        return !depTask || (depTask.status !== 'Completed' && depTask.status !== 'Approved');
                      });
                      const blockedByApproval =
                        Boolean(task.requiresHumanApproval) && !task.approvalGranted;
                      const isThisRunning = runningTaskId === task.id || task.status === 'Running';

                      return (
                        <div key={task.id} className="px-6 py-5 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {idx + 1}. {task.title}
                              </div>
                              <div className="mt-1">
                                <MetaLine
                                  items={[
                                    `Agent: ${task.assigneeName}`,
                                    task.dependencies && task.dependencies.length > 0
                                      ? `${task.dependencies.length} dependency link(s)`
                                      : 'Start step',
                                    `Attempts: ${task.attempts || 0}`,
                                    task.lastRunMode === 'demo_simulated'
                                      ? 'Simulated'
                                      : task.lastRunMode === 'live'
                                      ? 'Live AI Engine'
                                      : null,
                                  ]}
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <span
                                className={`text-xs font-semibold ${
                                  task.status === 'Completed' || task.status === 'Approved'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : task.status === 'Failed' || task.status === 'Blocked'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : task.status === 'Running'
                                    ? 'text-violet-700 dark:text-violet-400'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {task.status}
                              </span>

                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTask(task.id);
                                  onNavigate('task-details');
                                }}
                                className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                              >
                                Details
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {task.description}
                          </p>

                          {task.errorMessage && (
                            <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                              <span className="font-semibold">Error: </span>
                              {task.errorMessage}
                            </div>
                          )}

                          {out && (
                            <div className="space-y-2.5">
                              <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                                  <span>
                                    {out.isSimulated
                                      ? 'SIMULATED OUTPUT'
                                      : `Verified AI Output (${out.model})`}
                                  </span>
                                  <div className="flex items-center gap-2.5">
                                    <span className="font-mono tabular-nums">
                                      {out.latencyMs}ms · ~{out.estimatedOutputTokens} out tokens
                                    </span>
                                    <button
                                      type="button"
                                      disabled={validatingTaskId === task.id}
                                      onClick={() => void handleValidateOutput(plan.objective, task, out)}
                                      className="inline-flex items-center gap-1 font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                                    >
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                      {validatingTaskId === task.id ? 'Checking...' : 'Validate'}
                                    </button>
                                  </div>
                                </div>
                                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-200 max-h-40 overflow-y-auto leading-relaxed">
                                  {out.content}
                                </pre>
                              </div>
                              {validationReports[task.id] && (
                                <div
                                  className={`rounded-lg border p-3 text-xs space-y-2 ${
                                    validationReports[task.id].status === 'Passed'
                                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-100'
                                      : validationReports[task.id].status === 'Failed'
                                      ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25 text-rose-900 dark:text-rose-100'
                                      : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-900 dark:text-amber-100'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                    <span>
                                      Quality Gate: {validationReports[task.id].status} ({validationReports[task.id].score}/100)
                                    </span>
                                    <span className="font-normal opacity-80">
                                      {validationReports[task.id].checks.filter((c) => c.passed).length}/
                                      {validationReports[task.id].checks.length} checks passed
                                    </span>
                                  </div>
                                  <p>{validationReports[task.id].summary}</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {validationReports[task.id].checks.map((chk) => (
                                      <div key={chk.id} className="text-[11px] flex items-start gap-1.5">
                                        <span className="font-semibold shrink-0">{chk.passed ? 'PASS' : 'FLAG'}</span>
                                        <span>
                                          <strong>{chk.label}:</strong> {chk.detail}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2.5 pt-1">
                            {blockedByApproval && (
                              <button
                                type="button"
                                onClick={() => onGrantApproval(task.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 cursor-pointer"
                              >
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Approve Gate to Unlock
                              </button>
                            )}

                            {(task.status === 'Pending' || task.status === 'Blocked') &&
                              depsUnmet.length === 0 &&
                              !blockedByApproval && (
                                <button
                                  type="button"
                                  disabled={isThisRunning || runningSeqId !== null}
                                  onClick={() => handleSingleRun(task.id, planRunMode)}
                                  className={secondaryButtonClass()}
                                >
                                  {isThisRunning ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" />
                                  )}
                                  Run Task
                                </button>
                              )}

                            {task.status === 'Failed' && (
                              <button
                                type="button"
                                disabled={isThisRunning || runningSeqId !== null}
                                onClick={() => handleSingleRun(task.id, planRunMode)}
                                className={secondaryButtonClass()}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Retry Task
                              </button>
                            )}

                            {depsUnmet.length > 0 && task.status !== 'Completed' && (
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                Waiting for {depsUnmet.length} prerequisite task(s) to complete.
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {isApproved && (() => {
                  const completedOutputs = planTasks
                    .map((t, idx) => {
                      const o = t.latestOutputId ? outputById.get(t.latestOutputId) : undefined;
                      return o ? { step: idx + 1, title: t.title, agent: o.agentName, output: o } : null;
                    })
                    .filter((x): x is { step: number; title: string; agent: string; output: AgentOutput } => Boolean(x));
                  const missingTasks = planTasks.filter((t) => !t.latestOutputId || !outputById.get(t.latestOutputId));
                  if (completedOutputs.length === 0) return null;
                  return (
                    <div className="px-6 py-4 border-t border-slate-200 dark:border-[#1E2942] bg-violet-50/30 dark:bg-violet-950/15 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Final Coordinated Response ({completedOutputs.length}/{planTasks.length} steps)
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {missingTasks.length > 0
                            ? `${missingTasks.length} step(s) still missing`
                            : 'Complete & ready for review'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
                        {completedOutputs.map((entry) => (
                          <div
                            key={entry.output.id}
                            className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-3 text-xs space-y-1"
                          >
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              Step {entry.step}: {entry.title}{' '}
                              <span className="font-normal text-slate-500 dark:text-slate-400">
                                — {entry.agent}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">
                              {entry.output.content}
                            </p>
                          </div>
                        ))}
                      </div>
                      {missingTasks.length > 0 && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          Still pending/missing: {missingTasks.map((t) => `${t.title} (${t.status})`).join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="px-6 py-3.5 border-t border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C]/60 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Share this business plan with your team or followers
                  </span>
                  <ViralShareCardButton
                    compact
                    payload={{
                      kind: 'plan',
                      title: plan.objective,
                      subtitle: plan.isSimulated ? 'Simulated Demo Plan' : `Live AI Plan · ${plan.model}`,
                      summary:
                        planTasks.find((t) => t.deliverableSummary)?.deliverableSummary ||
                        plan.draftSteps.map((s) => s.title).join(' · ') ||
                        plan.objective,
                      highlights: plan.draftSteps.slice(0, 3).map((s) => `${s.title} (${s.assignedAgentName || s.assignedRole})`),
                      agentNames: agents.map((a) => a.name),
                    }}
                  />
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
