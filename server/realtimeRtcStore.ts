import crypto from 'node:crypto';
import type { Response } from 'express';

export type CallStatus =
  | 'calling'
  | 'ringing'
  | 'connected'
  | 'reconnecting'
  | 'declined'
  | 'missed'
  | 'ended'
  | 'failed';

export type MeetingRole = 'Owner' | 'Admin' | 'Manager' | 'Member' | 'Contributor' | 'Reviewer' | 'Viewer' | 'Guest';

export interface RtcUserRef {
  uid: string;
  email: string;
  name: string;
  role: string;
}

export interface DirectCallRecord {
  id: string;
  workspaceId: string;
  callerUid: string;
  callerEmail: string;
  callerName: string;
  calleeUid?: string;
  calleeEmail: string;
  calleeName: string;
  status: CallStatus;
  createdAt: string;
  answeredAt?: string;
  endedAt?: string;
  endReason?: string;
  callerMuted: boolean;
  calleeMuted: boolean;
}

export interface LiveMeetingParticipant {
  uid: string;
  email: string;
  name: string;
  role: string;
  joinedAt: string;
  lastSeenAt: string;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  hostMuted: boolean;
  connectionState: 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
}

export interface LiveMeetingChatMessage {
  id: string;
  senderType: 'user' | 'ai_agent' | 'system';
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  linkedTaskId?: string;
  linkedProjectId?: string;
  timestamp: string;
}

export interface LiveMeetingReference {
  id: string;
  kind: 'project' | 'task';
  refId: string;
  title: string;
  status?: string;
  assigneeName?: string;
  addedBy: string;
  addedAt: string;
}

export interface LiveMeetingActionItem {
  id: string;
  title: string;
  assigneeName?: string;
  assigneeEmail?: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  projectId?: string;
  createdInWorkspace: boolean;
  createdBy: string;
  createdAt: string;
}

export interface LiveMeetingRecord {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  hostUid: string;
  hostName: string;
  hostEmail: string;
  status: 'active' | 'ended';
  isPrivate: boolean;
  invitedEmails: string[];
  invitedAgentIds: string[];
  participants: LiveMeetingParticipant[];
  chat: LiveMeetingChatMessage[];
  references: LiveMeetingReference[];
  actionItems: LiveMeetingActionItem[];
  notes: string;
  summary: string;
  createdAt: string;
  endedAt?: string;
  endedBy?: string;
}

export interface RtcSignalPayload {
  kind: 'call' | 'meeting';
  sessionId: string;
  workspaceId: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  signalType: 'offer' | 'answer' | 'ice';
  data: unknown;
  timestamp: string;
}

export interface RtcEventEnvelope {
  eventId: string;
  type:
    | 'presence:update'
    | 'call:updated'
    | 'call:signal'
    | 'meeting:updated'
    | 'meeting:chat'
    | 'meeting:signal'
    | 'meeting:kicked'
    | 'meeting:ended'
    | 'meeting:invited';
  workspaceId: string;
  timestamp: string;
  payload: unknown;
}

interface SseClient {
  id: string;
  uid: string;
  email: string;
  name: string;
  workspaceId: string;
  role: string;
  res: Response;
  connectedAt: number;
  lastPingAt: number;
}

const MAX_CHAT_MESSAGES = 200;
const MAX_CALLS_RETAINED = 150;
const MAX_MEETINGS_PER_WORKSPACE = 50;
const RING_TIMEOUT_MS = 45_000;

const g = globalThis as typeof globalThis & {
  __tvRtcClients?: Map<string, SseClient>;
  __tvRtcCalls?: Map<string, DirectCallRecord>;
  __tvRtcMeetings?: Map<string, LiveMeetingRecord>;
  __tvRtcCallTimers?: Map<string, ReturnType<typeof setTimeout>>;
};

const clients = (g.__tvRtcClients ??= new Map());
const calls = (g.__tvRtcCalls ??= new Map());
const meetings = (g.__tvRtcMeetings ??= new Map());
const callTimers = (g.__tvRtcCallTimers ??= new Map());

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

export function cleanRtcText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normEmail(raw: unknown): string {
  return cleanRtcText(raw, 180).toLowerCase();
}

export function canManageMeeting(role: string): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager';
}

export function canParticipateInWorkspaceRtc(role: string): boolean {
  return Boolean(role && role !== 'Blocked');
}

function clearCallTimer(callId: string): void {
  const t = callTimers.get(callId);
  if (t) {
    clearTimeout(t);
    callTimers.delete(callId);
  }
}

function writeSse(client: SseClient, event: RtcEventEnvelope): boolean {
  try {
    if (client.res.writableEnded || client.res.destroyed) return false;
    client.res.write(`id: ${event.eventId}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function broadcastToWorkspace(
  workspaceId: string,
  event: Omit<RtcEventEnvelope, 'eventId' | 'timestamp'>,
  predicate?: (c: SseClient) => boolean
): void {
  const full: RtcEventEnvelope = {
    ...event,
    eventId: makeId('evt'),
    timestamp: new Date().toISOString(),
  };
  for (const [id, client] of clients.entries()) {
    if (client.workspaceId !== workspaceId) continue;
    if (predicate && !predicate(client)) continue;
    const ok = writeSse(client, full);
    if (!ok) clients.delete(id);
  }
}

function sendToUserInWorkspace(
  workspaceId: string,
  target: { uid?: string; email?: string },
  event: Omit<RtcEventEnvelope, 'eventId' | 'timestamp'>
): number {
  const tUid = target.uid?.trim();
  const tEmail = target.email ? normEmail(target.email) : '';
  let delivered = 0;
  const full: RtcEventEnvelope = {
    ...event,
    eventId: makeId('evt'),
    timestamp: new Date().toISOString(),
  };
  for (const [id, client] of clients.entries()) {
    if (client.workspaceId !== workspaceId) continue;
    const uidMatch = Boolean(tUid && client.uid === tUid);
    const emailMatch = Boolean(tEmail && normEmail(client.email) === tEmail);
    if (!uidMatch && !emailMatch) continue;
    if (writeSse(client, full)) delivered += 1;
    else clients.delete(id);
  }
  return delivered;
}

export function getOnlinePresence(workspaceId: string): { uid: string; email: string; name: string; role: string }[] {
  const byUid = new Map<string, { uid: string; email: string; name: string; role: string }>();
  for (const client of clients.values()) {
    if (client.workspaceId !== workspaceId) continue;
    byUid.set(client.uid, {
      uid: client.uid,
      email: client.email,
      name: client.name,
      role: client.role,
    });
  }
  return [...byUid.values()];
}

export function registerRtcStreamClient(input: {
  uid: string;
  email: string;
  name: string;
  workspaceId: string;
  role: string;
  res: Response;
}): { clientId: string; cleanup: () => void } {
  const clientId = makeId('sse');
  const client: SseClient = {
    id: clientId,
    uid: input.uid,
    email: normEmail(input.email),
    name: cleanRtcText(input.name, 100) || 'Member',
    workspaceId: input.workspaceId,
    role: input.role,
    res: input.res,
    connectedAt: Date.now(),
    lastPingAt: Date.now(),
  };
  clients.set(clientId, client);

  // Send immediate connected + presence snapshot
  writeSse(client, {
    eventId: makeId('evt'),
    type: 'presence:update',
    workspaceId: input.workspaceId,
    timestamp: new Date().toISOString(),
    payload: { online: getOnlinePresence(input.workspaceId) },
  });

  // Broadcast updated presence to workspace peers
  broadcastToWorkspace(
    input.workspaceId,
    {
      type: 'presence:update',
      workspaceId: input.workspaceId,
      payload: { online: getOnlinePresence(input.workspaceId) },
    },
    (c) => c.id !== clientId
  );

  // Keepalive ping every 20s to avoid proxy idle timeouts
  const heartbeat = setInterval(() => {
    try {
      if (client.res.writableEnded || client.res.destroyed) {
        cleanup();
        return;
      }
      client.lastPingAt = Date.now();
      client.res.write(': keepalive\n\n');
    } catch {
      cleanup();
    }
  }, 20_000);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeat);
    clients.delete(clientId);
    broadcastToWorkspace(input.workspaceId, {
      type: 'presence:update',
      workspaceId: input.workspaceId,
      payload: { online: getOnlinePresence(input.workspaceId) },
    });
  };

  return { clientId, cleanup };
}

export function getIceServersConfig(): {
  iceServers: { urls: string | string[]; username?: string; credential?: string }[];
  turnConfigured: boolean;
  note: string;
} {
  const servers: { urls: string | string[]; username?: string; credential?: string }[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  const turnUrl = cleanRtcText(process.env['RTC_TURN_URL'] || process.env['VITE_TURN_URL'], 240);
  const turnUser = cleanRtcText(process.env['RTC_TURN_USERNAME'] || process.env['VITE_TURN_USERNAME'], 120);
  const turnCred = cleanRtcText(process.env['RTC_TURN_CREDENTIAL'] || process.env['VITE_TURN_CREDENTIAL'], 240);

  const turnConfigured = Boolean(turnUrl && turnUser && turnCred);
  if (turnConfigured) {
    servers.push({ urls: turnUrl, username: turnUser, credential: turnCred });
  }
  return {
    iceServers: servers,
    turnConfigured,
    note: turnConfigured
      ? 'STUN + TURN relay configured for WebRTC media traversal.'
      : 'Free public STUN servers configured (no TURN relay set). Calls work directly on most Wi-Fi networks; strict carrier/symmetric NATs may require an optional TURN server.',
  };
}

// ---------------------------------------------------------------------------
// Direct 1:1 Voice Calls
// ---------------------------------------------------------------------------
function pruneOldCalls(): void {
  if (calls.size <= MAX_CALLS_RETAINED) return;
  const sorted = [...calls.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  while (calls.size > MAX_CALLS_RETAINED && sorted.length > 0) {
    const oldest = sorted.shift();
    if (oldest && ['ended', 'declined', 'missed', 'failed'].includes(oldest.status)) {
      calls.delete(oldest.id);
    }
  }
}

export function isUserPartOfCall(call: DirectCallRecord, user: RtcUserRef): boolean {
  const email = normEmail(user.email);
  return (
    call.callerUid === user.uid ||
    (Boolean(call.calleeUid) && call.calleeUid === user.uid) ||
    (Boolean(email) && (normEmail(call.callerEmail) === email || normEmail(call.calleeEmail) === email))
  );
}

export function createDirectCall(input: {
  workspaceId: string;
  caller: RtcUserRef;
  calleeUid?: string;
  calleeEmail: string;
  calleeName: string;
}): DirectCallRecord {
  pruneOldCalls();
  const id = makeId('call');
  const calleeEmail = normEmail(input.calleeEmail);
  const onlineTarget = getOnlinePresence(input.workspaceId).find(
    (p) => (input.calleeUid && p.uid === input.calleeUid) || (calleeEmail && normEmail(p.email) === calleeEmail)
  );
  const record: DirectCallRecord = {
    id,
    workspaceId: input.workspaceId,
    callerUid: input.caller.uid,
    callerEmail: normEmail(input.caller.email),
    callerName: cleanRtcText(input.caller.name, 100) || 'Member',
    calleeUid: onlineTarget?.uid || input.calleeUid || undefined,
    calleeEmail,
    calleeName: cleanRtcText(input.calleeName || onlineTarget?.name, 100) || calleeEmail || 'Member',
    status: onlineTarget ? 'ringing' : 'calling',
    createdAt: new Date().toISOString(),
    callerMuted: false,
    calleeMuted: false,
  };
  calls.set(id, record);

  // Notify callee immediately via SSE
  const delivered = sendToUserInWorkspace(
    input.workspaceId,
    { uid: record.calleeUid, email: record.calleeEmail },
    { type: 'call:updated', workspaceId: input.workspaceId, payload: { call: record } }
  );
  if (delivered > 0 && record.status === 'calling') {
    record.status = 'ringing';
  }
  sendToUserInWorkspace(
    input.workspaceId,
    { uid: record.callerUid, email: record.callerEmail },
    { type: 'call:updated', workspaceId: input.workspaceId, payload: { call: record } }
  );

  // Missed call timeout (45s)
  const timer = setTimeout(() => {
    const current = calls.get(id);
    if (!current) return;
    if (current.status === 'calling' || current.status === 'ringing') {
      current.status = 'missed';
      current.endedAt = new Date().toISOString();
      current.endReason = 'No answer (missed call)';
      sendToUserInWorkspace(
        current.workspaceId,
        { uid: current.callerUid, email: current.callerEmail },
        { type: 'call:updated', workspaceId: current.workspaceId, payload: { call: current } }
      );
      sendToUserInWorkspace(
        current.workspaceId,
        { uid: current.calleeUid, email: current.calleeEmail },
        { type: 'call:updated', workspaceId: current.workspaceId, payload: { call: current } }
      );
    }
    callTimers.delete(id);
  }, RING_TIMEOUT_MS);
  if (typeof timer.unref === 'function') timer.unref();
  callTimers.set(id, timer);

  return record;
}

export function getDirectCall(workspaceId: string, callId: string): DirectCallRecord | null {
  const c = calls.get(callId);
  if (!c || c.workspaceId !== workspaceId) return null;
  return c;
}

export function listCallsForUser(workspaceId: string, user: RtcUserRef): DirectCallRecord[] {
  return [...calls.values()]
    .filter((c) => c.workspaceId === workspaceId && isUserPartOfCall(c, user))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
}

export function updateDirectCallAction(input: {
  workspaceId: string;
  callId: string;
  actor: RtcUserRef;
  action: 'accept' | 'reject' | 'end' | 'mute' | 'reconnecting' | 'connected';
  muted?: boolean;
  reason?: string;
}): { ok: true; call: DirectCallRecord } | { ok: false; status: number; error: string } {
  const call = getDirectCall(input.workspaceId, input.callId);
  if (!call) return { ok: false, status: 404, error: 'Call not found in this workspace.' };
  if (!isUserPartOfCall(call, input.actor)) {
    return { ok: false, status: 403, error: 'You are not a participant in this call.' };
  }

  const isCaller = call.callerUid === input.actor.uid;

  if (input.action === 'accept') {
    if (isCaller) return { ok: false, status: 400, error: 'Caller cannot accept their own call.' };
    if (call.status !== 'calling' && call.status !== 'ringing') {
      return { ok: false, status: 409, error: `Call is already ${call.status}.` };
    }
    clearCallTimer(call.id);
    call.calleeUid = input.actor.uid;
    call.calleeName = cleanRtcText(input.actor.name, 100) || call.calleeName;
    call.status = 'connected';
    call.answeredAt = new Date().toISOString();
  } else if (input.action === 'reject') {
    if (isCaller) return { ok: false, status: 400, error: 'Use end to cancel an outgoing call.' };
    if (call.status === 'ended' || call.status === 'declined' || call.status === 'missed') {
      return { ok: true, call };
    }
    clearCallTimer(call.id);
    call.status = 'declined';
    call.endedAt = new Date().toISOString();
    call.endReason = cleanRtcText(input.reason, 160) || 'Call declined';
  } else if (input.action === 'end') {
    clearCallTimer(call.id);
    call.status = 'ended';
    call.endedAt = new Date().toISOString();
    call.endReason = cleanRtcText(input.reason, 160) || (isCaller ? 'Ended by caller' : 'Ended by callee');
  } else if (input.action === 'mute') {
    if (isCaller) call.callerMuted = Boolean(input.muted);
    else call.calleeMuted = Boolean(input.muted);
  } else if (input.action === 'reconnecting') {
    if (call.status === 'connected') call.status = 'reconnecting';
  } else if (input.action === 'connected') {
    if (call.status === 'reconnecting' || call.status === 'ringing') call.status = 'connected';
  }

  sendToUserInWorkspace(
    call.workspaceId,
    { uid: call.callerUid, email: call.callerEmail },
    { type: 'call:updated', workspaceId: call.workspaceId, payload: { call } }
  );
  sendToUserInWorkspace(
    call.workspaceId,
    { uid: call.calleeUid, email: call.calleeEmail },
    { type: 'call:updated', workspaceId: call.workspaceId, payload: { call } }
  );

  return { ok: true, call };
}

export function relayCallSignal(input: {
  workspaceId: string;
  callId: string;
  from: RtcUserRef;
  signalType: 'offer' | 'answer' | 'ice';
  data: unknown;
}): { ok: true; delivered: number } | { ok: false; status: number; error: string } {
  const call = getDirectCall(input.workspaceId, input.callId);
  if (!call) return { ok: false, status: 404, error: 'Call not found.' };
  if (!isUserPartOfCall(call, input.from)) {
    return { ok: false, status: 403, error: 'Unauthorized call signaling attempt.' };
  }
  const isCaller = call.callerUid === input.from.uid;
  const target = isCaller
    ? { uid: call.calleeUid, email: call.calleeEmail }
    : { uid: call.callerUid, email: call.callerEmail };

  const payload: RtcSignalPayload = {
    kind: 'call',
    sessionId: call.id,
    workspaceId: call.workspaceId,
    fromUid: input.from.uid,
    fromName: input.from.name,
    toUid: target.uid || '',
    signalType: input.signalType,
    data: input.data,
    timestamp: new Date().toISOString(),
  };

  const delivered = sendToUserInWorkspace(call.workspaceId, target, {
    type: 'call:signal',
    workspaceId: call.workspaceId,
    payload,
  });
  return { ok: true, delivered };
}

// ---------------------------------------------------------------------------
// Live Multi-User Room Meetings
// ---------------------------------------------------------------------------
function pruneWorkspaceMeetings(workspaceId: string): void {
  const list = [...meetings.values()]
    .filter((m) => m.workspaceId === workspaceId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (list.length <= MAX_MEETINGS_PER_WORKSPACE) return;
  for (const old of list.slice(MAX_MEETINGS_PER_WORKSPACE)) {
    if (old.status === 'ended') meetings.delete(old.id);
  }
}

export function canAccessLiveMeeting(meeting: LiveMeetingRecord, user: RtcUserRef): boolean {
  if (meeting.hostUid === user.uid) return true;
  if (canManageMeeting(user.role)) return true;
  if (meeting.participants.some((p) => p.uid === user.uid)) return true;
  if (!meeting.isPrivate) return true;
  const email = normEmail(user.email);
  return Boolean(email && meeting.invitedEmails.includes(email));
}

export function createLiveMeeting(input: {
  workspaceId: string;
  host: RtcUserRef;
  title: string;
  description?: string;
  isPrivate?: boolean;
  invitedEmails?: string[];
  invitedAgentIds?: string[];
}): LiveMeetingRecord {
  pruneWorkspaceMeetings(input.workspaceId);
  const now = new Date().toISOString();
  const id = makeId('room');
  const meeting: LiveMeetingRecord = {
    id,
    workspaceId: input.workspaceId,
    title: cleanRtcText(input.title, 120) || 'Team Room Meeting',
    description: cleanRtcText(input.description, 500),
    hostUid: input.host.uid,
    hostName: cleanRtcText(input.host.name, 100) || 'Host',
    hostEmail: normEmail(input.host.email),
    status: 'active',
    isPrivate: Boolean(input.isPrivate),
    invitedEmails: Array.isArray(input.invitedEmails)
      ? [...new Set(input.invitedEmails.map(normEmail).filter(Boolean))].slice(0, 50)
      : [],
    invitedAgentIds: Array.isArray(input.invitedAgentIds)
      ? [...new Set(input.invitedAgentIds.map((a) => cleanRtcText(a, 100)).filter(Boolean))].slice(0, 8)
      : [],
    participants: [
      {
        uid: input.host.uid,
        email: normEmail(input.host.email),
        name: cleanRtcText(input.host.name, 100) || 'Host',
        role: input.host.role,
        joinedAt: now,
        lastSeenAt: now,
        micEnabled: true,
        cameraEnabled: false,
        screenSharing: false,
        hostMuted: false,
        connectionState: 'connected',
      },
    ],
    chat: [
      {
        id: makeId('msg'),
        senderType: 'system',
        senderId: 'system',
        senderName: 'System',
        senderRole: 'Meeting',
        text: `${cleanRtcText(input.host.name, 100) || 'Host'} started the live room meeting.`,
        timestamp: now,
      },
    ],
    references: [],
    actionItems: [],
    notes: '',
    summary: '',
    createdAt: now,
  };
  meetings.set(id, meeting);

  broadcastToWorkspace(input.workspaceId, {
    type: 'meeting:updated',
    workspaceId: input.workspaceId,
    payload: { meeting },
  }, (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role }));

  for (const email of meeting.invitedEmails) {
    sendToUserInWorkspace(
      input.workspaceId,
      { email },
      {
        type: 'meeting:invited',
        workspaceId: input.workspaceId,
        payload: { meetingId: meeting.id, title: meeting.title, hostName: meeting.hostName },
      }
    );
  }
  return meeting;
}

export function getLiveMeeting(workspaceId: string, meetingId: string): LiveMeetingRecord | null {
  const m = meetings.get(meetingId);
  if (!m || m.workspaceId !== workspaceId) return null;
  return m;
}

export function listLiveMeetings(workspaceId: string, user: RtcUserRef): LiveMeetingRecord[] {
  return [...meetings.values()]
    .filter((m) => m.workspaceId === workspaceId && canAccessLiveMeeting(m, user))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
}

export function joinLiveMeeting(input: {
  workspaceId: string;
  meetingId: string;
  user: RtcUserRef;
  micEnabled?: boolean;
  cameraEnabled?: boolean;
}): { ok: true; meeting: LiveMeetingRecord } | { ok: false; status: number; error: string } {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return { ok: false, status: 404, error: 'Meeting not found in this workspace.' };
  if (meeting.status !== 'active') return { ok: false, status: 409, error: 'This meeting has already ended.' };
  if (!canAccessLiveMeeting(meeting, input.user)) {
    return { ok: false, status: 403, error: 'You are not invited to this private meeting.' };
  }

  const now = new Date().toISOString();
  const existing = meeting.participants.find((p) => p.uid === input.user.uid);
  if (existing) {
    existing.lastSeenAt = now;
    existing.connectionState = 'connected';
    if (typeof input.micEnabled === 'boolean' && !existing.hostMuted) existing.micEnabled = input.micEnabled;
    if (typeof input.cameraEnabled === 'boolean') existing.cameraEnabled = input.cameraEnabled;
  } else {
    meeting.participants.push({
      uid: input.user.uid,
      email: normEmail(input.user.email),
      name: cleanRtcText(input.user.name, 100) || 'Member',
      role: input.user.role,
      joinedAt: now,
      lastSeenAt: now,
      micEnabled: input.micEnabled ?? true,
      cameraEnabled: input.cameraEnabled ?? false,
      screenSharing: false,
      hostMuted: false,
      connectionState: 'connected',
    });
    meeting.chat.push({
      id: makeId('msg'),
      senderType: 'system',
      senderId: 'system',
      senderName: 'System',
      senderRole: 'Meeting',
      text: `${cleanRtcText(input.user.name, 100) || 'Member'} joined the meeting.`,
      timestamp: now,
    });
    if (meeting.chat.length > MAX_CHAT_MESSAGES) meeting.chat.splice(0, meeting.chat.length - MAX_CHAT_MESSAGES);
  }

  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return { ok: true, meeting };
}

export function leaveLiveMeeting(
  workspaceId: string,
  meetingId: string,
  user: RtcUserRef
): { ok: true; meeting: LiveMeetingRecord } | { ok: false; status: number; error: string } {
  const meeting = getLiveMeeting(workspaceId, meetingId);
  if (!meeting) return { ok: false, status: 404, error: 'Meeting not found.' };
  const prevLen = meeting.participants.length;
  meeting.participants = meeting.participants.filter((p) => p.uid !== user.uid);
  if (meeting.participants.length !== prevLen) {
    meeting.chat.push({
      id: makeId('msg'),
      senderType: 'system',
      senderId: 'system',
      senderName: 'System',
      senderRole: 'Meeting',
      text: `${cleanRtcText(user.name, 100) || 'Member'} left the meeting.`,
      timestamp: new Date().toISOString(),
    });
  }
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return { ok: true, meeting };
}

export function updateParticipantMediaState(input: {
  workspaceId: string;
  meetingId: string;
  uid: string;
  micEnabled?: boolean;
  cameraEnabled?: boolean;
  screenSharing?: boolean;
  connectionState?: LiveMeetingParticipant['connectionState'];
}): LiveMeetingRecord | null {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return null;
  const p = meeting.participants.find((item) => item.uid === input.uid);
  if (!p) return null;
  p.lastSeenAt = new Date().toISOString();
  if (typeof input.micEnabled === 'boolean' && !p.hostMuted) p.micEnabled = input.micEnabled;
  if (typeof input.cameraEnabled === 'boolean') p.cameraEnabled = input.cameraEnabled;
  if (typeof input.screenSharing === 'boolean') p.screenSharing = input.screenSharing;
  if (input.connectionState) p.connectionState = input.connectionState;
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => meeting.participants.some((mp) => mp.uid === c.uid) || c.uid === meeting.hostUid
  );
  return meeting;
}

export function hostManageParticipant(input: {
  workspaceId: string;
  meetingId: string;
  actor: RtcUserRef;
  targetUid: string;
  action: 'mute' | 'unmute' | 'remove';
}): { ok: true; meeting: LiveMeetingRecord } | { ok: false; status: number; error: string } {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return { ok: false, status: 404, error: 'Meeting not found.' };
  const isHost = meeting.hostUid === input.actor.uid;
  if (!isHost && !canManageMeeting(input.actor.role)) {
    return { ok: false, status: 403, error: 'Only the meeting host or Owner/Admin/Manager can manage participants.' };
  }
  const target = meeting.participants.find((p) => p.uid === input.targetUid);
  if (!target) return { ok: false, status: 404, error: 'Participant not in meeting.' };

  if (input.action === 'mute') {
    target.hostMuted = true;
    target.micEnabled = false;
  } else if (input.action === 'unmute') {
    target.hostMuted = false;
  } else if (input.action === 'remove') {
    meeting.participants = meeting.participants.filter((p) => p.uid !== input.targetUid);
    sendToUserInWorkspace(
      meeting.workspaceId,
      { uid: input.targetUid },
      { type: 'meeting:kicked', workspaceId: meeting.workspaceId, payload: { meetingId: meeting.id, by: input.actor.name } }
    );
  }
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return { ok: true, meeting };
}

export function endLiveMeeting(
  workspaceId: string,
  meetingId: string,
  actor: RtcUserRef
): { ok: true; meeting: LiveMeetingRecord } | { ok: false; status: number; error: string } {
  const meeting = getLiveMeeting(workspaceId, meetingId);
  if (!meeting) return { ok: false, status: 404, error: 'Meeting not found.' };
  if (meeting.hostUid !== actor.uid && !canManageMeeting(actor.role)) {
    return { ok: false, status: 403, error: 'Only the meeting host or Owner/Admin/Manager can end this meeting.' };
  }
  meeting.status = 'ended';
  meeting.endedAt = new Date().toISOString();
  meeting.endedBy = actor.name;
  meeting.chat.push({
    id: makeId('msg'),
    senderType: 'system',
    senderId: 'system',
    senderName: 'System',
    senderRole: 'Meeting',
    text: `Meeting ended by ${actor.name}.`,
    timestamp: meeting.endedAt,
  });
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:ended', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return { ok: true, meeting };
}

export function inviteMemberToMeeting(input: {
  workspaceId: string;
  meetingId: string;
  actor: RtcUserRef;
  email: string;
}): { ok: true; meeting: LiveMeetingRecord } | { ok: false; status: number; error: string } {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return { ok: false, status: 404, error: 'Meeting not found.' };
  if (!canAccessLiveMeeting(meeting, input.actor)) {
    return { ok: false, status: 403, error: 'You cannot invite members to a meeting you cannot access.' };
  }
  const email = normEmail(input.email);
  if (!email || !email.includes('@')) return { ok: false, status: 400, error: 'Valid member email is required.' };
  if (!meeting.invitedEmails.includes(email)) meeting.invitedEmails.push(email);
  sendToUserInWorkspace(
    meeting.workspaceId,
    { email },
    {
      type: 'meeting:invited',
      workspaceId: meeting.workspaceId,
      payload: { meetingId: meeting.id, title: meeting.title, hostName: input.actor.name },
    }
  );
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return { ok: true, meeting };
}

export function appendMeetingChatMessage(input: {
  workspaceId: string;
  meetingId: string;
  senderType: LiveMeetingChatMessage['senderType'];
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  linkedTaskId?: string;
  linkedProjectId?: string;
}): LiveMeetingChatMessage | null {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return null;
  const text = cleanRtcText(input.text, 2500);
  if (!text) return null;
  const msg: LiveMeetingChatMessage = {
    id: makeId('msg'),
    senderType: input.senderType,
    senderId: cleanRtcText(input.senderId, 100),
    senderName: cleanRtcText(input.senderName, 100) || 'Member',
    senderRole: cleanRtcText(input.senderRole, 80) || 'Member',
    text,
    linkedTaskId: cleanRtcText(input.linkedTaskId, 100) || undefined,
    linkedProjectId: cleanRtcText(input.linkedProjectId, 100) || undefined,
    timestamp: new Date().toISOString(),
  };
  meeting.chat.push(msg);
  if (meeting.chat.length > MAX_CHAT_MESSAGES) meeting.chat.splice(0, meeting.chat.length - MAX_CHAT_MESSAGES);
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:chat', workspaceId: meeting.workspaceId, payload: { meetingId: meeting.id, message: msg } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return msg;
}

export function addMeetingReference(input: {
  workspaceId: string;
  meetingId: string;
  kind: 'project' | 'task';
  refId: string;
  title: string;
  status?: string;
  assigneeName?: string;
  addedBy: string;
}): LiveMeetingRecord | null {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return null;
  if (!meeting.references.some((r) => r.kind === input.kind && r.refId === input.refId)) {
    meeting.references.push({
      id: makeId('ref'),
      kind: input.kind,
      refId: cleanRtcText(input.refId, 100),
      title: cleanRtcText(input.title, 160),
      status: cleanRtcText(input.status, 60) || undefined,
      assigneeName: cleanRtcText(input.assigneeName, 100) || undefined,
      addedBy: cleanRtcText(input.addedBy, 100),
      addedAt: new Date().toISOString(),
    });
    broadcastToWorkspace(
      meeting.workspaceId,
      { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
      (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
    );
  }
  return meeting;
}

export function addMeetingActionItem(input: {
  workspaceId: string;
  meetingId: string;
  title: string;
  assigneeName?: string;
  assigneeEmail?: string;
  priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
  projectId?: string;
  createdInWorkspace?: boolean;
  createdBy: string;
}): LiveMeetingRecord | null {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return null;
  meeting.actionItems.push({
    id: makeId('act'),
    title: cleanRtcText(input.title, 200),
    assigneeName: cleanRtcText(input.assigneeName, 100) || undefined,
    assigneeEmail: normEmail(input.assigneeEmail) || undefined,
    priority: input.priority || 'Medium',
    projectId: cleanRtcText(input.projectId, 100) || undefined,
    createdInWorkspace: Boolean(input.createdInWorkspace),
    createdBy: cleanRtcText(input.createdBy, 100),
    createdAt: new Date().toISOString(),
  });
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return meeting;
}

export function updateMeetingNotes(
  workspaceId: string,
  meetingId: string,
  notes: string,
  summary?: string
): LiveMeetingRecord | null {
  const meeting = getLiveMeeting(workspaceId, meetingId);
  if (!meeting) return null;
  meeting.notes = cleanRtcText(notes, 10_000);
  if (typeof summary === 'string') meeting.summary = cleanRtcText(summary, 5000);
  broadcastToWorkspace(
    meeting.workspaceId,
    { type: 'meeting:updated', workspaceId: meeting.workspaceId, payload: { meeting } },
    (c) => canAccessLiveMeeting(meeting, { uid: c.uid, email: c.email, name: c.name, role: c.role })
  );
  return meeting;
}

export function relayMeetingSignal(input: {
  workspaceId: string;
  meetingId: string;
  from: RtcUserRef;
  toUid: string;
  signalType: 'offer' | 'answer' | 'ice';
  data: unknown;
}): { ok: true; delivered: number } | { ok: false; status: number; error: string } {
  const meeting = getLiveMeeting(input.workspaceId, input.meetingId);
  if (!meeting) return { ok: false, status: 404, error: 'Meeting not found.' };
  if (!meeting.participants.some((p) => p.uid === input.from.uid)) {
    return { ok: false, status: 403, error: 'You must join the meeting before signaling.' };
  }
  if (!meeting.participants.some((p) => p.uid === input.toUid)) {
    return { ok: false, status: 404, error: 'Target participant is not in this meeting.' };
  }

  const payload: RtcSignalPayload = {
    kind: 'meeting',
    sessionId: meeting.id,
    workspaceId: meeting.workspaceId,
    fromUid: input.from.uid,
    fromName: input.from.name,
    toUid: input.toUid,
    signalType: input.signalType,
    data: input.data,
    timestamp: new Date().toISOString(),
  };

  const delivered = sendToUserInWorkspace(
    meeting.workspaceId,
    { uid: input.toUid },
    { type: 'meeting:signal', workspaceId: meeting.workspaceId, payload }
  );
  return { ok: true, delivered };
}

export function purgeRtcWorkspaceForTest(workspaceId: string): void {
  for (const [id, c] of calls.entries()) {
    if (c.workspaceId === workspaceId) {
      clearCallTimer(id);
      calls.delete(id);
    }
  }
  for (const [id, m] of meetings.entries()) {
    if (m.workspaceId === workspaceId) meetings.delete(id);
  }
  for (const [id, cl] of clients.entries()) {
    if (cl.workspaceId === workspaceId) clients.delete(id);
  }
}
