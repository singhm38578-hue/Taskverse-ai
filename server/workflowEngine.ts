import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { executeAgentTask, executeGeminiInteraction, getProviderStatus } from './aiEngine.ts';
import { formatAgentMemoryContext } from './agentMemoryStore.ts';
import { getFullIntegrationCatalog } from './integrationsCenter.ts';
import {
  createMarketingCampaign,
  createSalesOrder,
  generateBusinessReport,
  updateSalesOrder,
  upsertCustomer,
  type CustomerStage,
  type OrderStage,
} from './businessAutomationStore.ts';
import { createSocialPost, isValidSocialPlatform, type SocialPlatformId } from './socialMediaStore.ts';

const MAX_WORKFLOW_NODES = 40;
const MAX_WORKFLOW_EDGES = 80;

export type EngineNodeType =
  | 'trigger'
  | 'schedule'
  | 'action'
  | 'agent'
  | 'condition'
  | 'approval'
  | 'delay'
  | 'notification'
  | 'end';

export type TriggerEventType =
  | 'manual'
  | 'scheduled'
  | 'task_created'
  | 'task_status_changed'
  | 'task_overdue'
  | 'project_created'
  | 'agent_task_completed'
  | 'human_approval_received'
  | 'customer_created'
  | 'customer_followup_due'
  | 'order_status_changed'
  | 'social_post_published'
  | 'campaign_launched'
  | 'workspace_event';

export type ConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'greater_than'
  | 'less_than'
  | 'is_empty'
  | 'is_not_empty';

export interface ConditionRule {
  id: string;
  field: string;
  operator: ConditionOperator;
  value: string;
}

export type InternalActionType =
  | 'create_task'
  | 'update_task'
  | 'assign_task'
  | 'assign_ai_agent'
  | 'add_task_comment'
  | 'create_project'
  | 'update_project'
  | 'generate_ai_content'
  | 'request_human_approval'
  | 'create_notification'
  | 'send_internal_message'
  | 'create_social_draft'
  | 'upsert_customer_record'
  | 'create_sales_order'
  | 'update_order_status'
  | 'create_marketing_campaign'
  | 'generate_business_report';

export type ExternalActionType =
  | 'external_email'
  | 'external_slack'
  | 'external_webhook'
  | 'external_payment'
  | 'external_social_publish';

export interface WorkflowNodeRecord {
  id: string;
  workflowId?: string;
  type: EngineNodeType;
  label: string;
  description: string;
  configSummary: string;
  // Trigger / Schedule
  triggerType?: TriggerEventType;
  scheduleFrequency?: 'once' | 'daily' | 'weekly';
  scheduleTime?: string; // HH:MM
  scheduleDayOfWeek?: number; // 0-6 (Sun-Sat)
  scheduleOnceAt?: string; // ISO or YYYY-MM-DDTHH:MM
  scheduleTimezone?: string;
  // Action
  actionKind?: InternalActionType | ExternalActionType;
  actionPayload?: {
    title?: string;
    description?: string;
    assigneeType?: 'agent' | 'human';
    assigneeId?: string;
    assigneeName?: string;
    priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
    status?: string;
    commentBody?: string;
    projectName?: string;
    messageBody?: string;
    channel?: 'workspace' | 'project';
    irreversible?: boolean;
  };
  externalAction?: boolean;
  // AI Agent node
  agentId?: string;
  agentName?: string;
  agentRole?: string;
  taskInstructions?: string;
  inputVariables?: string;
  outputFormat?: 'markdown' | 'bullet_summary' | 'json';
  timeoutSeconds?: number;
  outputDestination?: 'execution_log' | 'task_output' | 'notification';
  // Condition node
  conditionCombinator?: 'AND' | 'OR';
  conditions?: ConditionRule[];
  // Approval node
  requiresApproval?: boolean;
  reviewerRole?: 'Owner' | 'Admin' | 'Manager' | 'Reviewer';
  reviewerName?: string;
  approvalDeadlineHours?: number;
  // Delay node
  delaySeconds?: number;
  // Notification node
  notificationTitle?: string;
  notificationBody?: string;
}

export interface WorkflowEdgeRecord {
  id: string;
  workflowId?: string;
  from: string;
  to: string;
  label?: string;
  branch?: 'default' | 'true' | 'false';
}

export interface WorkflowRecord {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  status: 'Draft' | 'Validated Draft' | 'Active' | 'Paused' | 'Disabled' | 'Execution Disconnected';
  isTemplate?: boolean;
  templateId?: string;
  triggerType: TriggerEventType;
  version: number;
  maxRetries: number;
  timeoutSeconds: number;
  executionMode: 'live' | 'demo_simulated';
  executionStrategy?: 'sequential' | 'parallel';
  nodes: WorkflowNodeRecord[];
  edges: WorkflowEdgeRecord[];
  ownerName: string;
  lastValidationMessage?: string;
  lastRunAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowVersionRecord {
  id: string;
  workflowId: string;
  workspaceId: string;
  version: number;
  name: string;
  nodesCount: number;
  edgesCount: number;
  savedBy: string;
  snapshotSummary: string;
  createdAt: string;
}

export interface ExecutionStepRecord {
  id: string;
  executionId: string;
  workflowId: string;
  workspaceId: string;
  nodeId: string;
  nodeLabel: string;
  nodeType: EngineNodeType;
  orderIndex: number;
  status: 'Pending' | 'Running' | 'Paused' | 'Completed' | 'Waiting Approval' | 'Skipped' | 'Failed' | 'Blocked' | 'Cancelled';
  costClass: 'internal_free' | 'live_ai_metered' | 'demo_simulated';
  inputSnapshot?: string;
  outputSnapshot?: string;
  errorMessage?: string;
  attempts: number;
  durationMs: number;
  startedAt?: string;
  completedAt?: string;
}

export interface InternalEffect {
  type: InternalActionType;
  label: string;
  data: Record<string, unknown>;
}

export interface WorkflowExecutionRecord {
  id: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  triggerEvent: TriggerEventType;
  triggerPayload?: Record<string, unknown>;
  idempotencyKey: string;
  executionMode: 'live' | 'demo_simulated';
  executionStrategy?: 'sequential' | 'parallel';
  status: 'Running' | 'Paused' | 'Completed' | 'Waiting Approval' | 'Failed' | 'Blocked' | 'Rejected' | 'Cancelled';
  currentNodeId?: string;
  pausedAtNodeIndex?: number;
  failedNodeId?: string;
  errorMessage?: string;
  retryCount: number;
  maxRetries: number;
  nextRetryBackoffMs?: number;
  retryAfterAt?: string;
  actorName: string;
  actorRole: string;
  internalEffects: InternalEffect[];
  durationMs: number;
  startedAt: string;
  completedAt?: string;
}

export interface WorkflowScheduleRecord {
  id: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  frequency: 'once' | 'daily' | 'weekly';
  timeOfDay: string; // HH:MM
  dayOfWeek?: number;
  onceAt?: string;
  timezone: string;
  status: 'Paused' | 'Active' | 'Manual Only';
  nextRunAt: string | null;
  lastRunAt?: string;
  backgroundSchedulerAvailable: false;
  updatedAt: string;
}

export interface ApprovalHistoryItem {
  actor: string;
  role: string;
  decision: 'Requested' | 'Approved' | 'Rejected' | 'Changes Requested';
  comment: string;
  timestamp: string;
}

export interface WorkflowApprovalRecord {
  id: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  executionId: string;
  nodeId: string;
  nodeLabel: string;
  reviewerRole: 'Owner' | 'Admin' | 'Manager' | 'Reviewer';
  reviewerName?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Changes Requested';
  deadlineAt: string;
  comments: string;
  history: ApprovalHistoryItem[];
  requestedAt: string;
  decidedAt?: string;
}

export interface WorkflowEventRecord {
  id: string;
  workspaceId: string;
  eventType: TriggerEventType;
  idempotencyKey: string;
  summary: string;
  matchedWorkflowIds: string[];
  triggeredExecutionIds: string[];
  duplicateSkipped: boolean;
  timestamp: string;
}

export interface WorkflowSecretMetadata {
  id: string;
  workspaceId: string;
  name: string;
  scope: string;
  configured: boolean;
  storageLocation: 'server_env_only';
  updatedAt: string;
}

export interface WorkspaceQuotas {
  maxActiveWorkflows: number;
  maxExecutionsPerHour: number;
  maxRetriesPerExecution: number;
  executionsThisHour: number;
}

interface WorkflowStore {
  workflows: WorkflowRecord[];
  workflow_versions: WorkflowVersionRecord[];
  workflow_nodes: WorkflowNodeRecord[];
  workflow_connections: WorkflowEdgeRecord[];
  workflow_executions: WorkflowExecutionRecord[];
  workflow_execution_steps: ExecutionStepRecord[];
  workflow_schedules: WorkflowScheduleRecord[];
  workflow_approvals: WorkflowApprovalRecord[];
  workflow_events: WorkflowEventRecord[];
  workflow_secrets_metadata: WorkflowSecretMetadata[];
  processedEventKeys: string[];
}

const STORE_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(STORE_DIR, 'workflows-store.json');

const EXTERNAL_ACTION_KEYS = new Set<string>([
  'external_email',
  'external_slack',
  'external_webhook',
  'external_payment',
  'external_social_publish',
]);

const VALID_OPERATORS = new Set<ConditionOperator>([
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'starts_with',
  'greater_than',
  'less_than',
  'is_empty',
  'is_not_empty',
]);

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

function emptyStore(): WorkflowStore {
  const now = new Date().toISOString();
  const starterWfId = 'wf-order-followup-starter';
  const nodes: WorkflowNodeRecord[] = [
    {
      id: 'wn-1',
      workflowId: starterWfId,
      type: 'trigger',
      label: 'New Task Created',
      description: 'Starts when a new task is created in this workspace.',
      configSummary: 'Trigger: task_created',
      triggerType: 'task_created',
    },
    {
      id: 'wn-2',
      workflowId: starterWfId,
      type: 'condition',
      label: 'High Priority Check',
      description: 'Only routes urgent or high-priority tasks into the approval flow.',
      configSummary: 'priority equals High OR priority equals Urgent',
      conditionCombinator: 'OR',
      conditions: [
        { id: 'c-1', field: 'priority', operator: 'equals', value: 'High' },
        { id: 'c-2', field: 'priority', operator: 'equals', value: 'Urgent' },
      ],
    },
    {
      id: 'wn-3',
      workflowId: starterWfId,
      type: 'agent',
      label: 'AI Triage Brief',
      description: 'Uses an AI agent to draft an actionable triage summary.',
      configSummary: 'Format: bullet_summary · Destination: execution_log',
      agentName: 'Orchestra Manager',
      agentRole: 'Project Manager Agent',
      taskInstructions: 'Summarize the incoming task, risks, suggested owner, and immediate next 3 steps.',
      outputFormat: 'bullet_summary',
      timeoutSeconds: 30,
      outputDestination: 'execution_log',
    },
    {
      id: 'wn-4',
      workflowId: starterWfId,
      type: 'approval',
      label: 'Manager Approval Gate',
      description: 'Requires Manager, Admin, or Owner sign-off before sending the team notification.',
      configSummary: 'Reviewer role: Manager · Deadline: 24h',
      requiresApproval: true,
      reviewerRole: 'Manager',
      approvalDeadlineHours: 24,
    },
    {
      id: 'wn-5',
      workflowId: starterWfId,
      type: 'notification',
      label: 'Notify Team Workspace',
      description: 'Creates a real in-app notification for workspace members.',
      configSummary: 'Internal in-app notification',
      notificationTitle: 'Approved high-priority workflow brief ready',
      notificationBody: 'A high-priority task was triaged and approved through automation.',
    },
    {
      id: 'wn-6',
      workflowId: starterWfId,
      type: 'end',
      label: 'Workflow Complete',
      description: 'Records final status and duration.',
      configSummary: 'Audit outcome saved',
    },
  ];
  const edges: WorkflowEdgeRecord[] = [
    { id: 'we-1', workflowId: starterWfId, from: 'wn-1', to: 'wn-2' },
    { id: 'we-2', workflowId: starterWfId, from: 'wn-2', to: 'wn-3', label: 'True', branch: 'true' },
    { id: 'we-3', workflowId: starterWfId, from: 'wn-3', to: 'wn-4' },
    { id: 'we-4', workflowId: starterWfId, from: 'wn-4', to: 'wn-5', label: 'Approved' },
    { id: 'we-5', workflowId: starterWfId, from: 'wn-5', to: 'wn-6' },
  ];

  return {
    workflows: [
      {
        id: starterWfId,
        workspaceId: 'ws-northstar',
        name: 'High-Priority Task Triage',
        description: 'Triages high-priority tasks with an AI agent, pauses for human approval, then creates an internal notification.',
        status: 'Validated Draft',
        triggerType: 'task_created',
        version: 1,
        maxRetries: 2,
        timeoutSeconds: 35,
        executionMode: 'demo_simulated',
        nodes,
        edges,
        ownerName: 'Rohan Mehta',
        lastValidationMessage: 'Starter validated workflow. Click Test Run or Activate to start catching task_created events.',
        createdAt: now,
        updatedAt: now,
      },
    ],
    workflow_versions: [
      {
        id: 'wv-1',
        workflowId: starterWfId,
        workspaceId: 'ws-northstar',
        version: 1,
        name: 'High-Priority Task Triage',
        nodesCount: nodes.length,
        edgesCount: edges.length,
        savedBy: 'System Seed',
        snapshotSummary: 'Initial validated Phase 4 starter workflow.',
        createdAt: now,
      },
    ],
    workflow_nodes: nodes,
    workflow_connections: edges,
    workflow_executions: [],
    workflow_execution_steps: [],
    workflow_schedules: [],
    workflow_approvals: [],
    workflow_events: [],
    workflow_secrets_metadata: [
      {
        id: 'sec-gemini',
        workspaceId: 'ws-northstar',
        name: 'GEMINI_API_KEY',
        scope: 'Server-side AI Agent workflow nodes',
        configured: getProviderStatus().configured,
        storageLocation: 'server_env_only',
        updatedAt: now,
      },
      {
        id: 'sec-email',
        workspaceId: 'ws-northstar',
        name: 'SMTP_EMAIL_PROVIDER',
        scope: 'Outbound email external actions (not connected)',
        configured: false,
        storageLocation: 'server_env_only',
        updatedAt: now,
      },
      {
        id: 'sec-slack',
        workspaceId: 'ws-northstar',
        name: 'SLACK_WEBHOOK_URL',
        scope: 'Outbound Slack external actions (not connected)',
        configured: false,
        storageLocation: 'server_env_only',
        updatedAt: now,
      },
    ],
    processedEventKeys: [],
  };
}

let storeCache: WorkflowStore | null = null;

function ensureLoaded(): WorkflowStore {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as Partial<WorkflowStore>;
      storeCache = {
        ...emptyStore(),
        ...raw,
      };
      // Refresh live env metadata honestly
      storeCache.workflow_secrets_metadata = storeCache.workflow_secrets_metadata.map((s) =>
        s.name === 'GEMINI_API_KEY'
          ? { ...s, configured: getProviderStatus().configured }
          : s
      );
      return storeCache;
    }
  } catch {
    // Fall through to fresh store on corrupted file
  }
  storeCache = emptyStore();
  persistStore();
  return storeCache;
}

function persistStore(): void {
  if (!storeCache) return;
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(storeCache, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Keep operating in-memory if filesystem write fails
  }
}

export function getWorkspaceQuotas(workspaceId: string): WorkspaceQuotas {
  const store = ensureLoaded();
  const oneHourAgo = Date.now() - 60 * 60 * 1000;
  const executionsThisHour = store.workflow_executions.filter(
    (e) => e.workspaceId === workspaceId && new Date(e.startedAt).getTime() >= oneHourAgo
  ).length;
  return {
    maxActiveWorkflows: 10,
    maxExecutionsPerHour: 40,
    maxRetriesPerExecution: 3,
    executionsThisHour,
  };
}

export function getWorkspaceWorkflowState(workspaceId: string) {
  const store = ensureLoaded();
  const wsSecrets = store.workflow_secrets_metadata.filter((s) => s.workspaceId === workspaceId);
  const secrets =
    wsSecrets.length > 0
      ? wsSecrets.map((s) =>
          s.name === 'GEMINI_API_KEY'
            ? { ...s, configured: getProviderStatus().configured }
            : s
        )
      : [
          {
            id: `sec-gemini-${workspaceId}`,
            workspaceId,
            name: 'GEMINI_API_KEY',
            scope: 'Server-side AI Agent workflow nodes',
            configured: getProviderStatus().configured,
            storageLocation: 'server_env_only' as const,
            updatedAt: new Date().toISOString(),
          },
        ];

  const integrations = getFullIntegrationCatalog(workspaceId).map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    status: item.status,
    requiresApprovalForWrite: item.requiresApprovalForWrite,
  }));

  return {
    workflows: store.workflows.filter((w) => w.workspaceId === workspaceId),
    workflow_versions: store.workflow_versions.filter((v) => v.workspaceId === workspaceId),
    workflow_executions: store.workflow_executions
      .filter((e) => e.workspaceId === workspaceId)
      .slice(0, 80),
    workflow_execution_steps: store.workflow_execution_steps.filter(
      (s) => s.workspaceId === workspaceId
    ),
    workflow_schedules: store.workflow_schedules.filter((s) => s.workspaceId === workspaceId),
    workflow_approvals: store.workflow_approvals.filter((a) => a.workspaceId === workspaceId),
    workflow_events: store.workflow_events
      .filter((e) => e.workspaceId === workspaceId)
      .slice(0, 80),
    workflow_secrets_metadata: secrets,
    integrations,
    quotas: getWorkspaceQuotas(workspaceId),
    schedulerInfo: {
      backgroundCronActive: false,
      mode: 'manual_or_event_driven',
      note: 'No always-on background cron daemon or paid cloud scheduler is attached. Schedules calculate accurate next run times by timezone and can be triggered manually.',
    },
    persistenceMode: 'server_json_store',
    firebaseConnected: false,
  };
}

export function validateWorkflowGraph(input: {
  name?: string;
  nodes: WorkflowNodeRecord[];
  edges: WorkflowEdgeRecord[];
}): {
  valid: boolean;
  issues: string[];
  warnings: string[];
  orderedNodeIds: string[];
  hasExternalAction: boolean;
} {
  const nodes = Array.isArray(input.nodes) ? input.nodes : [];
  const edges = Array.isArray(input.edges) ? input.edges : [];
  const issues: string[] = [];
  const warnings: string[] = [];
  let hasExternalAction = false;

  if (nodes.length === 0) {
    return {
      valid: false,
      issues: ['Workflow must contain at least one Trigger or Schedule node and one End node.'],
      warnings: [],
      orderedNodeIds: [],
      hasExternalAction: false,
    };
  }
  if (nodes.length > MAX_WORKFLOW_NODES) {
    issues.push(`Workflow exceeds maximum limit of ${MAX_WORKFLOW_NODES} nodes (found ${nodes.length}).`);
  }
  if (edges.length > MAX_WORKFLOW_EDGES) {
    issues.push(`Workflow exceeds maximum limit of ${MAX_WORKFLOW_EDGES} connections (found ${edges.length}).`);
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const triggers = nodes.filter((n) => n.type === 'trigger' || n.type === 'schedule');
  const ends = nodes.filter((n) => n.type === 'end');

  if (triggers.length === 0) {
    issues.push('Add at least one Trigger or Schedule node to start the workflow.');
  }
  if (ends.length === 0) {
    issues.push('Add an End node to define completion cleanly.');
  }

  // Validate edges
  const outgoing = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  nodes.forEach((n) => {
    outgoing.set(n.id, []);
    inDegree.set(n.id, 0);
  });

  edges.forEach((e) => {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) {
      issues.push(`Connection "${e.id}" references a deleted or missing node.`);
      return;
    }
    if (e.from === e.to) {
      issues.push('Self-connecting node loops are not allowed.');
      return;
    }
    outgoing.get(e.from)!.push(e.to);
    inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
  });

  // Topological sort & cycle detection (sequential DAG)
  const queue: string[] = [];
  inDegree.forEach((deg, id) => {
    if (deg === 0) queue.push(id);
  });
  const orderedNodeIds: string[] = [];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    orderedNodeIds.push(curr);
    for (const next of outgoing.get(curr) || []) {
      const d = (inDegree.get(next) || 1) - 1;
      inDegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }
  if (orderedNodeIds.length !== nodes.length) {
    issues.push('Workflow contains a circular loop. Remove backward edges so execution stays sequential.');
  }

  // Per-node validation
  const approvalIndex = nodes.findIndex((n) => n.type === 'approval');
  nodes.forEach((n, idx) => {
    if (n.type === 'condition') {
      const rules = Array.isArray(n.conditions) ? n.conditions : [];
      if (rules.length === 0) {
        issues.push(`Condition node "${n.label}" must define at least one rule.`);
      } else {
        rules.forEach((r) => {
          if (!r.field || !r.field.trim()) {
            issues.push(`Condition node "${n.label}" has a rule with an empty field name.`);
          }
          if (!VALID_OPERATORS.has(r.operator)) {
            issues.push(`Condition node "${n.label}" uses an invalid operator "${r.operator}".`);
          }
        });
      }
    }
    if (n.type === 'agent') {
      if (!n.taskInstructions || n.taskInstructions.trim().length < 5) {
        issues.push(`AI Agent node "${n.label}" requires task instructions (at least 5 characters).`);
      }
    }
    if (n.type === 'action') {
      const isExternal = Boolean(n.externalAction) || (n.actionKind && EXTERNAL_ACTION_KEYS.has(n.actionKind));
      if (isExternal) {
        hasExternalAction = true;
        warnings.push(
          `External action node "${n.label}" references an unconfigured external connector. Runtime execution will block this node honestly.`
        );
        if (approvalIndex === -1 || approvalIndex > idx) {
          warnings.push(`Add a Human Approval node before external action "${n.label}".`);
        }
      }
    }
    if (n.type === 'schedule') {
      if (!n.scheduleFrequency) {
        warnings.push(`Schedule node "${n.label}" has no frequency selected; defaulting to manual-only.`);
      }
      warnings.push(
        `Schedule node "${n.label}": no always-on background cron daemon is active. Trigger manually or connect a cloud scheduler.`
      );
    }
  });

  if (nodes.length > 1 && edges.length === 0) {
    warnings.push('No node connections defined. Execution will fall back to visual list order only after connecting nodes.');
  } else if (triggers.length > 0 && edges.length > 0) {
    const reachable = new Set<string>(triggers.map((t) => t.id));
    const bfs = triggers.map((t) => t.id);
    while (bfs.length > 0) {
      const cur = bfs.shift()!;
      for (const nxt of outgoing.get(cur) || []) {
        if (!reachable.has(nxt)) {
          reachable.add(nxt);
          bfs.push(nxt);
        }
      }
    }
    const unreachable = nodes.filter((n) => !reachable.has(n.id));
    if (unreachable.length > 0) {
      warnings.push(
        `Unreachable node(s) not connected from a Trigger/Schedule: ${unreachable.map((n) => `"${n.label}"`).join(', ')}.`
      );
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    warnings,
    orderedNodeIds: orderedNodeIds.length === nodes.length ? orderedNodeIds : nodes.map((n) => n.id),
    hasExternalAction,
  };
}

function getFieldValue(obj: Record<string, unknown>, pathStr: string): unknown {
  const parts = pathStr.trim().split('.');
  let curr: unknown = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined || typeof curr !== 'object') return undefined;
    curr = (curr as Record<string, unknown>)[part];
  }
  return curr;
}

export function evaluateConditionGroup(
  rules: ConditionRule[],
  combinator: 'AND' | 'OR',
  payload: Record<string, unknown>
): { passed: boolean; details: string[] } {
  const details: string[] = [];
  const results = rules.map((r) => {
    const raw = getFieldValue(payload, r.field);
    const actualStr = raw === undefined || raw === null ? '' : String(raw);
    const expectedStr = r.value ?? '';
    let pass = false;

    switch (r.operator) {
      case 'equals':
        pass = actualStr.toLowerCase() === expectedStr.toLowerCase();
        break;
      case 'not_equals':
        pass = actualStr.toLowerCase() !== expectedStr.toLowerCase();
        break;
      case 'contains':
        pass = actualStr.toLowerCase().includes(expectedStr.toLowerCase());
        break;
      case 'not_contains':
        pass = !actualStr.toLowerCase().includes(expectedStr.toLowerCase());
        break;
      case 'starts_with':
        pass = actualStr.toLowerCase().startsWith(expectedStr.toLowerCase());
        break;
      case 'greater_than': {
        const a = Number(raw);
        const b = Number(expectedStr);
        pass = !Number.isNaN(a) && !Number.isNaN(b) && a > b;
        break;
      }
      case 'less_than': {
        const a = Number(raw);
        const b = Number(expectedStr);
        pass = !Number.isNaN(a) && !Number.isNaN(b) && a < b;
        break;
      }
      case 'is_empty':
        pass = actualStr.trim() === '';
        break;
      case 'is_not_empty':
        pass = actualStr.trim() !== '';
        break;
    }
    details.push(`${r.field} (${actualStr || 'empty'}) ${r.operator} "${expectedStr}" => ${pass ? 'TRUE' : 'FALSE'}`);
    return pass;
  });

  const passed = combinator === 'OR' ? results.some(Boolean) : results.every(Boolean);
  return { passed, details };
}

export function computeNextScheduledRun(input: {
  frequency: 'once' | 'daily' | 'weekly';
  timeOfDay: string; // HH:MM
  dayOfWeek?: number;
  onceAt?: string;
  timezone: string;
}): string | null {
  try {
    if (input.frequency === 'once') {
      if (!input.onceAt) return null;
      const dt = new Date(input.onceAt);
      return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
    }
    const [hhRaw, mmRaw] = (input.timeOfDay || '09:00').split(':');
    const hh = Math.max(0, Math.min(23, Number(hhRaw) || 9));
    const mm = Math.max(0, Math.min(59, Number(mmRaw) || 0));

    // Step forward day-by-day to find next matching wall-clock time in the target timezone (UTC-offset safe estimate)
    const now = new Date();
    for (let offset = 0; offset <= 8; offset++) {
      const candidate = new Date(now.getTime() + offset * 86400000);
      candidate.setUTCHours(hh, mm, 0, 0);
      if (candidate.getTime() <= now.getTime()) continue;
      if (input.frequency === 'weekly' && typeof input.dayOfWeek === 'number') {
        const dayStr = new Intl.DateTimeFormat('en-US', {
          weekday: 'short',
          timeZone: input.timezone || 'UTC',
        }).format(candidate);
        const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
        if (map[dayStr] !== input.dayOfWeek) continue;
      }
      return candidate.toISOString();
    }
    return new Date(now.getTime() + 86400000).toISOString();
  } catch {
    return null;
  }
}

export function saveWorkflowRecord(input: {
  id?: string;
  workspaceId: string;
  name: string;
  description: string;
  triggerType?: TriggerEventType;
  maxRetries?: number;
  timeoutSeconds?: number;
  executionMode?: 'live' | 'demo_simulated';
  executionStrategy?: 'sequential' | 'parallel';
  nodes: WorkflowNodeRecord[];
  edges: WorkflowEdgeRecord[];
  actorName: string;
  templateId?: string;
  status?: WorkflowRecord['status'];
}): WorkflowRecord {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const id = input.id && !input.id.startsWith('new') ? input.id : makeId('wf');
  const existing = store.workflows.find((w) => w.id === id && w.workspaceId === input.workspaceId);

  const normalizedNodes: WorkflowNodeRecord[] = (input.nodes || []).map((n) => ({
    ...n,
    workflowId: id,
  }));
  const normalizedEdges: WorkflowEdgeRecord[] = (input.edges || []).map((e) => ({
    ...e,
    workflowId: id,
  }));

  const triggerNode = normalizedNodes.find((n) => n.type === 'trigger' || n.type === 'schedule');
  const triggerType: TriggerEventType =
    input.triggerType ||
    (triggerNode?.type === 'schedule' ? 'scheduled' : triggerNode?.triggerType || 'manual');

  const validation = validateWorkflowGraph({
    name: input.name,
    nodes: normalizedNodes,
    edges: normalizedEdges,
  });

  const nextVersion = existing ? existing.version + 1 : 1;
  const record: WorkflowRecord = {
    id,
    workspaceId: input.workspaceId,
    name: input.name.trim() || 'Untitled Workflow',
    description: input.description.trim(),
    status: input.status || (existing?.status === 'Active' && validation.valid ? 'Active' : validation.valid ? 'Validated Draft' : 'Draft'),
    isTemplate: false,
    templateId: input.templateId || existing?.templateId,
    triggerType,
    version: nextVersion,
    maxRetries: Math.max(0, Math.min(3, Number(input.maxRetries ?? existing?.maxRetries ?? 2))),
    timeoutSeconds: Math.max(5, Math.min(90, Number(input.timeoutSeconds ?? existing?.timeoutSeconds ?? 55))),
    executionMode: input.executionMode || existing?.executionMode || 'demo_simulated',
    executionStrategy: input.executionStrategy === 'parallel' ? 'parallel' : input.executionStrategy === 'sequential' ? 'sequential' : (existing?.executionStrategy || 'sequential'),
    nodes: normalizedNodes,
    edges: normalizedEdges,
    ownerName: existing?.ownerName || input.actorName,
    lastValidationMessage: validation.valid
      ? 'Graph passed structural validation.'
      : validation.issues.join(' '),
    lastRunAt: existing?.lastRunAt,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  store.workflows = existing
    ? store.workflows.map((w) => (w.id === id ? record : w))
    : [record, ...store.workflows];

  store.workflow_nodes = [
    ...store.workflow_nodes.filter((n) => n.workflowId !== id),
    ...normalizedNodes,
  ];
  store.workflow_connections = [
    ...store.workflow_connections.filter((e) => e.workflowId !== id),
    ...normalizedEdges,
  ];
  store.workflow_versions.unshift({
    id: makeId('wv'),
    workflowId: id,
    workspaceId: input.workspaceId,
    version: nextVersion,
    name: record.name,
    nodesCount: normalizedNodes.length,
    edgesCount: normalizedEdges.length,
    savedBy: input.actorName,
    snapshotSummary: `${validation.valid ? 'Validated' : 'Draft'} v${nextVersion} (${normalizedNodes.length} nodes, ${normalizedEdges.length} connections)`,
    createdAt: now,
  });

  // Sync schedule node automatically
  const schedNode = normalizedNodes.find((n) => n.type === 'schedule');
  if (schedNode) {
    upsertScheduleRecord({
      workspaceId: input.workspaceId,
      workflowId: id,
      workflowName: record.name,
      frequency: schedNode.scheduleFrequency || 'daily',
      timeOfDay: schedNode.scheduleTime || '09:00',
      dayOfWeek: schedNode.scheduleDayOfWeek,
      onceAt: schedNode.scheduleOnceAt,
      timezone: schedNode.scheduleTimezone || 'UTC',
      status: record.status === 'Active' ? 'Manual Only' : 'Paused',
    });
  }

  persistStore();
  return record;
}

export function duplicateWorkflowRecord(workflowId: string, workspaceId: string, actorName: string): WorkflowRecord | null {
  const store = ensureLoaded();
  const src = store.workflows.find((w) => w.id === workflowId && w.workspaceId === workspaceId);
  if (!src) return null;

  const newWfId = makeId('wf');
  const idMap = new Map<string, string>();
  const nodes: WorkflowNodeRecord[] = src.nodes.map((n) => {
    const newId = makeId('wn');
    idMap.set(n.id, newId);
    return { ...n, id: newId, workflowId: newWfId };
  });
  const edges: WorkflowEdgeRecord[] = src.edges.map((e) => ({
    ...e,
    id: makeId('we'),
    workflowId: newWfId,
    from: idMap.get(e.from) || e.from,
    to: idMap.get(e.to) || e.to,
  }));

  return saveWorkflowRecord({
    id: newWfId,
    workspaceId,
    name: `${src.name} (Copy)`,
    description: src.description,
    triggerType: src.triggerType,
    maxRetries: src.maxRetries,
    timeoutSeconds: src.timeoutSeconds,
    executionMode: src.executionMode,
    executionStrategy: src.executionStrategy || 'sequential',
    nodes,
    edges,
    actorName,
    status: 'Draft',
  });
}

export function setWorkflowActiveState(
  workflowId: string,
  workspaceId: string,
  active: boolean
): { ok: boolean; workflow?: WorkflowRecord; error?: string } {
  const store = ensureLoaded();
  const wf = store.workflows.find((w) => w.id === workflowId && w.workspaceId === workspaceId);
  if (!wf) return { ok: false, error: 'Workflow not found in this workspace.' };

  if (active) {
    const validation = validateWorkflowGraph(wf);
    if (!validation.valid) {
      return { ok: false, error: `Cannot activate invalid workflow: ${validation.issues.join(' ')}` };
    }
    const quotas = getWorkspaceQuotas(workspaceId);
    const activeCount = store.workflows.filter(
      (w) => w.workspaceId === workspaceId && w.status === 'Active' && w.id !== workflowId
    ).length;
    if (activeCount >= quotas.maxActiveWorkflows) {
      return { ok: false, error: `Workspace limit reached (${quotas.maxActiveWorkflows} active workflows).` };
    }
  }

  wf.status = active ? 'Active' : 'Paused';
  wf.updatedAt = new Date().toISOString();
  persistStore();
  return { ok: true, workflow: wf };
}

export function deleteWorkflowRecord(workflowId: string, workspaceId: string): boolean {
  const store = ensureLoaded();
  const idx = store.workflows.findIndex((w) => w.id === workflowId && w.workspaceId === workspaceId);
  if (idx === -1) return false;
  store.workflows.splice(idx, 1);
  store.workflow_nodes = store.workflow_nodes.filter((n) => n.workflowId !== workflowId);
  store.workflow_connections = store.workflow_connections.filter((e) => e.workflowId !== workflowId);
  store.workflow_schedules = store.workflow_schedules.filter((s) => s.workflowId !== workflowId);
  persistStore();
  return true;
}

export function upsertScheduleRecord(input: {
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  frequency: 'once' | 'daily' | 'weekly';
  timeOfDay: string;
  dayOfWeek?: number;
  onceAt?: string;
  timezone: string;
  status: 'Paused' | 'Active' | 'Manual Only';
}): WorkflowScheduleRecord {
  const store = ensureLoaded();
  const existing = store.workflow_schedules.find(
    (s) => s.workflowId === input.workflowId && s.workspaceId === input.workspaceId
  );
  const nextRunAt =
    input.status === 'Paused'
      ? null
      : computeNextScheduledRun({
          frequency: input.frequency,
          timeOfDay: input.timeOfDay,
          dayOfWeek: input.dayOfWeek,
          onceAt: input.onceAt,
          timezone: input.timezone,
        });

  const rec: WorkflowScheduleRecord = {
    id: existing?.id || makeId('sch'),
    workspaceId: input.workspaceId,
    workflowId: input.workflowId,
    workflowName: input.workflowName,
    frequency: input.frequency,
    timeOfDay: input.timeOfDay || '09:00',
    dayOfWeek: input.dayOfWeek,
    onceAt: input.onceAt,
    timezone: input.timezone || 'UTC',
    status: input.status === 'Active' ? 'Manual Only' : input.status,
    nextRunAt,
    lastRunAt: existing?.lastRunAt,
    backgroundSchedulerAvailable: false,
    updatedAt: new Date().toISOString(),
  };

  store.workflow_schedules = existing
    ? store.workflow_schedules.map((s) => (s.id === existing.id ? rec : s))
    : [rec, ...store.workflow_schedules];

  persistStore();
  return rec;
}

export function registerSecretMetadata(input: {
  workspaceId: string;
  name: string;
  scope: string;
}): WorkflowSecretMetadata {
  const store = ensureLoaded();
  const cleanName = input.name.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 64);
  const envConfigured = Boolean(process.env[cleanName] && process.env[cleanName]!.trim().length > 5);
  const existing = store.workflow_secrets_metadata.find(
    (s) => s.workspaceId === input.workspaceId && s.name === cleanName
  );
  const rec: WorkflowSecretMetadata = {
    id: existing?.id || makeId('sec'),
    workspaceId: input.workspaceId,
    name: cleanName,
    scope: input.scope.trim().slice(0, 140) || 'Workflow integration secret reference',
    configured: envConfigured,
    storageLocation: 'server_env_only',
    updatedAt: new Date().toISOString(),
  };
  store.workflow_secrets_metadata = existing
    ? store.workflow_secrets_metadata.map((s) => (s.id === existing.id ? rec : s))
    : [rec, ...store.workflow_secrets_metadata];
  persistStore();
  return rec;
}

function interpolateTemplate(template: string, payload: Record<string, unknown>, lastOutput: string): string {
  return template
    .replace(/\{\{payload\.([a-zA-Z0-9_]+)\}\}/g, (_m, k) => String(payload[k] ?? ''))
    .replace(/\{\{lastOutput\}\}/g, lastOutput.slice(0, 1200));
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Step "${label}" exceeded timeout (${Math.round(timeoutMs / 1000)}s).`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function collectReachable(startId: string, adj: Map<string, WorkflowEdgeRecord[]>): Set<string> {
  const seen = new Set<string>();
  const stack = [startId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (seen.has(curr)) continue;
    seen.add(curr);
    for (const edge of adj.get(curr) || []) {
      if (!seen.has(edge.to)) stack.push(edge.to);
    }
  }
  return seen;
}

async function runSequentialSteps(params: {
  workflow: WorkflowRecord;
  execution: WorkflowExecutionRecord;
  orderedNodes: WorkflowNodeRecord[];
  startIndex: number;
  payload: Record<string, unknown>;
  mode: 'live' | 'demo_simulated';
  userId?: string;
  availableAgents: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }[];
}): Promise<{ execution: WorkflowExecutionRecord; steps: ExecutionStepRecord[] }> {
  const store = ensureLoaded();
  const { workflow, execution, orderedNodes, startIndex, payload, mode, userId, availableAgents } = params;
  const execStarted = Date.now();
  let lastOutputText = '';
  const skippedNodeIds = new Set<string>();
  let anyConditionFalse = false;

  const outgoingEdges = new Map<string, WorkflowEdgeRecord[]>();
  for (const edge of workflow.edges || []) {
    const list = outgoingEdges.get(edge.from) || [];
    list.push(edge);
    outgoingEdges.set(edge.from, list);
  }

  // Recover previous completed step outputs and upstream condition branch skips when resuming/retrying
  for (let i = 0; i < startIndex; i++) {
    const prevNode = orderedNodes[i];
    const prevStep = store.workflow_execution_steps.find(
      (s) => s.executionId === execution.id && s.nodeId === prevNode.id
    );
    if (prevStep?.outputSnapshot) {
      lastOutputText = prevStep.outputSnapshot;
    }
    if (prevNode.type === 'condition' && prevStep?.status === 'Completed' && !skippedNodeIds.has(prevNode.id)) {
      const rules = Array.isArray(prevNode.conditions) ? prevNode.conditions : [];
      const combinator = prevNode.conditionCombinator === 'OR' ? 'OR' : 'AND';
      const evalRes = evaluateConditionGroup(rules, combinator, payload);
      const edgesFromCond = outgoingEdges.get(prevNode.id) || [];
      const hasFalseBranch = edgesFromCond.some((e) => e.branch === 'false');
      const hasTrueBranch = edgesFromCond.some((e) => e.branch === 'true' || !e.branch || e.branch === 'default');
      if (evalRes.passed && hasFalseBranch) {
        const taken = new Set<string>();
        for (const e of edgesFromCond) {
          if (e.branch !== 'false') {
            for (const id of collectReachable(e.to, outgoingEdges)) taken.add(id);
          }
        }
        for (const e of edgesFromCond) {
          if (e.branch === 'false') {
            for (const id of collectReachable(e.to, outgoingEdges)) {
              if (!taken.has(id)) skippedNodeIds.add(id);
            }
          }
        }
      } else if (!evalRes.passed) {
        anyConditionFalse = true;
        if (hasFalseBranch) {
          const taken = new Set<string>();
          for (const e of edgesFromCond) {
            if (e.branch === 'false') {
              for (const id of collectReachable(e.to, outgoingEdges)) taken.add(id);
            }
          }
          for (const e of edgesFromCond) {
            if (e.branch !== 'false') {
              for (const id of collectReachable(e.to, outgoingEdges)) {
                if (!taken.has(id)) skippedNodeIds.add(id);
              }
            }
          }
        } else if (hasTrueBranch) {
          for (let j = i + 1; j < orderedNodes.length; j++) {
            if (orderedNodes[j].type !== 'end') skippedNodeIds.add(orderedNodes[j].id);
          }
        }
      }
    }
  }

function computeTopologicalWaves(
  orderedNodes: WorkflowNodeRecord[],
  edges: WorkflowEdgeRecord[]
): WorkflowNodeRecord[][] {
  const indexById = new Map(orderedNodes.map((n, i) => [n.id, i]));
  const depth = new Map<string, number>();
  for (const n of orderedNodes) depth.set(n.id, 0);

  for (const n of orderedNodes) {
    const incoming = edges.filter((e) => e.to === n.id && indexById.has(e.from));
    let maxParentDepth = -1;
    for (const e of incoming) {
      const pd = depth.get(e.from) ?? 0;
      if (pd > maxParentDepth) maxParentDepth = pd;
    }
    depth.set(n.id, maxParentDepth + 1);
  }

  const waves = new Map<number, WorkflowNodeRecord[]>();
  for (const n of orderedNodes) {
    const d = depth.get(n.id) ?? 0;
    const list = waves.get(d) || [];
    list.push(n);
    waves.set(d, list);
  }
  return Array.from(waves.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, list]) => list);
}

  const runParallelWaves = workflow.executionStrategy === 'parallel' && startIndex === 0;
  if (runParallelWaves) {
    const waves = computeTopologicalWaves(orderedNodes, workflow.edges || []);
    let orderCursor = 0;

    for (const wave of waves) {
      // Honor pause or cancellation cleanly between parallel waves
      if (execution.status === 'Cancelled' || execution.status === 'Paused') {
        if (execution.status === 'Paused') {
          execution.pausedAtNodeIndex = orderCursor;
          execution.currentNodeId = wave[0]?.id;
          execution.durationMs += Date.now() - execStarted;
        }
        persistStore();
        return {
          execution,
          steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
        };
      }

      const waveOutputChunks: string[] = [];
      let waveStoppedForApprovalOrFailure = false;

      const waveResults = await Promise.all(
        wave.map(async (node) => {
          const myOrder = ++orderCursor;
          const stepStart = Date.now();
          let step = store.workflow_execution_steps.find(
            (s) => s.executionId === execution.id && s.nodeId === node.id
          );
          if (!step) {
            step = {
              id: makeId('wxs'),
              executionId: execution.id,
              workflowId: workflow.id,
              workspaceId: workflow.workspaceId,
              nodeId: node.id,
              nodeLabel: node.label,
              nodeType: node.type,
              orderIndex: myOrder,
              status: 'Pending',
              costClass:
                node.type === 'agent'
                  ? mode === 'live'
                    ? 'live_ai_metered'
                    : 'demo_simulated'
                  : 'internal_free',
              attempts: 0,
              durationMs: 0,
            };
            store.workflow_execution_steps.push(step);
          }

          if (skippedNodeIds.has(node.id) && node.type !== 'end') {
            step.status = 'Skipped';
            step.outputSnapshot = 'Skipped because an upstream Condition branch was not selected.';
            step.completedAt = new Date().toISOString();
            return { node, step, failed: false, pausedApproval: false, blocked: false, output: '' };
          }

          step.status = 'Running';
          step.attempts += 1;
          step.startedAt = new Date().toISOString();
          step.inputSnapshot = JSON.stringify({
            payload,
            previousOutputPreview: lastOutputText.slice(0, 240),
            waveSize: wave.length,
          });

          try {
            if (node.type === 'trigger' || node.type === 'schedule') {
              const out = `Triggered via "${execution.triggerEvent}" (parallel mode). Payload keys: ${Object.keys(payload).join(', ') || 'none'}.`;
              step.status = 'Completed';
              step.outputSnapshot = out;
              step.durationMs = Date.now() - stepStart;
              step.completedAt = new Date().toISOString();
              return { node, step, failed: false, pausedApproval: false, blocked: false, output: out };
            }
            if (node.type === 'condition') {
              const rules = Array.isArray(node.conditions) ? node.conditions : [];
              const combinator = node.conditionCombinator === 'OR' ? 'OR' : 'AND';
              const evalRes = evaluateConditionGroup(rules, combinator, payload);
              step.status = 'Completed';
              step.outputSnapshot = `${combinator} result: ${evalRes.passed ? 'TRUE' : 'FALSE'}\n${evalRes.details.join('\n')}`;
              const edgesFromCond = outgoingEdges.get(node.id) || [];
              const hasFalseBranch = edgesFromCond.some((e) => e.branch === 'false');
              if (evalRes.passed && hasFalseBranch) {
                const taken = new Set<string>();
                for (const e of edgesFromCond) {
                  if (e.branch !== 'false') for (const id of collectReachable(e.to, outgoingEdges)) taken.add(id);
                }
                for (const e of edgesFromCond) {
                  if (e.branch === 'false') {
                    for (const id of collectReachable(e.to, outgoingEdges)) {
                      if (!taken.has(id)) skippedNodeIds.add(id);
                    }
                  }
                }
              } else if (!evalRes.passed) {
                anyConditionFalse = true;
                if (hasFalseBranch) {
                  const taken = new Set<string>();
                  for (const e of edgesFromCond) {
                    if (e.branch === 'false') for (const id of collectReachable(e.to, outgoingEdges)) taken.add(id);
                  }
                  for (const e of edgesFromCond) {
                    if (e.branch !== 'false') {
                      for (const id of collectReachable(e.to, outgoingEdges)) {
                        if (!taken.has(id)) skippedNodeIds.add(id);
                      }
                    }
                  }
                }
              }
              step.durationMs = Date.now() - stepStart;
              step.completedAt = new Date().toISOString();
              return { node, step, failed: false, pausedApproval: false, blocked: false, output: step.outputSnapshot };
            }
            if (node.type === 'delay') {
              const secs = Math.max(0, Math.min(2, Number(node.delaySeconds) || 0));
              if (secs > 0) await new Promise((r) => setTimeout(r, secs * 1000));
              step.status = 'Completed';
              step.outputSnapshot = `Completed safe inline delay (${node.delaySeconds || 0}s configured; capped at 2s).`;
              step.durationMs = Date.now() - stepStart;
              step.completedAt = new Date().toISOString();
              return { node, step, failed: false, pausedApproval: false, blocked: false, output: step.outputSnapshot };
            }
            if (node.type === 'agent') {
              if (mode === 'live' && !getProviderStatus().configured) {
                step.status = 'Blocked';
                step.errorMessage = 'AI Engine API key is not configured. Live AI Agent node blocked honestly.';
                step.durationMs = Date.now() - stepStart;
                step.completedAt = new Date().toISOString();
                return { node, step, failed: false, pausedApproval: false, blocked: true, output: '' };
              }
              const matchedAgent =
                availableAgents.find((a) => a.id === node.agentId) ||
                availableAgents.find((a) => a.role === node.agentRole) ||
                availableAgents[0];
              const instructions = interpolateTemplate(
                node.taskInstructions || node.description || 'Provide a concise structured deliverable.',
                payload,
                lastOutputText
              );
              const aiRes = await runWithTimeout(
                executeAgentTask({
                  taskId: `${execution.id}-${node.id}`,
                  requestId: `${execution.id}-${node.id}`,
                  workspaceId: execution.workspaceId,
                  userId: userId || execution.actorName || 'workflow-engine',
                  operation: 'workflow_agent',
                  taskTitle: `${workflow.name}: ${node.label}`,
                  taskDescription: instructions,
                  agentName: matchedAgent?.name || node.agentName || 'Workflow AI Agent',
                  agentRole: matchedAgent?.role || node.agentRole || 'Specialist Agent',
                  agentInstructions: matchedAgent?.instructions || 'Provide accurate, structured outputs for human review.',
                  agentCapabilities: matchedAgent?.capabilities || ['Structured analysis'],
                  agentMemoryContext: matchedAgent?.id
                    ? formatAgentMemoryContext(execution.workspaceId, matchedAgent.id)
                    : undefined,
                  dependencyOutputs: lastOutputText
                    ? [{ taskTitle: 'Previous workflow wave', agentName: 'Workflow Engine', output: lastOutputText }]
                    : [],
                  mode,
                }),
                Math.max(5, Math.min(90, Number(node.timeoutSeconds || workflow.timeoutSeconds || 55))) * 1000,
                node.label
              );
              step.status = 'Completed';
              step.costClass = aiRes.isSimulated ? 'demo_simulated' : 'live_ai_metered';
              step.outputSnapshot = aiRes.outputText;
              step.durationMs = Date.now() - stepStart;
              step.completedAt = new Date().toISOString();
              return { node, step, failed: false, pausedApproval: false, blocked: false, output: aiRes.outputText };
            }
            if (node.type === 'approval') {
              const deadlineHours = Math.max(1, Math.min(168, Number(node.approvalDeadlineHours) || 24));
              const approval: WorkflowApprovalRecord = {
                id: makeId('wap'),
                workspaceId: workflow.workspaceId,
                workflowId: workflow.id,
                workflowName: workflow.name,
                executionId: execution.id,
                nodeId: node.id,
                nodeLabel: node.label,
                reviewerRole: node.reviewerRole || 'Manager',
                reviewerName: node.reviewerName,
                status: 'Pending',
                deadlineAt: new Date(Date.now() + deadlineHours * 3600000).toISOString(),
                comments: '',
                history: [
                  {
                    actor: 'Workflow Engine',
                    role: 'System',
                    decision: 'Requested',
                    comment: `Paused at "${node.label}" awaiting ${node.reviewerRole || 'Manager'} approval.`,
                    timestamp: new Date().toISOString(),
                  },
                ],
                requestedAt: new Date().toISOString(),
              };
              store.workflow_approvals.unshift(approval);
              step.status = 'Waiting Approval';
              step.outputSnapshot = `Approval requested (${approval.id}) for role ${approval.reviewerRole}.`;
              step.durationMs = Date.now() - stepStart;
              execution.internalEffects.push({
                type: 'request_human_approval',
                label: `Approval requested: ${node.label}`,
                data: {
                  title: `Workflow approval needed: ${workflow.name}`,
                  detail: `Step "${node.label}" awaiting ${approval.reviewerRole} sign-off.`,
                  targetRoute: 'workflows',
                  targetId: approval.id,
                },
              });
              return { node, step, failed: false, pausedApproval: true, blocked: false, output: '' };
            }
            if (node.type === 'action') {
              const kind = node.actionKind || 'create_notification';
              if (EXTERNAL_ACTION_KEYS.has(kind) || node.externalAction) {
                throw new Error(`External connector "${kind}" is not configured. External actions are blocked honestly.`);
              }
              const p = node.actionPayload || {};
              const title = interpolateTemplate(p.title || node.label, payload, lastOutputText);
              const body = interpolateTemplate(p.description || p.commentBody || p.messageBody || lastOutputText || node.description, payload, lastOutputText);
              execution.internalEffects.push({
                type: kind as InternalActionType,
                label: `${kind}: ${title}`,
                data: {
                  title,
                  description: body,
                  body,
                  assigneeType: p.assigneeType || 'human',
                  assigneeId: p.assigneeId || '',
                  assigneeName: p.assigneeName || '',
                  priority: p.priority || 'Medium',
                  status: p.status || 'To Do',
                  projectName: p.projectName || title,
                  channel: p.channel || 'workspace',
                },
              });
              step.status = 'Completed';
              step.outputSnapshot = `Executed internal action "${kind}" -> "${title}" (parallel wave).`;
              step.durationMs = Date.now() - stepStart;
              step.completedAt = new Date().toISOString();
              return { node, step, failed: false, pausedApproval: false, blocked: false, output: step.outputSnapshot };
            }
            if (node.type === 'notification') {
              const title = interpolateTemplate(node.notificationTitle || node.label, payload, lastOutputText);
              const detail = interpolateTemplate(node.notificationBody || lastOutputText || `Notification from ${workflow.name}.`, payload, lastOutputText);
              execution.internalEffects.push({
                type: 'create_notification',
                label: title,
                data: { title, detail: detail.slice(0, 220), targetRoute: 'workflows' },
              });
              step.status = 'Completed';
              step.outputSnapshot = `Created in-app notification: "${title}".`;
              step.durationMs = Date.now() - stepStart;
              step.completedAt = new Date().toISOString();
              return { node, step, failed: false, pausedApproval: false, blocked: false, output: step.outputSnapshot };
            }
            step.status = 'Completed';
            step.outputSnapshot = anyConditionFalse && skippedNodeIds.size > 0
              ? 'Completed after parallel conditional wave routing.'
              : 'Completed all parallel waves successfully.';
            step.durationMs = Date.now() - stepStart;
            step.completedAt = new Date().toISOString();
            return { node, step, failed: false, pausedApproval: false, blocked: false, output: step.outputSnapshot };
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Node execution failed.';
            step.status = 'Failed';
            step.errorMessage = msg;
            step.durationMs = Date.now() - stepStart;
            step.completedAt = new Date().toISOString();
            return { node, step, failed: true, pausedApproval: false, blocked: false, output: '' };
          }
        })
      );

      for (const r of waveResults) {
        if (r.output) waveOutputChunks.push(`[${r.node.label}] ${r.output}`);
        if (r.blocked) {
          execution.status = 'Blocked';
          execution.failedNodeId = r.node.id;
          execution.errorMessage = r.step.errorMessage;
          execution.durationMs += Date.now() - execStarted;
          execution.completedAt = new Date().toISOString();
          waveStoppedForApprovalOrFailure = true;
          break;
        }
        if (r.failed) {
          execution.status = 'Failed';
          execution.failedNodeId = r.node.id;
          execution.errorMessage = r.step.errorMessage;
          execution.durationMs += Date.now() - execStarted;
          const backoffMs = Math.min(16_000, 1000 * Math.pow(2, execution.retryCount));
          execution.nextRetryBackoffMs = backoffMs;
          execution.retryAfterAt = new Date(Date.now() + backoffMs).toISOString();
          execution.completedAt = new Date().toISOString();
          waveStoppedForApprovalOrFailure = true;
          break;
        }
        if (r.pausedApproval) {
          execution.status = 'Waiting Approval';
          execution.currentNodeId = r.node.id;
          execution.durationMs += Date.now() - execStarted;
          waveStoppedForApprovalOrFailure = true;
          break;
        }
      }

      if (waveOutputChunks.length > 0) {
        lastOutputText = waveOutputChunks.join('\n\n');
      }

      if (waveStoppedForApprovalOrFailure) {
        persistStore();
        return {
          execution,
          steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
        };
      }
    }

    execution.status = 'Completed';
    execution.durationMs += Date.now() - execStarted;
    execution.completedAt = new Date().toISOString();
    execution.currentNodeId = undefined;
    workflow.lastRunAt = execution.completedAt;
    persistStore();
    return {
      execution,
      steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
    };
  }

  for (let idx = startIndex; idx < orderedNodes.length; idx++) {
    const node = orderedNodes[idx];
    const stepStart = Date.now();
    let step = store.workflow_execution_steps.find(
      (s) => s.executionId === execution.id && s.nodeId === node.id
    );
    if (!step) {
      const created: ExecutionStepRecord = {
        id: makeId('wxs'),
        executionId: execution.id,
        workflowId: workflow.id,
        workspaceId: workflow.workspaceId,
        nodeId: node.id,
        nodeLabel: node.label,
        nodeType: node.type,
        orderIndex: idx + 1,
        status: 'Pending',
        costClass: node.type === 'agent' ? (mode === 'live' ? 'live_ai_metered' : 'demo_simulated') : 'internal_free',
        attempts: 0,
        durationMs: 0,
      };
      store.workflow_execution_steps.push(created);
      step = created;
    }

    // Honor in-flight cancellation or pause before advancing to the next node
    if (execution.status === 'Cancelled') {
      step.status = 'Cancelled';
      step.outputSnapshot = 'Cancelled before step started.';
      step.completedAt = new Date().toISOString();
      persistStore();
      return {
        execution,
        steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
      };
    }

    if (execution.status === 'Paused') {
      step.status = 'Paused';
      step.outputSnapshot = 'Paused before this step started. Click Resume to continue execution.';
      execution.pausedAtNodeIndex = idx;
      execution.currentNodeId = node.id;
      execution.durationMs += Date.now() - execStarted;
      persistStore();
      return {
        execution,
        steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
      };
    }

    if (skippedNodeIds.has(node.id) && node.type !== 'end') {
      step.status = 'Skipped';
      step.outputSnapshot = 'Skipped because an upstream Condition branch was not selected.';
      step.completedAt = new Date().toISOString();
      continue;
    }

    execution.currentNodeId = node.id;
    step.status = 'Running';
    step.attempts += 1;
    step.startedAt = new Date().toISOString();
    step.inputSnapshot = JSON.stringify({ payload, previousOutputPreview: lastOutputText.slice(0, 240) });

    try {
      if (node.type === 'trigger' || node.type === 'schedule') {
        const out = `Triggered via "${execution.triggerEvent}". Payload keys: ${Object.keys(payload).join(', ') || 'none'}.`;
        step.status = 'Completed';
        step.outputSnapshot = out;
        lastOutputText = out;
      } else if (node.type === 'condition') {
        const rules = Array.isArray(node.conditions) ? node.conditions : [];
        const combinator = node.conditionCombinator === 'OR' ? 'OR' : 'AND';
        const evalRes = evaluateConditionGroup(rules, combinator, payload);
        step.status = 'Completed';
        step.outputSnapshot = `${combinator} result: ${evalRes.passed ? 'TRUE' : 'FALSE'}\n${evalRes.details.join('\n')}`;
        const edgesFromCond = outgoingEdges.get(node.id) || [];
        const hasFalseBranch = edgesFromCond.some((e) => e.branch === 'false');
        const hasTrueBranch = edgesFromCond.some((e) => e.branch === 'true' || !e.branch || e.branch === 'default');
        if (evalRes.passed && hasFalseBranch) {
          const taken = new Set<string>();
          for (const e of edgesFromCond) {
            if (e.branch !== 'false') {
              for (const id of collectReachable(e.to, outgoingEdges)) taken.add(id);
            }
          }
          for (const e of edgesFromCond) {
            if (e.branch === 'false') {
              for (const id of collectReachable(e.to, outgoingEdges)) {
                if (!taken.has(id)) skippedNodeIds.add(id);
              }
            }
          }
        } else if (!evalRes.passed) {
          anyConditionFalse = true;
          if (hasFalseBranch) {
            const taken = new Set<string>();
            for (const e of edgesFromCond) {
              if (e.branch === 'false') {
                for (const id of collectReachable(e.to, outgoingEdges)) taken.add(id);
              }
            }
            for (const e of edgesFromCond) {
              if (e.branch !== 'false') {
                for (const id of collectReachable(e.to, outgoingEdges)) {
                  if (!taken.has(id)) skippedNodeIds.add(id);
                }
              }
            }
          } else if (hasTrueBranch) {
            // Legacy single-branch condition: skip downstream nodes on FALSE
            for (let j = idx + 1; j < orderedNodes.length; j++) {
              if (orderedNodes[j].type !== 'end') skippedNodeIds.add(orderedNodes[j].id);
            }
          }
        }
      } else if (node.type === 'delay') {
        const secs = Math.max(0, Math.min(2, Number(node.delaySeconds) || 0));
        if (secs > 0) {
          await new Promise((r) => setTimeout(r, secs * 1000));
        }
        step.status = 'Completed';
        step.outputSnapshot = `Completed safe inline delay (${node.delaySeconds || 0}s configured; capped at 2s in live request).`;
      } else if (node.type === 'agent') {
        if (mode === 'live' && !getProviderStatus().configured) {
          step.status = 'Blocked';
          step.errorMessage = 'AI Engine API key is not configured. Live AI Agent node blocked honestly (no fabricated output).';
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          execution.status = 'Blocked';
          execution.failedNodeId = node.id;
          execution.errorMessage = step.errorMessage;
          execution.durationMs += Date.now() - execStarted;
          execution.completedAt = new Date().toISOString();
          persistStore();
          return {
            execution,
            steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
          };
        }
        const matchedAgent =
          availableAgents.find((a) => a.id === node.agentId) ||
          availableAgents.find((a) => a.role === node.agentRole) ||
          availableAgents[0];

        const instructions = interpolateTemplate(
          node.taskInstructions || node.description || 'Provide a concise structured deliverable.',
          payload,
          lastOutputText
        );
        const formatSuffix =
          node.outputFormat === 'json'
            ? '\nReturn well-structured JSON.'
            : node.outputFormat === 'bullet_summary'
            ? '\nFormat strictly as concise bullet points.'
            : '';

        const stepTimeoutMs = Math.max(5, Math.min(90, Number(node.timeoutSeconds || workflow.timeoutSeconds || 55))) * 1000;
        const aiRes = await runWithTimeout(
          executeAgentTask({
            taskId: `${execution.id}-${node.id}`,
            requestId: `${execution.id}-${node.id}`,
            workspaceId: execution.workspaceId,
            userId: userId || execution.actorName || 'workflow-engine',
            operation: 'workflow_agent',
            taskTitle: `${workflow.name}: ${node.label}`,
            taskDescription: `${instructions}${formatSuffix}${node.inputVariables ? `\nInput Variables: ${node.inputVariables}` : ''}`,
            agentName: matchedAgent?.name || node.agentName || 'Workflow AI Agent',
            agentRole: matchedAgent?.role || node.agentRole || 'Specialist Agent',
            agentInstructions:
              matchedAgent?.instructions || 'Provide accurate, structured outputs for human review.',
            agentCapabilities: matchedAgent?.capabilities || ['Structured analysis'],
            agentMemoryContext: matchedAgent?.id
              ? formatAgentMemoryContext(execution.workspaceId, matchedAgent.id)
              : undefined,
            dependencyOutputs: lastOutputText
              ? [{ taskTitle: 'Previous workflow step', agentName: 'Workflow Engine', output: lastOutputText }]
              : [],
            mode,
          }),
          stepTimeoutMs,
          node.label
        );

        step.status = 'Completed';
        step.costClass = aiRes.isSimulated ? 'demo_simulated' : 'live_ai_metered';
        step.outputSnapshot = aiRes.outputText;
        lastOutputText = aiRes.outputText;

        if (node.outputDestination === 'notification') {
          execution.internalEffects.push({
            type: 'create_notification',
            label: `AI Output: ${node.label}`,
            data: {
              title: `${workflow.name} — ${node.label}`,
              detail: aiRes.outputText.slice(0, 180),
              targetRoute: 'workflows',
            },
          });
        } else if (node.outputDestination === 'task_output') {
          execution.internalEffects.push({
            type: 'create_task',
            label: `Saved AI output task: ${node.label}`,
            data: {
              title: `[Workflow Output] ${node.label}`,
              description: aiRes.outputText.slice(0, 600),
              assigneeType: 'agent',
              assigneeId: matchedAgent?.id || 'unassigned',
              assigneeName: matchedAgent?.name || 'Workflow Agent',
              priority: 'Medium',
            },
          });
        }
      } else if (node.type === 'approval') {
        const deadlineHours = Math.max(1, Math.min(168, Number(node.approvalDeadlineHours) || 24));
        const approval: WorkflowApprovalRecord = {
          id: makeId('wap'),
          workspaceId: workflow.workspaceId,
          workflowId: workflow.id,
          workflowName: workflow.name,
          executionId: execution.id,
          nodeId: node.id,
          nodeLabel: node.label,
          reviewerRole: node.reviewerRole || 'Manager',
          reviewerName: node.reviewerName,
          status: 'Pending',
          deadlineAt: new Date(Date.now() + deadlineHours * 3600000).toISOString(),
          comments: '',
          history: [
            {
              actor: 'Workflow Engine',
              role: 'System',
              decision: 'Requested',
              comment: `Paused at "${node.label}" awaiting ${node.reviewerRole || 'Manager'} approval.`,
              timestamp: new Date().toISOString(),
            },
          ],
          requestedAt: new Date().toISOString(),
        };
        store.workflow_approvals.unshift(approval);
        step.status = 'Waiting Approval';
        step.outputSnapshot = `Approval requested (${approval.id}) for role ${approval.reviewerRole}. Execution paused — cannot bypass.`;
        step.durationMs = Date.now() - stepStart;

        execution.status = 'Waiting Approval';
        execution.currentNodeId = node.id;
        execution.durationMs += Date.now() - execStarted;
        execution.internalEffects.push({
          type: 'request_human_approval',
          label: `Approval requested: ${node.label}`,
          data: {
            title: `Workflow approval needed: ${workflow.name}`,
            detail: `Step "${node.label}" is paused awaiting ${approval.reviewerRole} sign-off.`,
            targetRoute: 'workflows',
            targetId: approval.id,
          },
        });
        persistStore();
        return {
          execution,
          steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
        };
      } else if (node.type === 'action') {
        const kind = node.actionKind || 'create_notification';
        if (EXTERNAL_ACTION_KEYS.has(kind) || node.externalAction) {
          throw new Error(
            `External connector "${kind}" is not configured. External actions are blocked honestly and never simulated.`
          );
        }
        const p = node.actionPayload || {};
        const title = interpolateTemplate(p.title || node.label, payload, lastOutputText);
        const body = interpolateTemplate(p.description || p.commentBody || p.messageBody || lastOutputText || node.description, payload, lastOutputText);

        if (kind === 'generate_ai_content') {
          if (mode === 'live' && !getProviderStatus().configured) {
            step.status = 'Blocked';
            step.errorMessage = 'AI Engine API key is not configured. Live AI content action blocked honestly (no fabricated output).';
            step.durationMs = Date.now() - stepStart;
            step.completedAt = new Date().toISOString();
            execution.status = 'Blocked';
            execution.failedNodeId = node.id;
            execution.errorMessage = step.errorMessage;
            execution.durationMs += Date.now() - execStarted;
            execution.completedAt = new Date().toISOString();
            persistStore();
            return {
              execution,
              steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
            };
          }
          const matchedAgent = availableAgents[0];
          const stepTimeoutMs = Math.max(5, Math.min(90, Number(node.timeoutSeconds || workflow.timeoutSeconds || 55))) * 1000;
          const aiRes = await runWithTimeout(
            executeAgentTask({
              taskId: `${execution.id}-${node.id}`,
              requestId: `${execution.id}-${node.id}`,
              workspaceId: execution.workspaceId,
              userId: userId || execution.actorName || 'workflow-engine',
              operation: 'workflow_agent',
              taskTitle: `${workflow.name}: ${title}`,
              taskDescription: body || node.description || 'Generate concise structured content.',
              agentName: matchedAgent?.name || 'Workflow Content Agent',
              agentRole: matchedAgent?.role || 'Content Writer Agent',
              agentInstructions: matchedAgent?.instructions || 'Produce concise, accurate, ready-to-review output.',
              agentCapabilities: matchedAgent?.capabilities || ['Content generation'],
              agentMemoryContext: matchedAgent?.id
                ? formatAgentMemoryContext(execution.workspaceId, matchedAgent.id)
                : undefined,
              dependencyOutputs: lastOutputText
                ? [{ taskTitle: 'Previous workflow step', agentName: 'Workflow Engine', output: lastOutputText }]
                : [],
              mode,
            }),
            stepTimeoutMs,
            node.label
          );
          step.status = 'Completed';
          step.costClass = aiRes.isSimulated ? 'demo_simulated' : 'live_ai_metered';
          step.outputSnapshot = aiRes.outputText;
          lastOutputText = aiRes.outputText;
          execution.internalEffects.push({
            type: 'generate_ai_content',
            label: `AI Content: ${title}`,
            data: {
              title,
              detail: aiRes.outputText.slice(0, 220),
              description: aiRes.outputText.slice(0, 600),
              body: aiRes.outputText,
              targetRoute: 'workflows',
            },
          });
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          continue;
        }

        if (kind === 'create_social_draft') {
          const rawPlatform = String(payload.platform || (p as Record<string, unknown>).platform || 'linkedin').toLowerCase();
          const platform: SocialPlatformId = isValidSocialPlatform(rawPlatform) ? rawPlatform : 'linkedin';
          const socialRes = createSocialPost({
            workspaceId: execution.workspaceId,
            platform,
            title,
            content: body || title,
            requiresApproval: true,
            createdBy: execution.actorName || 'Workflow Engine',
          });
          if (socialRes.duplicateOf) {
            step.status = 'Completed';
            step.outputSnapshot = `Duplicate social draft skipped (existing post ${socialRes.duplicateOf.id} on ${platform}).`;
          } else {
            step.status = 'Completed';
            step.outputSnapshot = `Created ${platform} post draft (${socialRes.post?.id}) in Social Media Center awaiting approval (NOT auto-published).`;
            execution.internalEffects.push({
              type: 'create_social_draft',
              label: `Social Draft (${platform}): ${title}`,
              data: {
                title,
                detail: step.outputSnapshot,
                targetRoute: 'social-command-center',
                targetId: socialRes.post?.id,
              },
            });
          }
          lastOutputText = step.outputSnapshot;
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          continue;
        }

        if (kind === 'upsert_customer_record') {
          const extra = p as Record<string, unknown>;
          const customer = upsertCustomer({
            workspaceId: execution.workspaceId,
            name: String(payload.customerName || payload.name || title),
            email: String(payload.customerEmail || payload.email || extra.email || ''),
            company: String(payload.company || extra.company || ''),
            stage: (String(payload.stage || extra.stage || 'Lead') as CustomerStage),
            ownerName: p.assigneeName || execution.actorName,
            followUpDueAt: String(payload.followUpDueAt || extra.followUpDueAt || ''),
            followUpDraft: body,
            notes: `Updated by workflow "${workflow.name}".`,
          });
          step.status = 'Completed';
          step.outputSnapshot = `Saved contact "${customer.name}" (${customer.id}, stage: ${customer.stage}). Draft only — no external email sent.`;
          execution.internalEffects.push({
            type: 'upsert_customer_record',
            label: `Contact saved: ${customer.name}`,
            data: { title: customer.name, detail: step.outputSnapshot, targetRoute: 'workflows', targetId: customer.id },
          });
          lastOutputText = step.outputSnapshot;
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          continue;
        }

        if (kind === 'create_sales_order') {
          const extra = p as Record<string, unknown>;
          const order = createSalesOrder({
            workspaceId: execution.workspaceId,
            title,
            customerName: String(payload.customerName || extra.customerName || 'Workspace Lead'),
            amount: Number(payload.amount ?? extra.amount ?? 0),
            currency: String(payload.currency || extra.currency || 'USD'),
            stage: (String(p.status || 'Draft') as OrderStage),
            notes: body,
            actorName: execution.actorName,
          });
          step.status = 'Completed';
          step.outputSnapshot = `Created sales order ${order.reference} ("${order.title}", ${order.currency} ${order.amount}, stage: ${order.stage}).`;
          execution.internalEffects.push({
            type: 'create_sales_order',
            label: `Order created: ${order.reference}`,
            data: { title: order.title, detail: step.outputSnapshot, targetRoute: 'workflows', targetId: order.id },
          });
          lastOutputText = step.outputSnapshot;
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          continue;
        }

        if (kind === 'update_order_status') {
          const targetId = String(payload.orderId || payload.id || '');
          const updated = targetId
            ? updateSalesOrder({
                workspaceId: execution.workspaceId,
                id: targetId,
                stage: (String(p.status || payload.stage || 'Confirmed') as OrderStage),
                actorName: execution.actorName,
              })
            : null;
          step.status = 'Completed';
          step.outputSnapshot = updated
            ? `Updated order ${updated.reference} stage to ${updated.stage}.`
            : 'No matching orderId supplied — logged without modifying records.';
          lastOutputText = step.outputSnapshot;
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          continue;
        }

        if (kind === 'create_marketing_campaign') {
          const extra = p as Record<string, unknown>;
          const budgetNum = Number(payload.budgetAmount ?? extra.budgetAmount ?? 0);
          const campaign = createMarketingCampaign({
            workspaceId: execution.workspaceId,
            name: title,
            objective: body,
            channels: Array.isArray(extra.channels) ? extra.channels.map(String) : ['LinkedIn'],
            budgetAmount: Number.isFinite(budgetNum) ? budgetNum : 0,
            currency: String(payload.currency || extra.currency || 'USD'),
            notes: `Created by workflow "${workflow.name}". Budget approval required before launch.`,
          });
          step.status = 'Completed';
          step.outputSnapshot = `Created marketing campaign "${campaign.name}" (${campaign.status}, budgetApproved: false). Explicit Manager/Admin/Owner approval required before spend or launch.`;
          execution.internalEffects.push({
            type: 'create_marketing_campaign',
            label: `Campaign draft: ${campaign.name}`,
            data: { title: campaign.name, detail: step.outputSnapshot, targetRoute: 'workflows', targetId: campaign.id },
          });
          lastOutputText = step.outputSnapshot;
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          continue;
        }

        if (kind === 'generate_business_report') {
          const report = generateBusinessReport(execution.workspaceId);
          const summary = `Business Report (${report.generatedAt.slice(0, 10)}): ${report.contacts.total} contacts (${report.contacts.overdueFollowUps} overdue follow-ups), ${report.orders.total} orders (${report.orders.currency} ${report.orders.pipelineAmount} pipeline / ${report.orders.paidOrFulfilledAmount} paid), ${report.campaigns.total} campaigns (${report.campaigns.pendingApproval} awaiting budget approval), ${report.social.totalPosts} social posts (${report.social.publishedPosts} published, ${report.social.draftPosts} drafts).`;
          step.status = 'Completed';
          step.outputSnapshot = summary;
          execution.internalEffects.push({
            type: 'generate_business_report',
            label: 'Business Report Generated',
            data: { title: 'Business & Marketing Snapshot', detail: summary, body: summary, targetRoute: 'workflows' },
          });
          lastOutputText = summary;
          step.durationMs = Date.now() - stepStart;
          step.completedAt = new Date().toISOString();
          continue;
        }

        execution.internalEffects.push({
          type: kind as InternalActionType,
          label: `${kind}: ${title}`,
          data: {
            title,
            description: body,
            body,
            assigneeType: p.assigneeType || 'human',
            assigneeId: p.assigneeId || '',
            assigneeName: p.assigneeName || '',
            priority: p.priority || 'Medium',
            status: p.status || 'To Do',
            projectName: p.projectName || title,
            channel: p.channel || 'workspace',
            taskId: payload.taskId || payload.id,
            projectId: payload.projectId,
          },
        });
        step.status = 'Completed';
        step.outputSnapshot = `Executed real internal action "${kind}" -> "${title}".`;
        lastOutputText = step.outputSnapshot;
      } else if (node.type === 'notification') {
        const title = interpolateTemplate(node.notificationTitle || node.label, payload, lastOutputText);
        const detail = interpolateTemplate(
          node.notificationBody || lastOutputText || `Notification from ${workflow.name}.`,
          payload,
          lastOutputText
        );
        execution.internalEffects.push({
          type: 'create_notification',
          label: title,
          data: { title, detail: detail.slice(0, 220), targetRoute: 'workflows' },
        });
        step.status = 'Completed';
        step.outputSnapshot = `Created real in-app notification: "${title}".`;
      } else if (node.type === 'end') {
        step.status = 'Completed';
        step.outputSnapshot = anyConditionFalse && skippedNodeIds.size > 0
          ? 'Completed after conditional branch routing.'
          : 'All preceding steps finished successfully.';
      }

      step.durationMs = Date.now() - stepStart;
      step.completedAt = new Date().toISOString();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Node execution failed.';
      step.status = 'Failed';
      step.errorMessage = msg;
      step.durationMs = Date.now() - stepStart;
      step.completedAt = new Date().toISOString();

      execution.status = 'Failed';
      execution.failedNodeId = node.id;
      execution.errorMessage = msg;
      execution.durationMs += Date.now() - execStarted;
      const backoffMs = Math.min(16_000, 1000 * Math.pow(2, execution.retryCount));
      execution.nextRetryBackoffMs = backoffMs;
      execution.retryAfterAt = new Date(Date.now() + backoffMs).toISOString();
      execution.completedAt = new Date().toISOString();
      persistStore();
      return {
        execution,
        steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
      };
    }
  }

  execution.status = 'Completed';
  execution.durationMs += Date.now() - execStarted;
  execution.completedAt = new Date().toISOString();
  execution.currentNodeId = undefined;
  workflow.lastRunAt = execution.completedAt;
  persistStore();
  return {
    execution,
    steps: store.workflow_execution_steps.filter((s) => s.executionId === execution.id),
  };
}

export async function executeWorkflowRun(input: {
  workflowId: string;
  workspaceId: string;
  triggerEvent: TriggerEventType;
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  mode?: 'live' | 'demo_simulated';
  actorName: string;
  actorRole: string;
  userId?: string;
  availableAgents: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }[];
}): Promise<{ ok: boolean; error?: string; statusCode?: number; execution?: WorkflowExecutionRecord; steps?: ExecutionStepRecord[] }> {
  const store = ensureLoaded();
  const wf = store.workflows.find((w) => w.id === input.workflowId && w.workspaceId === input.workspaceId);
  if (!wf) return { ok: false, statusCode: 404, error: 'Workflow not found in this workspace.' };

  const validation = validateWorkflowGraph(wf);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: 400,
      error: `Workflow failed validation: ${validation.issues.join(' ')}`,
    };
  }

  const idemKey = input.idempotencyKey || `${wf.id}-${input.triggerEvent}-${Date.now()}`;
  if (store.processedEventKeys.includes(idemKey)) {
    return {
      ok: false,
      statusCode: 409,
      error: `Duplicate execution blocked for idempotency key "${idemKey}".`,
    };
  }

  const activeSameWorkflow = store.workflow_executions.find(
    (e) =>
      e.workflowId === wf.id &&
      e.workspaceId === input.workspaceId &&
      e.status === 'Running' &&
      Date.now() - new Date(e.startedAt).getTime() < 5 * 60 * 1000
  );
  if (activeSameWorkflow) {
    return {
      ok: false,
      statusCode: 409,
      error: `Workflow "${wf.name}" already has an active Running execution (${activeSameWorkflow.id}). Wait for it to finish or cancel it first.`,
    };
  }

  const quotas = getWorkspaceQuotas(input.workspaceId);
  if (quotas.executionsThisHour >= quotas.maxExecutionsPerHour) {
    return {
      ok: false,
      statusCode: 429,
      error: `Workspace hourly quota reached (${quotas.maxExecutionsPerHour} executions/hr).`,
    };
  }

  store.processedEventKeys.push(idemKey);
  if (store.processedEventKeys.length > 500) {
    store.processedEventKeys.splice(0, store.processedEventKeys.length - 500);
  }

  const execution: WorkflowExecutionRecord = {
    id: makeId('wxe'),
    workspaceId: input.workspaceId,
    workflowId: wf.id,
    workflowName: wf.name,
    workflowVersion: wf.version,
    triggerEvent: input.triggerEvent,
    triggerPayload: input.payload || {},
    idempotencyKey: idemKey,
    executionMode: input.mode || wf.executionMode || 'demo_simulated',
    executionStrategy: wf.executionStrategy || 'sequential',
    status: 'Running',
    retryCount: 0,
    maxRetries: wf.maxRetries ?? 2,
    actorName: input.actorName,
    actorRole: input.actorRole,
    internalEffects: [],
    durationMs: 0,
    startedAt: new Date().toISOString(),
  };

  store.workflow_executions.unshift(execution);
  persistStore();

  const orderedNodes = validation.orderedNodeIds
    .map((id) => wf.nodes.find((n) => n.id === id))
    .filter((n): n is WorkflowNodeRecord => Boolean(n));

  const res = await runSequentialSteps({
    workflow: wf,
    execution,
    orderedNodes,
    startIndex: 0,
    payload: input.payload || {},
    mode: execution.executionMode,
    userId: input.userId,
    availableAgents: input.availableAgents,
  });

  // Update schedule lastRunAt if present
  const sch = store.workflow_schedules.find((s) => s.workflowId === wf.id);
  if (sch) {
    sch.lastRunAt = new Date().toISOString();
    persistStore();
  }

  return { ok: true, execution: res.execution, steps: res.steps };
}

export async function retryFailedExecution(input: {
  executionId: string;
  workspaceId: string;
  userId?: string;
  availableAgents: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }[];
}): Promise<{ ok: boolean; error?: string; statusCode?: number; execution?: WorkflowExecutionRecord; steps?: ExecutionStepRecord[] }> {
  const store = ensureLoaded();
  const exec = store.workflow_executions.find(
    (e) => e.id === input.executionId && e.workspaceId === input.workspaceId
  );
  if (!exec) return { ok: false, statusCode: 404, error: 'Execution record not found.' };
  if (exec.status !== 'Failed' && exec.status !== 'Blocked') {
    return { ok: false, statusCode: 400, error: `Only Failed or Blocked executions can be retried (current: ${exec.status}).` };
  }
  if (exec.retryCount >= exec.maxRetries) {
    return { ok: false, statusCode: 429, error: `Retry limit reached (${exec.maxRetries}/${exec.maxRetries}). Fix the configuration and run a fresh execution.` };
  }
  const wf = store.workflows.find((w) => w.id === exec.workflowId && w.workspaceId === input.workspaceId);
  if (!wf) return { ok: false, statusCode: 404, error: 'Parent workflow no longer exists.' };

  const validation = validateWorkflowGraph(wf);
  const orderedNodes = validation.orderedNodeIds
    .map((id) => wf.nodes.find((n) => n.id === id))
    .filter((n): n is WorkflowNodeRecord => Boolean(n));

  const failedNode = orderedNodes.find((n) => n.id === exec.failedNodeId);
  if (failedNode?.actionPayload?.irreversible) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Irreversible actions are protected from automatic retry. Run manually after verification.',
    };
  }

  if (exec.retryAfterAt) {
    const waitMs = new Date(exec.retryAfterAt).getTime() - Date.now();
    if (waitMs > 0) {
      const waitSec = Math.ceil(waitMs / 1000);
      return {
        ok: false,
        statusCode: 429,
        error: `Exponential backoff active. Retry again in ${waitSec}s (attempt ${exec.retryCount + 1}/${exec.maxRetries}).`,
      };
    }
  }

  const startIndex = Math.max(0, orderedNodes.findIndex((n) => n.id === exec.failedNodeId));
  exec.retryCount += 1;
  exec.status = 'Running';
  exec.errorMessage = undefined;
  exec.retryAfterAt = undefined;
  exec.completedAt = undefined;
  // Preserve prior completed steps' internalEffects so audit history stays accurate across retries
  if (!Array.isArray(exec.internalEffects)) exec.internalEffects = [];
  persistStore();

  const res = await runSequentialSteps({
    workflow: wf,
    execution: exec,
    orderedNodes,
    startIndex,
    payload: exec.triggerPayload || {},
    mode: exec.executionMode,
    userId: input.userId,
    availableAgents: input.availableAgents,
  });

  return { ok: true, execution: res.execution, steps: res.steps };
}

export function cancelWorkflowExecution(executionId: string, workspaceId: string): { ok: boolean; error?: string; execution?: WorkflowExecutionRecord } {
  const store = ensureLoaded();
  const exec = store.workflow_executions.find((e) => e.id === executionId && e.workspaceId === workspaceId);
  if (!exec) return { ok: false, error: 'Execution record not found.' };
  if (exec.status === 'Completed' || exec.status === 'Cancelled') {
    return { ok: false, error: `Execution is already ${exec.status}.` };
  }
  exec.status = 'Cancelled';
  exec.completedAt = new Date().toISOString();
  store.workflow_approvals.forEach((a) => {
    if (a.executionId === executionId && a.status === 'Pending') {
      a.status = 'Rejected';
      a.decidedAt = new Date().toISOString();
      a.history.push({
        actor: 'System',
        role: 'System',
        decision: 'Rejected',
        comment: 'Execution was cancelled.',
        timestamp: new Date().toISOString(),
      });
    }
  });
  persistStore();
  return { ok: true, execution: exec };
}

export function pauseWorkflowExecution(
  executionId: string,
  workspaceId: string
): { ok: boolean; error?: string; statusCode?: number; execution?: WorkflowExecutionRecord } {
  const store = ensureLoaded();
  const exec = store.workflow_executions.find((e) => e.id === executionId && e.workspaceId === workspaceId);
  if (!exec) return { ok: false, statusCode: 404, error: 'Execution record not found.' };
  if (exec.status !== 'Running') {
    return {
      ok: false,
      statusCode: 400,
      error: `Only Running executions can be paused (current: ${exec.status}).`,
    };
  }
  exec.status = 'Paused';
  persistStore();
  return { ok: true, execution: exec };
}

export async function resumeWorkflowExecution(input: {
  executionId: string;
  workspaceId: string;
  userId?: string;
  availableAgents: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }[];
}): Promise<{
  ok: boolean;
  error?: string;
  statusCode?: number;
  execution?: WorkflowExecutionRecord;
  steps?: ExecutionStepRecord[];
}> {
  const store = ensureLoaded();
  const exec = store.workflow_executions.find(
    (e) => e.id === input.executionId && e.workspaceId === input.workspaceId
  );
  if (!exec) return { ok: false, statusCode: 404, error: 'Execution record not found.' };
  if (exec.status !== 'Paused') {
    return {
      ok: false,
      statusCode: 400,
      error: `Only Paused executions can be resumed (current: ${exec.status}).`,
    };
  }
  const wf = store.workflows.find((w) => w.id === exec.workflowId && w.workspaceId === input.workspaceId);
  if (!wf) return { ok: false, statusCode: 404, error: 'Parent workflow no longer exists.' };

  const validation = validateWorkflowGraph(wf);
  const orderedNodes = validation.orderedNodeIds
    .map((id) => wf.nodes.find((n) => n.id === id))
    .filter((n): n is WorkflowNodeRecord => Boolean(n));

  const startIndex = Math.max(
    0,
    Math.min(
      orderedNodes.length,
      typeof exec.pausedAtNodeIndex === 'number'
        ? exec.pausedAtNodeIndex
        : orderedNodes.findIndex((n) => n.id === exec.currentNodeId)
    )
  );

  exec.status = 'Running';
  exec.pausedAtNodeIndex = undefined;
  exec.errorMessage = undefined;
  persistStore();

  const res = await runSequentialSteps({
    workflow: wf,
    execution: exec,
    orderedNodes,
    startIndex,
    payload: exec.triggerPayload || {},
    mode: exec.executionMode,
    userId: input.userId,
    availableAgents: input.availableAgents,
  });

  return { ok: true, execution: res.execution, steps: res.steps };
}

export async function decideWorkflowApproval(input: {
  approvalId: string;
  workspaceId: string;
  decision: 'Approved' | 'Rejected' | 'Changes Requested';
  comment: string;
  actorName: string;
  actorRole: string;
  userId?: string;
  availableAgents: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }[];
}): Promise<{ ok: boolean; error?: string; statusCode?: number; approval?: WorkflowApprovalRecord; execution?: WorkflowExecutionRecord; steps?: ExecutionStepRecord[] }> {
  const store = ensureLoaded();
  const approval = store.workflow_approvals.find(
    (a) => a.id === input.approvalId && a.workspaceId === input.workspaceId
  );
  if (!approval) return { ok: false, statusCode: 404, error: 'Approval request not found.' };
  if (approval.status === 'Approved' || approval.status === 'Rejected') {
    return { ok: false, statusCode: 409, error: `Approval already finalized as ${approval.status}.` };
  }
  if ((input.decision === 'Rejected' || input.decision === 'Changes Requested') && input.comment.trim().length < 3) {
    return { ok: false, statusCode: 400, error: 'Provide a comment explaining the rejection or requested changes.' };
  }

  const now = new Date().toISOString();
  approval.status = input.decision;
  approval.comments = input.comment.trim();
  approval.decidedAt = now;
  approval.history.push({
    actor: input.actorName,
    role: input.actorRole,
    decision: input.decision,
    comment: input.comment.trim() || input.decision,
    timestamp: now,
  });

  const exec = store.workflow_executions.find((e) => e.id === approval.executionId);
  const step = store.workflow_execution_steps.find(
    (s) => s.executionId === approval.executionId && s.nodeId === approval.nodeId
  );

  if (!exec) {
    persistStore();
    return { ok: true, approval };
  }

  if (input.decision === 'Changes Requested') {
    if (step) step.outputSnapshot = `Changes requested by ${input.actorName}: ${input.comment.trim()}`;
    persistStore();
    return { ok: true, approval, execution: exec };
  }

  if (input.decision === 'Rejected') {
    if (step) {
      step.status = 'Failed';
      step.errorMessage = `Rejected by ${input.actorName}: ${input.comment.trim()}`;
      step.completedAt = now;
    }
    exec.status = 'Rejected';
    exec.errorMessage = `Approval rejected by ${input.actorName}: ${input.comment.trim()}`;
    exec.completedAt = now;
    persistStore();
    return { ok: true, approval, execution: exec };
  }

  // Approved -> resume sequential execution from NEXT node!
  if (step) {
    step.status = 'Completed';
    step.outputSnapshot = `Approved by ${input.actorName} (${input.actorRole}). ${input.comment.trim()}`;
    step.completedAt = now;
  }

  const wf = store.workflows.find((w) => w.id === exec.workflowId && w.workspaceId === input.workspaceId);
  if (!wf) {
    exec.status = 'Completed';
    persistStore();
    return { ok: true, approval, execution: exec };
  }

  const validation = validateWorkflowGraph(wf);
  const orderedNodes = validation.orderedNodeIds
    .map((id) => wf.nodes.find((n) => n.id === id))
    .filter((n): n is WorkflowNodeRecord => Boolean(n));
  const idx = orderedNodes.findIndex((n) => n.id === approval.nodeId);

  exec.status = 'Running';
  exec.internalEffects = [];
  persistStore();

  const resumed = await runSequentialSteps({
    workflow: wf,
    execution: exec,
    orderedNodes,
    startIndex: idx + 1,
    payload: exec.triggerPayload || {},
    mode: exec.executionMode,
    userId: input.userId,
    availableAgents: input.availableAgents,
  });

  return { ok: true, approval, execution: resumed.execution, steps: resumed.steps };
}

export async function emitWorkspaceWorkflowEvent(input: {
  workspaceId: string;
  eventType: TriggerEventType;
  idempotencyKey: string;
  summary: string;
  payload: Record<string, unknown>;
  actorName: string;
  actorRole: string;
  availableAgents: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }[];
}): Promise<{ event: WorkflowEventRecord; executions: WorkflowExecutionRecord[]; effects: InternalEffect[] }> {
  const store = ensureLoaded();
  const isDup = store.processedEventKeys.includes(input.idempotencyKey);
  const eventRec: WorkflowEventRecord = {
    id: makeId('wev'),
    workspaceId: input.workspaceId,
    eventType: input.eventType,
    idempotencyKey: input.idempotencyKey,
    summary: input.summary,
    matchedWorkflowIds: [],
    triggeredExecutionIds: [],
    duplicateSkipped: isDup,
    timestamp: new Date().toISOString(),
  };

  if (isDup) {
    store.workflow_events.unshift(eventRec);
    persistStore();
    return { event: eventRec, executions: [], effects: [] };
  }

  const matching = store.workflows.filter(
    (w) =>
      w.workspaceId === input.workspaceId &&
      w.status === 'Active' &&
      w.triggerType === input.eventType
  );
  eventRec.matchedWorkflowIds = matching.map((w) => w.id);

  const executions: WorkflowExecutionRecord[] = [];
  const effects: InternalEffect[] = [];

  for (const wf of matching) {
    const res = await executeWorkflowRun({
      workflowId: wf.id,
      workspaceId: input.workspaceId,
      triggerEvent: input.eventType,
      payload: input.payload,
      idempotencyKey: `${input.idempotencyKey}:${wf.id}`,
      mode: wf.executionMode,
      actorName: input.actorName,
      actorRole: input.actorRole,
      availableAgents: input.availableAgents,
    });
    if (res.ok && res.execution) {
      executions.push(res.execution);
      eventRec.triggeredExecutionIds.push(res.execution.id);
      effects.push(...res.execution.internalEffects);
    }
  }

  // Record base idempotency key even if 0 workflows match so duplicate events are always skipped
  store.processedEventKeys.push(input.idempotencyKey);
  if (store.processedEventKeys.length > 500) {
    store.processedEventKeys.splice(0, store.processedEventKeys.length - 500);
  }

  store.workflow_events.unshift(eventRec);
  if (store.workflow_events.length > 200) {
    store.workflow_events.splice(200);
  }
  persistStore();
  return { event: eventRec, executions, effects };
}

const VALID_TRIGGER_TYPES = new Set<TriggerEventType>([
  'manual',
  'scheduled',
  'task_created',
  'task_status_changed',
  'task_overdue',
  'project_created',
  'agent_task_completed',
  'human_approval_received',
  'customer_created',
  'customer_followup_due',
  'order_status_changed',
  'social_post_published',
  'campaign_launched',
  'workspace_event',
]);

const VALID_NODE_TYPES = new Set<EngineNodeType>([
  'trigger',
  'schedule',
  'action',
  'agent',
  'condition',
  'approval',
  'delay',
  'notification',
  'end',
]);

function buildDeterministicWorkflowDraft(
  prompt: string,
  workspaceId: string,
  availableAgents: { id: string; name: string; role: string }[]
): {
  name: string;
  description: string;
  triggerType: TriggerEventType;
  nodes: WorkflowNodeRecord[];
  edges: WorkflowEdgeRecord[];
} {
  const lower = prompt.toLowerCase();
  const triggerType: TriggerEventType = lower.includes('schedule') || lower.includes('weekly') || lower.includes('daily')
    ? 'scheduled'
    : lower.includes('project')
    ? 'project_created'
    : lower.includes('approv')
    ? 'human_approval_received'
    : lower.includes('agent') && lower.includes('complet')
    ? 'agent_task_completed'
    : lower.includes('task') || lower.includes('support') || lower.includes('ticket') || lower.includes('customer')
    ? 'task_created'
    : 'manual';

  const needsCondition = lower.includes('if ') || lower.includes('urgent') || lower.includes('priority') || lower.includes('when ') || lower.includes('filter');
  const needsApproval = lower.includes('approv') || lower.includes('review') || lower.includes('manager') || lower.includes('sign-off');
  const needsTask = lower.includes('create task') || lower.includes('assign') || lower.includes('checklist') || lower.includes('follow-up');
  const needsChat = lower.includes('chat') || lower.includes('post') || lower.includes('channel');

  const agent = availableAgents[0];
  const nodes: WorkflowNodeRecord[] = [];
  const edges: WorkflowEdgeRecord[] = [];

  const triggerId = 'n-1';
  if (triggerType === 'scheduled') {
    nodes.push({
      id: triggerId,
      type: 'schedule',
      label: lower.includes('weekly') ? 'Weekly Schedule' : 'Daily Schedule',
      description: 'Calculated schedule (manual-run fallback without always-on cron).',
      configSummary: lower.includes('weekly') ? 'Weekly · Mon 09:00 UTC' : 'Daily · 09:00 UTC',
      scheduleFrequency: lower.includes('weekly') ? 'weekly' : 'daily',
      scheduleTime: '09:00',
      scheduleDayOfWeek: lower.includes('weekly') ? 1 : undefined,
      scheduleTimezone: 'UTC',
    });
  } else {
    nodes.push({
      id: triggerId,
      type: 'trigger',
      label: `Trigger: ${triggerType.replace(/_/g, ' ')}`,
      description: `Starts when "${triggerType}" occurs.`,
      configSummary: `Trigger: ${triggerType}`,
      triggerType,
    });
  }

  let prevId = triggerId;
  let seq = 2;

  const endId = 'n-end';

  if (needsCondition) {
    const condId = `n-${seq++}`;
    nodes.push({
      id: condId,
      type: 'condition',
      label: 'Priority / Keyword Filter',
      description: 'Branches workflow based on event priority.',
      configSummary: 'priority equals High',
      conditionCombinator: 'OR',
      conditions: [
        { id: `c-${Date.now()}-1`, field: 'priority', operator: 'equals', value: 'High' },
        { id: `c-${Date.now()}-2`, field: 'priority', operator: 'equals', value: 'Urgent' },
      ],
    });
    edges.push({ id: `e-${prevId}-${condId}`, from: prevId, to: condId });
    prevId = condId;
  }

  const aiId = `n-${seq++}`;
  nodes.push({
    id: aiId,
    type: 'agent',
    label: agent ? `${agent.name} Step` : 'AI Drafting & Analysis',
    description: `Drafts structured output for: ${prompt.slice(0, 120)}`,
    configSummary: agent ? `${agent.role}` : 'Output: execution_log',
    agentId: agent?.id,
    agentName: agent?.name,
    agentRole: agent?.role || 'Specialist Agent',
    taskInstructions: `${prompt.slice(0, 320)}\n\nInput context: {{payload.title}}`,
    outputFormat: lower.includes('json') ? 'json' : 'bullet_summary',
    outputDestination: 'execution_log',
    timeoutSeconds: 30,
  });
  edges.push({
    id: `e-${prevId}-${aiId}`,
    from: prevId,
    to: aiId,
    branch: needsCondition ? 'true' : undefined,
    label: needsCondition ? 'True' : undefined,
  });
  const condNodeId = needsCondition ? prevId : null;
  prevId = aiId;

  if (needsApproval) {
    const apId = `n-${seq++}`;
    nodes.push({
      id: apId,
      type: 'approval',
      label: 'Human Review Gate',
      description: 'Pauses workflow until a workspace reviewer approves or rejects.',
      configSummary: 'Reviewer: Manager · 24h',
      requiresApproval: true,
      reviewerRole: 'Manager',
      approvalDeadlineHours: 24,
    });
    edges.push({ id: `e-${prevId}-${apId}`, from: prevId, to: apId });
    prevId = apId;
  }

  if (needsTask) {
    const actId = `n-${seq++}`;
    nodes.push({
      id: actId,
      type: 'action',
      label: 'Create Follow-up Task',
      description: 'Creates a real internal workspace task.',
      configSummary: 'Internal: create_task',
      actionKind: 'create_task',
      actionPayload: {
        title: `Follow-up: {{payload.title}}`,
        description: '{{lastOutput}}',
        priority: 'High',
        assigneeType: 'human',
      },
    });
    edges.push({ id: `e-${prevId}-${actId}`, from: prevId, to: actId });
    prevId = actId;
  } else if (needsChat) {
    const chatId = `n-${seq++}`;
    nodes.push({
      id: chatId,
      type: 'action',
      label: 'Post Team Update',
      description: 'Sends summary message to Team Chat.',
      configSummary: 'Internal: send_internal_message',
      actionKind: 'send_internal_message',
      actionPayload: {
        title: 'Workflow update',
        description: '{{lastOutput}}',
        channel: 'workspace',
      },
    });
    edges.push({ id: `e-${prevId}-${chatId}`, from: prevId, to: chatId });
    prevId = chatId;
  }

  const notifId = `n-${seq++}`;
  nodes.push({
    id: notifId,
    type: 'notification',
    label: 'Notify Workspace',
    description: 'Creates an in-app notification with run status.',
    configSummary: 'In-app notification',
    notificationTitle: 'Automation step completed',
    notificationBody: '{{payload.title}} processed.',
  });
  edges.push({ id: `e-${prevId}-${notifId}`, from: prevId, to: notifId });
  edges.push({ id: `e-${notifId}-${endId}`, from: notifId, to: endId });

  if (condNodeId) {
    const falseNotifId = `n-${seq++}`;
    nodes.push({
      id: falseNotifId,
      type: 'notification',
      label: 'Log Standard Priority Event',
      description: 'Runs on the FALSE branch when condition does not match.',
      configSummary: 'In-app notification (false branch)',
      notificationTitle: 'Routine event recorded',
      notificationBody: 'Event did not require escalation: {{payload.title}}',
    });
    edges.push({
      id: `e-${condNodeId}-${falseNotifId}`,
      from: condNodeId,
      to: falseNotifId,
      branch: 'false',
      label: 'False',
    });
    edges.push({ id: `e-${falseNotifId}-${endId}`, from: falseNotifId, to: endId });
  }

  nodes.push({
    id: endId,
    type: 'end',
    label: 'Complete',
    description: 'Ends execution and saves audit log.',
    configSummary: 'Logged',
  });

  const cleanTitle = prompt
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 56);

  return {
    name: cleanTitle.length >= 4 ? `${cleanTitle} Workflow` : `Generated Workflow (${workspaceId})`,
    description: `Draft blueprint generated in Simulated Demo Mode from prompt: "${prompt.trim().slice(0, 140)}"`,
    triggerType,
    nodes,
    edges,
  };
}

export async function generateWorkflowFromPrompt(input: {
  workspaceId: string;
  userId?: string;
  prompt: string;
  mode: 'live' | 'demo_simulated';
  availableAgents: { id: string; name: string; role: string }[];
}): Promise<{
  draft: {
    id: string;
    workspaceId: string;
    name: string;
    description: string;
    status: 'Draft';
    triggerType: TriggerEventType;
    maxRetries: number;
    timeoutSeconds: number;
    executionMode: 'live' | 'demo_simulated';
    nodes: WorkflowNodeRecord[];
    edges: WorkflowEdgeRecord[];
    updatedAt: string;
  };
  validation: ReturnType<typeof validateWorkflowGraph>;
  isSimulated: boolean;
  provider: 'gemini' | 'demo_simulated';
  model: string;
}> {
  const prompt = input.prompt.trim().slice(0, 1200);
  if (prompt.length < 6) {
    throw new Error('Describe the automation you want to build (at least 6 characters).');
  }

  if (input.mode === 'demo_simulated') {
    const built = buildDeterministicWorkflowDraft(prompt, input.workspaceId, input.availableAgents);
    const validation = validateWorkflowGraph(built);
    return {
      draft: {
        id: `new-gen-${Date.now()}`,
        workspaceId: input.workspaceId,
        name: built.name,
        description: built.description,
        status: 'Draft',
        triggerType: built.triggerType,
        maxRetries: 2,
        timeoutSeconds: 30,
        executionMode: 'demo_simulated',
        nodes: built.nodes,
        edges: built.edges,
        updatedAt: new Date().toISOString(),
      },
      validation,
      isSimulated: true,
      provider: 'demo_simulated',
      model: 'deterministic-blueprint-v1',
    };
  }

  const status = getProviderStatus(input.userId);
  if (!status.configured) {
    const err = new Error('Live AI Engine is not configured on this server. Add an AI Engine API key or switch to Simulated Demo Mode for a rule-based draft.') as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const agentList = input.availableAgents
    .slice(0, 10)
    .map((a) => `- id: "${a.id}", name: "${a.name}", role: "${a.role}"`)
    .join('\n') || '- none';

  const schema: Record<string, unknown> = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      description: { type: 'string' },
      triggerType: { type: 'string' },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            type: { type: 'string' },
            label: { type: 'string' },
            description: { type: 'string' },
            triggerType: { type: 'string' },
            actionKind: { type: 'string' },
            agentId: { type: 'string' },
            agentRole: { type: 'string' },
            taskInstructions: { type: 'string' },
            notificationTitle: { type: 'string' },
            notificationBody: { type: 'string' },
            reviewerRole: { type: 'string' },
          },
          required: ['id', 'type', 'label', 'description'],
        },
      },
      edges: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            from: { type: 'string' },
            to: { type: 'string' },
            branch: { type: 'string' },
            label: { type: 'string' },
          },
          required: ['from', 'to'],
        },
      },
    },
    required: ['name', 'description', 'triggerType', 'nodes', 'edges'],
  };

  const response = await executeGeminiInteraction({
    userId: input.userId || 'workflow-builder',
    workspaceId: input.workspaceId,
    agentName: 'Automation Architect',
    operation: 'workflow_generation',
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    systemInstruction:
      'You are the TASKVERSE AI Workflow Architect. Return strictly valid JSON matching the schema. Allowed node types: trigger, schedule, condition, agent, approval, action, notification, delay, end. Allowed triggerType: manual, scheduled, task_created, task_status_changed, task_overdue, project_created, agent_task_completed, human_approval_received, customer_created, customer_followup_due, order_status_changed, social_post_published, campaign_launched, workspace_event. Allowed internal actionKind: create_task, update_task, assign_task, assign_ai_agent, add_task_comment, create_project, update_project, generate_ai_content, request_human_approval, create_notification, send_internal_message, create_social_draft, upsert_customer_record, create_sales_order, update_order_status, create_marketing_campaign, generate_business_report. NEVER use external_email/external_slack/external_webhook/external_payment/external_social_publish unless explicitly asked. Always start with a trigger or schedule node and end with an end node. Put approval nodes before external publishing or campaign spending. No cycles. For condition nodes, emit edges with branch "true" and optionally "false".',
    input: `Design a safe, practical automation workflow for this request:\n"${prompt}"\n\nAvailable workspace AI agents:\n${agentList}`,
    label: 'Prompt-to-workflow generation',
  });

  let parsed: {
    name?: string;
    description?: string;
    triggerType?: string;
    nodes?: Array<Record<string, unknown>>;
    edges?: Array<Record<string, unknown>>;
  };
  try {
    parsed = JSON.parse(response.outputText);
  } catch {
    throw new Error('AI returned malformed workflow JSON. Try refining your prompt or switching to Simulated Demo draft.');
  }

  const rawTrigger = String(parsed.triggerType || 'manual') as TriggerEventType;
  const triggerType: TriggerEventType = VALID_TRIGGER_TYPES.has(rawTrigger) ? rawTrigger : 'manual';

  const nodes: WorkflowNodeRecord[] = (Array.isArray(parsed.nodes) ? parsed.nodes : [])
    .slice(0, 14)
    .map((n, idx) => {
      const rawType = String(n.type || 'notification') as EngineNodeType;
      const type: EngineNodeType = VALID_NODE_TYPES.has(rawType) ? rawType : 'notification';
      const nodeId = String(n.id || `n-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `n-${idx + 1}`;
      const actKind = typeof n.actionKind === 'string' ? n.actionKind : undefined;
      const isExternal = Boolean(actKind && actKind.startsWith('external_'));
      const matchedAgent =
        typeof n.agentId === 'string'
          ? input.availableAgents.find((a) => a.id === n.agentId)
          : input.availableAgents[0];

      return {
        id: nodeId,
        type,
        label: String(n.label || `${type} step`).slice(0, 100),
        description: String(n.description || '').slice(0, 260),
        configSummary:
          type === 'trigger'
            ? `Trigger: ${VALID_TRIGGER_TYPES.has(String(n.triggerType) as TriggerEventType) ? n.triggerType : triggerType}`
            : type === 'action' && actKind
            ? `${isExternal ? 'External (locked)' : 'Internal'}: ${actKind}`
            : type === 'agent'
            ? matchedAgent?.role || String(n.agentRole || 'AI Agent')
            : type === 'approval'
            ? `Reviewer: ${String(n.reviewerRole || 'Manager')}`
            : type === 'schedule'
            ? 'Schedule (manual fallback)'
            : type === 'condition'
            ? 'priority equals High'
            : type === 'notification'
            ? 'In-app notification'
            : 'Logged',
        triggerType:
          type === 'trigger'
            ? VALID_TRIGGER_TYPES.has(String(n.triggerType) as TriggerEventType)
              ? (String(n.triggerType) as TriggerEventType)
              : triggerType
            : undefined,
        scheduleFrequency: type === 'schedule' ? 'daily' : undefined,
        scheduleTime: type === 'schedule' ? '09:00' : undefined,
        scheduleTimezone: type === 'schedule' ? 'UTC' : undefined,
        actionKind: type === 'action' && actKind ? (actKind as InternalActionType | ExternalActionType) : undefined,
        externalAction: isExternal,
        agentId: type === 'agent' ? matchedAgent?.id : undefined,
        agentName: type === 'agent' ? matchedAgent?.name : undefined,
        agentRole: type === 'agent' ? matchedAgent?.role || String(n.agentRole || 'Specialist Agent') : undefined,
        taskInstructions: type === 'agent' ? String(n.taskInstructions || prompt).slice(0, 800) : undefined,
        outputFormat: type === 'agent' ? 'bullet_summary' : undefined,
        outputDestination: type === 'agent' ? 'execution_log' : undefined,
        timeoutSeconds: type === 'agent' ? 35 : undefined,
        conditionCombinator: type === 'condition' ? 'AND' : undefined,
        conditions:
          type === 'condition'
            ? [{ id: `c-${Date.now()}-${idx}`, field: 'priority', operator: 'equals', value: 'High' }]
            : undefined,
        requiresApproval: type === 'approval',
        reviewerRole:
          type === 'approval' && ['Owner', 'Admin', 'Manager', 'Reviewer'].includes(String(n.reviewerRole))
            ? (String(n.reviewerRole) as 'Owner' | 'Admin' | 'Manager' | 'Reviewer')
            : type === 'approval'
            ? 'Manager'
            : undefined,
        approvalDeadlineHours: type === 'approval' ? 24 : undefined,
        notificationTitle: type === 'notification' ? String(n.notificationTitle || 'Workflow notification').slice(0, 120) : undefined,
        notificationBody: type === 'notification' ? String(n.notificationBody || '{{payload.title}}').slice(0, 300) : undefined,
      };
    });

  const validIds = new Set(nodes.map((n) => n.id));
  const edges: WorkflowEdgeRecord[] = (Array.isArray(parsed.edges) ? parsed.edges : [])
    .filter((e) => validIds.has(String(e.from)) && validIds.has(String(e.to)) && e.from !== e.to)
    .map((e, idx) => {
      const br = e.branch === 'true' || e.branch === 'false' || e.branch === 'default' ? e.branch : undefined;
      return {
        id: `e-gen-${idx + 1}`,
        from: String(e.from),
        to: String(e.to),
        branch: br,
        label: typeof e.label === 'string' ? e.label.slice(0, 40) : br === 'true' ? 'True' : br === 'false' ? 'False' : undefined,
      };
    });

  const built = {
    name: String(parsed.name || prompt.slice(0, 56)).slice(0, 100),
    description: String(parsed.description || `AI-generated workflow draft from: "${prompt.slice(0, 120)}"`).slice(0, 320),
    triggerType,
    nodes,
    edges,
  };
  const validation = validateWorkflowGraph(built);

  return {
    draft: {
      id: `new-gen-${Date.now()}`,
      workspaceId: input.workspaceId,
      name: built.name,
      description: built.description,
      status: 'Draft',
      triggerType,
      maxRetries: 2,
      timeoutSeconds: 30,
      executionMode: 'live',
      nodes,
      edges,
      updatedAt: new Date().toISOString(),
    },
    validation,
    isSimulated: false,
    provider: 'gemini',
    model: response.model,
  };
}
