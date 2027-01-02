import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import { PageRoute, WorkspaceRole } from '../types';
import {
  StatTile,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui';

type CustomerStage = 'Lead' | 'Qualified' | 'Customer' | 'At Risk' | 'Churned';
type OrderStage = 'Draft' | 'Proposal' | 'Confirmed' | 'Paid' | 'Fulfilled' | 'Cancelled';
type CampaignStatus = 'Draft' | 'Pending Approval' | 'Scheduled' | 'Active' | 'Paused' | 'Completed';

interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  company: string;
  stage: CustomerStage;
  ownerName: string;
  followUpDueAt?: string;
  followUpDraft?: string;
  notes: string;
  updatedAt: string;
}

interface SalesOrderRecord {
  id: string;
  reference: string;
  title: string;
  customerName: string;
  amount: number;
  currency: string;
  stage: OrderStage;
  notes: string;
  updatedAt: string;
}

interface MarketingCampaignRecord {
  id: string;
  name: string;
  objective: string;
  channels: string[];
  budgetAmount: number;
  currency: string;
  budgetApproved: boolean;
  approvedBy?: string;
  status: CampaignStatus;
  startDate?: string;
  endDate?: string;
  notes: string;
  updatedAt: string;
}

interface BusinessReport {
  generatedAt: string;
  contacts: { total: number; overdueFollowUps: number };
  orders: { total: number; pipelineAmount: number; paidOrFulfilledAmount: number; currency: string };
  campaigns: { total: number; active: number; pendingApproval: number; totalBudget: number; approvedBudget: number; currency: string };
  social: { totalPosts: number; draftPosts: number; scheduledPosts: number; publishedPosts: number; failedPosts: number };
}

interface BusinessState {
  contacts: CustomerRecord[];
  orders: SalesOrderRecord[];
  campaigns: MarketingCampaignRecord[];
  report: BusinessReport;
}

const CUSTOMER_STAGES: CustomerStage[] = ['Lead', 'Qualified', 'Customer', 'At Risk', 'Churned'];
const ORDER_STAGES: OrderStage[] = ['Draft', 'Proposal', 'Confirmed', 'Paid', 'Fulfilled', 'Cancelled'];
const CHANNEL_OPTIONS = ['LinkedIn', 'Instagram', 'Facebook', 'YouTube', 'Pinterest', 'X', 'Email Draft'];

export function BusinessMarketingPanels({
  mode,
  workspaceId,
  actorRole,
  getAuthHeaders,
  onNavigate,
}: {
  mode: 'business' | 'marketing';
  workspaceId: string;
  actorRole: WorkspaceRole;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onNavigate: (route: PageRoute) => void;
}) {
  const canApprove = actorRole === 'Owner' || actorRole === 'Admin' || actorRole === 'Manager';
  const [data, setData] = useState<BusinessState | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Contact form
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cStage, setCStage] = useState<CustomerStage>('Lead');
  const [cDue, setCDue] = useState('');
  const [cDraft, setCDraft] = useState('');

  // Order form
  const [oTitle, setOTitle] = useState('');
  const [oCustomer, setOCustomer] = useState('');
  const [oAmount, setOAmount] = useState('');
  const [oCurrency, setOCurrency] = useState('USD');

  // Campaign form
  const [cmpName, setCmpName] = useState('');
  const [cmpObj, setCmpObj] = useState('');
  const [cmpBudget, setCmpBudget] = useState('0');
  const [cmpChannels, setCmpChannels] = useState<string[]>(['LinkedIn']);
  const [cmpStart, setCmpStart] = useState('');

  const loadState = useCallback(async () => {
    if (!getAuthHeaders || !workspaceId) return;
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/workflows/business/state?workspaceId=${encodeURIComponent(workspaceId)}`, { headers });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Could not load business automation data.');
      setData(json as BusinessState);
    } catch (err) {
      setMessage({ tone: 'err', text: err instanceof Error ? err.message : 'Load failed.' });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, workspaceId]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const apiCall = async (url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: Record<string, unknown>) => {
    if (!getAuthHeaders) {
      setMessage({ tone: 'err', text: 'Sign in to save Business & Marketing automation records.' });
      return null;
    }
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(url, {
        method,
        headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify({ workspaceId, ...body }) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || `Request failed (${res.status}).`);
      if (json.state) setData(json.state as BusinessState);
      return json;
    } catch (err) {
      setMessage({ tone: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
      return null;
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cName.trim().length < 2) return;
    const out = await apiCall('/api/workflows/business/contacts', 'POST', {
      name: cName.trim(),
      email: cEmail.trim(),
      company: cCompany.trim(),
      stage: cStage,
      followUpDueAt: cDue || undefined,
      followUpDraft: cDraft.trim() || undefined,
    });
    if (out) {
      setCName('');
      setCEmail('');
      setCCompany('');
      setCDue('');
      setCDraft('');
      setMessage({ tone: 'ok', text: 'Contact saved (follow-up message kept as draft — never sent automatically).' });
    }
  };

  const handleAddOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (oTitle.trim().length < 2) return;
    const out = await apiCall('/api/workflows/business/orders', 'POST', {
      title: oTitle.trim(),
      customerName: oCustomer.trim() || 'Lead',
      amount: Number(oAmount || 0),
      currency: oCurrency,
    });
    if (out) {
      setOTitle('');
      setOCustomer('');
      setOAmount('');
      setMessage({ tone: 'ok', text: `Sales order ${out.order?.reference || ''} created.` });
    }
  };

  const handleScanFollowUps = async () => {
    const out = await apiCall('/api/workflows/business/scan-followups', 'POST', {});
    if (out) {
      setMessage({
        tone: 'ok',
        text: `Found ${out.overdueCount} overdue follow-up(s); triggered ${out.workflowExecutionsTriggered} workflow run(s).`,
      });
    }
  };

  const handleAddCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cmpName.trim().length < 2) return;
    const out = await apiCall('/api/workflows/business/campaigns', 'POST', {
      name: cmpName.trim(),
      objective: cmpObj.trim(),
      budgetAmount: Number(cmpBudget || 0),
      channels: cmpChannels,
      startDate: cmpStart || undefined,
    });
    if (out) {
      setCmpName('');
      setCmpObj('');
      setCmpBudget('0');
      setCmpStart('');
      setMessage({
        tone: 'ok',
        text: 'Campaign saved. Explicit Owner/Admin/Manager approval is required before budget spend or launch.',
      });
    }
  };

  const toggleChannel = (ch: string) => {
    setCmpChannels((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]
    );
  };

  const report = data?.report;

  return (
    <div className="space-y-6">
      {message && (
        <div
          role={message.tone === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-2 ${
            message.tone === 'err'
              ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
          }`}
        >
          <span>{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} className="font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Live Business & Marketing Summary Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Contacts"
          value={report?.contacts.total ?? 0}
          subtext={`${report?.contacts.overdueFollowUps ?? 0} overdue follow-ups`}
          tone={report && report.contacts.overdueFollowUps > 0 ? 'amber' : 'default'}
        />
        <StatTile
          label="Orders Pipeline"
          value={report ? `${report.orders.currency} ${report.orders.pipelineAmount}` : '$0'}
          subtext={`${report?.orders.total ?? 0} tracked orders`}
        />
        <StatTile
          label="Campaigns"
          value={report?.campaigns.total ?? 0}
          subtext={`${report?.campaigns.pendingApproval ?? 0} awaiting approval`}
          tone={report && report.campaigns.pendingApproval > 0 ? 'amber' : 'violet'}
        />
        <StatTile
          label="Social Posts"
          value={report?.social.totalPosts ?? 0}
          subtext={`${report?.social.publishedPosts ?? 0} published · ${report?.social.draftPosts ?? 0} drafts`}
          tone="emerald"
        />
      </div>

      {mode === 'business' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Contacts & Follow-Up Drafts */}
          <div className={`${cardClass()} p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Customers &amp; Follow-up Drafts
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track contacts and message drafts. No external emails are sent automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleScanFollowUps()}
                className={`${secondaryButtonClass()} min-h-[40px] text-xs`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Scan Due Follow-ups
              </button>
            </div>

            <form onSubmit={(e) => void handleAddContact(e)} className="space-y-2.5 border-b border-slate-200 dark:border-[#1E2942] pb-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input type="text" value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Contact name *" className={inputClass()} />
                <input type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="Email (optional)" className={inputClass()} />
                <input type="text" value={cCompany} onChange={(e) => setCCompany(e.target.value)} placeholder="Company" className={inputClass()} />
                <select value={cStage} onChange={(e) => setCStage(e.target.value as CustomerStage)} className={inputClass()}>
                  {CUSTOMER_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <input type="date" value={cDue} onChange={(e) => setCDue(e.target.value)} aria-label="Follow-up due date" className={inputClass()} />
              </div>
              <textarea rows={2} value={cDraft} onChange={(e) => setCDraft(e.target.value)} placeholder="Follow-up message draft (saved only — never auto-sent)…" className={inputClass()} />
              <button type="submit" className={`${primaryButtonClass()} min-h-[42px] text-xs`}>
                <Plus className="h-4 w-4" /> Save Contact
              </button>
            </form>

            {loading && !data ? (
              <div className="py-6 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-violet-500" /></div>
            ) : (data?.contacts.length || 0) === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No contacts yet. Add your first customer above.</p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {data!.contacts.map((c) => (
                  <li key={c.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.name} <span className="font-normal text-slate-500 dark:text-slate-400">· {c.stage}</span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 truncate">
                        {[c.email, c.company, c.followUpDueAt ? `Due ${formatShortDate(c.followUpDueAt)}` : ''].filter(Boolean).join(' · ')}
                      </div>
                      {c.followUpDraft && (
                        <p className="text-slate-600 dark:text-slate-300 italic line-clamp-2">Draft: {c.followUpDraft}</p>
                      )}
                    </div>
                    {canApprove && (
                      <button
                        type="button"
                        aria-label={`Delete ${c.name}`}
                        onClick={() => void apiCall(`/api/workflows/business/contacts/${encodeURIComponent(c.id)}?workspaceId=${encodeURIComponent(workspaceId)}`, 'DELETE')}
                        className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Sales & Orders Tracker */}
          <div className={`${cardClass()} p-5 space-y-4`}>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sales &amp; Order Tracking
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Stage updates automatically trigger active &ldquo;order_status_changed&rdquo; workflows.
              </p>
            </div>

            <form onSubmit={(e) => void handleAddOrder(e)} className="space-y-2.5 border-b border-slate-200 dark:border-[#1E2942] pb-4">
              <input type="text" value={oTitle} onChange={(e) => setOTitle(e.target.value)} placeholder="Order / Deal title *" className={inputClass()} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input type="text" value={oCustomer} onChange={(e) => setOCustomer(e.target.value)} placeholder="Customer name" className={inputClass()} />
                <input type="number" min="0" step="0.01" value={oAmount} onChange={(e) => setOAmount(e.target.value)} placeholder="Amount" className={inputClass()} />
                <select value={oCurrency} onChange={(e) => setOCurrency(e.target.value)} className={inputClass()}>
                  <option value="USD">USD</option>
                  <option value="INR">INR</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
              <button type="submit" className={`${primaryButtonClass()} min-h-[42px] text-xs`}>
                <Plus className="h-4 w-4" /> Add Sales Order
              </button>
            </form>

            {(data?.orders.length || 0) === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No sales orders yet. Track proposals, payments, and fulfillment here.</p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {data!.orders.map((o) => (
                  <li key={o.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {o.reference} · {o.title}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {o.customerName} · {o.currency} {o.amount}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Stage for ${o.reference}`}
                        value={o.stage}
                        onChange={(e) =>
                          void apiCall(`/api/workflows/business/orders/${encodeURIComponent(o.id)}`, 'PATCH', {
                            stage: e.target.value,
                          })
                        }
                        className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-1.5 min-h-[36px] text-xs"
                      >
                        {ORDER_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      {canApprove && (
                        <button
                          type="button"
                          aria-label={`Delete ${o.reference}`}
                          onClick={() => void apiCall(`/api/workflows/business/orders/${encodeURIComponent(o.id)}?workspaceId=${encodeURIComponent(workspaceId)}`, 'DELETE')}
                          className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {mode === 'marketing' && (
        <div className="space-y-6">
          <div className={`${cardClass()} p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-slate-100">Connected Social Media Center:</strong>{' '}
              Generate posts, connect official OAuth accounts, schedule with timezones, and approve before publishing.
            </div>
            <button
              type="button"
              onClick={() => onNavigate('social-command-center')}
              className={`${secondaryButtonClass()} min-h-[42px] text-xs shrink-0`}
            >
              <Share2 className="h-4 w-4" /> Open Social Center
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={(e) => void handleAddCampaign(e)} className={`${cardClass()} p-5 space-y-3`}>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Plan Marketing Campaign
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Any campaign with a budget stays in &ldquo;Pending Approval&rdquo; until approved by Owner/Admin/Manager.
                </p>
              </div>
              <input type="text" value={cmpName} onChange={(e) => setCmpName(e.target.value)} placeholder="Campaign name *" className={inputClass()} />
              <textarea rows={2} value={cmpObj} onChange={(e) => setCmpObj(e.target.value)} placeholder="Campaign objective & target audience" className={inputClass()} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input type="number" min="0" step="0.01" value={cmpBudget} onChange={(e) => setCmpBudget(e.target.value)} placeholder="Budget amount" aria-label="Campaign budget" className={inputClass()} />
                <input type="date" value={cmpStart} onChange={(e) => setCmpStart(e.target.value)} aria-label="Campaign start date" className={inputClass()} />
              </div>
              <div className="flex flex-wrap gap-2">
                {CHANNEL_OPTIONS.map((ch) => {
                  const active = cmpChannels.includes(ch);
                  return (
                    <label
                      key={ch}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer ${
                        active
                          ? 'border-violet-500 bg-violet-50 text-violet-900 dark:border-violet-500 dark:bg-violet-950/40 dark:text-violet-100'
                          : 'border-slate-200 dark:border-[#23314F] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <input type="checkbox" checked={active} onChange={() => toggleChannel(ch)} className="h-3.5 w-3.5 accent-violet-600" />
                      {ch}
                    </label>
                  );
                })}
              </div>
              <button type="submit" className={`${primaryButtonClass()} min-h-[42px] text-xs`}>
                <Plus className="h-4 w-4" /> Save Campaign Draft
              </button>
            </form>

            <div className={`${cardClass()} p-5 space-y-3`}>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Campaign Tracker &amp; Budget Approvals ({data?.campaigns.length || 0})
              </h2>
              {(data?.campaigns.length || 0) === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No campaigns yet. Plan your first launch campaign on the left.</p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {data!.campaigns.map((cmp) => (
                    <li key={cmp.id} className="py-3 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{cmp.name}</div>
                          <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {cmp.status} · {cmp.currency} {cmp.budgetAmount} ({cmp.budgetApproved ? `Approved by ${cmp.approvedBy}` : 'Unapproved'})
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            Channels: {cmp.channels.join(', ')}
                          </div>
                        </div>
                        {canApprove && (
                          <button
                            type="button"
                            aria-label={`Delete ${cmp.name}`}
                            onClick={() => void apiCall(`/api/workflows/business/campaigns/${encodeURIComponent(cmp.id)}?workspaceId=${encodeURIComponent(workspaceId)}`, 'DELETE')}
                            className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {!cmp.budgetApproved && canApprove && (
                        <button
                          type="button"
                          onClick={() =>
                            void apiCall(`/api/workflows/business/campaigns/${encodeURIComponent(cmp.id)}/approve`, 'POST', {
                              launchNow: true,
                            })
                          }
                          className={`${secondaryButtonClass()} min-h-[38px] text-xs`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          Approve Budget &amp; Launch
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
