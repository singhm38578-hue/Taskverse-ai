import React, { useState } from 'react';
import { UserPlus, Trash2 } from 'lucide-react';
import { HumanMember, WorkspaceRole } from '../types';
import {
  MetaLine,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const ROLES: WorkspaceRole[] = ['Owner', 'Admin', 'Manager', 'Member', 'Contributor', 'Reviewer', 'Viewer'];

const PERMISSIONS_MATRIX: { role: WorkspaceRole; manageAgents: string; editWorkflows: string; approveExternal: string; auditView: string }[] = [
  { role: 'Owner', manageAgents: 'Full', editWorkflows: 'Full', approveExternal: 'Yes', auditView: 'Full' },
  { role: 'Admin', manageAgents: 'Full', editWorkflows: 'Full', approveExternal: 'Yes', auditView: 'Full' },
  { role: 'Manager', manageAgents: 'Draft & Edit', editWorkflows: 'Draft & Validate', approveExternal: 'Optional', auditView: 'Read' },
  { role: 'Member', manageAgents: 'Read', editWorkflows: 'Draft Only', approveExternal: 'No', auditView: 'Own Only' },
  { role: 'Contributor', manageAgents: 'Read', editWorkflows: 'Draft Only', approveExternal: 'No', auditView: 'Own Only' },
  { role: 'Reviewer', manageAgents: 'Read', editWorkflows: 'Read', approveExternal: 'Deliverables', auditView: 'Read' },
  { role: 'Viewer', manageAgents: 'Read', editWorkflows: 'Read', approveExternal: 'No', auditView: 'No' },
];

export function TeamManagementPage({
  members,
  onInviteMember,
  onUpdateMemberRole,
  onToggleExternalApproval,
  onRemoveMember,
}: {
  members: HumanMember[];
  onInviteMember: (data: { name: string; email: string; role: WorkspaceRole; title: string }) => void;
  onUpdateMemberRole: (id: string, role: WorkspaceRole) => void;
  onToggleExternalApproval: (id: string) => void;
  onRemoveMember: (id: string) => void;
}) {
  const [showInvite, setShowInvite] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('Reviewer');
  const [error, setError] = useState('');

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter the team member full name.');
      return;
    }
    if (!email.includes('@')) {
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
        title="Human Team Management"
        description="Invite collaborators, assign role-based permissions, and control who can approve AI deliverables or external actions."
        actions={
          <button
            type="button"
            onClick={() => setShowInvite((v) => !v)}
            className={primaryButtonClass()}
          >
            <UserPlus className="h-4 w-4" />
            {showInvite ? 'Close Form' : 'Invite Member'}
          </button>
        }
      />

      {showInvite && (
        <form onSubmit={handleInvite} className={`${cardClass()} p-6 space-y-4 max-w-2xl`}>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Invite Workspace Member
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
                Job Title
              </label>
              <input
                id="m-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Brand Manager"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="m-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Workspace Role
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
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex items-center gap-3">
            <button type="submit" className={primaryButtonClass()}>
              Send Local Invite
            </button>
            <button type="button" onClick={() => setShowInvite(false)} className={secondaryButtonClass()}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Member Directory */}
      <div className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Workspace Members ({members.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
          {members.map((member) => (
            <div
              key={member.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {member.name}
                </div>
                <div className="mt-0.5">
                  <MetaLine
                    items={[
                      member.email,
                      member.title,
                      member.status,
                      `Added ${formatShortDate(member.joinedAt)}`,
                    ]}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <select
                  aria-label={`Role for ${member.name}`}
                  value={member.role}
                  disabled={member.role === 'Owner'}
                  onChange={(e) => onUpdateMemberRole(member.id, e.target.value as WorkspaceRole)}
                  className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={member.canApproveExternal}
                    disabled={member.role === 'Owner'}
                    onChange={() => onToggleExternalApproval(member.id)}
                    className="h-3.5 w-3.5 rounded accent-violet-600"
                  />
                  Can approve external
                </label>

                {member.role !== 'Owner' && (
                  <button
                    type="button"
                    aria-label={`Remove ${member.name}`}
                    onClick={() => onRemoveMember(member.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Role-Based Permissions Matrix */}
      <div className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Role-Based Access Matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-6 py-3">Role</th>
                <th className="px-6 py-3">AI Agents</th>
                <th className="px-6 py-3">Workflows</th>
                <th className="px-6 py-3">External Approval</th>
                <th className="px-6 py-3">Audit Logs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
              {PERMISSIONS_MATRIX.map((row) => (
                <tr key={row.role}>
                  <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">{row.role}</td>
                  <td className="px-6 py-3">{row.manageAgents}</td>
                  <td className="px-6 py-3">{row.editWorkflows}</td>
                  <td className="px-6 py-3">{row.approveExternal}</td>
                  <td className="px-6 py-3">{row.auditView}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
