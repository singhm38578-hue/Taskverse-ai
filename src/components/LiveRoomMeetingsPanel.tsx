import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckSquare,
  FileText,
  Info,
  Loader2,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  Pin,
  Plus,
  Send,
  Sparkles,
  UserMinus,
  UserPlus,
  Users,
  Video,
  VideoOff,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AIAgent, HumanMember, Project, TaskItem, WorkspaceRole } from '../types';
import { useRealtimeRtc } from '../lib/realtimeRtcClient';
import {
  cardClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui';

type SideTab = 'chat' | 'work' | 'participants' | 'ai';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function VideoTile({
  stream,
  name,
  role,
  isLocal,
  micEnabled,
  cameraEnabled,
  screenSharing,
  connectionState,
  hostMuted,
  isActiveSpeaker,
  canHostManage,
  onMuteToggle,
  onRemove,
}: {
  stream: MediaStream | null;
  name: string;
  role: string;
  isLocal: boolean;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  connectionState: string;
  hostMuted: boolean;
  isActiveSpeaker: boolean;
  canHostManage: boolean;
  onMuteToggle?: () => void;
  onRemove?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === 'live'));

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      if (el.srcObject !== stream) el.srcObject = stream;
      void el.play().catch(() => undefined);
    } else {
      el.srcObject = null;
    }
  }, [stream]);

  const initials = (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={`relative aspect-video rounded-xl overflow-hidden border bg-slate-900 flex items-center justify-center transition-colors ${
        isActiveSpeaker
          ? 'border-emerald-400 ring-2 ring-emerald-400/50'
          : 'border-slate-700/80'
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`h-full w-full object-cover ${hasVideo && (cameraEnabled || screenSharing) ? 'block' : 'hidden'}`}
      />

      {(!hasVideo || (!cameraEnabled && !screenSharing)) && (
        <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
          <div className="h-14 w-14 rounded-full bg-violet-600/85 text-white text-lg font-semibold flex items-center justify-center">
            {initials || '?'}
          </div>
          <span className="text-xs text-slate-300">{isLocal ? 'Camera off (You)' : 'Audio only'}</span>
        </div>
      )}

      {/* Top status line */}
      <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="rounded-md bg-slate-950/75 px-2 py-0.5 text-slate-100 font-medium truncate max-w-[65%]">
          {name} {isLocal ? '(You)' : ''}
        </span>
        <span className="rounded-md bg-slate-950/75 px-2 py-0.5 text-slate-200 tabular-nums shrink-0">
          {screenSharing ? 'Sharing' : connectionState}
        </span>
      </div>

      {/* Bottom mic + host controls */}
      <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-950/75 px-2 py-1 text-[11px] text-slate-200">
          {micEnabled && !hostMuted ? (
            <Mic className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <MicOff className="h-3.5 w-3.5 text-rose-400" />
          )}
          <span>{hostMuted ? 'Host muted' : role}</span>
        </span>

        {canHostManage && !isLocal && (
          <div className="flex items-center gap-1.5">
            {onMuteToggle && (
              <button
                type="button"
                onClick={onMuteToggle}
                aria-label={hostMuted ? `Unmute ${name}` : `Mute ${name}`}
                className="min-h-[32px] min-w-[32px] rounded-lg bg-slate-950/80 hover:bg-slate-800 text-slate-100 inline-flex items-center justify-center cursor-pointer"
              >
                {hostMuted ? <Mic className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                aria-label={`Remove ${name} from meeting`}
                className="min-h-[32px] min-w-[32px] rounded-lg bg-rose-700/85 hover:bg-rose-600 text-white inline-flex items-center justify-center cursor-pointer"
              >
                <UserMinus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function LiveRoomMeetingsPanel({
  workspaceId,
  actorRole,
  isAuthenticated,
  agents,
  members,
  projects,
  tasks,
  onCreateTask,
  onNotify,
}: {
  workspaceId: string;
  actorRole: WorkspaceRole;
  isAuthenticated: boolean;
  agents: AIAgent[];
  members: HumanMember[];
  projects: Project[];
  tasks: TaskItem[];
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
  onNotify: (tone: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const rtc = useRealtimeRtc();
  const isManagerOrAbove = actorRole === 'Owner' || actorRole === 'Admin' || actorRole === 'Manager';
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  // Lobby creation state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [joinIdInput, setJoinIdInput] = useState('');
  const [joinWithVideo, setJoinWithVideo] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  // Active meeting state
  const [sideTab, setSideTab] = useState<SideTab>('chat');
  const [chatText, setChatText] = useState('');
  const [chatLinkedProjectId, setChatLinkedProjectId] = useState('');
  const [chatLinkedTaskId, setChatLinkedTaskId] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [suggestedActions, setSuggestedActions] = useState<
    { title: string; description?: string; assigneeRole?: string; priority?: string }[]
  >([]);
  const [isDictating, setIsDictating] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Task creation during meeting
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskPriority, setTaskPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [pinProjectId, setPinProjectId] = useState('');
  const [pinTaskId, setPinTaskId] = useState('');

  const activeMeeting = rtc.activeMeeting;
  const isHost = Boolean(
    activeMeeting && rtc.self && activeMeeting.hostUid === rtc.self.uid
  );
  const canHostManage = isHost || isManagerOrAbove;

  useEffect(() => {
    if (activeMeeting) {
      setNotesDraft(activeMeeting.notes || '');
    }
  }, [activeMeeting?.id, activeMeeting?.notes]);

  const toggleEmailSelection = (email: string) => {
    const lower = email.toLowerCase();
    setSelectedEmails((prev) =>
      prev.includes(lower) ? prev.filter((e) => e !== lower) : [...prev, lower]
    );
  };

  const toggleAgentSelection = (id: string) => {
    setSelectedAgentIds((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const handleCreateAndJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onNotify('warning', 'Sign in to create a real-time room meeting.');
      return;
    }
    if (title.trim().length < 2) {
      onNotify('warning', 'Enter a meeting title first.');
      return;
    }
    setCreating(true);
    try {
      const created = await rtc.createMeeting({
        title: title.trim(),
        description: description.trim(),
        isPrivate,
        invitedEmails: selectedEmails,
        invitedAgentIds: selectedAgentIds,
      });
      if (created) {
        setTitle('');
        setDescription('');
        setSelectedEmails([]);
        setSelectedAgentIds([]);
        await rtc.joinMeeting(created.id, { withVideo: joinWithVideo });
      }
    } finally {
      setCreating(false);
    }
  };

  const handleJoinMeeting = async (meetingId: string) => {
    if (!isAuthenticated) {
      onNotify('warning', 'Sign in to join real-time room meetings.');
      return;
    }
    const cleanId = meetingId.trim();
    if (!cleanId) return;
    setJoiningId(cleanId);
    try {
      await rtc.joinMeeting(cleanId, { withVideo: joinWithVideo });
    } finally {
      setJoiningId(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const text = chatText.trim();
    setChatText('');
    await rtc.sendMeetingChat(text, {
      linkedProjectId: chatLinkedProjectId || undefined,
      linkedTaskId: chatLinkedTaskId || undefined,
    });
  };

  const startVoiceDictation = (target: 'chat' | 'ai') => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onNotify('info', 'Voice dictation is not supported on this browser.');
      return;
    }
    if (isDictating && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsDictating(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          if (target === 'ai') setAiPrompt((prev) => `${prev ? `${prev} ` : ''}${transcript}`);
          else setChatText((prev) => `${prev ? `${prev} ` : ''}${transcript}`);
        }
      };
      rec.onerror = () => {
        setIsDictating(false);
      };
      rec.onend = () => {
        setIsDictating(false);
      };
      recognitionRef.current = rec;
      setIsDictating(true);
      rec.start();
    } catch {
      setIsDictating(false);
      onNotify('warning', 'Could not start browser voice dictation.');
    }
  };

  const handleCreateTaskInMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const member = members.find((m) => m.id === taskAssigneeId) || members[0];
    const assigneeName = member?.name || rtc.self?.name || 'Workspace Member';
    const assigneeId = member?.id || rtc.self?.uid || 'unassigned';

    onCreateTask({
      title: taskTitle.trim(),
      description: activeMeeting
        ? `Assigned during live meeting "${activeMeeting.title}" (${activeMeeting.id}).`
        : 'Assigned during live meeting.',
      assigneeType: 'human',
      assigneeId,
      assigneeName,
      priority: taskPriority,
      dueDate: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
      demoCreditsEstimated: 1,
      requiresHumanApproval: false,
    });

    await rtc.addMeetingAction({
      title: taskTitle.trim(),
      assigneeName,
      assigneeEmail: member?.email,
      priority: taskPriority,
      createdInWorkspace: true,
    });

    setTaskTitle('');
    onNotify('success', `Task assigned to ${assigneeName} and synced with meeting action items.`);
  };

  const handleAddSuggestedTask = async (item: {
    title: string;
    description?: string;
    priority?: string;
  }) => {
    const member = members[0];
    const prio =
      item.priority === 'Urgent' || item.priority === 'High' || item.priority === 'Low'
        ? item.priority
        : 'Medium';
    onCreateTask({
      title: item.title,
      description: item.description || `Suggested by AI Team Manager during "${activeMeeting?.title || 'meeting'}".`,
      assigneeType: 'human',
      assigneeId: member?.id || rtc.self?.uid || 'unassigned',
      assigneeName: member?.name || rtc.self?.name || 'Workspace Member',
      priority: prio,
      dueDate: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
      demoCreditsEstimated: 1,
      requiresHumanApproval: false,
    });
    await rtc.addMeetingAction({
      title: item.title,
      assigneeName: member?.name || rtc.self?.name,
      assigneeEmail: member?.email,
      priority: prio,
      createdInWorkspace: true,
    });
    onNotify('success', `Added "${item.title}" as a workspace task.`);
  };

  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() || !activeMeeting) return;
    const invitedAgents = agents.filter((a) => activeMeeting.invitedAgentIds.includes(a.id));
    const agentsToAsk = invitedAgents.length > 0 ? invitedAgents : agents.slice(0, 2);
    if (agentsToAsk.length === 0) {
      onNotify('warning', 'No AI agents available in this workspace yet.');
      return;
    }
    setAiBusy(true);
    try {
      const prompt = aiPrompt.trim();
      setAiPrompt('');
      await rtc.askMeetingAI(
        prompt,
        agentsToAsk.map((a) => ({
          id: a.id,
          name: a.name,
          role: a.role,
          instructions: a.instructions,
        })),
        {
          workspaceId,
          projects: projects.slice(0, 8).map((p) => ({ id: p.id, name: p.name, status: p.status })),
          tasks: tasks.slice(0, 12).map((t) => ({ id: t.id, title: t.title, status: t.status, assigneeName: t.assigneeName })),
        }
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleSummarize = async () => {
    setSummaryBusy(true);
    try {
      const result = await rtc.summarizeMeetingAI();
      if (result) {
        setSuggestedActions(result.suggestedActionItems || []);
        onNotify('success', 'AI Team Manager summary generated.');
      }
    } finally {
      setSummaryBusy(false);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeeting || !inviteEmail.trim()) return;
    const ok = await rtc.inviteToMeeting(activeMeeting.id, inviteEmail.trim());
    if (ok) setInviteEmail('');
  };

  // ---------------------------------------------------------------------------
  // ACTIVE LIVE ROOM MEETING VIEW
  // ---------------------------------------------------------------------------
  if (activeMeeting) {
    const invitedAgents = agents.filter((a) => activeMeeting.invitedAgentIds.includes(a.id));
    const assignedTasksInMeeting = tasks.filter(
      (t) =>
        activeMeeting.references.some((r) => r.kind === 'task' && r.refId === t.id) ||
        t.description?.includes(activeMeeting.id)
    );

    return (
      <div className="space-y-4">
        {/* Top room header */}
        <div className={`${cardClass()} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeMeeting.title}
              </h2>
              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                {rtc.streamConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5 text-amber-500" />}
                {rtc.streamConnected ? 'Live' : 'Reconnecting'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Meeting ID: {activeMeeting.id} · Host: {activeMeeting.hostName} · {activeMeeting.participants.length} participant{activeMeeting.participants.length === 1 ? '' : 's'}
              {activeMeeting.isPrivate ? ' · Private' : ' · Workspace'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void rtc.leaveMeeting()}
              className={`${secondaryButtonClass()} min-h-[44px]`}
            >
              <LogOut className="h-4 w-4" />
              Leave
            </button>
            {canHostManage && (
              <button
                type="button"
                onClick={() => void rtc.endMeeting(activeMeeting.id)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-2 text-sm font-medium text-white cursor-pointer"
              >
                <PhoneOff className="h-4 w-4" />
                End Meeting
              </button>
            )}
          </div>
        </div>

        {/* Honest connectivity / AI mode strip */}
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0B1221] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
          <Info className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400 mt-0.5" />
          <span>
            Human audio/video uses real peer-to-peer WebRTC ({rtc.iceConfig.turnConfigured ? 'STUN + TURN relay' : 'free public STUN only — strict carrier NATs may need optional TURN'}). AI agents reply as context-aware text inside chat (real-time bidirectional AI voice is not configured).
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
          {/* Video / Audio Grid + Control Bar */}
          <div className="xl:col-span-2 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeMeeting.participants.map((p) => {
                const isLocal = Boolean(rtc.self && p.uid === rtc.self.uid);
                const stream = isLocal ? rtc.localMeetingStream : rtc.remoteMeetingStreams[p.uid] || null;
                return (
                  <VideoTile
                    key={p.uid}
                    stream={stream}
                    name={p.name}
                    role={p.role}
                    isLocal={isLocal}
                    micEnabled={isLocal ? rtc.meetingMicOn : p.micEnabled}
                    cameraEnabled={isLocal ? rtc.meetingCamOn : p.cameraEnabled}
                    screenSharing={isLocal ? rtc.meetingScreenOn : p.screenSharing}
                    connectionState={p.connectionState}
                    hostMuted={p.hostMuted}
                    isActiveSpeaker={rtc.activeSpeakerUid === p.uid}
                    canHostManage={canHostManage}
                    onMuteToggle={() =>
                      void rtc.manageMeetingParticipant(p.uid, p.hostMuted ? 'unmute' : 'mute')
                    }
                    onRemove={() => void rtc.manageMeetingParticipant(p.uid, 'remove')}
                  />
                );
              })}
            </div>

            {/* Bottom Control Bar */}
            <div className={`${cardClass()} p-3 flex flex-wrap items-center justify-center gap-2 sm:gap-3`}>
              <button
                type="button"
                onClick={() => void rtc.toggleMeetingMic()}
                className={`min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-medium cursor-pointer ${
                  rtc.meetingMicOn
                    ? 'border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#131C33] text-slate-900 dark:text-slate-100'
                    : 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                {rtc.meetingMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                <span>{rtc.meetingMicOn ? 'Mic On' : 'Muted'}</span>
              </button>

              <button
                type="button"
                onClick={() => void rtc.toggleMeetingCamera()}
                className={`min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-medium cursor-pointer ${
                  rtc.meetingCamOn
                    ? 'border-violet-400 bg-violet-50 text-violet-800 dark:border-violet-600 dark:bg-violet-950/40 dark:text-violet-200'
                    : 'border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#131C33] text-slate-900 dark:text-slate-100'
                }`}
              >
                {rtc.meetingCamOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                <span>{rtc.meetingCamOn ? 'Cam On' : 'Cam Off'}</span>
              </button>

              <button
                type="button"
                disabled={!rtc.screenShareSupported}
                title={rtc.screenShareSupported ? 'Share your screen' : 'Screen sharing is not supported on this browser'}
                onClick={() => void rtc.toggleMeetingScreenShare()}
                className={`min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  rtc.meetingScreenOn
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#131C33] text-slate-900 dark:text-slate-100'
                }`}
              >
                {rtc.meetingScreenOn ? <MonitorOff className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
                <span>{rtc.meetingScreenOn ? 'Stop Share' : 'Share Screen'}</span>
              </button>
            </div>
          </div>

          {/* Right Collaboration Panel */}
          <div className={`${cardClass()} flex flex-col max-h-[680px] overflow-hidden`}>
            <div className="grid grid-cols-4 border-b border-slate-200 dark:border-[#1E2942] text-xs font-medium">
              {([
                { id: 'chat', label: 'Chat', icon: MessageSquare },
                { id: 'work', label: 'Work', icon: CheckSquare },
                { id: 'participants', label: 'People', icon: Users },
                { id: 'ai', label: 'AI Team', icon: Bot },
              ] as const).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSideTab(id)}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer ${
                    sideTab === id
                      ? 'border-violet-600 text-violet-700 dark:text-violet-300 bg-violet-50/50 dark:bg-violet-950/20'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* CHAT TAB */}
              {sideTab === 'chat' && (
                <div className="space-y-3">
                  <div className="space-y-2.5 min-h-[220px]">
                    {activeMeeting.chat.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                        No messages yet. Share updates or ask a question below.
                      </p>
                    ) : (
                      activeMeeting.chat.map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-xl border px-3 py-2 text-xs space-y-1 ${
                            msg.senderType === 'ai_agent'
                              ? 'border-violet-200 dark:border-violet-800/60 bg-violet-50/60 dark:bg-violet-950/25'
                              : msg.senderType === 'system'
                              ? 'border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0B1221] text-slate-500 dark:text-slate-400'
                              : 'border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#131C33]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {msg.senderName}
                              {msg.senderType === 'ai_agent' ? ' (AI Text Reply)' : ''}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                            {msg.text}
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={(e) => void handleSendChat(e)} className="space-y-2 border-t border-slate-200 dark:border-[#1E2942] pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Link project to message"
                        value={chatLinkedProjectId}
                        onChange={(e) => setChatLinkedProjectId(e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                      >
                        <option value="">Link project (optional)</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Link task to message"
                        value={chatLinkedTaskId}
                        onChange={(e) => setChatLinkedTaskId(e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                      >
                        <option value="">Link task (optional)</option>
                        {tasks.slice(0, 40).map((t) => (
                          <option key={t.id} value={t.id}>{t.title}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="Write a meeting message…"
                        className={`${inputClass()} flex-1 min-h-[44px]`}
                      />
                      {speechSupported && (
                        <button
                          type="button"
                          onClick={() => startVoiceDictation('chat')}
                          aria-label="Dictate message by voice"
                          className={`min-h-[44px] min-w-[44px] rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                            isDictating
                              ? 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'
                              : 'border-slate-300 dark:border-[#2A3856] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="submit"
                        aria-label="Send message"
                        className="min-h-[44px] min-w-[44px] rounded-lg bg-violet-600 hover:bg-violet-500 text-white inline-flex items-center justify-center cursor-pointer"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* WORK TAB */}
              {sideTab === 'work' && (
                <div className="space-y-5">
                  {/* Create & assign real workspace task */}
                  <form onSubmit={(e) => void handleCreateTaskInMeeting(e)} className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Plus className="h-3.5 w-3.5" /> Assign Task Without Leaving
                    </h3>
                    <input
                      type="text"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="Task title…"
                      className={inputClass()}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Assign task to member"
                        value={taskAssigneeId}
                        onChange={(e) => setTaskAssigneeId(e.target.value)}
                        className={inputClass()}
                      >
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Task priority"
                        value={taskPriority}
                        onChange={(e) => setTaskPriority(e.target.value as 'Low' | 'Medium' | 'High' | 'Urgent')}
                        className={inputClass()}
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                    </div>
                    <button type="submit" className={`${primaryButtonClass()} w-full min-h-[44px]`}>
                      Create &amp; Assign Task
                    </button>
                  </form>

                  {/* Pin Project / Task References */}
                  <div className="space-y-2 border-t border-slate-200 dark:border-[#1E2942] pt-4">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Pin className="h-3.5 w-3.5" /> Pin Project or Task Reference
                    </h3>
                    <div className="flex gap-2">
                      <select
                        value={pinProjectId}
                        onChange={(e) => setPinProjectId(e.target.value)}
                        className={`${inputClass()} flex-1 text-xs`}
                      >
                        <option value="">Select project…</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!pinProjectId}
                        onClick={() => {
                          const p = projects.find((item) => item.id === pinProjectId);
                          if (p) {
                            void rtc.addMeetingRef({ kind: 'project', refId: p.id, title: p.name, status: p.status });
                            setPinProjectId('');
                          }
                        }}
                        className={`${secondaryButtonClass()} min-h-[40px] px-3 text-xs`}
                      >
                        Pin
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={pinTaskId}
                        onChange={(e) => setPinTaskId(e.target.value)}
                        className={`${inputClass()} flex-1 text-xs`}
                      >
                        <option value="">Select task…</option>
                        {tasks.slice(0, 40).map((t) => (
                          <option key={t.id} value={t.id}>{t.title}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!pinTaskId}
                        onClick={() => {
                          const t = tasks.find((item) => item.id === pinTaskId);
                          if (t) {
                            void rtc.addMeetingRef({
                              kind: 'task',
                              refId: t.id,
                              title: t.title,
                              status: t.status,
                              assigneeName: t.assigneeName,
                            });
                            setPinTaskId('');
                          }
                        }}
                        className={`${secondaryButtonClass()} min-h-[40px] px-3 text-xs`}
                      >
                        Pin
                      </button>
                    </div>
                    {activeMeeting.references.length > 0 && (
                      <ul className="space-y-1.5 pt-1">
                        {activeMeeting.references.map((r) => (
                          <li
                            key={r.id}
                            className="rounded-lg border border-slate-200 dark:border-[#1E2942] px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
                          >
                            <span className="font-semibold capitalize">{r.kind}:</span> {r.title}
                            {r.status ? <span className="text-slate-500 dark:text-slate-400"> · {r.status}</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Assigned tasks visible inside meeting */}
                  <div className="space-y-2 border-t border-slate-200 dark:border-[#1E2942] pt-4">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Action Items &amp; Assigned Tasks ({activeMeeting.actionItems.length + assignedTasksInMeeting.length})
                    </h3>
                    {activeMeeting.actionItems.length === 0 && assignedTasksInMeeting.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">No action items yet.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {activeMeeting.actionItems.map((a) => (
                          <li
                            key={a.id}
                            className="rounded-lg border border-slate-200 dark:border-[#1E2942] px-3 py-2 text-xs space-y-0.5"
                          >
                            <div className="font-medium text-slate-900 dark:text-slate-100">{a.title}</div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {a.assigneeName || 'Unassigned'} · {a.priority}
                              {a.createdInWorkspace ? ' · Saved to Workspace' : ''}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Shared Meeting Notes */}
                  <div className="space-y-2 border-t border-slate-200 dark:border-[#1E2942] pt-4">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" /> Shared Meeting Notes
                    </h3>
                    <textarea
                      rows={4}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Capture decisions, blockers, and follow-ups…"
                      className={inputClass()}
                    />
                    <button
                      type="button"
                      onClick={() => void rtc.saveMeetingNotes(notesDraft)}
                      className={`${secondaryButtonClass()} w-full min-h-[44px]`}
                    >
                      Save Notes
                    </button>
                  </div>
                </div>
              )}

              {/* PARTICIPANTS & INVITE TAB */}
              {sideTab === 'participants' && (
                <div className="space-y-4">
                  <form onSubmit={(e) => void handleInviteMember(e)} className="space-y-2">
                    <label htmlFor="live-invite-email" className="text-xs font-semibold text-slate-900 dark:text-slate-100 block">
                      Invite Authorized Member
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="live-invite-email"
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="teammate@company.com"
                        className={`${inputClass()} flex-1 min-h-[44px]`}
                      />
                      <button
                        type="submit"
                        aria-label="Send meeting invite"
                        className="min-h-[44px] min-w-[44px] rounded-lg bg-violet-600 hover:bg-violet-500 text-white inline-flex items-center justify-center cursor-pointer"
                      >
                        <UserPlus className="h-4 w-4" />
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Joined ({activeMeeting.participants.length})
                    </h3>
                    <ul className="space-y-2">
                      {activeMeeting.participants.map((p) => (
                        <li
                          key={p.uid}
                          className="rounded-lg border border-slate-200 dark:border-[#1E2942] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{p.name}</div>
                            <div className="text-slate-500 dark:text-slate-400 truncate">
                              {p.role} · {p.connectionState}
                              {p.hostMuted ? ' · Host muted' : ''}
                            </div>
                          </div>
                          {canHostManage && rtc.self?.uid !== p.uid && (
                            <button
                              type="button"
                              onClick={() => void rtc.manageMeetingParticipant(p.uid, 'remove')}
                              aria-label={`Remove ${p.name}`}
                              className="min-h-[36px] min-w-[36px] rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center justify-center cursor-pointer"
                            >
                              <UserMinus className="h-4 w-4" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {activeMeeting.invitedEmails.length > 0 && (
                    <div className="space-y-1.5 border-t border-slate-200 dark:border-[#1E2942] pt-3">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Invited Emails ({activeMeeting.invitedEmails.length})
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                        {activeMeeting.invitedEmails.join(', ')}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* AI TEAM TAB */}
              {sideTab === 'ai' && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-violet-200 dark:border-violet-800/60 bg-violet-50/70 dark:bg-violet-950/25 p-3 text-xs text-violet-900 dark:text-violet-100 space-y-1">
                    <p className="font-semibold">Context-Aware AI Text Replies</p>
                    <p className="text-violet-800 dark:text-violet-200 leading-relaxed">
                      Invited AI agents read your live meeting chat, notes, and pinned work, then post text responses. Real-time bidirectional AI voice is not enabled, so AI replies are clearly labeled as text.
                    </p>
                  </div>

                  <form onSubmit={(e) => void handleAskAI(e)} className="space-y-2">
                    <label htmlFor="ai-meeting-prompt" className="text-xs font-semibold text-slate-900 dark:text-slate-100 block">
                      Ask AI Team ({invitedAgents.length > 0 ? invitedAgents.map((a) => a.name).join(', ') : 'Top workspace agents'})
                    </label>
                    <textarea
                      id="ai-meeting-prompt"
                      rows={3}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="Ask for risks, next steps, or feedback on the current discussion…"
                      className={inputClass()}
                    />
                    <div className="flex items-center gap-2">
                      {speechSupported && (
                        <button
                          type="button"
                          onClick={() => startVoiceDictation('ai')}
                          className={`${secondaryButtonClass()} min-h-[44px]`}
                        >
                          <Mic className="h-4 w-4" />
                          {isDictating ? 'Stop' : 'Speak'}
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={aiBusy || !aiPrompt.trim()}
                        className={`${primaryButtonClass()} flex-1 min-h-[44px]`}
                      >
                        {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                        Ask AI Team
                      </button>
                    </div>
                  </form>

                  <div className="border-t border-slate-200 dark:border-[#1E2942] pt-4 space-y-3">
                    <button
                      type="button"
                      disabled={summaryBusy}
                      onClick={() => void handleSummarize()}
                      className={`${secondaryButtonClass()} w-full min-h-[44px]`}
                    >
                      {summaryBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bot className="h-4 w-4" />}
                      AI Manager: Summarize Meeting
                    </button>

                    {activeMeeting.summary && (
                      <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0B1221] p-3 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Summary</div>
                        {activeMeeting.summary}
                      </div>
                    )}

                    {suggestedActions.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Suggested Action Items
                        </div>
                        {suggestedActions.map((item, idx) => (
                          <div
                            key={`${item.title}-${idx}`}
                            className="rounded-lg border border-slate-200 dark:border-[#1E2942] p-2.5 text-xs space-y-2"
                          >
                            <div className="font-medium text-slate-900 dark:text-slate-100">{item.title}</div>
                            {item.description && (
                              <p className="text-slate-500 dark:text-slate-400">{item.description}</p>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleAddSuggestedTask(item)}
                              className={`${secondaryButtonClass()} min-h-[36px] text-xs px-3`}
                            >
                              Add as Workspace Task
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // LIVE ROOM MEETINGS LOBBY
  // ---------------------------------------------------------------------------
  const activeMeetings = rtc.meetings.filter((m) => m.status === 'active');
  const endedMeetings = rtc.meetings.filter((m) => m.status === 'ended').slice(0, 6);

  return (
    <div className="space-y-6">
      {!isAuthenticated && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-[#1B160B] px-4 py-3 text-sm text-amber-900 dark:text-amber-100 flex items-start gap-2.5">
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <span>Sign in to create or join real-time WebRTC room meetings and place direct voice calls to workspace members.</span>
        </div>
      )}

      {/* Honest real-time status line */}
      <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0B1221] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2">
          {rtc.streamConnected ? (
            <Wifi className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <WifiOff className="h-4 w-4 text-slate-400 shrink-0" />
          )}
          <span>
            Signaling: {rtc.streamConnected ? 'Connected' : isAuthenticated ? 'Connecting…' : 'Sign in required'} · WebRTC: {rtc.iceConfig.turnConfigured ? 'STUN + TURN' : 'Free Public STUN'} · AI Agents: Context-Aware Text Replies (no fake live AI audio)
          </span>
        </span>
        <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
          <input
            type="checkbox"
            checked={joinWithVideo}
            onChange={(e) => setJoinWithVideo(e.target.checked)}
            className="h-4 w-4 rounded accent-violet-600"
          />
          <span>Start camera when joining</span>
        </label>
      </div>

      {/* Online Members Quick Call Strip */}
      {isAuthenticated && members.length > 0 && (
        <div className={`${cardClass()} p-4 sm:p-5 space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Quick Voice Call
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {rtc.onlineUsers.length} online
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {members
              .filter((m) => !rtc.self?.email || m.email.toLowerCase() !== rtc.self.email.toLowerCase())
              .map((m) => {
                const online = rtc.isUserOnline(m.email);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void rtc.startCall({ calleeEmail: m.email, calleeName: m.name })}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[#23314F] bg-white dark:bg-[#131C33] hover:bg-slate-50 dark:hover:bg-[#1A2542] px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
                  >
                    <Phone className={`h-3.5 w-3.5 ${online ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
                    <span>{m.name}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {online ? 'Online' : 'Offline'}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Room Meeting */}
        <form onSubmit={(e) => void handleCreateAndJoin(e)} className={`${cardClass()} p-5 sm:p-6 space-y-4`}>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Create Room Meeting
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Start a real-time multi-user audio/video room with chat, shared notes, and task assignment.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="rtc-meeting-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Meeting Title
              </label>
              <input
                id="rtc-meeting-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekly Sprint Sync"
                className={inputClass()}
              />
            </div>

            <div>
              <label htmlFor="rtc-meeting-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Agenda / Description (optional)
              </label>
              <textarea
                id="rtc-meeting-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Review launch blockers and assign owners"
                className={inputClass()}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer min-h-[36px]">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="h-4 w-4 rounded accent-violet-600"
              />
              Private meeting (invited members &amp; managers only)
            </label>

            {members.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Invite Workspace Members
                </div>
                <div className="flex flex-wrap gap-2">
                  {members.map((m) => {
                    const checked = selectedEmails.includes(m.email.toLowerCase());
                    return (
                      <label
                        key={m.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer min-h-[36px] ${
                          checked
                            ? 'border-violet-500 bg-violet-50 text-violet-900 dark:border-violet-500 dark:bg-violet-950/40 dark:text-violet-100'
                            : 'border-slate-200 dark:border-[#23314F] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEmailSelection(m.email)}
                          className="h-3.5 w-3.5 accent-violet-600"
                        />
                        {m.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {agents.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Invite AI Agents (text replies in chat)
                </div>
                <div className="flex flex-wrap gap-2">
                  {agents.slice(0, 8).map((a) => {
                    const checked = selectedAgentIds.includes(a.id);
                    return (
                      <label
                        key={a.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer min-h-[36px] ${
                          checked
                            ? 'border-violet-500 bg-violet-50 text-violet-900 dark:border-violet-500 dark:bg-violet-950/40 dark:text-violet-100'
                            : 'border-slate-200 dark:border-[#23314F] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAgentSelection(a.id)}
                          className="h-3.5 w-3.5 accent-violet-600"
                        />
                        {a.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={creating || !isAuthenticated}
            className={`${primaryButtonClass()} w-full min-h-[44px]`}
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
            Create &amp; Join Meeting
          </button>
        </form>

        {/* Join & Active Meetings */}
        <div className="space-y-5">
          <div className={`${cardClass()} p-5 sm:p-6 space-y-3`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Join by Meeting ID
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinIdInput}
                onChange={(e) => setJoinIdInput(e.target.value)}
                placeholder="Paste Meeting ID…"
                className={`${inputClass()} flex-1 min-h-[44px]`}
              />
              <button
                type="button"
                disabled={!isAuthenticated || !joinIdInput.trim() || joiningId === joinIdInput.trim()}
                onClick={() => void handleJoinMeeting(joinIdInput)}
                className={`${primaryButtonClass()} min-h-[44px] shrink-0`}
              >
                {joiningId === joinIdInput.trim() ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Join'}
              </button>
            </div>
          </div>

          <div className={`${cardClass()} p-5 sm:p-6 space-y-3`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Active Meetings ({activeMeetings.length})
            </h2>
            {activeMeetings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No live meetings right now. Create a room meeting to invite your team.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {activeMeetings.map((m) => (
                  <li
                    key={m.id}
                    className="rounded-xl border border-slate-200 dark:border-[#1E2942] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {m.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Host: {m.hostName} · {m.participants.length} joined
                        {m.isPrivate ? ' · Private' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={joiningId === m.id}
                        onClick={() => void handleJoinMeeting(m.id)}
                        className={`${primaryButtonClass()} min-h-[40px] text-xs`}
                      >
                        Join
                      </button>
                      {isManagerOrAbove && (
                        <button
                          type="button"
                          onClick={() => void rtc.endMeeting(m.id)}
                          className={`${secondaryButtonClass()} min-h-[40px] text-xs`}
                        >
                          End
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {endedMeetings.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-[#1E2942] space-y-2">
                <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Recent Ended Meetings
                </h3>
                <ul className="space-y-1.5">
                  {endedMeetings.map((m) => (
                    <li key={m.id} className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                      <span className="truncate">{m.title}</span>
                      <span className="tabular-nums shrink-0">{m.actionItems.length} actions</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
