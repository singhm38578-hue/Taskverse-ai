import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export type DiscussionMode =
  | 'team_discussion'
  | 'brainstorming'
  | 'debate'
  | 'problem_solving'
  | 'decision_meeting'
  | 'review_mode';

export type DiscussionStatus =
  | 'draft'
  | 'running'
  | 'paused'
  | 'completed'
  | 'partial'
  | 'stopped';

export interface DiscussionParticipantRecord {
  id: string;
  name: string;
  role: string;
  capabilities: string[];
  instructions?: string;
  perspective?: string;
  stanceLabel?: string;
}

export interface DiscussionMessageRecord {
  id: string;
  round: number;
  speakerType: 'agent' | 'manager' | 'user';
  agentId?: string;
  agentName: string;
  agentRole: string;
  respondingToAgentName?: string;
  stance?: string;
  messageKind: 'opening' | 'response' | 'challenge' | 'moderation' | 'conclusion' | 'user_note';
  text: string;
  model?: string;
  latencyMs?: number;
  timestamp: string;
  failed?: boolean;
  error?: string;
}

export interface DiscussionActionItemRecord {
  id: string;
  title: string;
  description: string;
  assigneeRole?: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  createdInWorkspace?: boolean;
}

export interface DiscussionConclusionRecord {
  summary: string;
  agreements: string[];
  disagreements: string[];
  factsVsAssumptions: string;
  recommendedDecision: string;
  actionItems: DiscussionActionItemRecord[];
  generatedAt: string;
}

export interface StoredDiscussionRecord {
  id: string;
  workspaceId: string;
  teamId: string;
  teamName: string;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
  mode: DiscussionMode;
  topic: string;
  language: string;
  participantAgentIds: string[];
  participantAgents: DiscussionParticipantRecord[];
  maxRounds: number;
  currentRound: number;
  maxTurns: number;
  status: DiscussionStatus;
  messages: DiscussionMessageRecord[];
  conclusion?: DiscussionConclusionRecord;
  createdAt: string;
  updatedAt: string;
}

interface DiscussionStoreFile {
  version: 1;
  discussions: StoredDiscussionRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'discussions-store.json');
const MAX_DISCUSSIONS_PER_WORKSPACE = 50;
const MAX_MESSAGES_PER_DISCUSSION = 40;

const ALLOWED_MODES = new Set<DiscussionMode>([
  'team_discussion',
  'brainstorming',
  'debate',
  'problem_solving',
  'decision_meeting',
  'review_mode',
]);

const ALLOWED_STATUSES = new Set<DiscussionStatus>([
  'draft',
  'running',
  'paused',
  'completed',
  'partial',
  'stopped',
]);

let cache: DiscussionStoreFile | null = null;

function ensureLoaded(): DiscussionStoreFile {
  if (cache) return cache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DiscussionStoreFile>;
      if (Array.isArray(parsed?.discussions)) {
        cache = { version: 1, discussions: parsed.discussions };
        return cache;
      }
    }
  } catch (err) {
    console.warn(
      '[DISCUSSION-STORE] Failed to load store, starting fresh:',
      err instanceof Error ? err.message : err
    );
  }
  cache = { version: 1, discussions: [] };
  return cache;
}

function persist() {
  if (!cache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(cache, null, 2), 'utf8');
  } catch (err) {
    console.warn(
      '[DISCUSSION-STORE] Failed to persist discussions store:',
      err instanceof Error ? err.message : err
    );
  }
}

export function normalizeDiscussionMode(raw: unknown): DiscussionMode {
  const s = String(raw || '').trim();
  return ALLOWED_MODES.has(s as DiscussionMode) ? (s as DiscussionMode) : 'team_discussion';
}

export function normalizeDiscussionStatus(raw: unknown): DiscussionStatus {
  const s = String(raw || '').trim();
  return ALLOWED_STATUSES.has(s as DiscussionStatus) ? (s as DiscussionStatus) : 'draft';
}

export function listWorkspaceDiscussions(
  workspaceId: string,
  teamId?: string
): StoredDiscussionRecord[] {
  const store = ensureLoaded();
  return store.discussions
    .filter((d) => d.workspaceId === workspaceId && (!teamId || d.teamId === teamId))
    .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
    .slice(0, MAX_DISCUSSIONS_PER_WORKSPACE);
}

export function getWorkspaceDiscussionById(
  workspaceId: string,
  discussionId: string
): StoredDiscussionRecord | null {
  const store = ensureLoaded();
  return (
    store.discussions.find((d) => d.workspaceId === workspaceId && d.id === discussionId) || null
  );
}

function sanitizePriority(raw: unknown): 'Low' | 'Medium' | 'High' | 'Urgent' {
  const s = String(raw || 'Medium');
  return s === 'Low' || s === 'Medium' || s === 'High' || s === 'Urgent' ? s : 'Medium';
}

export function upsertWorkspaceDiscussion(input: {
  id?: string;
  workspaceId: string;
  teamId: string;
  teamName: string;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
  mode: DiscussionMode;
  topic: string;
  language: string;
  participantAgents: DiscussionParticipantRecord[];
  maxRounds: number;
  currentRound: number;
  maxTurns: number;
  status: DiscussionStatus;
  messages: DiscussionMessageRecord[];
  conclusion?: DiscussionConclusionRecord;
}): StoredDiscussionRecord {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const safeId =
    input.id && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id)
      ? input.id
      : `disc-${crypto.randomUUID().slice(0, 12)}`;

  const existingIdx = store.discussions.findIndex(
    (d) => d.workspaceId === input.workspaceId && d.id === safeId
  );
  const existing = existingIdx >= 0 ? store.discussions[existingIdx] : null;

  const cleanParticipants = (input.participantAgents || []).slice(0, 6).map((p) => ({
    id: String(p.id || '').slice(0, 80),
    name: String(p.name || 'AI Agent').slice(0, 80),
    role: String(p.role || 'Specialist').slice(0, 80),
    capabilities: Array.isArray(p.capabilities)
      ? p.capabilities.slice(0, 8).map((c) => String(c).slice(0, 60))
      : [],
    instructions: p.instructions ? String(p.instructions).slice(0, 900) : undefined,
    perspective: p.perspective ? String(p.perspective).slice(0, 320) : undefined,
    stanceLabel: p.stanceLabel ? String(p.stanceLabel).slice(0, 60) : undefined,
  })).filter((p) => p.id.length > 0);

  const cleanMessages = (input.messages || []).slice(-MAX_MESSAGES_PER_DISCUSSION).map((m) => ({
    id: String(m.id || `dm-${crypto.randomUUID().slice(0, 8)}`).slice(0, 80),
    round: Math.max(1, Math.min(3, Math.round(Number(m.round) || 1))),
    speakerType: (
      m.speakerType === 'manager' || m.speakerType === 'user' ? m.speakerType : 'agent'
    ) as 'agent' | 'manager' | 'user',
    agentId: m.agentId ? String(m.agentId).slice(0, 80) : undefined,
    agentName: String(m.agentName || 'AI Agent').slice(0, 80),
    agentRole: String(m.agentRole || 'Specialist').slice(0, 80),
    respondingToAgentName: m.respondingToAgentName
      ? String(m.respondingToAgentName).slice(0, 80)
      : undefined,
    stance: m.stance ? String(m.stance).slice(0, 80) : undefined,
    messageKind: (
      ['opening', 'response', 'challenge', 'moderation', 'conclusion', 'user_note'].includes(
        m.messageKind
      )
        ? m.messageKind
        : 'response'
    ) as DiscussionMessageRecord['messageKind'],
    text: String(m.text || '').slice(0, 2600),
    model: m.model ? String(m.model).slice(0, 80) : undefined,
    latencyMs: typeof m.latencyMs === 'number' ? Math.max(0, Math.round(m.latencyMs)) : undefined,
    timestamp: String(m.timestamp || now).slice(0, 40),
    failed: Boolean(m.failed),
    error: m.error ? String(m.error).slice(0, 320) : undefined,
  }));

  const cleanConclusion: DiscussionConclusionRecord | undefined = input.conclusion
    ? {
        summary: String(input.conclusion.summary || '').slice(0, 2400),
        agreements: Array.isArray(input.conclusion.agreements)
          ? input.conclusion.agreements.slice(0, 6).map((s) => String(s).slice(0, 320))
          : [],
        disagreements: Array.isArray(input.conclusion.disagreements)
          ? input.conclusion.disagreements.slice(0, 6).map((s) => String(s).slice(0, 320))
          : [],
        factsVsAssumptions: String(input.conclusion.factsVsAssumptions || '').slice(0, 1200),
        recommendedDecision: String(input.conclusion.recommendedDecision || '').slice(0, 900),
        actionItems: Array.isArray(input.conclusion.actionItems)
          ? input.conclusion.actionItems.slice(0, 6).map((it) => ({
              id: String(it.id || `dact-${crypto.randomUUID().slice(0, 6)}`).slice(0, 60),
              title: String(it.title || '').slice(0, 140),
              description: String(it.description || '').slice(0, 420),
              assigneeRole: it.assigneeRole ? String(it.assigneeRole).slice(0, 80) : undefined,
              priority: sanitizePriority(it.priority),
              createdInWorkspace: Boolean(it.createdInWorkspace),
            })).filter((it) => it.title.trim().length > 0)
          : [],
        generatedAt: String(input.conclusion.generatedAt || now).slice(0, 40),
      }
    : existing?.conclusion;

  const record: StoredDiscussionRecord = {
    id: safeId,
    workspaceId: input.workspaceId,
    teamId: String(input.teamId || 'workspace-agents').slice(0, 80),
    teamName: String(input.teamName || 'AI Team').slice(0, 120),
    createdByUid: existing?.createdByUid || input.createdByUid,
    createdByName: existing?.createdByName || String(input.createdByName || 'Owner').slice(0, 80),
    createdByRole: existing?.createdByRole || String(input.createdByRole || 'Owner').slice(0, 40),
    mode: normalizeDiscussionMode(input.mode),
    topic: String(input.topic || '').slice(0, 600),
    language: String(input.language || 'en-IN').slice(0, 16),
    participantAgentIds: cleanParticipants.map((p) => p.id),
    participantAgents: cleanParticipants,
    maxRounds: Math.max(1, Math.min(3, Math.round(Number(input.maxRounds) || 2))),
    currentRound: Math.max(1, Math.min(3, Math.round(Number(input.currentRound) || 1))),
    maxTurns: Math.max(2, Math.min(60, Math.round(Number(input.maxTurns) || 12))),
    status: normalizeDiscussionStatus(input.status),
    messages: cleanMessages,
    conclusion: cleanConclusion,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    store.discussions[existingIdx] = record;
  } else {
    store.discussions.unshift(record);
    // Keep at most MAX_DISCUSSIONS_PER_WORKSPACE per workspace
    const wsIds = store.discussions
      .filter((d) => d.workspaceId === input.workspaceId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(MAX_DISCUSSIONS_PER_WORKSPACE)
      .map((d) => d.id);
    if (wsIds.length > 0) {
      const drop = new Set(wsIds);
      store.discussions = store.discussions.filter(
        (d) => !(d.workspaceId === input.workspaceId && drop.has(d.id))
      );
    }
  }

  persist();
  return record;
}

export function deleteWorkspaceDiscussion(workspaceId: string, discussionId: string): boolean {
  const store = ensureLoaded();
  const before = store.discussions.length;
  store.discussions = store.discussions.filter(
    (d) => !(d.workspaceId === workspaceId && d.id === discussionId)
  );
  if (store.discussions.length !== before) {
    persist();
    return true;
  }
  return false;
}
