import { WorkflowActionKind, WorkflowDraft, WorkflowNode, WorkspaceRole } from '../types';

export const TRIGGER_LABELS: Record<string, string> = {
  manual: 'When you click Run',
  scheduled: 'On a schedule (manual run until background cron is connected)',
  task_created: 'When a new task is created',
  task_status_changed: 'When a task status changes',
  task_overdue: 'When a task becomes overdue',
  project_created: 'When a new project is created',
  agent_task_completed: 'When an AI agent finishes a task',
  human_approval_received: 'When a human reviewer approves',
  customer_created: 'When a new customer/contact is added',
  customer_followup_due: 'When a customer follow-up is due',
  order_status_changed: 'When a sales order stage changes',
  social_post_published: 'When a social post is published',
  campaign_launched: 'When a marketing campaign is launched',
  workspace_event: 'When a workspace event occurs',
};

export const ACTION_LABELS: Record<WorkflowActionKind | string, string> = {
  create_task: 'Create a workspace task',
  update_task: 'Update an existing task',
  assign_task: 'Assign a task to a teammate',
  assign_ai_agent: 'Assign a task to an AI agent',
  add_task_comment: 'Add a comment to a task',
  create_project: 'Create a new project',
  update_project: 'Update project details',
  generate_ai_content: 'Generate draft content with AI',
  request_human_approval: 'Pause for human approval',
  create_notification: 'Send an in-app notification',
  send_internal_message: 'Post a message in Team Chat',
  create_social_draft: 'Save a social post draft (requires approval before publishing)',
  upsert_customer_record: 'Save or update a customer contact & follow-up draft',
  create_sales_order: 'Create a sales order record',
  update_order_status: 'Update a sales order stage',
  create_marketing_campaign: 'Create a marketing campaign draft (budget approval required)',
  generate_business_report: 'Generate a live business & marketing snapshot report',
  external_email: 'Send an external email (blocked until configured)',
  external_slack: 'Post to Slack (blocked until configured)',
  external_webhook: 'Call an external webhook (blocked until configured)',
  external_payment: 'Trigger a payment action (blocked until configured)',
  external_social_publish: 'Publish externally via Social Center (approval required)',
};

export const ROLE_SUMMARY: Record<
  WorkspaceRole,
  {
    short: string;
    canInvite: boolean;
    canManageAgents: string;
    canManageWorkflows: string;
    canApproveExternal: string;
    canViewAudit: string;
  }
> = {
  Owner: {
    short: 'Full control over workspace settings, members, billing, agents, and automations.',
    canInvite: true,
    canManageAgents: 'Full',
    canManageWorkflows: 'Full (create, activate, pause, delete)',
    canApproveExternal: 'Yes',
    canViewAudit: 'Full',
  },
  Admin: {
    short: 'Manage team members, invitations, AI agents, and active automations.',
    canInvite: true,
    canManageAgents: 'Full',
    canManageWorkflows: 'Full (create, activate, pause, delete)',
    canApproveExternal: 'Yes',
    canViewAudit: 'Full',
  },
  Manager: {
    short: 'Coordinate projects, draft agents and workflows, and review deliverables.',
    canInvite: false,
    canManageAgents: 'Draft & Edit',
    canManageWorkflows: 'Draft & Validate',
    canApproveExternal: 'Optional',
    canViewAudit: 'Read',
  },
  Member: {
    short: 'Work on assigned tasks, collaborate in chat, and draft automations.',
    canInvite: false,
    canManageAgents: 'Read',
    canManageWorkflows: 'Draft Only',
    canApproveExternal: 'No',
    canViewAudit: 'Own Only',
  },
  Contributor: {
    short: 'Contribute to assigned tasks and collaborate with teammates.',
    canInvite: false,
    canManageAgents: 'Read',
    canManageWorkflows: 'Draft Only',
    canApproveExternal: 'No',
    canViewAudit: 'Own Only',
  },
  Reviewer: {
    short: 'Review and approve AI deliverables and task outputs.',
    canInvite: false,
    canManageAgents: 'Read',
    canManageWorkflows: 'Read',
    canApproveExternal: 'Deliverables',
    canViewAudit: 'Read',
  },
  Viewer: {
    short: 'Read-only access to workspace progress, tasks, and agents.',
    canInvite: false,
    canManageAgents: 'Read',
    canManageWorkflows: 'Read',
    canApproveExternal: 'No',
    canViewAudit: 'No',
  },
  Guest: {
    short: 'Limited view-only access to shared items.',
    canInvite: false,
    canManageAgents: 'Read',
    canManageWorkflows: 'Read',
    canApproveExternal: 'No',
    canViewAudit: 'No',
  },
};

export interface SensitiveActionWarning {
  nodeLabel: string;
  reason: string;
  severity: 'external' | 'message' | 'data';
}

const EXTERNAL_ACTION_KINDS = new Set<string>([
  'external_email',
  'external_slack',
  'external_webhook',
  'external_payment',
  'external_social_publish',
]);

const MESSAGE_ACTION_KINDS = new Set<string>([
  'send_internal_message',
  'create_notification',
]);

const DATA_WRITE_ACTION_KINDS = new Set<string>([
  'create_task',
  'update_task',
  'assign_task',
  'assign_ai_agent',
  'add_task_comment',
  'create_project',
  'update_project',
  'create_social_draft',
  'upsert_customer_record',
  'create_sales_order',
  'update_order_status',
  'create_marketing_campaign',
]);

/**
 * Returns every action in a workflow that sends messages, modifies workspace data,
 * invites people, or attempts an external action so the UI can require confirmation
 * before running it.
 */
export function getSensitiveWorkflowActions(nodes: WorkflowNode[]): SensitiveActionWarning[] {
  const warnings: SensitiveActionWarning[] = [];
  for (const node of nodes) {
    const kind = node.actionKind || '';
    if (node.externalAction || EXTERNAL_ACTION_KINDS.has(kind)) {
      warnings.push({
        nodeLabel: node.label || 'External step',
        reason: ACTION_LABELS[kind] || 'Attempts an external integration action (will stay blocked if unconfigured).',
        severity: 'external',
      });
      continue;
    }
    if (node.type === 'notification' || MESSAGE_ACTION_KINDS.has(kind)) {
      warnings.push({
        nodeLabel: node.label || 'Message step',
        reason:
          node.type === 'notification'
            ? 'Sends an in-app notification to workspace members.'
            : ACTION_LABELS[kind] || 'Sends a message to teammates.',
        severity: 'message',
      });
      continue;
    }
    if (DATA_WRITE_ACTION_KINDS.has(kind)) {
      warnings.push({
        nodeLabel: node.label || 'Data update step',
        reason: ACTION_LABELS[kind] || 'Creates or updates workspace records.',
        severity: 'data',
      });
    }
  }
  return warnings;
}

/**
 * Summarizes a workflow's trigger, action steps, and expected outcome in plain English.
 */
export function describeWorkflowFlow(wf: Pick<WorkflowDraft, 'triggerType' | 'nodes'>): {
  triggerText: string;
  actionSteps: string[];
  expectedResult: string;
} {
  const triggerNode = wf.nodes.find((n) => n.type === 'trigger' || n.type === 'schedule');
  const triggerKey =
    triggerNode?.type === 'schedule'
      ? 'scheduled'
      : triggerNode?.triggerType || wf.triggerType || 'manual';
  const triggerText = TRIGGER_LABELS[triggerKey] || triggerNode?.label || 'When started manually';

  const actionSteps: string[] = [];
  for (const n of wf.nodes) {
    if (n.type === 'trigger' || n.type === 'schedule' || n.type === 'end') continue;
    if (n.type === 'action' && n.actionKind) {
      actionSteps.push(ACTION_LABELS[n.actionKind] || n.label);
    } else if (n.type === 'approval') {
      actionSteps.push(`Pause for ${n.reviewerRole || 'Manager'} approval`);
    } else if (n.type === 'notification') {
      actionSteps.push(`Send in-app alert: ${n.notificationTitle || n.label}`);
    } else if (n.type === 'agent') {
      actionSteps.push(`Run ${n.agentRole || n.agentName || 'AI agent'} (${n.label})`);
    } else if (n.type === 'condition') {
      actionSteps.push(`Check condition: ${n.label}`);
    } else {
      actionSteps.push(n.label);
    }
  }

  const hasApproval = wf.nodes.some((n) => n.type === 'approval');
  const hasExternal = wf.nodes.some(
    (n) => n.externalAction || (n.actionKind && EXTERNAL_ACTION_KINDS.has(n.actionKind))
  );
  const expectedResult = hasExternal
    ? 'Runs supported steps and safely blocks any unconfigured external action.'
    : hasApproval
    ? 'Completes initial steps, then pauses until a reviewer approves before finishing.'
    : actionSteps.length > 0
    ? `Executes ${actionSteps.length} step${actionSteps.length === 1 ? '' : 's'} and saves the result in Execution History.`
    : 'Records a completed run in Execution History.';

  return { triggerText, actionSteps, expectedResult };
}

/**
 * Converts technical backend/network errors into plain-language explanations with retry guidance.
 */
export function toFriendlyError(raw: string | null | undefined): {
  summary: string;
  guidance: string;
} {
  const msg = (raw || '').trim();
  const lower = msg.toLowerCase();

  if (!msg) {
    return {
      summary: 'Something went wrong while completing this request.',
      guidance: 'Wait a moment and try again. If the issue keeps happening, check your connection.',
    };
  }
  if (lower.includes('auth_required') || lower.includes('401') || lower.includes('sign in') || lower.includes('unauthorized')) {
    return {
      summary: 'Please sign in to continue.',
      guidance: 'Your session may have expired. Sign in again and retry your action.',
    };
  }
  if (
    lower.includes('role_forbidden') ||
    lower.includes('only workspace owner') ||
    lower.includes('only owner') ||
    lower.includes('owner or admin') ||
    lower.includes('insufficient role')
  ) {
    return {
      summary: 'Your current role does not allow this action.',
      guidance: 'Ask a Workspace Owner or Admin to perform this step or update your role.',
    };
  }
  if (lower.includes('workspace_forbidden') || lower.includes('permission_denied') || lower.includes('permission-denied') || lower.includes('403')) {
    return {
      summary: 'You do not have access to this workspace resource.',
      guidance: 'Confirm you selected the right workspace and are an active member.',
    };
  }
  if (lower.includes('quota') || lower.includes('rate limit') || lower.includes('429') || lower.includes('too many')) {
    return {
      summary: 'Usage limit reached for now.',
      guidance: 'Wait a short while before retrying, or switch to Demo mode for quick previews.',
    };
  }
  if (lower.includes('email_not_configured') || lower.includes('503') && lower.includes('email')) {
    return {
      summary: 'Email delivery is not set up yet.',
      guidance: 'The invitation was saved inside the app. Add a Resend or SendGrid key later to send emails.',
    };
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('unreachable') || lower.includes('failed to fetch') || lower.includes('network')) {
    return {
      summary: 'Could not reach the server.',
      guidance: 'Check your internet connection and click Try Again.',
    };
  }
  if (lower.includes('active workflow') || lower.includes('max active')) {
    return {
      summary: 'You reached the limit of active automations for this workspace.',
      guidance: 'Pause an existing active automation before activating a new one.',
    };
  }
  if (lower.includes('json')) {
    return {
      summary: 'The test input format could not be read.',
      guidance: 'Make sure the JSON payload has valid quotes, braces, and commas, then run again.',
    };
  }
  if (lower.includes('external') && (lower.includes('not configured') || lower.includes('blocked'))) {
    return {
      summary: 'External integration step was safely blocked.',
      guidance: 'Connect and authorize the external service in Integrations Center before re-running.',
    };
  }
  return {
    summary: msg,
    guidance: 'Review the settings for this step and try again.',
  };
}

export function getAssignableInviteRoles(actorRole: WorkspaceRole): WorkspaceRole[] {
  if (actorRole === 'Owner') {
    return ['Admin', 'Manager', 'Member', 'Reviewer', 'Viewer'];
  }
  if (actorRole === 'Admin') {
    return ['Manager', 'Member', 'Reviewer', 'Viewer'];
  }
  return [];
}
