import React, { useEffect, useState } from 'react';
import { MailPlus, Check, X, RotateCw, Trash2 } from 'lucide-react';
import { WorkspaceInvitation, WorkspaceRole } from '../types';
import { ROLE_SUMMARY, getAssignableInviteRoles, toFriendlyError } from '../lib/uxCopy';
import {
  EmptyState,
  ErrorState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

function displayInviteStatus(status: string): string {
  if (status === 'Pending In-App') return 'Pending';
  return status;
}

function inviteStatusColor(status: string): string {
  if (status === 'Accepted') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'Pending In-App' || status === 'Pending') return 'text-amber-700 dark:text-amber-400';
  if (status === 'Expired') return 'text-slate-600 dark:text-slate-400';
  return 'text-rose-700 dark:text-rose-400';
}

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
  const assignableRoles = getAssignableInviteRoles(actorRole);
  const canInvite = assignableRoles.length > 0;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>(assignableRoles.includes('Member') ? 'Member' : assignableRoles[0] || 'Member');
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ summary: string; guidance: string } | null>(null);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setEmailConfigured(Boolean(d.emailDeliveryConfigured));
      })
      .catch(() => {
        if (active) setEmailConfigured(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canInvite) {
      setError(toFriendlyError('Only Workspace Owners and Admins can send invitations.'));
      return;
    }
    if (name.trim().length < 2) {
      setError({
        summary: 'Enter the invitee name.',
        guidance: 'Please provide at least 2 characters so teammates recognize the invite.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError({
        summary: 'Enter a valid email address.',
        guidance: 'Check for typos such as missing "@" or domain name.',
      });
      return;
    }
    setError(null);
    setReviewing(true);
  };

  const handleConfirmSend = async () => {
    setSubmitting(true);
    setError(null);
    const errMsg = await onCreateInvitation({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
    });
    setSubmitting(false);
    if (errMsg) {
      setError(toFriendlyError(errMsg));
      setReviewing(false);
    } else {
      setName('');
      setEmail('');
      setRole(assignableRoles.includes('Member') ? 'Member' : assignableRoles[0] || 'Member');
      setReviewing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invite Members"
        description="Enter an email, pick a permitted role, review access details, and send your invitation."
      />

      <NoticeStrip
        tone="info"
        title={emailConfigured ? 'Email & In-App Delivery' : 'In-App Invitation Mode'}
        message={
          emailConfigured
            ? 'Invitations are saved inside this workspace and emailed when your configured provider succeeds.'
            : 'Email delivery is not configured yet, so invitations are saved inside the app as Pending. Configure RESEND_API_KEY or SENDGRID_API_KEY to enable email sending.'
        }
      />

      {/* Invite Form with Review Step */}
      <section className={`${cardClass()} p-5 sm:p-6 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {reviewing ? 'Review Invitation' : 'New Invitation'}
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Your role: <strong className="text-slate-800 dark:text-slate-200">{actorRole}</strong>
          </span>
        </div>

        {!canInvite ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Only a Workspace Owner or Admin can invite new members. Ask an Owner or Admin if you need to add someone.
          </p>
        ) : reviewing ? (
          <div className="space-y-4">
            <dl className="divide-y divide-slate-200 dark:divide-[#1E2942] border-y border-slate-200 dark:border-[#1E2942]">
              <div className="py-3">
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Recipient</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {name.trim()} · {email.trim().toLowerCase()}
                </dd>
              </div>
              <div className="py-3">
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Assigned Role</dt>
                <dd className="mt-0.5 text-sm text-slate-900 dark:text-slate-100">
                  <strong>{role}</strong> — {ROLE_SUMMARY[role].short}
                </dd>
              </div>
              <div className="py-3">
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Delivery</dt>
                <dd className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                  {emailConfigured
                    ? 'Saves in-app and attempts outbound email delivery.'
                    : 'Saves inside the app (no email will be sent until a provider key is set).'}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSend}
                className={`${primaryButtonClass()} min-h-[44px]`}
              >
                <MailPlus className="h-4 w-4" />
                {submitting ? 'Sending...' : 'Confirm & Send Invitation'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setReviewing(false)}
                className={`${secondaryButtonClass()} min-h-[44px]`}
              >
                Edit Details
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReview} className="space-y-4">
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
                  Role
                </label>
                <select
                  id="inv-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                  className={inputClass()}
                >
                  {assignableRoles.map((r) => (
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

            {error && (
              <ErrorState
                title={error.summary}
                message={error.guidance}
              />
            )}

            <button type="submit" className={`${primaryButtonClass()} min-h-[44px]`}>
              Review Invitation
            </button>
          </form>
        )}
      </section>

      {/* Invitations Directory */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Sent Invitations ({invitations.length})
          </h2>
        </div>

        {invitations.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No invitations yet"
              description="Invite a teammate above to collaborate on projects, tasks, reviews, and automations."
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {invitations.map((inv) => {
              const label = displayInviteStatus(inv.status);
              return (
                <div
                  key={inv.id}
                  className="px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {inv.name}
                      </span>
                      <span className={`text-xs font-semibold ${inviteStatusColor(inv.status)}`}>
                        {label}
                      </span>
                    </div>
                    <div className="mt-1">
                      <MetaLine
                        items={[
                          inv.email,
                          `Role: ${inv.role}`,
                          inv.emailSent ? 'Email sent' : 'In-app only',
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
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 min-h-[40px] text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onRespondInvitation(inv.id, 'reject')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => onRespondInvitation(inv.id, 'resend')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B] cursor-pointer"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Resend
                      </button>
                      <button
                        type="button"
                        aria-label={`Revoke invitation for ${inv.name}`}
                        onClick={() => onRespondInvitation(inv.id, 'revoke')}
                        className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
