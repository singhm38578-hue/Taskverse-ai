import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { listWorkspaceSocialPosts } from './socialMediaStore.ts';

export type CustomerStage = 'Lead' | 'Qualified' | 'Customer' | 'At Risk' | 'Churned';
export type OrderStage = 'Draft' | 'Proposal' | 'Confirmed' | 'Paid' | 'Fulfilled' | 'Cancelled';
export type CampaignStatus = 'Draft' | 'Pending Approval' | 'Scheduled' | 'Active' | 'Paused' | 'Completed';

export interface CustomerRecord {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  company: string;
  stage: CustomerStage;
  ownerName: string;
  followUpDueAt?: string;
  followUpDraft?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SalesOrderRecord {
  id: string;
  workspaceId: string;
  reference: string;
  title: string;
  customerId?: string;
  customerName: string;
  amount: number;
  currency: string;
  stage: OrderStage;
  notes: string;
  history: { stage: OrderStage; changedBy: string; changedAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface MarketingCampaignRecord {
  id: string;
  workspaceId: string;
  name: string;
  objective: string;
  channels: string[];
  budgetAmount: number;
  currency: string;
  budgetApproved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  status: CampaignStatus;
  startDate?: string;
  endDate?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessAutomationReport {
  generatedAt: string;
  workspaceId: string;
  contacts: {
    total: number;
    byStage: Record<CustomerStage, number>;
    overdueFollowUps: number;
  };
  orders: {
    total: number;
    pipelineAmount: number;
    paidOrFulfilledAmount: number;
    currency: string;
    byStage: Record<OrderStage, number>;
  };
  campaigns: {
    total: number;
    active: number;
    pendingApproval: number;
    totalBudget: number;
    approvedBudget: number;
    currency: string;
  };
  social: {
    totalPosts: number;
    draftPosts: number;
    scheduledPosts: number;
    publishedPosts: number;
    failedPosts: number;
  };
}

interface BusinessStore {
  contacts: CustomerRecord[];
  orders: SalesOrderRecord[];
  campaigns: MarketingCampaignRecord[];
}

const STORE_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(STORE_DIR, 'business-automation-store.json');

function emptyStore(): BusinessStore {
  return { contacts: [], orders: [], campaigns: [] };
}

function loadStore(): BusinessStore {
  try {
    if (!fs.existsSync(STORE_PATH)) return emptyStore();
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<BusinessStore>;
    return {
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
    };
  } catch {
    return emptyStore();
  }
}

const store: BusinessStore = loadStore();

function persistStore(): void {
  try {
    if (!fs.existsSync(STORE_DIR)) fs.mkdirSync(STORE_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only test containers
  }
}

function cleanText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

const VALID_CUSTOMER_STAGES = new Set<CustomerStage>(['Lead', 'Qualified', 'Customer', 'At Risk', 'Churned']);
const VALID_ORDER_STAGES = new Set<OrderStage>(['Draft', 'Proposal', 'Confirmed', 'Paid', 'Fulfilled', 'Cancelled']);
const VALID_CAMPAIGN_STATUSES = new Set<CampaignStatus>(['Draft', 'Pending Approval', 'Scheduled', 'Active', 'Paused', 'Completed']);

export function getBusinessAutomationState(workspaceId: string) {
  const contacts = store.contacts
    .filter((c) => c.workspaceId === workspaceId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const orders = store.orders
    .filter((o) => o.workspaceId === workspaceId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const campaigns = store.campaigns
    .filter((c) => c.workspaceId === workspaceId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return {
    contacts,
    orders,
    campaigns,
    report: generateBusinessReport(workspaceId),
  };
}

// Contacts / Customers
export function upsertCustomer(input: {
  workspaceId: string;
  id?: string;
  name: string;
  email?: string;
  company?: string;
  stage?: CustomerStage;
  ownerName?: string;
  followUpDueAt?: string;
  followUpDraft?: string;
  notes?: string;
}): CustomerRecord {
  const now = new Date().toISOString();
  const cleanEmail = cleanText(input.email, 160).toLowerCase();
  const existing =
    (input.id && store.contacts.find((c) => c.workspaceId === input.workspaceId && c.id === input.id)) ||
    (cleanEmail && store.contacts.find((c) => c.workspaceId === input.workspaceId && c.email === cleanEmail));

  if (existing) {
    if (input.name) existing.name = cleanText(input.name, 120);
    if (cleanEmail) existing.email = cleanEmail;
    if (input.company !== undefined) existing.company = cleanText(input.company, 120);
    if (input.stage && VALID_CUSTOMER_STAGES.has(input.stage)) existing.stage = input.stage;
    if (input.ownerName !== undefined) existing.ownerName = cleanText(input.ownerName, 100);
    if (input.followUpDueAt !== undefined) existing.followUpDueAt = cleanText(input.followUpDueAt, 40) || undefined;
    if (input.followUpDraft !== undefined) existing.followUpDraft = cleanText(input.followUpDraft, 2000) || undefined;
    if (input.notes !== undefined) existing.notes = cleanText(input.notes, 2000);
    existing.updatedAt = now;
    persistStore();
    return existing;
  }

  const record: CustomerRecord = {
    id: makeId('cust'),
    workspaceId: input.workspaceId,
    name: cleanText(input.name, 120) || cleanEmail || 'New Contact',
    email: cleanEmail,
    company: cleanText(input.company, 120),
    stage: input.stage && VALID_CUSTOMER_STAGES.has(input.stage) ? input.stage : 'Lead',
    ownerName: cleanText(input.ownerName, 100) || 'Unassigned',
    followUpDueAt: cleanText(input.followUpDueAt, 40) || undefined,
    followUpDraft: cleanText(input.followUpDraft, 2000) || undefined,
    notes: cleanText(input.notes, 2000),
    createdAt: now,
    updatedAt: now,
  };
  store.contacts.unshift(record);
  persistStore();
  return record;
}

export function deleteCustomer(workspaceId: string, id: string): boolean {
  const before = store.contacts.length;
  store.contacts = store.contacts.filter((c) => !(c.workspaceId === workspaceId && c.id === id));
  const removed = store.contacts.length < before;
  if (removed) persistStore();
  return removed;
}

// Sales & Orders
export function createSalesOrder(input: {
  workspaceId: string;
  title: string;
  customerId?: string;
  customerName?: string;
  amount?: number;
  currency?: string;
  stage?: OrderStage;
  notes?: string;
  actorName?: string;
}): SalesOrderRecord {
  const now = new Date().toISOString();
  const stage: OrderStage = input.stage && VALID_ORDER_STAGES.has(input.stage) ? input.stage : 'Draft';
  const amountNum = Number(input.amount);
  const record: SalesOrderRecord = {
    id: makeId('ord'),
    workspaceId: input.workspaceId,
    reference: `ORD-${Math.floor(1000 + Math.random() * 9000)}`,
    title: cleanText(input.title, 160) || 'New Sales Order',
    customerId: cleanText(input.customerId, 80) || undefined,
    customerName: cleanText(input.customerName, 120) || 'Unspecified Customer',
    amount: Number.isFinite(amountNum) && amountNum >= 0 ? Math.round(amountNum * 100) / 100 : 0,
    currency: cleanText(input.currency, 8).toUpperCase() || 'USD',
    stage,
    notes: cleanText(input.notes, 2000),
    history: [{ stage, changedBy: cleanText(input.actorName, 100) || 'System', changedAt: now }],
    createdAt: now,
    updatedAt: now,
  };
  store.orders.unshift(record);
  persistStore();
  return record;
}

export function updateSalesOrder(input: {
  workspaceId: string;
  id: string;
  title?: string;
  customerName?: string;
  amount?: number;
  currency?: string;
  stage?: OrderStage;
  notes?: string;
  actorName?: string;
}): SalesOrderRecord | null {
  const order = store.orders.find((o) => o.workspaceId === input.workspaceId && o.id === input.id);
  if (!order) return null;
  const now = new Date().toISOString();
  if (input.title !== undefined) order.title = cleanText(input.title, 160) || order.title;
  if (input.customerName !== undefined) order.customerName = cleanText(input.customerName, 120);
  if (input.amount !== undefined && Number.isFinite(Number(input.amount)) && Number(input.amount) >= 0) {
    order.amount = Math.round(Number(input.amount) * 100) / 100;
  }
  if (input.currency !== undefined) order.currency = cleanText(input.currency, 8).toUpperCase() || order.currency;
  if (input.notes !== undefined) order.notes = cleanText(input.notes, 2000);
  if (input.stage && VALID_ORDER_STAGES.has(input.stage) && input.stage !== order.stage) {
    order.stage = input.stage;
    order.history.push({
      stage: input.stage,
      changedBy: cleanText(input.actorName, 100) || 'System',
      changedAt: now,
    });
  }
  order.updatedAt = now;
  persistStore();
  return order;
}

export function deleteSalesOrder(workspaceId: string, id: string): boolean {
  const before = store.orders.length;
  store.orders = store.orders.filter((o) => !(o.workspaceId === workspaceId && o.id === id));
  const removed = store.orders.length < before;
  if (removed) persistStore();
  return removed;
}

// Marketing Campaigns
export function createMarketingCampaign(input: {
  workspaceId: string;
  name: string;
  objective?: string;
  channels?: string[];
  budgetAmount?: number;
  currency?: string;
  startDate?: string;
  endDate?: string;
  notes?: string;
}): MarketingCampaignRecord {
  const now = new Date().toISOString();
  const budgetNum = Number(input.budgetAmount);
  const cleanChannels = Array.isArray(input.channels)
    ? [...new Set(input.channels.map((c) => cleanText(c, 40)).filter(Boolean))].slice(0, 8)
    : [];
  const budgetAmount = Number.isFinite(budgetNum) && budgetNum >= 0 ? Math.round(budgetNum * 100) / 100 : 0;

  const record: MarketingCampaignRecord = {
    id: makeId('cmp'),
    workspaceId: input.workspaceId,
    name: cleanText(input.name, 140) || 'New Campaign',
    objective: cleanText(input.objective, 300),
    channels: cleanChannels.length > 0 ? cleanChannels : ['LinkedIn'],
    budgetAmount,
    currency: cleanText(input.currency, 8).toUpperCase() || 'USD',
    // Spend and launch strictly require explicit approval
    budgetApproved: false,
    status: budgetAmount > 0 ? 'Pending Approval' : 'Draft',
    startDate: cleanText(input.startDate, 40) || undefined,
    endDate: cleanText(input.endDate, 40) || undefined,
    notes: cleanText(input.notes, 2000),
    createdAt: now,
    updatedAt: now,
  };
  store.campaigns.unshift(record);
  persistStore();
  return record;
}

export function updateMarketingCampaign(input: {
  workspaceId: string;
  id: string;
  name?: string;
  objective?: string;
  channels?: string[];
  budgetAmount?: number;
  status?: CampaignStatus;
  startDate?: string;
  endDate?: string;
  notes?: string;
}): { ok: true; campaign: MarketingCampaignRecord } | { ok: false; status: number; error: string } {
  const campaign = store.campaigns.find((c) => c.workspaceId === input.workspaceId && c.id === input.id);
  if (!campaign) return { ok: false, status: 404, error: 'Campaign not found in this workspace.' };

  if (input.name !== undefined) campaign.name = cleanText(input.name, 140) || campaign.name;
  if (input.objective !== undefined) campaign.objective = cleanText(input.objective, 300);
  if (Array.isArray(input.channels)) {
    campaign.channels = [...new Set(input.channels.map((c) => cleanText(c, 40)).filter(Boolean))].slice(0, 8);
  }
  if (input.budgetAmount !== undefined && Number.isFinite(Number(input.budgetAmount)) && Number(input.budgetAmount) >= 0) {
    const nextBudget = Math.round(Number(input.budgetAmount) * 100) / 100;
    if (nextBudget !== campaign.budgetAmount) {
      campaign.budgetAmount = nextBudget;
      // Budget changes require fresh approval before spend/launch
      campaign.budgetApproved = false;
      campaign.approvedBy = undefined;
      campaign.approvedAt = undefined;
      if (nextBudget > 0 && campaign.status === 'Active') {
        campaign.status = 'Pending Approval';
      }
    }
  }
  if (input.status && VALID_CAMPAIGN_STATUSES.has(input.status)) {
    if ((input.status === 'Active' || input.status === 'Scheduled') && campaign.budgetAmount > 0 && !campaign.budgetApproved) {
      return {
        ok: false,
        status: 409,
        error: 'Campaign budget must be approved by an Owner, Admin, or Manager before launching or spending.',
      };
    }
    campaign.status = input.status;
  }
  if (input.startDate !== undefined) campaign.startDate = cleanText(input.startDate, 40) || undefined;
  if (input.endDate !== undefined) campaign.endDate = cleanText(input.endDate, 40) || undefined;
  if (input.notes !== undefined) campaign.notes = cleanText(input.notes, 2000);
  campaign.updatedAt = new Date().toISOString();
  persistStore();
  return { ok: true, campaign };
}

export function approveMarketingCampaign(input: {
  workspaceId: string;
  id: string;
  approverName: string;
  launchNow?: boolean;
}): MarketingCampaignRecord | null {
  const campaign = store.campaigns.find((c) => c.workspaceId === input.workspaceId && c.id === input.id);
  if (!campaign) return null;
  const now = new Date().toISOString();
  campaign.budgetApproved = true;
  campaign.approvedBy = cleanText(input.approverName, 100) || 'Manager';
  campaign.approvedAt = now;
  campaign.status = input.launchNow ? 'Active' : campaign.startDate ? 'Scheduled' : 'Draft';
  campaign.updatedAt = now;
  persistStore();
  return campaign;
}

export function deleteMarketingCampaign(workspaceId: string, id: string): boolean {
  const before = store.campaigns.length;
  store.campaigns = store.campaigns.filter((c) => !(c.workspaceId === workspaceId && c.id === id));
  const removed = store.campaigns.length < before;
  if (removed) persistStore();
  return removed;
}

export function findOverdueFollowUps(workspaceId: string, nowIso = new Date().toISOString()): CustomerRecord[] {
  const nowMs = new Date(nowIso).getTime();
  return store.contacts.filter((c) => {
    if (c.workspaceId !== workspaceId || !c.followUpDueAt) return false;
    if (c.stage === 'Churned') return false;
    const dueMs = new Date(c.followUpDueAt).getTime();
    return Number.isFinite(dueMs) && dueMs <= nowMs;
  });
}

export function generateBusinessReport(workspaceId: string): BusinessAutomationReport {
  const contacts = store.contacts.filter((c) => c.workspaceId === workspaceId);
  const orders = store.orders.filter((o) => o.workspaceId === workspaceId);
  const campaigns = store.campaigns.filter((c) => c.workspaceId === workspaceId);
  const socialPosts = listWorkspaceSocialPosts(workspaceId);

  const byStage: Record<CustomerStage, number> = {
    Lead: 0,
    Qualified: 0,
    Customer: 0,
    'At Risk': 0,
    Churned: 0,
  };
  for (const c of contacts) byStage[c.stage] = (byStage[c.stage] || 0) + 1;

  const orderByStage: Record<OrderStage, number> = {
    Draft: 0,
    Proposal: 0,
    Confirmed: 0,
    Paid: 0,
    Fulfilled: 0,
    Cancelled: 0,
  };
  let pipelineAmount = 0;
  let paidOrFulfilledAmount = 0;
  for (const o of orders) {
    orderByStage[o.stage] = (orderByStage[o.stage] || 0) + 1;
    if (o.stage !== 'Cancelled') pipelineAmount += o.amount;
    if (o.stage === 'Paid' || o.stage === 'Fulfilled') paidOrFulfilledAmount += o.amount;
  }

  let totalBudget = 0;
  let approvedBudget = 0;
  let active = 0;
  let pendingApproval = 0;
  for (const cmp of campaigns) {
    totalBudget += cmp.budgetAmount;
    if (cmp.budgetApproved) approvedBudget += cmp.budgetAmount;
    if (cmp.status === 'Active') active += 1;
    if (cmp.status === 'Pending Approval') pendingApproval += 1;
  }

  return {
    generatedAt: new Date().toISOString(),
    workspaceId,
    contacts: {
      total: contacts.length,
      byStage,
      overdueFollowUps: findOverdueFollowUps(workspaceId).length,
    },
    orders: {
      total: orders.length,
      pipelineAmount: Math.round(pipelineAmount * 100) / 100,
      paidOrFulfilledAmount: Math.round(paidOrFulfilledAmount * 100) / 100,
      currency: orders[0]?.currency || 'USD',
      byStage: orderByStage,
    },
    campaigns: {
      total: campaigns.length,
      active,
      pendingApproval,
      totalBudget: Math.round(totalBudget * 100) / 100,
      approvedBudget: Math.round(approvedBudget * 100) / 100,
      currency: campaigns[0]?.currency || 'USD',
    },
    social: {
      totalPosts: socialPosts.length,
      draftPosts: socialPosts.filter((p) => p.status === 'draft' || p.status === 'pending_approval').length,
      scheduledPosts: socialPosts.filter((p) => p.status === 'scheduled').length,
      publishedPosts: socialPosts.filter((p) => p.status === 'published').length,
      failedPosts: socialPosts.filter((p) => p.status === 'failed').length,
    },
  };
}

export function purgeBusinessAutomationForTest(workspaceId: string): void {
  store.contacts = store.contacts.filter((c) => c.workspaceId !== workspaceId);
  store.orders = store.orders.filter((o) => o.workspaceId !== workspaceId);
  store.campaigns = store.campaigns.filter((c) => c.workspaceId !== workspaceId);
  persistStore();
}
