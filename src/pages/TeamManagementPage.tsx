import React, { useState } from 'react';
import { Phone, UserPlus, Trash2 } from 'lucide-react';
import { HumanMember, WorkspaceRole } from '../types';
import { ROLE_SUMMARY } from '../lib/uxCopy';
import { useRealtimeRtc } from '../lib/realtimeRtcClient';
import {
  EmptyState,
  MetaLine,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const ROLES: WorkspaceRole[] = ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer', 'Viewer'];

export function TeamManagementPage({
  members,
  currentUserEmail,
  isAuthenticated = false,
  onInviteMember,
  onUpdateMemberRole,
  onToggleExternalApproval,
  onRemoveMember,
}: {
  members: HumanMember[];
  currentUserEmail?: string;
  isAuthenticated?: boolean;
  onInviteMember: (data: { name: string; email: string; role: WorkspaceRole; title: string }) => void;
  onUpdateMemberRole: (id: string, role: WorkspaceRole) => void;
  onToggleExternalApproval: (id: string) => void;
  onRemoveMember: (id: string) => void;
}) {
  const rtc = useRealtimeRtc();
  const [showInvite, setShowInvite] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('Member');
  const [error, setError] = useState('');

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter the team member full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setError('');
    onInviteMember({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
      title: title.trim() || role,
    });
    setName('');
    setEmail('');
    setTitle('');
    setShowInvite(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Members"
        description="See everyone in this workspace, understand each role clearly, and manage permissions safely."
        actions={
          <button
            type="button"
            onClick={() => setShowInvite((v) => !v)}
            className={`${primaryButtonClass()} min-h-[44px]`}
          >
            <UserPlus className="h-4 w-4" />
            {showInvite ? 'Close Form' : 'Add Member'}
          </button>
        }
      />

      {showInvite && (
        <form onSubmit={handleInvite} className={`${cardClass()} p-5 sm:p-6 space-y-4 max-w-2xl`}>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Add Workspace Member
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="m-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name
              </label>
              <input
                id="m-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Priya Nair"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="m-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                id="m-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@company.com"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="m-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Title (optional)
              </label>
              <input
                id="m-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Project Lead"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="m-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Role
              </label>
              <select
                id="m-role"
                value={role}
                onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                className={inputClass()}
              >
                {ROLES.filter((r) => r !== 'Owner').map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <strong>{role}:</strong> {ROLE_SUMMARY[role].short}
          </p>
          {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={`${primaryButtonClass()} min-h-[44px]`}>
              Add to Workspace
            </button>
            <button type="button" onClick={() => setShowInvite(false)} className={`${secondaryButtonClass()} min-h-[44px]`}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Member Directory */}
      <div className={`${cardClass()} overflow-hidden`}>
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Members ({members.length})
          </h2>
        </div>

        {members.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No members yet"
              description="Add teammates and assign roles to collaborate on projects and automations."
              actionLabel="Add First Member"
              onAction={() => setShowInvite(true)}
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {members.map((member) => {
              const isSelf =
                Boolean(currentUserEmail) &&
                member.email.toLowerCase() === currentUserEmail!.toLowerCase();
              const isOnline = rtc.isUserOnline(member.email);
              return (
              <div
                key={member.id}
                className="px-5 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {member.name}{isSelf ? ' (You)' : ''}
                  </div>
                  <MetaLine
                    items={[
                      member.email,
                      isOnline ? 'Online now' : member.status,
                      `Joined ${formatShortDate(member.joinedAt)}`,
                    ]}
                  />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {member.role} — {ROLE_SUMMARY[member.role]?.short || member.title}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {!isSelf && (
                    <button
                      type="button"
                      disabled={!isAuthenticated}
                      title={
                        !isAuthenticated
                          ? 'Sign in to place voice calls'
                          : isOnline
                          ? `Voice call ${member.name}`
                          : `${member.name} appears offline — tap to try ringing`
                      }
                      onClick={() =>
                        void rtc.startCall({
                          calleeEmail: member.email,
                          calleeName: member.name,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/35 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 px-3 py-2 min-h-[40px] text-xs font-semibold text-emerald-800 dark:text-emerald-200 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      Voice Call
                    </button>
                  )}

                  <select
                    aria-label={`Role for ${member.name}`}
                    value={member.role}
                    disabled={member.role === 'Owner'}
                    onChange={(e) => onUpdateMemberRole(member.id, e.target.value as WorkspaceRole)}
                    className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-3 py-2 min-h-[40px] text-xs font-medium text-slate-900 dark:text-slate-100 disabled:opacity-60 cursor-pointer"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 min-h-[40px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={member.canApproveExternal}
                      disabled={member.role === 'Owner'}
                      onChange={() => onToggleExternalApproval(member.id)}
                      className="h-4 w-4 rounded accent-violet-600"
                    />
                    Approve external
                  </label>

                  {member.role !== 'Owner' && (
                    <button
                      type="button"
                      aria-label={`Remove ${member.name}`}
                      onClick={() => onRemoveMember(member.id)}
                      className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Role-Based Permissions Guide */}
      <div className={`${cardClass()} overflow-hidden`}>
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Role Permissions Guide
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Permissions below are strictly enforced by the server.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 sm:px-6 py-3">Role</th>
                <th className="px-5 sm:px-6 py-3">AI Agents</th>
                <th className="px-5 sm:px-6 py-3">Automations</th>
                <th className="px-5 sm:px-6 py-3">Approve External</th>
                <th className="px-5 sm:px-6 py-3">Audit Logs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
              {ROLES.map((r) => {
                const info = ROLE_SUMMARY[r];
                return (
                  <tr key={r}>
                    <td className="px-5 sm:px-6 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{r}</td>
                    <td className="px-5 sm:px-6 py-3 whitespace-nowrap">{info.canManageAgents}</td>
                    <td className="px-5 sm:px-6 py-3">{info.canManageWorkflows}</td>
                    <td className="px-5 sm:px-6 py-3 whitespace-nowrap">{info.canApproveExternal}</td>
                    <td className="px-5 sm:px-6 py-3 whitespace-nowrap">{info.canViewAudit}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
