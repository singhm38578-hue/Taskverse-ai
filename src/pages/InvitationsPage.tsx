import React, { useState } from 'react';
import { MailPlus, Check, X, RotateCw, Trash2 } from 'lucide-react';
import { WorkspaceInvitation, WorkspaceRole } from '../types';
import {
  EmptyState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
} from '../components/ui';

const INVITE_ROLES: WorkspaceRole[] = ['Admin', 'Manager', 'Member', 'Reviewer', 'Viewer'];

export function InvitationsPage({
  invitations,
  actorRole,
  onCreateInvitation,
  onRespondInvitation,
}: {
  invitations: WorkspaceInvitation[];
  actorRole: WorkspaceRole;
  onCreateInvitation: (data: {
    name: string;
    email: string;
    role: WorkspaceRole;
  }) => Promise<string | null>;
  onRespondInvitation: (
    id: string,
    action: 'accept' | 'reject' | 'resend' | 'revoke'
  ) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('Member');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter the invitee name (at least 2 characters).');
      return;
    }
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    setError('');
    const errMsg = await onCreateInvitation({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
    });
    setSubmitting(false);
    if (errMsg) {
      setError(errMsg);
    } else {
      setName('');
      setEmail('');
      setRole('Member');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Member Invitations"
        description="Issue workspace invitations with role-based permissions, accept or decline pending requests, and track delivery status honestly."
      />

      <NoticeStrip
        tone="warning"
        title="Email Delivery Not Connected"
        message="No outbound email service (SMTP / SendGrid / Resend) is configured. Invitations are validated by the server via /api/collab/invitations and stored as Pending In-App only — no email is sent."
      />

      <form onSubmit={handleSubmit} className={`${cardClass()} p-6 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Create In-App Invitation
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Acting role: <strong className="text-slate-800 dark:text-slate-200">{actorRole}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="inv-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Full Name
            </label>
            <input
              id="inv-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ananya Sharma"
              className={inputClass()}
            />
          </div>
          <div>
            <label
              htmlFor="inv-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Email Address
            </label>
            <input
              id="inv-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ananya@company.com"
              className={inputClass()}
            />
          </div>
          <div>
            <label
              htmlFor="inv-role"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Assigned Role
            </label>
            <select
              id="inv-role"
              value={role}
              onChange={(e) => setRole(e.target.value as WorkspaceRole)}
              className={inputClass()}
            >
              {INVITE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={submitting} className={primaryButtonClass()}>
            <MailPlus className="h-4 w-4" />
            {submitting ? 'Recording...' : 'Record In-App Invitation'}
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Requires Owner or Admin role (enforced server-side).
          </span>
        </div>
      </form>

      {/* Invitations Directory */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Invitation Ledger ({invitations.length})
          </h2>
        </div>

        {invitations.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No invitations yet"
              description="Record an invitation above to test the Owner/Admin authorization check and in-app acceptance workflow."
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {inv.name}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        inv.status === 'Accepted'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : inv.status === 'Pending In-App'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </div>
                  <div className="mt-1">
                    <MetaLine
                      items={[
                        inv.email,
                        `Role: ${inv.role}`,
                        `Invited by ${inv.invitedBy}`,
                        'Email not sent (in-app only)',
                        inv.resendCount > 0 ? `Resent ${inv.resendCount}x` : null,
                        formatShortDate(inv.createdAt),
                      ]}
                    />
                  </div>
                </div>

                {inv.status === 'Pending In-App' && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRespondInvitation(inv.id, 'accept')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondInvitation(inv.id, 'reject')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondInvitation(inv.id, 'resend')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B] cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      Resend In-App
                    </button>
                    <button
                      type="button"
                      aria-label={`Revoke invitation for ${inv.name}`}
                      onClick={() => onRespondInvitation(inv.id, 'revoke')}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
