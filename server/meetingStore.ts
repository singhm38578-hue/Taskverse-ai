import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface StoredMeetingTurn {
  id: string;
  speakerType: 'user' | 'manager' | 'agent' | 'system';
  speakerName: string;
  agentId?: string;
  agentRole?: string;
  text: string;
  language: string;
  audioEngine?: 'gemini_tts' | 'browser_tts' | 'text_only';
  voiceName?: string;
  timestamp: string;
}

export interface StoredMeetingAgendaItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface StoredMeetingDecision {
  id: string;
  text: string;
  owner?: string;
  createdAt: string;
}

export interface StoredMeetingActionItem {
  id: string;
  title: string;
  description: string;
  assigneeRole?: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  createdInWorkspace?: boolean;
}

export interface StoredMeetingRecord {
  id: string;
  workspaceId: string;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
  title: string;
  objective: string;
  language: string;
  participantAgentIds: string[];
  participantNames: string[];
  agenda: StoredMeetingAgendaItem[];
  transcript: StoredMeetingTurn[];
  decisions: StoredMeetingDecision[];
  actionItems: StoredMeetingActionItem[];
  summary: string;
  status: 'live' | 'completed' | 'ended_early';
  mode?: 'room' | 'debate';
  debateRounds?: number;
  rollingSummary?: string;
  stopReason?: string;
  startedAt: string;
  endedAt?: string;
  updatedAt: string;
  turnCount: number;
}

interface MeetingsStoreFile {
  version: 1;
  meetings: StoredMeetingRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'meetings-store.json');
const MAX_MEETINGS_PER_WORKSPACE = 50;
const MAX_TRANSCRIPT_TURNS = 240;

let cache: MeetingsStoreFile | null = null;

function ensureLoaded(): MeetingsStoreFile {
  if (cache) return cache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<MeetingsStoreFile>;
      if (Array.isArray(parsed?.meetings)) {
        cache = { version: 1, meetings: parsed.meetings };
        return cache;
      }
    }
  } catch (err) {
    console.warn('[MEETING-STORE] Failed to load store, starting fresh:', err instanceof Error ? err.message : err);
  }
  cache = { version: 1, meetings: [] };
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
    console.warn('[MEETING-STORE] Failed to persist meetings store:', err instanceof Error ? err.message : err);
  }
}

export function listWorkspaceMeetings(workspaceId: string): StoredMeetingRecord[] {
  const store = ensureLoaded();
  return store.meetings
    .filter((m) => m.workspaceId === workspaceId)
    .sort((a, b) => (b.updatedAt || b.startedAt).localeCompare(a.updatedAt || a.startedAt))
    .slice(0, MAX_MEETINGS_PER_WORKSPACE);
}

export function getWorkspaceMeetingById(
  workspaceId: string,
  meetingId: string
): StoredMeetingRecord | null {
  const store = ensureLoaded();
  return (
    store.meetings.find((m) => m.workspaceId === workspaceId && m.id === meetingId) || null
  );
}

export function upsertWorkspaceMeeting(input: {
  id?: string;
  workspaceId: string;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
  title: string;
  objective: string;
  language: string;
  participantAgentIds: string[];
  participantNames: string[];
  agenda: StoredMeetingAgendaItem[];
  transcript: StoredMeetingTurn[];
  decisions: StoredMeetingDecision[];
  actionItems: StoredMeetingActionItem[];
  summary: string;
  status: 'live' | 'completed' | 'ended_early';
  mode?: 'room' | 'debate';
  debateRounds?: number;
  rollingSummary?: string;
  stopReason?: string;
  startedAt?: string;
  endedAt?: string;
}): StoredMeetingRecord {
  const store = ensureLoaded();
  const now = new Date().toISOString();
  const safeId =
    input.id && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id)
      ? input.id
      : `mtg-${crypto.randomUUID().slice(0, 12)}`;

  const existingIdx = store.meetings.findIndex(
    (m) => m.workspaceId === input.workspaceId && m.id === safeId
  );
  const existing = existingIdx >= 0 ? store.meetings[existingIdx] : null;

  const trimmedTranscript = (input.transcript || [])
    .slice(-MAX_TRANSCRIPT_TURNS)
    .map((t) => ({
      id: String(t.id || `mt-${crypto.randomUUID().slice(0, 8)}`).slice(0, 80),
      speakerType:
        t.speakerType === 'user' ||
        t.speakerType === 'manager' ||
        t.speakerType === 'agent' ||
        t.speakerType === 'system'
          ? t.speakerType
          : 'system',
      speakerName: String(t.speakerName || 'Participant').slice(0, 80),
      agentId: t.agentId ? String(t.agentId).slice(0, 80) : undefined,
      agentRole: t.agentRole ? String(t.agentRole).slice(0, 80) : undefined,
      text: String(t.text || '').slice(0, 2600),
      language: String(t.language || 'en-US').slice(0, 16),
      audioEngine:
        t.audioEngine === 'gemini_tts' ||
        t.audioEngine === 'browser_tts' ||
        t.audioEngine === 'text_only'
          ? t.audioEngine
          : undefined,
      voiceName: t.voiceName ? String(t.voiceName).slice(0, 40) : undefined,
      timestamp: String(t.timestamp || now).slice(0, 40),
    }));

  const record: StoredMeetingRecord = {
    id: safeId,
    workspaceId: input.workspaceId,
    createdByUid: existing?.createdByUid || input.createdByUid,
    createdByName: existing?.createdByName || String(input.createdByName || 'Owner').slice(0, 80),
    createdByRole: existing?.createdByRole || String(input.createdByRole || 'Owner').slice(0, 40),
    title: String(input.title || input.objective || 'AI Team Meeting').slice(0, 140),
    objective: String(input.objective || 'Team alignment and execution').slice(0, 800),
    language: String(input.language || 'en-US').slice(0, 16),
    participantAgentIds: (input.participantAgentIds || []).slice(0, 6).map((id) => String(id).slice(0, 80)),
    participantNames: (input.participantNames || []).slice(0, 6).map((n) => String(n).slice(0, 80)),
    agenda: (input.agenda || []).slice(0, 15).map((a) => ({
      id: String(a.id || `ag-${crypto.randomUUID().slice(0, 6)}`).slice(0, 60),
      title: String(a.title || '').slice(0, 180),
      completed: Boolean(a.completed),
    })).filter((a) => a.title.trim().length > 0),
    transcript: trimmedTranscript,
    decisions: (input.decisions || []).slice(0, 20).map((d) => ({
      id: String(d.id || `dec-${crypto.randomUUID().slice(0, 6)}`).slice(0, 60),
      text: String(d.text || '').slice(0, 400),
      owner: d.owner ? String(d.owner).slice(0, 80) : undefined,
      createdAt: String(d.createdAt || now).slice(0, 40),
    })).filter((d) => d.text.trim().length > 0),
    actionItems: (input.actionItems || []).slice(0, 15).map((it) => {
      const pr = String(it.priority || 'Medium');
      const priority: 'Low' | 'Medium' | 'High' | 'Urgent' =
        pr === 'Low' || pr === 'Medium' || pr === 'High' || pr === 'Urgent' ? pr : 'Medium';
      return {
        id: String(it.id || `act-${crypto.randomUUID().slice(0, 6)}`).slice(0, 60),
        title: String(it.title || '').slice(0, 160),
        description: String(it.description || '').slice(0, 450),
        assigneeRole: it.assigneeRole ? String(it.assigneeRole).slice(0, 80) : undefined,
        priority,
        createdInWorkspace: Boolean(it.createdInWorkspace),
      };
    }).filter((it) => it.title.trim().length > 0),
    summary: String(input.summary || '').slice(0, 3000),
    status:
      input.status === 'live' || input.status === 'completed' || input.status === 'ended_early'
        ? input.status
        : 'completed',
    mode: input.mode === 'debate' ? 'debate' : input.mode === 'room' ? 'room' : existing?.mode,
    debateRounds:
      typeof input.debateRounds === 'number' && Number.isFinite(input.debateRounds)
        ? Math.max(1, Math.min(5, Math.round(input.debateRounds)))
        : existing?.debateRounds,
    rollingSummary:
      typeof input.rollingSummary === 'string'
        ? input.rollingSummary.slice(0, 1500)
        : existing?.rollingSummary,
    stopReason:
      typeof input.stopReason === 'string'
        ? input.stopReason.slice(0, 300)
        : existing?.stopReason,
    startedAt: existing?.startedAt || input.startedAt || now,
    endedAt: input.status === 'live' ? undefined : input.endedAt || existing?.endedAt || now,
    updatedAt: now,
    turnCount: trimmedTranscript.filter((t) => t.speakerType !== 'system').length,
  };

  if (existingIdx >= 0) {
    store.meetings[existingIdx] = record;
  } else {
    store.meetings.unshift(record);
    // Keep at most MAX_MEETINGS_PER_WORKSPACE per workspace
    const wsMeetings = store.meetings.filter((m) => m.workspaceId === input.workspaceId);
    if (wsMeetings.length > MAX_MEETINGS_PER_WORKSPACE) {
      const toDrop = new Set(wsMeetings.slice(MAX_MEETINGS_PER_WORKSPACE).map((m) => m.id));
      store.meetings = store.meetings.filter(
        (m) => !(m.workspaceId === input.workspaceId && toDrop.has(m.id))
      );
    }
  }

  persist();
  return record;
}

export function deleteWorkspaceMeeting(workspaceId: string, meetingId: string): boolean {
  const store = ensureLoaded();
  const before = store.meetings.length;
  store.meetings = store.meetings.filter(
    (m) => !(m.workspaceId === workspaceId && m.id === meetingId)
  );
  if (store.meetings.length !== before) {
    persist();
    return true;
  }
  return false;
}
