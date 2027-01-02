import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AIAgent,
  ExecutionMode,
  ProviderHealthInfo,
  TriggerEventType,
  WorkflowActionKind,
  WorkflowDraft,
  WorkflowNode,
} from '../types';
import {
  ACTION_LABELS,
  TRIGGER_LABELS,
  describeWorkflowFlow,
  getSensitiveWorkflowActions,
  toFriendlyError,
} from '../lib/uxCopy';
import { inputClass, primaryButtonClass, secondaryButtonClass } from './ui';

type Step = 1 | 2 | 3 | 4;

const SIMPLE_TRIGGERS: { value: TriggerEventType; title: string; hint: string }[] = [
  { value: 'manual', title: 'Manual run', hint: 'Starts whenever you click Run.' },
  { value: 'task_created', title: 'New task created', hint: 'Runs when someone adds a task.' },
  { value: 'task_status_changed', title: 'Task status changed', hint: 'Runs when a task moves forward or completes.' },
  { value: 'project_created', title: 'New project created', hint: 'Runs when a new project starts.' },
  { value: 'agent_task_completed', title: 'AI agent finishes a task', hint: 'Great for adding human review checks.' },
  { value: 'scheduled', title: 'Scheduled (manual fallback)', hint: 'Tracks next run time; run manually until cron is connected.' },
];

const SIMPLE_ACTIONS: { value: WorkflowActionKind; title: string; hint: string }[] = [
  { value: 'create_task', title: 'Create a task', hint: 'Add a follow-up or checklist task in this workspace.' },
  { value: 'create_notification', title: 'Send in-app reminder', hint: 'Alert workspace members inside Notifications.' },
  { value: 'send_internal_message', title: 'Post a project update', hint: 'Share a message in Team Chat.' },
  { value: 'generate_ai_content', title: 'Draft with AI', hint: 'Create a concise draft or summary using an AI agent.' },
  { value: 'request_human_approval', title: 'Ask for human approval', hint: 'Pause until a Manager or Admin approves.' },
];

function buildSimpleNodes(params: {
  trigger: TriggerEventType;
  action: WorkflowActionKind;
  actionTitle: string;
  includeApproval: boolean;
  agent?: AIAgent;
}): WorkflowNode[] {
  const ts = Date.now();
  const nodes: WorkflowNode[] = [
    params.trigger === 'scheduled'
      ? {
          id: `n-${ts}-1`,
          type: 'schedule',
          label: 'Scheduled check-in',
          description: 'Calculates next run time (manual-run fallback without always-on cron).',
          configSummary: 'Daily · 09:00 UTC (Manual Only)',
          scheduleFrequency: 'daily',
          scheduleTime: '09:00',
          scheduleTimezone: 'UTC',
        }
      : {
          id: `n-${ts}-1`,
          type: 'trigger',
          label: TRIGGER_LABELS[params.trigger] || 'Trigger',
          description: 'Starts this automation.',
          configSummary: `Trigger: ${params.trigger}`,
          triggerType: params.trigger,
        },
  ];

  if (params.action === 'generate_ai_content') {
    nodes.push({
      id: `n-${ts}-2`,
      type: 'agent',
      label: params.actionTitle.trim() || 'Generate draft',
      description: 'Drafts a structured summary for review.',
      configSummary: params.agent ? `${params.agent.name}` : 'AI Agent',
      agentId: params.agent?.id,
      agentName: params.agent?.name,
      agentRole: params.agent?.role || 'Project Manager Agent',
      taskInstructions:
        params.actionTitle.trim() || 'Review {{payload.title}} and propose clear next steps.',
      outputFormat: 'bullet_summary',
      outputDestination: 'execution_log',
      timeoutSeconds: 30,
    });
  } else if (params.action === 'create_notification') {
    nodes.push({
      id: `n-${ts}-2`,
      type: 'notification',
      label: params.actionTitle.trim() || 'Workspace reminder',
      description: 'Creates an internal notification.',
      configSummary: 'In-app notification',
      notificationTitle: params.actionTitle.trim() || 'Automation reminder',
      notificationBody: 'Triggered for {{payload.title}}.',
    });
  } else if (params.action === 'request_human_approval') {
    nodes.push({
      id: `n-${ts}-2`,
      type: 'approval',
      label: params.actionTitle.trim() || 'Human review',
      description: 'Pauses until a reviewer approves.',
      configSummary: 'Reviewer: Manager',
      requiresApproval: true,
      reviewerRole: 'Manager',
      approvalDeadlineHours: 24,
    });
  } else {
    nodes.push({
      id: `n-${ts}-2`,
      type: 'action',
      label: params.actionTitle.trim() || ACTION_LABELS[params.action] || 'Workspace action',
      description: ACTION_LABELS[params.action] || 'Runs an internal workspace action.',
      configSummary: `Internal: ${params.action}`,
      actionKind: params.action,
      actionPayload: {
        title: params.actionTitle.trim() || 'Follow-up for {{payload.title}}',
        priority: 'Medium',
      },
    });
  }

  if (params.includeApproval && params.action !== 'request_human_approval') {
    nodes.push({
      id: `n-${ts}-3`,
      type: 'approval',
      label: 'Human approval check',
      description: 'Pauses for a Manager review before completing.',
      configSummary: 'Reviewer: Manager',
      requiresApproval: true,
      reviewerRole: 'Manager',
      approvalDeadlineHours: 24,
    });
  }

  nodes.push({
    id: `n-${ts}-end`,
    type: 'end',
    label: 'Complete',
    description: 'Saves the result in Execution History.',
    configSummary: 'Logged',
  });

  return nodes;
}

export function GuidedAutomationModal({
  workspaceId,
  agents,
  providerStatus,
  getAuthHeaders,
  onSaveWorkflow,
  onToggleActive,
  onClose,
  onCreated,
}: {
  workspaceId: string;
  agents: AIAgent[];
  providerStatus: ProviderHealthInfo | null;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onSaveWorkflow: (wf: WorkflowDraft) => Promise<WorkflowDraft | null>;
  onToggleActive: (id: string, active: boolean) => Promise<string | null>;
  onClose: () => void;
  onCreated: (wf: WorkflowDraft, activated: boolean) => void;
}) {
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<TriggerEventType>('task_created');
  const [action, setAction] = useState<WorkflowActionKind>('create_notification');
  const [actionTitle, setActionTitle] = useState('');
  const [includeApproval, setIncludeApproval] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [aiDraft, setAiDraft] = useState<WorkflowDraft | null>(null);
  const [aiNote, setAiNote] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorGuidance, setErrorGuidance] = useState('');

  const showError = (raw: string) => {
    const f = toFriendlyError(raw);
    setErrorMsg(f.summary);
    setErrorGuidance(f.guidance);
  };

  const buildCandidateDraft = (desiredStatus: 'Draft' | 'Active' = 'Draft'): WorkflowDraft => {
    if (aiDraft) {
      return {
        ...aiDraft,
        workspaceId,
        name: name.trim() || aiDraft.name,
        status: desiredStatus,
        updatedAt: new Date().toISOString(),
      };
    }
    const nodes = buildSimpleNodes({
      trigger,
      action,
      actionTitle,
      includeApproval,
      agent: agents[0],
    });
    const edges = nodes.slice(0, -1).map((n, idx) => ({
      id: `e-${idx + 1}`,
      from: n.id,
      to: nodes[idx + 1].id,
      label: n.type === 'approval' ? 'Approved' : undefined,
    }));
    const defaultName =
      name.trim() || `${SIMPLE_ACTIONS.find((a) => a.value === action)?.title || 'Automation'} on ${SIMPLE_TRIGGERS.find((t) => t.value === trigger)?.title || 'event'}`;
    return {
      id: `wf-${Date.now()}`,
      workspaceId,
      name: defaultName,
      description: `Guided automation: ${TRIGGER_LABELS[trigger] || trigger} → ${ACTION_LABELS[action] || action}`,
      status: desiredStatus,
      triggerType: trigger,
      maxRetries: 2,
      timeoutSeconds: 45,
      executionMode: (providerStatus?.configured ? 'live' : 'demo_simulated') as ExecutionMode,
      executionStrategy: 'sequential',
      nodes,
      edges,
      updatedAt: new Date().toISOString(),
    };
  };

  const handleGenerateDraft = async () => {
    const trimmed = aiPrompt.trim();
    if (trimmed.length < 6) {
      showError('Describe what you want automated in at least a short sentence.');
      return;
    }
    setGenerating(true);
    setErrorMsg('');
    setErrorGuidance('');
    setAiNote('');
    try {
      const mode: ExecutionMode = providerStatus?.configured ? 'live' : 'demo_simulated';
      const hdrs = mode === 'live' && getAuthHeaders ? await getAuthHeaders() : {};
      const res = await fetch('/api/workflows/generate-from-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          prompt: trimmed,
          mode,
          availableAgents: agents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.draft) {
        showError(data?.error || 'Could not generate a workflow draft.');
        return;
      }
      const draft = data.draft as WorkflowDraft;
      setAiDraft(draft);
      setName(draft.name || '');
      setAiNote(
        data.isSimulated
          ? 'Draft created in Demo blueprint mode. Review every step before activating.'
          : 'Draft prepared by AI. Review every step carefully before activating.'
      );
      setStep(3);
    } catch {
      showError('Network error while preparing your draft.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveAndFinish = async (activateNow: boolean) => {
    setBusy(true);
    setErrorMsg('');
    setErrorGuidance('');
    try {
      const candidate = buildCandidateDraft('Draft');
      const saved = await onSaveWorkflow(candidate);
      if (!saved) {
        showError('Could not save this automation draft.');
        return;
      }
      let activated = false;
      if (activateNow) {
        const err = await onToggleActive(saved.id, true);
        if (err) {
          showError(err);
          onCreated(saved, false);
          return;
        }
        activated = true;
      }
      onCreated(saved, activated);
    } finally {
      setBusy(false);
    }
  };

  const previewDraft = buildCandidateDraft('Draft');
  const flowSummary = describeWorkflowFlow(previewDraft);
  const warnings = getSensitiveWorkflowActions(previewDraft.nodes);
  const steps: { id: Step; label: string }[] = [
    { id: 1, label: 'Trigger' },
    { id: 2, label: 'Action' },
    { id: 3, label: 'Review' },
    { id: 4, label: 'Activate' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-auto-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <div>
            <h2 id="guided-auto-title" className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
              Create Automation
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Step {step} of 4 · {steps[step - 1].label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close creator"
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step progress bar */}
        <div className="grid grid-cols-4 border-b border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C]">
          {steps.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`py-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                step === s.id
                  ? 'text-violet-700 dark:text-violet-300 border-b-2 border-violet-600'
                  : s.id < step
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {s.id}. {s.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="px-5 sm:px-6 py-5 space-y-5">
          {errorMsg && (
            <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-sm text-rose-900 dark:text-rose-100">
              <div className="font-medium">{errorMsg}</div>
              {errorGuidance && <div className="mt-1 text-xs opacity-90">{errorGuidance}</div>}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              {/* Optional Natural-Language AI draft */}
              <div className="space-y-2.5 pb-5 border-b border-slate-200 dark:border-[#1E2942]">
                <label htmlFor="guided-ai-prompt" className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                  <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  Describe it in plain words (optional)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="guided-ai-prompt"
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="e.g., When a new task is created, remind the team and ask Manager approval"
                    className={inputClass()}
                  />
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerateDraft}
                    className={`${secondaryButtonClass()} min-h-[44px]`}
                  >
                    {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Draft with AI
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {providerStatus?.configured
                    ? 'AI prepares an editable draft for your review — nothing runs automatically.'
                    : 'AI key is unavailable right now; creates a safe editable blueprint draft.'}
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Or choose when it should start
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SIMPLE_TRIGGERS.map((opt) => {
                    const active = !aiDraft && trigger === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setAiDraft(null);
                          setTrigger(opt.value);
                        }}
                        className={`text-left rounded-xl border p-3.5 min-h-[60px] transition-colors cursor-pointer ${
                          active
                            ? 'border-violet-600 bg-violet-600/8 dark:bg-violet-500/15'
                            : 'border-slate-200 dark:border-[#1E2942] hover:bg-slate-50 dark:hover:bg-[#141E36]'
                        }`}
                      >
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {opt.title}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {opt.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              {aiDraft && (
                <div className="text-xs text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/50 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span>Using your AI-prepared draft steps.</span>
                  <button
                    type="button"
                    onClick={() => setAiDraft(null)}
                    className="underline font-medium cursor-pointer shrink-0"
                  >
                    Switch to manual
                  </button>
                </div>
              )}
              <div>
                <label htmlFor="guided-name" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Automation Name
                </label>
                <input
                  id="guided-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Team Reminder on New Tasks"
                  className={inputClass()}
                />
              </div>

              {!aiDraft && (
                <>
                  <div className="space-y-2">
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      What should happen?
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {SIMPLE_ACTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setAction(opt.value)}
                          className={`text-left rounded-xl border p-3.5 min-h-[54px] transition-colors cursor-pointer ${
                            action === opt.value
                              ? 'border-violet-600 bg-violet-600/8 dark:bg-violet-500/15'
                              : 'border-slate-200 dark:border-[#1E2942] hover:bg-slate-50 dark:hover:bg-[#141E36]'
                          }`}
                        >
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {opt.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {opt.hint}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="guided-action-title" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                      Message or task title (optional)
                    </label>
                    <input
                      id="guided-action-title"
                      type="text"
                      value={actionTitle}
                      onChange={(e) => setActionTitle(e.target.value)}
                      placeholder="e.g., Follow up on {{payload.title}}"
                      className={inputClass()}
                    />
                  </div>

                  {action !== 'request_human_approval' && (
                    <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 min-h-[40px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeApproval}
                        onChange={(e) => setIncludeApproval(e.target.checked)}
                        className="h-4 w-4 rounded accent-violet-600"
                      />
                      Require Manager approval before finishing
                    </label>
                  )}
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              {aiNote && (
                <p className="text-xs text-slate-600 dark:text-slate-300">{aiNote}</p>
              )}
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {previewDraft.name}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Review trigger, actions, and expected result before saving or activating.
                </p>
              </div>

              <dl className="divide-y divide-slate-200 dark:divide-[#1E2942] border-y border-slate-200 dark:border-[#1E2942]">
                <div className="py-3">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Trigger</dt>
                  <dd className="mt-0.5 text-sm text-slate-900 dark:text-slate-100">{flowSummary.triggerText}</dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Actions</dt>
                  <dd className="mt-1 space-y-1 text-sm text-slate-900 dark:text-slate-100">
                    {flowSummary.actionSteps.map((s, idx) => (
                      <div key={idx}>
                        {idx + 1}. {s}
                      </div>
                    ))}
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Expected result</dt>
                  <dd className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">{flowSummary.expectedResult}</dd>
                </div>
              </dl>

              {warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/80 dark:bg-amber-950/25 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <div className="font-semibold">Confirmation required before running</div>
                    <div className="mt-0.5 opacity-90">
                      This automation includes actions that {warnings.map((w) => w.reason.toLowerCase()).join(' ')} You will always be asked to confirm before running it.
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Ready to save "{previewDraft.name}"
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Save as Draft to edit later in the builder, or activate it now so it listens for matching events in this workspace.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveAndFinish(false)}
                  className={`${secondaryButtonClass()} min-h-[48px] w-full`}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveAndFinish(true)}
                  className={`${primaryButtonClass()} min-h-[48px] w-full`}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Save &amp; Activate
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Existing workspace permissions apply. Only authorized roles can activate workflows.
              </p>
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C]/60">
          <button
            type="button"
            onClick={() => (step === 1 ? onClose() : setStep((s) => (s - 1) as Step))}
            className={`${secondaryButtonClass()} min-h-[44px]`}
          >
            <ArrowLeft className="h-4 w-4" />
            {step === 1 ? 'Cancel' : 'Back'}
          </button>
          {step < 4 && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setErrorGuidance('');
                setStep((s) => (s + 1) as Step);
              }}
              className={`${primaryButtonClass()} min-h-[44px]`}
            >
              Next
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
