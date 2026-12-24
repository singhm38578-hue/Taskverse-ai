import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  type ExecutionStepRecord,
  type WorkflowApprovalRecord,
  type WorkflowExecutionRecord,
  type WorkflowNodeRecord,
  type WorkflowRecord,
  executeWorkflowRun,
  getWorkspaceWorkflowState,
  retryFailedExecution,
  saveWorkflowRecord,
  validateWorkflowGraph,
} from './workflowEngine.ts';
import { executeAgentTask, getProviderStatus } from './aiEngine.ts';

export type FailureErrorCategory =
  | 'ai_provider_unavailable'
  | 'api_request_failure'
  | 'authentication_failure'
  | 'execution_timeout'
  | 'invalid_workflow_config'
  | 'missing_input_data'
  | 'condition_evaluation_error'
  | 'permission_denied'
  | 'duplicate_execution'
  | 'dependency_unavailable'
  | 'approval_timeout'
  | 'scheduler_failure'
  | 'external_connector_blocked'
  | 'unknown_error';

export type DoctorRiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';
export type DoctorConfidence = 'Low' | 'Medium' | 'High';

export interface WorkflowFailureRecord {
  id: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  executionId: string;
  failedNodeId: string;
  failedNodeLabel: string;
  failedNodeType: string;
  errorCategory: FailureErrorCategory;
  errorDetails: string;
  isIrreversible: boolean;
  safeAutoRetryEligible: boolean;
  recoveryStatus: 'Detected' | 'Diagnosed' | 'Repair Proposed' | 'Recovering' | 'Recovered' | 'Unresolved' | 'Blocked';
  timestamp: string;
}

export interface WorkflowDiagnosticRecord {
  id: string;
  failureId: string;
  workspaceId: string;
  workflowId: string;
  executionId: string;
  engine: 'rule_based' | 'ai_assisted';
  problemSummary: string;
  probableRootCause: string;
  evidence: string[];
  confidence: DoctorConfidence;
  suggestedSolution: string;
  riskLevel: DoctorRiskLevel;
  verifiedCause: boolean;
  createdAt: string;
}

export type RepairPatchType =
  | 'increase_timeout'
  | 'fix_condition_operator'
  | 'add_missing_input_default'
  | 'switch_to_simulated_mode'
  | 'disable_blocked_external_node'
  | 'review_permissions_manual'
  | 'configure_provider_manual'
  | 'safe_retry_only';

export interface RepairSuggestionRecord {
  id: string;
  failureId: string;
  diagnosticId: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  nodeId?: string;
  title: string;
  description: string;
  patchType: RepairPatchType;
  canAutoApplyPatch: boolean;
  safeAutoRetry: boolean;
  riskLevel: DoctorRiskLevel;
  beforeSnapshot: string;
  afterSnapshot: string;
  patchPayload: Record<string, unknown>;
  status: 'Proposed' | 'Awaiting Approval' | 'Approved & Applied' | 'Rejected' | 'Rolled Back' | 'Manual Action Only';
  createdAt: string;
}

export interface RepairApprovalRecord {
  id: string;
  suggestionId: string;
  failureId: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  title: string;
  riskLevel: DoctorRiskLevel;
  beforeSnapshot: string;
  afterSnapshot: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Rolled Back';
  requestedBy: string;
  decidedBy?: string;
  decidedRole?: string;
  comment?: string;
  validationPassed?: boolean;
  validationSummary?: string;
  testRunStatus?: string;
  rollbackAvailable: boolean;
  previousWorkflowVersion?: number;
  requestedAt: string;
  decidedAt?: string;
}

export interface RecoveryAttemptRecord {
  id: string;
  workspaceId: string;
  failureId?: string;
  workflowId: string;
  workflowName: string;
  executionId: string;
  recoveryType: 'safe_auto_retry' | 'manual_retry' | 'approved_patch_test' | 'rollback';
  attemptNumber: number;
  maxRetries: number;
  backoffMs: number;
  status: 'Started' | 'Succeeded' | 'Failed' | 'Blocked' | 'Cancelled';
  message: string;
  actorName: string;
  startedAt: string;
  completedAt?: string;
}

export type IncidentStatus =
  | 'Open'
  | 'Investigating'
  | 'Awaiting Approval'
  | 'Recovering'
  | 'Resolved'
  | 'Closed';

export interface IncidentHistoryEntry {
  actor: string;
  role: string;
  action: string;
  note: string;
  timestamp: string;
}

export interface IncidentRecord {
  id: string;
  workspaceId: string;
  title: string;
  severity: DoctorRiskLevel;
  status: IncidentStatus;
  affectedWorkflowIds: string[];
  affectedWorkflowNames: string[];
  failureId?: string;
  assignedReviewer?: string;
  diagnosis: string;
  resolutionNotes: string;
  history: IncidentHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface FailureRiskWarning {
  id: string;
  workflowId: string;
  workflowName: string;
  pattern:
    | 'repeated_node_failures'
    | 'increasing_duration'
    | 'repeated_provider_errors'
    | 'frequent_timeouts'
    | 'recurring_missing_inputs';
  severity: 'Low' | 'Medium' | 'High';
  summary: string;
  evidenceCount: number;
  disclaimer: string;
}

export interface WorkflowHealthRecord {
  workspaceId: string;
  totalWorkflowsMonitored: number;
  totalExecutions: number;
  successfulExecutions: number;
  failedExecutions: number;
  recoveryAttempts: number;
  recoverySuccessCount: number;
  recoverySuccessRate: number | null;
  repeatedFailures: number;
  pendingRepairs: number;
  openIncidents: number;
  systemHealthStatus: 'Not enough data' | 'Healthy' | 'Degraded' | 'Critical';
  warnings: FailureRiskWarning[];
  computedAt: string;
}

export interface MonitoringSettings {
  workspaceId: string;
  autoDetectEnabled: boolean;
  safeAutoRetryEnabled: boolean;
  maxAutoRetries: number;
  baseBackoffMs: number;
  maxDiagnosticsPerHour: number;
  diagnosticsUsedThisHour: number;
  aiAssistedDiagnosticsAllowed: boolean;
  notifyOnCriticalFailure: boolean;
  notifyOnRepeatedFailures: boolean;
  notifyOnRepairApproval: boolean;
  notifyOnRecoveryOutcome: boolean;
  updatedAt: string;
}

export interface DoctorNotificationEvent {
  id: string;
  workspaceId: string;
  kind: 'critical_failure' | 'repeated_failure' | 'repair_approval_needed' | 'recovery_succeeded' | 'recovery_failed';
  title: string;
  detail: string;
  timestamp: string;
}

export interface DoctorAuditEvent {
  id: string;
  workspaceId: string;
  actor: string;
  actorRole: string;
  action: string;
  outcome: 'Allowed' | 'Blocked' | 'Recorded';
  detail: string;
  timestamp: string;
}

interface WorkflowSnapshot {
  id: string;
  workspaceId: string;
  workflowId: string;
  approvalId: string;
  savedVersion: number;
  snapshot: WorkflowRecord;
  createdAt: string;
}

interface DoctorStore {
  workflow_failures: WorkflowFailureRecord[];
  workflow_diagnostics: WorkflowDiagnosticRecord[];
  repair_suggestions: RepairSuggestionRecord[];
  repair_approvals: RepairApprovalRecord[];
  recovery_attempts: RecoveryAttemptRecord[];
  incidents: IncidentRecord[];
  monitoring_settings: MonitoringSettings[];
  doctor_notifications: DoctorNotificationEvent[];
  doctor_audit_log: DoctorAuditEvent[];
  workflow_snapshots: WorkflowSnapshot[];
  diagnostic_timestamps: Record<string, number[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'doctor-store.json');

const NON_RETRYABLE_CATEGORIES = new Set<FailureErrorCategory>([
  'external_connector_blocked',
  'authentication_failure',
  'permission_denied',
  'invalid_workflow_config',
  'condition_evaluation_error',
  'missing_input_data',
  'duplicate_execution',
  'approval_timeout',
]);

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function emptyStore(): DoctorStore {
  return {
    workflow_failures: [],
    workflow_diagnostics: [],
    repair_suggestions: [],
    repair_approvals: [],
    recovery_attempts: [],
    incidents: [],
    monitoring_settings: [],
    doctor_notifications: [],
    doctor_audit_log: [],
    workflow_snapshots: [],
    diagnostic_timestamps: {},
  };
}

let store: DoctorStore = loadStore();

function loadStore(): DoctorStore {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(STORE_PATH)) return emptyStore();
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DoctorStore>;
    return { ...emptyStore(), ...parsed };
  } catch {
    return emptyStore();
  }
}

function persistStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // non-fatal disk fallback; keep in-memory state consistent
  }
}

function appendAudit(
  workspaceId: string,
  actor: string,
  actorRole: string,
  action: string,
  outcome: 'Allowed' | 'Blocked' | 'Recorded',
  detail: string
): void {
  store.doctor_audit_log.unshift({
    id: makeId('daud'),
    workspaceId,
    actor,
    actorRole,
    action,
    outcome,
    detail,
    timestamp: new Date().toISOString(),
  });
  store.doctor_audit_log = store.doctor_audit_log.slice(0, 300);
}

function appendNotification(
  workspaceId: string,
  kind: DoctorNotificationEvent['kind'],
  title: string,
  detail: string
): void {
  const settings = getOrCreateSettings(workspaceId);
  if (kind === 'critical_failure' && !settings.notifyOnCriticalFailure) return;
  if (kind === 'repeated_failure' && !settings.notifyOnRepeatedFailures) return;
  if (kind === 'repair_approval_needed' && !settings.notifyOnRepairApproval) return;
  if ((kind === 'recovery_succeeded' || kind === 'recovery_failed') && !settings.notifyOnRecoveryOutcome) return;

  store.doctor_notifications.unshift({
    id: makeId('dntf'),
    workspaceId,
    kind,
    title,
    detail,
    timestamp: new Date().toISOString(),
  });
  store.doctor_notifications = store.doctor_notifications.slice(0, 150);
}

function countRecentDiagnostics(workspaceId: string): number {
  const cutoff = Date.now() - 3600000;
  const list = (store.diagnostic_timestamps[workspaceId] || []).filter((ts) => ts >= cutoff);
  store.diagnostic_timestamps[workspaceId] = list;
  return list.length;
}

export function getOrCreateSettings(workspaceId: string): MonitoringSettings {
  let found = store.monitoring_settings.find((s) => s.workspaceId === workspaceId);
  if (!found) {
    found = {
      workspaceId,
      autoDetectEnabled: true,
      safeAutoRetryEnabled: false,
      maxAutoRetries: 2,
      baseBackoffMs: 1500,
      maxDiagnosticsPerHour: 30,
      diagnosticsUsedThisHour: 0,
      aiAssistedDiagnosticsAllowed: true,
      notifyOnCriticalFailure: true,
      notifyOnRepeatedFailures: true,
      notifyOnRepairApproval: true,
      notifyOnRecoveryOutcome: true,
      updatedAt: new Date().toISOString(),
    };
    store.monitoring_settings.push(found);
    persistStore();
  }
  found.diagnosticsUsedThisHour = countRecentDiagnostics(workspaceId);
  return found;
}

export function updateMonitoringSettings(
  workspaceId: string,
  patch: Partial<MonitoringSettings>,
  actorName: string,
  actorRole: string
): MonitoringSettings {
  const s = getOrCreateSettings(workspaceId);
  if (typeof patch.autoDetectEnabled === 'boolean') s.autoDetectEnabled = patch.autoDetectEnabled;
  if (typeof patch.safeAutoRetryEnabled === 'boolean') s.safeAutoRetryEnabled = patch.safeAutoRetryEnabled;
  if (typeof patch.maxAutoRetries === 'number') s.maxAutoRetries = Math.max(0, Math.min(3, Math.round(patch.maxAutoRetries)));
  if (typeof patch.baseBackoffMs === 'number') s.baseBackoffMs = Math.max(250, Math.min(15000, Math.round(patch.baseBackoffMs)));
  if (typeof patch.maxDiagnosticsPerHour === 'number') s.maxDiagnosticsPerHour = Math.max(5, Math.min(100, Math.round(patch.maxDiagnosticsPerHour)));
  if (typeof patch.aiAssistedDiagnosticsAllowed === 'boolean') s.aiAssistedDiagnosticsAllowed = patch.aiAssistedDiagnosticsAllowed;
  if (typeof patch.notifyOnCriticalFailure === 'boolean') s.notifyOnCriticalFailure = patch.notifyOnCriticalFailure;
  if (typeof patch.notifyOnRepeatedFailures === 'boolean') s.notifyOnRepeatedFailures = patch.notifyOnRepeatedFailures;
  if (typeof patch.notifyOnRepairApproval === 'boolean') s.notifyOnRepairApproval = patch.notifyOnRepairApproval;
  if (typeof patch.notifyOnRecoveryOutcome === 'boolean') s.notifyOnRecoveryOutcome = patch.notifyOnRecoveryOutcome;
  s.updatedAt = new Date().toISOString();
  appendAudit(workspaceId, actorName, actorRole, 'Updated monitoring settings', 'Allowed', `Safe auto-retry: ${s.safeAutoRetryEnabled}, max retries: ${s.maxAutoRetries}`);
  persistStore();
  return s;
}

export function classifyFailureError(rawMessage: string, node?: WorkflowNodeRecord): FailureErrorCategory {
  const msg = (rawMessage || '').toLowerCase();
  if (msg.includes('external connector') || msg.includes('external action') || node?.externalAction) {
    return 'external_connector_blocked';
  }
  if (msg.includes('gemini_api_key') || msg.includes('provider unavailable') || msg.includes('not configured') || msg.includes('503')) {
    return 'ai_provider_unavailable';
  }
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('aborted')) {
    return 'execution_timeout';
  }
  if (msg.includes('unauthorized') || msg.includes('401') || msg.includes('invalid api key') || msg.includes('auth')) {
    return 'authentication_failure';
  }
  if (msg.includes('forbidden') || msg.includes('403') || msg.includes('permission') || msg.includes('not authorized')) {
    return 'permission_denied';
  }
  if (msg.includes('duplicate') || msg.includes('409') || msg.includes('idempotency')) {
    return 'duplicate_execution';
  }
  if (msg.includes('approval') && (msg.includes('deadline') || msg.includes('expired') || msg.includes('timeout'))) {
    return 'approval_timeout';
  }
  if (msg.includes('condition') || msg.includes('operator')) {
    return 'condition_evaluation_error';
  }
  if (msg.includes('missing') && (msg.includes('field') || msg.includes('input') || msg.includes('variable') || msg.includes('required'))) {
    return 'missing_input_data';
  }
  if (msg.includes('invalid') && (msg.includes('graph') || msg.includes('config') || msg.includes('workflow') || msg.includes('cycle'))) {
    return 'invalid_workflow_config';
  }
  if (msg.includes('dependency') || msg.includes('upstream')) {
    return 'dependency_unavailable';
  }
  if (msg.includes('schedule') || msg.includes('cron') || msg.includes('timezone')) {
    return 'scheduler_failure';
  }
  if (msg.includes('rate limit') || msg.includes('429') || msg.includes('network') || msg.includes('fetch') || msg.includes('api') || msg.includes('500')) {
    return 'api_request_failure';
  }
  return 'unknown_error';
}

function isNodeIrreversible(node?: WorkflowNodeRecord, category?: FailureErrorCategory): boolean {
  if (!node) return false;
  if (node.actionPayload?.irreversible) return true;
  if (node.externalAction) return true;
  if (category === 'external_connector_blocked') return true;
  if (node.actionKind && ['external_email', 'external_slack', 'external_webhook', 'external_payment'].includes(node.actionKind)) {
    return true;
  }
  return false;
}

export function scanWorkspaceFailures(workspaceId: string): {
  newlyDetected: WorkflowFailureRecord[];
  totalFailures: number;
} {
  const wfState = getWorkspaceWorkflowState(workspaceId);
  const workflowsById = new Map(wfState.workflows.map((w) => [w.id, w]));
  const newlyDetected: WorkflowFailureRecord[] = [];
  const now = Date.now();

  // 1. Scan real failed/blocked workflow executions
  for (const exec of wfState.workflow_executions) {
    if (exec.status !== 'Failed' && exec.status !== 'Blocked') continue;
    const exists = store.workflow_failures.some((f) => f.executionId === exec.id && f.workspaceId === workspaceId);
    if (exists) continue;

    const wf = workflowsById.get(exec.workflowId);
    const failedStep: ExecutionStepRecord | undefined =
      wfState.workflow_execution_steps.find(
        (s) => s.executionId === exec.id && (s.status === 'Failed' || s.status === 'Blocked')
      ) ||
      wfState.workflow_execution_steps.find((s) => s.executionId === exec.id && s.nodeId === exec.failedNodeId);

    const node = wf?.nodes.find((n) => n.id === (failedStep?.nodeId || exec.failedNodeId));
    const errText = failedStep?.errorMessage || exec.errorMessage || 'Workflow execution failed without a detailed error message.';
    const category = classifyFailureError(errText, node);
    const irreversible = isNodeIrreversible(node, category);
    const safeAutoRetryEligible = !irreversible && !NON_RETRYABLE_CATEGORIES.has(category);

    const record: WorkflowFailureRecord = {
      id: makeId('wfl'),
      workspaceId,
      workflowId: exec.workflowId,
      workflowName: exec.workflowName,
      executionId: exec.id,
      failedNodeId: failedStep?.nodeId || exec.failedNodeId || 'unknown-node',
      failedNodeLabel: failedStep?.nodeLabel || node?.label || 'Unknown Step',
      failedNodeType: failedStep?.nodeType || node?.type || 'system',
      errorCategory: category,
      errorDetails: errText,
      isIrreversible: irreversible,
      safeAutoRetryEligible,
      recoveryStatus: category === 'external_connector_blocked' ? 'Blocked' : 'Detected',
      timestamp: exec.completedAt || exec.startedAt,
    };
    store.workflow_failures.unshift(record);
    newlyDetected.push(record);

    if (irreversible || category === 'authentication_failure' || category === 'permission_denied') {
      appendNotification(
        workspaceId,
        'critical_failure',
        `Critical failure in "${exec.workflowName}"`,
        `Node "${record.failedNodeLabel}" halted (${category}): ${errText.slice(0, 140)}`
      );
    }

    const priorSameNode = store.workflow_failures.filter(
      (f) => f.workspaceId === workspaceId && f.workflowId === exec.workflowId && f.failedNodeId === record.failedNodeId
    );
    if (priorSameNode.length >= 2) {
      appendNotification(
        workspaceId,
        'repeated_failure',
        `Repeated failure detected: ${record.failedNodeLabel}`,
        `"${exec.workflowName}" failed ${priorSameNode.length} times at this node.`
      );
    }
  }

  // 2. Scan real overdue human approval nodes (approval_timeout)
  for (const ap of wfState.workflow_approvals as WorkflowApprovalRecord[]) {
    if (ap.status !== 'Pending') continue;
    const deadlineMs = new Date(ap.deadlineAt).getTime();
    if (!Number.isFinite(deadlineMs) || deadlineMs > now) continue;
    const syntheticExecKey = `${ap.executionId}:approval-timeout:${ap.id}`;
    if (store.workflow_failures.some((f) => f.executionId === syntheticExecKey && f.workspaceId === workspaceId)) continue;

    const record: WorkflowFailureRecord = {
      id: makeId('wfl'),
      workspaceId,
      workflowId: ap.workflowId,
      workflowName: ap.workflowName,
      executionId: syntheticExecKey,
      failedNodeId: ap.nodeId,
      failedNodeLabel: ap.nodeLabel,
      failedNodeType: 'approval',
      errorCategory: 'approval_timeout',
      errorDetails: `Human approval deadline (${ap.deadlineAt}) passed without reviewer action for role ${ap.reviewerRole}.`,
      isIrreversible: false,
      safeAutoRetryEligible: false,
      recoveryStatus: 'Detected',
      timestamp: new Date().toISOString(),
    };
    store.workflow_failures.unshift(record);
    newlyDetected.push(record);
    appendNotification(
      workspaceId,
      'critical_failure',
      `Approval timeout: ${ap.workflowName}`,
      `Reviewer role ${ap.reviewerRole} missed deadline on "${ap.nodeLabel}".`
    );
  }

  if (newlyDetected.length > 0) {
    appendAudit(
      workspaceId,
      'Workflow Doctor',
      'System',
      'Failure scan detected issues',
      'Recorded',
      `Detected ${newlyDetected.length} new failure record(s) from real execution history.`
    );
    persistStore();
  }

  return {
    newlyDetected,
    totalFailures: store.workflow_failures.filter((f) => f.workspaceId === workspaceId).length,
  };
}

function buildRuleBasedDiagnosis(
  failure: WorkflowFailureRecord,
  workflow: WorkflowRecord | undefined,
  execution: WorkflowExecutionRecord | undefined,
  relatedFailuresCount: number
): Omit<WorkflowDiagnosticRecord, 'id' | 'createdAt'> {
  const aiStatus = getProviderStatus();
  const baseEvidence: string[] = [
    `Failure category classified as "${failure.errorCategory}" from execution error text.`,
    `Failed node: "${failure.failedNodeLabel}" (${failure.failedNodeType}).`,
  ];
  if (execution) {
    baseEvidence.push(`Execution mode: ${execution.executionMode}, duration: ${execution.durationMs}ms, retries used: ${execution.retryCount}/${execution.maxRetries}.`);
  }
  if (relatedFailuresCount > 1) {
    baseEvidence.push(`This workflow node has ${relatedFailuresCount} recorded failure(s) in workspace history.`);
  }

  let summary = `Workflow "${failure.workflowName}" stopped at "${failure.failedNodeLabel}".`;
  let cause = 'Unverified runtime error — inspect raw step logs before modifying the workflow.';
  let solution = 'Review the failed step error snapshot and fix the root issue manually, then test with a controlled run.';
  let risk: DoctorRiskLevel = 'Medium';
  let confidence: DoctorConfidence = 'Low';
  let verified = false;

  switch (failure.errorCategory) {
    case 'external_connector_blocked':
      summary = `External action node "${failure.failedNodeLabel}" was blocked because no live connector is configured.`;
      cause = 'The workflow targets an external integration (email, Slack, webhook, or payment) that is not connected in this environment.';
      solution = 'Disable or replace the external node with an internal notification/task action, or configure and verify the connector before re-enabling.';
      risk = 'High';
      confidence = 'High';
      verified = true;
      baseEvidence.push('External connector guard refused execution to prevent simulated/fake sends.');
      break;
    case 'ai_provider_unavailable':
      summary = `AI provider was unavailable when executing "${failure.failedNodeLabel}".`;
      cause = aiStatus.configured
        ? 'Live AI provider temporarily returned unavailable or overloaded status (possible transient outage).'
        : 'GEMINI_API_KEY is not configured in the server environment.';
      solution = aiStatus.configured
        ? 'Wait briefly and perform a safe retry, or switch this workflow temporarily to clearly labeled Simulated Mode for testing.'
        : 'Ask an Owner to configure GEMINI_API_KEY on the server, or explicitly switch the workflow execution mode to Simulated Mode.';
      risk = 'Medium';
      confidence = 'High';
      verified = !aiStatus.configured;
      baseEvidence.push(`Server AI provider configured: ${aiStatus.configured} (${aiStatus.model}).`);
      break;
    case 'execution_timeout':
      summary = `Node "${failure.failedNodeLabel}" exceeded its configured execution timeout.`;
      cause = 'Upstream processing or AI response latency likely surpassed the node/workflow timeout limit.';
      solution = 'Propose increasing timeoutSeconds for the affected node/workflow and re-test sequentially.';
      risk = 'Low';
      confidence = 'Medium';
      baseEvidence.push(`Current workflow timeoutSeconds: ${workflow?.timeoutSeconds ?? 'unknown'}.`);
      break;
    case 'condition_evaluation_error':
      summary = `Condition node "${failure.failedNodeLabel}" failed to evaluate its rule set.`;
      cause = 'One or more condition rules may reference an empty field name, unsupported operator, or malformed comparison value.';
      solution = 'Inspect the condition rules and propose updating the operator/field mapping to a valid Phase 4 operator.';
      risk = 'Low';
      confidence = 'Medium';
      break;
    case 'missing_input_data':
      summary = `Required input field appears to be missing for "${failure.failedNodeLabel}".`;
      cause = 'The trigger payload or previous step output did not supply an expected variable.';
      solution = 'Add a safe default value in the node instructions/payload or verify the upstream trigger payload schema.';
      risk = 'Low';
      confidence = 'Medium';
      break;
    case 'permission_denied':
    case 'authentication_failure':
      summary = `Authorization or authentication failed at "${failure.failedNodeLabel}".`;
      cause = 'The actor role or service credential lacks permission to run the requested action.';
      solution = 'Have a workspace Owner/Admin review RBAC role assignments or server credentials. Do not auto-retry.';
      risk = 'Critical';
      confidence = 'High';
      break;
    case 'duplicate_execution':
      summary = `Duplicate execution attempt was blocked by idempotency protection.`;
      cause = 'An execution or trigger event with the same idempotency key was already processed or is currently running.';
      solution = 'Confirm the previous run completed safely before issuing a new execution with a fresh event.';
      risk = 'Low';
      confidence = 'High';
      verified = true;
      break;
    case 'approval_timeout':
      summary = `Human approval node "${failure.failedNodeLabel}" passed its configured deadline.`;
      cause = 'Assigned reviewer role has not approved, rejected, or requested changes before the deadline.';
      solution = 'Escalate to an authorized Owner/Admin/Manager in the Workflow Dashboard Approvals tab.';
      risk = 'High';
      confidence = 'High';
      verified = true;
      break;
    case 'api_request_failure':
      summary = `Upstream API call failed at "${failure.failedNodeLabel}".`;
      cause = 'Probable transient network error, rate limit (429), or upstream 5xx response.';
      solution = 'If the node is marked safe and non-irreversible, run a controlled retry with exponential backoff.';
      risk = failure.isIrreversible ? 'High' : 'Medium';
      confidence = 'Medium';
      break;
    case 'invalid_workflow_config':
      summary = `Workflow "${failure.workflowName}" has a structural or configuration validation error.`;
      cause = 'Graph validation detected missing triggers, orphaned nodes, or a cycle.';
      solution = 'Open the workflow in Automation Studio, resolve all validation issues, and save a new version.';
      risk = 'Medium';
      confidence = 'High';
      break;
    case 'scheduler_failure':
      summary = `Schedule configuration error on "${failure.workflowName}".`;
      cause = 'Timezone/frequency settings or manual trigger fallback may be misconfigured (no background cron daemon is active).';
      solution = 'Verify the schedule timezone and timeOfDay in Workflow Dashboard, then run manually if required.';
      risk = 'Low';
      confidence = 'Medium';
      break;
    case 'dependency_unavailable':
      summary = `Required upstream step or dependency was unavailable for "${failure.failedNodeLabel}".`;
      cause = 'An upstream node failed, was skipped, or returned no data.';
      solution = 'Resolve the upstream failure first before retrying this node.';
      risk = 'Medium';
      confidence = 'Medium';
      break;
    default:
      break;
  }

  return {
    failureId: failure.id,
    workspaceId: failure.workspaceId,
    workflowId: failure.workflowId,
    executionId: failure.executionId,
    engine: 'rule_based',
    problemSummary: summary,
    probableRootCause: cause,
    evidence: baseEvidence,
    confidence,
    suggestedSolution: solution,
    riskLevel: risk,
    verifiedCause: verified,
  };
}

function buildRepairSuggestion(
  failure: WorkflowFailureRecord,
  diag: WorkflowDiagnosticRecord,
  workflow: WorkflowRecord | undefined
): Omit<RepairSuggestionRecord, 'id' | 'createdAt'> {
  const node = workflow?.nodes.find((n) => n.id === failure.failedNodeId);

  if (failure.errorCategory === 'execution_timeout' && workflow) {
    const oldTimeout = workflow.timeoutSeconds || 30;
    const newTimeout = Math.min(90, Math.max(oldTimeout + 20, 45));
    return {
      failureId: failure.id,
      diagnosticId: diag.id,
      workspaceId: failure.workspaceId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      nodeId: node?.id,
      title: `Increase timeout (${oldTimeout}s → ${newTimeout}s)`,
      description: `Raises workflow timeout from ${oldTimeout}s to ${newTimeout}s so slow nodes have extra headroom without removing safeguards.`,
      patchType: 'increase_timeout',
      canAutoApplyPatch: true,
      safeAutoRetry: !failure.isIrreversible,
      riskLevel: 'Low',
      beforeSnapshot: JSON.stringify({ workflowTimeoutSeconds: oldTimeout, nodeTimeoutSeconds: node?.timeoutSeconds ?? oldTimeout }, null, 2),
      afterSnapshot: JSON.stringify({ workflowTimeoutSeconds: newTimeout, nodeTimeoutSeconds: newTimeout }, null, 2),
      patchPayload: { timeoutSeconds: newTimeout, nodeId: node?.id },
      status: 'Proposed',
    };
  }

  if (failure.errorCategory === 'external_connector_blocked' && workflow && node) {
    return {
      failureId: failure.id,
      diagnosticId: diag.id,
      workspaceId: failure.workspaceId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      nodeId: node.id,
      title: `Replace blocked "${node.label}" with internal notification`,
      description: `Converts the unconfigured external action node into a real in-app notification so the workflow no longer fails on missing credentials. Requires Owner/Admin approval.`,
      patchType: 'disable_blocked_external_node',
      canAutoApplyPatch: true,
      safeAutoRetry: false,
      riskLevel: 'High',
      beforeSnapshot: JSON.stringify({ id: node.id, type: node.type, actionKind: node.actionKind, externalAction: true }, null, 2),
      afterSnapshot: JSON.stringify({ id: node.id, type: 'notification', notificationTitle: `[Review Required] ${node.label}`, externalAction: false }, null, 2),
      patchPayload: { nodeId: node.id },
      status: 'Proposed',
    };
  }

  if (failure.errorCategory === 'ai_provider_unavailable' && workflow && workflow.executionMode === 'live') {
    return {
      failureId: failure.id,
      diagnosticId: diag.id,
      workspaceId: failure.workspaceId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      nodeId: node?.id,
      title: 'Switch workflow to clearly labeled Simulated Mode',
      description: 'Changes executionMode from live to demo_simulated so non-critical workflows can be verified without calling an unavailable provider.',
      patchType: 'switch_to_simulated_mode',
      canAutoApplyPatch: true,
      safeAutoRetry: true,
      riskLevel: 'Medium',
      beforeSnapshot: JSON.stringify({ executionMode: 'live' }, null, 2),
      afterSnapshot: JSON.stringify({ executionMode: 'demo_simulated' }, null, 2),
      patchPayload: { executionMode: 'demo_simulated' },
      status: 'Proposed',
    };
  }

  if (failure.errorCategory === 'condition_evaluation_error' && workflow && node) {
    const oldConds = node.conditions || [];
    const fixedConds = oldConds.map((c) => ({
      ...c,
      field: c.field?.trim() || 'priority',
      operator: ['equals', 'not_equals', 'contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty'].includes(c.operator)
        ? c.operator
        : 'equals',
      value: c.value ?? '',
    }));
    return {
      failureId: failure.id,
      diagnosticId: diag.id,
      workspaceId: failure.workspaceId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      nodeId: node.id,
      title: 'Normalize condition rule fields & operators',
      description: 'Repairs invalid or blank condition fields/operators to valid Phase 4 condition definitions.',
      patchType: 'fix_condition_operator',
      canAutoApplyPatch: true,
      safeAutoRetry: true,
      riskLevel: 'Low',
      beforeSnapshot: JSON.stringify({ conditions: oldConds }, null, 2),
      afterSnapshot: JSON.stringify({ conditions: fixedConds }, null, 2),
      patchPayload: { nodeId: node.id, conditions: fixedConds },
      status: 'Proposed',
    };
  }

  if (failure.errorCategory === 'missing_input_data' && workflow && node) {
    const oldInstr = node.taskInstructions || '';
    const updatedInstr = `${oldInstr ? oldInstr + '\n' : ''}If any input variable is missing, explicitly state "missing_input" and proceed with safe summary only.`;
    return {
      failureId: failure.id,
      diagnosticId: diag.id,
      workspaceId: failure.workspaceId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      nodeId: node.id,
      title: 'Add safe fallback instructions for missing input',
      description: 'Updates node instructions to handle absent trigger variables safely without crashing.',
      patchType: 'add_missing_input_default',
      canAutoApplyPatch: true,
      safeAutoRetry: true,
      riskLevel: 'Low',
      beforeSnapshot: JSON.stringify({ taskInstructions: oldInstr || '(empty)' }, null, 2),
      afterSnapshot: JSON.stringify({ taskInstructions: updatedInstr }, null, 2),
      patchPayload: { nodeId: node.id, taskInstructions: updatedInstr },
      status: 'Proposed',
    };
  }

  if (failure.errorCategory === 'permission_denied' || failure.errorCategory === 'authentication_failure') {
    return {
      failureId: failure.id,
      diagnosticId: diag.id,
      workspaceId: failure.workspaceId,
      workflowId: failure.workflowId,
      workflowName: failure.workflowName,
      nodeId: node?.id,
      title: 'Manual RBAC & credential review required',
      description: 'Automatic repair and retry are disabled for authorization/authentication failures.',
      patchType: 'review_permissions_manual',
      canAutoApplyPatch: false,
      safeAutoRetry: false,
      riskLevel: 'Critical',
      beforeSnapshot: 'Current access policy / role',
      afterSnapshot: 'Manual admin review required (no auto-change)',
      patchPayload: {},
      status: 'Manual Action Only',
    };
  }

  return {
    failureId: failure.id,
    diagnosticId: diag.id,
    workspaceId: failure.workspaceId,
    workflowId: failure.workflowId,
    workflowName: failure.workflowName,
    nodeId: node?.id,
    title: failure.safeAutoRetryEligible ? 'Safe controlled retry' : 'Manual investigation required',
    description: failure.safeAutoRetryEligible
      ? 'No workflow graph mutation recommended; run a single controlled retry with backoff.'
      : 'This failure cannot be safely auto-repaired or retried. Inspect logs and repair manually in Automation Studio.',
    patchType: failure.safeAutoRetryEligible ? 'safe_retry_only' : 'configure_provider_manual',
    canAutoApplyPatch: false,
    safeAutoRetry: failure.safeAutoRetryEligible,
    riskLevel: failure.isIrreversible ? 'High' : 'Low',
    beforeSnapshot: 'No configuration change proposed',
    afterSnapshot: failure.safeAutoRetryEligible ? 'Retry execution with backoff' : 'Manual fix required',
    patchPayload: {},
    status: failure.safeAutoRetryEligible ? 'Proposed' : 'Manual Action Only',
  };
}

export async function diagnoseFailure(input: {
  failureId: string;
  workspaceId: string;
  useAiAssist?: boolean;
  actorName: string;
  actorRole: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  diagnostic?: WorkflowDiagnosticRecord;
  suggestion?: RepairSuggestionRecord;
}> {
  const failure = store.workflow_failures.find(
    (f) => f.id === input.failureId && f.workspaceId === input.workspaceId
  );
  if (!failure) return { ok: false, statusCode: 404, error: 'Failure record not found.' };

  const settings = getOrCreateSettings(input.workspaceId);
  const used = countRecentDiagnostics(input.workspaceId);
  if (used >= settings.maxDiagnosticsPerHour) {
    appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Diagnostic rate limit reached', 'Blocked', `${used}/${settings.maxDiagnosticsPerHour} diagnostics used this hour.`);
    persistStore();
    return { ok: false, statusCode: 429, error: `Hourly diagnostic cap reached (${settings.maxDiagnosticsPerHour}/hr).` };
  }

  const wfState = getWorkspaceWorkflowState(input.workspaceId);
  const workflow = wfState.workflows.find((w) => w.id === failure.workflowId);
  const execution = wfState.workflow_executions.find((e) => e.id === failure.executionId);
  const relatedCount = store.workflow_failures.filter(
    (f) => f.workspaceId === input.workspaceId && f.workflowId === failure.workflowId && f.failedNodeId === failure.failedNodeId
  ).length;

  let diagBase = buildRuleBasedDiagnosis(failure, workflow, execution, relatedCount);

  if (input.useAiAssist && settings.aiAssistedDiagnosticsAllowed && getProviderStatus().configured) {
    try {
      const aiRes = await executeAgentTask({
        taskId: `diag-${failure.id}`,
        requestId: `diag-${failure.id}-${Date.now()}`,
        workspaceId: input.workspaceId,
        userId: input.actorName || 'workflow-doctor',
        operation: 'workflow_doctor',
        taskTitle: `Diagnose workflow failure: ${failure.workflowName}`,
        taskDescription: `Error category: ${failure.errorCategory}\nNode: ${failure.failedNodeLabel} (${failure.failedNodeType})\nDetails: ${failure.errorDetails}\nProvide a concise plain-English probable cause (do NOT claim unverified cause as confirmed) and one safe recommended fix.`,
        agentName: 'Workflow Doctor',
        agentRole: 'Business Analyst Agent',
        agentInstructions: 'Be factual, concise, and never invent confirmed root causes.',
        agentCapabilities: ['Failure diagnosis'],
        dependencyOutputs: [],
        mode: 'live',
      });
      diagBase = {
        ...diagBase,
        engine: 'ai_assisted',
        probableRootCause: aiRes.outputText.slice(0, 600),
        verifiedCause: false,
      };
    } catch {
      diagBase.evidence.push('AI-assisted diagnosis failed or timed out; fell back cleanly to rule-based diagnosis.');
    }
  } else if (input.useAiAssist && !getProviderStatus().configured) {
    diagBase.evidence.push('AI provider unconfigured; used clearly labeled rule-based diagnostics (₹0 cost).');
  }

  const diagnostic: WorkflowDiagnosticRecord = {
    id: makeId('wdg'),
    ...diagBase,
    createdAt: new Date().toISOString(),
  };
  store.workflow_diagnostics.unshift(diagnostic);
  store.diagnostic_timestamps[input.workspaceId] = [
    ...(store.diagnostic_timestamps[input.workspaceId] || []),
    Date.now(),
  ];

  const suggestionBase = buildRepairSuggestion(failure, diagnostic, workflow);
  const suggestion: RepairSuggestionRecord = {
    id: makeId('wrs'),
    ...suggestionBase,
    createdAt: new Date().toISOString(),
  };
  store.repair_suggestions.unshift(suggestion);

  failure.recoveryStatus = suggestion.canAutoApplyPatch ? 'Repair Proposed' : 'Diagnosed';
  appendAudit(
    input.workspaceId,
    input.actorName,
    input.actorRole,
    `Diagnosed failure: ${failure.failedNodeLabel}`,
    'Recorded',
    `Engine: ${diagnostic.engine}, Risk: ${diagnostic.riskLevel}, Suggestion: ${suggestion.title}`
  );
  persistStore();
  return { ok: true, diagnostic, suggestion };
}

export function requestRepairApproval(input: {
  suggestionId: string;
  workspaceId: string;
  actorName: string;
  actorRole: string;
}): { ok: boolean; statusCode?: number; error?: string; approval?: RepairApprovalRecord } {
  const suggestion = store.repair_suggestions.find(
    (s) => s.id === input.suggestionId && s.workspaceId === input.workspaceId
  );
  if (!suggestion) return { ok: false, statusCode: 404, error: 'Repair suggestion not found.' };
  if (!suggestion.canAutoApplyPatch) {
    return { ok: false, statusCode: 400, error: 'This suggestion requires manual intervention and cannot be submitted as an automated patch.' };
  }
  const existing = store.repair_approvals.find(
    (a) => a.suggestionId === suggestion.id && a.status === 'Pending'
  );
  if (existing) return { ok: false, statusCode: 409, error: 'An approval request is already pending for this repair.' };

  const approval: RepairApprovalRecord = {
    id: makeId('wrap'),
    suggestionId: suggestion.id,
    failureId: suggestion.failureId,
    workspaceId: input.workspaceId,
    workflowId: suggestion.workflowId,
    workflowName: suggestion.workflowName,
    title: suggestion.title,
    riskLevel: suggestion.riskLevel,
    beforeSnapshot: suggestion.beforeSnapshot,
    afterSnapshot: suggestion.afterSnapshot,
    status: 'Pending',
    requestedBy: input.actorName,
    rollbackAvailable: false,
    requestedAt: new Date().toISOString(),
  };
  store.repair_approvals.unshift(approval);
  suggestion.status = 'Awaiting Approval';

  appendNotification(
    input.workspaceId,
    'repair_approval_needed',
    `Repair approval needed: ${suggestion.workflowName}`,
    `${suggestion.title} (Risk: ${suggestion.riskLevel}) awaits Owner/Admin sign-off.`
  );
  appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Requested repair approval', 'Recorded', suggestion.title);
  persistStore();
  return { ok: true, approval };
}

export async function decideRepairApproval(input: {
  approvalId: string;
  workspaceId: string;
  decision: 'Approved' | 'Rejected';
  comment: string;
  runControlledTest?: boolean;
  actorName: string;
  actorRole: string;
}): Promise<{ ok: boolean; statusCode?: number; error?: string; approval?: RepairApprovalRecord }> {
  const approval = store.repair_approvals.find(
    (a) => a.id === input.approvalId && a.workspaceId === input.workspaceId
  );
  if (!approval) return { ok: false, statusCode: 404, error: 'Repair approval not found.' };
  if (approval.status !== 'Pending') return { ok: false, statusCode: 409, error: `Repair approval is already ${approval.status}.` };

  const suggestion = store.repair_suggestions.find((s) => s.id === approval.suggestionId);
  const failure = store.workflow_failures.find((f) => f.id === approval.failureId);
  if (!suggestion) return { ok: false, statusCode: 404, error: 'Associated repair suggestion not found.' };

  approval.decidedBy = input.actorName;
  approval.decidedRole = input.actorRole;
  approval.comment = input.comment || '';
  approval.decidedAt = new Date().toISOString();

  if (input.decision === 'Rejected') {
    approval.status = 'Rejected';
    suggestion.status = 'Rejected';
    if (failure) failure.recoveryStatus = 'Unresolved';
    appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Rejected workflow repair', 'Allowed', `${approval.title}: ${approval.comment}`);
    persistStore();
    return { ok: true, approval };
  }

  // Apply approved patch safely with pre-patch snapshot preserved
  const wfState = getWorkspaceWorkflowState(input.workspaceId);
  const wf = wfState.workflows.find((w) => w.id === approval.workflowId);
  if (!wf) return { ok: false, statusCode: 404, error: 'Target workflow no longer exists.' };

  const snapshotCopy = JSON.parse(JSON.stringify(wf)) as WorkflowRecord;
  store.workflow_snapshots.unshift({
    id: makeId('wsnp'),
    workspaceId: input.workspaceId,
    workflowId: wf.id,
    approvalId: approval.id,
    savedVersion: wf.version,
    snapshot: snapshotCopy,
    createdAt: new Date().toISOString(),
  });

  const patchedNodes: WorkflowNodeRecord[] = JSON.parse(JSON.stringify(wf.nodes));
  let patchedTimeout = wf.timeoutSeconds;
  let patchedMode = wf.executionMode;
  const p = suggestion.patchPayload || {};

  if (suggestion.patchType === 'increase_timeout') {
    patchedTimeout = Math.max(10, Math.min(120, Number(p.timeoutSeconds) || wf.timeoutSeconds + 20));
    const target = patchedNodes.find((n) => n.id === p.nodeId);
    if (target) target.timeoutSeconds = patchedTimeout;
  } else if (suggestion.patchType === 'switch_to_simulated_mode') {
    patchedMode = 'demo_simulated';
  } else if (suggestion.patchType === 'disable_blocked_external_node') {
    const idx = patchedNodes.findIndex((n) => n.id === p.nodeId);
    if (idx !== -1) {
      const old = patchedNodes[idx];
      patchedNodes[idx] = {
        ...old,
        type: 'notification',
        externalAction: false,
        actionKind: undefined,
        notificationTitle: `[Review Required] ${old.label}`,
        notificationBody: 'External action replaced by in-app notification pending connector setup.',
        configSummary: 'Internal in-app notification (repaired)',
      };
    }
  } else if (suggestion.patchType === 'fix_condition_operator') {
    const target = patchedNodes.find((n) => n.id === p.nodeId);
    if (target && Array.isArray(p.conditions)) {
      target.conditions = p.conditions as WorkflowNodeRecord['conditions'];
    }
  } else if (suggestion.patchType === 'add_missing_input_default') {
    const target = patchedNodes.find((n) => n.id === p.nodeId);
    if (target && typeof p.taskInstructions === 'string') {
      target.taskInstructions = p.taskInstructions;
    }
  }

  const validation = validateWorkflowGraph({ name: wf.name, nodes: patchedNodes, edges: wf.edges });
  approval.validationPassed = validation.valid;
  approval.validationSummary = validation.valid
    ? 'Patched workflow passed Phase 4 graph validation.'
    : `Validation warning: ${validation.issues.join('; ')}`;

  saveWorkflowRecord({
    id: wf.id,
    workspaceId: wf.workspaceId,
    name: wf.name,
    description: wf.description,
    triggerType: wf.triggerType,
    maxRetries: wf.maxRetries,
    timeoutSeconds: patchedTimeout,
    executionMode: patchedMode,
    nodes: patchedNodes,
    edges: wf.edges,
    actorName: `${input.actorName} (Workflow Doctor Patch)`,
  });

  approval.status = 'Approved';
  approval.rollbackAvailable = true;
  approval.previousWorkflowVersion = wf.version;
  suggestion.status = 'Approved & Applied';

  if (input.runControlledTest && validation.valid) {
    const testAttempt: RecoveryAttemptRecord = {
      id: makeId('wrc'),
      workspaceId: input.workspaceId,
      failureId: failure?.id,
      workflowId: wf.id,
      workflowName: wf.name,
      executionId: 'pending',
      recoveryType: 'approved_patch_test',
      attemptNumber: 1,
      maxRetries: 1,
      backoffMs: 0,
      status: 'Started',
      message: 'Running controlled simulated verification test after approved patch.',
      actorName: input.actorName,
      startedAt: new Date().toISOString(),
    };
    const testOut = await executeWorkflowRun({
      workflowId: wf.id,
      workspaceId: input.workspaceId,
      triggerEvent: 'manual',
      payload: { title: 'Workflow Doctor verification test', priority: 'High' },
      idempotencyKey: `doctor-test-${approval.id}-${Date.now()}`,
      mode: 'demo_simulated',
      actorName: input.actorName,
      actorRole: input.actorRole,
      availableAgents: [],
    });
    testAttempt.completedAt = new Date().toISOString();
    if (testOut.ok && testOut.execution) {
      testAttempt.executionId = testOut.execution.id;
      const okStatus = testOut.execution.status === 'Completed' || testOut.execution.status === 'Waiting Approval';
      testAttempt.status = okStatus ? 'Succeeded' : 'Failed';
      testAttempt.message = `Controlled test ended with status "${testOut.execution.status}".`;
      approval.testRunStatus = testOut.execution.status;
      if (failure) failure.recoveryStatus = okStatus ? 'Recovered' : 'Unresolved';
      appendNotification(
        input.workspaceId,
        okStatus ? 'recovery_succeeded' : 'recovery_failed',
        `Repair verification ${okStatus ? 'succeeded' : 'failed'}: ${wf.name}`,
        testAttempt.message
      );
    } else {
      testAttempt.status = 'Failed';
      testAttempt.message = testOut.error || 'Verification test failed.';
      approval.testRunStatus = 'Failed';
      if (failure) failure.recoveryStatus = 'Unresolved';
    }
    store.recovery_attempts.unshift(testAttempt);
  } else if (failure) {
    failure.recoveryStatus = 'Recovered';
  }

  appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Approved & applied workflow repair', 'Allowed', `${approval.title} (pre-patch v${wf.version} snapshot preserved)`);
  persistStore();
  return { ok: true, approval };
}

export function rollbackRepairApproval(input: {
  approvalId: string;
  workspaceId: string;
  actorName: string;
  actorRole: string;
}): { ok: boolean; statusCode?: number; error?: string; approval?: RepairApprovalRecord } {
  const approval = store.repair_approvals.find(
    (a) => a.id === input.approvalId && a.workspaceId === input.workspaceId
  );
  if (!approval) return { ok: false, statusCode: 404, error: 'Repair approval not found.' };
  if (approval.status !== 'Approved' || !approval.rollbackAvailable) {
    return { ok: false, statusCode: 400, error: 'Rollback is not available for this record.' };
  }
  const snap = store.workflow_snapshots.find(
    (s) => s.approvalId === approval.id && s.workspaceId === input.workspaceId
  );
  if (!snap) return { ok: false, statusCode: 404, error: 'Pre-patch snapshot not found.' };

  const prev = snap.snapshot;
  saveWorkflowRecord({
    id: prev.id,
    workspaceId: prev.workspaceId,
    name: prev.name,
    description: prev.description,
    triggerType: prev.triggerType,
    maxRetries: prev.maxRetries,
    timeoutSeconds: prev.timeoutSeconds,
    executionMode: prev.executionMode,
    nodes: prev.nodes,
    edges: prev.edges,
    actorName: `${input.actorName} (Rollback to v${snap.savedVersion})`,
  });

  approval.status = 'Rolled Back';
  approval.rollbackAvailable = false;
  const suggestion = store.repair_suggestions.find((s) => s.id === approval.suggestionId);
  if (suggestion) suggestion.status = 'Rolled Back';

  store.recovery_attempts.unshift({
    id: makeId('wrc'),
    workspaceId: input.workspaceId,
    failureId: approval.failureId,
    workflowId: prev.id,
    workflowName: prev.name,
    executionId: `rollback-${approval.id}`,
    recoveryType: 'rollback',
    attemptNumber: 1,
    maxRetries: 1,
    backoffMs: 0,
    status: 'Succeeded',
    message: `Rolled back "${prev.name}" to pre-patch v${snap.savedVersion} snapshot.`,
    actorName: input.actorName,
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  });

  appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Rolled back workflow repair', 'Allowed', `Restored v${snap.savedVersion} of "${prev.name}".`);
  persistStore();
  return { ok: true, approval };
}

export async function runSafeRecoveryRetry(input: {
  failureId: string;
  workspaceId: string;
  recoveryType: 'safe_auto_retry' | 'manual_retry';
  actorName: string;
  actorRole: string;
  availableAgents: { id: string; name: string; role: string; instructions: string; capabilities: string[] }[];
}): Promise<{ ok: boolean; statusCode?: number; error?: string; attempt?: RecoveryAttemptRecord }> {
  const failure = store.workflow_failures.find(
    (f) => f.id === input.failureId && f.workspaceId === input.workspaceId
  );
  if (!failure) return { ok: false, statusCode: 404, error: 'Failure record not found.' };

  if (failure.isIrreversible) {
    appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Blocked unsafe retry', 'Blocked', `Irreversible action "${failure.failedNodeLabel}" cannot be automatically retried.`);
    persistStore();
    return { ok: false, statusCode: 403, error: 'Retry blocked: irreversible or external actions cannot be retried automatically.' };
  }
  if (!failure.safeAutoRetryEligible && input.recoveryType === 'safe_auto_retry') {
    return { ok: false, statusCode: 403, error: `Error category "${failure.errorCategory}" is not eligible for automatic retry.` };
  }

  const settings = getOrCreateSettings(input.workspaceId);
  const priorAttempts = store.recovery_attempts.filter(
    (r) => r.failureId === failure.id && r.workspaceId === input.workspaceId && r.recoveryType !== 'rollback'
  );
  if (priorAttempts.length >= settings.maxAutoRetries) {
    return { ok: false, statusCode: 429, error: `Maximum recovery retries (${settings.maxAutoRetries}) reached for this failure.` };
  }

  const attemptNum = priorAttempts.length + 1;
  const backoffMs = settings.baseBackoffMs * Math.pow(2, attemptNum - 1);

  const attempt: RecoveryAttemptRecord = {
    id: makeId('wrc'),
    workspaceId: input.workspaceId,
    failureId: failure.id,
    workflowId: failure.workflowId,
    workflowName: failure.workflowName,
    executionId: failure.executionId,
    recoveryType: input.recoveryType,
    attemptNumber: attemptNum,
    maxRetries: settings.maxAutoRetries,
    backoffMs,
    status: 'Started',
    message: `Attempt ${attemptNum}/${settings.maxAutoRetries} scheduled with ${backoffMs}ms exponential backoff.`,
    actorName: input.actorName,
    startedAt: new Date().toISOString(),
  };
  store.recovery_attempts.unshift(attempt);
  failure.recoveryStatus = 'Recovering';
  persistStore();

  const out = await retryFailedExecution({
    executionId: failure.executionId,
    workspaceId: input.workspaceId,
    availableAgents: input.availableAgents,
  });

  attempt.completedAt = new Date().toISOString();
  if (!out.ok) {
    attempt.status = 'Blocked';
    attempt.message = out.error || 'Retry blocked by execution engine safeguards.';
    failure.recoveryStatus = 'Unresolved';
    appendNotification(input.workspaceId, 'recovery_failed', `Recovery failed: ${failure.workflowName}`, attempt.message);
    persistStore();
    return { ok: false, statusCode: out.statusCode || 400, error: attempt.message, attempt };
  }

  const succeeded = out.execution?.status === 'Completed' || out.execution?.status === 'Waiting Approval';
  attempt.status = succeeded ? 'Succeeded' : 'Failed';
  attempt.message = succeeded
    ? `Execution resumed and reached "${out.execution?.status}".`
    : `Retry ended with "${out.execution?.status}": ${out.execution?.errorMessage || 'Check step logs.'}`;
  failure.recoveryStatus = succeeded ? 'Recovered' : 'Unresolved';
  appendNotification(
    input.workspaceId,
    succeeded ? 'recovery_succeeded' : 'recovery_failed',
    `Recovery ${succeeded ? 'succeeded' : 'failed'}: ${failure.workflowName}`,
    attempt.message
  );
  appendAudit(input.workspaceId, input.actorName, input.actorRole, `Recovery retry (${input.recoveryType})`, succeeded ? 'Allowed' : 'Recorded', attempt.message);
  persistStore();
  return { ok: true, attempt };
}

export function cancelRecoveryAttempt(attemptId: string, workspaceId: string, actorName: string, actorRole: string): { ok: boolean; error?: string; attempt?: RecoveryAttemptRecord } {
  const attempt = store.recovery_attempts.find((r) => r.id === attemptId && r.workspaceId === workspaceId);
  if (!attempt) return { ok: false, error: 'Recovery attempt not found.' };
  if (attempt.status !== 'Started') return { ok: false, error: `Cannot cancel attempt with status "${attempt.status}".` };
  attempt.status = 'Cancelled';
  attempt.completedAt = new Date().toISOString();
  attempt.message = `Cancelled by ${actorName}.`;
  appendAudit(workspaceId, actorName, actorRole, 'Cancelled recovery attempt', 'Allowed', attempt.id);
  persistStore();
  return { ok: true, attempt };
}

export function createIncident(input: {
  workspaceId: string;
  title: string;
  severity: DoctorRiskLevel;
  affectedWorkflowIds: string[];
  affectedWorkflowNames: string[];
  failureId?: string;
  assignedReviewer?: string;
  diagnosis: string;
  actorName: string;
  actorRole: string;
}): IncidentRecord {
  const now = new Date().toISOString();
  const inc: IncidentRecord = {
    id: makeId('inc'),
    workspaceId: input.workspaceId,
    title: input.title,
    severity: input.severity,
    status: 'Open',
    affectedWorkflowIds: input.affectedWorkflowIds,
    affectedWorkflowNames: input.affectedWorkflowNames,
    failureId: input.failureId,
    assignedReviewer: input.assignedReviewer,
    diagnosis: input.diagnosis,
    resolutionNotes: '',
    history: [
      {
        actor: input.actorName,
        role: input.actorRole,
        action: 'Created incident',
        note: `Severity: ${input.severity}`,
        timestamp: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
  store.incidents.unshift(inc);
  appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Created incident', 'Recorded', inc.title);
  persistStore();
  return inc;
}

export function updateIncident(input: {
  incidentId: string;
  workspaceId: string;
  status?: IncidentStatus;
  assignedReviewer?: string;
  resolutionNotes?: string;
  note?: string;
  actorName: string;
  actorRole: string;
}): { ok: boolean; error?: string; incident?: IncidentRecord } {
  const inc = store.incidents.find((i) => i.id === input.incidentId && i.workspaceId === input.workspaceId);
  if (!inc) return { ok: false, error: 'Incident not found.' };
  const changes: string[] = [];
  if (input.status && input.status !== inc.status) {
    changes.push(`Status: ${inc.status} → ${input.status}`);
    inc.status = input.status;
  }
  if (typeof input.assignedReviewer === 'string' && input.assignedReviewer !== inc.assignedReviewer) {
    changes.push(`Reviewer: ${input.assignedReviewer || 'Unassigned'}`);
    inc.assignedReviewer = input.assignedReviewer || undefined;
  }
  if (typeof input.resolutionNotes === 'string' && input.resolutionNotes !== inc.resolutionNotes) {
    inc.resolutionNotes = input.resolutionNotes;
    changes.push('Updated resolution notes');
  }
  inc.updatedAt = new Date().toISOString();
  inc.history.unshift({
    actor: input.actorName,
    role: input.actorRole,
    action: changes.join(' · ') || 'Added note',
    note: input.note || input.resolutionNotes || '',
    timestamp: inc.updatedAt,
  });
  appendAudit(input.workspaceId, input.actorName, input.actorRole, 'Updated incident', 'Allowed', `${inc.title}: ${changes.join(', ')}`);
  persistStore();
  return { ok: true, incident: inc };
}

export function computeWorkflowHealth(workspaceId: string): WorkflowHealthRecord {
  const wfState = getWorkspaceWorkflowState(workspaceId);
  const failures = store.workflow_failures.filter((f) => f.workspaceId === workspaceId);
  const recoveries = store.recovery_attempts.filter((r) => r.workspaceId === workspaceId && r.recoveryType !== 'rollback');
  const pendingRepairs = store.repair_approvals.filter((a) => a.workspaceId === workspaceId && a.status === 'Pending').length;
  const openIncidents = store.incidents.filter((i) => i.workspaceId === workspaceId && i.status !== 'Resolved' && i.status !== 'Closed').length;

  const totalExecutions = wfState.workflow_executions.length;
  const successfulExecutions = wfState.workflow_executions.filter((e) => e.status === 'Completed').length;
  const failedExecutions = wfState.workflow_executions.filter((e) => e.status === 'Failed' || e.status === 'Blocked').length;
  const recoverySuccessCount = recoveries.filter((r) => r.status === 'Succeeded').length;

  // Never invent percentages when there is insufficient history
  const recoverySuccessRate = recoveries.length >= 1 ? Math.round((recoverySuccessCount / recoveries.length) * 100) : null;

  // Rule-based historical risk warnings (NOT machine-learning predictions)
  const warnings: FailureRiskWarning[] = [];
  const disclaimer = 'Rule-based historical warning — possible risk, not a machine-learning prediction.';

  const failByWfNode = new Map<string, WorkflowFailureRecord[]>();
  for (const f of failures) {
    const key = `${f.workflowId}:${f.failedNodeId}`;
    failByWfNode.set(key, [...(failByWfNode.get(key) || []), f]);
  }
  let repeatedFailures = 0;
  for (const [, list] of failByWfNode.entries()) {
    if (list.length >= 2) {
      repeatedFailures += list.length;
      const sample = list[0];
      warnings.push({
        id: `warn-rep-${sample.workflowId}-${sample.failedNodeId}`,
        workflowId: sample.workflowId,
        workflowName: sample.workflowName,
        pattern: 'repeated_node_failures',
        severity: list.length >= 3 ? 'High' : 'Medium',
        summary: `Node "${sample.failedNodeLabel}" has failed ${list.length} times.`,
        evidenceCount: list.length,
        disclaimer,
      });
    }
  }

  for (const wf of wfState.workflows) {
    const wfExecs = wfState.workflow_executions
      .filter((e) => e.workflowId === wf.id && e.durationMs > 0)
      .slice(0, 6);
    if (wfExecs.length >= 3) {
      const newest = wfExecs[0].durationMs;
      const oldest = wfExecs[wfExecs.length - 1].durationMs;
      if (oldest > 0 && newest > oldest * 1.5 && newest - oldest > 500) {
        warnings.push({
          id: `warn-dur-${wf.id}`,
          workflowId: wf.id,
          workflowName: wf.name,
          pattern: 'increasing_duration',
          severity: 'Medium',
          summary: `Recent run duration (${newest}ms) is over 50% slower than earlier run (${oldest}ms).`,
          evidenceCount: wfExecs.length,
          disclaimer,
        });
      }
    }

    const provFails = failures.filter((f) => f.workflowId === wf.id && (f.errorCategory === 'ai_provider_unavailable' || f.errorCategory === 'api_request_failure'));
    if (provFails.length >= 2) {
      warnings.push({
        id: `warn-prov-${wf.id}`,
        workflowId: wf.id,
        workflowName: wf.name,
        pattern: 'repeated_provider_errors',
        severity: 'High',
        summary: `${provFails.length} AI/API provider errors recorded for "${wf.name}".`,
        evidenceCount: provFails.length,
        disclaimer,
      });
    }

    const timeouts = failures.filter((f) => f.workflowId === wf.id && f.errorCategory === 'execution_timeout');
    if (timeouts.length >= 2) {
      warnings.push({
        id: `warn-to-${wf.id}`,
        workflowId: wf.id,
        workflowName: wf.name,
        pattern: 'frequent_timeouts',
        severity: 'Medium',
        summary: `${timeouts.length} timeouts observed in "${wf.name}".`,
        evidenceCount: timeouts.length,
        disclaimer,
      });
    }

    const missingInputs = failures.filter((f) => f.workflowId === wf.id && f.errorCategory === 'missing_input_data');
    if (missingInputs.length >= 2) {
      warnings.push({
        id: `warn-in-${wf.id}`,
        workflowId: wf.id,
        workflowName: wf.name,
        pattern: 'recurring_missing_inputs',
        severity: 'Low',
        summary: `${missingInputs.length} missing-input errors recorded in "${wf.name}".`,
        evidenceCount: missingInputs.length,
        disclaimer,
      });
    }
  }

  let systemHealthStatus: WorkflowHealthRecord['systemHealthStatus'] = 'Not enough data';
  if (totalExecutions >= 1) {
    if (failures.some((f) => f.recoveryStatus === 'Blocked' || f.errorCategory === 'authentication_failure' || f.errorCategory === 'permission_denied')) {
      systemHealthStatus = 'Critical';
    } else if (failedExecutions > 0 && failedExecutions >= successfulExecutions) {
      systemHealthStatus = 'Degraded';
    } else if (failedExecutions > 0 || pendingRepairs > 0) {
      systemHealthStatus = 'Degraded';
    } else {
      systemHealthStatus = 'Healthy';
    }
  }

  return {
    workspaceId,
    totalWorkflowsMonitored: wfState.workflows.length,
    totalExecutions,
    successfulExecutions,
    failedExecutions,
    recoveryAttempts: recoveries.length,
    recoverySuccessCount,
    recoverySuccessRate,
    repeatedFailures,
    pendingRepairs,
    openIncidents,
    systemHealthStatus,
    warnings,
    computedAt: new Date().toISOString(),
  };
}

export function getWorkspaceDoctorState(workspaceId: string) {
  const settings = getOrCreateSettings(workspaceId);
  if (settings.autoDetectEnabled) {
    scanWorkspaceFailures(workspaceId);
  }
  return {
    workspaceId,
    persistenceMode: 'server_json_store' as const,
    firebaseConnected: false as const,
    mlPredictionActive: false as const,
    workflow_failures: store.workflow_failures.filter((f) => f.workspaceId === workspaceId),
    workflow_diagnostics: store.workflow_diagnostics.filter((d) => d.workspaceId === workspaceId),
    repair_suggestions: store.repair_suggestions.filter((s) => s.workspaceId === workspaceId),
    repair_approvals: store.repair_approvals.filter((a) => a.workspaceId === workspaceId),
    recovery_attempts: store.recovery_attempts.filter((r) => r.workspaceId === workspaceId),
    incidents: store.incidents.filter((i) => i.workspaceId === workspaceId),
    workflow_health_records: computeWorkflowHealth(workspaceId),
    monitoring_settings: settings,
    doctor_notifications: store.doctor_notifications.filter((n) => n.workspaceId === workspaceId),
    doctor_audit_log: store.doctor_audit_log.filter((l) => l.workspaceId === workspaceId),
    workflow_snapshots_count: store.workflow_snapshots.filter((s) => s.workspaceId === workspaceId).length,
  };
}
