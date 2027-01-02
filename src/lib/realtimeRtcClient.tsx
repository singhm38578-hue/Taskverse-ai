import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export type RtcCallStatus =
  | 'calling'
  | 'ringing'
  | 'connected'
  | 'reconnecting'
  | 'declined'
  | 'missed'
  | 'ended'
  | 'failed';

export interface RtcPresenceUser {
  uid: string;
  email: string;
  name: string;
  role: string;
}

export interface RtcDirectCall {
  id: string;
  workspaceId: string;
  callerUid: string;
  callerEmail: string;
  callerName: string;
  calleeUid?: string;
  calleeEmail: string;
  calleeName: string;
  status: RtcCallStatus;
  createdAt: string;
  answeredAt?: string;
  endedAt?: string;
  endReason?: string;
  callerMuted: boolean;
  calleeMuted: boolean;
}

export interface RtcMeetingParticipant {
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

export interface RtcMeetingChatMessage {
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

export interface RtcMeetingReference {
  id: string;
  kind: 'project' | 'task';
  refId: string;
  title: string;
  status?: string;
  assigneeName?: string;
  addedBy: string;
  addedAt: string;
}

export interface RtcMeetingActionItem {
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

export interface RtcLiveMeeting {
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
  participants: RtcMeetingParticipant[];
  chat: RtcMeetingChatMessage[];
  references: RtcMeetingReference[];
  actionItems: RtcMeetingActionItem[];
  notes: string;
  summary: string;
  createdAt: string;
  endedAt?: string;
  endedBy?: string;
}

interface IceConfig {
  iceServers: RTCIceServer[];
  turnConfigured: boolean;
  note: string;
}

interface RealtimeRtcContextValue {
  streamConnected: boolean;
  self: RtcPresenceUser | null;
  onlineUsers: RtcPresenceUser[];
  iceConfig: IceConfig;
  aiLiveAudioSupported: boolean;
  aiModeNote: string;
  calls: RtcDirectCall[];
  meetings: RtcLiveMeeting[];
  activeCall: RtcDirectCall | null;
  incomingCall: RtcDirectCall | null;
  callMuted: boolean;
  speakerOn: boolean;
  callDurationSec: number;
  mediaError: string | null;
  clearMediaError: () => void;
  startCall: (target: { calleeEmail: string; calleeName: string; calleeUid?: string }) => Promise<void>;
  acceptCall: (callId: string) => Promise<void>;
  rejectCall: (callId: string) => Promise<void>;
  endCall: (callId?: string) => Promise<void>;
  toggleCallMute: () => Promise<void>;
  toggleSpeaker: () => void;
  refreshState: () => Promise<void>;
  activeMeetingId: string | null;
  activeMeeting: RtcLiveMeeting | null;
  localMeetingStream: MediaStream | null;
  remoteMeetingStreams: Record<string, MediaStream>;
  activeSpeakerUid: string | null;
  meetingMicOn: boolean;
  meetingCamOn: boolean;
  meetingScreenOn: boolean;
  screenShareSupported: boolean;
  createMeeting: (input: {
    title: string;
    description?: string;
    isPrivate?: boolean;
    invitedEmails?: string[];
    invitedAgentIds?: string[];
  }) => Promise<RtcLiveMeeting | null>;
  joinMeeting: (meetingId: string, opts?: { withVideo?: boolean }) => Promise<boolean>;
  leaveMeeting: () => Promise<void>;
  toggleMeetingMic: () => Promise<void>;
  toggleMeetingCamera: () => Promise<void>;
  toggleMeetingScreenShare: () => Promise<void>;
  manageMeetingParticipant: (targetUid: string, action: 'mute' | 'unmute' | 'remove') => Promise<void>;
  endMeeting: (meetingId?: string) => Promise<void>;
  inviteToMeeting: (meetingId: string, email: string) => Promise<boolean>;
  sendMeetingChat: (text: string, links?: { linkedTaskId?: string; linkedProjectId?: string }) => Promise<void>;
  addMeetingRef: (input: { kind: 'project' | 'task'; refId: string; title: string; status?: string; assigneeName?: string }) => Promise<void>;
  addMeetingAction: (input: {
    title: string;
    assigneeName?: string;
    assigneeEmail?: string;
    priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
    projectId?: string;
    createdInWorkspace?: boolean;
  }) => Promise<void>;
  saveMeetingNotes: (notes: string) => Promise<void>;
  askMeetingAI: (prompt: string, agents: { id: string; name: string; role: string; instructions?: string }[], workspaceContext?: unknown) => Promise<void>;
  summarizeMeetingAI: () => Promise<{ summary: string; suggestedActionItems: { title: string; description?: string; assigneeRole?: string; priority?: string }[] } | null>;
  isUserOnline: (email?: string, uid?: string) => boolean;
}

const DEFAULT_ICE: IceConfig = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
  turnConfigured: false,
  note: 'Using free public STUN servers. Strict carrier NATs may require optional TURN credentials.',
};

const RealtimeRtcContext = createContext<RealtimeRtcContextValue | null>(null);

function formatMediaError(err: unknown): string {
  const e = err as { name?: string; message?: string };
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Microphone and camera require a secure HTTPS connection.';
  }
  if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
    return 'Microphone/camera permission denied. Allow access in your browser site settings (Android Chrome: lock icon → Permissions).';
  }
  if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
    return 'No microphone or camera device was detected on this device.';
  }
  if (e?.name === 'NotReadableError') {
    return 'Microphone or camera is currently in use by another app.';
  }
  return e?.message || 'Unable to access microphone/camera.';
}

export function RealtimeRtcProvider({
  workspaceId,
  isAuthenticated,
  userEmail,
  userUid,
  getAuthHeaders,
  onNotify,
  children,
}: {
  workspaceId: string;
  isAuthenticated: boolean;
  userEmail?: string;
  userUid?: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
  children: React.ReactNode;
}) {
  const [streamConnected, setStreamConnected] = useState(false);
  const [self, setSelf] = useState<RtcPresenceUser | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<RtcPresenceUser[]>([]);
  const [iceConfig, setIceConfig] = useState<IceConfig>(DEFAULT_ICE);
  const [aiLiveAudioSupported, setAiLiveAudioSupported] = useState(false);
  const [aiModeNote, setAiModeNote] = useState('');
  const [calls, setCalls] = useState<RtcDirectCall[]>([]);
  const [meetings, setMeetings] = useState<RtcLiveMeeting[]>([]);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [callMuted, setCallMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [activeMeetingId, setActiveMeetingId] = useState<string | null>(null);
  const [localMeetingStream, setLocalMeetingStream] = useState<MediaStream | null>(null);
  const [remoteMeetingStreams, setRemoteMeetingStreams] = useState<Record<string, MediaStream>>({});
  const [activeSpeakerUid, setActiveSpeakerUid] = useState<string | null>(null);
  const [meetingMicOn, setMeetingMicOn] = useState(true);
  const [meetingCamOn, setMeetingCamOn] = useState(false);
  const [meetingScreenOn, setMeetingScreenOn] = useState(false);

  const callPcRef = useRef<RTCPeerConnection | null>(null);
  const callLocalStreamRef = useRef<MediaStream | null>(null);
  const callRemoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const callIceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const activeCallIdRef = useRef<string | null>(null);
  activeCallIdRef.current = activeCallId;

  const meetingPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const meetingIceQueuesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const meetingLocalStreamRef = useRef<MediaStream | null>(null);
  const meetingScreenTrackRef = useRef<MediaStreamTrack | null>(null);
  const activeMeetingIdRef = useRef<string | null>(null);
  activeMeetingIdRef.current = activeMeetingId;
  const selfRef = useRef<RtcPresenceUser | null>(null);
  selfRef.current = self;
  const iceConfigRef = useRef<IceConfig>(DEFAULT_ICE);
  iceConfigRef.current = iceConfig;

  const screenShareSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  // Create hidden <audio> element for remote 1:1 call audio (Android Chrome safe)
  useEffect(() => {
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);
    callRemoteAudioRef.current = audioEl;
    return () => {
      audioEl.srcObject = null;
      audioEl.remove();
      callRemoteAudioRef.current = null;
    };
  }, []);

  const cleanupCallMedia = useCallback(() => {
    if (callPcRef.current) {
      callPcRef.current.onicecandidate = null;
      callPcRef.current.ontrack = null;
      callPcRef.current.onconnectionstatechange = null;
      callPcRef.current.close();
      callPcRef.current = null;
    }
    if (callLocalStreamRef.current) {
      callLocalStreamRef.current.getTracks().forEach((t) => t.stop());
      callLocalStreamRef.current = null;
    }
    if (callRemoteAudioRef.current) {
      callRemoteAudioRef.current.srcObject = null;
    }
    callIceQueueRef.current = [];
    setCallMuted(false);
    setCallDurationSec(0);
  }, []);

  const cleanupMeetingMedia = useCallback(() => {
    for (const pc of meetingPcsRef.current.values()) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
    }
    meetingPcsRef.current.clear();
    meetingIceQueuesRef.current.clear();
    if (meetingScreenTrackRef.current) {
      meetingScreenTrackRef.current.stop();
      meetingScreenTrackRef.current = null;
    }
    if (meetingLocalStreamRef.current) {
      meetingLocalStreamRef.current.getTracks().forEach((t) => t.stop());
      meetingLocalStreamRef.current = null;
    }
    setLocalMeetingStream(null);
    setRemoteMeetingStreams({});
    setMeetingScreenOn(false);
    setMeetingCamOn(false);
    setMeetingMicOn(true);
    setActiveSpeakerUid(null);
  }, []);

  const apiPost = useCallback(
    async (path: string, body: Record<string, unknown>, method: 'POST' | 'PATCH' = 'POST') => {
      const headers = await getAuthHeaders();
      const res = await fetch(path, {
        method,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Request failed (HTTP ${res.status})`);
      return data;
    },
    [getAuthHeaders, workspaceId]
  );

  const upsertCall = useCallback((call: RtcDirectCall) => {
    setCalls((prev) => {
      const idx = prev.findIndex((c) => c.id === call.id);
      if (idx === -1) return [call, ...prev].slice(0, 30);
      const next = [...prev];
      next[idx] = call;
      return next;
    });
  }, []);

  const upsertMeeting = useCallback((meeting: RtcLiveMeeting) => {
    setMeetings((prev) => {
      const idx = prev.findIndex((m) => m.id === meeting.id);
      if (idx === -1) return [meeting, ...prev].slice(0, 30);
      const next = [...prev];
      next[idx] = meeting;
      return next;
    });
  }, []);

  const refreshState = useCallback(async () => {
    if (!isAuthenticated || !workspaceId) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/rtc/state?workspaceId=${encodeURIComponent(workspaceId)}`, { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (data.self) setSelf(data.self);
      if (Array.isArray(data.online)) setOnlineUsers(data.online);
      if (data.iceConfig) setIceConfig(data.iceConfig);
      if (typeof data.aiLiveAudioSupported === 'boolean') setAiLiveAudioSupported(data.aiLiveAudioSupported);
      if (typeof data.aiModeNote === 'string') setAiModeNote(data.aiModeNote);
      if (Array.isArray(data.calls)) setCalls(data.calls);
      if (Array.isArray(data.meetings)) setMeetings(data.meetings);
    } catch {
      // Transient fetch failure handled gracefully
    }
  }, [getAuthHeaders, isAuthenticated, workspaceId]);

  const ensureCallPeerConnection = useCallback(
    async (callId: string) => {
      if (callPcRef.current) return callPcRef.current;
      const pc = new RTCPeerConnection({ iceServers: iceConfigRef.current.iceServers });
      callPcRef.current = pc;

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        void apiPost(`/api/rtc/calls/${encodeURIComponent(callId)}/signal`, {
          signalType: 'ice',
          data: ev.candidate.toJSON(),
        }).catch(() => undefined);
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (callRemoteAudioRef.current && stream) {
          callRemoteAudioRef.current.srcObject = stream;
          callRemoteAudioRef.current.muted = !speakerOn;
          void callRemoteAudioRef.current.play().catch(() => undefined);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          void apiPost(`/api/rtc/calls/${encodeURIComponent(callId)}/action`, { action: 'reconnecting' }).catch(() => undefined);
          try {
            pc.restartIce();
          } catch {
            // Browser may not support restartIce in all states
          }
        } else if (pc.connectionState === 'connected') {
          void apiPost(`/api/rtc/calls/${encodeURIComponent(callId)}/action`, { action: 'connected' }).catch(() => undefined);
        }
      };

      if (!callLocalStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        callLocalStreamRef.current = stream;
      }
      for (const track of callLocalStreamRef.current.getTracks()) {
        pc.addTrack(track, callLocalStreamRef.current);
      }
      return pc;
    },
    [apiPost, speakerOn]
  );

  const createMeetingPeerConnection = useCallback(
    async (meetingId: string, remoteUid: string, shouldOffer: boolean) => {
      const existing = meetingPcsRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceConfigRef.current.iceServers });
      meetingPcsRef.current.set(remoteUid, pc);

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        void apiPost(`/api/rtc/meetings/${encodeURIComponent(meetingId)}/signal`, {
          toUid: remoteUid,
          signalType: 'ice',
          data: ev.candidate.toJSON(),
        }).catch(() => undefined);
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (!stream) return;
        setRemoteMeetingStreams((prev) => ({ ...prev, [remoteUid]: stream }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          void apiPost(`/api/rtc/meetings/${encodeURIComponent(meetingId)}/media`, {
            connectionState: 'reconnecting',
          }).catch(() => undefined);
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        } else if (pc.connectionState === 'connected') {
          void apiPost(`/api/rtc/meetings/${encodeURIComponent(meetingId)}/media`, {
            connectionState: 'connected',
          }).catch(() => undefined);
        } else if (pc.connectionState === 'closed') {
          setRemoteMeetingStreams((prev) => {
            const copy = { ...prev };
            delete copy[remoteUid];
            return copy;
          });
        }
      };

      if (meetingLocalStreamRef.current) {
        for (const track of meetingLocalStreamRef.current.getTracks()) {
          pc.addTrack(track, meetingLocalStreamRef.current);
        }
      }

      if (shouldOffer) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await apiPost(`/api/rtc/meetings/${encodeURIComponent(meetingId)}/signal`, {
          toUid: remoteUid,
          signalType: 'offer',
          data: offer,
        });
      }
      return pc;
    },
    [apiPost]
  );

  // Handle incoming SSE signaling & events
  const handleSseEvent = useCallback(
    async (type: string, envelope: { payload?: Record<string, unknown> }) => {
      const payload = envelope.payload || {};
      if (type === 'presence:update' && Array.isArray(payload.online)) {
        setOnlineUsers(payload.online as RtcPresenceUser[]);
        return;
      }
      if (type === 'call:updated' && payload.call) {
        const call = payload.call as RtcDirectCall;
        upsertCall(call);
        if (['ended', 'declined', 'missed', 'failed'].includes(call.status) && activeCallIdRef.current === call.id) {
          cleanupCallMedia();
          setActiveCallId(null);
          if (call.status === 'declined') onNotify('info', `${call.calleeName} declined the call.`);
          if (call.status === 'missed') onNotify('info', 'Missed call (no answer).');
        }
        return;
      }
      if (type === 'call:signal') {
        const sig = payload as unknown as {
          sessionId: string;
          signalType: 'offer' | 'answer' | 'ice';
          data: RTCSessionDescriptionInit | RTCIceCandidateInit;
        };
        if (activeCallIdRef.current !== sig.sessionId) return;
        try {
          const pc = await ensureCallPeerConnection(sig.sessionId);
          if (sig.signalType === 'offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.data as RTCSessionDescriptionInit));
            while (callIceQueueRef.current.length > 0) {
              const c = callIceQueueRef.current.shift();
              if (c) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => undefined);
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await apiPost(`/api/rtc/calls/${encodeURIComponent(sig.sessionId)}/signal`, {
              signalType: 'answer',
              data: answer,
            });
          } else if (sig.signalType === 'answer') {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.data as RTCSessionDescriptionInit));
            while (callIceQueueRef.current.length > 0) {
              const c = callIceQueueRef.current.shift();
              if (c) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => undefined);
            }
          } else if (sig.signalType === 'ice' && sig.data) {
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(sig.data as RTCIceCandidateInit)).catch(() => undefined);
            } else {
              callIceQueueRef.current.push(sig.data as RTCIceCandidateInit);
            }
          }
        } catch (err) {
          setMediaError(formatMediaError(err));
        }
        return;
      }
      if (type === 'meeting:updated' && payload.meeting) {
        const meeting = payload.meeting as RtcLiveMeeting;
        upsertMeeting(meeting);
        if (activeMeetingIdRef.current === meeting.id && selfRef.current) {
          const me = meeting.participants.find((p) => p.uid === selfRef.current?.uid);
          if (me?.hostMuted && meetingLocalStreamRef.current) {
            meetingLocalStreamRef.current.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
            setMeetingMicOn(false);
          }
          // Connect WebRTC mesh deterministically: higher UID initiates offer to avoid glare
          for (const p of meeting.participants) {
            if (p.uid === selfRef.current.uid) continue;
            if (!meetingPcsRef.current.has(p.uid)) {
              const shouldOffer = selfRef.current.uid.localeCompare(p.uid) > 0;
              void createMeetingPeerConnection(meeting.id, p.uid, shouldOffer).catch(() => undefined);
            }
          }
          // Drop removed peers
          for (const [uid, pc] of meetingPcsRef.current.entries()) {
            if (!meeting.participants.some((p) => p.uid === uid)) {
              pc.close();
              meetingPcsRef.current.delete(uid);
              setRemoteMeetingStreams((prev) => {
                const copy = { ...prev };
                delete copy[uid];
                return copy;
              });
            }
          }
        }
        return;
      }
      if (type === 'meeting:chat' && payload.meetingId && payload.message) {
        const mid = String(payload.meetingId);
        const msg = payload.message as RtcMeetingChatMessage;
        setMeetings((prev) =>
          prev.map((m) =>
            m.id === mid && !m.chat.some((c) => c.id === msg.id)
              ? { ...m, chat: [...m.chat, msg] }
              : m
          )
        );
        return;
      }
      if (type === 'meeting:invited') {
        onNotify('info', `${String(payload.hostName || 'A teammate')} invited you to meeting "${String(payload.title || 'Room Meeting')}".`);
        void refreshState();
        return;
      }
      if (type === 'meeting:kicked' && payload.meetingId === activeMeetingIdRef.current) {
        cleanupMeetingMedia();
        setActiveMeetingId(null);
        onNotify('warning', `You were removed from the meeting by ${String(payload.by || 'the host')}.`);
        return;
      }
      if (type === 'meeting:ended' && payload.meeting) {
        const meeting = payload.meeting as RtcLiveMeeting;
        upsertMeeting(meeting);
        if (activeMeetingIdRef.current === meeting.id) {
          cleanupMeetingMedia();
          setActiveMeetingId(null);
          onNotify('info', `Meeting "${meeting.title}" has ended.`);
        }
        return;
      }
      if (type === 'meeting:signal') {
        const sig = payload as unknown as {
          sessionId: string;
          fromUid: string;
          signalType: 'offer' | 'answer' | 'ice';
          data: RTCSessionDescriptionInit | RTCIceCandidateInit;
        };
        if (activeMeetingIdRef.current !== sig.sessionId) return;
        try {
          const pc = await createMeetingPeerConnection(sig.sessionId, sig.fromUid, false);
          if (sig.signalType === 'offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.data as RTCSessionDescriptionInit));
            const q = meetingIceQueuesRef.current.get(sig.fromUid) || [];
            while (q.length > 0) {
              const c = q.shift();
              if (c) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => undefined);
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await apiPost(`/api/rtc/meetings/${encodeURIComponent(sig.sessionId)}/signal`, {
              toUid: sig.fromUid,
              signalType: 'answer',
              data: answer,
            });
          } else if (sig.signalType === 'answer') {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.data as RTCSessionDescriptionInit));
            const q = meetingIceQueuesRef.current.get(sig.fromUid) || [];
            while (q.length > 0) {
              const c = q.shift();
              if (c) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => undefined);
            }
          } else if (sig.signalType === 'ice' && sig.data) {
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(sig.data as RTCIceCandidateInit)).catch(() => undefined);
            } else {
              const q = meetingIceQueuesRef.current.get(sig.fromUid) || [];
              q.push(sig.data as RTCIceCandidateInit);
              meetingIceQueuesRef.current.set(sig.fromUid, q);
            }
          }
        } catch {
          // Ignore transient peer signaling races
        }
      }
    },
    [apiPost, cleanupCallMedia, cleanupMeetingMedia, createMeetingPeerConnection, ensureCallPeerConnection, onNotify, refreshState, upsertCall, upsertMeeting]
  );

  // Authenticated fetch-based SSE reader (supports Authorization: Bearer header)
  useEffect(() => {
    if (!isAuthenticated || !workspaceId) {
      setStreamConnected(false);
      setOnlineUsers([]);
      setCalls([]);
      setMeetings([]);
      cleanupCallMedia();
      cleanupMeetingMedia();
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let abortController: AbortController | null = null;

    const connect = async () => {
      if (cancelled) return;
      abortController = new AbortController();
      try {
        await refreshState();
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/rtc/stream?workspaceId=${encodeURIComponent(workspaceId)}`, {
          headers: { ...headers, Accept: 'text/event-stream' },
          signal: abortController.signal,
        });
        if (!res.ok || !res.body) throw new Error(`SSE HTTP ${res.status}`);
        setStreamConnected(true);
        attempt = 0;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const rawBlock = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            let eventType = '';
            let dataLine = '';
            for (const line of rawBlock.split('\n')) {
              if (line.startsWith('event:')) eventType = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
            }
            if (eventType && dataLine) {
              try {
                const parsed = JSON.parse(dataLine);
                void handleSseEvent(eventType, parsed);
              } catch {
                // ignore malformed frame
              }
            }
            boundary = buffer.indexOf('\n\n');
          }
        }
      } catch {
        // Disconnect or abort — retry below
      } finally {
        setStreamConnected(false);
        if (!cancelled) {
          attempt = Math.min(attempt + 1, 6);
          const delay = Math.min(15_000, 1200 * Math.pow(1.6, attempt));
          retryTimer = setTimeout(() => void connect(), delay);
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      abortController?.abort();
    };
  }, [cleanupCallMedia, cleanupMeetingMedia, getAuthHeaders, handleSseEvent, isAuthenticated, refreshState, workspaceId]);

  // Call duration timer
  const activeCall = useMemo(
    () => (activeCallId ? calls.find((c) => c.id === activeCallId) || null : null),
    [activeCallId, calls]
  );

  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected') {
      setCallDurationSec(0);
      return;
    }
    const base = activeCall.answeredAt ? new Date(activeCall.answeredAt).getTime() : Date.now();
    const tick = () => setCallDurationSec(Math.max(0, Math.floor((Date.now() - base) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall]);

  // Active speaker detection via Web Audio AnalyserNode for local meeting stream
  useEffect(() => {
    if (!activeMeetingId || !localMeetingStream) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx || localMeetingStream.getAudioTracks().length === 0) return;

    let ctx: AudioContext | null = null;
    let rafTimer: number | null = null;
    try {
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(localMeetingStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      rafTimer = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const avg = sum / data.length;
        if (avg > 18 && selfRef.current) {
          setActiveSpeakerUid(selfRef.current.uid);
        } else {
          setActiveSpeakerUid((prev) => (prev === selfRef.current?.uid ? null : prev));
        }
      }, 300);
    } catch {
      // Ignore AudioContext restriction if blocked
    }
    return () => {
      if (rafTimer !== null) window.clearInterval(rafTimer);
      void ctx?.close().catch(() => undefined);
    };
  }, [activeMeetingId, localMeetingStream]);

  const incomingCall = useMemo(() => {
    if (!isAuthenticated) return null;
    const myEmail = (userEmail || self?.email || '').toLowerCase();
    const myUid = userUid || self?.uid || '';
    return (
      calls.find(
        (c) =>
          c.id !== activeCallId &&
          (c.status === 'calling' || c.status === 'ringing') &&
          c.callerUid !== myUid &&
          ((myUid && c.calleeUid === myUid) || (myEmail && c.calleeEmail === myEmail))
      ) || null
    );
  }, [activeCallId, calls, isAuthenticated, self?.email, self?.uid, userEmail, userUid]);

  const startCall = useCallback(
    async (target: { calleeEmail: string; calleeName: string; calleeUid?: string }) => {
      if (!isAuthenticated) {
        onNotify('warning', 'Sign in to place voice calls.');
        return;
      }
      setMediaError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        callLocalStreamRef.current = stream;

        const data = await apiPost('/api/rtc/calls', target);
        const call = data.call as RtcDirectCall;
        upsertCall(call);
        setActiveCallId(call.id);

        const pc = await ensureCallPeerConnection(call.id);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await apiPost(`/api/rtc/calls/${encodeURIComponent(call.id)}/signal`, {
          signalType: 'offer',
          data: offer,
        });
      } catch (err) {
        cleanupCallMedia();
        const msg = formatMediaError(err);
        setMediaError(msg);
        onNotify('warning', msg);
      }
    },
    [apiPost, cleanupCallMedia, ensureCallPeerConnection, isAuthenticated, onNotify, upsertCall]
  );

  const acceptCall = useCallback(
    async (callId: string) => {
      setMediaError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        callLocalStreamRef.current = stream;
        setActiveCallId(callId);
        const data = await apiPost(`/api/rtc/calls/${encodeURIComponent(callId)}/action`, { action: 'accept' });
        upsertCall(data.call as RtcDirectCall);
        await ensureCallPeerConnection(callId);
      } catch (err) {
        cleanupCallMedia();
        setActiveCallId(null);
        const msg = formatMediaError(err);
        setMediaError(msg);
        onNotify('warning', msg);
      }
    },
    [apiPost, cleanupCallMedia, ensureCallPeerConnection, onNotify, upsertCall]
  );

  const rejectCall = useCallback(
    async (callId: string) => {
      try {
        const data = await apiPost(`/api/rtc/calls/${encodeURIComponent(callId)}/action`, { action: 'reject' });
        upsertCall(data.call as RtcDirectCall);
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not reject call.');
      }
    },
    [apiPost, onNotify, upsertCall]
  );

  const endCall = useCallback(
    async (callId?: string) => {
      const targetId = callId || activeCallIdRef.current;
      cleanupCallMedia();
      setActiveCallId(null);
      if (!targetId) return;
      try {
        const data = await apiPost(`/api/rtc/calls/${encodeURIComponent(targetId)}/action`, { action: 'end' });
        upsertCall(data.call as RtcDirectCall);
      } catch {
        // Ignore if already ended
      }
    },
    [apiPost, cleanupCallMedia, upsertCall]
  );

  const toggleCallMute = useCallback(async () => {
    const nextMuted = !callMuted;
    setCallMuted(nextMuted);
    callLocalStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    if (activeCallIdRef.current) {
      void apiPost(`/api/rtc/calls/${encodeURIComponent(activeCallIdRef.current)}/action`, {
        action: 'mute',
        muted: nextMuted,
      }).catch(() => undefined);
    }
  }, [apiPost, callMuted]);

  const toggleSpeaker = useCallback(() => {
    setSpeakerOn((prev) => {
      const next = !prev;
      if (callRemoteAudioRef.current) {
        callRemoteAudioRef.current.muted = !next;
      }
      return next;
    });
  }, []);

  const createMeeting = useCallback(
    async (input: {
      title: string;
      description?: string;
      isPrivate?: boolean;
      invitedEmails?: string[];
      invitedAgentIds?: string[];
    }) => {
      try {
        const data = await apiPost('/api/rtc/meetings', input);
        const meeting = data.meeting as RtcLiveMeeting;
        upsertMeeting(meeting);
        return meeting;
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not create meeting.');
        return null;
      }
    },
    [apiPost, onNotify, upsertMeeting]
  );

  const joinMeeting = useCallback(
    async (meetingId: string, opts?: { withVideo?: boolean }) => {
      setMediaError(null);
      try {
        let stream: MediaStream | null = null;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: Boolean(opts?.withVideo),
          });
        } catch (mediaErr) {
          const msg = formatMediaError(mediaErr);
          setMediaError(msg);
          onNotify('warning', `${msg} Joining in listen/chat mode.`);
        }
        meetingLocalStreamRef.current = stream;
        setLocalMeetingStream(stream);
        setMeetingMicOn(Boolean(stream?.getAudioTracks().length));
        setMeetingCamOn(Boolean(opts?.withVideo && stream?.getVideoTracks().length));

        const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(meetingId)}/join`, {
          micEnabled: Boolean(stream?.getAudioTracks().length),
          cameraEnabled: Boolean(opts?.withVideo && stream?.getVideoTracks().length),
        });
        const meeting = data.meeting as RtcLiveMeeting;
        upsertMeeting(meeting);
        setActiveMeetingId(meeting.id);

        // Initiate WebRTC mesh to existing peers
        for (const p of meeting.participants) {
          if (p.uid === selfRef.current?.uid) continue;
          const shouldOffer = (selfRef.current?.uid || '').localeCompare(p.uid) > 0;
          void createMeetingPeerConnection(meeting.id, p.uid, shouldOffer).catch(() => undefined);
        }
        return true;
      } catch (err) {
        cleanupMeetingMedia();
        onNotify('warning', err instanceof Error ? err.message : 'Could not join meeting.');
        return false;
      }
    },
    [apiPost, cleanupMeetingMedia, createMeetingPeerConnection, onNotify, upsertMeeting]
  );

  const leaveMeeting = useCallback(async () => {
    const mid = activeMeetingIdRef.current;
    cleanupMeetingMedia();
    setActiveMeetingId(null);
    if (!mid) return;
    try {
      const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(mid)}/leave`, {});
      upsertMeeting(data.meeting as RtcLiveMeeting);
    } catch {
      // ignore
    }
  }, [apiPost, cleanupMeetingMedia, upsertMeeting]);

  const toggleMeetingMic = useCallback(async () => {
    const next = !meetingMicOn;
    const stream = meetingLocalStreamRef.current;
    if (next && (!stream || stream.getAudioTracks().length === 0)) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const track = audioStream.getAudioTracks()[0];
        if (stream) stream.addTrack(track);
        else {
          meetingLocalStreamRef.current = audioStream;
          setLocalMeetingStream(audioStream);
        }
        for (const pc of meetingPcsRef.current.values()) {
          pc.addTrack(track, meetingLocalStreamRef.current!);
        }
      } catch (err) {
        setMediaError(formatMediaError(err));
        return;
      }
    } else {
      stream?.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    setMeetingMicOn(next);
    if (activeMeetingIdRef.current) {
      void apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/media`, {
        micEnabled: next,
      }).catch(() => undefined);
    }
  }, [apiPost, meetingMicOn]);

  const toggleMeetingCamera = useCallback(async () => {
    const next = !meetingCamOn;
    try {
      if (next) {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const vTrack = camStream.getVideoTracks()[0];
        let base = meetingLocalStreamRef.current;
        if (!base) {
          base = new MediaStream();
          meetingLocalStreamRef.current = base;
        }
        base.getVideoTracks().forEach((t) => {
          base!.removeTrack(t);
          t.stop();
        });
        base.addTrack(vTrack);
        setLocalMeetingStream(new MediaStream(base.getTracks()));
        for (const pc of meetingPcsRef.current.values()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) await sender.replaceTrack(vTrack);
          else pc.addTrack(vTrack, base);
        }
      } else {
        meetingLocalStreamRef.current?.getVideoTracks().forEach((t) => {
          t.stop();
          meetingLocalStreamRef.current?.removeTrack(t);
        });
        setLocalMeetingStream(meetingLocalStreamRef.current ? new MediaStream(meetingLocalStreamRef.current.getTracks()) : null);
      }
      setMeetingCamOn(next);
      if (activeMeetingIdRef.current) {
        void apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/media`, {
          cameraEnabled: next,
        }).catch(() => undefined);
      }
    } catch (err) {
      setMediaError(formatMediaError(err));
      onNotify('warning', formatMediaError(err));
    }
  }, [apiPost, meetingCamOn, onNotify]);

  const toggleMeetingScreenShare = useCallback(async () => {
    if (!screenShareSupported) {
      onNotify('warning', 'Screen sharing is not supported on this browser/device.');
      return;
    }
    const next = !meetingScreenOn;
    try {
      if (next) {
        const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const screenTrack = display.getVideoTracks()[0];
        meetingScreenTrackRef.current = screenTrack;
        screenTrack.onended = () => {
          meetingScreenTrackRef.current = null;
          setMeetingScreenOn(false);
          if (activeMeetingIdRef.current) {
            void apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/media`, {
              screenSharing: false,
            }).catch(() => undefined);
          }
        };
        for (const pc of meetingPcsRef.current.values()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) await sender.replaceTrack(screenTrack);
          else if (meetingLocalStreamRef.current) pc.addTrack(screenTrack, meetingLocalStreamRef.current);
        }
      } else if (meetingScreenTrackRef.current) {
        meetingScreenTrackRef.current.stop();
        meetingScreenTrackRef.current = null;
        const camTrack = meetingLocalStreamRef.current?.getVideoTracks()[0] || null;
        for (const pc of meetingPcsRef.current.values()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender && camTrack) await sender.replaceTrack(camTrack);
        }
      }
      setMeetingScreenOn(next);
      if (activeMeetingIdRef.current) {
        void apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/media`, {
          screenSharing: next,
        }).catch(() => undefined);
      }
    } catch (err) {
      onNotify('info', err instanceof Error ? err.message : 'Screen sharing cancelled.');
    }
  }, [apiPost, meetingScreenOn, onNotify, screenShareSupported]);

  const manageMeetingParticipant = useCallback(
    async (targetUid: string, action: 'mute' | 'unmute' | 'remove') => {
      if (!activeMeetingIdRef.current) return;
      try {
        const data = await apiPost(
          `/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/participants/${encodeURIComponent(targetUid)}`,
          { action }
        );
        upsertMeeting(data.meeting as RtcLiveMeeting);
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Permission denied.');
      }
    },
    [apiPost, onNotify, upsertMeeting]
  );

  const endMeeting = useCallback(
    async (meetingId?: string) => {
      const mid = meetingId || activeMeetingIdRef.current;
      if (!mid) return;
      try {
        const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(mid)}/end`, {});
        upsertMeeting(data.meeting as RtcLiveMeeting);
        if (activeMeetingIdRef.current === mid) {
          cleanupMeetingMedia();
          setActiveMeetingId(null);
        }
        onNotify('info', 'Meeting ended.');
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not end meeting.');
      }
    },
    [apiPost, cleanupMeetingMedia, onNotify, upsertMeeting]
  );

  const inviteToMeeting = useCallback(
    async (meetingId: string, email: string) => {
      try {
        const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(meetingId)}/invite`, { email });
        upsertMeeting(data.meeting as RtcLiveMeeting);
        onNotify('success', `Invited ${email} to the meeting.`);
        return true;
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Invite failed.');
        return false;
      }
    },
    [apiPost, onNotify, upsertMeeting]
  );

  const sendMeetingChat = useCallback(
    async (text: string, links?: { linkedTaskId?: string; linkedProjectId?: string }) => {
      if (!activeMeetingIdRef.current || !text.trim()) return;
      try {
        await apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/chat`, {
          text: text.trim(),
          ...links,
        });
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not send message.');
      }
    },
    [apiPost, onNotify]
  );

  const addMeetingRef = useCallback(
    async (input: { kind: 'project' | 'task'; refId: string; title: string; status?: string; assigneeName?: string }) => {
      if (!activeMeetingIdRef.current) return;
      try {
        const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/references`, input);
        upsertMeeting(data.meeting as RtcLiveMeeting);
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not pin reference.');
      }
    },
    [apiPost, onNotify, upsertMeeting]
  );

  const addMeetingAction = useCallback(
    async (input: {
      title: string;
      assigneeName?: string;
      assigneeEmail?: string;
      priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
      projectId?: string;
      createdInWorkspace?: boolean;
    }) => {
      if (!activeMeetingIdRef.current) return;
      try {
        const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/action-items`, input);
        upsertMeeting(data.meeting as RtcLiveMeeting);
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not save action item.');
      }
    },
    [apiPost, onNotify, upsertMeeting]
  );

  const saveMeetingNotes = useCallback(
    async (notes: string) => {
      if (!activeMeetingIdRef.current) return;
      try {
        const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/notes`, { notes }, 'PATCH');
        upsertMeeting(data.meeting as RtcLiveMeeting);
        onNotify('success', 'Meeting notes saved.');
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not save notes.');
      }
    },
    [apiPost, onNotify, upsertMeeting]
  );

  const askMeetingAI = useCallback(
    async (
      prompt: string,
      agents: { id: string; name: string; role: string; instructions?: string }[],
      workspaceContext?: unknown
    ) => {
      if (!activeMeetingIdRef.current || !prompt.trim()) return;
      try {
        await apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/ai-reply`, {
          prompt: prompt.trim(),
          agents,
          workspaceContext,
        });
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'AI reply failed.');
      }
    },
    [apiPost, onNotify]
  );

  const summarizeMeetingAI = useCallback(async () => {
    if (!activeMeetingIdRef.current) return null;
    try {
      const data = await apiPost(`/api/rtc/meetings/${encodeURIComponent(activeMeetingIdRef.current)}/ai-summary`, {});
      if (data.meeting) upsertMeeting(data.meeting as RtcLiveMeeting);
      return {
        summary: String(data.summary || ''),
        suggestedActionItems: Array.isArray(data.suggestedActionItems) ? data.suggestedActionItems : [],
      };
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'AI summary failed.');
      return null;
    }
  }, [apiPost, onNotify, upsertMeeting]);

  const activeMeeting = useMemo(
    () => (activeMeetingId ? meetings.find((m) => m.id === activeMeetingId) || null : null),
    [activeMeetingId, meetings]
  );

  const isUserOnline = useCallback(
    (email?: string, uid?: string) => {
      const lower = (email || '').toLowerCase();
      return onlineUsers.some((u) => (uid && u.uid === uid) || (lower && u.email.toLowerCase() === lower));
    },
    [onlineUsers]
  );

  const value = useMemo<RealtimeRtcContextValue>(
    () => ({
      streamConnected,
      self,
      onlineUsers,
      iceConfig,
      aiLiveAudioSupported,
      aiModeNote,
      calls,
      meetings,
      activeCall,
      incomingCall,
      callMuted,
      speakerOn,
      callDurationSec,
      mediaError,
      clearMediaError: () => setMediaError(null),
      startCall,
      acceptCall,
      rejectCall,
      endCall,
      toggleCallMute,
      toggleSpeaker,
      refreshState,
      activeMeetingId,
      activeMeeting,
      localMeetingStream,
      remoteMeetingStreams,
      activeSpeakerUid,
      meetingMicOn,
      meetingCamOn,
      meetingScreenOn,
      screenShareSupported,
      createMeeting,
      joinMeeting,
      leaveMeeting,
      toggleMeetingMic,
      toggleMeetingCamera,
      toggleMeetingScreenShare,
      manageMeetingParticipant,
      endMeeting,
      inviteToMeeting,
      sendMeetingChat,
      addMeetingRef,
      addMeetingAction,
      saveMeetingNotes,
      askMeetingAI,
      summarizeMeetingAI,
      isUserOnline,
    }),
    [
      acceptCall,
      activeCall,
      activeMeeting,
      activeMeetingId,
      activeSpeakerUid,
      addMeetingAction,
      addMeetingRef,
      aiLiveAudioSupported,
      aiModeNote,
      askMeetingAI,
      callDurationSec,
      callMuted,
      calls,
      createMeeting,
      endCall,
      endMeeting,
      iceConfig,
      incomingCall,
      inviteToMeeting,
      isUserOnline,
      joinMeeting,
      leaveMeeting,
      localMeetingStream,
      manageMeetingParticipant,
      mediaError,
      meetingCamOn,
      meetingMicOn,
      meetingScreenOn,
      meetings,
      onlineUsers,
      refreshState,
      rejectCall,
      remoteMeetingStreams,
      saveMeetingNotes,
      screenShareSupported,
      self,
      sendMeetingChat,
      speakerOn,
      startCall,
      streamConnected,
      summarizeMeetingAI,
      toggleCallMute,
      toggleMeetingCamera,
      toggleMeetingMic,
      toggleMeetingScreenShare,
      toggleSpeaker,
    ]
  );

  return <RealtimeRtcContext.Provider value={value}>{children}</RealtimeRtcContext.Provider>;
}

export function useRealtimeRtc(): RealtimeRtcContextValue {
  const ctx = useContext(RealtimeRtcContext);
  if (!ctx) throw new Error('useRealtimeRtc must be used inside RealtimeRtcProvider');
  return ctx;
}
