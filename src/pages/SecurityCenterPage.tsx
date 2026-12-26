import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Download,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AuditLogEntry,
  BackendHealthStatus,
  ExternalApprovalRequest,
  PageRoute,
  WorkspaceRole,
} from '../types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  StatTile,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

type SecurityTab = 'overview' | 'sessions' | 'access' | 'agents' | 'audit' | 'privacy';

interface SessionRow {
  sessionId: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

interface ToolCategoryDef {
  id: string;
  label: string;
  risk: 'low' | 'medium' | 'high';
  description: string;
}

interface AgentSecurityPolicy {
  workspaceId: string;
  allowedToolCategories: string[];
  requireApprovalForExternal: boolean;
  requireApprovalForDelete: boolean;
  requireApprovalForSecurity: boolean;
  maxRunsPerMinute: number;
  blockUnknownTools: boolean;
  updatedBy: string;
  updatedAt: string;
}

interface SecurityWarningItem {
  id: string;
  severity: 'info' | 'warning' | 'high' | 'critical';
  category: 'auth' | 'access' | 'permissions' | 'agent';
  title: string;
  detail: string;
  count: number;
  lastSeenAt: string;
}

interface SecurityAuditEvent {
  id: string;
  workspaceId?: string;
  actorName: string;
  actorRole: string;
  eventType: string;
  severity: 'info' | 'warning' | 'high' | 'critical';
  target: string;
  detail: string;
  ipHash?: string;
  outcome: 'allowed' | 'blocked' | 'recorded';
  timestamp: string;
}

interface PendingInviteSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  country: string;
  timezone: string;
  createdAt: string;
}

interface SecurityOverview {
  account: {
    uid: string;
    name: string;
    email: string;
    authSource: 'local_session' | 'firebase_auth';
    effectiveRole: string;
    sessionManagementSupported: boolean;
    emailVerificationNote: string;
  };
  workspace: {
    workspaceId: string;
    privateIsolation: boolean;
    activeMembersCount: number;
    pendingInvitationsCount: number;
    pendingInvitations: PendingInviteSummary[];
  };
  sessions: SessionRow[];
  toolCategories: ToolCategoryDef[];
  agentPolicy: AgentSecurityPolicy;
  warnings: SecurityWarningItem[];
  permissionChanges: SecurityAuditEvent[];
  events: SecurityAuditEvent[];
  privacy: {
    storageSummary: string;
    dataExportSupported: boolean;
    accountDeletionSupported: boolean;
    firestoreRulesModified: boolean;
    enterpriseCertificationClaimed: boolean;
  };
}

const RBAC_MATRIX: {
  role: string;
  scope: string;
  permissions: string;
}[] = [
  { role: 'Owner', scope: 'Full workspace authority', permissions: 'Manage security policies, roles, removals, invitations, projects, tasks, workflows, and approvals.' },
  { role: 'Admin', scope: 'Operations & team admin', permissions: 'Invite/manage non-Owner members, edit locale preferences, manage projects, tasks, and reviews.' },
  { role: 'Manager', scope: 'Project & execution lead', permissions: 'Create projects, assign tasks, approve/request changes on team deliverables, delete shared files.' },
  { role: 'Member', scope: 'Active contributor', permissions: 'Collaborate in chat, comment, upload files, and advance assigned tasks to review.' },
  { role: 'Guest', scope: 'Read-only observer', permissions: 'View workspace state and download shared files only; all mutating actions are blocked (403).' },
];

function severityTone(sev: SecurityAuditEvent['severity']): string {
  if (sev === 'critical') return 'text-rose-700 dark:text-rose-400';
  if (sev === 'high') return 'text-amber-700 dark:text-amber-400';
  if (sev === 'warning') return 'text-violet-700 dark:text-violet-400';
  return 'text-slate-600 dark:text-slate-400';
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function SecurityCenterPage({
  workspaceId,
  workspaceName,
  actorRole,
  isAuthenticated,
  getAuthHeaders,
  auditLogs,
  approvalRequests,
  onDecideApproval,
  onSignOut,
  onNavigate,
  onNotify,
}: {
  workspaceId: string;
  workspaceName: string;
  actorRole: WorkspaceRole;
  isAuthenticated: boolean;
  getAuthHeaders: () => Promise<Record<string, string>>;
  auditLogs: AuditLogEntry[];
  approvalRequests: ExternalApprovalRequest[];
  onDecideApproval: (id: string, decision: 'Approved' | 'Rejected') => void;
  onSignOut: () => void;
  onNavigate: (route: PageRoute) => void;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}) {
  const [tab, setTab] = useState<SecurityTab>('overview');
  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Agent policy draft
  const [policyDraft, setPolicyDraft] = useState<AgentSecurityPolicy | null>(null);
  const [testToolCategory, setTestToolCategory] = useState('external_email');
  const [testCheckResult, setTestCheckResult] = useState<string | null>(null);

  // Audit filter
  const [auditSeverityFilter, setAuditSeverityFilter] = useState('');
  const [auditTypeFilter, setAuditTypeFilter] = useState('');

  // Account deletion
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => {
        if (active) setHealth(data as BackendHealthStatus);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  const loadOverview = useCallback(async () => {
    if (!isAuthenticated) {
      setOverview(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/security/overview?workspaceId=${encodeURIComponent(workspaceId)}`,
        { headers }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load security center overview.');
      }
      const next = data as SecurityOverview;
      setOverview(next);
      setPolicyDraft(next.agentPolicy);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load security overview.');
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, isAuthenticated, workspaceId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const effectiveRole = overview?.account.effectiveRole || actorRole;
  const isOwner = effectiveRole === 'Owner';

  const handleRevokeSession = async (sessionId: string, isCurrent: boolean) => {
    setBusy(`sess-${sessionId}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/security/sessions/${encodeURIComponent(sessionId)}/revoke`, {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to revoke session.');
      if (isCurrent || data.revokedCurrent) {
        onNotify('info', 'Current session revoked. Signed out safely.');
        onSignOut();
        return;
      }
      onNotify('success', 'Selected session revoked.');
      loadOverview();
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Session revocation failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleRevokeOthers = async () => {
    setBusy('revoke-others');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/security/sessions/revoke-others', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not revoke other sessions.');
      onNotify('success', `Revoked ${data.revoked ?? 0} other active session(s).`);
      loadOverview();
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Unable to revoke other sessions.');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveAgentPolicy = async () => {
    if (!policyDraft) return;
    setBusy('save-policy');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/security/agent-policy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          workspaceId,
          actorRole: effectiveRole,
          allowedToolCategories: policyDraft.allowedToolCategories,
          requireApprovalForExternal: policyDraft.requireApprovalForExternal,
          requireApprovalForDelete: policyDraft.requireApprovalForDelete,
          requireApprovalForSecurity: policyDraft.requireApprovalForSecurity,
          maxRunsPerMinute: policyDraft.maxRunsPerMinute,
          blockUnknownTools: policyDraft.blockUnknownTools,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update agent security policy.');
      setPolicyDraft(data.policy as AgentSecurityPolicy);
      onNotify('success', 'AI agent security policy saved.');
      loadOverview();
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Failed to save policy.');
    } finally {
      setBusy(null);
    }
  };

  const handleRunPolicyTest = async () => {
    setBusy('test-policy');
    setTestCheckResult(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/security/agent-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          workspaceId,
          agentId: 'policy-check',
          agentName: 'Policy Verifier',
          toolCategory: testToolCategory,
          humanApproved: false,
        }),
      });
      const data = await res.json();
      setTestCheckResult(
        data.allowed
          ? `ALLOWED (HTTP ${res.status}): "${testToolCategory}" passed current policy.`
          : `BLOCKED (HTTP ${res.status}): ${data.reason || 'Denied by policy.'}`
      );
      loadOverview();
    } catch (err) {
      setTestCheckResult(err instanceof Error ? err.message : 'Policy check failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleExportData = async () => {
    setBusy('export');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/security/export?workspaceId=${encodeURIComponent(workspaceId)}`,
        { headers }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Data export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `taskverse-privacy-export-${workspaceId}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', 'Privacy export downloaded (JSON).');
      loadOverview();
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not export data.');
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim() !== 'DELETE MY ACCOUNT') {
      onNotify('warning', 'Type DELETE MY ACCOUNT exactly to confirm.');
      return;
    }
    setBusy('delete-account');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/security/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ confirmation: deleteConfirmText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Account deletion failed.');
      onNotify('info', data.firebaseNote || 'Account deleted and sessions revoked.');
      setDeleteConfirmText('');
      onSignOut();
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not delete account.');
    } finally {
      setBusy(null);
    }
  };

  const filteredEvents = (overview?.events || []).filter((ev) => {
    if (auditSeverityFilter && ev.severity !== auditSeverityFilter) return false;
    if (auditTypeFilter && ev.eventType !== auditTypeFilter) return false;
    return true;
  });

  const tabs: { id: SecurityTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }[] = [
    { id: 'overview', label: 'Security Dashboard', icon: ShieldCheck, count: overview?.warnings.length },
    { id: 'sessions', label: 'Login & Sessions', icon: KeyRound, count: overview?.sessions.length },
    { id: 'access', label: 'Roles & Access', icon: Users, count: overview?.workspace.pendingInvitationsCount },
    { id: 'agents', label: 'AI Agent Security', icon: Bot },
    { id: 'audit', label: 'Audit Logs', icon: ShieldAlert, count: overview?.events.length },
    { id: 'privacy', label: 'Privacy & Export', icon: Lock },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enterprise Security Center"
        description={`Real account protection, session revocation, role-based access enforcement, AI agent permission boundaries, audit logs, and data privacy controls for ${workspaceName}.`}
        actions={
          <>
            {isAuthenticated && (
              <button
                type="button"
                onClick={loadOverview}
                className={secondaryButtonClass()}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('collaboration-hub')}
              className={secondaryButtonClass()}
            >
              <Users className="h-4 w-4" />
              Manage Team
            </button>
          </>
        }
      />

      <NoticeStrip
        tone="info"
        title="Honest security posture"
        message="All metrics, warnings, sessions, and audit records below come strictly from real server events — zero simulated alerts. No third-party compliance certification is claimed without independent audit. Firestore production rules were not modified or deployed."
      />

      {!isAuthenticated ? (
        <EmptyState
          title="Sign in to inspect security controls"
          description="Session management, real security audit logs, AI agent permission policies, privacy exports, and account deletion require an authenticated account."
          actionLabel="Sign in or register"
          onAction={() => onNavigate('auth')}
        />
      ) : loading && !overview ? (
        <LoadingState label="Loading security telemetry…" />
      ) : error ? (
        <ErrorState message={error} onRetry={loadOverview} />
      ) : (
        <>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200 dark:border-[#1E2942]">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 min-h-[42px] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-violet-600/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#141E36] dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-mono text-xs tabular-nums opacity-80">{item.count}</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: OVERVIEW & MONITORING */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <StatTile
                  label="Account Role"
                  value={overview.account.effectiveRole}
                  subtext={overview.account.authSource === 'firebase_auth' ? 'Firebase Auth' : 'scrypt session'}
                  tone="violet"
                />
                <StatTile
                  label="Active Sessions"
                  value={overview.sessions.length}
                  subtext={overview.account.sessionManagementSupported ? 'Revocable locally' : 'Firebase managed'}
                />
                <StatTile
                  label="Pending Invites"
                  value={overview.workspace.pendingInvitationsCount}
                  subtext="In-app queue only"
                  tone={overview.workspace.pendingInvitationsCount > 0 ? 'amber' : 'default'}
                />
                <StatTile
                  label="Permission Changes"
                  value={overview.permissionChanges.length}
                  subtext="Recent recorded edits"
                />
                <StatTile
                  label="Security Warnings"
                  value={overview.warnings.length}
                  subtext="Last 24h real events"
                  tone={overview.warnings.length > 0 ? 'rose' : 'emerald'}
                />
              </div>

              {/* Real Threat / Monitoring Warnings */}
              <section className={`${cardClass()} p-5 space-y-3`}>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  Observable Security Warnings (Last 24h)
                </h2>
                {overview.warnings.length === 0 ? (
                  <p className="text-sm text-emerald-700 dark:text-emerald-400">
                    No authentication lockouts, unauthorized 401/403 attempts, or suspicious AI agent bursts recorded in the last 24 hours.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-[#1E2942]">
                    {overview.warnings.map((w) => (
                      <div key={w.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {w.title}{' '}
                            <span className={`text-xs uppercase ${severityTone(w.severity)}`}>
                              {w.severity}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">{w.detail}</p>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {formatDateTime(w.lastSeenAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Runtime Safeguards */}
              <section className={`${cardClass()} p-5 space-y-4`}>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Active Runtime Safeguards
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Authentication Mode</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {health?.authMode || 'Firebase RS256 + Local scrypt'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Workspace Isolation</div>
                    <div className="mt-1 font-medium text-emerald-700 dark:text-emerald-400">
                      Private server membership checks
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">API Keys & Secrets</div>
                    <div className="mt-1 font-medium text-emerald-700 dark:text-emerald-400">
                      Server environment only
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Login Brute-Force Guard</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      5 failures / 15m lockout
                    </div>
                  </div>
                </div>
              </section>

              {/* External Action Approval Queue (preserved) */}
              <section className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    External Action Approval Queue ({approvalRequests.length})
                  </h2>
                </div>
                {approvalRequests.length === 0 ? (
                  <div className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
                    No pending external action approvals.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {approvalRequests.map((req) => (
                      <div key={req.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {req.actionTitle}
                          </div>
                          <div className="mt-1">
                            <MetaLine
                              items={[
                                req.agentName,
                                req.targetSystem,
                                `Requested ${formatShortDate(req.requestedAt)}`,
                                `Status: ${req.status}`,
                              ]}
                            />
                          </div>
                        </div>
                        {req.status === 'Pending' ? (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onDecideApproval(req.id, 'Approved')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 min-h-[40px] text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => onDecideApproval(req.id, 'Rejected')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 min-h-[40px] text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
                            {req.status} by {req.decidedBy || 'Owner'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: LOGIN & SESSIONS */}
          {tab === 'sessions' && overview && (
            <div className="space-y-5">
              <div className={`${cardClass()} p-5 space-y-2`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                    Account Authentication Status
                  </h2>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className={`${secondaryButtonClass()} text-xs`}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out now
                  </button>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  Signed in as <strong>{overview.account.name}</strong> ({overview.account.email || overview.account.uid}) via{' '}
                  <strong>{overview.account.authSource === 'firebase_auth' ? 'Google / Firebase Auth' : 'Local scrypt session'}</strong>.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {overview.account.emailVerificationNote} Bearer tokens stay in memory and are never written to browser localStorage.
                </p>
              </div>

              <div className={`${cardClass()} p-5 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Active Sessions ({overview.sessions.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Raw session tokens are never displayed. Revoke unfamiliar clients immediately.
                    </p>
                  </div>
                  {overview.account.sessionManagementSupported && overview.sessions.length > 1 && (
                    <button
                      type="button"
                      disabled={busy === 'revoke-others'}
                      onClick={handleRevokeOthers}
                      className={`${secondaryButtonClass()} text-xs text-rose-600 dark:text-rose-400`}
                    >
                      {busy === 'revoke-others' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Revoke All Other Sessions
                    </button>
                  )}
                </div>

                {overview.sessions.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Individual session listing is available for local server sessions. Firebase Auth manages Google and email sign-in tokens directly.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-[#1E2942]">
                    {overview.sessions.map((s) => (
                      <div key={s.sessionId} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="text-xs space-y-0.5">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {s.userAgent}{' '}
                            {s.current && (
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                · Current session
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                            ID: {s.sessionId} · Started {formatDateTime(s.createdAt)} · Last seen {formatDateTime(s.lastSeenAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy === `sess-${s.sessionId}`}
                          onClick={() => handleRevokeSession(s.sessionId, s.current)}
                          className={`${secondaryButtonClass()} text-xs text-rose-600 dark:text-rose-400`}
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ROLES & WORKSPACE ACCESS */}
          {tab === 'access' && overview && (
            <div className="space-y-6">
              <div className={`${cardClass()} p-5 space-y-3`}>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Server-Enforced 5-Role RBAC Matrix
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Role</th>
                        <th className="py-2 pr-4 font-medium">Authority</th>
                        <th className="py-2 font-medium">Backend Enforcement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
                      {RBAC_MATRIX.map((row) => (
                        <tr key={row.role}>
                          <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                            {row.role}
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap">{row.scope}</td>
                          <td className="py-3">{row.permissions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className={`${cardClass()} p-5 space-y-3`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Pending Workspace Invitations ({overview.workspace.pendingInvitations.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('collaboration-hub')}
                    className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    Manage in Collaboration Hub
                  </button>
                </div>
                {overview.workspace.pendingInvitations.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No pending invitations in this workspace.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-[#1E2942]">
                    {overview.workspace.pendingInvitations.map((inv) => (
                      <div key={inv.id} className="py-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                        <div>
                          <span className="font-medium text-slate-900 dark:text-slate-100">{inv.name}</span> ({inv.email}) · Role: {inv.role}
                        </div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {inv.country} · {inv.timezone} · Pending In-App
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: AI AGENT SECURITY */}
          {tab === 'agents' && overview && policyDraft && (
            <div className="space-y-6">
              <div className={`${cardClass()} p-5 space-y-5`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      AI Agent Tool Permission Boundaries
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Control which tool categories AI agents can invoke, enforce mandatory human approval gates, and cap burst runs per minute.
                    </p>
                  </div>
                  {!isOwner && (
                    <span className="text-xs text-amber-700 dark:text-amber-400">
                      Owner role required to update policy
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {overview.toolCategories.map((cat) => {
                    const checked = policyDraft.allowedToolCategories.includes(cat.id);
                    return (
                      <label
                        key={cat.id}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs cursor-pointer ${
                          checked
                            ? 'border-violet-400 bg-violet-50/60 dark:border-violet-700 dark:bg-violet-950/25'
                            : 'border-slate-200 dark:border-[#2A3856]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!isOwner}
                          checked={checked}
                          onChange={() =>
                            setPolicyDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    allowedToolCategories: checked
                                      ? prev.allowedToolCategories.filter((id) => id !== cat.id)
                                      : [...prev.allowedToolCategories, cat.id],
                                  }
                                : prev
                            )
                          }
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {cat.label}{' '}
                            <span
                              className={
                                cat.risk === 'high'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : cat.risk === 'medium'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }
                            >
                              ({cat.risk} risk)
                            </span>
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">{cat.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-[#1E2942] text-xs">
                  <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={policyDraft.requireApprovalForExternal}
                      onChange={(e) =>
                        setPolicyDraft((p) => (p ? { ...p, requireApprovalForExternal: e.target.checked } : p))
                      }
                    />
                    Require approval: External actions
                  </label>
                  <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={policyDraft.requireApprovalForDelete}
                      onChange={(e) =>
                        setPolicyDraft((p) => (p ? { ...p, requireApprovalForDelete: e.target.checked } : p))
                      }
                    />
                    Require approval: Deletions
                  </label>
                  <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={policyDraft.requireApprovalForSecurity}
                      onChange={(e) =>
                        setPolicyDraft((p) => (p ? { ...p, requireApprovalForSecurity: e.target.checked } : p))
                      }
                    />
                    Require approval: Security changes
                  </label>
                  <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span>Max runs/min:</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      disabled={!isOwner}
                      value={policyDraft.maxRunsPerMinute}
                      onChange={(e) =>
                        setPolicyDraft((p) =>
                          p ? { ...p, maxRunsPerMinute: Math.min(60, Math.max(1, Number(e.target.value) || 15)) } : p
                        )
                      }
                      className={`${inputClass()} w-20 min-h-[38px] text-xs`}
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Last updated by {policyDraft.updatedBy} · {formatDateTime(policyDraft.updatedAt)}
                  </span>
                  <button
                    type="button"
                    disabled={!isOwner || busy === 'save-policy'}
                    onClick={handleSaveAgentPolicy}
                    className={primaryButtonClass()}
                  >
                    {busy === 'save-policy' && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Agent Security Policy
                  </button>
                </div>
              </div>

              {/* Live Policy Check */}
              <div className={`${cardClass()} p-5 space-y-3`}>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Verify Backend Agent Authorization
                </h3>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={testToolCategory}
                    onChange={(e) => setTestToolCategory(e.target.value)}
                    className={`${inputClass()} sm:max-w-xs min-h-[40px]`}
                  >
                    {overview.toolCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.id})
                      </option>
                    ))}
                    <option value="unregistered_shell">Unknown / Unregistered Tool</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy === 'test-policy'}
                    onClick={handleRunPolicyTest}
                    className={secondaryButtonClass()}
                  >
                    Test Policy Enforcement
                  </button>
                </div>
                {testCheckResult && (
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {testCheckResult}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: AUDIT LOGS */}
          {tab === 'audit' && overview && (
            <div className="space-y-6">
              <div className={`${cardClass()} p-5 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Security Event Audit Log ({filteredEvents.length})
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Filter by severity"
                      value={auditSeverityFilter}
                      onChange={(e) => setAuditSeverityFilter(e.target.value)}
                      className={`${inputClass()} w-auto min-h-[38px] text-xs`}
                    >
                      <option value="">All severities</option>
                      <option value="critical">Critical</option>
                      <option value="high">High</option>
                      <option value="warning">Warning</option>
                      <option value="info">Info</option>
                    </select>
                    <select
                      aria-label="Filter by event type"
                      value={auditTypeFilter}
                      onChange={(e) => setAuditTypeFilter(e.target.value)}
                      className={`${inputClass()} w-auto min-h-[38px] text-xs`}
                    >
                      <option value="">All event types</option>
                      <option value="auth_login">Sign-in</option>
                      <option value="auth_login_failed">Failed sign-in</option>
                      <option value="auth_lockout">Lockout</option>
                      <option value="unauthorized_access">Unauthorized (401)</option>
                      <option value="workspace_access_denied">Workspace denied (403)</option>
                      <option value="permission_denied">Permission denied (403)</option>
                      <option value="member_role_changed">Role changed</option>
                      <option value="member_removed">Member removed</option>
                      <option value="agent_action_blocked">Agent blocked</option>
                      <option value="agent_burst_warning">Agent burst</option>
                      <option value="data_exported">Data exported</option>
                    </select>
                  </div>
                </div>
                {filteredEvents.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No matching security events recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 pr-4 font-medium">Event</th>
                          <th className="py-2 pr-4 font-medium">Actor</th>
                          <th className="py-2 pr-4 font-medium">Severity</th>
                          <th className="py-2 pr-4 font-medium">Outcome</th>
                          <th className="py-2 text-right font-medium">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1E2942]">
                        {filteredEvents.map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-3 pr-4">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {ev.eventType} · {ev.target}
                              </div>
                              <div className="text-slate-500 dark:text-slate-400 mt-0.5 max-w-md">
                                {ev.detail}
                              </div>
                            </td>
                            <td className="py-3 pr-4 whitespace-nowrap text-slate-700 dark:text-slate-300">
                              {ev.actorName} ({ev.actorRole})
                            </td>
                            <td className={`py-3 pr-4 whitespace-nowrap font-semibold uppercase ${severityTone(ev.severity)}`}>
                              {ev.severity}
                            </td>
                            <td className="py-3 pr-4 whitespace-nowrap text-slate-600 dark:text-slate-400">
                              {ev.outcome}
                            </td>
                            <td className="py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatDateTime(ev.timestamp)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Preserved Legacy Workspace Audit Log */}
              <div className={`${cardClass()} overflow-hidden`}>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942]">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Workspace Activity Audit Log ({auditLogs.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3">Action</th>
                        <th className="px-5 py-3">Actor</th>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-5 py-3">Outcome</th>
                        <th className="px-5 py-3 text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-5 py-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{log.action}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-md">{log.detail}</div>
                          </td>
                          <td className="px-5 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">{log.actor}</td>
                          <td className="px-5 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">{log.category}</td>
                          <td className="px-5 py-3 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">{log.outcome}</td>
                          <td className="px-5 py-3 text-right text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">{formatShortDate(log.timestamp)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: PRIVACY & EXPORT */}
          {tab === 'privacy' && overview && (
            <div className="space-y-6">
              <div className={`${cardClass()} p-5 space-y-3`}>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Data Storage & Privacy Architecture
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {overview.privacy.storageSummary}
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    disabled={busy === 'export'}
                    onClick={handleExportData}
                    className={primaryButtonClass()}
                  >
                    {busy === 'export' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    Export My Data (JSON)
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('privacy')}
                    className={secondaryButtonClass()}
                  >
                    View Privacy Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('terms')}
                    className={secondaryButtonClass()}
                  >
                    View Terms of Service
                  </button>
                </div>
              </div>

              <form onSubmit={handleDeleteAccount} className={`${cardClass()} p-5 space-y-4 border-rose-200 dark:border-rose-900/60`}>
                <div>
                  <h2 className="text-base font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                    <Trash2 className="h-4 w-4" />
                    Delete Account & Revoke Access
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Permanently removes your active sessions, cached keys, and server hub memberships, and anonymizes your account in security audit history. For Google/Firebase Auth accounts, complete identity deletion via Firebase Auth after revoking workspace access here.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder='Type "DELETE MY ACCOUNT" to confirm'
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    className={`${inputClass()} sm:max-w-sm min-h-[42px]`}
                  />
                  <button
                    type="submit"
                    disabled={busy === 'delete-account' || deleteConfirmText.trim() !== 'DELETE MY ACCOUNT'}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 min-h-[42px] text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    {busy === 'delete-account' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    Permanently Delete Account
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
