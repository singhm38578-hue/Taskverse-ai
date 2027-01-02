import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Hand,
  History,
  ListChecks,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Pause,
  PhoneOff,
  Play,
  Plus,
  RotateCcw,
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
  MeetingRoomMode,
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
import {
  ByokError,
  QUOTA_FALLBACK_MESSAGE,
  generateInstantDemoReply,
  parseRetryAfterSec as parseByokRetryAfterSec,
  recordQuotaFallback,
  resolveProviderPriority,
  tryByokTextChain,
} from '../lib/byokClient';
import { BusinessRoastPanel } from '../components/BusinessRoastPanel';
import { LiveRoomMeetingsPanel } from '../components/LiveRoomMeetingsPanel';
import { ViralShareCardButton } from '../components/ViralShareCardModal';
import type {
  DiscussionConclusion,
  DiscussionMessage,
  DiscussionRecord,
} from '../components/TeamDiscussionPanel';
import {
  AITeamRecord,
  decodeTeamFromProject,
  getAgentAvatarTone,
  getAgentInitials,
} from '../data/aiTeamTemplates';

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

const ROOM_MODE_OPTIONS: {
  id: MeetingRoomMode;
  label: string;
  shortLabel: string;
  subtitle: string;
  defaultObjective: string;
  placeholder: string;
  activeClass: string;
  liveActiveClass: string;
}[] = [
  {
    id: 'business',
    label: '💼 Business & Work',
    shortLabel: '💼 Business',
    subtitle: 'Sharp startup team — business plans, marketing ideas & execution steps.',
    defaultObjective: 'Plan next week priorities & execution steps',
    placeholder: 'e.g. Plan our product launch tasks for next week',
    activeClass: 'bg-violet-600 text-white border-violet-500 shadow-md shadow-violet-950/25',
    liveActiveClass: 'bg-violet-600 text-white border-violet-500',
  },
  {
    id: 'chill',
    label: '☕ Chill & Hangout',
    shortLabel: '☕ Chill',
    subtitle: 'Boredom buster — witty podcast-style banter in natural Hinglish/English.',
    defaultObjective: 'Chill podcast banter & fun hangout',
    placeholder: 'e.g. Bor ho raha hoon, koi fun topic ya life banter shuru karo!',
    activeClass: 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-950/25',
    liveActiveClass: 'bg-amber-500 text-slate-950 border-amber-400',
  },
  {
    id: 'study',
    label: '🧠 Study & Brainstorm',
    shortLabel: '🧠 Study',
    subtitle: 'Patient mentors — simple explanations, analogies, quizzes & brainstorming.',
    defaultObjective: 'Interactive study & brainstorm session',
    placeholder: 'e.g. Explain how neural networks work simply and quiz me',
    activeClass: 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-950/25',
    liveActiveClass: 'bg-emerald-600 text-white border-emerald-500',
  },
];

const QUICK_TOPIC_PRESETS = [
  'Plan next week priorities & assign tasks',
  'Review campaign strategy & growth ideas',
  'Audit blockers & confirm action plan',
];

const CHILL_TOPIC_PRESETS = [
  'Bor ho raha hoon — koi fun podcast topic start karo!',
  'Unpopular opinions debate: chai vs coffee & late-night life',
  'Tell me wild startup stories & roast my random daydream',
];

const STUDY_TOPIC_PRESETS = [
  'Explain AI agents simply with examples and quiz me',
  'Break down system design basics for beginners',
  'Brainstorm 5 creative project ideas and test my thinking',
];

const QUICK_DEBATE_PRESETS = [
  'Should we focus on organic content or paid ads first?',
  'Launch a minimal MVP this week or polish features first?',
  'Prioritize customer retention over new user acquisition?',
];

function getRoomModePromptRule(mode: MeetingRoomMode): string {
  if (mode === 'chill') {
    return 'Room Mode: Chill & Hangout. Act like a witty, warm, supportive friend on a fun podcast banter in natural Hinglish/English. Zero corporate jargon. Keep replies to 2-3 lively sentences.';
  }
  if (mode === 'study') {
    return 'Room Mode: Study & Brainstorm. Act like a patient mentor and study partner. Explain concepts simply with clear analogies and ask a quick quiz or brainstorm question. Keep replies to 2-3 clear sentences.';
  }
  return 'Room Mode: Business & Work. Act like a sharp startup teammate giving actionable plans, marketing ideas, and execution steps. Keep replies to 2-3 crisp sentences.';
}

function getRoomModeMeta(mode: MeetingRoomMode) {
  return ROOM_MODE_OPTIONS.find((m) => m.id === mode) || ROOM_MODE_OPTIONS[0];
}

const MAX_ROOM_MEETING_TURNS = 120;

interface DebateQueueStep {
  step: 'plan' | 'agent_turn' | 'moderate' | 'conclude';
  round: number;
  agentId?: string;
  agentName?: string;
  respondingToAgentId?: string;
}

function parseRetryAfterSeconds(res: Response, body: unknown): number {
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const fromBody = Number(rec.retryAfterSeconds);
  if (Number.isFinite(fromBody) && fromBody > 0) {
    return Math.min(300, Math.max(5, Math.ceil(fromBody)));
  }
  const hdr = res.headers.get('retry-after');
  if (hdr) {
    const parsed = Number(hdr);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(300, Math.max(5, Math.ceil(parsed)));
    }
  }
  return 15;
}

function buildCompactRollingSummary(items: MeetingCaptionItem[]): string {
  const nonSystem = items.filter((t) => t.speakerType !== 'system');
  if (nonSystem.length === 0) return '';
  const snippets = nonSystem
    .slice(-12)
    .map((t) => {
      const clean = t.text.replace(/\s+/g, ' ').trim();
      const first = clean.split(/(?<=[.!?])\s+/)[0] || clean;
      return `${t.speakerName}: ${first.slice(0, 110)}`;
    });
  return snippets.join(' | ').slice(0, 900);
}

function extractDiscussionPoints(items: MeetingCaptionItem[]): { speaker: string; role?: string; point: string }[] {
  const seen = new Set<string>();
  const points: { speaker: string; role?: string; point: string }[] = [];
  for (const t of items) {
    if (t.speakerType === 'system' || t.speakerType === 'user') continue;
    const clean = t.text.replace(/\s+/g, ' ').trim();
    if (clean.length < 24) continue;
    const firstSentence = clean.split(/(?<=[.!?])\s+/)[0] || clean;
    const snippet = firstSentence.slice(0, 190);
    const key = snippet.toLowerCase().slice(0, 48);
    if (seen.has(key)) continue;
    seen.add(key);
    points.push({ speaker: t.speakerName, role: t.agentRole, point: snippet });
    if (points.length >= 6) break;
  }
  return points;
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
  const isManagerOrAbove =
    actorRole === 'Owner' || actorRole === 'Admin' || actorRole === 'Manager';
  const canManage =
    isManagerOrAbove ||
    actorRole === 'Member' ||
    actorRole === 'Contributor' ||
    actorRole === 'Reviewer';
  const maxParticipants = 6;
  const [roomViewMode, setRoomViewMode] = useState<'live' | 'ai_fallback'>(
    autoOpenRoast ? 'ai_fallback' : 'live'
  );
  const [showRoastPanel, setShowRoastPanel] = useState(Boolean(autoOpenRoast));
  const [meetingMode, setMeetingMode] = useState<'room' | 'debate'>('room');
  const [roomMode, setRoomMode] = useState<MeetingRoomMode>('business');
  const [debateRounds, setDebateRounds] = useState<1 | 2 | 3>(2);
  const [debateRecord, setDebateRecord] = useState<DiscussionRecord | null>(null);
  const [debateStepStatus, setDebateStepStatus] = useState<string | null>(null);
  const [debateStances, setDebateStances] = useState<Record<string, string>>({});
  const [debateCompleted, setDebateCompleted] = useState(false);
  const [debatePausedForUser, setDebatePausedForUser] = useState(false);
  const [quotaCooldownUntil, setQuotaCooldownUntil] = useState<number | null>(null);
  const [quotaCooldownSec, setQuotaCooldownSec] = useState(0);

  useEffect(() => {
    if (autoOpenRoast) {
      setShowRoastPanel(true);
      onConsumeAutoOpenRoast?.();
    }
  }, [autoOpenRoast, onConsumeAutoOpenRoast]);

  // Live countdown timer when provider returns 429 / quota limit
  useEffect(() => {
    if (!quotaCooldownUntil) {
      setQuotaCooldownSec(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((quotaCooldownUntil - Date.now()) / 1000));
      setQuotaCooldownSec(remaining);
      if (remaining <= 0) {
        setQuotaCooldownUntil(null);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [quotaCooldownUntil]);

  // Lobby / setup state
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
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
  const [meetingPaused, setMeetingPaused] = useState(false);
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
  const meetingPausedRef = useRef(meetingPaused);
  meetingPausedRef.current = meetingPaused;
  const pausedAtRef = useRef<number | null>(null);
  const pausedAccumMsRef = useRef(0);
  const speakerOutputMutedRef = useRef(speakerOutputMuted);
  speakerOutputMutedRef.current = speakerOutputMuted;
  const mutedAgentIdsRef = useRef(mutedAgentIds);
  mutedAgentIdsRef.current = mutedAgentIds;
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const ownerVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const objectiveInputRef = useRef<HTMLTextAreaElement | null>(null);
  const setupSectionRef = useRef<HTMLDivElement | null>(null);
  const debatePlanRef = useRef<DebateQueueStep[]>([]);
  const debateCursorRef = useRef(0);
  const debateRecordIdRef = useRef<string | null>(null);
  const debateRunningRef = useRef(false);
  const debateAbortedRef = useRef(false);
  const debateCompletedRef = useRef(false);
  debateCompletedRef.current = debateCompleted;
  const meetingModeRef = useRef<'room' | 'debate'>('room');
  meetingModeRef.current = meetingMode;
  const roomModeRef = useRef<MeetingRoomMode>('business');
  roomModeRef.current = roomMode;
  const startingRef = useRef(false);
  const ttsCooldownUntilRef = useRef(0);
  const ttsFallbackNotifiedRef = useRef(false);
  const [showAllTranscript, setShowAllTranscript] = useState(false);
  const [ttsCooldownActive, setTtsCooldownActive] = useState(false);
  const ttsCooldownTimerRef = useRef<number | null>(null);
  const stopReasonRef = useRef<string>('user_ended');

  const handleSelectTargetSpeaker = useCallback((id: string) => {
    setTargetSpeaker((prev) => (prev === id ? 'all' : id));
  }, []);

  useEffect(() => {
    return () => {
      if (ttsCooldownTimerRef.current !== null) {
        window.clearTimeout(ttsCooldownTimerRef.current);
      }
    };
  }, []);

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

  const availableTeams = useMemo<AITeamRecord[]>(
    () =>
      projects
        .map((p) => decodeTeamFromProject(p, 'firestore_cloud'))
        .filter((t): t is AITeamRecord => Boolean(t && !t.archived)),
    [projects]
  );

  const activeAgents = useMemo(
    () =>
      selectedAgentIds
        .map((id) => agents.find((a) => a.id === id))
        .filter((a): a is AIAgent => Boolean(a)),
    [agents, selectedAgentIds]
  );

  const uninvitedAgents = useMemo(
    () => agents.filter((a) => !selectedAgentIds.includes(a.id)),
    [agents, selectedAgentIds]
  );

  const handleSelectAITeam = useCallback(
    (team: AITeamRecord) => {
      const validIds = team.members
        .map((m) => m.agentId)
        .filter((id) => agents.some((a) => a.id === id))
        .slice(0, maxParticipants);
      if (validIds.length === 0) {
        onNotify('warning', `No active workspace agents match "${team.name}" yet.`);
        return;
      }
      setSelectedTeamId(team.id);
      setSelectedAgentIds(validIds);
      setTitle(team.name);
      setObjective(team.goal?.trim() || `${team.name} planning and coordination meeting`);
      onNotify('success', `Selected "${team.name}" with ${validIds.length} AI member(s).`);
    },
    [agents, maxParticipants, onNotify]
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
    if (!user) {
      setHistory([]);
      return;
    }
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
  }, [getAuthHeaders, user, workspace.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Load workspace-scoped agent avatar identities & personalities
  useEffect(() => {
    if (!user) return;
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
  }, [getAuthHeaders, user, workspace.id]);

  const getAgentIdentity = useCallback(
    (ag: AIAgent) => resolveAgentIdentity(ag, identitiesMap[ag.id] || null),
    [identitiesMap]
  );

  // Meeting timer (pauses cleanly when meetingPaused is true)
  useEffect(() => {
    if (!meetingActive || !startedAt) {
      setElapsedSec(0);
      pausedAtRef.current = null;
      pausedAccumMsRef.current = 0;
      return;
    }
    if (meetingPaused) {
      if (pausedAtRef.current === null) pausedAtRef.current = Date.now();
      return;
    }
    if (pausedAtRef.current !== null) {
      pausedAccumMsRef.current += Date.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    const tick = () => {
      const elapsedMs =
        Date.now() - new Date(startedAt).getTime() - pausedAccumMsRef.current;
      setElapsedSec(Math.max(0, Math.floor(elapsedMs / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [meetingActive, meetingPaused, startedAt]);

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
      const effectiveTranscript = transcriptOverride ?? transcript;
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
        transcript: effectiveTranscript,
        decisions: override.decisions ?? decisions,
        actionItems: override.actionItems ?? actionItems,
        summary: override.summary ?? summary,
        status: override.status,
        mode: override.mode ?? meetingModeRef.current,
        debateRounds:
          (override.mode ?? meetingModeRef.current) === 'debate'
            ? override.debateRounds ?? debateRounds
            : undefined,
        rollingSummary:
          override.rollingSummary ?? buildCompactRollingSummary(effectiveTranscript),
        stopReason: override.stopReason,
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
      debateRounds,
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
   * Requests real AI Engine TTS WAV audio for an AI speaker, plays sequentially via Web Audio
   * AnalyserNode (driving real RMS mouth sync), and falls back transparently to browser SpeechSynthesis
   * during TTS cooldown or if the speaker picked Browser Speech.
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
      const ttsInCooldown = Date.now() < ttsCooldownUntilRef.current;

      if (preferEngine === 'gemini_tts' && !ttsInCooldown) {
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
              ttsFallbackNotifiedRef.current = false;
            }
          } else if (abortTurnRef.current === opts.gen) {
            const errBody = await ttsRes.json().catch(() => ({}));
            if (ttsRes.status === 429) {
              const waitSec = parseRetryAfterSeconds(ttsRes, errBody);
              ttsCooldownUntilRef.current = Date.now() + waitSec * 1000;
              setTtsCooldownActive(true);
              if (ttsCooldownTimerRef.current !== null) {
                window.clearTimeout(ttsCooldownTimerRef.current);
              }
              ttsCooldownTimerRef.current = window.setTimeout(() => {
                setTtsCooldownActive(false);
                ttsCooldownTimerRef.current = null;
              }, waitSec * 1000);
              if (!ttsFallbackNotifiedRef.current) {
                ttsFallbackNotifiedRef.current = true;
                onNotify(
                  'info',
                  `AI voice quota reached — using Browser Speech for ${waitSec}s to preserve your meeting quota.`
                );
              }
            } else if (!ttsFallbackNotifiedRef.current) {
              ttsFallbackNotifiedRef.current = true;
              onNotify(
                'info',
                `AI Engine voice unavailable (${errBody?.code || ttsRes.status}) — playing via Browser Speech fallback.`
              );
            }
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
    debateAbortedRef.current = true;
    debateRunningRef.current = false;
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

  const handleRateLimitError = useCallback((res: Response, body: unknown, fallbackMessage: string) => {
    const waitSec = parseRetryAfterSeconds(res, body) || parseByokRetryAfterSec(res, body);
    setQuotaCooldownUntil(Date.now() + waitSec * 1000);
    setQuotaCooldownSec(waitSec);
    stopReasonRef.current = 'quota_limit';
    recordQuotaFallback('Default Server AI', waitSec, QUOTA_FALLBACK_MESSAGE);
    const msg = fallbackMessage && fallbackMessage.includes('DEMO') ? fallbackMessage : QUOTA_FALLBACK_MESSAGE;
    setErrorMsg(`${msg} (Cooldown: ${waitSec}s)`);
  }, []);

  const runDirectMeetingTurn = useCallback(
    async (opts: {
      systemPrompt: string;
      userPrompt: string;
      speakerName: string;
      objective: string;
      kind: 'meeting' | 'debate';
      signal: AbortSignal;
    }): Promise<{ replyText: string; isSimulated: boolean; handledQuota?: boolean } | null> => {
      if (resolveProviderPriority() === 'demo') {
        const demo = generateInstantDemoReply({
          speakerName: opts.speakerName,
          objective: opts.objective,
          prompt: opts.userPrompt,
          kind: opts.kind,
        });
        return { replyText: demo.text, isSimulated: true, handledQuota: true };
      }
      try {
        const byokRes = await tryByokTextChain({
          systemPrompt: opts.systemPrompt,
          userPrompt: opts.userPrompt,
          signal: opts.signal,
          temperature: 0.65,
          maxOutputTokens: 500,
        });
        if (byokRes) {
          return { replyText: byokRes.text, isSimulated: false };
        }
        return null;
      } catch (err) {
        if (err instanceof ByokError && err.isQuotaError) {
          const waitSec = err.retryAfterSec || 30;
          setQuotaCooldownUntil(Date.now() + waitSec * 1000);
          setQuotaCooldownSec(waitSec);
          recordQuotaFallback(
            `${err.provider === 'gemini' ? 'Google Gemini' : 'Groq'} (BYOK)`,
            waitSec,
            QUOTA_FALLBACK_MESSAGE
          );
          setErrorMsg(`${QUOTA_FALLBACK_MESSAGE} (Cooldown: ${waitSec}s)`);
          const demo = generateInstantDemoReply({
            speakerName: opts.speakerName,
            objective: opts.objective,
            prompt: opts.userPrompt,
            kind: opts.kind,
          });
          return { replyText: demo.text, isSimulated: true, handledQuota: true };
        }
        throw err;
      }
    },
    []
  );

  /**
   * Core live conversational handler (shared by Room Meeting AND user interruptions in Debate Mode):
   * - If targetSpeaker === 'all', calls AI Team Manager coordinator (/api/meeting/coordinate)
   *   so ONLY relevant agents (1–2 max) speak sequentially with zero overlap.
   * - Removed automatic extra manager synthesis call to cut quota usage per turn.
   */
  const sendOwnerMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || !meetingActiveRef.current || ending) return;

      if (quotaCooldownUntil && Date.now() < quotaCooldownUntil) {
        const waitLeft = Math.max(1, Math.ceil((quotaCooldownUntil - Date.now()) / 1000));
        setErrorMsg(`AI quota cooldown active — please wait ${waitLeft}s before sending again.`);
        return;
      }

      if (meetingPausedRef.current) {
        setMeetingPaused(false);
      }

      // If user speaks or types while an automated debate is running, pause debate cleanly so they can participate
      if (
        meetingModeRef.current === 'debate' &&
        !debateCompletedRef.current &&
        debateCursorRef.current < debatePlanRef.current.length
      ) {
        setDebatePausedForUser(true);
        setDebateStepStatus('Paused for your input — tap Resume Debate when ready');
      }

      // Block accidental duplicate sends (e.g. double-tap or duplicate speech onend)
      const normalized = text.toLowerCase().replace(/\s+/g, ' ');
      const now = Date.now();
      if (lastSentRef.current.text === normalized && now - lastSentRef.current.at < 2500) {
        return;
      }
      lastSentRef.current = { text: normalized, at: now };

      // Unlock AudioContext inside user gesture before any async fetch (Android/Safari autoplay fix)
      void audio.unlockAudio();

      if (inFlightRef.current || audio.activeSpeakerId || debateRunningRef.current) {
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

        const historyPayload = currentTranscript.slice(-10).map((t) => ({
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
          const directTurn = await runDirectMeetingTurn({
            speakerName: agIdentity.displayName,
            objective: objective.trim() || title.trim() || 'Team meeting',
            kind: meetingModeRef.current === 'debate' ? 'debate' : 'meeting',
            signal: controller.signal,
            systemPrompt: `You are ${agIdentity.displayName}, role: ${agIdentity.roleTitle}. ${getRoomModePromptRule(roomModeRef.current)} ${agent.instructions || ''} Speak naturally using language "${language}". Never claim to have performed external actions or changed database records.`,
            userPrompt: `Topic: ${objective.trim() || title.trim() || getRoomModeMeta(roomModeRef.current).defaultObjective}\nRecent transcript:\n${historyPayload.map((h) => `${h.speakerName}: ${h.text}`).join('\n')}\n\nRespond to the user: "${text}"`,
          });
          let replyText: string;
          if (directTurn) {
            replyText = directTurn.replyText;
            setThinkingSpeakerId(null);
            if (abortTurnRef.current !== gen) return;
          } else {
            const res = await fetch('/api/voice/meeting-turn', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...hdrs },
              signal: controller.signal,
              body: JSON.stringify({
                workspaceId: workspace.id,
                turnKind: 'user_followup',
                roomMode: roomModeRef.current,
                objective: objective.trim() || title.trim() || getRoomModeMeta(roomModeRef.current).defaultObjective,
                userFollowupText: text,
                language,
                turnIndex: Math.min(MAX_ROOM_MEETING_TURNS, Math.max(1, currentTranscript.length)),
                maxTurns: MAX_ROOM_MEETING_TURNS,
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
              if (res.status === 429) {
                handleRateLimitError(res, data, QUOTA_FALLBACK_MESSAGE);
                const demo = generateInstantDemoReply({
                  speakerName: agIdentity.displayName,
                  objective: objective.trim() || title.trim(),
                  prompt: text,
                  kind: meetingModeRef.current === 'debate' ? 'debate' : 'meeting',
                });
                replyText = demo.text;
              } else {
                setErrorMsg(formatFriendlyMeetingError(data?.error || 'Could not reach AI agent.'));
                return;
              }
            } else {
              replyText = data.replyText;
            }
          }
          const voiceName = agIdentity.voiceName || pickDeterministicVoice(agent.id);
          const agentTurn: MeetingCaptionItem = {
            id: `mt-${Date.now()}-${agent.id}`,
            speakerType: 'agent',
            speakerName: agIdentity.displayName,
            agentId: agent.id,
            agentRole: agIdentity.roleTitle,
            text: replyText,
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
          if (meetingId && abortTurnRef.current === gen) {
            void saveMeetingToServer(
              { id: meetingId, status: 'live' },
              [...currentTranscript, agentTurn]
            );
          }
          return;
        }

        if (targetSpeaker === 'manager') {
          setThinkingSpeakerId('manager');
          const directMgr = await runDirectMeetingTurn({
            speakerName: 'AI Team Manager',
            objective: objective.trim() || title.trim() || 'Team meeting',
            kind: meetingModeRef.current === 'debate' ? 'debate' : 'meeting',
            signal: controller.signal,
            systemPrompt: `You are TASKVERSE AI Team Manager facilitating a live team meeting in language "${language}". Respond concisely and constructively. Never claim external actions or database writes succeeded.`,
            userPrompt: `Meeting topic: ${objective.trim() || title.trim() || 'Team meeting'}\nRecent transcript:\n${historyPayload.map((h) => `${h.speakerName}: ${h.text}`).join('\n')}\n\nRespond to the user: "${text}"`,
          });
          let mgrReplyText: string;
          if (directMgr) {
            mgrReplyText = directMgr.replyText;
            setThinkingSpeakerId(null);
            if (abortTurnRef.current !== gen) return;
          } else {
            const res = await fetch('/api/voice/meeting-turn', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...hdrs },
              signal: controller.signal,
              body: JSON.stringify({
                workspaceId: workspace.id,
                turnKind: 'user_followup',
                roomMode: roomModeRef.current,
                objective: objective.trim() || title.trim() || getRoomModeMeta(roomModeRef.current).defaultObjective,
                userFollowupText: text,
                language,
                turnIndex: Math.min(MAX_ROOM_MEETING_TURNS, Math.max(1, currentTranscript.length)),
                maxTurns: MAX_ROOM_MEETING_TURNS,
                participants: availablePool.map((a) => ({ id: a.id, name: a.name, role: a.role })),
                transcript: historyPayload,
                workspaceContext: wsCtx,
              }),
            });
            setThinkingSpeakerId(null);
            if (abortTurnRef.current !== gen) return;
            const data = await res.json();
            if (!res.ok) {
              if (res.status === 429) {
                handleRateLimitError(res, data, QUOTA_FALLBACK_MESSAGE);
                mgrReplyText = generateInstantDemoReply({
                  speakerName: 'AI Team Manager',
                  objective: objective.trim() || title.trim(),
                  prompt: text,
                  kind: meetingModeRef.current === 'debate' ? 'debate' : 'meeting',
                }).text;
              } else {
                setErrorMsg(formatFriendlyMeetingError(data?.error || 'Could not reach AI Team Manager.'));
                return;
              }
            } else {
              mgrReplyText = data.replyText;
            }
          }
          const mgrTurn: MeetingCaptionItem = {
            id: `mt-${Date.now()}-mgr`,
            speakerType: 'manager',
            speakerName: 'AI Team Manager',
            agentRole: 'Meeting Coordinator',
            text: mgrReplyText,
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
          if (meetingId && abortTurnRef.current === gen) {
            void saveMeetingToServer(
              { id: meetingId, status: 'live' },
              [...currentTranscript, mgrTurn]
            );
          }
          return;
        }

        // targetSpeaker === 'all' -> Smart AI Team Manager routing (1-2 relevant specialists, zero overlap)
        setThinkingSpeakerId('manager');
        const activeMeetingProvider = resolveProviderPriority();
        if (activeMeetingProvider !== 'server_gemini') {
          const leadAgent = availablePool[0];
          const leadIdt = leadAgent ? getAgentIdentity(leadAgent) : null;
          const directMgr = await runDirectMeetingTurn({
            speakerName: 'AI Team Manager',
            objective: objective.trim() || title.trim() || 'Team meeting',
            kind: meetingModeRef.current === 'debate' ? 'debate' : 'meeting',
            signal: controller.signal,
            systemPrompt: `You are TASKVERSE AI Team Manager coordinating a live room (${availablePool.map((a) => getAgentIdentity(a).displayName).join(', ')}). ${getRoomModePromptRule(roomModeRef.current)} Respond naturally using language "${language}". Never claim to have performed external actions or database writes.`,
            userPrompt: `Topic: ${objective.trim() || title.trim() || getRoomModeMeta(roomModeRef.current).defaultObjective}\nRecent transcript:\n${historyPayload.map((h) => `${h.speakerName}: ${h.text}`).join('\n')}\n\nUser said: "${text}"`,
          });
          setThinkingSpeakerId(null);
          if (!directMgr || abortTurnRef.current !== gen) return;
          const mgrTurn: MeetingCaptionItem = {
            id: `mt-${Date.now()}-mgr`,
            speakerType: 'manager',
            speakerName: 'AI Team Manager',
            agentRole: 'Meeting Coordinator',
            text: directMgr.replyText,
            language,
            voiceName: 'Kore',
            timestamp: new Date().toISOString(),
          };
          appendTurn(mgrTurn);
          let rolling = [...currentTranscript, mgrTurn];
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
          if (leadAgent && leadIdt && !directMgr.isSimulated && abortTurnRef.current === gen) {
            setThinkingSpeakerId(leadAgent.id);
            const agDirect = await runDirectMeetingTurn({
              speakerName: leadIdt.displayName,
              objective: objective.trim() || title.trim() || 'Team meeting',
              kind: meetingModeRef.current === 'debate' ? 'debate' : 'meeting',
              signal: controller.signal,
              systemPrompt: `You are ${leadIdt.displayName} (${leadIdt.roleTitle}). Build concisely on the AI Team Manager's point in language "${language}". Never claim external actions succeeded.`,
              userPrompt: `Topic: ${objective.trim() || title.trim()}\nUser: "${text}"\nManager: "${mgrTurn.text}"`,
            });
            setThinkingSpeakerId(null);
            if (agDirect && abortTurnRef.current === gen) {
              const voiceName = leadIdt.voiceName || pickDeterministicVoice(leadAgent.id);
              const agTurn: MeetingCaptionItem = {
                id: `mt-${Date.now()}-${leadAgent.id}`,
                speakerType: 'agent',
                speakerName: leadIdt.displayName,
                agentId: leadAgent.id,
                agentRole: leadIdt.roleTitle,
                text: agDirect.replyText,
                language,
                voiceName,
                timestamp: new Date().toISOString(),
              };
              appendTurn(agTurn);
              rolling = [...rolling, agTurn];
              await speakAgentTurn({
                turnId: agTurn.id,
                speakerId: leadAgent.id,
                speakerName: leadIdt.displayName,
                isManager: false,
                text: agTurn.text,
                voiceName,
                style: leadIdt.speechStyleHint,
                gen,
                signal: controller.signal,
              });
            }
          }
          if (meetingId && abortTurnRef.current === gen) {
            void saveMeetingToServer({ id: meetingId, status: 'live' }, rolling);
          }
          return;
        }

        const activeMode = roomModeRef.current;
        const roomRes = await fetch('/api/meeting/room-turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          signal: controller.signal,
          body: JSON.stringify({
            workspaceId: workspace.id,
            roomMode: activeMode,
            objective: objective.trim() || title.trim() || getRoomModeMeta(activeMode).defaultObjective,
            userText: text,
            language,
            participants: availablePool.map((a) => {
              const idt = getAgentIdentity(a);
              return {
                id: a.id,
                name: idt.displayName,
                role: idt.roleTitle,
                personalityLabel: idt.personalityLabel,
                capabilities: a.capabilities,
              };
            }),
            transcript: historyPayload,
            workspaceContext: wsCtx,
          }),
        });
        setThinkingSpeakerId(null);
        if (abortTurnRef.current !== gen) return;
        const roomData = await roomRes.json();
        if (!roomRes.ok) {
          if (roomRes.status === 429) {
            handleRateLimitError(roomRes, roomData, QUOTA_FALLBACK_MESSAGE);
            const demoTurn: MeetingCaptionItem = {
              id: `mt-${Date.now()}-demo`,
              speakerType: 'manager',
              speakerName: 'AI Team Manager [DEMO]',
              agentRole: 'Simulated Preview',
              text: generateInstantDemoReply({
                speakerName: 'AI Team Manager',
                objective: objective.trim() || title.trim() || getRoomModeMeta(activeMode).defaultObjective,
                prompt: text,
                kind: meetingModeRef.current === 'debate' ? 'debate' : 'meeting',
              }).text,
              language,
              voiceName: 'Kore',
              timestamp: new Date().toISOString(),
            };
            appendTurn(demoTurn);
          } else {
            setErrorMsg(formatFriendlyMeetingError(roomData?.error || 'Could not get room responses right now.'));
          }
          return;
        }

        const returnedTurns: {
          speakerId: string;
          speakerName: string;
          speakerType: 'manager' | 'agent';
          agentId?: string;
          agentRole?: string;
          text: string;
        }[] = Array.isArray(roomData?.turns) ? roomData.turns : [];

        let rollingTranscript = [...currentTranscript];
        for (const rt of returnedTurns) {
          if (abortTurnRef.current !== gen) return;
          if (!rt?.text?.trim()) continue;
          const isManagerTurn = rt.speakerType === 'manager' || rt.speakerId === 'manager';
          const matchedAg = !isManagerTurn
            ? availablePool.find((a) => a.id === (rt.agentId || rt.speakerId))
            : undefined;
          const agIdentity = matchedAg ? getAgentIdentity(matchedAg) : null;
          const voiceName = isManagerTurn
            ? 'Kore'
            : agIdentity?.voiceName || pickDeterministicVoice(matchedAg?.id || rt.speakerId);
          const turnItem: MeetingCaptionItem = {
            id: `mt-${Date.now()}-${rt.speakerId}-${Math.random().toString(36).slice(2, 6)}`,
            speakerType: isManagerTurn ? 'manager' : 'agent',
            speakerName: isManagerTurn ? 'AI Team Manager' : agIdentity?.displayName || rt.speakerName,
            agentId: isManagerTurn ? undefined : matchedAg?.id || rt.agentId,
            agentRole: isManagerTurn
              ? activeMode === 'chill'
                ? 'Hangout Host'
                : activeMode === 'study'
                ? 'Study Mentor'
                : 'Meeting Coordinator'
              : agIdentity?.roleTitle || rt.agentRole || 'Specialist',
            text: rt.text.trim(),
            language,
            voiceName,
            timestamp: new Date().toISOString(),
          };
          appendTurn(turnItem);
          rollingTranscript = [...rollingTranscript, turnItem];
          await speakAgentTurn({
            turnId: turnItem.id,
            speakerId: isManagerTurn ? 'manager' : matchedAg?.id || rt.speakerId,
            speakerName: turnItem.speakerName,
            isManager: isManagerTurn,
            text: turnItem.text,
            voiceName,
            style: agIdentity?.speechStyleHint,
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
      ending,
      getAgentIdentity,
      getAuthHeaders,
      handleInterrupt,
      handleRateLimitError,
      runDirectMeetingTurn,
      language,
      meetingId,
      objective,
      quotaCooldownUntil,
      saveMeetingToServer,
      speakAgentTurn,
      targetSpeaker,
      title,
      user?.email,
      user?.name,
      workspace.id,
    ]
  );

  // Unified sequential Debate Meeting runner (runs inside the live Meeting Room studio!)
  const runDebateLoop = useCallback(
    async (opts: {
      discussionId: string;
      roomMeetingId: string;
      rounds: 1 | 2 | 3;
      concludeOnly?: boolean;
    }) => {
      if (debateRunningRef.current || !meetingActiveRef.current) return;
      debateRunningRef.current = true;
      debateAbortedRef.current = false;
      inFlightRef.current = true;
      setBusy(true);
      setDebatePausedForUser(false);
      setErrorMsg(null);
      const gen = (abortTurnRef.current += 1);
      const controller = new AbortController();
      activeFetchAbortRef.current = controller;

      try {
        const hdrs = await getAuthHeaders();

        while (
          meetingActiveRef.current &&
          !meetingPausedRef.current &&
          !debateAbortedRef.current &&
          abortTurnRef.current === gen
        ) {
          const stepItem = opts.concludeOnly
            ? ({ step: 'conclude', round: opts.rounds } as DebateQueueStep)
            : debatePlanRef.current[debateCursorRef.current];

          if (!stepItem) break;

          if (stepItem.step === 'plan') {
            setThinkingSpeakerId('manager');
            setDebateStepStatus('AI Manager framing debate & assigning stances…');
          } else if (stepItem.step === 'agent_turn') {
            setThinkingSpeakerId(stepItem.agentId || null);
            setDebateStepStatus(
              `Round ${stepItem.round}/${opts.rounds} · ${stepItem.agentName || 'Agent'} preparing argument…`
            );
          } else if (stepItem.step === 'moderate') {
            setThinkingSpeakerId('manager');
            setDebateStepStatus(`Round ${stepItem.round}/${opts.rounds} · AI Manager moderating…`);
          } else if (stepItem.step === 'conclude') {
            setThinkingSpeakerId('manager');
            setDebateStepStatus('AI Manager writing final balanced conclusion…');
          }

          const res = await fetch('/api/discussions/turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            signal: controller.signal,
            body: JSON.stringify({
              workspaceId: workspace.id,
              discussionId: opts.discussionId,
              step: stepItem.step,
              round: stepItem.round,
              agentId: stepItem.agentId,
              respondingToAgentId: stepItem.respondingToAgentId,
            }),
          });

          setThinkingSpeakerId(null);
          if (abortTurnRef.current !== gen || debateAbortedRef.current) break;

          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            if (res.status === 429) {
              handleRateLimitError(res, data, QUOTA_FALLBACK_MESSAGE);
              setMeetingPaused(true);
              setDebateStepStatus(`DEMO MODE — ${QUOTA_FALLBACK_MESSAGE}`);
              const demoReply = generateInstantDemoReply({
                speakerName: stepItem.agentName || 'AI Team Manager',
                objective: objective.trim() || title.trim(),
                prompt: stepItem.step,
                kind: 'debate',
              });
              const failTurn: MeetingCaptionItem = {
                id: `mt-${Date.now()}-q429`,
                speakerType: 'system',
                speakerName: 'DEMO MODE',
                text: `${QUOTA_FALLBACK_MESSAGE} ${demoReply.text}`,
                language,
                timestamp: new Date().toISOString(),
              };
              appendTurn(failTurn);
              void saveMeetingToServer(
                {
                  id: opts.roomMeetingId,
                  status: 'live',
                  mode: 'debate',
                  debateRounds: opts.rounds,
                  stopReason: 'quota_limit',
                },
                [...transcriptRef.current, failTurn]
              );
              break;
            }

            // Non-429 honest failure: never pretend the agent spoke!
            const errText = formatFriendlyMeetingError(
              data?.error || `${stepItem.agentName || 'AI speaker'} could not complete this turn.`
            );
            const sysNote: MeetingCaptionItem = {
              id: `mt-${Date.now()}-fail`,
              speakerType: 'system',
              speakerName: 'Meeting System',
              text: `${stepItem.agentName || 'AI Manager'} did not respond: ${errText}`,
              language,
              timestamp: new Date().toISOString(),
            };
            appendTurn(sysNote);
            setErrorMsg(errText);
            if (!opts.concludeOnly) {
              debateCursorRef.current += 1;
            }
            if (stepItem.step === 'conclude' || opts.concludeOnly) {
              setDebateStepStatus('Could not generate conclusion yet — retry or leave to save transcript.');
              break;
            }
            continue;
          }

          if (data.discussion) {
            const disc = data.discussion as DiscussionRecord;
            setDebateRecord(disc);
            if (Array.isArray(disc.participantAgents)) {
              const stanceMap: Record<string, string> = {};
              for (const p of disc.participantAgents) {
                if (p.stanceLabel) stanceMap[p.id] = p.stanceLabel;
              }
              if (Object.keys(stanceMap).length > 0) {
                setDebateStances(stanceMap);
              }
            }
          }

          const msg = data.message as DiscussionMessage | undefined;
          let createdTurn: MeetingCaptionItem | null = null;
          if (msg && msg.text) {
            const isMgr = msg.speakerType === 'manager';
            const matchedAgent = !isMgr && msg.agentId
              ? activeAgents.find((a) => a.id === msg.agentId)
              : undefined;
            const idt = matchedAgent ? getAgentIdentity(matchedAgent) : null;
            const speakerName = isMgr ? 'AI Team Manager' : idt?.displayName || msg.agentName;
            const voiceName = isMgr
              ? 'Kore'
              : idt?.voiceName || pickDeterministicVoice(msg.agentId || msg.agentName);
            const roleLabel = isMgr
              ? msg.messageKind === 'conclusion'
                ? 'Debate Conclusion'
                : 'Debate Moderator'
              : `${idt?.roleTitle || msg.agentRole}${msg.stance ? ` · ${msg.stance}` : ''}`;

            createdTurn = {
              id: `mt-${Date.now()}-${isMgr ? 'mgr' : msg.agentId || 'ag'}`,
              speakerType: isMgr ? 'manager' : 'agent',
              speakerName,
              agentId: msg.agentId,
              agentRole: roleLabel,
              text: msg.text,
              language,
              voiceName,
              timestamp: msg.timestamp || new Date().toISOString(),
            };
            appendTurn(createdTurn);
          }

          const nextTranscript = createdTurn
            ? [...transcriptRef.current, createdTurn]
            : transcriptRef.current;

          if (stepItem.step === 'conclude' || opts.concludeOnly) {
            const concl = data.conclusion as DiscussionConclusion | undefined;
            const finalSum = concl?.summary || msg?.text || '';
            const mappedDecisions: MeetingDecisionItem[] = [];
            if (concl?.recommendedDecision) {
              mappedDecisions.push({
                id: `dec-rec-${Date.now()}`,
                text: `Recommended: ${concl.recommendedDecision}`,
                owner: 'AI Team Manager',
                createdAt: new Date().toISOString(),
              });
            }
            for (const agr of (concl?.agreements || []).slice(0, 3)) {
              mappedDecisions.push({
                id: `dec-agr-${Date.now()}-${mappedDecisions.length}`,
                text: `Agreement: ${agr}`,
                createdAt: new Date().toISOString(),
              });
            }
            for (const dis of (concl?.disagreements || []).slice(0, 2)) {
              mappedDecisions.push({
                id: `dec-dis-${Date.now()}-${mappedDecisions.length}`,
                text: `Open disagreement: ${dis}`,
                createdAt: new Date().toISOString(),
              });
            }
            const mappedActions: MeetingActionItem[] = (concl?.actionItems || []).map((it) => ({
              id: it.id,
              title: it.title,
              description: it.description,
              assigneeRole: it.assigneeRole,
              priority: it.priority,
              createdInWorkspace: it.createdInWorkspace,
            }));

            setSummary(finalSum);
            setDecisions(mappedDecisions);
            setActionItems(mappedActions);
            setSideTab('manager');
            setDebateCompleted(true);
            setDebateStepStatus('Debate concluded — review summary or continue asking questions.');
            stopReasonRef.current = 'debate_completed';
            debateCursorRef.current = debatePlanRef.current.length;

            void saveMeetingToServer(
              {
                id: opts.roomMeetingId,
                status: 'completed',
                mode: 'debate',
                debateRounds: opts.rounds,
                summary: finalSum,
                decisions: mappedDecisions,
                actionItems: mappedActions,
                stopReason: 'debate_completed',
              },
              nextTranscript
            );
            onNotify('success', 'Debate concluded and saved to Meeting History.');
          } else {
            debateCursorRef.current += 1;
            void saveMeetingToServer(
              {
                id: opts.roomMeetingId,
                status: 'live',
                mode: 'debate',
                debateRounds: opts.rounds,
              },
              nextTranscript
            );
          }

          if (createdTurn && abortTurnRef.current === gen && !debateAbortedRef.current) {
            const matchedAgent = createdTurn.agentId
              ? activeAgents.find((a) => a.id === createdTurn.agentId)
              : undefined;
            const idt = matchedAgent ? getAgentIdentity(matchedAgent) : null;
            await speakAgentTurn({
              turnId: createdTurn.id,
              speakerId: createdTurn.speakerType === 'manager' ? 'manager' : createdTurn.agentId || 'agent',
              speakerName: createdTurn.speakerName,
              isManager: createdTurn.speakerType === 'manager',
              text: createdTurn.text,
              voiceName: createdTurn.voiceName || 'Kore',
              style: idt?.speechStyleHint,
              gen,
              signal: controller.signal,
            });
          }

          if (stepItem.step === 'conclude' || opts.concludeOnly) break;
        }
      } catch (err) {
        if (!(err instanceof Error && err.name === 'AbortError')) {
          setThinkingSpeakerId(null);
          setErrorMsg(
            formatFriendlyMeetingError(err instanceof Error ? err.message : 'Debate turn failed.')
          );
          setDebateStepStatus('Paused due to connection issue — tap Resume Debate to continue.');
        }
      } finally {
        debateRunningRef.current = false;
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
      getAgentIdentity,
      getAuthHeaders,
      handleRateLimitError,
      language,
      onNotify,
      saveMeetingToServer,
      speakAgentTurn,
      workspace.id,
    ]
  );

  const handleResumeDebate = useCallback(() => {
    if (
      meetingModeRef.current !== 'debate' ||
      !debateRecordIdRef.current ||
      !meetingId ||
      debateCompletedRef.current
    ) {
      return;
    }
    if (quotaCooldownUntil && Date.now() < quotaCooldownUntil) {
      const waitLeft = Math.max(1, Math.ceil((quotaCooldownUntil - Date.now()) / 1000));
      setErrorMsg(`AI quota cooldown active — wait ${waitLeft}s before resuming.`);
      return;
    }
    setMeetingPaused(false);
    setDebatePausedForUser(false);
    void audio.unlockAudio();
    void runDebateLoop({
      discussionId: debateRecordIdRef.current,
      roomMeetingId: meetingId,
      rounds: debateRounds,
    });
  }, [audio, debateRounds, meetingId, quotaCooldownUntil, runDebateLoop]);

  const handleConcludeDebateNow = useCallback(() => {
    if (
      meetingModeRef.current !== 'debate' ||
      !debateRecordIdRef.current ||
      !meetingId ||
      debateCompletedRef.current
    ) {
      return;
    }
    if (quotaCooldownUntil && Date.now() < quotaCooldownUntil) {
      const waitLeft = Math.max(1, Math.ceil((quotaCooldownUntil - Date.now()) / 1000));
      setErrorMsg(`AI quota cooldown active — wait ${waitLeft}s before generating conclusion.`);
      return;
    }
    handleInterrupt();
    setMeetingPaused(false);
    setDebatePausedForUser(false);
    void audio.unlockAudio();
    void runDebateLoop({
      discussionId: debateRecordIdRef.current,
      roomMeetingId: meetingId,
      rounds: debateRounds,
      concludeOnly: true,
    });
  }, [audio, debateRounds, handleInterrupt, meetingId, quotaCooldownUntil, runDebateLoop]);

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
      debateAbortedRef.current = true;
      debateRunningRef.current = false;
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

  const handleTogglePauseMeeting = () => {
    if (!meetingActiveRef.current || ending) return;
    if (meetingPausedRef.current) {
      if (quotaCooldownUntil && Date.now() < quotaCooldownUntil) {
        const waitLeft = Math.max(1, Math.ceil((quotaCooldownUntil - Date.now()) / 1000));
        setErrorMsg(`AI quota cooldown active — wait ${waitLeft}s before resuming.`);
        return;
      }
      setMeetingPaused(false);
      if (
        meetingModeRef.current === 'debate' &&
        !debateCompletedRef.current &&
        debateRecordIdRef.current &&
        meetingId &&
        debateCursorRef.current < debatePlanRef.current.length &&
        !debatePausedForUser
      ) {
        onNotify('info', 'Debate resumed.');
        void runDebateLoop({
          discussionId: debateRecordIdRef.current,
          roomMeetingId: meetingId,
          rounds: debateRounds,
        });
      } else {
        onNotify('info', 'Meeting resumed.');
      }
      return;
    }
    handleInterrupt();
    speech.stopListening();
    audio.stopMicMeter();
    setMeetingPaused(true);
    if (meetingModeRef.current === 'debate' && !debateCompletedRef.current) {
      setDebateStepStatus('Debate paused — tap Resume to continue from the next speaker.');
    }
    onNotify('info', 'Meeting paused — mic and AI replies are on hold.');
  };

  const handleToggleMic = async () => {
    if (speech.isListening) {
      speech.stopListening();
      audio.stopMicMeter();
      return;
    }
    if (meetingPausedRef.current) {
      setMeetingPaused(false);
    }
    // Unlock audio inside user gesture so subsequent AI TTS playback works on mobile/Safari
    void audio.unlockAudio();
    // Barge-in if an AI agent is speaking when owner turns on mic!
    if (audio.activeSpeakerId || inFlightRef.current || debateRunningRef.current) {
      handleInterrupt();
      if (meetingModeRef.current === 'debate' && !debateCompletedRef.current) {
        setDebatePausedForUser(true);
        setDebateStepStatus('Paused for your voice input — tap Resume Debate after asking.');
      }
    }
    const ok = await speech.requestMicPermission();
    if (!ok) return;
    const started = speech.startListening();
    // Avoid dual getUserMedia + SpeechRecognition mic lock on Android/mobile browsers
    if (started && !isMobileBrowser) {
      void audio.startMicMeter();
    }
  };

  const moveSelectedAgent = (agentId: string, dir: -1 | 1) => {
    setSelectedAgentIds((prev) => {
      const idx = prev.indexOf(agentId);
      if (idx === -1) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  // Start unified Room Meeting or Debate Meeting inside the live Meeting Room studio
  const handleStartMeeting = async (forcedMode?: 'room' | 'debate') => {
    if (startingRef.current || inFlightRef.current || meetingActiveRef.current) return;
    const modeToStart = forcedMode ?? meetingMode;
    setMeetingMode(modeToStart);
    meetingModeRef.current = modeToStart;

    if (!canManage) {
      setErrorMsg('Guests and Viewers cannot start a meeting room.');
      return;
    }
    if (quotaCooldownUntil && Date.now() < quotaCooldownUntil) {
      const waitLeft = Math.max(1, Math.ceil((quotaCooldownUntil - Date.now()) / 1000));
      setErrorMsg(`AI quota cooldown active — wait ${waitLeft}s before starting.`);
      return;
    }

    const effectiveObjective =
      objective.trim() ||
      (modeToStart === 'room' && roomModeRef.current !== 'business'
        ? getRoomModeMeta(roomModeRef.current).defaultObjective
        : '');
    if (effectiveObjective && !objective.trim()) {
      setObjective(effectiveObjective);
    }
    const minTopicLen = modeToStart === 'debate' ? 4 : 3;
    if (effectiveObjective.length < minTopicLen) {
      setErrorMsg(
        modeToStart === 'debate'
          ? 'Enter a debate topic (at least 4 characters) or pick a quick debate topic below.'
          : 'Enter a short meeting topic (at least 3 characters) or tap a quick topic below.'
      );
      objectiveInputRef.current?.focus();
      objectiveInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (modeToStart === 'debate' && activeAgents.length < 2) {
      setErrorMsg('Select at least 2 AI agents for a Debate Meeting.');
      return;
    }
    if (activeAgents.length === 0) {
      setErrorMsg(
        agents.length === 0
          ? 'No AI agents found in this workspace yet. Add agents in AI Team Builder first.'
          : 'Select at least one AI agent to join the meeting.'
      );
      return;
    }

    startingRef.current = true;
    stopMicTest();
    void audio.unlockAudio();

    setErrorMsg(null);
    audio.clearPlaybackError();
    audio.clearMicError();
    stopReasonRef.current = 'user_ended';
    ttsFallbackNotifiedRef.current = false;

    const id = `mtg-${Date.now()}`;
    const startIso = new Date().toISOString();
    setMeetingId(id);
    setStartedAt(startIso);
    pausedAtRef.current = null;
    pausedAccumMsRef.current = 0;
    setMeetingPaused(false);
    setDebateCompleted(false);
    setDebatePausedForUser(false);
    setDebateStances({});
    setDebateRecord(null);
    setDebateStepStatus(null);
    debatePlanRef.current = [];
    debateCursorRef.current = 0;
    debateRecordIdRef.current = null;
    debateAbortedRef.current = false;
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

    void saveVoiceConversationDoc({
      id,
      workspaceId: workspace.id,
      mode: 'team_meeting',
      title: title.trim() || objective.trim(),
      language,
      status: 'active',
      turnCount: 0,
    }).catch(() => undefined);

    if (modeToStart === 'debate') {
      try {
        setBusy(true);
        inFlightRef.current = true;
        setThinkingSpeakerId('manager');
        setDebateStepStatus('Setting up Debate Meeting…');
        const hdrs = await getAuthHeaders();
        const participantAgents = activeAgents.map((a) => {
          const idt = getAgentIdentity(a);
          return {
            id: a.id,
            name: idt.displayName,
            role: idt.roleTitle,
            capabilities: a.capabilities,
            instructions: a.instructions,
          };
        });
        const createRes = await fetch('/api/discussions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          body: JSON.stringify({
            workspaceId: workspace.id,
            teamId: selectedTeamId || 'meeting-room-agents',
            teamName: availableTeams.find((t) => t.id === selectedTeamId)?.name || 'Meeting Room AI Team',
            mode: 'debate',
            topic: objective.trim(),
            language,
            participantAgents,
            maxRounds: debateRounds,
            status: 'running',
          }),
        });
        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createData?.discussion?.id) {
          setThinkingSpeakerId(null);
          setBusy(false);
          inFlightRef.current = false;
          setErrorMsg(formatFriendlyMeetingError(createData?.error || 'Could not initialize Debate Meeting.'));
          return;
        }
        const disc = createData.discussion as DiscussionRecord;
        setDebateRecord(disc);
        debateRecordIdRef.current = disc.id;

        // Build deterministic sequential step queue respecting user's speaking order
        const queue: DebateQueueStep[] = [{ step: 'plan', round: 1 }];
        let prevAgentId: string | undefined;
        for (let r = 1; r <= debateRounds; r += 1) {
          for (const ag of participantAgents) {
            queue.push({
              step: 'agent_turn',
              round: r,
              agentId: ag.id,
              agentName: ag.name,
              respondingToAgentId: prevAgentId,
            });
            prevAgentId = ag.id;
          }
          queue.push({ step: 'moderate', round: r });
        }
        queue.push({ step: 'conclude', round: debateRounds });
        debatePlanRef.current = queue;
        debateCursorRef.current = 0;

        void saveMeetingToServer(
          {
            id,
            status: 'live',
            mode: 'debate',
            debateRounds,
          },
          []
        );

        inFlightRef.current = false;
        setBusy(false);
        setThinkingSpeakerId(null);
        await runDebateLoop({
          discussionId: disc.id,
          roomMeetingId: id,
          rounds: debateRounds,
        });
      } catch (err) {
        setThinkingSpeakerId(null);
        setBusy(false);
        inFlightRef.current = false;
        setErrorMsg(formatFriendlyMeetingError(err instanceof Error ? err.message : 'Unable to start debate.'));
      } finally {
        startingRef.current = false;
      }
      return;
    }

    // Normal Room Meeting greeting
    inFlightRef.current = true;
    setBusy(true);
    const gen = (abortTurnRef.current += 1);
    const controller = new AbortController();
    activeFetchAbortRef.current = controller;
    setThinkingSpeakerId('manager');

    try {
      const hdrs = await getAuthHeaders();
      const introObjective = objective.trim() || getRoomModeMeta(roomModeRef.current).defaultObjective;
      const directWelcome = await runDirectMeetingTurn({
        speakerName: 'AI Team Manager',
        objective: introObjective,
        kind: 'meeting',
        signal: controller.signal,
        systemPrompt: `You are opening a live TASKVERSE AI room in language "${language}". ${getRoomModePromptRule(roomModeRef.current)} Greet the user warmly in 2 short sentences and invite them to jump in.`,
        userPrompt: `Room topic: ${introObjective}\nParticipants: ${activeAgents.map((a) => `${a.name} (${a.role})`).join(', ')}`,
      });
      let welcomeText: string;
      if (directWelcome) {
        welcomeText = directWelcome.replyText;
        setThinkingSpeakerId(null);
        if (abortTurnRef.current !== gen) return;
      } else {
        const res = await fetch('/api/voice/meeting-turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          signal: controller.signal,
          body: JSON.stringify({
            workspaceId: workspace.id,
            turnKind: 'manager_intro',
            roomMode: roomModeRef.current,
            objective: introObjective,
            language,
            turnIndex: 1,
            maxTurns: MAX_ROOM_MEETING_TURNS,
            participants: activeAgents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
            transcript: [],
            workspaceContext: buildWorkspaceContext(),
          }),
        });
        setThinkingSpeakerId(null);
        if (abortTurnRef.current !== gen) return;
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 429) {
            handleRateLimitError(res, data, QUOTA_FALLBACK_MESSAGE);
            welcomeText = generateInstantDemoReply({
              speakerName: 'AI Team Manager',
              objective: objective.trim(),
              kind: 'meeting',
            }).text;
          } else {
            setErrorMsg(
              formatFriendlyMeetingError(
                data?.error ||
                  'Could not start AI Team Manager greeting. You can still speak or type below, or leave and retry.'
              )
            );
            return;
          }
        } else {
          welcomeText = data.replyText;
        }
      }
      const welcomeTurn: MeetingCaptionItem = {
        id: `mt-${Date.now()}-welcome`,
        speakerType: 'manager',
        speakerName: 'AI Team Manager',
        agentRole: 'Meeting Coordinator',
        text: welcomeText,
        language,
        voiceName: 'Kore',
        timestamp: new Date().toISOString(),
      };
      setTranscript([welcomeTurn]);
      void saveMeetingToServer({ id, status: 'live', mode: 'room' }, [welcomeTurn]);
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
      startingRef.current = false;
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
    if (extracting) return;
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
    if (item.createdInWorkspace) return;
    const targetRoleLower = (item.assigneeRole || '').toLowerCase();
    const matchedAgent = targetRoleLower
      ? agents.find((a) => {
          const idt = getAgentIdentity(a);
          return (
            a.role.toLowerCase().includes(targetRoleLower) ||
            a.name.toLowerCase().includes(targetRoleLower) ||
            idt.roleTitle.toLowerCase().includes(targetRoleLower) ||
            idt.displayName.toLowerCase().includes(targetRoleLower)
          );
        }) || activeAgents[0] || agents[0]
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
      const nextItems = actionItems.map((a) =>
        a.id === item.id ? { ...a, createdInWorkspace: true } : a
      );
      setActionItems(nextItems);
      if (meetingId) {
        void saveMeetingToServer(
          { id: meetingId, status: 'live', actionItems: nextItems },
          transcriptRef.current
        );
      }
    } else if (viewingHistory) {
      const updated: MeetingRoomRecord = {
        ...viewingHistory,
        actionItems: viewingHistory.actionItems.map((a) =>
          a.id === item.id ? { ...a, createdInWorkspace: true } : a
        ),
        updatedAt: new Date().toISOString(),
      };
      setViewingHistory(updated);
      setHistory((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      void getAuthHeaders().then((hdrs) =>
        fetch('/api/meeting/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          body: JSON.stringify(updated),
        }).catch(() => undefined)
      );
    }
    onNotify('success', `Task "${item.title}" added to Workspace Task Manager.`);
  };

  // End meeting -> extract summary & decisions -> persist to server & Firestore
  const handleEndMeeting = async (options?: { skipExtract?: boolean }) => {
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
    const isQuotaSkip = quotaCooldownUntil !== null && Date.now() < quotaCooldownUntil;
    const finalStatus: MeetingRoomRecord['status'] =
      stopReasonRef.current === 'quota_limit' ? 'ended_early' : 'completed';

    try {
      if (
        !options?.skipExtract &&
        !isQuotaSkip &&
        !debateCompletedRef.current &&
        transcript.length >= 2
      ) {
        try {
          const hdrs = await getAuthHeaders();
          const res = await fetch('/api/meeting/extract-intelligence', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            body: JSON.stringify({
              workspaceId: workspace.id,
              objective: objective.trim() || title.trim() || 'Team meeting',
              language,
              transcript: transcript.slice(-24).map((t) => ({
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
            status: finalStatus,
            mode: meetingModeRef.current,
            debateRounds: meetingModeRef.current === 'debate' ? debateRounds : undefined,
            summary: finalSummary,
            decisions: finalDecisions,
            actionItems: finalItems,
            stopReason: stopReasonRef.current,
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
        status: stopReasonRef.current === 'quota_limit' ? 'stopped' : 'completed',
        turnCount: Math.min(10, transcript.filter((t) => t.speakerType !== 'system').length),
        totalEstimatedTokens: 0,
      }).catch(() => undefined);
    } finally {
      const completedRecord: MeetingRoomRecord | null =
        transcript.length >= 2
          ? {
              id: meetingId,
              workspaceId: workspace.id,
              createdByUid: user?.id || 'owner',
              createdByName: user?.name || user?.email || 'Owner',
              createdByRole: actorRole,
              title: title.trim() || objective.trim().slice(0, 72) || 'AI Team Meeting',
              objective: objective.trim() || title.trim() || 'AI Team Meeting',
              language,
              participantAgentIds: selectedAgentIds,
              participantNames: activeAgents.map((a) => getAgentIdentity(a).displayName),
              agenda,
              transcript,
              decisions: finalDecisions,
              actionItems: finalItems,
              summary: finalSummary || 'Meeting ended. Review the transcript and action items below.',
              status: finalStatus,
              mode: meetingModeRef.current,
              debateRounds: meetingModeRef.current === 'debate' ? debateRounds : undefined,
              rollingSummary: buildCompactRollingSummary(transcript),
              stopReason: stopReasonRef.current,
              startedAt: startedAt || new Date().toISOString(),
              endedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              turnCount: transcript.filter((t) => t.speakerType !== 'system').length,
            }
          : null;
      setEnding(false);
      setMeetingPaused(false);
      setDebateCompleted(false);
      setDebatePausedForUser(false);
      setDebateStepStatus(null);
      setDebateStances({});
      debatePlanRef.current = [];
      debateCursorRef.current = 0;
      debateRecordIdRef.current = null;
      pausedAtRef.current = null;
      pausedAccumMsRef.current = 0;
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
      if (completedRecord) {
        setViewingHistory(completedRecord);
      }
      if (savedOk) {
        onNotify(
          'success',
          `${meetingModeRef.current === 'debate' ? 'Debate' : 'Meeting'} ended and results saved to workspace history.`
        );
      } else {
        onNotify('warning', 'Meeting ended. Results are shown below (server history save unavailable).');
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
    if (speech.isListening && (targetSpeaker === 'all' || targetSpeaker === id)) return 'listening';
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
    let activeTurn: MeetingCaptionItem | undefined;
    for (let i = transcript.length - 1; i >= 0; i -= 1) {
      if (transcript[i].speakerType !== 'system') {
        activeTurn = transcript[i];
        break;
      }
    }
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
  if (!meetingActive && roomViewMode === 'live') {
    return (
      <div className="space-y-6 pb-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-[#1E2942] pb-4">
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Meetings &amp; Voice Calls
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Collaborate with teammates in real time over WebRTC audio/video, share notes, assign tasks, or switch to the turn-based AI Avatar Studio fallback.
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Meeting mode"
            className="inline-flex rounded-xl border border-slate-200 dark:border-[#23314F] bg-slate-100 dark:bg-[#0B1221] p-1 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected="true"
              onClick={() => setRoomViewMode('live')}
              className="min-h-[40px] rounded-lg bg-white dark:bg-[#17223B] text-slate-900 dark:text-white px-3.5 py-2 text-xs font-semibold shadow-sm whitespace-nowrap cursor-pointer"
            >
              Live Room Meetings
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="false"
              onClick={() => setRoomViewMode('ai_fallback')}
              className="min-h-[40px] rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-3.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              AI Avatar Studio (Fallback)
            </button>
          </div>
        </div>

        <LiveRoomMeetingsPanel
          workspaceId={workspace.id}
          actorRole={actorRole}
          isAuthenticated={Boolean(user)}
          agents={agents}
          members={members}
          projects={projects}
          tasks={tasks}
          onCreateTask={onCreateTask}
          onNotify={onNotify}
        />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // PRE-MEETING LOBBY (TURN-BASED AI AVATAR FALLBACK)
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

    const joinDisabled = !canManage || busy;

    return (
      <div className="space-y-6 pb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0B1221] px-4 py-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">AI Avatar Studio (Turn-Based Fallback)</strong> — Single-user scripted/TTS meeting with AI avatars. For real-time multi-human audio/video calls, switch to Live Room Meetings.
          </div>
          <div
            role="tablist"
            aria-label="Meeting mode"
            className="inline-flex rounded-xl border border-slate-200 dark:border-[#23314F] bg-white dark:bg-[#0F1629] p-1 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected="false"
              onClick={() => setRoomViewMode('live')}
              className="min-h-[40px] rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-3.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              Live Room Meetings
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="true"
              onClick={() => setRoomViewMode('ai_fallback')}
              className="min-h-[40px] rounded-lg bg-violet-600 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              AI Avatar Studio (Fallback)
            </button>
          </div>
        </div>

        {/* Clean Pre-Meeting Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 dark:border-[#1E2942] pb-4">
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              AI Team Meeting (Turn-Based Fallback)
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Meet with your AI Manager and selected team using turn-based voice or text. Only text transcripts and decisions are saved.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Single-user AI Avatar Studio · Engine: AI Engine ({statusInfo?.ttsModel || 'ai-voice'}) with Browser Speech fallback · Use Live Room Meetings above for multi-user WebRTC calls.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={joinDisabled}
              onClick={() => void handleStartMeeting('room')}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                meetingMode === 'room'
                  ? 'bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-950/25'
                  : 'border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#0D1426] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B]'
              }`}
            >
              {busy && meetingMode === 'room' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Video className="h-4 w-4" />
              )}
              Room Meeting
            </button>
            <button
              type="button"
              disabled={joinDisabled}
              onClick={() => {
                if (meetingMode === 'debate' && objective.trim().length >= 4 && activeAgents.length >= 2) {
                  void handleStartMeeting('debate');
                  return;
                }
                setMeetingMode('debate');
                setErrorMsg(null);
                window.setTimeout(() => {
                  setupSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  objectiveInputRef.current?.focus();
                }, 60);
              }}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                meetingMode === 'debate'
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-950/30'
                  : 'border border-violet-300 dark:border-violet-700/70 bg-violet-50 dark:bg-violet-950/40 text-violet-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/50'
              }`}
            >
              {busy && meetingMode === 'debate' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MessageSquare className="h-4 w-4" />
              )}
              Debate Meeting
            </button>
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

        {/* Selectable Room Mode Pills */}
        <div
          role="group"
          aria-label="Room mode selector"
          className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0D1426] p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            {ROOM_MODE_OPTIONS.map((opt) => {
              const active = roomMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setRoomMode(opt.id);
                    if (opt.id === 'chill' && language === 'en-US') {
                      setLanguage('hinglish');
                    }
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center justify-center min-h-[38px] rounded-full border px-4 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                    active
                      ? opt.activeClass
                      : 'border-slate-200 dark:border-[#23314F] bg-slate-50 dark:bg-[#090E1C] text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
            {getRoomModeMeta(roomMode).subtitle}
          </p>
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
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/80 dark:bg-[#0F1629] px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
            Your workspace role is <strong>{actorRole}</strong>. You can view saved meeting history, summaries, and transcripts on the right. Guests and Viewers cannot host, end, or delete meetings.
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
            {/* Step 1: Meeting Mode & Topic */}
            <section
              ref={setupSectionRef}
              className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0D1426] p-5 space-y-4 scroll-mt-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {meetingMode === 'debate'
                      ? '1. Debate topic & mode'
                      : '1. What do you want to discuss?'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {meetingMode === 'debate'
                      ? 'Both modes share the same live voice room, AI avatars, mic, and saved history.'
                      : 'Give your AI team a short goal so they can prepare and stay focused.'}
                  </p>
                </div>

                <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#23314F] bg-slate-100 dark:bg-[#090E1C] p-1 shrink-0 self-start">
                  <button
                    type="button"
                    onClick={() => {
                      setMeetingMode('room');
                      setErrorMsg(null);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      meetingMode === 'room'
                        ? 'bg-violet-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Room Meeting
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMeetingMode('debate');
                      setErrorMsg(null);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      meetingMode === 'debate'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Debate Meeting
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="mtg-obj" className="sr-only">
                    Meeting objective
                  </label>
                  <textarea
                    ref={objectiveInputRef}
                    id="mtg-obj"
                    rows={2}
                    value={objective}
                    onChange={(e) => {
                      setObjective(e.target.value);
                      if (errorMsg && e.target.value.trim().length >= 3) setErrorMsg(null);
                    }}
                    placeholder={
                      meetingMode === 'debate'
                        ? 'e.g. Should we launch a free tier or paid-only plan first?'
                        : getRoomModeMeta(roomMode).placeholder
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-3.5 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                    {meetingMode === 'debate'
                      ? 'Debate ideas:'
                      : roomMode === 'chill'
                      ? 'Hangout ideas:'
                      : roomMode === 'study'
                      ? 'Study prompts:'
                      : 'Quick topics:'}
                  </span>
                  {(meetingMode === 'debate'
                    ? QUICK_DEBATE_PRESETS
                    : roomMode === 'chill'
                    ? CHILL_TOPIC_PRESETS
                    : roomMode === 'study'
                    ? STUDY_TOPIC_PRESETS
                    : QUICK_TOPIC_PRESETS
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setObjective(preset)}
                      className="rounded-lg border border-slate-200 dark:border-[#23314F] bg-slate-50 dark:bg-[#090E1C] hover:border-violet-400 dark:hover:border-violet-500 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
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
                          <option value="gemini_tts">AI Engine</option>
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
                    2. Select an AI Team ({selectedAgentIds.length}/{maxParticipants} members)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pick an existing AI Team to load its members and goal in one click, or toggle individual agents below. AI Team Manager always joins to coordinate.
                  </p>
                </div>
              </div>

              {availableTeams.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Workspace AI Teams
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {availableTeams.map((team) => {
                      const isActiveTeam = selectedTeamId === team.id;
                      const memberCount = team.members.filter((m) =>
                        agents.some((a) => a.id === m.agentId)
                      ).length;
                      return (
                        <button
                          key={team.id}
                          type="button"
                          onClick={() => handleSelectAITeam(team)}
                          className={`rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer ${
                            isActiveTeam
                              ? 'border-violet-500 bg-violet-50/80 dark:bg-violet-950/35'
                              : 'border-slate-200 dark:border-[#1E2942] bg-slate-50/60 dark:bg-[#090E1C] hover:border-violet-400 dark:hover:border-violet-500/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {team.name}
                            </span>
                            <span className="text-[11px] font-medium text-violet-700 dark:text-violet-300 shrink-0">
                              {memberCount} AI
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                            {team.goal || `${team.category} team led by ${team.leaderName}`}
                          </p>
                          {team.members.length > 0 && (
                            <div className="flex items-center gap-1 mt-2">
                              {team.members.slice(0, 5).map((m) => (
                                <span
                                  key={m.agentId}
                                  title={`${m.agentName} (${m.assignedRole})`}
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${getAgentAvatarTone(
                                    m.agentId
                                  )}`}
                                >
                                  {getAgentInitials(m.agentName)}
                                </span>
                              ))}
                              {team.members.length > 5 && (
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 ml-1">
                                  +{team.members.length - 5}
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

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

              {meetingMode === 'debate' && (
                <div className="pt-4 border-t border-slate-200 dark:border-[#1E2942] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Debate Rounds &amp; Speaking Order
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Agents speak one at a time in order; fewer rounds use less AI quota.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-[#23314F] bg-slate-50 dark:bg-[#090E1C] p-1">
                      {([1, 2, 3] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setDebateRounds(r)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                            debateRounds === r
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          {r} {r === 1 ? 'Round' : 'Rounds'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {activeAgents.length > 0 && (
                    <div className="space-y-1.5">
                      {activeAgents.map((ag, idx) => {
                        const idt = getAgentIdentity(ag);
                        return (
                          <div
                            key={ag.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] px-3 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400 w-5 shrink-0">
                                #{idx + 1}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-white truncate">
                                {idt.displayName}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                                · {idt.roleTitle}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSelectedAgent(ag.id, -1)}
                                aria-label={`Move ${idt.displayName} up`}
                                className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === activeAgents.length - 1}
                                onClick={() => moveSelectedAgent(ag.id, 1)}
                                aria-label={`Move ${idt.displayName} down`}
                                className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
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
                disabled={joinDisabled || quotaCooldownSec > 0}
                onClick={() => void handleStartMeeting(meetingMode)}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl disabled:opacity-50 px-8 py-3 text-base font-semibold text-white shadow-lg whitespace-nowrap cursor-pointer ${
                  meetingMode === 'debate'
                    ? 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-900/30'
                    : 'bg-violet-600 hover:bg-violet-500 shadow-violet-900/30'
                }`}
              >
                {busy ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : meetingMode === 'debate' ? (
                  <MessageSquare className="h-5 w-5" />
                ) : (
                  <Video className="h-5 w-5" />
                )}
                {quotaCooldownSec > 0
                  ? `Wait ${quotaCooldownSec}s (Quota)`
                  : meetingMode === 'debate'
                  ? 'Start Debate Meeting'
                  : 'Join Room Meeting'}
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {meetingMode === 'debate'
                  ? objective.trim().length < 4
                    ? 'Enter a debate topic above to begin.'
                    : selectedAgentIds.length < 2
                    ? 'Select at least 2 AI team members for a debate.'
                    : `${selectedAgentIds.length} AI debaters · ${debateRounds} round(s) · AI Manager moderates live.`
                  : objective.trim().length < 3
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
                  Past meetings and debates appear here with transcripts, decisions, and tasks.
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
                            {m.mode === 'debate' ? 'Debate · ' : 'Room · '}
                            {new Date(m.startedAt).toLocaleDateString()} · {m.turnCount} turns · {m.status}
                            {m.stopReason === 'quota_limit' ? ' (quota paused)' : ''}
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
                        {canManage &&
                          (isManagerOrAbove || (Boolean(user?.id) && m.createdByUid === user?.id)) && (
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
                {viewingHistory.participantNames && viewingHistory.participantNames.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-300">AI Participants</div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                      <span className="rounded-md border border-violet-700/50 bg-violet-950/50 px-2 py-0.5 text-violet-200">
                        AI Team Manager
                      </span>
                      {viewingHistory.participantNames.map((nm) => (
                        <span
                          key={nm}
                          className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200"
                        >
                          {nm}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {(() => {
                  const pts = extractDiscussionPoints(viewingHistory.transcript);
                  if (pts.length === 0) return null;
                  return (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-cyan-300">
                        Important Discussion Points ({pts.length})
                      </div>
                      {pts.map((pt, idx) => (
                        <div
                          key={`${pt.speaker}-${idx}`}
                          className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 text-xs text-slate-200"
                        >
                          <span className="font-semibold text-cyan-200">{pt.speaker}</span>
                          {pt.role ? <span className="text-slate-400"> ({pt.role})</span> : null}:{' '}
                          {pt.point}
                        </div>
                      ))}
                    </div>
                  );
                })()}
                {viewingHistory.decisions.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-emerald-300">Decisions Made ({viewingHistory.decisions.length})</div>
                    {viewingHistory.decisions.map((d) => (
                      <div key={d.id} className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 text-xs text-slate-200">
                        • {d.text}{d.owner ? ` (${d.owner})` : ''}
                      </div>
                    ))}
                  </div>
                )}
                {viewingHistory.actionItems.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-amber-300">
                      Assigned Tasks &amp; Pending Actions ({viewingHistory.actionItems.filter((a) => !a.createdInWorkspace).length} pending)
                    </div>
                    {viewingHistory.actionItems.map((it) => (
                      <div key={it.id} className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-white">{it.title}</div>
                          <div className="text-[11px] text-slate-400">{it.description}</div>
                          <div className="text-[10px] text-slate-400">
                            Responsible: <span className="text-slate-200">{it.assigneeRole || 'AI Team'}</span> · Priority: <span className="text-slate-200">{it.priority}</span> · Status: <span className={it.createdInWorkspace ? 'text-emerald-400' : 'text-amber-300'}>{it.createdInWorkspace ? 'Task created' : 'Pending action'}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={it.createdInWorkspace}
                          onClick={() => handleCreateSingleTask(it, 'history')}
                          className="shrink-0 min-h-[36px] rounded-lg bg-violet-600 disabled:bg-emerald-700/50 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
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
              <>
                {!showAllTranscript && transcript.length > 60 && (
                  <button
                    type="button"
                    onClick={() => setShowAllTranscript(true)}
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-900/60 px-3 py-2 text-[11px] font-medium text-violet-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Show {transcript.length - 60} earlier turns
                  </button>
                )}
                {(showAllTranscript || transcript.length <= 60 ? transcript : transcript.slice(-60)).map((t) => (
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
                      Audio: {t.audioEngine === 'gemini_tts' ? `AI Engine (${t.voiceName || 'AI'})` : t.audioEngine === 'browser_tts' ? 'Browser Speech' : 'Text only'}
                    </div>
                  )}
                </div>
                ))}
              </>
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
                    <div className="text-[10px] text-slate-400">
                      Owner: <span className="text-slate-200">{it.assigneeRole || 'AI Team'}</span> · {it.priority} · {it.createdInWorkspace ? <span className="text-emerald-400">Created</span> : <span className="text-amber-300">Pending</span>}
                    </div>
                    <button
                      type="button"
                      disabled={it.createdInWorkspace}
                      onClick={() => handleCreateSingleTask(it, 'live')}
                      className="min-h-[36px] rounded-lg bg-violet-600 disabled:bg-emerald-700/60 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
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
    if (meetingPaused) return { text: 'Meeting paused — tap Resume to continue', tone: 'muted' as const };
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
              {title.trim() || objective.trim() || (meetingMode === 'debate' ? 'AI Debate Meeting' : 'AI Team Meeting')}
            </h1>
            <span className="text-[11px] font-semibold text-indigo-300 shrink-0 hidden sm:inline">
              {meetingMode === 'debate'
                ? `Debate · ${debateRecord?.currentRound || 1}/${debateRounds}`
                : 'Room'}
            </span>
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
            {ttsCooldownActive
              ? 'Browser Speech'
              : audio.activeEngineUsed === 'gemini_tts' || preferEngine === 'gemini_tts'
              ? 'AI Engine'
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

      {/* Live Room Mode Switcher Pills */}
      {meetingMode === 'room' && (
        <div
          role="group"
          aria-label="Active room mode"
          className="px-3 sm:px-5 py-2 border-b border-slate-800/80 bg-[#080D1B] flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {ROOM_MODE_OPTIONS.map((opt) => {
              const active = roomMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setRoomMode(opt.id);
                    onNotify('info', `Switched room mode to ${opt.label}`);
                  }}
                  className={`inline-flex items-center justify-center min-h-[32px] rounded-full border px-3 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer transition-all ${
                    active
                      ? opt.liveActiveClass
                      : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  <span className="sm:hidden">{opt.shortLabel}</span>
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>
          <span className="hidden md:inline text-[11px] text-slate-400">
            Single-call gemini-3.5-flash-lite · {getRoomModeMeta(roomMode).subtitle}
          </span>
        </div>
      )}

      {/* Quota Cooldown Banner (honest 429 recovery) */}
      {quotaCooldownSec > 0 && (
        <div
          role="status"
          className="px-4 py-2.5 bg-amber-950/75 border-b border-amber-700/70 text-xs sm:text-sm text-amber-100 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-4 w-4 text-amber-300 shrink-0" />
            <span>
              AI quota cooldown active — next request available in{' '}
              <strong className="font-mono tabular-nums">{quotaCooldownSec}s</strong>. Your meeting is safely open.
            </span>
          </div>
        </div>
      )}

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
          <span className="truncate">
            {debateStepStatus && meetingMode === 'debate' && !audio.activeSpeakerId && !respondingSpeakerId
              ? debateStepStatus
              : activeSpeakerLabel.text}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {meetingMode === 'debate' &&
            debateCompleted && (
              <button
                type="button"
                onClick={() => void handleEndMeeting({ skipExtract: true })}
                className="inline-flex items-center gap-1 min-h-[32px] rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="h-3 w-3" />
                View Results
              </button>
            )}
          {meetingMode === 'debate' &&
            !debateCompleted &&
            (debatePausedForUser || (meetingPaused && quotaCooldownSec === 0)) &&
            debateCursorRef.current < debatePlanRef.current.length && (
              <button
                type="button"
                disabled={busy || quotaCooldownSec > 0}
                onClick={handleResumeDebate}
                className="inline-flex items-center gap-1 min-h-[32px] rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Resume Debate
              </button>
            )}
          {(audio.activeSpeakerId || busy) && (
            <button
              type="button"
              onClick={handleInterrupt}
              className="inline-flex items-center gap-1 min-h-[32px] rounded-lg bg-amber-600 hover:bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop AI
            </button>
          )}
        </div>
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
              onSelect={handleSelectTargetSpeaker}
            />

            {/* Invited AI Agent Avatars */}
            {activeAgents.map((ag) => {
              const idt = getAgentIdentity(ag);
              const stance = meetingMode === 'debate' ? debateStances[ag.id] : undefined;
              return (
                <MeetingAvatar
                  key={ag.id}
                  agentKey={ag.id}
                  name={idt.displayName}
                  role={stance ? `${idt.roleTitle} · ${stance}` : idt.roleTitle}
                  personalityLabel={idt.personalityLabel}
                  voiceName={idt.voiceName}
                  avatarConfig={idt.avatarConfig}
                  state={getAvatarState(ag.id)}
                  audioLevel={audio.activeSpeakerId === ag.id ? audio.outputLevel : 0}
                  audioEngine={audio.activeSpeakerId === ag.id ? audio.activeEngineUsed : null}
                  isSelectedTarget={targetSpeaker === ag.id}
                  onSelect={handleSelectTargetSpeaker}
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
                        · {latestCaption.engine === 'gemini_tts' ? 'AI Engine' : latestCaption.engine === 'browser_tts' ? 'Browser Speech' : 'Text only'}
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

          {/* Text Fallback Notice when Mic is Denied / Unavailable / Unsupported */}
          {(speech.permissionState === 'blocked' ||
            speech.permissionState === 'denied' ||
            speech.permissionState === 'unavailable' ||
            speech.permissionState === 'unsupported' ||
            speech.permissionState === 'insecure_context') && (
            <div className="rounded-lg border border-amber-700/50 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
              {speech.permissionState === 'blocked' || speech.permissionState === 'denied'
                ? 'Microphone access is blocked/denied in this browser. Allow mic permission in browser settings, or continue talking by typing below.'
                : speech.permissionState === 'unavailable'
                ? 'No microphone detected on this device. You can continue the meeting normally using text below.'
                : speech.permissionState === 'insecure_context'
                ? 'Voice input requires HTTPS. Use the text message box below to collaborate with your AI team.'
                : 'Speech recognition is not supported in this browser. Type your message below to continue.'}
            </div>
          )}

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
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-white sm:max-w-[175px]"
            >
              <option value="all">@All Team</option>
              <option value="manager">@AI Manager</option>
              {activeAgents.map((a) => {
                const idt = getAgentIdentity(a);
                return (
                  <option key={a.id} value={a.id}>
                    @{idt.displayName}
                  </option>
                );
              })}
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
              : speech.permissionState === 'blocked' || speech.permissionState === 'denied'
              ? 'bg-amber-900/70 hover:bg-amber-800 text-amber-100 border border-amber-700/60'
              : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
        >
          {speech.isListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span>
            {speech.isListening
              ? 'Mic ON'
              : speech.permissionState === 'blocked' || speech.permissionState === 'denied'
              ? 'Mic Blocked'
              : speech.permissionState === 'unavailable'
              ? 'No Mic'
              : speech.permissionState === 'unsupported'
              ? 'Text Only'
              : 'Mic OFF'}
          </span>
        </button>

        <button
          type="button"
          disabled={meetingPaused && quotaCooldownSec > 0}
          onClick={handleTogglePauseMeeting}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${
            meetingPaused
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
              : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
          aria-label={meetingPaused ? 'Resume meeting' : 'Pause meeting'}
        >
          {meetingPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          <span>{meetingPaused ? (quotaCooldownSec > 0 ? `Wait ${quotaCooldownSec}s` : 'Resume') : 'Pause'}</span>
        </button>

        {meetingMode === 'debate' && !debateCompleted && debateRecordIdRef.current && (
          <button
            type="button"
            disabled={quotaCooldownSec > 0}
            onClick={handleConcludeDebateNow}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Conclude</span>
          </button>
        )}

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
                  <option value="gemini_tts">AI Engine (Real AI Audio + Amplitude Sync)</option>
                  <option value="browser_tts">Browser SpeechSynthesis (Local Fallback)</option>
                </select>
              </div>
              <p className="text-[11px] text-slate-400 pt-1">
                No audio or video is recorded or uploaded to storage. Speech synthesis uses your configured server AI Engine key securely without exposing secrets.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
