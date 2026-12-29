import React, { useState } from 'react';
import {
  Plus,
  Save,
  Play,
  ArrowDown,
  ArrowUp,
  Trash2,
  Zap,
  Clock,
  Bot,
  GitBranch,
  ShieldCheck,
  Send,
  Timer,
  Bell,
  Flag,
  Copy,
  Power,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Link2,
  Sparkles,
} from 'lucide-react';
import {
  AIAgent,
  ConditionOperator,
  ConditionRule,
  ExecutionMode,
  HumanMember,
  PageRoute,
  ProviderHealthInfo,
  TriggerEventType,
  WorkflowActionKind,
  WorkflowDraft,
  WorkflowEdge,
  WorkflowExecutionRecord,
  WorkflowExecutionStepRecord,
  WorkflowNode,
  WorkflowNodeType,
} from '../types';
import { WORKFLOW_TEMPLATES } from '../data/workflowTemplates';
import { CopyPromptButton } from '../components/CopyPromptButton';
import {
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const NODE_META: Record<
  WorkflowNodeType,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    defaultDesc: string;
    defaultConfig: string;
  }
> = {
  trigger: {
    label: 'Trigger',
    icon: Zap,
    defaultDesc: 'Entry event that starts this workflow.',
    defaultConfig: 'Trigger: manual',
  },
  schedule: {
    label: 'Schedule',
    icon: Clock,
    defaultDesc: 'Time-based schedule (manual-run fallback without always-on cron).',
    defaultConfig: 'Daily · 09:00 UTC (Manual Only)',
  },
  action: {
    label: 'Action',
    icon: Send,
    defaultDesc: 'Executes a supported internal workspace action.',
    defaultConfig: 'Internal: create_notification',
  },
  agent: {
    label: 'AI Agent',
    icon: Bot,
    defaultDesc: 'Runs a specialized Phase 2 AI agent node sequentially.',
    defaultConfig: 'Output: execution_log',
  },
  condition: {
    label: 'Condition',
    icon: GitBranch,
    defaultDesc: 'Evaluates AND/OR rules against the event payload.',
    defaultConfig: 'Rule: priority equals High',
  },
  approval: {
    label: 'Human Approval',
    icon: ShieldCheck,
    defaultDesc: 'Pauses execution until a reviewer approves or rejects.',
    defaultConfig: 'Reviewer role: Manager',
  },
  delay: {
    label: 'Delay',
    icon: Timer,
    defaultDesc: 'Short wait step between actions (capped at 2s inline).',
    defaultConfig: 'Wait: 1s',
  },
  notification: {
    label: 'Notification',
    icon: Bell,
    defaultDesc: 'Creates a real in-app workspace notification.',
    defaultConfig: 'Internal in-app notification',
  },
  end: {
    label: 'End',
    icon: Flag,
    defaultDesc: 'Completes the workflow and records execution timing.',
    defaultConfig: 'Audit outcome saved',
  },
};

const TRIGGER_OPTIONS: { value: TriggerEventType; label: string }[] = [
  { value: 'manual', label: 'Manual trigger' },
  { value: 'scheduled', label: 'Scheduled trigger (manual fallback)' },
  { value: 'task_created', label: 'New task created' },
  { value: 'task_status_changed', label: 'Task status changed' },
  { value: 'project_created', label: 'New project created' },
  { value: 'agent_task_completed', label: 'AI agent task completed' },
  { value: 'human_approval_received', label: 'Human approval received' },
  { value: 'workspace_event', label: 'New workspace event' },
];

const OPERATORS: { value: ConditionOperator; label: string }[] = [
  { value: 'equals', label: 'Equals' },
  { value: 'not_equals', label: 'Not equals' },
  { value: 'contains', label: 'Contains' },
  { value: 'greater_than', label: 'Greater than' },
  { value: 'less_than', label: 'Less than' },
  { value: 'is_empty', label: 'Is empty' },
  { value: 'is_not_empty', label: 'Is not empty' },
];

const INTERNAL_ACTIONS: { value: WorkflowActionKind; label: string }[] = [
  { value: 'create_task', label: 'Create task' },
  { value: 'update_task', label: 'Update task' },
  { value: 'assign_task', label: 'Assign task' },
  { value: 'assign_ai_agent', label: 'Assign AI agent' },
  { value: 'add_task_comment', label: 'Add task comment' },
  { value: 'create_project', label: 'Create project' },
  { value: 'update_project', label: 'Update project' },
  { value: 'generate_ai_content', label: 'Generate AI content' },
  { value: 'request_human_approval', label: 'Request human approval' },
  { value: 'create_notification', label: 'Create notification' },
  { value: 'send_internal_message', label: 'Send internal message' },
];

const EXTERNAL_ACTIONS: { value: WorkflowActionKind; label: string }[] = [
  { value: 'external_email', label: 'External Email (Not configured — blocks)' },
  { value: 'external_slack', label: 'External Slack (Not configured — blocks)' },
  { value: 'external_webhook', label: 'External Webhook (Not configured — blocks)' },
  { value: 'external_payment', label: 'External Payment (Not configured — blocks)' },
];

function rebuildSequentialEdges(nodes: WorkflowNode[]): WorkflowEdge[] {
  const edges: WorkflowEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push({
      id: `e-${nodes[i].id}-${nodes[i + 1].id}`,
      from: nodes[i].id,
      to: nodes[i + 1].id,
      label: nodes[i].type === 'condition' ? 'True' : nodes[i].type === 'approval' ? 'Approved' : undefined,
      branch: nodes[i].type === 'condition' ? 'true' : undefined,
    });
  }
  return edges;
}

export function AutomationStudioPage({
  workspaceId,
  workflows,
  agents,
  members,
  providerStatus,
  initialWorkflowId,
  onSaveWorkflow,
  onDuplicateWorkflow,
  onDeleteWorkflow,
  onToggleActive,
  onExecuteWorkflow,
  onRecordValidation,
  onNavigate,
  getAuthHeaders,
}: {
  workspaceId: string;
  workflows: WorkflowDraft[];
  agents: AIAgent[];
  members: HumanMember[];
  providerStatus: ProviderHealthInfo | null;
  initialWorkflowId?: string | null;
  onSaveWorkflow: (wf: WorkflowDraft) => Promise<WorkflowDraft | null>;
  onDuplicateWorkflow: (id: string) => Promise<WorkflowDraft | null>;
  onDeleteWorkflow?: (id: string) => Promise<string | null>;
  onToggleActive: (id: string, active: boolean) => Promise<string | null>;
  onExecuteWorkflow: (
    id: string,
    mode: ExecutionMode,
    payload: Record<string, unknown>
  ) => Promise<{ execution?: WorkflowExecutionRecord; steps?: WorkflowExecutionStepRecord[]; error?: string }>;
  onRecordValidation: (
    wf: WorkflowDraft,
    result: { valid: boolean; message: string; warnings: string[]; issues: string[] }
  ) => void;
  onNavigate: (route: PageRoute) => void;
  getAuthHeaders?: () => Promise<Record<string, string>>;
}) {
  const starter =
    (initialWorkflowId ? workflows.find((w) => w.id === initialWorkflowId) : undefined) ||
    workflows[0];

  const [selectedId, setSelectedId] = useState<string>(starter?.id || 'new');
  const [name, setName] = useState(starter?.name || 'New Automation Workflow');
  const [description, setDescription] = useState(
    starter?.description || 'Configure triggers, conditions, AI nodes, approvals, and real internal actions.'
  );
  const [status, setStatus] = useState<WorkflowDraft['status']>(starter?.status || 'Draft');
  const [nodes, setNodes] = useState<WorkflowNode[]>(starter?.nodes || []);
  const [edges, setEdges] = useState<WorkflowEdge[]>(starter?.edges || []);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(starter?.nodes[0]?.id || null);
  const [maxRetries, setMaxRetries] = useState<number>(starter?.maxRetries ?? 2);
  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(starter?.timeoutSeconds ?? 55);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [execMode, setExecMode] = useState<ExecutionMode>(
    starter?.executionMode || (providerStatus?.configured ? 'live' : 'demo_simulated')
  );
  const [executionStrategy, setExecutionStrategy] = useState<'sequential' | 'parallel'>(
    starter?.executionStrategy || 'sequential'
  );
  const [testPayloadText, setTestPayloadText] = useState('{"title":"Urgent customer billing check","priority":"High"}');

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [validationResult, setValidationResult] = useState<{
    valid: boolean;
    message: string;
    issues: string[];
    warnings: string[];
  } | null>(null);
  const [lastRun, setLastRun] = useState<{
    execution: WorkflowExecutionRecord;
    steps: WorkflowExecutionStepRecord[];
  } | null>(null);

  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeBranch, setEdgeBranch] = useState<'default' | 'true' | 'false'>('default');
  const [aiPrompt, setAiPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genNotice, setGenNotice] = useState('');

  const loadWorkflow = (wf: WorkflowDraft) => {
    setSelectedId(wf.id);
    setName(wf.name);
    setDescription(wf.description);
    setStatus(wf.status);
    setNodes(wf.nodes);
    setEdges(wf.edges.length > 0 ? wf.edges : rebuildSequentialEdges(wf.nodes));
    setSelectedNodeId(wf.nodes[0]?.id || null);
    setMaxRetries(wf.maxRetries ?? 2);
    setTimeoutSeconds(wf.timeoutSeconds ?? 55);
    setConfirmDelete(false);
    setExecMode(wf.executionMode || 'demo_simulated');
    setExecutionStrategy(wf.executionStrategy || 'sequential');
    setValidationResult(null);
    setLastRun(null);
    setErrorMsg('');
  };

  const createNewDraft = () => {
    const id = `new-${Date.now()}`;
    const starterNodes: WorkflowNode[] = [
      {
        id: `n-${Date.now()}-1`,
        type: 'trigger',
        label: 'Manual or Event Trigger',
        description: NODE_META.trigger.defaultDesc,
        configSummary: 'Trigger: manual',
        triggerType: 'manual',
      },
      {
        id: `n-${Date.now()}-2`,
        type: 'notification',
        label: 'Notify Workspace',
        description: NODE_META.notification.defaultDesc,
        configSummary: 'Internal in-app notification',
        notificationTitle: 'Workflow ran successfully',
        notificationBody: 'Triggered with {{payload.title}}',
      },
      {
        id: `n-${Date.now()}-3`,
        type: 'end',
        label: 'End',
        description: NODE_META.end.defaultDesc,
        configSummary: 'Audit outcome saved',
      },
    ];
    setSelectedId(id);
    setName('Untitled Automation');
    setDescription('Draft workflow ready for configuration.');
    setStatus('Draft');
    setNodes(starterNodes);
    setEdges(rebuildSequentialEdges(starterNodes));
    setSelectedNodeId(starterNodes[0].id);
    setValidationResult(null);
    setLastRun(null);
    setErrorMsg('');
  };

  const addNode = (type: WorkflowNodeType) => {
    const meta = NODE_META[type];
    const newNode: WorkflowNode = {
      id: `n-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      type,
      label: `New ${meta.label}`,
      description: meta.defaultDesc,
      configSummary: meta.defaultConfig,
      triggerType: type === 'trigger' ? 'manual' : undefined,
      scheduleFrequency: type === 'schedule' ? 'daily' : undefined,
      scheduleTime: type === 'schedule' ? '09:00' : undefined,
      scheduleTimezone: type === 'schedule' ? 'UTC' : undefined,
      actionKind: type === 'action' ? 'create_notification' : undefined,
      externalAction: false,
      agentId: type === 'agent' ? agents[0]?.id : undefined,
      agentName: type === 'agent' ? agents[0]?.name : undefined,
      agentRole: type === 'agent' ? agents[0]?.role : undefined,
      taskInstructions: type === 'agent' ? 'Analyze {{payload.title}} and propose clear next steps.' : undefined,
      outputFormat: type === 'agent' ? 'bullet_summary' : undefined,
      outputDestination: type === 'agent' ? 'execution_log' : undefined,
      timeoutSeconds: type === 'agent' ? 30 : undefined,
      conditionCombinator: type === 'condition' ? 'AND' : undefined,
      conditions:
        type === 'condition'
          ? [{ id: `c-${Date.now()}`, field: 'priority', operator: 'equals', value: 'High' }]
          : undefined,
      requiresApproval: type === 'approval',
      reviewerRole: type === 'approval' ? 'Manager' : undefined,
      approvalDeadlineHours: type === 'approval' ? 24 : undefined,
      delaySeconds: type === 'delay' ? 1 : undefined,
      notificationTitle: type === 'notification' ? 'Workflow update' : undefined,
      notificationBody: type === 'notification' ? 'Step executed for {{payload.title}}' : undefined,
    };
    const nextNodes = [...nodes, newNode];
    setNodes(nextNodes);
    if (nodes.length > 0) {
      setEdges((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, from: nodes[nodes.length - 1].id, to: newNode.id },
      ]);
    }
    setSelectedNodeId(newNode.id);
    setValidationResult(null);
  };

  const moveNode = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= nodes.length) return;
    const copy = [...nodes];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setNodes(copy);
    setEdges(rebuildSequentialEdges(copy));
  };

  const deleteNode = (id: string) => {
    const next = nodes.filter((n) => n.id !== id);
    setNodes(next);
    setEdges((prev) => prev.filter((e) => e.from !== id && e.to !== id));
    if (selectedNodeId === id) setSelectedNodeId(next[0]?.id || null);
  };

  const updateSelectedNode = (patch: Partial<WorkflowNode>) => {
    if (!selectedNodeId) return;
    setNodes((prev) => prev.map((n) => (n.id === selectedNodeId ? { ...n, ...patch } : n)));
  };

  const buildDraftPayload = (nextStatus?: WorkflowDraft['status']): WorkflowDraft => {
    const triggerNode = nodes.find((n) => n.type === 'trigger' || n.type === 'schedule');
    return {
      id: selectedId.startsWith('new') ? `wf-${Date.now()}` : selectedId,
      workspaceId,
      name: name.trim() || 'Untitled Workflow',
      description: description.trim(),
      status: nextStatus || status,
      triggerType:
        triggerNode?.type === 'schedule'
          ? 'scheduled'
          : triggerNode?.triggerType || 'manual',
      maxRetries,
      timeoutSeconds: Math.max(5, Math.min(90, Number(timeoutSeconds) || 55)),
      executionMode: execMode,
      executionStrategy,
      nodes,
      edges: edges.length > 0 ? edges : rebuildSequentialEdges(nodes),
      updatedAt: new Date().toISOString(),
    };
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrorMsg('Workflow name must be at least 2 characters before saving.');
      return;
    }
    if (nodes.length === 0) {
      setErrorMsg('Add at least one Trigger or Schedule node before saving.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    const saved = await onSaveWorkflow(buildDraftPayload());
    setSaving(false);
    if (saved) {
      setSelectedId(saved.id);
      setStatus(saved.status);
    }
  };

  const handleDeleteCurrent = async () => {
    if (!onDeleteWorkflow || selectedId.startsWith('new')) return;
    setDeleting(true);
    setErrorMsg('');
    const err = await onDeleteWorkflow(selectedId);
    setDeleting(false);
    setConfirmDelete(false);
    if (err) {
      setErrorMsg(err);
      return;
    }
    const remaining = workflows.filter((w) => w.id !== selectedId);
    if (remaining[0]) loadWorkflow(remaining[0]);
    else createNewDraft();
  };

  const handleValidate = async () => {
    setTesting(true);
    setValidationResult(null);
    setErrorMsg('');
    try {
      const payloadEdges = edges.length > 0 ? edges : rebuildSequentialEdges(nodes);
      const res = await fetch('/api/workflows/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, nodes, edges: payloadEdges }),
      });
      const data = await res.json();
      const result = {
        valid: Boolean(data.valid),
        message: data.message || 'Validation completed.',
        issues: Array.isArray(data.issues) ? data.issues : [],
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
      };
      setValidationResult(result);
      onRecordValidation(buildDraftPayload(result.valid ? 'Validated Draft' : 'Draft'), result);
    } catch {
      setErrorMsg('Could not reach validation endpoint.');
    } finally {
      setTesting(false);
    }
  };

  const handleRunTest = async () => {
    setRunning(true);
    setErrorMsg('');
    setLastRun(null);
    try {
      let parsedPayload: Record<string, unknown> = {};
      try {
        parsedPayload = JSON.parse(testPayloadText);
      } catch {
        setErrorMsg('Test Event Payload must be valid JSON.');
        setRunning(false);
        return;
      }
      const saved = await onSaveWorkflow(buildDraftPayload());
      if (!saved) {
        setRunning(false);
        return;
      }
      setSelectedId(saved.id);
      setStatus(saved.status);
      const out = await onExecuteWorkflow(saved.id, execMode, parsedPayload);
      if (out.error) {
        setErrorMsg(out.error);
      } else if (out.execution && out.steps) {
        setLastRun({ execution: out.execution, steps: out.steps });
      }
    } finally {
      setRunning(false);
    }
  };

  const handleToggleActive = async () => {
    setErrorMsg('');
    if (selectedId.startsWith('new')) {
      const saved = await onSaveWorkflow(buildDraftPayload());
      if (!saved) return;
      setSelectedId(saved.id);
      const err = await onToggleActive(saved.id, true);
      if (err) setErrorMsg(err);
      else setStatus('Active');
      return;
    }
    const nextActive = status !== 'Active';
    const err = await onToggleActive(selectedId, nextActive);
    if (err) setErrorMsg(err);
    else setStatus(nextActive ? 'Active' : 'Paused');
  };

  const handleAddEdge = () => {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    if (edges.some((e) => e.from === edgeFrom && e.to === edgeTo && (e.branch || 'default') === edgeBranch)) return;
    const fromNode = nodes.find((n) => n.id === edgeFrom);
    const effectiveBranch = fromNode?.type === 'condition' ? edgeBranch : 'default';
    setEdges((prev) => [
      ...prev,
      {
        id: `e-${Date.now()}`,
        from: edgeFrom,
        to: edgeTo,
        branch: effectiveBranch === 'default' ? undefined : effectiveBranch,
        label: effectiveBranch === 'true' ? 'True' : effectiveBranch === 'false' ? 'False' : undefined,
      },
    ]);
    setEdgeFrom('');
    setEdgeTo('');
    setEdgeBranch('default');
  };

  const handleGenerateFromPrompt = async () => {
    const trimmed = aiPrompt.trim();
    if (trimmed.length < 6) {
      setErrorMsg('Describe the workflow you want to build (at least 6 characters).');
      return;
    }
    setGenerating(true);
    setErrorMsg('');
    setGenNotice('');
    try {
      const authHeaders = execMode === 'live' && getAuthHeaders ? await getAuthHeaders() : {};
      const res = await fetch('/api/workflows/generate-from-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          workspaceId,
          prompt: trimmed,
          mode: execMode,
          availableAgents: agents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not generate workflow draft.');
        return;
      }
      if (data?.draft) {
        loadWorkflow(data.draft as WorkflowDraft);
        setGenNotice(
          data.isSimulated
            ? `Draft created using deterministic blueprint (${data.model}) — review nodes before saving or switching to Live AI Engine.`
            : `Draft generated live by ${data.provider} (${data.model}) — review & save to persist.`
        );
        if (data.validation) {
          setValidationResult({
            valid: Boolean(data.validation.valid),
            message: data.validation.valid
              ? 'Generated workflow passed graph validation checks.'
              : 'Generated workflow has validation warnings — review before activating.',
            issues: Array.isArray(data.validation.issues) ? data.validation.issues : [],
            warnings: Array.isArray(data.validation.warnings) ? data.validation.warnings : [],
          });
        }
      }
    } catch {
      setErrorMsg('Could not reach prompt-to-workflow generator endpoint.');
    } finally {
      setGenerating(false);
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automation Studio"
        description="Build, connect, validate, schedule, activate, and execute real sequential workflows across AI agents, human approvals, and internal workspace actions."
        actions={
          <>
            <button type="button" onClick={createNewDraft} className={secondaryButtonClass()}>
              <Plus className="h-4 w-4" />
              New
            </button>
            {!selectedId.startsWith('new') && (
              <button
                type="button"
                onClick={async () => {
                  const copy = await onDuplicateWorkflow(selectedId);
                  if (copy) loadWorkflow(copy);
                }}
                className={secondaryButtonClass()}
              >
                <Copy className="h-4 w-4" />
                Duplicate
              </button>
            )}
            {!selectedId.startsWith('new') && onDeleteWorkflow && (
              confirmDelete ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteCurrent}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs sm:text-sm font-medium text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    {deleting ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className={secondaryButtonClass()}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className={secondaryButtonClass()}
                >
                  <Trash2 className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  Delete
                </button>
              )
            )}
            <button type="button" disabled={saving} onClick={handleSave} className={secondaryButtonClass()}>
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={handleToggleActive}
              className={
                status === 'Active'
                  ? 'inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-amber-500 cursor-pointer'
                  : 'inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-emerald-500 cursor-pointer'
              }
            >
              <Power className="h-4 w-4" />
              {status === 'Active' ? 'Deactivate' : 'Activate'}
            </button>
            <button
              type="button"
              disabled={running}
              onClick={handleRunTest}
              className={primaryButtonClass()}
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {running ? 'Running...' : 'Save & Run'}
            </button>
          </>
        }
      />

      <NoticeStrip
        tone="info"
        title="Real Internal Execution Engine Active"
        message="Internal actions (tasks, comments, projects, notifications, chat) and Phase 2 AI Agent nodes execute server-side with persistent logs. External email/Slack/payment connectors remain blocked until configured, and no always-on background cron daemon is attached."
      />

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-sm text-rose-900 dark:text-rose-100">
          {errorMsg}
        </div>
      )}

      {genNotice && (
        <div className="rounded-xl border border-violet-200 dark:border-violet-800/60 bg-violet-50/70 dark:bg-violet-950/25 px-4 py-2.5 text-xs text-violet-900 dark:text-violet-100">
          {genNotice}
        </div>
      )}

      {/* Prompt-to-Workflow Generator */}
      <div className={`${cardClass()} p-4 flex flex-col lg:flex-row lg:items-center gap-3`}>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label htmlFor="wf-ai-prompt" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Sparkles className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              Generate Workflow From Prompt ({execMode === 'live' ? 'Live AI Engine' : 'Simulated Blueprint'})
            </label>
            <CopyPromptButton text={aiPrompt} label="Copy Prompt" size="xs" />
          </div>
          <input
            id="wf-ai-prompt"
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="e.g. When a high priority task is created, draft a reply with AI, request manager approval, and notify the team"
            className={inputClass()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !generating) {
                e.preventDefault();
                void handleGenerateFromPrompt();
              }
            }}
          />
        </div>
        <button
          type="button"
          disabled={generating || aiPrompt.trim().length < 6}
          onClick={() => void handleGenerateFromPrompt()}
          className={`${primaryButtonClass()} shrink-0 lg:mt-5`}
        >
          {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {generating ? 'Generating...' : 'Generate Draft'}
        </button>
      </div>

      {/* Workflow Selector & Controls */}
      <div className={`${cardClass()} p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4`}>
        <div className="lg:col-span-3">
          <label htmlFor="wf-select" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Load Workflow / Template
          </label>
          <select
            id="wf-select"
            value={workflows.some((w) => w.id === selectedId) ? selectedId : ''}
            onChange={(e) => {
              const val = e.target.value;
              if (val.startsWith('tpl:')) {
                const tpl = WORKFLOW_TEMPLATES.find((t) => `tpl:${t.id}` === val);
                if (tpl) loadWorkflow(tpl.buildDraft(workspaceId));
                return;
              }
              const found = workflows.find((w) => w.id === val);
              if (found) loadWorkflow(found);
            }}
            className={inputClass()}
          >
            <optgroup label="Workspace Workflows">
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.status})
                </option>
              ))}
            </optgroup>
            <optgroup label="Templates (Configure First)">
              {WORKFLOW_TEMPLATES.map((t) => (
                <option key={t.id} value={`tpl:${t.id}`}>
                  [Template] {t.name}
                </option>
              ))}
            </optgroup>
            {!workflows.some((w) => w.id === selectedId) && (
              <option value="">(Unsaved) {name}</option>
            )}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="wf-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Workflow Name
          </label>
          <input id="wf-name" type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputClass()} />
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="wf-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Description
          </label>
          <input id="wf-desc" type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass()} />
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="wf-mode" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            AI Node Mode
          </label>
          <select id="wf-mode" value={execMode} onChange={(e) => setExecMode(e.target.value as ExecutionMode)} className={inputClass()}>
            <option value="live">Live AI Engine</option>
            <option value="demo_simulated">Simulated Demo</option>
          </select>
        </div>

        <div className="lg:col-span-1">
          <label htmlFor="wf-retries" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Retries
          </label>
          <input
            id="wf-retries"
            type="number"
            min={0}
            max={3}
            value={maxRetries}
            onChange={(e) => setMaxRetries(Math.max(0, Math.min(3, Number(e.target.value) || 0)))}
            className={inputClass()}
          />
        </div>

        <div className="lg:col-span-12 pt-2 flex flex-wrap items-center gap-3 border-t border-slate-100 dark:border-[#1E2942]">
          <label htmlFor="wf-strategy" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Execution Strategy
          </label>
          <select
            id="wf-strategy"
            value={executionStrategy}
            onChange={(e) => setExecutionStrategy(e.target.value === 'parallel' ? 'parallel' : 'sequential')}
            className={`${inputClass()} w-auto text-xs`}
          >
            <option value="sequential">Sequential (one node at a time)</option>
            <option value="parallel">Parallel Waves (independent nodes run concurrently)</option>
          </select>
          <label htmlFor="wf-timeout" className="text-xs font-medium text-slate-600 dark:text-slate-400 ml-2">
            Timeout (s)
          </label>
          <input
            id="wf-timeout"
            type="number"
            min={5}
            max={90}
            value={timeoutSeconds}
            onChange={(e) => setTimeoutSeconds(Math.max(5, Math.min(90, Number(e.target.value) || 55)))}
            className={`${inputClass()} w-20 text-xs`}
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {executionStrategy === 'parallel'
              ? 'Nodes at the same DAG depth run together via Promise.all.'
              : 'Strictly ordered step-by-step execution.'}
          </span>
        </div>
      </div>

      {/* Validation & Test Payload Strip */}
      <div className={`${cardClass()} p-4 flex flex-col lg:flex-row lg:items-center gap-3 justify-between`}>
        <div className="flex-1 min-w-0">
          <label htmlFor="wf-payload" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Manual Test Event Payload (JSON)
          </label>
          <input
            id="wf-payload"
            type="text"
            value={testPayloadText}
            onChange={(e) => setTestPayloadText(e.target.value)}
            className={`${inputClass()} font-mono text-xs`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 lg:pt-4">
          <button type="button" disabled={testing} onClick={handleValidate} className={secondaryButtonClass()}>
            {testing ? 'Validating...' : 'Validate Graph'}
          </button>
          <button type="button" onClick={() => onNavigate('workflows')} className={secondaryButtonClass()}>
            Open Dashboard
          </button>
        </div>
      </div>

      {validationResult && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            validationResult.valid
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/25 dark:text-emerald-100'
              : 'border-rose-200 bg-rose-50/80 text-rose-950 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-100'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {validationResult.valid ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            {validationResult.valid ? 'Validation Passed' : 'Validation Failed'}
          </div>
          <p className="mt-1 text-xs opacity-90">{validationResult.message}</p>
          {validationResult.issues.map((i) => (
            <div key={i} className="mt-1 text-xs">• Issue: {i}</div>
          ))}
          {validationResult.warnings.map((w) => (
            <div key={w} className="mt-1 text-xs opacity-85">• Warning: {w}</div>
          ))}
        </div>
      )}

      {/* Last Run Step Trace */}
      {lastRun && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Latest Run: {lastRun.execution.status} ({lastRun.execution.durationMs}ms)
            </div>
            <button type="button" onClick={() => onNavigate('workflows')} className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer">
              View Full Execution Dashboard
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {lastRun.steps.map((s) => (
              <div key={s.id} className="px-5 py-3 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {s.orderIndex}. {s.nodeLabel} ({s.nodeType})
                  </span>
                  <span
                    className={`font-semibold ${
                      s.status === 'Completed'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : s.status === 'Waiting Approval'
                        ? 'text-amber-700 dark:text-amber-400'
                        : s.status === 'Failed' || s.status === 'Blocked'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s.status} · {s.durationMs}ms
                  </span>
                </div>
                {s.outputSnapshot && (
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#090E1C] rounded-lg p-2.5">
                    {s.outputSnapshot}
                  </pre>
                )}
                {s.errorMessage && (
                  <p className="text-xs text-rose-700 dark:text-rose-400">{s.errorMessage}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3-Column Builder: Palette | Canvas & Connections | Node Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Palette */}
        <div className={`lg:col-span-3 ${cardClass()} p-4 space-y-1.5`}>
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 px-1 pb-2 border-b border-slate-200 dark:border-[#1E2942]">
            Add Node (9 Types)
          </div>
          {(Object.keys(NODE_META) as WorkflowNodeType[]).map((type) => {
            const meta = NODE_META[type];
            const Icon = meta.icon;
            return (
              <button
                key={type}
                type="button"
                onClick={() => addNode(type)}
                className="w-full flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] px-3 py-2 text-left text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-violet-500 transition-colors cursor-pointer"
              >
                <Icon className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>{meta.label}</span>
                <Plus className="h-3.5 w-3.5 ml-auto text-slate-400" />
              </button>
            );
          })}
        </div>

        {/* Visual Sequence & Connections */}
        <div className={`lg:col-span-5 ${cardClass()} p-5 space-y-4`}>
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#1E2942]">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Visual Flow ({nodes.length} nodes · {edges.length} links)
            </div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{status}</div>
          </div>

          {nodes.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Add a Trigger or Schedule node to begin building.
            </div>
          ) : (
            <div className="flex flex-col items-stretch">
              {nodes.map((node, index) => {
                const meta = NODE_META[node.type];
                const Icon = meta.icon;
                const active = node.id === selectedNodeId;
                return (
                  <div key={node.id} className="flex flex-col items-center">
                    <div
                      onClick={() => setSelectedNodeId(node.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedNodeId(node.id);
                      }}
                      className={`w-full rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        active
                          ? 'border-violet-600 bg-violet-50/40 dark:border-violet-500 dark:bg-violet-950/20'
                          : 'border-slate-200 dark:border-[#23314F] bg-white dark:bg-[#090E1C]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Icon className="h-4 w-4 text-violet-600 dark:text-violet-400 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {node.label}
                            </div>
                            <MetaLine
                              items={[
                                meta.label,
                                node.triggerType,
                                node.actionKind,
                                node.externalAction ? 'External (blocked)' : null,
                                node.requiresApproval ? `Approval (${node.reviewerRole || 'Manager'})` : null,
                              ]}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button type="button" aria-label="Move up" onClick={(e) => { e.stopPropagation(); moveNode(index, -1); }} disabled={index === 0} className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer">
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label="Move down" onClick={(e) => { e.stopPropagation(); moveNode(index, 1); }} disabled={index === nodes.length - 1} className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer">
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label="Delete node" onClick={(e) => { e.stopPropagation(); deleteNode(node.id); }} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                    {index < nodes.length - 1 && (
                      <div className="h-5 w-px bg-slate-300 dark:bg-[#2A3856]" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Explicit Edge Connector with Conditional Branch Support */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#1E2942] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Link2 className="h-3.5 w-3.5" />
              Node Connections & Branching
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select value={edgeFrom} onChange={(e) => setEdgeFrom(e.target.value)} className={inputClass()}>
                <option value="">From node...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>{n.label}</option>
                ))}
              </select>
              <select value={edgeTo} onChange={(e) => setEdgeTo(e.target.value)} className={inputClass()}>
                <option value="">To node...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>{n.label}</option>
                ))}
              </select>
              <select
                value={edgeBranch}
                onChange={(e) => setEdgeBranch(e.target.value as 'default' | 'true' | 'false')}
                className={inputClass()}
                aria-label="Condition branch"
              >
                <option value="default">Branch: Default</option>
                <option value="true">Branch: True</option>
                <option value="false">Branch: False</option>
              </select>
            </div>
            <button type="button" onClick={handleAddEdge} className={secondaryButtonClass()}>
              Connect Nodes
            </button>
            {edges.length > 0 && (
              <div className="pt-1 space-y-1.5 max-h-40 overflow-y-auto">
                {edges.map((edge) => {
                  const fromLabel = nodes.find((n) => n.id === edge.from)?.label || edge.from;
                  const toLabel = nodes.find((n) => n.id === edge.to)?.label || edge.to;
                  const br = edge.branch === 'true' ? 'True' : edge.branch === 'false' ? 'False' : null;
                  return (
                    <div
                      key={edge.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        {fromLabel} → {toLabel}
                        {br && (
                          <span className={`ml-1.5 font-semibold ${br === 'True' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                            [{br}]
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEdges((prev) => prev.filter((e) => e.id !== edge.id))}
                        aria-label={`Remove link from ${fromLabel} to ${toLabel}`}
                        className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Node Inspector */}
        <div className={`lg:col-span-4 ${cardClass()} p-5 space-y-4`}>
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 pb-2 border-b border-slate-200 dark:border-[#1E2942]">
            Node Configuration
          </div>
          {!selectedNode ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Select a node on the canvas to configure triggers, conditions, actions, AI instructions, or approval rules.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Label</label>
                <input
                  type="text"
                  value={selectedNode.label}
                  onChange={(e) => updateSelectedNode({ label: e.target.value })}
                  className={inputClass()}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={selectedNode.description}
                  onChange={(e) => updateSelectedNode({ description: e.target.value })}
                  className={inputClass()}
                />
              </div>

              {selectedNode.type === 'trigger' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Trigger Event</label>
                  <select
                    value={selectedNode.triggerType || 'manual'}
                    onChange={(e) =>
                      updateSelectedNode({
                        triggerType: e.target.value as TriggerEventType,
                        configSummary: `Trigger: ${e.target.value}`,
                      })
                    }
                    className={inputClass()}
                  >
                    {TRIGGER_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
              )}

              {selectedNode.type === 'schedule' && (
                <div className="space-y-3">
                  <select
                    value={selectedNode.scheduleFrequency || 'daily'}
                    onChange={(e) =>
                      updateSelectedNode({ scheduleFrequency: e.target.value as 'once' | 'daily' | 'weekly' })
                    }
                    className={inputClass()}
                  >
                    <option value="once">One-time</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={selectedNode.scheduleTime || '09:00'}
                      onChange={(e) => updateSelectedNode({ scheduleTime: e.target.value })}
                      className={inputClass()}
                    />
                    <input
                      type="text"
                      value={selectedNode.scheduleTimezone || 'UTC'}
                      onChange={(e) => updateSelectedNode({ scheduleTimezone: e.target.value })}
                      placeholder="UTC or Asia/Kolkata"
                      className={inputClass()}
                    />
                  </div>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Calculates accurate next run time, but requires manual trigger unless an external cron service is attached.
                  </p>
                </div>
              )}

              {selectedNode.type === 'condition' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Match Rules</span>
                    <select
                      value={selectedNode.conditionCombinator || 'AND'}
                      onChange={(e) => updateSelectedNode({ conditionCombinator: e.target.value as 'AND' | 'OR' })}
                      className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2 py-1 text-xs"
                    >
                      <option value="AND">AND (all)</option>
                      <option value="OR">OR (any)</option>
                    </select>
                  </div>
                  {(selectedNode.conditions || []).map((rule) => (
                    <div key={rule.id} className="space-y-1.5 rounded-lg border border-slate-200 dark:border-[#1E2942] p-2.5">
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={rule.field}
                          onChange={(e) => {
                            const next: ConditionRule[] = (selectedNode.conditions || []).map((r) =>
                              r.id === rule.id ? { ...r, field: e.target.value } : r
                            );
                            updateSelectedNode({ conditions: next });
                          }}
                          placeholder="Field (e.g. priority)"
                          className={inputClass()}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedNode({
                              conditions: (selectedNode.conditions || []).filter((r) => r.id !== rule.id),
                            })
                          }
                          className="px-2 text-xs text-rose-600 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          value={rule.operator}
                          onChange={(e) => {
                            const next = (selectedNode.conditions || []).map((r) =>
                              r.id === rule.id ? { ...r, operator: e.target.value as ConditionOperator } : r
                            );
                            updateSelectedNode({ conditions: next });
                          }}
                          className={inputClass()}
                        >
                          {OPERATORS.map((op) => (
                            <option key={op.value} value={op.value}>{op.label}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={rule.value}
                          disabled={rule.operator === 'is_empty' || rule.operator === 'is_not_empty'}
                          onChange={(e) => {
                            const next = (selectedNode.conditions || []).map((r) =>
                              r.id === rule.id ? { ...r, value: e.target.value } : r
                            );
                            updateSelectedNode({ conditions: next });
                          }}
                          placeholder="Value"
                          className={inputClass()}
                        />
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedNode({
                        conditions: [
                          ...(selectedNode.conditions || []),
                          { id: `c-${Date.now()}`, field: 'priority', operator: 'equals', value: 'High' },
                        ],
                      })
                    }
                    className={secondaryButtonClass()}
                  >
                    + Add Condition
                  </button>
                </div>
              )}

              {selectedNode.type === 'action' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Action Type</label>
                    <select
                      value={selectedNode.actionKind || 'create_notification'}
                      onChange={(e) => {
                        const kind = e.target.value as WorkflowActionKind;
                        const isExt = kind.startsWith('external_');
                        updateSelectedNode({
                          actionKind: kind,
                          externalAction: isExt,
                          configSummary: isExt ? `External (locked): ${kind}` : `Internal: ${kind}`,
                        });
                      }}
                      className={inputClass()}
                    >
                      <optgroup label="Internal Actions (Working)">
                        {INTERNAL_ACTIONS.map((a) => (
                          <option key={a.value} value={a.value}>{a.label}</option>
                        ))}
                      </optgroup>
                      <optgroup label="External Connectors (Not Configured)">
                        {EXTERNAL_ACTIONS.map((a) => (
                          <option key={a.value} value={a.value}>{a.label}</option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={selectedNode.actionPayload?.title || ''}
                    onChange={(e) =>
                      updateSelectedNode({
                        actionPayload: { ...(selectedNode.actionPayload || {}), title: e.target.value },
                      })
                    }
                    placeholder="Title (supports {{payload.title}})"
                    className={inputClass()}
                  />
                  <textarea
                    rows={2}
                    value={selectedNode.actionPayload?.description || ''}
                    onChange={(e) =>
                      updateSelectedNode({
                        actionPayload: { ...(selectedNode.actionPayload || {}), description: e.target.value },
                      })
                    }
                    placeholder="Body / description (supports {{lastOutput}})"
                    className={inputClass()}
                  />
                </div>
              )}

              {selectedNode.type === 'agent' && (
                <div className="space-y-3">
                  <select
                    value={selectedNode.agentId || ''}
                    onChange={(e) => {
                      const found = agents.find((a) => a.id === e.target.value);
                      updateSelectedNode({
                        agentId: found?.id,
                        agentName: found?.name,
                        agentRole: found?.role,
                      });
                    }}
                    className={inputClass()}
                  >
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.role})</option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Node Prompt / Task Instructions
                    </span>
                    <CopyPromptButton text={selectedNode.taskInstructions || ''} label="Copy Prompt" size="xs" />
                  </div>
                  <textarea
                    rows={3}
                    value={selectedNode.taskInstructions || ''}
                    onChange={(e) => updateSelectedNode({ taskInstructions: e.target.value })}
                    placeholder="Task instructions (use {{payload.title}} or {{lastOutput}})"
                    className={inputClass()}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={selectedNode.outputFormat || 'bullet_summary'}
                      onChange={(e) =>
                        updateSelectedNode({
                          outputFormat: e.target.value as 'markdown' | 'bullet_summary' | 'json',
                        })
                      }
                      className={inputClass()}
                    >
                      <option value="markdown">Markdown</option>
                      <option value="bullet_summary">Bullet Summary</option>
                      <option value="json">JSON</option>
                    </select>
                    <select
                      value={selectedNode.outputDestination || 'execution_log'}
                      onChange={(e) =>
                        updateSelectedNode({
                          outputDestination: e.target.value as 'execution_log' | 'task_output' | 'notification',
                        })
                      }
                      className={inputClass()}
                    >
                      <option value="execution_log">Execution Log</option>
                      <option value="task_output">Create Task</option>
                      <option value="notification">Notification</option>
                    </select>
                  </div>
                </div>
              )}

              {selectedNode.type === 'approval' && (
                <div className="space-y-3">
                  <select
                    value={selectedNode.reviewerRole || 'Manager'}
                    onChange={(e) =>
                      updateSelectedNode({
                        reviewerRole: e.target.value as 'Owner' | 'Admin' | 'Manager' | 'Reviewer',
                        requiresApproval: true,
                      })
                    }
                    className={inputClass()}
                  >
                    <option value="Owner">Owner</option>
                    <option value="Admin">Admin</option>
                    <option value="Manager">Manager</option>
                    <option value="Reviewer">Reviewer</option>
                  </select>
                  <select
                    value={selectedNode.reviewerName || ''}
                    onChange={(e) => updateSelectedNode({ reviewerName: e.target.value })}
                    className={inputClass()}
                  >
                    <option value="">Any member with role</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.name}>{m.name} ({m.role})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={selectedNode.approvalDeadlineHours || 24}
                    onChange={(e) =>
                      updateSelectedNode({ approvalDeadlineHours: Number(e.target.value) || 24 })
                    }
                    className={inputClass()}
                    placeholder="Deadline (hours)"
                  />
                </div>
              )}

              {selectedNode.type === 'delay' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Delay Seconds (capped at 2s inline)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={selectedNode.delaySeconds || 1}
                    onChange={(e) => updateSelectedNode({ delaySeconds: Number(e.target.value) || 0 })}
                    className={inputClass()}
                  />
                </div>
              )}

              {selectedNode.type === 'notification' && (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={selectedNode.notificationTitle || ''}
                    onChange={(e) => updateSelectedNode({ notificationTitle: e.target.value })}
                    placeholder="Notification title"
                    className={inputClass()}
                  />
                  <textarea
                    rows={2}
                    value={selectedNode.notificationBody || ''}
                    onChange={(e) => updateSelectedNode({ notificationBody: e.target.value })}
                    placeholder="Notification body"
                    className={inputClass()}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
