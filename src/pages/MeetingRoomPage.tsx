import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Hand,
  History,
  ListChecks,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Plus,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AIAgent,
  HumanMember,
  MeetingActionItem,
  MeetingAgendaItem,
  MeetingAudioEngine,
  MeetingAvatarState,
  MeetingCaptionItem,
  MeetingDecisionItem,
  MeetingRoomRecord,
  PageRoute,
  Project,
  TaskItem,
  UserAccount,
  VoiceLanguageCode,
  VoiceProviderStatus,
  Workspace,
  WorkspaceRole,
} from '../types';
import { MeetingAvatar } from '../components/MeetingAvatar';
import { useMeetingAudio } from '../hooks/useMeetingAudio';
import { useVoiceSpeech } from '../hooks/useVoiceSpeech';
import { saveVoiceConversationDoc, saveVoiceMeetingDoc, saveVoiceMessageDoc } from '../lib/firestoreService';
import { resolveAgentIdentity } from '../data/avatarIdentities';
import type { SavedAgentIdentityRecord } from '../data/avatarIdentities';
import { BusinessRoastPanel } from '../components/BusinessRoastPanel';
import { ViralShareCardButton } from '../components/ViralShareCardModal';

const LANGUAGE_OPTIONS: { code: VoiceLanguageCode; label: string }[] = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { code: 'hinglish', label: 'Hinglish (Mix)' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'ja-JP', label: 'Japanese' },
  { code: 'ar-SA', label: 'Arabic' },
  { code: 'pt-BR', label: 'Portuguese (BR)' },
];

const TTS_VOICE_NAMES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;

function pickDeterministicVoice(key: string, isManager = false): string {
  if (isManager) return 'Kore';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return TTS_VOICE_NAMES[hash % TTS_VOICE_NAMES.length];
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatFriendlyMeetingError(raw: string): string {
  const msg = raw.trim();
  const lower = msg.toLowerCase();
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
    return 'The AI service has reached its current rate or daily quota limit. Please wait and try again later.';
  }
  if (lower.includes('504') || lower.includes('timeout') || lower.includes('timed out')) {
    return 'The AI response took too long and timed out. Check your connection and try sending again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network error')) {
    return 'Network connection issue. Make sure you are online and try again.';
  }
  if (lower.includes('notallowederror') || lower.includes('permission denied')) {
    return 'Permission was denied. Allow microphone access in your browser settings, or type your message below.';
  }
  if (lower.includes('notfounderror') || lower.includes('no microphone')) {
    return 'No microphone was found on this device. Connect a mic or headset, or use the message box below.';
  }
  return msg;
}

export function MeetingRoomPage({
  workspace,
  user,
  actorRole,
  getAuthHeaders,
  agents,
  members,
  projects,
  tasks,
  workflows,
  onCreateTask,
  onNavigate,
  onNotify,
  autoOpenRoast = false,
  onConsumeAutoOpenRoast,
}: {
  workspace: Workspace;
  user: UserAccount | null;
  actorRole: WorkspaceRole;
  getAuthHeaders: () => Promise<Record<string, string>>;
  agents: AIAgent[];
  members: HumanMember[];
  projects: Project[];
  tasks: TaskItem[];
  workflows: { id: string; name: string; status?: string }[];
  onCreateTask: (data: {
    title: string;
    description: string;
    assigneeType: 'agent' | 'human';
    assigneeId: string;
    assigneeName: string;
    priority: 'Low' | 'Medium' | 'High' | 'Urgent';
    dueDate: string;
    demoCreditsEstimated: number;
    requiresHumanApproval: boolean;
  }) => void;
  onNavigate: (route: PageRoute) => void;
  onNotify: (tone: 'success' | 'info' | 'warning', message: string) => void;
  autoOpenRoast?: boolean;
  onConsumeAutoOpenRoast?: () => void;
}) {
  const canManage = actorRole === 'Owner' || actorRole === 'Admin' || actorRole === 'Manager';
  const maxParticipants = 6;
  const [showRoastPanel, setShowRoastPanel] = useState(Boolean(autoOpenRoast));

  useEffect(() => {
    if (autoOpenRoast) {
      setShowRoastPanel(true);
      onConsumeAutoOpenRoast?.();
    }
  }, [autoOpenRoast, onConsumeAutoOpenRoast]);

  // Lobby / setup state
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [language, setLanguage] = useState<VoiceLanguageCode>('en-IN');
  const [preferEngine, setPreferEngine] = useState<'gemini_tts' | 'browser_tts'>('gemini_tts');
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>(() =>
    agents.slice(0, 3).map((a) => a.id)
  );
  const [agendaInput, setAgendaInput] = useState('');
  const [agenda, setAgenda] = useState<MeetingAgendaItem[]>([
    { id: 'ag-1', title: 'Review objective & priorities', completed: false },
    { id: 'ag-2', title: 'Collect specialist recommendations', completed: false },
    { id: 'ag-3', title: 'Confirm decisions & assign tasks', completed: false },
  ]);

  // Live meeting state
  const [meetingActive, setMeetingActive] = useState(false);
  const [meetingId, setMeetingId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [mutedAgentIds, setMutedAgentIds] = useState<string[]>([]);
  const [disconnectedAgentIds, setDisconnectedAgentIds] = useState<string[]>([]);
  const [thinkingSpeakerId, setThinkingSpeakerId] = useState<string | null>(null);
  const [respondingSpeakerId, setRespondingSpeakerId] = useState<string | null>(null);
  const [targetSpeaker, setTargetSpeaker] = useState<string>('all'); // 'all' | 'manager' | agentId
  const [handRaised, setHandRaised] = useState(false);
  const [speakerOutputMuted, setSpeakerOutputMuted] = useState(false);
  const [identitiesMap, setIdentitiesMap] = useState<Record<string, SavedAgentIdentityRecord>>({});
  const [savingMemory, setSavingMemory] = useState(false);

  // Transcript, decisions, tasks, summary
  const [transcript, setTranscript] = useState<MeetingCaptionItem[]>([]);
  const [decisions, setDecisions] = useState<MeetingDecisionItem[]>([]);
  const [actionItems, setActionItems] = useState<MeetingActionItem[]>([]);
  const [summary, setSummary] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [liveAgendaInput, setLiveAgendaInput] = useState('');

  // UI panels
  const [sideTab, setSideTab] = useState<'transcript' | 'agenda' | 'participants' | 'chat' | 'manager'>('transcript');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [showSetupOptions, setShowSetupOptions] = useState(false);
  const [testingMic, setTestingMic] = useState(false);
  const [micPeakDetected, setMicPeakDetected] = useState(false);
  const [speakerTestStatus, setSpeakerTestStatus] = useState<'idle' | 'ok' | 'failed'>('idle');
  const [showDeviceModal, setShowDeviceModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<VoiceProviderStatus | null>(null);

  // Saved meeting history
  const [history, setHistory] = useState<MeetingRoomRecord[]>([]);
  const [viewingHistory, setViewingHistory] = useState<MeetingRoomRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Refs for anti-overlap & cancellation
  const abortTurnRef = useRef(0);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const lastSentRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const meetingActiveRef = useRef(meetingActive);
  meetingActiveRef.current = meetingActive;
  const speakerOutputMutedRef = useRef(speakerOutputMuted);
  speakerOutputMutedRef.current = speakerOutputMuted;
  const mutedAgentIdsRef = useRef(mutedAgentIds);
  mutedAgentIdsRef.current = mutedAgentIds;
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const ownerVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  const isMobileBrowser = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''),
    []
  );

  const audio = useMeetingAudio();

  // Keep selectedAgentIds synced when workspace agents change
  useEffect(() => {
    setSelectedAgentIds((prev) => {
      const valid = prev.filter((id) => agents.some((a) => a.id === id));
      if (valid.length === 0 && agents.length > 0 && !meetingActive) {
        return agents.slice(0, 3).map((a) => a.id);
      }
      return valid;
    });
  }, [agents, meetingActive]);

  const activeAgents = useMemo(
    () => agents.filter((a) => selectedAgentIds.includes(a.id)),
    [agents, selectedAgentIds]
  );

  const uninvitedAgents = useMemo(
    () => agents.filter((a) => !selectedAgentIds.includes(a.id)),
    [agents, selectedAgentIds]
  );

  // Load honest server voice/TTS/WebRTC status
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const hdrs = await getAuthHeaders();
        const res = await fetch('/api/voice/status', { headers: hdrs });
        if (res.ok && alive) {
          setStatusInfo((await res.json()) as VoiceProviderStatus);
        }
      } catch {
        // leave null
      }
    })();
    return () => {
      alive = false;
    };
  }, [getAuthHeaders]);

  // Load workspace-scoped meeting history
  const loadHistory = useCallback(async () => {
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/meeting/history?workspaceId=${encodeURIComponent(workspace.id)}`,
        { headers: hdrs }
      );
      if (res.ok) {
        const data = await res.json();
        setHistory(Array.isArray(data.meetings) ? (data.meetings as MeetingRoomRecord[]) : []);
      }
    } catch {
      // ignore if unauthenticated/offline
    }
  }, [getAuthHeaders, workspace.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Load workspace-scoped agent avatar identities & personalities
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const hdrs = await getAuthHeaders();
        const res = await fetch(
          `/api/agents/identities?workspaceId=${encodeURIComponent(workspace.id)}`,
          { headers: hdrs }
        );
        if (res.ok && alive) {
          const data = await res.json();
          const list = Array.isArray(data.identities)
            ? (data.identities as SavedAgentIdentityRecord[])
            : [];
          const next: Record<string, SavedAgentIdentityRecord> = {};
          for (const item of list) {
            next[item.agentId] = item;
          }
          setIdentitiesMap(next);
        }
      } catch {
        // fallback cleanly to deterministic defaults
      }
    })();
    return () => {
      alive = false;
    };
  }, [getAuthHeaders, workspace.id]);

  const getAgentIdentity = useCallback(
    (ag: AIAgent) => resolveAgentIdentity(ag, identitiesMap[ag.id] || null),
    [identitiesMap]
  );

  // Meeting timer
  useEffect(() => {
    if (!meetingActive || !startedAt) {
      setElapsedSec(0);
      return;
    }
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [meetingActive, startedAt]);

  // Attach real camera stream to <video>
  useEffect(() => {
    if (ownerVideoRef.current) {
      ownerVideoRef.current.srcObject = audio.cameraStream;
    }
  }, [audio.cameraStream, meetingActive]);

  // Attach real screen share stream to <video>
  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = audio.screenStream;
    }
  }, [audio.screenStream, meetingActive]);

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript.length]);

  const buildWorkspaceContext = useCallback(() => {
    return {
      workspaceName: workspace.name,
      actorName: user?.name || user?.email || 'Owner',
      actorRole,
      agents: agents.map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        status: a.status,
        description: a.description,
        capabilities: a.capabilities,
      })),
      members: members.map((m) => ({ id: m.id, name: m.name, role: m.role, email: m.email })),
      projects: projects.map((p) => ({ id: p.id, name: p.name, status: p.status })),
      tasks: tasks.slice(0, 20).map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        assigneeName: t.assigneeName,
      })),
      workflows: workflows.slice(0, 12).map((w) => ({
        id: w.id,
        name: w.name,
        isActive: w.status === 'Active',
        status: w.status,
      })),
    };
  }, [actorRole, agents, members, projects, tasks, user?.email, user?.name, workflows, workspace.name]);

  const saveMeetingToServer = useCallback(
    async (
      override: Partial<MeetingRoomRecord> & { id: string; status: MeetingRoomRecord['status'] },
      transcriptOverride?: MeetingCaptionItem[]
    ) => {
      const hdrs = await getAuthHeaders();
      const body = {
        id: override.id,
        workspaceId: workspace.id,
        createdByName: user?.name || user?.email || 'Owner',
        title: override.title ?? (title.trim() || objective.trim() || 'AI Team Meeting'),
        objective: override.objective ?? objective.trim(),
        language,
        participantAgentIds: selectedAgentIds,
        participantNames: activeAgents.map((a) => a.name),
        agenda: override.agenda ?? agenda,
        transcript: transcriptOverride ?? transcript,
        decisions: override.decisions ?? decisions,
        actionItems: override.actionItems ?? actionItems,
        summary: override.summary ?? summary,
        status: override.status,
        startedAt: startedAt || new Date().toISOString(),
        endedAt: override.status === 'live' ? undefined : new Date().toISOString(),
      };
      const res = await fetch('/api/meeting/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.meeting) {
          setHistory((prev) => {
            const rest = prev.filter((m) => m.id !== data.meeting.id);
            return [data.meeting as MeetingRoomRecord, ...rest];
          });
        }
        return true;
      }
      return false;
    },
    [
      actionItems,
      activeAgents,
      agenda,
      decisions,
      getAuthHeaders,
      language,
      objective,
      selectedAgentIds,
      startedAt,
      summary,
      title,
      transcript,
      user?.email,
      user?.name,
      workspace.id,
    ]
  );

  /**
   * Requests real Gemini TTS WAV audio for an AI speaker, plays sequentially via Web Audio
   * AnalyserNode (driving real RMS mouth sync), and falls back transparently to browser SpeechSynthesis
   * only if Gemini TTS errors or speaker picked Browser Speech.
   */
  const speakAgentTurn = useCallback(
    async (opts: {
      turnId: string;
      speakerId: string;
      speakerName: string;
      isManager: boolean;
      text: string;
      voiceName: string;
      style?: string;
      gen: number;
      signal?: AbortSignal;
    }): Promise<MeetingAudioEngine> => {
      if (speakerOutputMutedRef.current || mutedAgentIdsRef.current.includes(opts.speakerId)) {
        return 'text_only';
      }

      let audioBase64: string | undefined;
      let mimeType: string | undefined;
      let engineUsed: MeetingAudioEngine = 'browser_tts';

      if (preferEngine === 'gemini_tts') {
        try {
          setRespondingSpeakerId(opts.speakerId);
          const hdrs = await getAuthHeaders();
          if (abortTurnRef.current !== opts.gen || opts.signal?.aborted) return 'text_only';
          const ttsRes = await fetch('/api/meeting/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            signal: opts.signal,
            body: JSON.stringify({
              workspaceId: workspace.id,
              text: opts.text,
              voice: opts.voiceName,
              agentKey: opts.speakerId,
              isManager: opts.isManager,
              language,
              style: opts.style,
            }),
          });
          if (ttsRes.ok && abortTurnRef.current === opts.gen) {
            const ttsData = await ttsRes.json();
            if (ttsData.audioBase64) {
              audioBase64 = ttsData.audioBase64 as string;
              mimeType = (ttsData.mimeType as string) || 'audio/wav';
              engineUsed = 'gemini_tts';
            }
          } else if (abortTurnRef.current === opts.gen) {
            const errBody = await ttsRes.json().catch(() => ({}));
            onNotify(
              'info',
              `Gemini TTS unavailable (${errBody?.code || ttsRes.status}) — playing via Browser Speech fallback.`
            );
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return 'text_only';
          // honest transparent fallback to Browser SpeechSynthesis
        } finally {
          setRespondingSpeakerId((prev) => (prev === opts.speakerId ? null : prev));
        }
      }

      if (
        abortTurnRef.current !== opts.gen ||
        opts.signal?.aborted ||
        speakerOutputMutedRef.current ||
        mutedAgentIdsRef.current.includes(opts.speakerId)
      ) {
        return 'text_only';
      }

      await new Promise<void>((resolve) => {
        audio.enqueueSpeech({
          id: opts.turnId,
          speakerId: opts.speakerId,
          speakerName: opts.speakerName,
          text: opts.text,
          language,
          audioBase64,
          mimeType,
          preferEngine: engineUsed === 'gemini_tts' ? 'gemini_tts' : 'browser_tts',
          onStart: (used) => {
            engineUsed = used;
            setTranscript((prev) =>
              prev.map((item) => (item.id === opts.turnId ? { ...item, audioEngine: used } : item))
            );
          },
          onEnd: () => resolve(),
        });
      });

      return engineUsed;
    },
    [audio, getAuthHeaders, language, onNotify, preferEngine, workspace.id]
  );

  // Append a turn to transcript & Firestore if signed in
  const appendTurn = useCallback(
    (item: MeetingCaptionItem) => {
      setTranscript((prev) => {
        const next = [...prev, item];
        return next;
      });
      if (meetingId) {
        void saveVoiceMessageDoc({
          id: item.id,
          conversationId: meetingId,
          workspaceId: workspace.id,
          speakerType: item.speakerType,
          speakerName: item.speakerName,
          agentId: item.agentId,
          text: item.text,
          language,
          mode: 'team_meeting',
        }).catch(() => undefined);
      }
    },
    [language, meetingId, workspace.id]
  );

  // Interrupt active AI speaker and cancel in-flight meeting fetch immediately (barge-in)
  const handleInterrupt = useCallback(() => {
    abortTurnRef.current += 1;
    if (activeFetchAbortRef.current) {
      try {
        activeFetchAbortRef.current.abort();
      } catch {
        // ignore
      }
      activeFetchAbortRef.current = null;
    }
    audio.interrupt();
    setThinkingSpeakerId(null);
    setRespondingSpeakerId(null);
    setBusy(false);
    inFlightRef.current = false;
  }, [audio]);

  const speechRef = useRef<ReturnType<typeof useVoiceSpeech> | null>(null);

  /**
   * Core live conversational handler:
   * - If targetSpeaker === 'all', calls AI Team Manager coordinator (/api/meeting/coordinate)
   *   so ONLY relevant agents (1–2 max) speak sequentially with zero overlap!
   * - If targetSpeaker === 'manager', only AI Team Manager replies.
   * - If targetSpeaker === specific agentId, only that agent replies.
   */
  const sendOwnerMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || !meetingActiveRef.current) return;

      // Block accidental duplicate sends (e.g. double-tap or duplicate speech onend)
      const normalized = text.toLowerCase().replace(/\s+/g, ' ');
      const now = Date.now();
      if (lastSentRef.current.text === normalized && now - lastSentRef.current.at < 2500) {
        return;
      }
      lastSentRef.current = { text: normalized, at: now };

      // Unlock AudioContext inside user gesture before any async fetch (Android/Safari autoplay fix)
      void audio.unlockAudio();

      if (inFlightRef.current || audio.activeSpeakerId) {
        handleInterrupt();
      }

      setErrorMsg(null);
      audio.clearPlaybackError();
      setChatInput('');
      setHandRaised(false);
      inFlightRef.current = true;
      setBusy(true);
      const gen = (abortTurnRef.current += 1);
      const controller = new AbortController();
      activeFetchAbortRef.current = controller;

      const userTurn: MeetingCaptionItem = {
        id: `mt-${Date.now()}-u`,
        speakerType: 'user',
        speakerName: user?.name || user?.email || 'Owner',
        text,
        language,
        timestamp: new Date().toISOString(),
      };
      appendTurn(userTurn);
      const currentTranscript = [...transcriptRef.current, userTurn];

      try {
        const hdrs = await getAuthHeaders();
        const wsCtx = buildWorkspaceContext();
        const availablePool = activeAgents.filter((a) => !disconnectedAgentIds.includes(a.id));

        const historyPayload = currentTranscript.slice(-14).map((t) => ({
          speakerType: t.speakerType,
          speakerName: t.speakerName,
          agentRole: t.agentRole,
          text: t.text,
        }));

        if (targetSpeaker !== 'all' && targetSpeaker !== 'manager') {
          const agent = availablePool.find((a) => a.id === targetSpeaker);
          if (!agent) {
            setErrorMsg('Selected AI agent is currently disconnected or removed from the meeting.');
            return;
          }
          const agIdentity = getAgentIdentity(agent);
          setThinkingSpeakerId(agent.id);
          const res = await fetch('/api/voice/meeting-turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            signal: controller.signal,
            body: JSON.stringify({
              workspaceId: workspace.id,
              turnKind: 'user_followup',
              objective: objective.trim() || title.trim() || 'Team meeting',
              userFollowupText: text,
              language,
              turnIndex: Math.min(12, currentTranscript.length),
              maxTurns: 14,
              participants: availablePool.map((a) => {
                const idt = getAgentIdentity(a);
                return { id: a.id, name: idt.displayName, role: idt.roleTitle };
              }),
              activeAgent: {
                id: agent.id,
                name: agIdentity.displayName,
                role: agIdentity.roleTitle,
                instructions: agent.instructions,
                capabilities: agent.capabilities,
                personalityContext: `Personality: ${agIdentity.personalityLabel} (${agIdentity.personalityTraits.join(', ')})\nCommunication Style: ${agIdentity.communicationStyle}\nGuidance: ${agIdentity.personalityInstructions}`,
              },
              transcript: historyPayload,
              workspaceContext: wsCtx,
            }),
          });
          setThinkingSpeakerId(null);
          if (abortTurnRef.current !== gen) return;
          const data = await res.json();
          if (!res.ok) {
            setErrorMsg(formatFriendlyMeetingError(data?.error || 'Could not reach AI agent.'));
            return;
          }
          const voiceName = agIdentity.voiceName || pickDeterministicVoice(agent.id);
          const agentTurn: MeetingCaptionItem = {
            id: `mt-${Date.now()}-${agent.id}`,
            speakerType: 'agent',
            speakerName: agIdentity.displayName,
            agentId: agent.id,
            agentRole: agIdentity.roleTitle,
            text: data.replyText,
            language,
            voiceName,
            timestamp: new Date().toISOString(),
          };
          appendTurn(agentTurn);
          await speakAgentTurn({
            turnId: agentTurn.id,
            speakerId: agent.id,
            speakerName: agIdentity.displayName,
            isManager: false,
            text: agentTurn.text,
            voiceName,
            style: agIdentity.speechStyleHint,
            gen,
            signal: controller.signal,
          });
          return;
        }

        if (targetSpeaker === 'manager') {
          setThinkingSpeakerId('manager');
          const res = await fetch('/api/voice/meeting-turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            signal: controller.signal,
            body: JSON.stringify({
              workspaceId: workspace.id,
              turnKind: 'user_followup',
              objective: objective.trim() || title.trim() || 'Team meeting',
              userFollowupText: text,
              language,
              turnIndex: Math.min(12, currentTranscript.length),
              maxTurns: 14,
              participants: availablePool.map((a) => ({ id: a.id, name: a.name, role: a.role })),
              transcript: historyPayload,
              workspaceContext: wsCtx,
            }),
          });
          setThinkingSpeakerId(null);
          if (abortTurnRef.current !== gen) return;
          const data = await res.json();
          if (!res.ok) {
            setErrorMsg(formatFriendlyMeetingError(data?.error || 'Could not reach AI Team Manager.'));
            return;
          }
          const mgrTurn: MeetingCaptionItem = {
            id: `mt-${Date.now()}-mgr`,
            speakerType: 'manager',
            speakerName: 'AI Team Manager',
            agentRole: 'Meeting Coordinator',
            text: data.replyText,
            language,
            voiceName: 'Kore',
            timestamp: new Date().toISOString(),
          };
          appendTurn(mgrTurn);
          await speakAgentTurn({
            turnId: mgrTurn.id,
            speakerId: 'manager',
            speakerName: 'AI Team Manager',
            isManager: true,
            text: mgrTurn.text,
            voiceName: 'Kore',
            gen,
            signal: controller.signal,
          });
          return;
        }

        // targetSpeaker === 'all' -> Smart AI Team Manager routing!
        setThinkingSpeakerId('manager');
        const coordRes = await fetch('/api/meeting/coordinate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          signal: controller.signal,
          body: JSON.stringify({
            workspaceId: workspace.id,
            objective: objective.trim() || title.trim() || 'Team meeting',
            userText: text,
            language,
            participants: availablePool.map((a) => ({
              id: a.id,
              name: a.name,
              role: a.role,
              capabilities: a.capabilities,
            })),
            transcript: historyPayload,
            workspaceContext: wsCtx,
          }),
        });
        setThinkingSpeakerId(null);
        if (abortTurnRef.current !== gen) return;
        const coord = await coordRes.json();
        if (!coordRes.ok) {
          setErrorMsg(formatFriendlyMeetingError(coord?.error || 'AI Team Manager could not coordinate this turn.'));
          return;
        }

        let rollingTranscript = [...currentTranscript];
        if (coord.managerLeadIn) {
          const mgrTurn: MeetingCaptionItem = {
            id: `mt-${Date.now()}-mgr`,
            speakerType: 'manager',
            speakerName: 'AI Team Manager',
            agentRole: 'Meeting Coordinator',
            text: coord.managerLeadIn,
            language,
            voiceName: 'Kore',
            timestamp: new Date().toISOString(),
          };
          appendTurn(mgrTurn);
          rollingTranscript = [...rollingTranscript, mgrTurn];
          await speakAgentTurn({
            turnId: mgrTurn.id,
            speakerId: 'manager',
            speakerName: 'AI Team Manager',
            isManager: true,
            text: mgrTurn.text,
            voiceName: 'Kore',
            gen,
            signal: controller.signal,
          });
        }

        const chosenIds: string[] = Array.isArray(coord.selectedAgentIds)
          ? coord.selectedAgentIds
          : [];
        for (const agId of chosenIds) {
          if (abortTurnRef.current !== gen) return;
          const ag = availablePool.find((a) => a.id === agId);
          if (!ag) continue;
          const agIdentity = getAgentIdentity(ag);
          setThinkingSpeakerId(ag.id);
          const agRes = await fetch('/api/voice/meeting-turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            signal: controller.signal,
            body: JSON.stringify({
              workspaceId: workspace.id,
              turnKind: 'agent_turn',
              objective: objective.trim() || title.trim() || 'Team meeting',
              language,
              turnIndex: Math.min(12, rollingTranscript.length),
              maxTurns: 14,
              participants: availablePool.map((a) => {
                const idt = getAgentIdentity(a);
                return { id: a.id, name: idt.displayName, role: idt.roleTitle };
              }),
              activeAgent: {
                id: ag.id,
                name: agIdentity.displayName,
                role: agIdentity.roleTitle,
                instructions: ag.instructions,
                capabilities: ag.capabilities,
                personalityContext: `Personality: ${agIdentity.personalityLabel} (${agIdentity.personalityTraits.join(', ')})\nCommunication Style: ${agIdentity.communicationStyle}\nGuidance: ${agIdentity.personalityInstructions}`,
              },
              transcript: rollingTranscript.slice(-14).map((t) => ({
                speakerType: t.speakerType,
                speakerName: t.speakerName,
                agentRole: t.agentRole,
                text: t.text,
              })),
              workspaceContext: wsCtx,
            }),
          });
          setThinkingSpeakerId(null);
          if (abortTurnRef.current !== gen) return;
          const agData = await agRes.json();
          if (!agRes.ok) {
            setErrorMsg(formatFriendlyMeetingError(agData?.error || `${agIdentity.displayName} could not respond.`));
            break;
          }
          const voiceName = agIdentity.voiceName || pickDeterministicVoice(ag.id);
          const agTurn: MeetingCaptionItem = {
            id: `mt-${Date.now()}-${ag.id}`,
            speakerType: 'agent',
            speakerName: agIdentity.displayName,
            agentId: ag.id,
            agentRole: agIdentity.roleTitle,
            text: agData.replyText,
            language,
            voiceName,
            timestamp: new Date().toISOString(),
          };
          appendTurn(agTurn);
          rollingTranscript = [...rollingTranscript, agTurn];
          await speakAgentTurn({
            turnId: agTurn.id,
            speakerId: ag.id,
            speakerName: agIdentity.displayName,
            isManager: false,
            text: agTurn.text,
            voiceName,
            style: agIdentity.speechStyleHint,
            gen,
            signal: controller.signal,
          });
        }

        if (meetingId && abortTurnRef.current === gen) {
          void saveMeetingToServer({ id: meetingId, status: 'live' }, rollingTranscript);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setThinkingSpeakerId(null);
        setErrorMsg(formatFriendlyMeetingError(err instanceof Error ? err.message : 'Network error during meeting turn.'));
      } finally {
        if (activeFetchAbortRef.current === controller) {
          activeFetchAbortRef.current = null;
        }
        if (abortTurnRef.current === gen) {
          setBusy(false);
          inFlightRef.current = false;
        }
      }
    },
    [
      activeAgents,
      appendTurn,
      audio,
      buildWorkspaceContext,
      disconnectedAgentIds,
      getAgentIdentity,
      getAuthHeaders,
      handleInterrupt,
      language,
      meetingId,
      objective,
      saveMeetingToServer,
      speakAgentTurn,
      targetSpeaker,
      title,
      user?.email,
      user?.name,
      workspace.id,
    ]
  );

  const speech = useVoiceSpeech({
    language,
    muted: true, // We handle playback via useMeetingAudio queue (never double-speak!)
    onFinalTranscript: (spoken) => {
      if (meetingActiveRef.current && spoken.trim().length >= 2) {
        audio.stopMicMeter();
        void sendOwnerMessage(spoken);
      }
    },
  });
  speechRef.current = speech;

  // Detect real audio input during pre-meeting mic test
  useEffect(() => {
    if (testingMic && audio.micLevel > 0.08) {
      setMicPeakDetected(true);
    }
  }, [audio.micLevel, testingMic]);

  // Keep mic hardware meter strictly synced during live meeting so it NEVER leaks when recognition stops or errors
  useEffect(() => {
    if (meetingActive && !speech.isListening) {
      audio.stopMicMeter();
    }
  }, [audio.stopMicMeter, meetingActive, speech.isListening]);

  const stopMicTest = useCallback(() => {
    setTestingMic(false);
    audio.stopMicMeter();
  }, [audio.stopMicMeter]);

  const handleToggleMicTest = async () => {
    audio.clearMicError();
    if (testingMic) {
      stopMicTest();
      return;
    }
    setMicPeakDetected(false);
    const ok = await audio.startMicMeter();
    if (ok) {
      setTestingMic(true);
      void audio.refreshDevices();
    }
  };

  const handleTestSpeaker = async () => {
    const ok = await audio.playTestChime();
    setSpeakerTestStatus(ok ? 'ok' : 'failed');
  };

  // Reset targetSpeaker if targeted agent is disconnected or removed
  useEffect(() => {
    if (targetSpeaker === 'all' || targetSpeaker === 'manager') return;
    const stillActive =
      selectedAgentIds.includes(targetSpeaker) && !disconnectedAgentIds.includes(targetSpeaker);
    if (!stillActive) setTargetSpeaker('all');
  }, [disconnectedAgentIds, selectedAgentIds, targetSpeaker]);

  // Cancel in-flight fetches and abort recognition on route unmount
  useEffect(() => {
    return () => {
      abortTurnRef.current += 1;
      if (activeFetchAbortRef.current) {
        try {
          activeFetchAbortRef.current.abort();
        } catch {
          // ignore
        }
        activeFetchAbortRef.current = null;
      }
      speechRef.current?.abortListening();
    };
  }, []);

  const handleToggleMic = async () => {
    if (speech.isListening) {
      speech.stopListening();
      audio.stopMicMeter();
      return;
    }
    // Unlock audio inside user gesture so subsequent AI TTS playback works on mobile/Safari
    void audio.unlockAudio();
    // Barge-in if an AI agent is speaking when owner turns on mic!
    if (audio.activeSpeakerId || inFlightRef.current) {
      handleInterrupt();
    }
    const ok = await speech.requestMicPermission();
    if (!ok) return;
    const started = speech.startListening();
    // Avoid dual getUserMedia + SpeechRecognition mic lock on Android/mobile browsers
    if (started && !isMobileBrowser) {
      void audio.startMicMeter();
    }
  };

  // Start meeting & trigger AI Team Manager welcome
  const handleStartMeeting = async () => {
    if (inFlightRef.current || meetingActiveRef.current) return;
    if (!canManage) {
      setErrorMsg('Only Owner, Admin, or Manager can start a meeting room.');
      return;
    }
    if (objective.trim().length < 3) {
      setErrorMsg('Enter a clear meeting objective (at least 3 characters).');
      return;
    }
    if (activeAgents.length === 0) {
      setErrorMsg('Select at least one AI agent to join the meeting.');
      return;
    }

    // Release any active pre-meeting mic test stream before joining (prevents Android dual-stream mic lock)
    stopMicTest();

    // Unlock audio immediately inside user click gesture
    void audio.unlockAudio();

    setErrorMsg(null);
    audio.clearPlaybackError();
    audio.clearMicError();
    const id = `mtg-${Date.now()}`;
    const startIso = new Date().toISOString();
    setMeetingId(id);
    setStartedAt(startIso);
    setMeetingActive(true);
    setTranscript([]);
    setDecisions([]);
    setActionItems([]);
    setSummary('');
    setMutedAgentIds([]);
    setDisconnectedAgentIds([]);
    setTargetSpeaker('all');
    setHandRaised(false);
    setConfirmEnd(false);
    lastSentRef.current = { text: '', at: 0 };

    // Save Firestore conversation stub if signed in (honest, non-blocking)
    void saveVoiceConversationDoc({
      id,
      workspaceId: workspace.id,
      mode: 'team_meeting',
      title: title.trim() || objective.trim(),
      language,
      status: 'active',
      turnCount: 0,
    }).catch(() => undefined);

    inFlightRef.current = true;
    setBusy(true);
    const gen = (abortTurnRef.current += 1);
    const controller = new AbortController();
    activeFetchAbortRef.current = controller;
    setThinkingSpeakerId('manager');

    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch('/api/voice/meeting-turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        signal: controller.signal,
        body: JSON.stringify({
          workspaceId: workspace.id,
          turnKind: 'manager_intro',
          objective: objective.trim(),
          language,
          turnIndex: 1,
          maxTurns: 14,
          participants: activeAgents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
          transcript: [],
          workspaceContext: buildWorkspaceContext(),
        }),
      });
      setThinkingSpeakerId(null);
      if (abortTurnRef.current !== gen) return;
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          formatFriendlyMeetingError(
            data?.error ||
              'Could not start AI Team Manager greeting. You can still speak or type below, or leave and retry.'
          )
        );
        return;
      }
      const welcomeTurn: MeetingCaptionItem = {
        id: `mt-${Date.now()}-welcome`,
        speakerType: 'manager',
        speakerName: 'AI Team Manager',
        agentRole: 'Meeting Coordinator',
        text: data.replyText,
        language,
        voiceName: 'Kore',
        timestamp: new Date().toISOString(),
      };
      setTranscript([welcomeTurn]);
      void saveMeetingToServer({ id, status: 'live' }, [welcomeTurn]);
      await speakAgentTurn({
        turnId: welcomeTurn.id,
        speakerId: 'manager',
        speakerName: 'AI Team Manager',
        isManager: true,
        text: welcomeTurn.text,
        voiceName: 'Kore',
        gen,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setThinkingSpeakerId(null);
      setErrorMsg(formatFriendlyMeetingError(err instanceof Error ? err.message : 'Unable to reach meeting server.'));
    } finally {
      if (activeFetchAbortRef.current === controller) {
        activeFetchAbortRef.current = null;
      }
      if (abortTurnRef.current === gen) {
        setBusy(false);
        inFlightRef.current = false;
      }
    }
  };

  // Extract decisions, summary, and tasks from live or completed transcript
  const handleExtractIntelligence = async () => {
    if (transcript.length === 0) {
      onNotify('warning', 'Hold a conversation first before extracting decisions and tasks.');
      return;
    }
    setExtracting(true);
    setErrorMsg(null);
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch('/api/meeting/extract-intelligence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId: workspace.id,
          objective: objective.trim() || title.trim() || 'Team meeting',
          language,
          transcript: transcript.map((t) => ({
            speakerType: t.speakerType,
            speakerName: t.speakerName,
            agentRole: t.agentRole,
            text: t.text,
          })),
          workspaceContext: buildWorkspaceContext(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not extract meeting intelligence.');
        return;
      }
      if (data.summary) setSummary(String(data.summary));
      if (Array.isArray(data.decisions)) setDecisions(data.decisions as MeetingDecisionItem[]);
      if (Array.isArray(data.actionItems)) setActionItems(data.actionItems as MeetingActionItem[]);
      setSideTab('manager');
      onNotify('success', 'Extracted summary, decisions, and action items from the real transcript.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleCreateSingleTask = (item: MeetingActionItem, targetList: 'live' | 'history') => {
    const matchedAgent = item.assigneeRole
      ? agents.find((a) => a.role.toLowerCase().includes(item.assigneeRole!.toLowerCase()))
      : activeAgents[0] || agents[0];
    onCreateTask({
      title: item.title,
      description: `${item.description}\n\n(Created from Meeting: ${
        targetList === 'history' && viewingHistory ? viewingHistory.title : title || objective
      })`,
      priority: item.priority,
      assigneeType: matchedAgent ? 'agent' : 'human',
      assigneeId: matchedAgent?.id || user?.id || 'owner',
      assigneeName: matchedAgent?.name || user?.name || 'Owner',
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      demoCreditsEstimated: 5,
      requiresHumanApproval: true,
    });
    if (targetList === 'live') {
      setActionItems((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, createdInWorkspace: true } : a))
      );
    } else if (viewingHistory) {
      const updated: MeetingRoomRecord = {
        ...viewingHistory,
        actionItems: viewingHistory.actionItems.map((a) =>
          a.id === item.id ? { ...a, createdInWorkspace: true } : a
        ),
      };
      setViewingHistory(updated);
      setHistory((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    }
    onNotify('success', `Task "${item.title}" added to Workspace Task Manager.`);
  };

  // End meeting -> extract summary & decisions -> persist to server & Firestore
  const handleEndMeeting = async () => {
    if (!meetingId) {
      setMeetingActive(false);
      setConfirmEnd(false);
      return;
    }
    setEnding(true);
    handleInterrupt();
    speech.abortListening();
    audio.stopMicMeter();
    audio.stopCamera();
    audio.stopScreenShare();

    let finalSummary = summary;
    let finalDecisions = decisions;
    let finalItems = actionItems;
    let savedOk = false;

    try {
      if (transcript.length >= 2) {
        try {
          const hdrs = await getAuthHeaders();
          const res = await fetch('/api/meeting/extract-intelligence', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            body: JSON.stringify({
              workspaceId: workspace.id,
              objective: objective.trim() || title.trim() || 'Team meeting',
              language,
              transcript: transcript.map((t) => ({
                speakerType: t.speakerType,
                speakerName: t.speakerName,
                agentRole: t.agentRole,
                text: t.text,
              })),
              workspaceContext: buildWorkspaceContext(),
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.summary) finalSummary = String(data.summary);
            if (Array.isArray(data.decisions)) finalDecisions = data.decisions as MeetingDecisionItem[];
            if (Array.isArray(data.actionItems)) finalItems = data.actionItems as MeetingActionItem[];
          }
        } catch {
          // save transcript even if summary extraction fails
        }
      }

      setSummary(finalSummary);
      setDecisions(finalDecisions);
      setActionItems(finalItems);

      try {
        savedOk = await saveMeetingToServer(
          {
            id: meetingId,
            status: 'completed',
            summary: finalSummary,
            decisions: finalDecisions,
            actionItems: finalItems,
          },
          transcript
        );
      } catch {
        savedOk = false;
      }

      void saveVoiceMeetingDoc({
        id: meetingId,
        conversationId: meetingId,
        workspaceId: workspace.id,
        objective: objective.trim() || title.trim() || 'AI Team Meeting',
        language,
        participantAgentIds: selectedAgentIds,
        summary: finalSummary || 'Meeting ended without summary.',
        status: 'completed',
        turnCount: Math.min(10, transcript.filter((t) => t.speakerType !== 'system').length),
        totalEstimatedTokens: 0,
      }).catch(() => undefined);
    } finally {
      setEnding(false);
      setMeetingActive(false);
      setConfirmEnd(false);
      setTargetSpeaker('all');
      setHandRaised(false);
      setThinkingSpeakerId(null);
      setRespondingSpeakerId(null);
      setBusy(false);
      setErrorMsg(null);
      audio.clearPlaybackError();
      inFlightRef.current = false;
      lastSentRef.current = { text: '', at: 0 };
      if (savedOk) {
        onNotify('success', 'Meeting ended and transcript saved to workspace history.');
      } else {
        onNotify('warning', 'Meeting ended. Could not persist transcript to server history.');
      }
      void loadHistory();
    }
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/meeting/history/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspace.id)}`,
        { method: 'DELETE', headers: hdrs }
      );
      if (res.ok) {
        setHistory((prev) => prev.filter((m) => m.id !== id));
        if (viewingHistory?.id === id) setViewingHistory(null);
        setConfirmDeleteId(null);
        onNotify('info', 'Meeting record deleted.');
      }
    } catch {
      onNotify('warning', 'Could not delete meeting record.');
    }
  };

  const handleSaveSummaryToMemory = async (
    targetAgentIds: string[],
    summaryText: string,
    meetingLabel: string
  ) => {
    const clean = summaryText.trim().slice(0, 560);
    if (!clean || targetAgentIds.length === 0) {
      onNotify('warning', 'Generate a meeting summary first before saving to agent memory.');
      return;
    }
    setSavingMemory(true);
    try {
      const hdrs = await getAuthHeaders();
      let savedCount = 0;
      for (const agId of targetAgentIds) {
        const res = await fetch(`/api/agents/${encodeURIComponent(agId)}/memory`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          body: JSON.stringify({
            workspaceId: workspace.id,
            category: 'meeting_summary',
            content: `[${meetingLabel.slice(0, 60)}] ${clean}`.slice(0, 600),
          }),
        });
        if (res.ok) savedCount += 1;
      }
      if (savedCount > 0) {
        onNotify('success', `Saved meeting summary to ${savedCount} agent memory profile(s).`);
      } else {
        onNotify('warning', 'Could not save meeting summary (check permissions or 30-entry memory cap).');
      }
    } catch {
      onNotify('warning', 'Server unreachable while saving meeting summary to memory.');
    } finally {
      setSavingMemory(false);
    }
  };

  const getAvatarState = (id: string): MeetingAvatarState => {
    if (disconnectedAgentIds.includes(id)) return 'disconnected';
    if (mutedAgentIds.includes(id)) return 'muted';
    if (audio.activeSpeakerId === id) return 'speaking';
    if (respondingSpeakerId === id) return 'responding';
    if (thinkingSpeakerId === id) return 'thinking';
    if (speech.isListening) return 'listening';
    return 'idle';
  };

  const latestCaption = useMemo(() => {
    if (speech.isListening && speech.interimTranscript) {
      return {
        speakerName: `${user?.name || 'You'} (listening...)`,
        role: actorRole,
        text: speech.interimTranscript,
        isUser: true,
        engine: null as MeetingAudioEngine | null,
      };
    }
    const activeTurn = [...transcript].reverse().find((t) => t.speakerType !== 'system');
    if (!activeTurn) return null;
    return {
      speakerName: activeTurn.speakerName,
      role: activeTurn.agentRole || (activeTurn.speakerType === 'user' ? actorRole : 'Participant'),
      text: activeTurn.text,
      isUser: activeTurn.speakerType === 'user',
      engine: activeTurn.audioEngine || null,
    };
  }, [actorRole, speech.interimTranscript, speech.isListening, transcript, user?.name]);

  // -------------------------------------------------------------------------
  // PRE-MEETING LOBBY
  // -------------------------------------------------------------------------
  if (!meetingActive) {
    const micPermLabel =
      speech.permissionState === 'granted'
        ? 'Allowed'
        : speech.permissionState === 'blocked'
        ? 'Blocked in browser'
        : speech.permissionState === 'denied'
        ? 'Denied'
        : speech.permissionState === 'unavailable'
        ? 'No microphone detected'
        : speech.permissionState === 'unsupported'
        ? 'Speech recognition unsupported'
        : speech.permissionState === 'insecure_context'
        ? 'Requires HTTPS'
        : 'Not checked yet';

    const joinDisabled =
      !canManage || busy || objective.trim().length < 3 || selectedAgentIds.length === 0;

    return (
      <div className="space-y-6 pb-8">
        {/* Clean Pre-Meeting Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 dark:border-[#1E2942] pb-4">
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              AI Team Meeting
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Meet with your AI Manager and selected team using voice or text. Only text transcripts and decisions are saved.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Voice: Gemini TTS ({statusInfo?.ttsModel || 'gemini-3.8-flash-lite-tts'}) with Browser Speech fallback · Multi-human remote video requires WebRTC signaling infrastructure.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowRoastPanel((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-gradient-to-r from-orange-500 to-rose-600 hover:from-orange-400 hover:to-rose-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-orange-950/25 whitespace-nowrap cursor-pointer"
            >
              <span aria-hidden="true">🔥</span>
              {showRoastPanel ? 'Hide Roast Mode' : 'Roast My Business Idea'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('voice-command')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#0D1426] hover:bg-slate-50 dark:hover:bg-[#17223B] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <Mic className="h-4 w-4" />
              Voice Command
            </button>
          </div>
        </div>

        {showRoastPanel && (
          <BusinessRoastPanel
            workspaceId={workspace.id}
            agentNames={agents.map((a) => a.name)}
            getAuthHeaders={getAuthHeaders}
            onClose={() => setShowRoastPanel(false)}
            onCreateFixTask={(fix) => {
              const matched = agents.find((a) => a.name === fix.ownerAgent) || agents[0];
              onCreateTask({
                title: fix.title,
                description: fix.detail,
                assigneeType: matched ? 'agent' : 'human',
                assigneeId: matched?.id || user?.id || 'mem-1',
                assigneeName: matched?.name || user?.name || 'Owner',
                priority: 'High',
                dueDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
                demoCreditsEstimated: 5,
                requiresHumanApproval: false,
              });
              onNotify('success', `Added "${fix.title}" to your Task Manager.`);
            }}
          />
        )}

        {!canManage && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            Your workspace role is <strong>{actorRole}</strong>. Only Owner, Admin, or Manager can start, end, or delete meetings.
          </div>
        )}

        {(errorMsg || speech.error || audio.micError || audio.playbackError) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-900 dark:text-rose-200 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg || speech.error || audio.micError || audio.playbackError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                speech.clearError();
                audio.clearMicError();
                audio.clearPlaybackError();
              }}
              aria-label="Dismiss alert"
              className="p-1 text-rose-700 dark:text-rose-300 hover:opacity-80 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Pre-Meeting Flow */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-5">
            {/* Step 1: Meeting Topic & Optional Settings */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0D1426] p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  1. What do you want to discuss?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Give your AI team a short goal so they can prepare and stay focused.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="mtg-obj" className="sr-only">
                    Meeting objective
                  </label>
                  <textarea
                    id="mtg-obj"
                    rows={2}
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    placeholder="e.g. Plan our product launch tasks for next week"
                    className="w-full rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-3.5 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <label htmlFor="mtg-lang-quick" className="font-medium whitespace-nowrap">
                      Language
                    </label>
                    <select
                      id="mtg-lang-quick"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as VoiceLanguageCode)}
                      className="min-h-[40px] rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    >
                      {LANGUAGE_OPTIONS.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSetupOptions((v) => !v)}
                    className="inline-flex items-center gap-1 min-h-[40px] px-2.5 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    {showSetupOptions ? (
                      <>
                        Hide details <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Title, agenda &amp; voice <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>

                {showSetupOptions && (
                  <div className="pt-3 border-t border-slate-200 dark:border-[#1E2942] space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="mtg-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Meeting Title (optional)
                        </label>
                        <input
                          id="mtg-title"
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="e.g. Weekly Team Sync"
                          className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-3 py-2 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label htmlFor="mtg-tts" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Voice Engine
                        </label>
                        <select
                          id="mtg-tts"
                          value={preferEngine}
                          onChange={(e) =>
                            setPreferEngine(e.target.value === 'browser_tts' ? 'browser_tts' : 'gemini_tts')
                          }
                          className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-2.5 py-2 text-sm text-slate-900 dark:text-white"
                        >
                          <option value="gemini_tts">Gemini TTS</option>
                          <option value="browser_tts">Browser Speech</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                        <ListChecks className="h-3.5 w-3.5" />
                        Agenda Items
                      </div>
                      <div className="space-y-1.5">
                        {agenda.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
                          >
                            <span>{item.title}</span>
                            <button
                              type="button"
                              onClick={() => setAgenda((prev) => prev.filter((a) => a.id !== item.id))}
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                              aria-label="Remove agenda item"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={agendaInput}
                          onChange={(e) => setAgendaInput(e.target.value)}
                          placeholder="Add agenda item..."
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && agendaInput.trim()) {
                              e.preventDefault();
                              setAgenda((prev) => [
                                ...prev,
                                { id: `ag-${Date.now()}`, title: agendaInput.trim(), completed: false },
                              ]);
                              setAgendaInput('');
                            }
                          }}
                          className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!agendaInput.trim()) return;
                            setAgenda((prev) => [
                              ...prev,
                              { id: `ag-${Date.now()}`, title: agendaInput.trim(), completed: false },
                            ]);
                            setAgendaInput('');
                          }}
                          className="min-h-[42px] rounded-xl border border-slate-300 dark:border-[#23314F] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#17223B] whitespace-nowrap cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Step 2: AI Manager & AI Team Selection */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0D1426] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    2. Your AI Team ({selectedAgentIds.length}/{maxParticipants})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    AI Team Manager leads automatically. Tap any team member to include or remove them.
                  </p>
                </div>
              </div>

              {agents.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#23314F] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No AI agents in this workspace yet.{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('team-builder')}
                    className="font-semibold text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    Build your AI Team
                  </button>{' '}
                  first.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {/* Lead Manager Preview */}
                  <MeetingAvatar
                    agentKey="manager"
                    name="AI Team Manager"
                    role="Meeting Coordinator"
                    isManager
                    voiceName="Kore"
                    state="idle"
                    compact
                    previewBadge="Always joins"
                  />

                  {agents.map((ag) => {
                    const selected = selectedAgentIds.includes(ag.id);
                    const toggle = () => {
                      setSelectedAgentIds((prev) => {
                        if (prev.includes(ag.id)) return prev.filter((id) => id !== ag.id);
                        if (prev.length >= maxParticipants) {
                          onNotify('warning', `Max ${maxParticipants} AI agents per meeting.`);
                          return prev;
                        }
                        return [...prev, ag.id];
                      });
                    };
                    const idt = getAgentIdentity(ag);
                    return (
                      <MeetingAvatar
                        key={ag.id}
                        agentKey={ag.id}
                        name={idt.displayName}
                        role={idt.roleTitle}
                        personalityLabel={idt.personalityLabel}
                        voiceName={idt.voiceName}
                        avatarConfig={idt.avatarConfig}
                        state={selected ? 'idle' : 'muted'}
                        isSelectedTarget={selected}
                        previewBadge={selected ? 'Joined' : 'Tap to add'}
                        compact
                        onClick={toggle}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* Step 3: Microphone Permission & Test + Speaker Test */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0D1426] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    3. Test Microphone &amp; Audio
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Optional — you can also type messages inside the meeting if you have no mic.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Mic permission: <strong>{micPermLabel}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleToggleMicTest()}
                  className={`inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap cursor-pointer ${
                    testingMic
                      ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
                      : 'border border-slate-300 dark:border-[#23314F] bg-slate-50 dark:bg-[#090E1C] hover:bg-slate-100 dark:hover:bg-[#17223B] text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {testingMic ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
                  {testingMic ? 'Stop Mic Test' : 'Test Microphone'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleTestSpeaker()}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#23314F] bg-slate-50 dark:bg-[#090E1C] hover:bg-slate-100 dark:hover:bg-[#17223B] px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Volume2 className="h-4 w-4" />
                  Test Speaker
                </button>

                {speakerTestStatus === 'ok' && (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Test chime played
                  </span>
                )}
              </div>

              {testingMic && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {micPeakDetected
                        ? 'Microphone input detected — you are ready.'
                        : 'Speak a few words to check your microphone level.'}
                    </span>
                    <span className="font-mono tabular-nums">{Math.round(audio.micLevel * 100)}%</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-75 ${
                        micPeakDetected ? 'bg-emerald-500' : 'bg-cyan-500'
                      }`}
                      style={{ width: `${Math.max(2, Math.round(audio.micLevel * 100))}%` }}
                    />
                  </div>
                </div>
              )}

              {(speech.permissionState === 'blocked' || speech.permissionState === 'denied') && (
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  On Android Chrome: tap the lock or tune icon in the address bar → Permissions → Microphone → Allow, then reload. You can still join and type to your AI team.
                </p>
              )}
            </section>

            {/* Primary Single Join CTA */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                disabled={joinDisabled}
                onClick={() => void handleStartMeeting()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-8 py-3 text-base font-semibold text-white shadow-lg shadow-violet-900/30 whitespace-nowrap cursor-pointer"
              >
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Video className="h-5 w-5" />}
                Join Meeting
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {objective.trim().length < 3
                  ? 'Enter a short discussion topic above to join.'
                  : selectedAgentIds.length === 0
                  ? 'Select at least one AI team member to join.'
                  : `${selectedAgentIds.length + 1} AI participants ready (including AI Team Manager).`}
              </span>
            </div>
          </div>

          {/* Right Column: Saved Meetings */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0D1426] p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                Saved Meetings ({history.length})
              </h2>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  Past meetings appear here with transcripts, decisions, and tasks.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2942] max-h-[540px] overflow-y-auto pr-1">
                  {history.map((m) => (
                    <div key={m.id} className="py-3.5 first:pt-1 last:pb-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {m.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {new Date(m.startedAt).toLocaleDateString()} · {m.turnCount} turns · {m.status}
                          </div>
                        </div>
                      </div>
                      {m.summary && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{m.summary}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setViewingHistory(m)}
                          className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                        >
                          View Transcript
                        </button>
                        {canManage && (
                          confirmDeleteId === m.id ? (
                            <span className="ml-auto inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleDeleteHistory(m.id)}
                                className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-xs text-slate-500 hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(m.id)}
                              className="ml-auto p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                              aria-label={`Delete ${m.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>


        {/* Saved Meeting Detail Modal */}
        {viewingHistory && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-3xl max-h-[85vh] overflow-hidden rounded-2xl border border-slate-700 bg-[#0D1426] text-white flex flex-col shadow-2xl">
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold truncate">{viewingHistory.title}</h3>
                  <p className="text-xs text-slate-400 truncate">{viewingHistory.objective}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingHistory(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {viewingHistory.summary && (
                  <div className="rounded-xl bg-violet-950/40 border border-violet-700/40 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-violet-300">Executive Summary</div>
                      {canManage && viewingHistory.participantAgentIds.length > 0 && (
                        <button
                          type="button"
                          disabled={savingMemory}
                          onClick={() =>
                            void handleSaveSummaryToMemory(
                              viewingHistory.participantAgentIds,
                              viewingHistory.summary,
                              viewingHistory.title
                            )
                          }
                          className="rounded-lg bg-violet-600/80 hover:bg-violet-500 disabled:opacity-50 px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer"
                        >
                          {savingMemory ? 'Saving…' : 'Save to Agent Memory'}
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-slate-200 leading-relaxed">{viewingHistory.summary}</p>
                    <div className="pt-2 border-t border-violet-700/30">
                      <ViralShareCardButton
                        compact
                        payload={{
                          kind: 'meeting',
                          title: viewingHistory.title,
                          subtitle: viewingHistory.objective,
                          summary: viewingHistory.summary,
                          highlights: viewingHistory.decisions.slice(0, 3).map((d) => d.text),
                          agentNames: agents.map((a) => a.name),
                        }}
                      />
                    </div>
                  </div>
                )}
                {viewingHistory.decisions.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-emerald-300">Key Decisions</div>
                    {viewingHistory.decisions.map((d) => (
                      <div key={d.id} className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 text-xs text-slate-200">
                        • {d.text}{d.owner ? ` (${d.owner})` : ''}
                      </div>
                    ))}
                  </div>
                )}
                {viewingHistory.actionItems.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-amber-300">Action Items</div>
                    {viewingHistory.actionItems.map((it) => (
                      <div key={it.id} className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white">{it.title}</div>
                          <div className="text-[11px] text-slate-400">{it.description}</div>
                        </div>
                        <button
                          type="button"
                          disabled={it.createdInWorkspace}
                          onClick={() => handleCreateSingleTask(it, 'history')}
                          className="shrink-0 rounded-lg bg-violet-600 disabled:bg-emerald-700/50 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          {it.createdInWorkspace ? 'Created' : 'Create Task'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300">Transcript ({viewingHistory.transcript.length})</div>
                  {viewingHistory.transcript.map((t) => (
                    <div key={t.id} className="rounded-lg bg-slate-900/60 border border-slate-800/80 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2 text-slate-400 mb-0.5">
                        <span className="font-semibold text-white">{t.speakerName}</span>
                        <span>{formatShortTime(t.timestamp)}</span>
                      </div>
                      <p className="text-slate-200 whitespace-pre-wrap">{t.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // LIVE VIRTUAL MEETING STAGE
  // -------------------------------------------------------------------------
  const sidePanelContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-1 p-2 border-b border-slate-800 overflow-x-auto">
        {(
          [
            ['transcript', 'Transcript', MessageSquare],
            ['agenda', 'Agenda', ListChecks],
            ['participants', 'People', Users],
            ['chat', 'Chat', Send],
            ['manager', 'Manager', ClipboardList],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSideTab(id)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              sideTab === id
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Icon className="h-3 w-3" />
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {sideTab === 'transcript' && (
          <>
            {transcript.length === 0 ? (
              <p className="text-slate-400 text-center py-8">Waiting for the meeting to begin...</p>
            ) : (
              transcript.map((t) => (
                <div
                  key={t.id}
                  className={`rounded-xl border p-3 space-y-1 ${
                    t.speakerType === 'user'
                      ? 'border-cyan-500/30 bg-cyan-950/30'
                      : t.speakerType === 'manager'
                      ? 'border-violet-500/35 bg-violet-950/35'
                      : 'border-slate-800 bg-slate-900/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-white truncate">
                      {t.speakerName}
                      {t.agentRole ? ` · ${t.agentRole}` : ''}
                    </span>
                    <span className="text-slate-400 shrink-0">{formatShortTime(t.timestamp)}</span>
                  </div>
                  <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">{t.text}</p>
                  {t.audioEngine && (
                    <div className="text-[10px] text-slate-400">
                      Audio: {t.audioEngine === 'gemini_tts' ? `Gemini TTS (${t.voiceName || 'AI'})` : t.audioEngine === 'browser_tts' ? 'Browser Speech' : 'Text only'}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </>
        )}

        {sideTab === 'agenda' && (
          <div className="space-y-2.5">
            {agenda.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  setAgenda((prev) =>
                    prev.map((a) => (a.id === item.id ? { ...a, completed: !a.completed } : a))
                  )
                }
                className={`w-full flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left cursor-pointer ${
                  item.completed
                    ? 'border-emerald-700/50 bg-emerald-950/30 text-emerald-200 line-through'
                    : 'border-slate-800 bg-slate-900/70 text-slate-200'
                }`}
              >
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${item.completed ? 'text-emerald-400' : 'text-slate-600'}`}
                />
                <span>{item.title}</span>
              </button>
            ))}
            <div className="flex gap-1.5 pt-2">
              <input
                type="text"
                value={liveAgendaInput}
                onChange={(e) => setLiveAgendaInput(e.target.value)}
                placeholder="Add agenda item..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!liveAgendaInput.trim()) return;
                  setAgenda((prev) => [
                    ...prev,
                    { id: `ag-${Date.now()}`, title: liveAgendaInput.trim(), completed: false },
                  ]);
                  setLiveAgendaInput('');
                }}
                className="rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {sideTab === 'participants' && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 flex items-center justify-between">
              <div>
                <div className="font-semibold text-white">{user?.name || user?.email} (You)</div>
                <div className="text-[10px] text-slate-400">{actorRole} · Human Host</div>
              </div>
              <span className="text-[10px] text-emerald-400 font-semibold">Live</span>
            </div>
            <div className="rounded-xl border border-violet-700/40 bg-violet-950/30 px-3 py-2.5 flex items-center justify-between">
              <div>
                <div className="font-semibold text-white">AI Team Manager</div>
                <div className="text-[10px] text-violet-300">Coordinator · Voice: Kore</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setMutedAgentIds((prev) =>
                    prev.includes('manager') ? prev.filter((x) => x !== 'manager') : [...prev, 'manager']
                  )
                }
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Toggle AI Team Manager mute"
              >
                {mutedAgentIds.includes('manager') ? <VolumeX className="h-3.5 w-3.5 text-amber-400" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            </div>
            {activeAgents.map((ag) => {
              const isMuted = mutedAgentIds.includes(ag.id);
              const isDisc = disconnectedAgentIds.includes(ag.id);
              const idt = getAgentIdentity(ag);
              return (
                <div
                  key={ag.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{idt.displayName}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {idt.roleTitle} · {idt.personalityLabel} · {idt.voiceName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setMutedAgentIds((prev) =>
                          prev.includes(ag.id) ? prev.filter((x) => x !== ag.id) : [...prev, ag.id]
                        )
                      }
                      className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      aria-label={`Mute ${ag.name}`}
                    >
                      {isMuted ? <VolumeX className="h-3.5 w-3.5 text-amber-400" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDisconnectedAgentIds((prev) =>
                          prev.includes(ag.id) ? prev.filter((x) => x !== ag.id) : [...prev, ag.id]
                        )
                      }
                      className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                      aria-label={`Disconnect ${ag.name}`}
                    >
                      {isDisc ? <Wifi className="h-3.5 w-3.5 text-emerald-400" /> : <WifiOff className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
            {uninvitedAgents.length > 0 && selectedAgentIds.length < maxParticipants && (
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-violet-500/60 py-2 text-xs font-semibold text-violet-300 hover:bg-violet-950/30 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Invite AI Agent
              </button>
            )}
          </div>
        )}

        {sideTab === 'chat' && (
          <div className="flex flex-col h-full gap-3">
            <div className="flex-1 space-y-2 overflow-y-auto">
              <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2.5 text-[11px] text-slate-400">
                Addressing:{' '}
                <strong className="text-violet-300">
                  {targetSpeaker === 'all'
                    ? 'All AI Team (Manager routes)'
                    : targetSpeaker === 'manager'
                    ? 'AI Team Manager'
                    : activeAgents.find((a) => a.id === targetSpeaker)?.name || 'Agent'}
                </strong>
              </div>
              {transcript.slice(-10).map((t) => (
                <div key={t.id} className="rounded-lg bg-slate-900/60 px-2.5 py-2">
                  <div className="font-semibold text-white text-[11px]">{t.speakerName}</div>
                  <div className="text-slate-300">{t.text}</div>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                void sendOwnerMessage(chatInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type message or question..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={busy || !chatInput.trim()}
                className="rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-2 text-white cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        )}

        {sideTab === 'manager' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <button
                type="button"
                disabled={extracting || transcript.length === 0}
                onClick={() => void handleExtractIntelligence()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                {extracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Extract Summary, Decisions &amp; Tasks
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendOwnerMessage('Please summarize our discussion so far and recommend the best next step.')}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Ask Manager to Recap
              </button>
            </div>

            {summary && (
              <div className="rounded-xl border border-violet-700/40 bg-violet-950/35 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-violet-300">Summary</div>
                  {canManage && selectedAgentIds.length > 0 && (
                    <button
                      type="button"
                      disabled={savingMemory}
                      onClick={() =>
                        void handleSaveSummaryToMemory(
                          selectedAgentIds,
                          summary,
                          title.trim() || objective.trim() || 'Team Meeting'
                        )
                      }
                      className="rounded-lg bg-violet-600/80 hover:bg-violet-500 disabled:opacity-50 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                    >
                      {savingMemory ? 'Saving…' : 'Save to Memory'}
                    </button>
                  )}
                </div>
                <p className="text-slate-200 leading-relaxed">{summary}</p>
                <div className="pt-2 border-t border-violet-700/30">
                  <ViralShareCardButton
                    compact
                    payload={{
                      kind: 'meeting',
                      title: title.trim() || objective.trim() || 'AI Team Meeting Summary',
                      subtitle: objective.trim(),
                      summary,
                      highlights: decisions.slice(0, 3).map((d) => d.text),
                      agentNames: agents.map((a) => a.name),
                    }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-emerald-300">
                Decisions ({decisions.length})
              </div>
              {decisions.length === 0 ? (
                <p className="text-slate-500">No decisions extracted yet.</p>
              ) : (
                decisions.map((d) => (
                  <div key={d.id} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-slate-200">
                    • {d.text}{d.owner ? ` (${d.owner})` : ''}
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-amber-300">
                Action Items ({actionItems.length})
              </div>
              {actionItems.length === 0 ? (
                <p className="text-slate-500">Extract from transcript to create real workspace tasks.</p>
              ) : (
                actionItems.map((it) => (
                  <div key={it.id} className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                    <div className="font-semibold text-white">{it.title}</div>
                    <p className="text-[11px] text-slate-400">{it.description}</p>
                    <button
                      type="button"
                      disabled={it.createdInWorkspace}
                      onClick={() => handleCreateSingleTask(it, 'live')}
                      className="rounded-lg bg-violet-600 disabled:bg-emerald-700/60 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      {it.createdInWorkspace ? 'Added to Task Manager' : 'Create Task in Workspace'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const activeSpeakerLabel = (() => {
    if (ending) return { text: 'Saving summary and leaving meeting…', tone: 'neutral' as const };
    if (audio.activeSpeakerId) {
      const name =
        audio.activeSpeakerId === 'manager'
          ? 'AI Team Manager'
          : activeAgents.find((a) => a.id === audio.activeSpeakerId)
          ? getAgentIdentity(activeAgents.find((a) => a.id === audio.activeSpeakerId)!).displayName
          : 'AI Agent';
      return { text: `${name} is speaking`, tone: 'speaking' as const };
    }
    if (respondingSpeakerId) {
      const name =
        respondingSpeakerId === 'manager'
          ? 'AI Team Manager'
          : activeAgents.find((a) => a.id === respondingSpeakerId)
          ? getAgentIdentity(activeAgents.find((a) => a.id === respondingSpeakerId)!).displayName
          : 'AI Agent';
      return { text: `${name} is preparing voice reply…`, tone: 'responding' as const };
    }
    if (thinkingSpeakerId) {
      const name =
        thinkingSpeakerId === 'manager'
          ? 'AI Team Manager'
          : activeAgents.find((a) => a.id === thinkingSpeakerId)
          ? getAgentIdentity(activeAgents.find((a) => a.id === thinkingSpeakerId)!).displayName
          : 'AI Agent';
      return { text: `${name} is thinking…`, tone: 'thinking' as const };
    }
    if (speech.isListening) return { text: 'Listening to you…', tone: 'listening' as const };
    if (speakerOutputMuted) return { text: 'AI audio is muted — text replies only', tone: 'muted' as const };
    return { text: 'Ready — tap Mic ON or type a message below', tone: 'neutral' as const };
  })();

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#060A14] text-white overflow-hidden shadow-2xl flex flex-col min-h-[78vh] max-w-full">
      {/* Top Studio Header */}
      <div className="px-3 sm:px-5 py-3 border-b border-slate-800/90 bg-[#0A1020] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base font-bold truncate">
              {title.trim() || objective.trim() || 'AI Team Meeting'}
            </h1>
            <span className="font-mono tabular-nums text-xs text-slate-400 shrink-0">
              {formatDuration(elapsedSec)}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 truncate max-w-xl">{objective}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs">
          <span
            className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${
              speech.isOnline ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {speech.isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{speech.isOnline ? 'Online' : 'Offline'}</span>
          </span>
          <span className="hidden md:inline text-slate-500">·</span>
          <span className="hidden md:inline text-slate-300 whitespace-nowrap">
            {audio.activeEngineUsed === 'gemini_tts' || preferEngine === 'gemini_tts'
              ? 'Gemini TTS'
              : 'Browser Speech'}
          </span>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen((v) => !v)}
            className="lg:hidden min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            Transcript
          </button>
        </div>
      </div>

      {/* Inline errors */}
      {(errorMsg || speech.error || audio.micError || audio.playbackError || audio.cameraError || audio.screenError) && (
        <div
          role="alert"
          className="px-4 py-2.5 bg-rose-950/70 border-b border-rose-800/70 text-xs sm:text-sm text-rose-100 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
            <span>
              {errorMsg ||
                speech.error ||
                audio.micError ||
                audio.playbackError ||
                audio.cameraError ||
                audio.screenError}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              speech.clearError();
              audio.clearMicError();
              audio.clearPlaybackError();
            }}
            aria-label="Dismiss error"
            className="p-1 text-rose-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Prominent Current Speaker & Activity Indicator */}
      <div
        className={`px-3 sm:px-5 py-2 border-b text-xs sm:text-sm flex items-center justify-between gap-3 ${
          activeSpeakerLabel.tone === 'speaking'
            ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
            : activeSpeakerLabel.tone === 'responding'
            ? 'bg-sky-950/50 border-sky-500/40 text-sky-200'
            : activeSpeakerLabel.tone === 'thinking'
            ? 'bg-violet-950/50 border-violet-500/40 text-violet-200'
            : activeSpeakerLabel.tone === 'listening'
            ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-200'
            : activeSpeakerLabel.tone === 'muted'
            ? 'bg-amber-950/40 border-amber-500/30 text-amber-200'
            : 'bg-[#080E1C] border-slate-800/80 text-slate-300'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 font-medium">
          {(activeSpeakerLabel.tone === 'speaking' ||
            activeSpeakerLabel.tone === 'responding' ||
            activeSpeakerLabel.tone === 'thinking' ||
            activeSpeakerLabel.tone === 'listening') && (
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                activeSpeakerLabel.tone === 'speaking'
                  ? 'bg-emerald-400 motion-safe:animate-pulse'
                  : activeSpeakerLabel.tone === 'responding'
                  ? 'bg-sky-300 motion-safe:animate-pulse'
                  : activeSpeakerLabel.tone === 'thinking'
                  ? 'bg-violet-300 motion-safe:animate-pulse'
                  : 'bg-cyan-300'
              }`}
            />
          )}
          <span className="truncate">{activeSpeakerLabel.text}</span>
        </div>

        {(audio.activeSpeakerId || busy) && (
          <button
            type="button"
            onClick={handleInterrupt}
            className="inline-flex items-center gap-1 min-h-[32px] rounded-lg bg-amber-600 hover:bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="h-3 w-3 fill-current" />
            Stop AI
          </button>
        )}
      </div>

      {/* Main Stage + Side Panel */}
      <div className="flex-1 flex min-h-0 relative">
        <div className="flex-1 flex flex-col p-3 sm:p-4 gap-3 min-w-0">
          {/* Screen Share Showcase */}
          {audio.screenSharing && (
            <div className="relative rounded-2xl border border-cyan-500/40 bg-black overflow-hidden aspect-video max-h-72">
              <video ref={screenVideoRef} autoPlay playsInline muted className="w-full h-full object-contain" />
              <span className="absolute top-2 left-2 rounded-md bg-cyan-700/90 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Sharing Your Screen
              </span>
            </div>
          )}

          {/* Avatar + Human Owner Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 flex-1 content-start">
            {/* Human Owner Tile */}
            <div
              className={`relative rounded-2xl border overflow-hidden flex flex-col justify-between bg-gradient-to-br from-slate-900 to-[#0B1120] min-h-[190px] ${
                handRaised
                  ? 'border-amber-400 ring-2 ring-amber-400/50'
                  : speech.isListening
                  ? 'border-cyan-400 shadow-[0_0_24px_-6px_rgba(34,211,238,0.6)]'
                  : 'border-slate-800'
              }`}
            >
              {audio.cameraOn ? (
                <video
                  ref={ownerVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute inset-0 w-full h-full object-cover scale-x-[-1]"
                />
              ) : (
                <div className="flex-1 flex items-center justify-center p-4">
                  <div className="h-20 w-20 rounded-full bg-gradient-to-br from-cyan-500 to-violet-600 flex items-center justify-center text-2xl font-bold text-white shadow-lg">
                    {(user?.name || user?.email || 'O').slice(0, 1).toUpperCase()}
                  </div>
                </div>
              )}

              <div className="relative z-10 flex items-center justify-between p-2.5">
                <span className="rounded-full bg-black/55 backdrop-blur px-2 py-0.5 text-[10px] font-semibold text-white">
                  {speech.isListening ? 'Speaking / Mic Live' : 'You · Host'}
                </span>
                {handRaised && (
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-black flex items-center gap-1">
                    <Hand className="h-3 w-3" /> Raised
                  </span>
                )}
              </div>

              <div className="relative z-10 px-3 pb-2.5 pt-6 bg-gradient-to-t from-black/80 to-transparent space-y-1.5">
                {/* Real Mic VU Meter */}
                {speech.isListening && (
                  <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-75"
                      style={{ width: `${Math.max(4, Math.round(audio.micLevel * 100))}%` }}
                    />
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{user?.name || 'Owner'}</div>
                    <div className="text-[10px] text-slate-300 truncate">{actorRole}</div>
                  </div>
                  {speech.isListening ? (
                    <Mic className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                  ) : (
                    <MicOff className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  )}
                </div>
              </div>
            </div>

            {/* AI Team Manager Avatar */}
            <MeetingAvatar
              agentKey="manager"
              name="AI Team Manager"
              role="Meeting Coordinator"
              isManager
              voiceName="Kore"
              state={getAvatarState('manager')}
              audioLevel={audio.activeSpeakerId === 'manager' ? audio.outputLevel : 0}
              audioEngine={audio.activeSpeakerId === 'manager' ? audio.activeEngineUsed : null}
              isSelectedTarget={targetSpeaker === 'manager'}
              onClick={() => setTargetSpeaker((prev) => (prev === 'manager' ? 'all' : 'manager'))}
            />

            {/* Invited AI Agent Avatars */}
            {activeAgents.map((ag) => {
              const idt = getAgentIdentity(ag);
              return (
                <MeetingAvatar
                  key={ag.id}
                  agentKey={ag.id}
                  name={idt.displayName}
                  role={idt.roleTitle}
                  personalityLabel={idt.personalityLabel}
                  voiceName={idt.voiceName}
                  avatarConfig={idt.avatarConfig}
                  state={getAvatarState(ag.id)}
                  audioLevel={audio.activeSpeakerId === ag.id ? audio.outputLevel : 0}
                  audioEngine={audio.activeSpeakerId === ag.id ? audio.activeEngineUsed : null}
                  isSelectedTarget={targetSpeaker === ag.id}
                  onClick={() => setTargetSpeaker((prev) => (prev === ag.id ? 'all' : ag.id))}
                />
              );
            })}
          </div>

          {/* Live Captions Bar */}
          <div className="rounded-xl border border-slate-800 bg-[#0A1020] px-4 py-3 min-h-[60px] flex items-center gap-3">
            <div className="min-w-0 flex-1">
              {latestCaption ? (
                <>
                  <div className="text-[11px] font-semibold text-violet-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{latestCaption.speakerName}</span>
                    <span className="text-slate-400 font-normal">· {latestCaption.role}</span>
                    {latestCaption.engine && (
                      <span className="text-slate-500 font-normal">
                        · {latestCaption.engine === 'gemini_tts' ? 'Gemini TTS' : latestCaption.engine === 'browser_tts' ? 'Browser Speech' : 'Text only'}
                      </span>
                    )}
                    {audio.queueLength > 0 && (
                      <span className="text-amber-300 font-normal">({audio.queueLength} queued)</span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed line-clamp-3">{latestCaption.text}</p>
                </>
              ) : (
                <p className="text-xs text-slate-400">
                  Live captions appear here as you and your AI team speak.
                </p>
              )}
            </div>
          </div>

          {/* Quick Inline Message Input (always usable even without mic!) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim()) return;
              void sendOwnerMessage(chatInput);
            }}
            className="flex flex-col sm:flex-row sm:items-center gap-2"
          >
            <select
              aria-label="Select speaker target"
              value={targetSpeaker}
              onChange={(e) => setTargetSpeaker(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-white sm:max-w-[155px]"
            >
              <option value="all">@All Team</option>
              <option value="manager">@AI Manager</option>
              {activeAgents.map((a) => (
                <option key={a.id} value={a.id}>@{a.name}</option>
              ))}
            </select>
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message or tap Mic below…"
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-400"
              />
              <button
                type="submit"
                disabled={busy || !chatInput.trim()}
                className="min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span>Send</span>
              </button>
            </div>
          </form>
        </div>

        {/* Desktop Right Dock */}
        <aside className="hidden lg:flex w-80 xl:w-96 border-l border-slate-800 bg-[#0A1020] flex-col">
          {sidePanelContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileDrawerOpen && (
          <div className="lg:hidden fixed inset-0 z-50 bg-black/70 flex justify-end">
            <div className="w-[88vw] max-w-sm h-full bg-[#0A1020] border-l border-slate-800 flex flex-col">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <span className="text-sm font-bold">Meeting Panel</span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{sidePanelContent}</div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Meeting Controls Bar */}
      <div className="px-3 sm:px-5 py-3 border-t border-slate-800 bg-[#0A1020] flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => void handleToggleMic()}
          className={`inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
            speech.isListening
              ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
              : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
        >
          {speech.isListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span>{speech.isListening ? 'Mic ON' : 'Mic OFF'}</span>
        </button>

        {(audio.activeSpeakerId || busy) && (
          <button
            type="button"
            onClick={handleInterrupt}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Stop AI
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (!speakerOutputMuted) audio.interrupt();
            setSpeakerOutputMuted((v) => !v);
          }}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
            speakerOutputMuted
              ? 'bg-amber-700 hover:bg-amber-600 text-white'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
          }`}
          aria-label="Toggle AI voice output"
        >
          {speakerOutputMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          <span>{speakerOutputMuted ? 'Audio Muted' : 'Mute AI'}</span>
        </button>

        <button
          type="button"
          onClick={() => void audio.toggleCamera()}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
            audio.cameraOn
              ? 'bg-violet-600 hover:bg-violet-500 text-white'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          }`}
          aria-label={audio.cameraOn ? 'Turn camera off' : 'Turn camera on'}
        >
          {audio.cameraOn ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
          <span className="hidden sm:inline">{audio.cameraOn ? 'Cam ON' : 'Cam OFF'}</span>
        </button>

        {audio.screenSupported && (
          <button
            type="button"
            onClick={() => void audio.toggleScreenShare()}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
              audio.screenSharing
                ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
            aria-label={audio.screenSharing ? 'Stop sharing screen' : 'Share screen'}
          >
            {audio.screenSharing ? <MonitorOff className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
            <span className="hidden sm:inline">{audio.screenSharing ? 'Stop Share' : 'Share'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setHandRaised((v) => !v)}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] rounded-xl px-3 py-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
            handRaised
              ? 'bg-amber-500 text-black'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          }`}
          aria-label="Raise hand"
        >
          <Hand className="h-4 w-4" />
        </button>

        {uninvitedAgents.length > 0 && selectedAgentIds.length < maxParticipants && (
          <button
            type="button"
            onClick={() => setShowInviteModal(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
            aria-label="Invite AI agent"
          >
            <UserPlus className="h-4 w-4" />
            <span className="hidden sm:inline">Invite AI</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowDeviceModal(true)}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
          aria-label="Audio & device settings"
        >
          <Settings2 className="h-4 w-4" />
          <span className="hidden sm:inline">Audio</span>
        </button>

        {confirmEnd ? (
          <div className="inline-flex items-center gap-1.5 sm:ml-2">
            <button
              type="button"
              disabled={ending}
              onClick={() => void handleEndMeeting()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
            >
              {ending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneOff className="h-4 w-4" />}
              {ending ? 'Saving…' : 'Confirm Leave'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmEnd(false)}
              className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2.5 text-xs sm:text-sm text-slate-200 whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmEnd(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white sm:ml-2 whitespace-nowrap cursor-pointer"
          >
            <PhoneOff className="h-4 w-4" />
            Leave Meeting
          </button>
        )}
      </div>

      {/* Invite AI Agent Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0D1426] p-5 space-y-3 text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Invite AI Agent</h3>
              <button type="button" onClick={() => setShowInviteModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {uninvitedAgents.map((ag) => (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => {
                    if (selectedAgentIds.length >= maxParticipants) return;
                    setSelectedAgentIds((prev) => [...prev, ag.id]);
                    setShowInviteModal(false);
                    onNotify('success', `${ag.name} joined the meeting room.`);
                  }}
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 hover:border-violet-500 px-3 py-2.5 text-left flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{ag.name}</div>
                    <div className="text-[11px] text-slate-400">{ag.role}</div>
                  </div>
                  <Plus className="h-4 w-4 text-violet-400" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Device & Audio Settings Modal */}
      {showDeviceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0D1426] p-5 space-y-4 text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Audio, Language &amp; Devices</h3>
              <button type="button" onClick={() => setShowDeviceModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Microphone Input</label>
                <select
                  value={audio.selectedInputId}
                  onChange={(e) => audio.setSelectedInputId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                >
                  <option value="">System Default Microphone</option>
                  {audio.inputDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  Speaker Output {!audio.sinkIdSupported && '(browser uses default output)'}
                </label>
                <select
                  disabled={!audio.sinkIdSupported}
                  value={audio.selectedOutputId}
                  onChange={(e) => audio.setSelectedOutputId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white disabled:opacity-50"
                >
                  <option value="">System Default Speaker</option>
                  {audio.outputDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Meeting Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as VoiceLanguageCode)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                >
                  {LANGUAGE_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">AI Voice Engine</label>
                <select
                  value={preferEngine}
                  onChange={(e) => setPreferEngine(e.target.value === 'browser_tts' ? 'browser_tts' : 'gemini_tts')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                >
                  <option value="gemini_tts">Gemini TTS (Real AI Audio + Amplitude Sync)</option>
                  <option value="browser_tts">Browser SpeechSynthesis (Local Fallback)</option>
                </select>
              </div>
              <p className="text-[11px] text-slate-400 pt-1">
                No audio or video is recorded or uploaded to storage. Speech synthesis uses your configured server Gemini key securely without exposing secrets.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
