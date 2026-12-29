export type CanonicalRole = 'Owner' | 'Admin' | 'Manager' | 'Member' | 'Contributor' | 'Reviewer' | 'Guest' | 'Viewer';

export type WorkspaceAction =
  | 'edit_workspace'
  | 'manage_billing'
  | 'manage_security'
  | 'invite_member'
  | 'remove_member'
  | 'change_role'
  | 'configure_agents'
  | 'create_project'
  | 'edit_project'
  | 'assign_task'
  | 'update_assigned_task'
  | 'review_work'
  | 'send_message'
  | 'comment_task'
  | 'manage_workflows'
  | 'activate_workflow'
  | 'execute_workflow'
  | 'approve_workflow'
  | 'diagnose_workflow'
  | 'propose_repair'
  | 'approve_repair'
  | 'manage_incidents'
  | 'manage_monitoring'
  | 'rollback_workflow';

const ROLE_LEVEL: Record<CanonicalRole, number> = {
  Owner: 4,
  Admin: 3,
  Manager: 2,
  Member: 1,
  Contributor: 1,
  Reviewer: 1,
  Guest: 0,
  Viewer: 0,
};

const ACTION_RULES: Record<WorkspaceAction, CanonicalRole[]> = {
  edit_workspace: ['Owner', 'Admin'],
  manage_billing: ['Owner'],
  manage_security: ['Owner'],
  invite_member: ['Owner', 'Admin'],
  remove_member: ['Owner', 'Admin'],
  change_role: ['Owner', 'Admin'],
  configure_agents: ['Owner', 'Admin'],
  create_project: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor'],
  edit_project: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor'],
  assign_task: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor'],
  update_assigned_task: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor'],
  review_work: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer'],
  send_message: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer'],
  comment_task: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer'],
  manage_workflows: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor'],
  activate_workflow: ['Owner', 'Admin'],
  execute_workflow: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor'],
  approve_workflow: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer'],
  diagnose_workflow: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer'],
  propose_repair: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor'],
  approve_repair: ['Owner', 'Admin'],
  manage_incidents: ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer'],
  manage_monitoring: ['Owner', 'Admin'],
  rollback_workflow: ['Owner', 'Admin'],
};

export function normalizeRole(raw: unknown): CanonicalRole {
  const valid: CanonicalRole[] = [
    'Owner',
    'Admin',
    'Manager',
    'Member',
    'Contributor',
    'Reviewer',
    'Guest',
    'Viewer',
  ];
  if (typeof raw === 'string' && valid.includes(raw as CanonicalRole)) {
    return raw as CanonicalRole;
  }
  return 'Guest';
}

export function authorizeWorkspaceAction(
  actorRoleRaw: unknown,
  action: WorkspaceAction,
  targetRoleRaw?: unknown
): { allowed: boolean; actorRole: CanonicalRole; reason?: string } {
  const actorRole = normalizeRole(actorRoleRaw);
  const allowedRoles = ACTION_RULES[action];
  if (!allowedRoles || !allowedRoles.includes(actorRole)) {
    return {
      allowed: false,
      actorRole,
      reason: `Role "${actorRole}" is not authorized to perform "${action}". Required: ${allowedRoles.join(', ')}.`,
    };
  }
  if ((action === 'invite_member' || action === 'change_role' || action === 'remove_member') && targetRoleRaw) {
    const targetRole = normalizeRole(targetRoleRaw);
    if (targetRole === 'Owner' && actorRole !== 'Owner') {
      return {
        allowed: false,
        actorRole,
        reason: 'Only a workspace Owner can assign or modify the Owner role.',
      };
    }
    if (ROLE_LEVEL[actorRole] < ROLE_LEVEL[targetRole]) {
      return {
        allowed: false,
        actorRole,
        reason: `Role "${actorRole}" cannot manage a higher-privilege role "${targetRole}".`,
      };
    }
  }
  return { allowed: true, actorRole };
}

export function isValidWorkspaceAction(raw: unknown): raw is WorkspaceAction {
  return typeof raw === 'string' && raw in ACTION_RULES;
}
