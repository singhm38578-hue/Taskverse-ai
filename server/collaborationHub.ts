import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CanonicalRole } from './collabAuth.ts';

export type HubLanguage = 'en' | 'en-IN' | 'hi';
export type HubCurrency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'SGD' | 'AED';
export type HubRole = 'Owner' | 'Admin' | 'Manager' | 'Member' | 'Guest';

export interface HubWorkspace {
  id: string;
  name: string;
  industry: string;
  description: string;
  ownerId: string;
  ownerEmail: string;
  country: string;
  timezone: string;
  language: HubLanguage;
  currency: HubCurrency;
  createdAt: string;
  updatedAt: string;
}

export interface HubMember {
  id: string;
  workspaceId: string;
  userId?: string;
  name: string;
  email: string;
  role: HubRole;
  country: string;
  phoneCountryCode: string;
  phoneNumber?: string;
  timezone: string;
  status: 'Active' | 'Removed';
  joinedAt: string;
}

export interface HubInvitation {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  role: HubRole;
  country: string;
  phoneCountryCode: string;
  timezone: string;
  invitedById: string;
  invitedByName: string;
  status: 'Pending In-App' | 'Accepted' | 'Rejected' | 'Revoked';
  deliveryMode: 'in_app_only';
  emailSent: false;
  createdAt: string;
  respondedAt?: string;
}

export interface HubProject {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  status: 'Planning' | 'Active' | 'On Hold' | 'Completed';
  ownerName: string;
  memberIds: string[];
  agentIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface HubTask {
  id: string;
  workspaceId: string;
  projectId?: string;
  title: string;
  description: string;
  assigneeType: 'human' | 'agent';
  assigneeId: string;
  assigneeName: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'To Do' | 'In Progress' | 'In Review' | 'Completed' | 'Changes Requested' | 'Rejected';
  requiresApproval: boolean;
  approvedBy?: string;
  outputSummary?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface HubMessage {
  id: string;
  workspaceId: string;
  channelType: 'workspace' | 'project';
  projectId?: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderType: 'human' | 'agent';
  body: string;
  mentions: string[];
  createdAt: string;
}

export interface HubTaskComment {
  id: string;
  workspaceId: string;
  taskId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorType: 'human' | 'agent';
  body: string;
  mentions: string[];
  createdAt: string;
}

export interface HubSharedFile {
  id: string;
  workspaceId: string;
  projectId?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storedFileName: string;
  uploadedById: string;
  uploadedByName: string;
  createdAt: string;
}

export interface HubNotification {
  id: string;
  workspaceId: string;
  type:
    | 'task_assigned'
    | 'mention'
    | 'invitation'
    | 'approval_requested'
    | 'task_completed'
    | 'workflow_failed'
    | 'member_joined'
    | 'member_updated';
  title: string;
  detail: string;
  targetId?: string;
  read: boolean;
  createdAt: string;
}

export interface HubActivityEntry {
  id: string;
  workspaceId: string;
  actorName: string;
  actorRole: string;
  category: 'workspace' | 'membership' | 'project' | 'task' | 'message' | 'file' | 'approval';
  action: string;
  detail: string;
  timestamp: string;
}

export interface HubWorkspacePrefs {
  workspaceId: string;
  language: HubLanguage;
  timezone: string;
  currency: HubCurrency;
  country: string;
  updatedAt: string;
}

interface HubStoreShape {
  workspaces: HubWorkspace[];
  members: HubMember[];
  invitations: HubInvitation[];
  projects: HubProject[];
  tasks: HubTask[];
  messages: HubMessage[];
  comments: HubTaskComment[];
  files: HubSharedFile[];
  notifications: HubNotification[];
  activity: HubActivityEntry[];
  preferences: HubWorkspacePrefs[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'collaboration-hub.json');
const FILES_DIR = path.resolve(DATA_DIR, 'shared-files');
const MAX_FILE_BYTES = 1_048_576; // 1 MB safe limit for local server storage
const ALLOWED_MIME_TYPES = new Set<string>([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

let hubCache: HubStoreShape | null = null;

function ensureLoaded(): HubStoreShape {
  if (hubCache) return hubCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as Partial<HubStoreShape>;
      hubCache = {
        workspaces: Array.isArray(parsed.workspaces) ? parsed.workspaces : [],
        members: Array.isArray(parsed.members) ? parsed.members : [],
        invitations: Array.isArray(parsed.invitations) ? parsed.invitations : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        comments: Array.isArray(parsed.comments) ? parsed.comments : [],
        files: Array.isArray(parsed.files) ? parsed.files : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        activity: Array.isArray(parsed.activity) ? parsed.activity : [],
        preferences: Array.isArray(parsed.preferences) ? parsed.preferences : [],
      };
      return hubCache;
    }
  } catch {
    // Non-fatal fallback
  }
  hubCache = {
    workspaces: [],
    members: [],
    invitations: [],
    projects: [],
    tasks: [],
    messages: [],
    comments: [],
    files: [],
    notifications: [],
    activity: [],
    preferences: [],
  };
  return hubCache;
}

function persistHub(): void {
  if (!hubCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(hubCache, null, 2), { mode: 0o600, encoding: 'utf8' });
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal
  }
}

function recordActivity(entry: Omit<HubActivityEntry, 'id' | 'timestamp'>): void {
  const store = ensureLoaded();
  store.activity.unshift({
    ...entry,
    id: `hact-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    detail: entry.detail.slice(0, 400),
    timestamp: new Date().toISOString(),
  });
  if (store.activity.length > 500) store.activity.splice(500);
}

function recordNotification(entry: Omit<HubNotification, 'id' | 'read' | 'createdAt'>): void {
  const store = ensureLoaded();
  store.notifications.unshift({
    ...entry,
    id: `hntf-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    detail: entry.detail.slice(0, 300),
    read: false,
    createdAt: new Date().toISOString(),
  });
  if (store.notifications.length > 300) store.notifications.splice(300);
}

export function extractMentions(body: string): string[] {
  const found = new Set<string>();
  const re = /@([A-Za-z0-9][A-Za-z0-9._-]{1,40})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    found.add(m[1]);
    if (found.size >= 10) break;
  }
  return [...found];
}

function normalizeHubRole(raw: unknown): HubRole {
  if (raw === 'Owner' || raw === 'Admin' || raw === 'Manager' || raw === 'Member' || raw === 'Guest') {
    return raw;
  }
  if (raw === 'Viewer') return 'Guest';
  return 'Member';
}

function safeFileBaseName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._ -]/g, '_').trim();
  return (base || 'shared-file').slice(0, 120);
}

export function getHubRoleForUser(
  workspaceId: string,
  userId: string,
  fallbackRole: CanonicalRole
): CanonicalRole {
  const store = ensureLoaded();
  const member = store.members.find(
    (m) => m.workspaceId === workspaceId && m.userId === userId && m.status === 'Active'
  );
  if (member) return member.role;
  const ws = store.workspaces.find((w) => w.id === workspaceId && w.ownerId === userId);
  if (ws) return 'Owner';
  return fallbackRole;
}

export function getHubMembershipStatus(
  workspaceId: string,
  userId: string
): 'owner' | 'member' | 'inactive' | 'none' {
  const store = ensureLoaded();
  const activeMember = store.members.find(
    (m) => m.workspaceId === workspaceId && m.userId === userId && m.status === 'Active'
  );
  if (activeMember) {
    return activeMember.role === 'Owner' ? 'owner' : 'member';
  }
  const ownedWs = store.workspaces.find((w) => w.id === workspaceId && w.ownerId === userId);
  if (ownedWs) return 'owner';
  const inactiveMember = store.members.find(
    (m) => m.workspaceId === workspaceId && m.userId === userId && m.status !== 'Active'
  );
  if (inactiveMember) return 'inactive';
  return 'none';
}

export function getHubState(workspaceId: string, callerId: string) {
  const store = ensureLoaded();
  const prefs =
    store.preferences.find((p) => p.workspaceId === workspaceId) || {
      workspaceId,
      language: 'en-IN' as HubLanguage,
      timezone: 'Asia/Kolkata',
      currency: 'INR' as HubCurrency,
      country: 'India',
      updatedAt: new Date().toISOString(),
    };

  return {
    workspaceId,
    preferences: prefs,
    workspaces: store.workspaces.filter(
      (w) =>
        w.ownerId === callerId ||
        store.members.some((m) => m.workspaceId === w.id && m.userId === callerId && m.status === 'Active')
    ),
    members: store.members.filter((m) => m.workspaceId === workspaceId && m.status === 'Active'),
    invitations: store.invitations.filter((i) => i.workspaceId === workspaceId),
    projects: store.projects.filter((p) => p.workspaceId === workspaceId),
    tasks: store.tasks.filter((t) => t.workspaceId === workspaceId),
    messages: store.messages.filter((m) => m.workspaceId === workspaceId).slice(-100),
    comments: store.comments.filter((c) => c.workspaceId === workspaceId),
    files: store.files
      .filter((f) => f.workspaceId === workspaceId)
      .map(({ storedFileName: _hidden, ...pub }) => pub),
    notifications: store.notifications.filter((n) => n.workspaceId === workspaceId).slice(0, 60),
    activity: store.activity.filter((a) => a.workspaceId === workspaceId).slice(0, 80),
  };
}

export function updateHubPreferences(input: {
  workspaceId: string;
  actorName: string;
  actorRole: string;
  language?: string;
  timezone?: string;
  currency?: string;
  country?: string;
}): HubWorkspacePrefs {
  const store = ensureLoaded();
  const lang: HubLanguage =
    input.language === 'hi' || input.language === 'en' || input.language === 'en-IN'
      ? input.language
      : 'en-IN';
  const cur: HubCurrency =
    input.currency === 'INR' ||
    input.currency === 'USD' ||
    input.currency === 'EUR' ||
    input.currency === 'GBP' ||
    input.currency === 'SGD' ||
    input.currency === 'AED'
      ? input.currency
      : 'INR';
  const tz = (input.timezone || 'Asia/Kolkata').trim().slice(0, 60);
  const country = (input.country || 'India').trim().slice(0, 60);
  const now = new Date().toISOString();

  let existing = store.preferences.find((p) => p.workspaceId === input.workspaceId);
  if (existing) {
    existing.language = lang;
    existing.timezone = tz;
    existing.currency = cur;
    existing.country = country;
    existing.updatedAt = now;
  } else {
    existing = { workspaceId: input.workspaceId, language: lang, timezone: tz, currency: cur, country, updatedAt: now };
    store.preferences.push(existing);
  }
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    category: 'workspace',
    action: 'preferences_updated',
    detail: `Locale updated to ${lang}, timezone ${tz}, currency ${cur}.`,
  });
  persistHub();
  return existing;
}

export function createHubWorkspace(input: {
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  name: string;
  industry: string;
  description: string;
  country?: string;
  timezone?: string;
  language?: string;
  currency?: string;
}): HubWorkspace {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const id = `ws-hub-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const lang: HubLanguage =
    input.language === 'hi' || input.language === 'en' || input.language === 'en-IN'
      ? input.language
      : 'en-IN';
  const currency: HubCurrency =
    input.currency === 'USD' ||
    input.currency === 'EUR' ||
    input.currency === 'GBP' ||
    input.currency === 'SGD' ||
    input.currency === 'AED'
      ? input.currency
      : 'INR';

  const ws: HubWorkspace = {
    id,
    name: input.name.trim().slice(0, 100),
    industry: input.industry.trim().slice(0, 80) || 'Technology',
    description: input.description.trim().slice(0, 300),
    ownerId: input.ownerId,
    ownerEmail: input.ownerEmail,
    country: (input.country || 'India').trim().slice(0, 60),
    timezone: (input.timezone || 'Asia/Kolkata').trim().slice(0, 60),
    language: lang,
    currency,
    createdAt: now,
    updatedAt: now,
  };
  store.workspaces.unshift(ws);
  store.members.push({
    id: `hmem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    workspaceId: id,
    userId: input.ownerId,
    name: input.ownerName,
    email: input.ownerEmail,
    role: 'Owner',
    country: ws.country,
    phoneCountryCode: ws.country === 'India' ? '+91' : '+1',
    timezone: ws.timezone,
    status: 'Active',
    joinedAt: now,
  });
  recordActivity({
    workspaceId: id,
    actorName: input.ownerName,
    actorRole: 'Owner',
    category: 'workspace',
    action: 'workspace_created',
    detail: `Created global collaboration workspace "${ws.name}" (${ws.country}, ${ws.timezone}, ${ws.currency}).`,
  });
  persistHub();
  return ws;
}

export function createHubInvitation(input: {
  workspaceId: string;
  invitedById: string;
  invitedByName: string;
  actorRole: string;
  name: string;
  email: string;
  role: string;
  country?: string;
  phoneCountryCode?: string;
  timezone?: string;
}): HubInvitation {
  const store = ensureLoaded();
  const inv: HubInvitation = {
    id: `hinv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    workspaceId: input.workspaceId,
    email: input.email.trim().toLowerCase(),
    name: input.name.trim().slice(0, 80),
    role: normalizeHubRole(input.role),
    country: (input.country || 'India').trim().slice(0, 60),
    phoneCountryCode: (input.phoneCountryCode || '+91').trim().slice(0, 10),
    timezone: (input.timezone || 'Asia/Kolkata').trim().slice(0, 60),
    invitedById: input.invitedById,
    invitedByName: input.invitedByName,
    status: 'Pending In-App',
    deliveryMode: 'in_app_only',
    emailSent: false,
    createdAt: new Date().toISOString(),
  };
  store.invitations.unshift(inv);
  recordNotification({
    workspaceId: input.workspaceId,
    type: 'invitation',
    title: `Invitation created for ${inv.name}`,
    detail: `Invited ${inv.email} as ${inv.role} (${inv.country}, ${inv.timezone}). In-app only — no email sent.`,
    targetId: inv.id,
  });
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.invitedByName,
    actorRole: input.actorRole,
    category: 'membership',
    action: 'member_invited',
    detail: `Invited ${inv.name} (${inv.email}) as ${inv.role} from ${inv.country}.`,
  });
  persistHub();
  return inv;
}

export function respondHubInvitation(input: {
  workspaceId: string;
  invitationId: string;
  action: 'accept' | 'reject' | 'revoke';
  actorId: string;
  actorName: string;
  actorRole: string;
}): { ok: true; invitation: HubInvitation; member?: HubMember } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const inv = store.invitations.find(
    (i) => i.id === input.invitationId && i.workspaceId === input.workspaceId
  );
  if (!inv) return { ok: false, status: 404, error: 'Invitation not found.' };
  if (inv.status !== 'Pending In-App') {
    return { ok: false, status: 400, error: `Invitation is already ${inv.status}.` };
  }

  inv.respondedAt = new Date().toISOString();
  if (input.action === 'revoke') {
    inv.status = 'Revoked';
    recordActivity({
      workspaceId: input.workspaceId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      category: 'membership',
      action: 'invitation_revoked',
      detail: `Revoked invitation for ${inv.email}.`,
    });
    persistHub();
    return { ok: true, invitation: inv };
  }
  if (input.action === 'reject') {
    inv.status = 'Rejected';
    recordActivity({
      workspaceId: input.workspaceId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      category: 'membership',
      action: 'invitation_rejected',
      detail: `Declined invitation for ${inv.email}.`,
    });
    persistHub();
    return { ok: true, invitation: inv };
  }

  inv.status = 'Accepted';
  const member: HubMember = {
    id: `hmem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    workspaceId: input.workspaceId,
    userId: input.actorId,
    name: inv.name,
    email: inv.email,
    role: inv.role,
    country: inv.country,
    phoneCountryCode: inv.phoneCountryCode,
    timezone: inv.timezone,
    status: 'Active',
    joinedAt: new Date().toISOString(),
  };
  store.members.push(member);
  recordNotification({
    workspaceId: input.workspaceId,
    type: 'member_joined',
    title: `${member.name} joined as ${member.role}`,
    detail: `${member.country} · ${member.timezone}`,
    targetId: member.id,
  });
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.actorName,
    actorRole: member.role,
    category: 'membership',
    action: 'invitation_accepted',
    detail: `${member.name} (${member.email}) accepted invitation and joined as ${member.role}.`,
  });
  persistHub();
  return { ok: true, invitation: inv, member };
}

export function updateHubMemberRole(input: {
  workspaceId: string;
  memberId: string;
  newRole: string;
  actorName: string;
  actorRole: string;
}): { ok: true; member: HubMember } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const member = store.members.find(
    (m) => m.id === input.memberId && m.workspaceId === input.workspaceId && m.status === 'Active'
  );
  if (!member) return { ok: false, status: 404, error: 'Member not found.' };
  if (member.role === 'Owner' && input.actorRole !== 'Owner') {
    return { ok: false, status: 403, error: 'Only an Owner can change another Owner role.' };
  }
  const prevRole = member.role;
  const nextRole = normalizeHubRole(input.newRole);
  member.role = nextRole;
  recordNotification({
    workspaceId: input.workspaceId,
    type: 'member_updated',
    title: `Role updated for ${member.name}`,
    detail: `Changed from ${prevRole} to ${nextRole}.`,
    targetId: member.id,
  });
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    category: 'membership',
    action: 'role_changed',
    detail: `Changed ${member.name} role from ${prevRole} to ${nextRole}.`,
  });
  persistHub();
  return { ok: true, member };
}

export function removeHubMember(input: {
  workspaceId: string;
  memberId: string;
  actorName: string;
  actorRole: string;
}): { ok: true } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const member = store.members.find(
    (m) => m.id === input.memberId && m.workspaceId === input.workspaceId && m.status === 'Active'
  );
  if (!member) return { ok: false, status: 404, error: 'Member not found.' };
  if (member.role === 'Owner' && input.actorRole !== 'Owner') {
    return { ok: false, status: 403, error: 'Only an Owner can remove another Owner.' };
  }
  member.status = 'Removed';
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    category: 'membership',
    action: 'member_removed',
    detail: `Removed ${member.name} (${member.email}, ${member.role}) from workspace.`,
  });
  persistHub();
  return { ok: true };
}

export function createHubProject(input: {
  workspaceId: string;
  name: string;
  description: string;
  ownerName: string;
  actorRole: string;
  memberIds?: string[];
  agentIds?: string[];
}): HubProject {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const project: HubProject = {
    id: `hproj-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    workspaceId: input.workspaceId,
    name: input.name.trim().slice(0, 120),
    description: input.description.trim().slice(0, 500),
    status: 'Active',
    ownerName: input.ownerName,
    memberIds: Array.isArray(input.memberIds) ? input.memberIds.slice(0, 40) : [],
    agentIds: Array.isArray(input.agentIds) ? input.agentIds.slice(0, 20) : [],
    createdAt: now,
    updatedAt: now,
  };
  store.projects.unshift(project);
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.ownerName,
    actorRole: input.actorRole,
    category: 'project',
    action: 'project_created',
    detail: `Created project "${project.name}" with ${project.memberIds.length} human(s) and ${project.agentIds.length} AI agent(s).`,
  });
  persistHub();
  return project;
}

export function createHubTask(input: {
  workspaceId: string;
  projectId?: string;
  title: string;
  description: string;
  assigneeType: 'human' | 'agent';
  assigneeId: string;
  assigneeName: string;
  priority?: string;
  requiresApproval?: boolean;
  createdBy: string;
  actorRole: string;
}): HubTask {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const priority =
    input.priority === 'Low' || input.priority === 'High' || input.priority === 'Urgent'
      ? input.priority
      : 'Medium';

  const task: HubTask = {
    id: `htask-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    workspaceId: input.workspaceId,
    projectId: input.projectId || undefined,
    title: input.title.trim().slice(0, 140),
    description: input.description.trim().slice(0, 800),
    assigneeType: input.assigneeType === 'agent' ? 'agent' : 'human',
    assigneeId: input.assigneeId.trim().slice(0, 100),
    assigneeName: input.assigneeName.trim().slice(0, 100),
    priority,
    status: 'To Do',
    requiresApproval: Boolean(input.requiresApproval),
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
  };
  store.tasks.unshift(task);
  recordNotification({
    workspaceId: input.workspaceId,
    type: 'task_assigned',
    title: `Task assigned to ${task.assigneeName}`,
    detail: `"${task.title}" (${task.assigneeType === 'agent' ? 'AI Agent' : 'Human'}) · ${task.priority}`,
    targetId: task.id,
  });
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.createdBy,
    actorRole: input.actorRole,
    category: 'task',
    action: 'task_assigned',
    detail: `Assigned "${task.title}" to ${task.assigneeName} (${task.assigneeType}).`,
  });
  persistHub();
  return task;
}

export function updateHubTaskStatus(input: {
  workspaceId: string;
  taskId: string;
  status: HubTask['status'];
  outputSummary?: string;
  actorName: string;
  actorRole: string;
}): { ok: true; task: HubTask } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const task = store.tasks.find((t) => t.id === input.taskId && t.workspaceId === input.workspaceId);
  if (!task) return { ok: false, status: 404, error: 'Task not found.' };

  task.status = input.status;
  task.updatedAt = new Date().toISOString();
  if (input.outputSummary) task.outputSummary = input.outputSummary.slice(0, 1000);
  if (input.status === 'Completed') task.approvedBy = input.actorName;

  if (input.status === 'In Review') {
    recordNotification({
      workspaceId: input.workspaceId,
      type: 'approval_requested',
      title: `Approval requested: ${task.title}`,
      detail: `Submitted by ${input.actorName} for human review.`,
      targetId: task.id,
    });
  } else if (input.status === 'Completed') {
    recordNotification({
      workspaceId: input.workspaceId,
      type: 'task_completed',
      title: `Task completed: ${task.title}`,
      detail: `Completed / approved by ${input.actorName}.`,
      targetId: task.id,
    });
  }
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    category: input.status === 'In Review' || input.status === 'Rejected' ? 'approval' : 'task',
    action: `task_${input.status.toLowerCase().replace(/\s+/g, '_')}`,
    detail: `Updated "${task.title}" to ${input.status}.`,
  });
  persistHub();
  return { ok: true, task };
}

export function postHubMessage(input: {
  workspaceId: string;
  channelType: 'workspace' | 'project';
  projectId?: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderType?: 'human' | 'agent';
  body: string;
}): HubMessage {
  const store = ensureLoaded();
  const body = input.body.trim().slice(0, 2000);
  const mentions = extractMentions(body);
  const msg: HubMessage = {
    id: `hmsg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    workspaceId: input.workspaceId,
    channelType: input.channelType === 'project' ? 'project' : 'workspace',
    projectId: input.channelType === 'project' ? input.projectId : undefined,
    senderId: input.senderId,
    senderName: input.senderName,
    senderRole: input.senderRole,
    senderType: input.senderType === 'agent' ? 'agent' : 'human',
    body,
    mentions,
    createdAt: new Date().toISOString(),
  };
  store.messages.push(msg);
  if (store.messages.length > 400) store.messages.splice(0, store.messages.length - 400);

  if (mentions.length > 0) {
    recordNotification({
      workspaceId: input.workspaceId,
      type: 'mention',
      title: `${msg.senderName} mentioned ${mentions.map((m) => `@${m}`).join(', ')}`,
      detail: body.slice(0, 140),
      targetId: msg.projectId || msg.id,
    });
  }
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: msg.senderName,
    actorRole: msg.senderRole,
    category: 'message',
    action: msg.channelType === 'project' ? 'project_message' : 'team_message',
    detail: `Posted message${mentions.length ? ` mentioning ${mentions.join(', ')}` : ''}.`,
  });
  persistHub();
  return msg;
}

export function addHubTaskComment(input: {
  workspaceId: string;
  taskId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorType?: 'human' | 'agent';
  body: string;
}): { ok: true; comment: HubTaskComment } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const task = store.tasks.find((t) => t.id === input.taskId && t.workspaceId === input.workspaceId);
  if (!task) return { ok: false, status: 404, error: 'Task not found.' };
  const body = input.body.trim().slice(0, 1500);
  if (!body) return { ok: false, status: 400, error: 'Comment cannot be empty.' };

  const mentions = extractMentions(body);
  const comment: HubTaskComment = {
    id: `hcmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    workspaceId: input.workspaceId,
    taskId: input.taskId,
    authorId: input.authorId,
    authorName: input.authorName,
    authorRole: input.authorRole,
    authorType: input.authorType === 'agent' ? 'agent' : 'human',
    body,
    mentions,
    createdAt: new Date().toISOString(),
  };
  store.comments.push(comment);
  if (mentions.length > 0) {
    recordNotification({
      workspaceId: input.workspaceId,
      type: 'mention',
      title: `${comment.authorName} mentioned ${mentions.map((m) => `@${m}`).join(', ')} on "${task.title}"`,
      detail: body.slice(0, 140),
      targetId: task.id,
    });
  }
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: comment.authorName,
    actorRole: comment.authorRole,
    category: 'task',
    action: 'task_comment',
    detail: `Commented on "${task.title}".`,
  });
  persistHub();
  return { ok: true, comment };
}

export function uploadHubFile(input: {
  workspaceId: string;
  projectId?: string;
  originalName: string;
  mimeType: string;
  contentBase64: string;
  uploadedById: string;
  uploadedByName: string;
  actorRole: string;
}): { ok: true; file: Omit<HubSharedFile, 'storedFileName'> } | { ok: false; status: number; error: string } {
  const mime = input.mimeType.trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported file type. Allowed: PDF, TXT, MD, CSV, JSON, PNG, JPG, WebP.',
    };
  }
  const buf = Buffer.from(input.contentBase64, 'base64');
  if (buf.length === 0 || buf.length > MAX_FILE_BYTES) {
    return { ok: false, status: 400, error: 'File must be between 1 byte and 1 MB.' };
  }

  if (!fs.existsSync(FILES_DIR)) fs.mkdirSync(FILES_DIR, { recursive: true });
  const id = `hfile-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storedFileName = `${id}.bin`;
  const targetPath = path.resolve(FILES_DIR, storedFileName);
  if (!targetPath.startsWith(FILES_DIR + path.sep)) {
    return { ok: false, status: 400, error: 'Invalid file storage path.' };
  }
  fs.writeFileSync(targetPath, buf, { mode: 0o600 });

  const store = ensureLoaded();
  const rec: HubSharedFile = {
    id,
    workspaceId: input.workspaceId,
    projectId: input.projectId || undefined,
    originalName: safeFileBaseName(input.originalName),
    mimeType: mime,
    sizeBytes: buf.length,
    storedFileName,
    uploadedById: input.uploadedById,
    uploadedByName: input.uploadedByName,
    createdAt: new Date().toISOString(),
  };
  store.files.unshift(rec);
  recordActivity({
    workspaceId: input.workspaceId,
    actorName: input.uploadedByName,
    actorRole: input.actorRole,
    category: 'file',
    action: 'file_uploaded',
    detail: `Shared file "${rec.originalName}" (${rec.sizeBytes} bytes, ${rec.mimeType}).`,
  });
  persistHub();
  const { storedFileName: _hidden, ...pub } = rec;
  return { ok: true, file: pub };
}

export function resolveHubFileForDownload(
  workspaceId: string,
  fileId: string
): { ok: true; file: HubSharedFile; filePath: string } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const file = store.files.find((f) => f.id === fileId && f.workspaceId === workspaceId);
  if (!file) return { ok: false, status: 404, error: 'Shared file not found.' };
  const filePath = path.resolve(FILES_DIR, file.storedFileName);
  if (!filePath.startsWith(FILES_DIR + path.sep) || !fs.existsSync(filePath)) {
    return { ok: false, status: 404, error: 'File contents unavailable.' };
  }
  return { ok: true, file, filePath };
}

export function deleteHubFile(
  workspaceId: string,
  fileId: string,
  actorName: string,
  actorRole: string
): boolean {
  const store = ensureLoaded();
  const target = store.files.find((f) => f.id === fileId && f.workspaceId === workspaceId);
  if (!target) return false;
  store.files = store.files.filter((f) => !(f.id === fileId && f.workspaceId === workspaceId));
  const filePath = path.resolve(FILES_DIR, target.storedFileName);
  if (filePath.startsWith(FILES_DIR + path.sep) && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Non-fatal
    }
  }
  recordActivity({
    workspaceId,
    actorName,
    actorRole,
    category: 'file',
    action: 'file_deleted',
    detail: `Deleted shared file "${target.originalName}".`,
  });
  persistHub();
  return true;
}

export function markHubNotificationsRead(workspaceId: string, notificationId?: string): number {
  const store = ensureLoaded();
  let count = 0;
  for (const n of store.notifications) {
    if (n.workspaceId === workspaceId && (!notificationId || n.id === notificationId) && !n.read) {
      n.read = true;
      count++;
    }
  }
  persistHub();
  return count;
}

export function revokeUserHubMemberships(userId: string): number {
  const store = ensureLoaded();
  let removed = 0;
  for (const m of store.members) {
    if (m.userId === userId && m.status === 'Active') {
      m.status = 'Removed';
      m.name = 'Deleted Account';
      m.email = 'deleted@redacted.local';
      removed += 1;
    }
  }
  if (removed > 0) persistHub();
  return removed;
}

export function getMemberUserId(workspaceId: string, memberId: string): string | undefined {
  const store = ensureLoaded();
  return store.members.find((m) => m.workspaceId === workspaceId && m.id === memberId)?.userId;
}

export function exportUserHubData(workspaceId: string, userId: string) {
  const store = ensureLoaded();
  return {
    memberships: store.members
      .filter((m) => m.userId === userId)
      .map(({ workspaceId: wsId, name, email, role, country, phoneCountryCode, timezone, status, joinedAt }) => ({
        workspaceId: wsId,
        name,
        email,
        role,
        country,
        phoneCountryCode,
        timezone,
        status,
        joinedAt,
      })),
    workspaces: store.workspaces.filter(
      (w) =>
        w.ownerId === userId ||
        store.members.some((m) => m.workspaceId === w.id && m.userId === userId && m.status === 'Active')
    ),
    projects: store.projects.filter((p) => p.workspaceId === workspaceId),
    tasks: store.tasks.filter((t) => t.workspaceId === workspaceId),
    messages: store.messages.filter((m) => m.workspaceId === workspaceId && m.senderId === userId),
    comments: store.comments.filter((c) => c.workspaceId === workspaceId && c.authorId === userId),
    filesMetadata: store.files
      .filter((f) => f.workspaceId === workspaceId)
      .map(({ storedFileName: _hidden, ...pub }) => pub),
  };
}

