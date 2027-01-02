export type PageRoute =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'command-center'
  | 'ai-manager'
  | 'workspaces'
  | 'team-builder'
  | 'agents'
  | 'agent-details'
  | 'tasks'
  | 'task-details'
  | 'projects'
  | 'project-details'
  | 'team-chat'
  | 'collaboration-hub'
  | 'reviews'
  | 'notifications'
  | 'invitations'
  | 'automation'
  | 'workflows'
  | 'workflow-doctor'
  | 'history'
  | 'execution-logs'
  | 'team'
  | 'marketplace'
  | 'usage'
  | 'security'
  | 'integrations'
  | 'settings'
  | 'pricing'
  | 'voice-command'
  | 'meeting-room'
  | 'self-improving'
  | 'social-command-center'
  | 'privacy'
  | 'terms'
  | 'brand-kit'
  | 'help';

export type WorkspaceRole =
  | 'Owner'
  | 'Admin'
  | 'Manager'
  | 'Member'
  | 'Contributor'
  | 'Reviewer'
  | 'Guest'
  | 'Viewer';

export type AgentStatus = 'Ready' | 'Blueprint' | 'Awaiting Backend' | 'Paused' | 'Archived';

export type TaskStatus =
  | 'Backlog'
  | 'To Do'
  | 'Pending'
  | 'In Progress'
  | 'Running'
  | 'In Review'
  | 'Approved'
  | 'Rejected'
  | 'Changes Requested'
  | 'Blocked'
  | 'Completed'
  | 'Failed';

export type BoardColumnStatus =
  | 'Backlog'
  | 'To Do'
  | 'In Progress'
  | 'In Review'
  | 'Completed'
  | 'Blocked';

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ExecutionMode = 'live' | 'demo_simulated';

export type WorkflowNodeType =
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

export type WorkflowActionKind =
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
  | 'generate_business_report'
  | 'external_email'
  | 'external_slack'
  | 'external_webhook'
  | 'external_payment'
  | 'external_social_publish';

export type ProjectStatus = 'Planning' | 'Active' | 'On Hold' | 'Completed';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  avatarUrl?: string;
  authMode: 'firebase_auth' | 'local_session' | 'demo_guest';
}

export interface Workspace {
  id: string;
  name: string;
  industry: string;
  description: string;
  ownerId?: string;
  ownerEmail: string;
  plan: 'Free Demo Plan' | 'Growth Plan' | 'Enterprise';
  createdAt: string;
  updatedAt?: string;
  agentLimit: number;
  demoCreditsTotal: number;
  demoCreditsUsed: number;
  liveCreditsTotal: number;
  liveCreditsUsed: number;
  dailyAiRunLimit: number;
}

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  ownerName: string;
  memberIds: string[];
  agentIds: string[];
  sharedNotes: string;
  targetDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceInvitation {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  role: WorkspaceRole;
  invitedBy: string;
  status: 'Pending In-App' | 'Accepted' | 'Rejected' | 'Revoked';
  deliveryMode: 'in_app_only' | 'email_and_in_app';
  emailSent: boolean;
  resendCount: number;
  createdAt: string;
  respondedAt?: string;
}

export interface TaskComment {
  id: string;
  workspaceId: string;
  taskId: string;
  authorId: string;
  authorName: string;
  authorRole: WorkspaceRole | 'AI Agent';
  authorType: 'human' | 'agent';
  body: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  workspaceId: string;
  channelType: 'workspace' | 'project';
  projectId?: string;
  senderId: string;
  senderName: string;
  senderRole: WorkspaceRole | 'System';
  body: string;
  readByIds: string[];
  createdAt: string;
}

export interface WorkspaceNotification {
  id: string;
  workspaceId: string;
  type:
    | 'member_joined'
    | 'task_assigned'
    | 'task_reassigned'
    | 'agent_started'
    | 'agent_completed'
    | 'review_requested'
    | 'review_decided'
    | 'project_updated'
    | 'message_received';
  title: string;
  detail: string;
  targetRoute: PageRoute;
  targetId?: string;
  read: boolean;
  createdAt: string;
}

export interface ReviewRecord {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId?: string;
  agentName?: string;
  reviewerName: string;
  reviewerRole: WorkspaceRole;
  decision: 'Approved' | 'Rejected' | 'Changes Requested';
  notes: string;
  revisionInstructions?: string;
  outputSnapshot?: string;
  createdAt: string;
}

export type PersonalityPresetId =
  | 'manager'
  | 'researcher'
  | 'developer'
  | 'designer'
  | 'marketing'
  | 'analyst';

export type AvatarDesignStyle = 'studio' | 'executive' | 'cyber' | 'minimal';

export interface AvatarAppearanceConfig {
  designId: AvatarDesignStyle;
  paletteId: string;
  hairStyle: number; // 0..3
  glasses: boolean;
  headset: boolean;
}

export interface AIAgent {
  id: string;
  workspaceId: string;
  name: string;
  role: string;
  department: string;
  description: string;
  instructions: string;
  capabilities: string[];
  responsibilities: string[];
  tools: string[];
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  requiresApprovalForExternal: boolean;
  status: AgentStatus;
  source: 'demo_starter' | 'team_builder' | 'marketplace' | 'custom';
  modelPreference: string;
  createdAt: string;
  // Optional AI Avatar Identity & Personality fields (backwards-compatible)
  personalityPresetId?: PersonalityPresetId;
  personalityTraits?: string[];
  communicationStyle?: string;
  personalityInstructions?: string;
  voiceName?: string;
  preferredLanguage?: VoiceLanguageCode;
  avatarConfig?: AvatarAppearanceConfig;
}

export interface ProposedAgent {
  tempId: string;
  name: string;
  role: string;
  department: string;
  description: string;
  responsibilities: string[];
  tools: string[];
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  requiresApprovalForExternal: boolean;
  selected: boolean;
}

export interface TeamProposal {
  engine: 'demo_planner_engine';
  isLiveAI: false;
  industryDetected: string;
  summary: string;
  originalPrompt: string;
  agents: ProposedAgent[];
  generatedAt: string;
}

export interface PlanTaskDraft {
  stepIndex: number;
  title: string;
  description: string;
  assignedRole: string;
  assignedAgentId?: string;
  assignedAgentName?: string;
  dependsOnStepIndices: number[];
  requiresHumanApproval: boolean;
  estimatedTokens: number;
}

export interface WorkPlan {
  id: string;
  workspaceId: string;
  objective: string;
  summary: string;
  status: 'Awaiting Approval' | 'Approved' | 'Running' | 'Completed' | 'Partial Failure';
  provider: 'gemini' | 'groq' | 'demo_simulated';
  model: string;
  isSimulated: boolean;
  draftSteps: PlanTaskDraft[];
  taskIds: string[];
  createdAt: string;
  approvedAt?: string;
}

export interface TaskItem {
  id: string;
  workspaceId: string;
  projectId?: string;
  title: string;
  description: string;
  assigneeType: 'agent' | 'human';
  assigneeId: string;
  assigneeName: string;
  priority: TaskPriority;
  status: TaskStatus;
  boardStatus?: BoardColumnStatus;
  deliverableSummary?: string;
  reviewNote?: string;
  revisionInstructions?: string;
  attachmentNote?: string;
  demoCreditsEstimated: number;
  dueDate: string;
  createdAt: string;
  reassignedAt?: string;
  // Phase 2 execution fields
  planId?: string;
  stepOrder?: number;
  dependencies?: string[];
  requiresHumanApproval?: boolean;
  approvalGranted?: boolean;
  errorMessage?: string;
  latestOutputId?: string;
  attempts?: number;
  lastRunMode?: ExecutionMode;
}

export interface AgentOutput {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId: string;
  agentName: string;
  agentRole: string;
  content: string;
  provider: 'gemini' | 'groq' | 'demo_simulated';
  model: string;
  isSimulated: boolean;
  latencyMs: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  createdAt: string;
}

export interface ExecutionLog {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId: string;
  agentName: string;
  planId?: string;
  status: 'Started' | 'Completed' | 'Failed' | 'Blocked' | 'Retried';
  provider: 'gemini' | 'groq' | 'demo_simulated' | 'system';
  model: string;
  isSimulated: boolean;
  message: string;
  errorDetail?: string;
  latencyMs?: number;
  estimatedTokens?: number;
  timestamp: string;
}

export interface UsageRecord {
  id: string;
  workspaceId: string;
  operation:
    | 'manager_plan'
    | 'agent_execution'
    | 'voice_command'
    | 'voice_agent_chat'
    | 'voice_meeting_turn'
    | 'voice_meeting_summary'
    | 'workflow_agent'
    | 'workflow_doctor';
  agentName?: string;
  provider: 'gemini' | 'groq' | 'demo_simulated';
  model: string;
  isSimulated: boolean;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  latencyMs: number;
  queueWaitMs?: number;
  retryCount?: number;
  errorCode?: string;
  keySource?: 'platform' | 'byok' | 'byok_browser' | 'none';
  outcome: 'success' | 'error';
  timestamp: string;
}

export interface WorkflowNode {
  id: string;
  workflowId?: string;
  type: WorkflowNodeType;
  label: string;
  description: string;
  configSummary: string;
  triggerType?: TriggerEventType;
  scheduleFrequency?: 'once' | 'daily' | 'weekly';
  scheduleTime?: string;
  scheduleDayOfWeek?: number;
  scheduleOnceAt?: string;
  scheduleTimezone?: string;
  actionKind?: WorkflowActionKind;
  actionPayload?: {
    title?: string;
    description?: string;
    assigneeType?: 'agent' | 'human';
    assigneeId?: string;
    assigneeName?: string;
    priority?: TaskPriority;
    status?: string;
    commentBody?: string;
    projectName?: string;
    messageBody?: string;
    channel?: 'workspace' | 'project';
    irreversible?: boolean;
  };
  externalAction?: boolean;
  agentId?: string;
  agentName?: string;
  agentRole?: string;
  taskInstructions?: string;
  inputVariables?: string;
  outputFormat?: 'markdown' | 'bullet_summary' | 'json';
  timeoutSeconds?: number;
  outputDestination?: 'execution_log' | 'task_output' | 'notification';
  conditionCombinator?: 'AND' | 'OR';
  conditions?: ConditionRule[];
  requiresApproval?: boolean;
  reviewerRole?: 'Owner' | 'Admin' | 'Manager' | 'Reviewer';
  reviewerName?: string;
  approvalDeadlineHours?: number;
  delaySeconds?: number;
  notificationTitle?: string;
  notificationBody?: string;
}

export interface WorkflowEdge {
  id: string;
  workflowId?: string;
  from: string;
  to: string;
  label?: string;
  branch?: 'default' | 'true' | 'false';
}

export interface WorkflowDraft {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  status: 'Draft' | 'Validated Draft' | 'Active' | 'Paused' | 'Disabled' | 'Execution Disconnected';
  isTemplate?: boolean;
  templateId?: string;
  triggerType?: TriggerEventType;
  version?: number;
  maxRetries?: number;
  timeoutSeconds?: number;
  executionMode?: ExecutionMode;
  executionStrategy?: 'sequential' | 'parallel';
  ownerName?: string;
  lastRunAt?: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  updatedAt: string;
  createdAt?: string;
  lastValidationMessage?: string;
}

export interface OutputValidationCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface OutputValidationReport {
  valid: boolean;
  score: number;
  status: 'Passed' | 'Needs Review' | 'Failed';
  checks: OutputValidationCheck[];
  warnings: string[];
  summary: string;
  isSimulated: boolean;
  checkedAt: string;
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

export interface WorkflowInternalEffect {
  type: string;
  label: string;
  data: Record<string, unknown>;
}

export interface WorkflowExecutionStepRecord {
  id: string;
  executionId: string;
  workflowId: string;
  workspaceId: string;
  nodeId: string;
  nodeLabel: string;
  nodeType: WorkflowNodeType;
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

export interface WorkflowExecutionRecord {
  id: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  triggerEvent: TriggerEventType;
  triggerPayload?: Record<string, unknown>;
  idempotencyKey: string;
  executionMode: ExecutionMode;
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
  internalEffects: WorkflowInternalEffect[];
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
  timeOfDay: string;
  dayOfWeek?: number;
  onceAt?: string;
  timezone: string;
  status: 'Paused' | 'Active' | 'Manual Only';
  nextRunAt: string | null;
  lastRunAt?: string;
  backgroundSchedulerAvailable: false;
  updatedAt: string;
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
  history: {
    actor: string;
    role: string;
    decision: 'Requested' | 'Approved' | 'Rejected' | 'Changes Requested';
    comment: string;
    timestamp: string;
  }[];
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

export interface WorkflowEngineState {
  workflows: WorkflowDraft[];
  workflow_versions: WorkflowVersionRecord[];
  workflow_executions: WorkflowExecutionRecord[];
  workflow_execution_steps: WorkflowExecutionStepRecord[];
  workflow_schedules: WorkflowScheduleRecord[];
  workflow_approvals: WorkflowApprovalRecord[];
  workflow_events: WorkflowEventRecord[];
  workflow_secrets_metadata: WorkflowSecretMetadata[];
  integrations?: {
    id: string;
    name: string;
    category: string;
    status: string;
    requiresApprovalForWrite: boolean;
  }[];
  quotas: {
    maxActiveWorkflows: number;
    maxExecutionsPerHour: number;
    maxRetriesPerExecution: number;
    executionsThisHour: number;
  };
  schedulerInfo: {
    backgroundCronActive: false;
    mode: string;
    note: string;
  };
  persistenceMode: string;
  firebaseConnected: boolean;
}

export interface WorkflowHistoryEntry {
  id: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  eventType: 'Draft Saved' | 'Structure Validated' | 'Dry-Run Tested' | 'Execution Blocked';
  result: 'Passed Validation' | 'Warning' | 'Backend Disconnected';
  summary: string;
  actor: string;
  timestamp: string;
}

export interface HumanMember {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  title: string;
  status: 'Active' | 'Invited';
  canApproveExternal: boolean;
  joinedAt: string;
}

export interface MarketplaceTemplate {
  id: string;
  name: string;
  role: string;
  category: 'Operations' | 'Growth' | 'Support' | 'Finance' | 'Product' | 'Research';
  description: string;
  instructions: string;
  capabilities: string[];
  responsibilities: string[];
  tools: string[];
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  estimatedDemoCredits: number;
}

export interface AuditLogEntry {
  id: string;
  workspaceId: string;
  actor: string;
  actorRole: WorkspaceRole | 'System';
  action: string;
  category:
    | 'Auth'
    | 'Workspace'
    | 'Agent'
    | 'Workflow'
    | 'Team'
    | 'Security'
    | 'Approval'
    | 'Execution'
    | 'Project'
    | 'Collaboration';
  outcome: 'Allowed' | 'Blocked' | 'Pending Approval' | 'Recorded';
  detail: string;
  timestamp: string;
}

export interface ExternalApprovalRequest {
  id: string;
  workspaceId: string;
  agentName: string;
  actionTitle: string;
  targetSystem: string;
  requestedAt: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  decidedBy?: string;
}

export interface ProviderHealthInfo {
  configured: boolean;
  provider: 'gemini' | 'unconfigured';
  model: string;
  message: string;
  rateLimitPerHour: number;
  workspaceRateLimitPerHour?: number;
  timeoutSeconds: number;
  minDelayMs?: number;
  maxQueueLength?: number;
  maxRetries?: number;
  queueWaiting?: number;
  queueActive?: boolean;
  byokConnected?: boolean;
  byokFingerprint?: string | null;
}

export interface BYOKStatus {
  connected: boolean;
  keyFingerprint: string | null;
  validatedAt: string | null;
  updatedAt: string | null;
  modelVerified: string | null;
  persistenceMode: 'persistent_encrypted' | 'memory_encrypted';
  disclaimer: string;
}

export interface AIMetricsSnapshot {
  provider: 'gemini' | 'unconfigured';
  model: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  cancelledRequests: number;
  rateLimitErrors: number;
  quotaExhaustedErrors: number;
  totalRetries: number;
  queueWaiting: number;
  queueActive: boolean;
  maxQueueLength: number;
  minDelayMs: number;
  maxRetries: number;
  userRateLimitPerHour: number;
  workspaceRateLimitPerHour: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: null;
  estimatedCostInr: null;
  costDisclaimer: string;
  byAgent: {
    agentName: string;
    total: number;
    success: number;
    failed: number;
    rateLimitErrors: number;
    retries: number;
    estimatedTokens: number;
  }[];
  recentRequests: {
    requestId: string;
    workspaceId: string;
    agentName: string;
    operation: string;
    provider: 'gemini';
    model: string;
    keySource: 'platform' | 'byok' | 'none';
    status: 'success' | 'error' | 'cancelled';
    errorCode?: string;
    httpStatus?: number;
    retryCount: number;
    queueWaitMs: number;
    latencyMs: number;
    estimatedInputTokens: number;
    estimatedOutputTokens: number;
    timestamp: string;
  }[];
}

export interface BackendHealthStatus {
  status: string;
  authMode: string;
  databaseMode: string;
  aiProvider: string;
  aiProviderStatus: ProviderHealthInfo;
  executionBackendConnected: boolean;
  firebaseConnected: boolean;
  firebaseStatus?: string;
  emailDeliveryConnected: boolean;
  emailDeliveryConfigured?: boolean;
  emailDeliveryStatus?: string;
  timestamp: string;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  requireApprovalBeforeExternal: boolean;
  notifyOnTaskReview: boolean;
  strictCreditCap: boolean;
  defaultTimezone: string;
  defaultExecutionMode: ExecutionMode;
}

export interface AppState {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  agents: AIAgent[];
  projects: Project[];
  invitations: WorkspaceInvitation[];
  taskComments: TaskComment[];
  messages: ChatMessage[];
  notifications: WorkspaceNotification[];
  reviews: ReviewRecord[];
  tasks: TaskItem[];
  plans: WorkPlan[];
  agentOutputs: AgentOutput[];
  executionLogs: ExecutionLog[];
  usageRecords: UsageRecord[];
  workflows: WorkflowDraft[];
  workflowHistory: WorkflowHistoryEntry[];
  members: HumanMember[];
  auditLogs: AuditLogEntry[];
  approvalRequests: ExternalApprovalRequest[];
  settings: AppSettings;
}

// ---------------------------------------------------------------------------
// Phase 5: Self-Healing AI & Workflow Doctor Types
// ---------------------------------------------------------------------------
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
  failedNodeType: WorkflowNodeType | 'system';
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
  recoverySuccessRate: number | null; // null => "Not enough data"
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

export interface WorkflowDoctorState {
  workspaceId: string;
  persistenceMode: 'server_json_store';
  firebaseConnected: false;
  mlPredictionActive: false;
  workflow_failures: WorkflowFailureRecord[];
  workflow_diagnostics: WorkflowDiagnosticRecord[];
  repair_suggestions: RepairSuggestionRecord[];
  repair_approvals: RepairApprovalRecord[];
  recovery_attempts: RecoveryAttemptRecord[];
  incidents: IncidentRecord[];
  workflow_health_records: WorkflowHealthRecord;
  monitoring_settings: MonitoringSettings;
  doctor_notifications: DoctorNotificationEvent[];
  doctor_audit_log: DoctorAuditEvent[];
  workflow_snapshots_count: number;
}

// ---------------------------------------------------------------------------
// Voice Command Center Types
// ---------------------------------------------------------------------------
export type VoiceMode = 'voice_command' | 'ai_manager' | 'team_meeting';

export type MeetingRoomMode = 'business' | 'chill' | 'study';

export type VoiceSpeakerType = 'user' | 'manager' | 'agent' | 'system';

export type VoiceLanguageCode =
  | 'en-US'
  | 'en-IN'
  | 'hi-IN'
  | 'hinglish'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'ja-JP'
  | 'ar-SA'
  | 'pt-BR';

export type VoiceActionType =
  | 'create_team'
  | 'add_agent'
  | 'create_project'
  | 'assign_task'
  | 'check_progress'
  | 'generate_report'
  | 'find_member'
  | 'ask_agent'
  | 'start_meeting'
  | 'end_meeting'
  | 'summarize_meeting'
  | 'create_tasks_from_meeting'
  | 'create_workflow'
  | 'start_workflow'
  | 'pause_workflow'
  | 'resume_workflow'
  | 'check_automation_status'
  | 'review_failed_tasks'
  | 'retry_failed_task'
  | 'summarize_today'
  | 'stop_listening'
  | 'external_email_or_message'
  | 'delete_record'
  | 'spend_money'
  | 'publish_content'
  | 'security_change'
  | 'irreversible_action'
  | 'none';

export interface VoiceActionProposal {
  id: string;
  actionType: VoiceActionType;
  label: string;
  summary: string;
  riskLevel: 'safe' | 'requires_confirmation';
  requiresConfirmation: boolean;
  confirmationReason?: string;
  params: {
    name?: string;
    title?: string;
    description?: string;
    assigneeRole?: string;
    assigneeName?: string;
    agentRole?: string;
    agentName?: string;
    teamName?: string;
    priority?: TaskPriority;
    workflowName?: string;
    executionId?: string;
    triggerType?: string;
    query?: string;
    question?: string;
    meetingObjective?: string;
  };
  status: 'ready' | 'pending_confirmation' | 'executed' | 'blocked' | 'cancelled';
  executionResult?: string;
}

export interface VoiceMessageRecord {
  id: string;
  conversationId: string;
  workspaceId: string;
  userId: string;
  speakerType: VoiceSpeakerType;
  speakerName: string;
  agentId?: string;
  agentRole?: string;
  text: string;
  language: VoiceLanguageCode;
  mode: VoiceMode;
  objective?: string;
  clarifyingQuestions?: string[];
  actionProposals?: VoiceActionProposal[];
  provider?: 'gemini' | 'system';
  model?: string;
  estimatedInputTokens?: number;
  estimatedOutputTokens?: number;
  latencyMs?: number;
  timestamp: string;
}

export interface VoiceConversationRecord {
  id: string;
  workspaceId: string;
  userId: string;
  mode: VoiceMode;
  title: string;
  language: VoiceLanguageCode;
  agentId?: string;
  agentName?: string;
  participantAgentIds?: string[];
  turnCount: number;
  maxTurns: number;
  status: 'active' | 'completed' | 'stopped';
  summary?: string;
  messages: VoiceMessageRecord[];
  createdAt: string;
  updatedAt: string;
  persistenceSource: 'firestore' | 'local_only';
  persistenceError?: string;
}

export interface VoiceMeetingRecord {
  id: string;
  conversationId: string;
  workspaceId: string;
  userId: string;
  objective: string;
  language: VoiceLanguageCode;
  participantAgentIds: string[];
  participantNames: string[];
  turns: VoiceMessageRecord[];
  summary: string;
  status: 'completed' | 'stopped' | 'blocked';
  maxTurns: number;
  totalEstimatedTokens: number;
  createdAt: string;
  updatedAt: string;
  persistenceSource: 'firestore' | 'local_only';
  persistenceError?: string;
}

export interface VoiceProviderStatus {
  configured: boolean;
  provider: 'gemini' | 'unconfigured';
  model: string;
  message: string;
  rateLimitPerHour: number;
  timeoutSeconds: number;
  maxMeetingParticipants: number;
  maxMeetingTurns: number;
  ttsModel?: string;
  ttsVoices?: string[];
  ttsSupported?: boolean;
  queueWaiting?: number;
  queueActive?: boolean;
  cooldownActive?: boolean;
  cooldownSecondsRemaining?: number;
  cooldownCode?: string | null;
  cooldownReason?: string | null;
  webRtcRemoteHumans?: boolean;
  webRtcNote?: string;
  supportedLanguages: { code: VoiceLanguageCode; label: string; nativeLabel: string }[];
}

export type MeetingAvatarState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'responding'
  | 'speaking'
  | 'muted'
  | 'disconnected';

export type MeetingAudioEngine = 'gemini_tts' | 'browser_tts' | 'text_only';

export interface MeetingAgendaItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface MeetingDecisionItem {
  id: string;
  text: string;
  owner?: string;
  createdAt: string;
}

export interface MeetingActionItem {
  id: string;
  title: string;
  description: string;
  assigneeRole?: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  createdInWorkspace?: boolean;
}

export interface MeetingCaptionItem {
  id: string;
  speakerType: 'user' | 'manager' | 'agent' | 'system';
  speakerName: string;
  agentId?: string;
  agentRole?: string;
  text: string;
  language: VoiceLanguageCode;
  audioEngine?: MeetingAudioEngine;
  voiceName?: string;
  timestamp: string;
}

export interface MeetingRoomRecord {
  id: string;
  workspaceId: string;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
  title: string;
  objective: string;
  language: VoiceLanguageCode;
  participantAgentIds: string[];
  participantNames: string[];
  agenda: MeetingAgendaItem[];
  transcript: MeetingCaptionItem[];
  decisions: MeetingDecisionItem[];
  actionItems: MeetingActionItem[];
  summary: string;
  status: 'live' | 'completed' | 'ended_early';
  mode?: 'room' | 'debate';
  debateRounds?: number;
  rollingSummary?: string;
  stopReason?: string;
  startedAt: string;
  endedAt?: string;
  updatedAt: string;
  turnCount: number;
}

export type GlobalMarketplaceCategory =
  | 'Business'
  | 'Marketing'
  | 'Sales'
  | 'Research'
  | 'Content Creation'
  | 'Social Media'
  | 'Customer Support'
  | 'Programming'
  | 'Design'
  | 'Productivity'
  | 'Data Analysis'
  | 'Personal Assistant';

export interface MarketplacePermissionOption {
  id: string;
  label: string;
  description: string;
}

export interface AgentSkillFieldSchema {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'string[]';
  required: boolean;
  description: string;
  example?: string;
}

export interface AgentSkillDef {
  id: string;
  name: string;
  category: 'Formatting' | 'Quality' | 'Data' | 'Productivity' | 'Research';
  description: string;
  requiredPermissions: string[];
  inputSchema: AgentSkillFieldSchema[];
  outputSchema: AgentSkillFieldSchema[];
  instructionSnippet: string;
  sampleInput: Record<string, unknown>;
}

export interface MarketplaceAgentRatingView {
  userId: string;
  userName: string;
  score: number;
  comment: string;
  createdAt: string;
}

export interface GlobalMarketplaceAgent {
  id: string;
  name: string;
  role: string;
  category: GlobalMarketplaceCategory;
  description: string;
  instructions: string;
  capabilities: string[];
  supportedTasks: string[];
  skillIds: string[];
  inputRequirement: string;
  outputRequirement: string;
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  visibility: 'public' | 'private';
  isOfficial: boolean;
  ownerId: string;
  ownerDisplayName: string;
  authorizedWorkspaceIds: string[];
  verifiedExecutionStatus: 'unverified' | 'verified';
  lastExecutedAt?: string;
  lastExecutionMode?: 'live' | 'demo_simulated';
  executionCount: number;
  installCount: number;
  ratings: MarketplaceAgentRatingView[];
  averageRating: number | null;
  ratingCount: number;
  reportCount: number;
  userRating?: number;
  isOwner: boolean;
  createdAt: string;
  updatedAt: string;
}

export type IntegrationCenterCategory =
  | 'Email'
  | 'Calendar'
  | 'Cloud Storage'
  | 'Project Management'
  | 'Communication'
  | 'Documents'
  | 'CRM'
  | 'Social Media'
  | 'Developer Tools'
  | 'Webhooks'
  | 'Custom APIs';

export type CatalogConnectionStatus =
  | 'connected'
  | 'partial'
  | 'disconnected'
  | 'requires_credentials';

export interface CatalogIntegrationItem {
  id: string;
  name: string;
  category: IntegrationCenterCategory;
  status: CatalogConnectionStatus;
  authKind: 'oauth' | 'api_key' | 'webhook' | 'built_in' | 'custom_api';
  summary: string;
  capabilities: string[];
  permissions: string[];
  externalAccountRequired: boolean;
  paidPlanNote?: string;
  setupNote?: string;
  aiToolEnabled: boolean;
  requiresApprovalForWrite: boolean;
}

export interface CustomApiConnectionView {
  id: string;
  workspaceId: string;
  name: string;
  category: IntegrationCenterCategory;
  description: string;
  baseUrl: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  authType: 'none' | 'bearer' | 'api_key' | 'basic';
  authHeaderName: string;
  defaultParams: Record<string, string>;
  hasSecret: boolean;
  secretHint: string | null;
  permissions: string[];
  requiresApproval: boolean;
  status: 'connected' | 'disconnected' | 'error' | 'expired';
  persistenceMode: 'persistent_encrypted' | 'memory_encrypted';
  lastVerifiedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationLogEntryView {
  id: string;
  workspaceId: string;
  integrationId: string;
  integrationName: string;
  action: 'connect' | 'verify' | 'execute' | 'webhook_trigger' | 'disconnect' | 'reconnect' | 'delete' | 'blocked';
  status: 'success' | 'error' | 'blocked';
  httpStatus?: number;
  durationMs?: number;
  summary: string;
  actorName: string;
  createdAt: string;
}

export type CommandCenterDateRange = '7d' | '30d' | '90d' | 'all';
export type CommandCenterExportDataset = 'overview' | 'tasks' | 'workflows' | 'agents' | 'audit';

export interface CommandCenterAuditEntryView {
  id: string;
  workspaceId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  outcome: 'allowed' | 'blocked' | 'error';
  detail: string;
  timestamp: string;
}

export interface CommandCenterSnapshotView {
  workspaceId: string;
  generatedAt: string;
  appliedFilters: {
    dateRange: CommandCenterDateRange;
    startDate: string | null;
    endDate: string | null;
    teamId: string | null;
    projectId: string | null;
    agentId: string | null;
  };
  capabilities: {
    presenceTrackingSupported: false;
    presenceNote: string;
    backgroundSchedulerActive: false;
    schedulerNote: string;
    aiQueueActive: boolean;
    aiQueueWaiting: number;
    serverAuthoritativeSources: string[];
  };
  kpis: {
    totalTeams: number;
    activeAgents: number;
    totalAgents: number;
    runningTasks: number;
    completedTasks: number;
    failedTasks: number;
    pendingApprovals: number;
    activeAutomations: number;
    totalWorkflows: number;
  };
  taskAnalytics: {
    totalTasks: number;
    completedTasks: number;
    failedTasks: number;
    runningTasks: number;
    pendingTasks: number;
    completionRate: number | null;
    failureRate: number | null;
    avgExecutionMs: number | null;
    timedRunsCount: number;
    tasksByProject: {
      projectId: string;
      projectName: string;
      total: number;
      completed: number;
      failed: number;
      running: number;
      pending: number;
    }[];
    tasksByAgent: {
      agentId: string;
      agentName: string;
      total: number;
      completed: number;
      failed: number;
      running: number;
      avgDurationMs: number | null;
    }[];
    dailyActivity: {
      date: string;
      tasksCompleted: number;
      tasksFailed: number;
      workflowRuns: number;
      workflowFailed: number;
    }[];
    weeklyComparison: {
      label: string;
      currentCompleted: number;
      previousCompleted: number;
      completedDelta: number;
      currentFailed: number;
      previousFailed: number;
      currentWorkflowRuns: number;
      previousWorkflowRuns: number;
      workflowRunsDelta: number;
    };
  };
  automationAnalytics: {
    totalWorkflows: number;
    activeWorkflows: number;
    totalRuns: number;
    successfulRuns: number;
    failedRuns: number;
    cancelledRuns: number;
    pausedRuns: number;
    waitingApprovalRuns: number;
    totalRetries: number;
    avgDurationMs: number | null;
    lastExecutionAt: string | null;
    backgroundSchedulerActive: false;
    schedules: {
      id: string;
      workflowId: string;
      workflowName: string;
      frequency: string;
      status: string;
      timezone: string;
      lastRunAt: string | null;
      nextRunAt: string | null;
      calculatedOnly: true;
    }[];
    executions: {
      id: string;
      workflowId: string;
      workflowName: string;
      triggerEvent: string;
      executionMode: string;
      status: string;
      retryCount: number;
      maxRetries: number;
      durationMs: number;
      stepsTotal: number;
      stepsCompleted: number;
      stepsFailed: number;
      errorMessage: string | null;
      actorName: string;
      startedAt: string;
      completedAt: string | null;
      canPause: boolean;
      canResume: boolean;
      canCancel: boolean;
      canRetry: boolean;
    }[];
  };
  agentPerformance: {
    agentId: string;
    name: string;
    role: string;
    department: string;
    configuredStatus: string;
    presenceTrackingSupported: false;
    presenceLabel: string;
    assignedTasks: number;
    queuedTasks: number;
    runningTasks: number;
    completedTasks: number;
    failedTasks: number;
    avgExecutionMs: number | null;
    lastExecutionAt: string | null;
    recentErrors: {
      message: string;
      taskTitle: string;
      timestamp: string;
    }[];
  }[];
  monitoring: {
    currentlyExecutingTasks: {
      id: string;
      title: string;
      assigneeName: string;
      projectId: string | null;
      status: string;
      priority: string;
      startedOrUpdatedAt: string;
    }[];
    queuedTasks: {
      id: string;
      title: string;
      assigneeName: string;
      assigneeId: string;
      projectId: string | null;
      status: string;
      priority: string;
    }[];
    failedExecutions: {
      id: string;
      kind: 'workflow' | 'task';
      title: string;
      actorOrAgent: string;
      errorMessage: string;
      timestamp: string;
      canRetry: boolean;
    }[];
    pendingApprovals: {
      id: string;
      kind: 'workflow' | 'task';
      title: string;
      detail: string;
      requestedAt: string;
      reviewerRole: string;
    }[];
  };
  recentActivity: {
    id: string;
    source: 'workflow' | 'task_log' | 'ai_engine' | 'integration' | 'audit';
    title: string;
    status: string;
    detail: string;
    actor: string;
    timestamp: string;
  }[];
  auditLogs: CommandCenterAuditEntryView[];
}

// ---------------------------------------------------------------------------
// Self-Improving AI Workforce Types
// ---------------------------------------------------------------------------
export interface WorkQualityCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface WorkQualityEvaluation {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId: string;
  agentName: string;
  agentRole: string;
  requirements: string;
  outputSnippet: string;
  mode: 'deterministic' | 'ai_assisted';
  isSimulatedOutput: boolean;
  score: number;
  status: 'Passed' | 'Needs Review' | 'Failed';
  checks: WorkQualityCheckItem[];
  missingItems: string[];
  errorsFound: string[];
  incompleteAspects: string[];
  explanation: string;
  evaluatedBy: string;
  createdAt: string;
}

export type FeedbackDecisionType = 'Approved' | 'Rejected' | 'Changes Requested' | 'Correction';

export interface HumanFeedbackEntry {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId: string;
  agentName: string;
  decision: FeedbackDecisionType;
  notes: string;
  revisionInstructions?: string;
  aiConclusion?: string;
  correctedConclusion?: string;
  pinnedToMemory: boolean;
  memoryEntryId?: string;
  reviewerName: string;
  reviewerRole: string;
  createdAt: string;
}

export interface AgentPerformanceSummary {
  agentId: string;
  agentName: string;
  totalEvaluations: number;
  averageQualityScore: number | null;
  passedCount: number;
  needsReviewCount: number;
  failedEvalCount: number;
  approvalCount: number;
  rejectionCount: number;
  revisionCount: number;
  correctionCount: number;
  approvalRate: number | null;
  strengths: string[];
  weaknesses: string[];
  recurringFailures: string[];
  recommendedTaskHints: string[];
}

export interface ImprovementProposal {
  id: string;
  workspaceId: string;
  kind: 'instruction_update' | 'task_reassignment' | 'guardrail_note';
  targetAgentId: string;
  targetAgentName: string;
  suggestedAgentId?: string;
  suggestedAgentName?: string;
  title: string;
  rationale: string;
  evidenceCount: number;
  proposedInstruction?: string;
  status: 'Pending Approval' | 'Approved & Applied' | 'Rejected';
  createdBy: string;
  decidedBy?: string;
  decidedRole?: string;
  decisionNote?: string;
  appliedMemoryId?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface WeeklyLearningReport {
  id: string;
  workspaceId: string;
  weekStart: string;
  weekEnd: string;
  generatedAt: string;
  generatedBy: string;
  mode: 'deterministic';
  summary: string;
  totalEvaluated: number;
  averageScore: number | null;
  previousWeekAverageScore: number | null;
  scoreDelta: number | null;
  totalFeedback: number;
  approvalRate: number | null;
  failureCount: number;
  recurringProblems: string[];
  improvements: string[];
  unresolvedIssues: string[];
  agentHighlights: {
    agentId: string;
    agentName: string;
    evaluations: number;
    avgScore: number | null;
    approvals: number;
    rejections: number;
  }[];
}

export interface LearningActivityLog {
  id: string;
  workspaceId: string;
  actor: string;
  actorRole: string;
  action: string;
  category: 'evaluation' | 'feedback' | 'correction' | 'proposal' | 'approval' | 'report';
  detail: string;
  timestamp: string;
}

export interface WorkforceLearningSnapshot {
  workspaceId: string;
  evaluations: WorkQualityEvaluation[];
  feedback: HumanFeedbackEntry[];
  proposals: ImprovementProposal[];
  weeklyReports: WeeklyLearningReport[];
  activityLogs: LearningActivityLog[];
  agentPerformance: AgentPerformanceSummary[];
  disclaimer: string;
}

// ---------------------------------------------------------------------------
// Social Media Command Center Types
// ---------------------------------------------------------------------------
export type SocialPlatformId =
  | 'instagram'
  | 'facebook_pages'
  | 'youtube'
  | 'linkedin'
  | 'pinterest'
  | 'x';

export interface SocialPlatformInfo {
  id: SocialPlatformId;
  name: string;
  shortName: string;
  authStandard: 'OAuth 2.0' | 'OAuth 2.0 + PKCE';
  scopes: string[];
  configured: boolean;
  missingEnvVars: string[];
  requiredClientIdEnvVars: string[];
  requiredClientSecretEnvVars: string[];
  callbackUrl: string;
  maxCharacters: number;
  rateLimitPerHour: number;
  supportsDirectTextPost: boolean;
  mediaNote: string;
  developerPortalUrl: string;
  requiredReviewNote: string;
  apiTierNote: string;
  connectedCount: number;
}

export interface SocialAiRoleInfo {
  id: string;
  name: string;
  role: string;
  department: string;
  specialty: string;
  instructions: string;
  capabilities: string[];
  tools: string[];
}

export interface SocialAccountInfo {
  id: string;
  workspaceId: string;
  platform: SocialPlatformId;
  status: 'connected' | 'expired' | 'disconnected' | 'error';
  accountId: string;
  accountName: string;
  accountHandle: string;
  profileImageUrl?: string;
  pageOrChannelId?: string;
  boardId?: string;
  permissions: string[];
  tokenExpiresAt?: string;
  isTokenExpired: boolean;
  hasRefreshToken: boolean;
  vaultMode: 'persistent_encrypted' | 'memory_encrypted';
  lastError?: string;
  connectedBy: string;
  connectedAt: string;
  updatedAt: string;
}

export type SocialPostStatus =
  | 'draft'
  | 'pending_approval'
  | 'scheduled'
  | 'paused'
  | 'publishing'
  | 'published'
  | 'failed'
  | 'cancelled';

export interface SocialPostItem {
  id: string;
  workspaceId: string;
  platform: SocialPlatformId;
  accountId?: string;
  title?: string;
  content: string;
  hashtags: string[];
  mediaUrl?: string;
  boardId?: string;
  sourceAgentRole?: string;
  contentType: 'post' | 'caption' | 'thread' | 'video_metadata' | 'pin' | 'adapted';
  status: SocialPostStatus;
  requiresApproval: boolean;
  approvalStatus: 'Pending' | 'Approved' | 'Rejected';
  approvedBy?: string;
  approvedAt?: string;
  approvalNote?: string;
  scheduledAt?: string;
  publishedAt?: string;
  externalPostId?: string;
  externalPostUrl?: string;
  idempotencyKey: string;
  retryCount: number;
  maxRetries: number;
  nextRetryAt?: string;
  lastError?: string;
  lastErrorType?: 'temporary' | 'permanent' | 'duplicate' | 'policy' | 'missing_auth';
  recurringRuleId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringSocialWorkflow {
  id: string;
  workspaceId: string;
  name: string;
  platforms: SocialPlatformId[];
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly';
  timeOfDayUtc: string;
  topicPillar: string;
  contentTemplate: string;
  hashtags: string[];
  requiresApproval: boolean;
  paused: boolean;
  lastRunAt?: string;
  nextRunAt: string;
  runsCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SocialAnalyticsSnapshot {
  id: string;
  workspaceId: string;
  accountId: string;
  platform: SocialPlatformId;
  accountName: string;
  source: 'official_api';
  followers?: number | null;
  postsCount?: number | null;
  impressions?: number | null;
  engagementCount?: number | null;
  viewsCount?: number | null;
  note?: string;
  fetchedAt: string;
}

export interface SocialActivityLog {
  id: string;
  workspaceId: string;
  level: 'info' | 'warning' | 'error' | 'success';
  category: 'oauth' | 'approval' | 'schedule' | 'publish' | 'retry' | 'duplicate' | 'alert' | 'analytics' | 'ai';
  platform?: SocialPlatformId;
  postId?: string;
  actor: string;
  message: string;
  timestamp: string;
}

export interface SocialCommandCenterSnapshot {
  workspaceId: string;
  tokenVaultMode: 'persistent_encrypted' | 'memory_encrypted';
  geminiConfigured: boolean;
  scheduler: {
    mode: 'in_process_interval';
    isRunning: boolean;
    intervalSeconds: number;
    lastTickAt: string | null;
    lastProcessedCount: number;
    dueScheduledCount: number;
    pendingRetryCount: number;
    alwaysOnExternalCronAttached: boolean;
    note: string;
  };
  platforms: SocialPlatformInfo[];
  aiRoles: SocialAiRoleInfo[];
  accounts: SocialAccountInfo[];
  posts: SocialPostItem[];
  recurringRules: RecurringSocialWorkflow[];
  analytics: SocialAnalyticsSnapshot[];
  logs: SocialActivityLog[];
  alerts: {
    postId: string;
    platform: SocialPlatformId;
    title: string;
    error: string;
    errorType?: string;
    nextRetryAt?: string;
    retryCount: number;
    updatedAt: string;
  }[];
  summary: {
    connectedAccounts: number;
    scheduledPosts: number;
    publishedPosts: number;
    failedPosts: number;
    pendingApprovals: number;
    pausedPosts: number;
    activeWorkflows: number;
  };
}
