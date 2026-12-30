import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Globe,
  History,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  Users,
  Volume2,
  VolumeX,
  X,
  BrainCircuit,
  MessageSquare,
} from 'lucide-react';
import {
  AIAgent,
  HumanMember,
  PageRoute,
  Project,
  ProjectStatus,
  TaskItem,
  TaskPriority,
  UsageRecord,
  UserAccount,
  VoiceActionProposal,
  VoiceConversationRecord,
  VoiceLanguageCode,
  VoiceMeetingRecord,
  VoiceMessageRecord,
  VoiceMode,
  VoiceProviderStatus,
  WorkflowDraft,
  WorkflowExecutionRecord,
  Workspace,
} from '../types';
import {
  ByokError,
  QUOTA_FALLBACK_MESSAGE,
  generateInstantDemoReply,
  isQuotaOrRateLimitResponse,
  parseRetryAfterSec,
  recordQuotaFallback,
  resolveProviderPriority,
  tryByokTextChain,
} from '../lib/byokClient';
import {
  getVoiceOptionId,
  isStopListeningPhrase,
  resolveSpeechLocale,
  useVoiceSpeech,
} from '../hooks/useVoiceSpeech';
import {
  saveVoiceConversationDoc,
  saveVoiceMeetingDoc,
  saveVoiceMessageDoc,
} from '../lib/firestoreService';
import {
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatTimeAgo,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const DEFAULT_LANGUAGES: { code: VoiceLanguageCode; label: string; nativeLabel: string }[] = [
  { code: 'en-US', label: 'English (US)', nativeLabel: 'English' },
  { code: 'en-IN', label: 'English (India)', nativeLabel: 'English (IN)' },
  { code: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'hinglish', label: 'Hinglish (Hindi + English)', nativeLabel: 'Hinglish' },
  { code: 'es-ES', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr-FR', label: 'French', nativeLabel: 'Français' },
  { code: 'de-DE', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'ja-JP', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ar-SA', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'pt-BR', label: 'Portuguese (BR)', nativeLabel: 'Português' },
];

const CORE_AGENT_ROLES = [
  'Research Agent',
  'Marketing Agent',
  'Content Writer',
  'Business Analyst',
  'Customer Support',
  'Developer Assistant',
  'Data Analyst',
  'Project Manager',
];

const QUICK_COMMANDS: { label: string; text: string; lang?: VoiceLanguageCode }[] = [
  { label: 'Summarize today', text: "Summarize today's work and open blockers in this workspace." },
  { label: 'Check task progress', text: 'Tell me the task progress across all active tasks.' },
  { label: 'Create marketing team', text: 'Create a marketing team.' },
  { label: 'Add research agent', text: 'Add a research agent.' },
  { label: 'Assign a task', text: 'Assign a task to the marketing team to draft Q1 launch positioning.' },
  { label: 'Hinglish command', text: 'Marketing team ko ek naya task assign karo.', lang: 'hinglish' },
  { label: 'Agents status (Hinglish)', text: 'Sab agents ka status batao.', lang: 'hinglish' },
  { label: 'हिन्दी कमांड', text: 'आज के सभी कामों का सारांश दो और बताओ कौन से टास्क बाकी हैं।', lang: 'hi-IN' },
  { label: 'Confirm sensitive action', text: 'Send an email to all customers announcing a price increase.' },
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function VoiceCommandPage({
  workspace,
  user,
  getAuthHeaders,
  agents,
  members,
  projects,
  tasks,
  workflows,
  workflowExecutions = [],
  initialAutoListen,
  onClearAutoListen,
  onCreateProject,
  onCreateTask,
  onCreateAgent,
  onPauseWorkflow,
  onResumeWorkflow,
  onStartWorkflow,
  onRetryWorkflowExecution,
  onRecordUsage,
  onNavigate,
  onNotify,
}: {
  workspace: Workspace;
  user: UserAccount | null;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  agents: AIAgent[];
  members: HumanMember[];
  projects: Project[];
  tasks: TaskItem[];
  workflows: WorkflowDraft[];
  workflowExecutions?: WorkflowExecutionRecord[];
  initialAutoListen?: boolean;
  onClearAutoListen?: () => void;
  onCreateProject: (data: {
    name: string;
    description: string;
    status: ProjectStatus;
    targetDate: string;
    memberIds: string[];
    agentIds: string[];
  }) => void;
  onCreateTask: (data: {
    title: string;
    description: string;
    assigneeType: 'agent' | 'human';
    assigneeId: string;
    assigneeName: string;
    priority: TaskPriority;
    dueDate: string;
    demoCreditsEstimated: number;
    requiresHumanApproval: boolean;
  }) => void;
  onCreateAgent?: (data: {
    name: string;
    role: string;
    department: string;
    description: string;
    instructions: string;
    capabilities: string[];
    dailyTaskLimit: number;
    monthlyCreditCap: number;
    requiresApprovalForExternal: boolean;
  }) => void;
  onPauseWorkflow: (id: string) => Promise<string | null>;
  onResumeWorkflow?: (id: string) => Promise<string | null>;
  onStartWorkflow?: (id: string) => Promise<{ error?: string; status?: string }>;
  onRetryWorkflowExecution?: (execId: string) => Promise<void>;
  onRecordUsage: (rec: UsageRecord) => void;
  onNavigate: (route: PageRoute) => void;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}) {
  const [mode, setMode] = useState<VoiceMode>('voice_command');
  const [language, setLanguage] = useState<VoiceLanguageCode>('en-IN');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [textInput, setTextInput] = useState('');
  const [meetingFollowup, setMeetingFollowup] = useState('');
  const [extractingTasks, setExtractingTasks] = useState(false);
  const [status, setStatus] = useState<VoiceProviderStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [meetingRunning, setMeetingRunning] = useState(false);
  const [meetingPaused, setMeetingPaused] = useState(false);
  const [meetingObjective, setMeetingObjective] = useState('');
  const [meetingTurnCounter, setMeetingTurnCounter] = useState({ current: 0, max: 0 });
  const [selectedAgentId, setSelectedAgentId] = useState<string>('manager');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<VoiceActionProposal | null>(null);
  const [firestoreNotice, setFirestoreNotice] = useState<string | null>(null);
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [micPermissionModalOpen, setMicPermissionModalOpen] = useState(false);

  const storageKey = `taskverse_voice_history_v1_${workspace.id}`;
  const [conversations, setConversations] = useState<VoiceConversationRecord[]>([]);
  const [meetings, setMeetings] = useState<VoiceMeetingRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const stopMeetingFlagRef = useRef(false);
  const pauseMeetingFlagRef = useRef(false);
  const pendingFollowupsRef = useRef<string[]>([]);
  const inFlightSubmitRef = useRef(false);
  const lastSubmittedRef = useRef<{ norm: string; at: number }>({ norm: '', at: 0 });
  const activeRequestIdRef = useRef<string | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const autoListenTriggeredRef = useRef(false);

  const cancelActiveServerRequest = useCallback(async () => {
    const reqId = activeRequestIdRef.current;
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    activeRequestIdRef.current = null;
    if (!reqId || !getAuthHeaders) return;
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      await fetch(`/api/ai/requests/${encodeURIComponent(reqId)}/cancel`, {
        method: 'POST',
        headers,
      });
    } catch {
      // ignore cancellation network errors
    }
  }, [getAuthHeaders]);

  const handleCancelRequest = async () => {
    if (meetingRunning) {
      handleStopMeeting();
      return;
    }
    await cancelActiveServerRequest();
    setBusy(false);
    onNotify('info', 'AI request cancelled.');
  };

  // Merge existing workspace agents with guaranteed core 8 roles (only for direct chat display/selection)
  const selectableAgents = useMemo(() => {
    const list = agents.map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      description: a.description,
      instructions: a.instructions,
      capabilities: a.capabilities,
      status: a.status,
      isWorkspaceAgent: true,
    }));
    // Ensure all 8 core role types are accessible if missing from workspace roster
    CORE_AGENT_ROLES.forEach((roleName) => {
      const exists = list.some(
        (a) =>
          a.role.toLowerCase().includes(roleName.toLowerCase().replace(' agent', '')) ||
          a.name.toLowerCase().includes(roleName.toLowerCase().replace(' agent', ''))
      );
      if (!exists) {
        const slug = roleName.toLowerCase().replace(/\s+/g, '-');
        list.push({
          id: `core-${slug}`,
          name: roleName,
          role: roleName,
          description: `Specialized ${roleName} role scoped strictly to authorized workspace context.`,
          instructions: `Act as a focused ${roleName} inside ${workspace.name}. Provide actionable, concise, role-specific guidance.`,
          capabilities: [roleName, 'Workspace Context Analysis', 'Voice Summary'],
          status: 'Ready',
          isWorkspaceAgent: false,
        });
      }
    });
    return list;
  }, [agents, workspace.name]);

  // Seed default meeting participants (first 3)
  useEffect(() => {
    if (participantIds.length === 0 && selectableAgents.length > 0) {
      setParticipantIds(selectableAgents.slice(0, 3).map((a) => a.id));
    }
  }, [selectableAgents, participantIds.length]);

  // Load workspace-isolated conversation & meeting history from localStorage cache
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          conversations?: VoiceConversationRecord[];
          meetings?: VoiceMeetingRecord[];
        };
        const convs = Array.isArray(parsed.conversations) ? parsed.conversations : [];
        const meets = Array.isArray(parsed.meetings) ? parsed.meetings : [];
        setConversations(convs);
        setMeetings(meets);
        setActiveConvId(convs[0]?.id || null);
      } else {
        setConversations([]);
        setMeetings([]);
        setActiveConvId(null);
      }
    } catch {
      setConversations([]);
      setMeetings([]);
      setActiveConvId(null);
    }
  }, [storageKey]);

  // Persist local session cache when history changes
  useEffect(() => {
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          conversations: conversations.slice(0, 25),
          meetings: meetings.slice(0, 20),
        })
      );
    } catch {
      // ignore storage quota
    }
  }, [conversations, meetings, storageKey]);

  // Fetch honest voice AI provider status from server
  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    const loadVoiceStatus = async () => {
      const headers = getAuthHeaders ? await getAuthHeaders().catch(() => ({})) : {};
      const res = await fetch('/api/voice/status', { headers });
      return res.json();
    };
    loadVoiceStatus()
      .then((data) => {
        if (active) setStatus(data as VoiceProviderStatus);
      })
      .catch(() => {
        if (active) {
          setStatus({
            configured: false,
            provider: 'unconfigured',
            model: 'gemini-3.5-flash-lite',
            message: 'Unable to reach /api/voice/status on the server.',
            rateLimitPerHour: 25,
            timeoutSeconds: 35,
            maxMeetingParticipants: 6,
            maxMeetingTurns: 10,
            supportedLanguages: DEFAULT_LANGUAGES,
          });
        }
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  // Build authorized workspace snapshot sent to server-side AI
  const workspaceContext = useMemo(() => {
    const failedExecs = workflowExecutions.filter(
      (e) => e.status === 'Failed' || e.status === 'Blocked'
    );
    return {
      workspaceName: workspace.name,
      actorName: user?.name || 'User',
      actorRole: user?.role || 'Member',
      agents: selectableAgents.slice(0, 20).map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        status: a.status,
        description: a.description,
        capabilities: a.capabilities,
      })),
      members: members.slice(0, 20).map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
      })),
      teams: projects
        .filter((p) => p.name.toLowerCase().includes('team') || p.agentIds.length > 0)
        .slice(0, 12)
        .map((p) => ({
          id: p.id,
          name: p.name,
          category: p.status,
          memberCount: p.agentIds.length + p.memberIds.length,
        })),
      projects: projects.slice(0, 15).map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
      })),
      tasks: tasks.slice(0, 20).map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        assigneeName: t.assigneeName,
      })),
      workflows: workflows.slice(0, 12).map((w) => {
        const wExecs = workflowExecutions.filter((e) => e.workflowId === w.id);
        const failedRuns = wExecs.filter((e) => e.status === 'Failed' || e.status === 'Blocked').length;
        return {
          id: w.id,
          name: w.name,
          isActive: w.status === 'Active',
          status: w.status,
          lastStatus: wExecs[0]?.status,
          failedRuns,
          runCount: wExecs.length,
        };
      }),
      failedExecutions: failedExecs.slice(0, 8).map((e) => ({
        id: e.id,
        workflowId: e.workflowId,
        workflowName: e.workflowName || 'Workflow',
        error: e.errorMessage,
        status: e.status,
        retryable: true,
      })),
    };
  }, [
    workspace.name,
    user?.name,
    user?.role,
    selectableAgents,
    members,
    projects,
    tasks,
    workflows,
    workflowExecutions,
  ]);

  const speech = useVoiceSpeech({
    language,
    muted: !autoSpeak,
    onFinalTranscript: (transcript) => {
      if (isStopListeningPhrase(transcript)) {
        speech.stopListening();
        speech.stopSpeaking();
        onNotify('info', 'Microphone stopped.');
        return;
      }
      if (mode === 'team_meeting') {
        if (meetingRunning) {
          pendingFollowupsRef.current.push(transcript);
          setMeetingFollowup('');
          onNotify('info', 'Follow-up question queued for the next turn.');
        } else {
          setMeetingObjective(transcript);
          if (autoSendVoice) {
            void handleStartMeeting(transcript);
          } else {
            onNotify('info', 'Transcript captured. Edit if needed, then click Start Meeting.');
          }
        }
      } else {
        if (autoSendVoice) {
          void handleSubmitTurn(transcript);
        } else {
          setTextInput(transcript);
          onNotify('info', 'Transcript ready to review/edit. Click Send when ready.');
        }
      }
    },
  });

  // Auto-start mic if navigated from Dashboard Quick Mic button
  useEffect(() => {
    if (initialAutoListen && !autoListenTriggeredRef.current && speech.recognitionSupported) {
      autoListenTriggeredRef.current = true;
      onClearAutoListen?.();
      speech.startListening();
    }
  }, [initialAutoListen, onClearAutoListen, speech]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, busy, meetingRunning]);

  const ensureConversation = (
    targetMode: VoiceMode,
    title: string,
    agentId?: string,
    agentName?: string,
    partIds?: string[]
  ): VoiceConversationRecord => {
    if (
      activeConversation &&
      activeConversation.mode === targetMode &&
      activeConversation.status === 'active' &&
      targetMode !== 'team_meeting' &&
      (activeConversation.agentId || 'manager') === (agentId || 'manager')
    ) {
      return activeConversation;
    }
    const now = new Date().toISOString();
    const conv: VoiceConversationRecord = {
      id: makeId('vc'),
      workspaceId: workspace.id,
      userId: user?.id || 'local-user',
      mode: targetMode,
      title: title.slice(0, 120) || 'New voice session',
      language,
      agentId,
      agentName,
      participantAgentIds: partIds,
      turnCount: 0,
      maxTurns: targetMode === 'team_meeting' ? status?.maxMeetingTurns || 10 : 40,
      status: 'active',
      messages: [],
      createdAt: now,
      updatedAt: now,
      persistenceSource: 'local_only',
    };
    setConversations((prev) => [conv, ...prev]);
    setActiveConvId(conv.id);
    return conv;
  };

  const appendMessageAndPersist = async (
    conv: VoiceConversationRecord,
    msg: VoiceMessageRecord,
    convStatus?: 'active' | 'completed' | 'stopped',
    summary?: string
  ): Promise<VoiceConversationRecord> => {
    const updatedConv: VoiceConversationRecord = {
      ...conv,
      turnCount: conv.messages.length + 1,
      status: convStatus || conv.status,
      summary: summary !== undefined ? summary : conv.summary,
      messages: [...conv.messages, msg],
      updatedAt: new Date().toISOString(),
    };
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === updatedConv.id);
      return exists ? prev.map((c) => (c.id === updatedConv.id ? updatedConv : c)) : [updatedConv, ...prev];
    });

    // Attempt real Firestore persistence on taskverse-ai-118c5 honestly
    const convRes = await saveVoiceConversationDoc({
      id: updatedConv.id,
      workspaceId: workspace.id,
      mode: updatedConv.mode,
      title: updatedConv.title,
      language: updatedConv.language,
      agentId: updatedConv.agentId,
      status: updatedConv.status,
      turnCount: updatedConv.turnCount,
      summary: updatedConv.summary,
    });
    const msgRes = await saveVoiceMessageDoc({
      id: msg.id,
      conversationId: updatedConv.id,
      workspaceId: workspace.id,
      speakerType: msg.speakerType,
      speakerName: msg.speakerName,
      agentId: msg.agentId,
      text: msg.text,
      language: msg.language,
      mode: msg.mode,
    });

    if (convRes.saved && msgRes.saved) {
      setFirestoreNotice(null);
      updatedConv.persistenceSource = 'firestore';
      updatedConv.persistenceError = undefined;
    } else {
      const reason = convRes.error || msgRes.error || 'Firestore unavailable';
      setFirestoreNotice(`Local session only — Firestore write blocked: ${reason}`);
      updatedConv.persistenceSource = 'local_only';
      updatedConv.persistenceError = reason;
    }

    setConversations((prev) => prev.map((c) => (c.id === updatedConv.id ? updatedConv : c)));
    return updatedConv;
  };

  const handleExtractMeetingTasks = async (convOverride?: VoiceConversationRecord) => {
    const targetConv = convOverride || activeConversation;
    if (!targetConv || targetConv.messages.length === 0) {
      onNotify('warning', 'Run a team meeting first so tasks can be extracted from its transcript.');
      return;
    }
    if (!status?.configured) {
      onNotify('warning', 'BLOCKED: AI Engine API key is not configured on the server.');
      return;
    }
    setExtractingTasks(true);
    try {
      const authHdrs = getAuthHeaders ? await getAuthHeaders() : {};
      const res = await fetch('/api/voice/meeting-action-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: workspace.id,
          requestId: makeId('mai'),
          objective: targetConv.title.replace(/^Meeting:\s*/i, '') || meetingObjective || 'Team meeting',
          language,
          transcript: targetConv.messages.map((m) => ({
            speakerType: m.speakerType,
            speakerName: m.speakerName,
            agentRole: m.agentRole,
            text: m.text,
          })),
          workspaceContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('warning', data?.error || 'Could not extract meeting action items.');
        return;
      }
      const items = Array.isArray(data.actionItems) ? data.actionItems : [];
      if (items.length === 0) {
        onNotify('info', 'No concrete tasks were identified in this meeting transcript.');
        return;
      }
      for (const item of items) {
        const roleQuery = String(item.assigneeRole || '').toLowerCase();
        const matchedAgent = agents.find(
          (a) =>
            (roleQuery && a.role.toLowerCase().includes(roleQuery)) ||
            (roleQuery && a.name.toLowerCase().includes(roleQuery))
        );
        const fallbackAgent = agents[0];
        onCreateTask({
          title: String(item.title).slice(0, 140),
          description: String(item.description || 'Extracted from AI Team Meeting.').slice(0, 400),
          assigneeType: 'agent',
          assigneeId: matchedAgent?.id || fallbackAgent?.id || 'unassigned',
          assigneeName: matchedAgent?.name || fallbackAgent?.name || 'Unassigned',
          priority: item.priority || 'Medium',
          dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
          demoCreditsEstimated: 1,
          requiresHumanApproval: true,
        });
      }
      const msg: VoiceMessageRecord = {
        id: makeId('vm'),
        conversationId: targetConv.id,
        workspaceId: workspace.id,
        userId: user?.id || 'local-user',
        speakerType: 'manager',
        speakerName: 'AI Team Manager',
        text: `Created ${items.length} task(s) from this meeting (marked for human approval):\n${items
          .map((it: { title: string; priority: string }) => `• ${it.title} (${it.priority})`)
          .join('\n')}`,
        language,
        mode: 'team_meeting',
        provider: 'gemini',
        model: data.model,
        latencyMs: data.latencyMs,
        timestamp: new Date().toISOString(),
      };
      await appendMessageAndPersist(targetConv, msg);
      onNotify('success', `Created ${items.length} real task(s) from meeting transcript.`);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Failed to extract meeting tasks.');
    } finally {
      setExtractingTasks(false);
    }
  };

  const executeProposalAction = async (proposal: VoiceActionProposal, msgId: string) => {
    let resultText = '';
    let nextStatus: VoiceActionProposal['status'] = 'executed';
    const ownerConv = conversations.find((c) => c.messages.some((m) => m.id === msgId));
    const targetConvId = ownerConv?.id || activeConvId;

    try {
      switch (proposal.actionType) {
        case 'create_team': {
          const teamName = (proposal.params.teamName || proposal.params.name || proposal.params.title || proposal.label)
            .trim()
            .slice(0, 120);
          onCreateProject({
            name: teamName,
            description: proposal.params.description || proposal.summary || 'AI Team created via Voice Command 2.0.',
            status: 'Active',
            targetDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
            memberIds: members.slice(0, 1).map((m) => m.id),
            agentIds: agents.slice(0, 3).map((a) => a.id),
          });
          resultText = `AI Team "${teamName}" created in ${workspace.name}.`;
          onNotify('success', resultText);
          break;
        }
        case 'add_agent': {
          const agentName = (proposal.params.agentName || proposal.params.name || proposal.params.agentRole || proposal.label)
            .trim()
            .slice(0, 80);
          const agentRole = (proposal.params.agentRole || proposal.params.assigneeRole || agentName).trim().slice(0, 80);
          if (onCreateAgent) {
            onCreateAgent({
              name: agentName,
              role: agentRole,
              department: agentRole.includes('Research') ? 'Research' : agentRole.includes('Market') ? 'Marketing' : 'Operations',
              description: proposal.params.description || proposal.summary || `Specialized ${agentRole} added via Voice Command 2.0.`,
              instructions: `You are ${agentName} (${agentRole}) inside ${workspace.name}. Produce grounded, concise, actionable work.`,
              capabilities: [agentRole, 'Analysis', 'Drafting'],
              dailyTaskLimit: 10,
              monthlyCreditCap: 50,
              requiresApprovalForExternal: true,
            });
            resultText = `Agent "${agentName}" (${agentRole}) added to ${workspace.name}.`;
            onNotify('success', resultText);
          } else {
            onNavigate('team-builder');
            resultText = 'Opened AI Team Builder to add this agent.';
            onNotify('info', resultText);
          }
          break;
        }
        case 'create_project': {
          const name = (proposal.params.name || proposal.params.title || proposal.label).trim().slice(0, 120);
          onCreateProject({
            name,
            description: proposal.params.description || proposal.summary || 'Created via Voice Command Center.',
            status: 'Planning',
            targetDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
            memberIds: members.slice(0, 1).map((m) => m.id),
            agentIds: agents.slice(0, 2).map((a) => a.id),
          });
          resultText = `Project "${name}" created in ${workspace.name}.`;
          onNotify('success', resultText);
          break;
        }
        case 'assign_task': {
          const title = (proposal.params.title || proposal.params.name || proposal.label).trim().slice(0, 140);
          const roleQuery = (proposal.params.assigneeRole || proposal.params.assigneeName || proposal.params.teamName || '').toLowerCase();
          const matchedAgent = agents.find(
            (a) =>
              (roleQuery && a.role.toLowerCase().includes(roleQuery)) ||
              (roleQuery && a.name.toLowerCase().includes(roleQuery))
          );
          const matchedMember = !matchedAgent
            ? members.find((m) => roleQuery && m.name.toLowerCase().includes(roleQuery))
            : undefined;
          const fallbackAgent = agents[0];
          const assigneeType: 'agent' | 'human' = matchedMember ? 'human' : 'agent';
          const assigneeId = matchedMember?.id || matchedAgent?.id || fallbackAgent?.id || 'unassigned';
          const assigneeName =
            matchedMember?.name || matchedAgent?.name || fallbackAgent?.name || 'Unassigned';

          onCreateTask({
            title,
            description: proposal.params.description || proposal.summary || 'Assigned via Voice Command Center.',
            assigneeType,
            assigneeId,
            assigneeName,
            priority: proposal.params.priority || 'Medium',
            dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
            demoCreditsEstimated: 1,
            requiresHumanApproval: proposal.requiresConfirmation,
          });
          resultText = `Task "${title}" assigned to ${assigneeName}.`;
          onNotify('success', resultText);
          break;
        }
        case 'ask_agent': {
          const qAgent = (proposal.params.agentName || proposal.params.agentRole || proposal.params.assigneeRole || '').toLowerCase();
          const matched = selectableAgents.find(
            (a) =>
              (qAgent && a.name.toLowerCase().includes(qAgent)) ||
              (qAgent && a.role.toLowerCase().includes(qAgent))
          );
          const question = proposal.params.question || proposal.params.query || proposal.summary;
          setMode('ai_manager');
          if (matched) setSelectedAgentId(matched.id);
          setTextInput(question);
          resultText = `Ready to ask ${matched?.name || 'AI Team Manager'}: "${question}"`;
          onNotify('info', resultText);
          break;
        }
        case 'pause_workflow': {
          const q = (proposal.params.workflowName || proposal.params.name || '').toLowerCase();
          const wf = workflows.find((w) => w.status === 'Active' && (!q || w.name.toLowerCase().includes(q)));
          if (!wf) {
            nextStatus = 'blocked';
            resultText = q
              ? `No active workflow matched "${proposal.params.workflowName}".`
              : 'No active workflows are currently running to pause.';
            onNotify('warning', resultText);
          } else {
            const err = await onPauseWorkflow(wf.id);
            if (err) {
              nextStatus = 'blocked';
              resultText = `Failed to pause "${wf.name}": ${err}`;
              onNotify('warning', resultText);
            } else {
              resultText = `Workflow "${wf.name}" paused.`;
              onNotify('info', resultText);
            }
          }
          break;
        }
        case 'resume_workflow': {
          const q = (proposal.params.workflowName || proposal.params.name || '').toLowerCase();
          const wf = workflows.find((w) => w.status !== 'Active' && (!q || w.name.toLowerCase().includes(q)));
          if (!wf) {
            nextStatus = 'blocked';
            resultText = q
              ? `No paused workflow matched "${proposal.params.workflowName}".`
              : 'No paused/draft workflows found to resume.';
            onNotify('warning', resultText);
          } else if (!onResumeWorkflow) {
            nextStatus = 'blocked';
            resultText = 'Workflow resume handler is not connected.';
          } else {
            const err = await onResumeWorkflow(wf.id);
            if (err) {
              nextStatus = 'blocked';
              resultText = `Failed to resume "${wf.name}": ${err}`;
              onNotify('warning', resultText);
            } else {
              resultText = `Workflow "${wf.name}" resumed (Active).`;
              onNotify('success', resultText);
            }
          }
          break;
        }
        case 'start_workflow': {
          const q = (proposal.params.workflowName || proposal.params.name || '').toLowerCase();
          const wf = workflows.find((w) => !q || w.name.toLowerCase().includes(q));
          if (!wf) {
            nextStatus = 'blocked';
            resultText = 'No matching workflow found to start.';
            onNotify('warning', resultText);
          } else if (!onStartWorkflow) {
            onNavigate('automation');
            resultText = `Opened Automation Studio to run "${wf.name}".`;
          } else {
            const out = await onStartWorkflow(wf.id);
            if (out.error) {
              nextStatus = 'blocked';
              resultText = `Failed to start "${wf.name}": ${out.error}`;
              onNotify('warning', resultText);
            } else {
              resultText = `Workflow "${wf.name}" executed (status: ${out.status || 'started'}).`;
              onNotify('success', resultText);
            }
          }
          break;
        }
        case 'create_workflow': {
          onNavigate('automation');
          resultText = 'Opened Automation Studio to configure and verify the new workflow.';
          onNotify('info', resultText);
          break;
        }
        case 'check_automation_status': {
          const activeCount = workflows.filter((w) => w.status === 'Active').length;
          const failedCount = workflowExecutions.filter((e) => e.status === 'Failed' || e.status === 'Blocked').length;
          resultText = `Automations: ${workflows.length} total (${activeCount} active), ${workflowExecutions.length} run(s), ${failedCount} failed/blocked.`;
          onNotify('info', resultText);
          break;
        }
        case 'review_failed_tasks': {
          const failedTasks = tasks.filter((t) => t.status === 'Failed' || t.status === 'Blocked');
          const failedRuns = workflowExecutions.filter((e) => e.status === 'Failed' || e.status === 'Blocked');
          resultText = `Failed/blocked items: ${failedTasks.length} task(s), ${failedRuns.length} workflow run(s).`;
          onNotify(failedTasks.length + failedRuns.length > 0 ? 'warning' : 'info', resultText);
          break;
        }
        case 'retry_failed_task': {
          const targetId = proposal.params.executionId;
          const targetExec = targetId
            ? workflowExecutions.find((e) => e.id === targetId)
            : workflowExecutions.find((e) => e.status === 'Failed' || e.status === 'Blocked');
          if (!targetExec) {
            nextStatus = 'blocked';
            resultText = 'No failed workflow execution found to retry.';
            onNotify('info', resultText);
          } else if (!onRetryWorkflowExecution) {
            nextStatus = 'blocked';
            resultText = 'Workflow retry handler is not connected.';
          } else {
            await onRetryWorkflowExecution(targetExec.id);
            resultText = `Retry triggered for execution "${targetExec.workflowName || targetExec.id}".`;
            onNotify('info', resultText);
          }
          break;
        }
        case 'find_member': {
          const q = (proposal.params.query || proposal.params.assigneeName || proposal.params.name || '').toLowerCase();
          const matchedMembers = members.filter(
            (m) => !q || m.name.toLowerCase().includes(q) || m.role.toLowerCase().includes(q)
          );
          const matchedAgents = agents.filter(
            (a) => !q || a.name.toLowerCase().includes(q) || a.role.toLowerCase().includes(q)
          );
          resultText = `Found ${matchedMembers.length} human member(s) and ${matchedAgents.length} AI agent(s) matching "${q || 'all'}".`;
          onNotify('info', resultText);
          break;
        }
        case 'start_meeting': {
          const obj = proposal.params.meetingObjective || proposal.summary || 'Team coordination meeting';
          setMode('team_meeting');
          setMeetingObjective(obj);
          resultText = `Switched to Team Meeting mode with objective: "${obj}". Press Start Meeting to begin.`;
          onNotify('info', resultText);
          break;
        }
        case 'end_meeting': {
          handleStopMeeting();
          resultText = 'Team meeting stopped.';
          break;
        }
        case 'summarize_meeting':
        case 'create_tasks_from_meeting': {
          await handleExtractMeetingTasks(ownerConv);
          resultText = 'Requested meeting summary and task extraction from real transcript.';
          break;
        }
        case 'stop_listening': {
          speech.stopListening();
          speech.stopSpeaking();
          resultText = 'Microphone and speech playback stopped.';
          onNotify('info', resultText);
          break;
        }
        case 'check_progress':
        case 'summarize_today':
        case 'generate_report': {
          const done = tasks.filter((t) => t.status === 'Completed' || t.status === 'Approved').length;
          const blocked = tasks.filter((t) => t.status === 'Blocked' || t.status === 'Failed').length;
          resultText = `Live workspace snapshot: ${tasks.length} tasks (${done} done, ${blocked} blocked/failed), ${projects.length} projects, ${agents.length} AI agents.`;
          onNotify('info', resultText);
          break;
        }
        case 'external_email_or_message':
        case 'spend_money':
        case 'publish_content':
        case 'security_change':
        case 'delete_record':
        case 'irreversible_action': {
          // Even after user clicks Confirm, never fabricate external execution when no external backend exists
          nextStatus = 'blocked';
          resultText = `Confirmed by user, but BLOCKED: no external ${proposal.actionType.replace(/_/g, ' ')} integration is connected yet. No external action or deletion was executed.`;
          onNotify('warning', resultText);
          break;
        }
        default: {
          nextStatus = 'blocked';
          resultText = `Action "${proposal.actionType}" is not mapped to a live handler yet.`;
        }
      }
    } catch (err) {
      nextStatus = 'blocked';
      resultText = err instanceof Error ? err.message : 'Action execution failed.';
    }

    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== targetConvId) return c;
        return {
          ...c,
          messages: c.messages.map((m) => {
            if (m.id !== msgId) return m;
            return {
              ...m,
              actionProposals: m.actionProposals?.map((p) =>
                p.id === proposal.id ? { ...p, status: nextStatus, executionResult: resultText } : p
              ),
            };
          }),
        };
      })
    );
    setPendingConfirm(null);
  };

  const handleSubmitTurn = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || busy || inFlightSubmitRef.current) return;

    if (isStopListeningPhrase(trimmed)) {
      setTextInput('');
      speech.stopListening();
      speech.stopSpeaking();
      onNotify('info', 'Stopped listening.');
      return;
    }

    const norm = trimmed.toLowerCase().replace(/\s+/g, ' ');
    const nowMs = Date.now();
    if (lastSubmittedRef.current.norm === norm && nowMs - lastSubmittedRef.current.at < 4000) {
      onNotify('info', 'Duplicate command ignored (already submitted).');
      return;
    }
    inFlightSubmitRef.current = true;
    lastSubmittedRef.current = { norm, at: nowMs };

    setTextInput('');
    speech.clearError();

    // Determine target: direct individual agent vs Voice Command / AI Manager
    const talkingToAgent = mode === 'ai_manager' && selectedAgentId !== 'manager';
    const chosenAgent = talkingToAgent
      ? selectableAgents.find((a) => a.id === selectedAgentId) || null
      : null;

    let conv = ensureConversation(
      mode,
      trimmed,
      chosenAgent?.id,
      chosenAgent?.name
    );

    const userMsg: VoiceMessageRecord = {
      id: makeId('vm'),
      conversationId: conv.id,
      workspaceId: workspace.id,
      userId: user?.id || 'local-user',
      speakerType: 'user',
      speakerName: user?.name || 'You',
      text: trimmed,
      language,
      mode,
      timestamp: new Date().toISOString(),
    };
    conv = await appendMessageAndPersist(conv, userMsg);

    // Block honestly if server AI provider is not configured
    if (!status?.configured) {
      const blockedMsg: VoiceMessageRecord = {
        id: makeId('vm'),
        conversationId: conv.id,
        workspaceId: workspace.id,
        userId: user?.id || 'local-user',
        speakerType: 'system',
        speakerName: 'System',
        text: `BLOCKED: No live AI provider is configured on the server. Add an AI Engine API key in Settings > Secrets to receive real AI replies (no simulated voice replies are fabricated).`,
        language,
        mode,
        provider: 'system',
        timestamp: new Date().toISOString(),
      };
      await appendMessageAndPersist(conv, blockedMsg);
      inFlightSubmitRef.current = false;
      return;
    }

    setBusy(true);
    const commandId = makeId('cmd');
    const abortCtrl = new AbortController();
    activeRequestIdRef.current = commandId;
    activeAbortRef.current = abortCtrl;
    try {
      const historyPayload = conv.messages.slice(-12).map((m) => ({
        speakerType: m.speakerType,
        speakerName: m.speakerName,
        agentRole: m.agentRole,
        text: m.text,
      }));

      const endpoint = chosenAgent ? '/api/voice/agent-turn' : '/api/voice/command';
      const bodyPayload = chosenAgent
        ? {
            workspaceId: workspace.id,
            requestId: commandId,
            commandId,
            language,
            text: trimmed,
            agent: {
              id: chosenAgent.id,
              name: chosenAgent.name,
              role: chosenAgent.role,
              instructions: chosenAgent.instructions,
              capabilities: chosenAgent.capabilities,
            },
            history: historyPayload,
            workspaceContext,
          }
        : {
            workspaceId: workspace.id,
            requestId: commandId,
            commandId,
            mode: mode === 'ai_manager' ? 'ai_manager' : 'voice_command',
            language,
            text: trimmed,
            history: historyPayload,
            workspaceContext,
          };

      // Multi-provider priority: Gemini BYOK -> Groq BYOK -> Server Gemini -> Instant Demo Mode
      let data: any = null;
      let handledFallback = false;
      const activeProv = resolveProviderPriority();

      if (activeProv === 'demo') {
        const demo = generateInstantDemoReply({
          speakerName: chosenAgent?.name || 'AI Team Manager',
          prompt: trimmed,
          kind: 'command',
        });
        data = {
          replyText: demo.text,
          provider: 'demo_simulated',
          model: 'instant-demo-mode',
          isSimulated: true,
          latencyMs: 0,
        };
        handledFallback = true;
      } else {
        try {
          const histText = historyPayload
            .map((h) => `${h.speakerName}: ${h.text}`)
            .join('\n');
          const byokRes = await tryByokTextChain({
            signal: abortCtrl.signal,
            dedupeKey: `voice-${commandId}`,
            temperature: 0.6,
            maxOutputTokens: 700,
            systemPrompt: chosenAgent
              ? `You are ${chosenAgent.name} (${chosenAgent.role}). ${chosenAgent.instructions || ''} Respond concisely and conversationally in language "${language}". Never claim to have executed external actions or database writes.`
              : `You are TASKVERSE AI Team Manager responding in language "${language}". Respond concisely and practically. Never claim to have modified tasks, projects, or external systems directly.`,
            userPrompt: `${histText ? `Recent conversation:\n${histText}\n\n` : ''}User: ${trimmed}`,
          });
          if (byokRes) {
            data = {
              replyText: byokRes.text,
              provider: byokRes.provider,
              model: byokRes.model,
              isSimulated: false,
              latencyMs: byokRes.latencyMs,
              estimatedInputTokens: byokRes.estimatedInputTokens,
              estimatedOutputTokens: byokRes.estimatedOutputTokens,
              keySource: 'byok_browser',
            };
          }
        } catch (err) {
          if (err instanceof ByokError && err.isQuotaError) {
            recordQuotaFallback(
              `${err.provider === 'gemini' ? 'Google Gemini' : 'Groq'} (BYOK)`,
              err.retryAfterSec
            );
            const demo = generateInstantDemoReply({
              speakerName: chosenAgent?.name || 'AI Team Manager',
              prompt: trimmed,
              kind: 'command',
            });
            data = {
              replyText: demo.text,
              provider: 'demo_simulated',
              model: 'instant-demo-mode',
              isSimulated: true,
              latencyMs: 0,
            };
            handledFallback = true;
          } else {
            throw err;
          }
        }
      }

      if (!data) {
        const authHdrs = getAuthHeaders ? await getAuthHeaders() : {};
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHdrs },
          body: JSON.stringify(bodyPayload),
          signal: abortCtrl.signal,
        });
        const body = await res.json();

        if (!res.ok) {
          if (isQuotaOrRateLimitResponse(res.status, body)) {
            recordQuotaFallback('Default Server AI', parseRetryAfterSec(res, body));
            const demo = generateInstantDemoReply({
              speakerName: chosenAgent?.name || 'AI Team Manager',
              prompt: trimmed,
              kind: 'command',
            });
            data = {
              replyText: demo.text,
              provider: 'demo_simulated',
              model: 'instant-demo-mode',
              isSimulated: true,
              latencyMs: 0,
            };
            handledFallback = true;
          } else {
            const errMsg: VoiceMessageRecord = {
              id: makeId('vm'),
              conversationId: conv.id,
              workspaceId: workspace.id,
              userId: user?.id || 'local-user',
              speakerType: 'system',
              speakerName: body?.blocked ? 'BLOCKED' : 'Error',
              text: body?.error || `Request failed (${res.status}).`,
              language,
              mode,
              provider: 'system',
              timestamp: new Date().toISOString(),
            };
            await appendMessageAndPersist(conv, errMsg);
            return;
          }
        } else {
          data = body;
        }
      }

      if (handledFallback) {
        onNotify('warning', QUOTA_FALLBACK_MESSAGE);
      }

      const aiMsg: VoiceMessageRecord = {
        id: makeId('vm'),
        conversationId: conv.id,
        workspaceId: workspace.id,
        userId: user?.id || 'local-user',
        speakerType: chosenAgent ? 'agent' : 'manager',
        speakerName: chosenAgent ? data.agentName || chosenAgent.name : 'AI Team Manager',
        agentId: chosenAgent?.id,
        agentRole: chosenAgent?.role,
        text: data.replyText,
        language,
        mode,
        objective: data.objective,
        clarifyingQuestions: data.clarifyingQuestions,
        actionProposals: Array.isArray(data.actionProposals) ? data.actionProposals : undefined,
        provider: data.provider,
        model: data.model,
        estimatedInputTokens: data.estimatedInputTokens,
        estimatedOutputTokens: data.estimatedOutputTokens,
        latencyMs: data.latencyMs,
        timestamp: new Date().toISOString(),
      };
      await appendMessageAndPersist(conv, aiMsg);

      onRecordUsage({
        id: makeId('usg'),
        workspaceId: workspace.id,
        operation: chosenAgent ? 'voice_agent_chat' : 'voice_command',
        agentName: chosenAgent ? data.agentName || chosenAgent.name : 'AI Team Manager',
        provider: 'gemini',
        model: data.model || status?.model || 'gemini-3.5-flash-lite',
        isSimulated: false,
        estimatedInputTokens: data.estimatedInputTokens || 0,
        estimatedOutputTokens: data.estimatedOutputTokens || 0,
        latencyMs: data.latencyMs || 0,
        queueWaitMs: data.queueWaitMs || 0,
        retryCount: data.retryCount || 0,
        keySource: data.keySource,
        outcome: 'success',
        timestamp: new Date().toISOString(),
      });

      if (autoSpeak && speech.synthesisSupported) {
        speech.speak(aiMsg.text, language);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        await appendMessageAndPersist(conv, {
          id: makeId('vm'),
          conversationId: conv.id,
          workspaceId: workspace.id,
          userId: user?.id || 'local-user',
          speakerType: 'system',
          speakerName: 'Cancelled',
          text: 'Request was cancelled by user.',
          language,
          mode,
          provider: 'system',
          timestamp: new Date().toISOString(),
        });
        return;
      }
      const msgText = err instanceof Error ? err.message : 'Network error calling voice API.';
      await appendMessageAndPersist(conv, {
        id: makeId('vm'),
        conversationId: conv.id,
        workspaceId: workspace.id,
        userId: user?.id || 'local-user',
        speakerType: 'system',
        speakerName: 'Error',
        text: msgText,
        language,
        mode,
        provider: 'system',
        timestamp: new Date().toISOString(),
      });
    } finally {
      if (activeRequestIdRef.current === commandId) {
        activeRequestIdRef.current = null;
        activeAbortRef.current = null;
      }
      inFlightSubmitRef.current = false;
      setBusy(false);
    }
  };

  const speakAsync = (text: string, lang: VoiceLanguageCode): Promise<void> =>
    new Promise((resolve) => {
      if (!autoSpeak || !speech.synthesisSupported || stopMeetingFlagRef.current) {
        resolve();
        return;
      }
      speech.speak(text, lang, () => resolve());
    });

  const waitWhilePaused = async () => {
    while (pauseMeetingFlagRef.current && !stopMeetingFlagRef.current) {
      await new Promise((r) => window.setTimeout(r, 250));
    }
  };

  const handleTogglePauseMeeting = () => {
    const next = !pauseMeetingFlagRef.current;
    pauseMeetingFlagRef.current = next;
    setMeetingPaused(next);
    if (next) {
      speech.stopSpeaking();
      onNotify('info', 'Meeting paused. Resume when ready.');
    } else {
      onNotify('info', 'Meeting resumed.');
    }
  };

  const handleStopMeeting = () => {
    stopMeetingFlagRef.current = true;
    pauseMeetingFlagRef.current = false;
    setMeetingPaused(false);
    void cancelActiveServerRequest();
    speech.stopSpeaking();
    speech.stopListening();
    setMeetingRunning(false);
    onNotify('info', 'Team meeting stopped and active request cancelled.');
  };

  const handleStartMeeting = async (objectiveOverride?: string) => {
    const objective = (objectiveOverride ?? meetingObjective).trim();
    if (objective.length < 3) {
      onNotify('warning', 'Enter or speak a meeting objective first.');
      return;
    }
    const chosenAgents = selectableAgents.filter((a) => participantIds.includes(a.id)).slice(0, 6);
    if (chosenAgents.length === 0) {
      onNotify('warning', 'Select at least one AI agent to join the meeting.');
      return;
    }
    if (!status?.configured) {
      onNotify('warning', 'BLOCKED: AI Engine API key is not configured on the server.');
      return;
    }

    stopMeetingFlagRef.current = false;
    pauseMeetingFlagRef.current = false;
    setMeetingPaused(false);
    setMeetingRunning(true);
    setBusy(true);

    const maxTurns = Math.min(status.maxMeetingTurns || 10, chosenAgents.length + 2);
    setMeetingTurnCounter({ current: 0, max: maxTurns });

    let conv: VoiceConversationRecord = {
      id: makeId('vmc'),
      workspaceId: workspace.id,
      userId: user?.id || 'local-user',
      mode: 'team_meeting',
      title: `Meeting: ${objective.slice(0, 90)}`,
      language,
      participantAgentIds: chosenAgents.map((a) => a.id),
      turnCount: 0,
      maxTurns,
      status: 'active',
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      persistenceSource: 'local_only',
    };
    setConversations((prev) => [conv, ...prev]);
    setActiveConvId(conv.id);

    const meetingTurns: VoiceMessageRecord[] = [];
    let totalTokens = 0;
    let finalSummary = '';
    let finalStatus: 'completed' | 'stopped' | 'blocked' = 'completed';

    // Record user kickoff
    const userMsg: VoiceMessageRecord = {
      id: makeId('vm'),
      conversationId: conv.id,
      workspaceId: workspace.id,
      userId: user?.id || 'local-user',
      speakerType: 'user',
      speakerName: user?.name || 'You',
      text: `Meeting objective: ${objective}`,
      language,
      mode: 'team_meeting',
      timestamp: new Date().toISOString(),
    };
    conv = await appendMessageAndPersist(conv, userMsg);

    const queue: { kind: 'manager_intro' | 'agent_turn' | 'manager_summary'; agent?: typeof chosenAgents[0] }[] = [
      { kind: 'manager_intro' },
      ...chosenAgents.map((agent) => ({ kind: 'agent_turn' as const, agent })),
      { kind: 'manager_summary' },
    ];

    try {
      for (let idx = 0; idx < queue.length; idx += 1) {
        await waitWhilePaused();
        if (stopMeetingFlagRef.current) {
          finalStatus = 'stopped';
          break;
        }

        // If user interjected with a follow-up question, let AI Team Manager answer in context before continuing
        while (pendingFollowupsRef.current.length > 0 && !stopMeetingFlagRef.current) {
          const interjection = pendingFollowupsRef.current.shift()!;
          const userFollowMsg: VoiceMessageRecord = {
            id: makeId('vm'),
            conversationId: conv.id,
            workspaceId: workspace.id,
            userId: user?.id || 'local-user',
            speakerType: 'user',
            speakerName: user?.name || 'You',
            text: interjection,
            language,
            mode: 'team_meeting',
            timestamp: new Date().toISOString(),
          };
          meetingTurns.push(userFollowMsg);
          conv = await appendMessageAndPersist(conv, userFollowMsg);

          const fReqId = makeId('mf');
          const fAbort = new AbortController();
          activeRequestIdRef.current = fReqId;
          activeAbortRef.current = fAbort;
          const fHdrs = getAuthHeaders ? await getAuthHeaders() : {};
          const fRes = await fetch('/api/voice/meeting-turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...fHdrs },
            signal: fAbort.signal,
            body: JSON.stringify({
              workspaceId: workspace.id,
              requestId: fReqId,
              turnKind: 'user_followup',
              userFollowupText: interjection,
              objective,
              language,
              turnIndex: Math.min(maxTurns, meetingTurns.length + 1),
              maxTurns: maxTurns + 4,
              participants: chosenAgents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
              transcript: meetingTurns.slice(-14).map((t) => ({
                speakerType: t.speakerType,
                speakerName: t.speakerName,
                agentRole: t.agentRole,
                text: t.text,
              })),
              workspaceContext,
            }),
          });
          const fData = await fRes.json();
          if (fRes.ok && fData?.replyText) {
            const fMsg: VoiceMessageRecord = {
              id: makeId('vm'),
              conversationId: conv.id,
              workspaceId: workspace.id,
              userId: user?.id || 'local-user',
              speakerType: 'manager',
              speakerName: fData.speakerName || 'AI Team Manager',
              text: fData.replyText,
              language,
              mode: 'team_meeting',
              provider: fData.provider,
              model: fData.model,
              latencyMs: fData.latencyMs,
              timestamp: new Date().toISOString(),
            };
            meetingTurns.push(fMsg);
            totalTokens += (fData.estimatedInputTokens || 0) + (fData.estimatedOutputTokens || 0);
            conv = await appendMessageAndPersist(conv, fMsg);
            await speakAsync(fMsg.text, language);
          }
        }

        if (stopMeetingFlagRef.current) {
          finalStatus = 'stopped';
          break;
        }

        const item = queue[idx];
        const turnIndex = idx + 1;
        setMeetingTurnCounter({ current: turnIndex, max: queue.length });

        const turnReqId = makeId('mt');
        const turnAbort = new AbortController();
        activeRequestIdRef.current = turnReqId;
        activeAbortRef.current = turnAbort;
        const authHdrs = getAuthHeaders ? await getAuthHeaders() : {};
        const res = await fetch('/api/voice/meeting-turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHdrs },
          signal: turnAbort.signal,
          body: JSON.stringify({
            workspaceId: workspace.id,
            requestId: turnReqId,
            commandId: turnReqId,
            turnKind: item.kind,
            objective,
            language,
            turnIndex,
            maxTurns,
            participants: chosenAgents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
            activeAgent: item.agent
              ? {
                  id: item.agent.id,
                  name: item.agent.name,
                  role: item.agent.role,
                  instructions: item.agent.instructions,
                  capabilities: item.agent.capabilities,
                }
              : undefined,
            transcript: meetingTurns.map((t) => ({
              speakerType: t.speakerType,
              speakerName: t.speakerName,
              agentRole: t.agentRole,
              text: t.text,
            })),
            workspaceContext,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          finalStatus = 'blocked';
          await appendMessageAndPersist(conv, {
            id: makeId('vm'),
            conversationId: conv.id,
            workspaceId: workspace.id,
            userId: user?.id || 'local-user',
            speakerType: 'system',
            speakerName: data?.blocked ? 'BLOCKED' : 'Error',
            text: data?.error || `Meeting turn failed (${res.status}).`,
            language,
            mode: 'team_meeting',
            provider: 'system',
            timestamp: new Date().toISOString(),
          });
          break;
        }

        const turnMsg: VoiceMessageRecord = {
          id: makeId('vm'),
          conversationId: conv.id,
          workspaceId: workspace.id,
          userId: user?.id || 'local-user',
          speakerType: data.speakerType === 'agent' ? 'agent' : 'manager',
          speakerName: data.speakerName,
          agentId: data.agentId,
          agentRole: data.agentRole,
          text: data.replyText,
          language,
          mode: 'team_meeting',
          provider: data.provider,
          model: data.model,
          estimatedInputTokens: data.estimatedInputTokens,
          estimatedOutputTokens: data.estimatedOutputTokens,
          latencyMs: data.latencyMs,
          timestamp: new Date().toISOString(),
        };
        meetingTurns.push(turnMsg);
        totalTokens += (data.estimatedInputTokens || 0) + (data.estimatedOutputTokens || 0);
        if (item.kind === 'manager_summary') {
          finalSummary = data.replyText;
        }
        conv = await appendMessageAndPersist(
          conv,
          turnMsg,
          item.kind === 'manager_summary' ? 'completed' : 'active',
          item.kind === 'manager_summary' ? data.replyText : undefined
        );

        onRecordUsage({
          id: makeId('usg'),
          workspaceId: workspace.id,
          operation: item.kind === 'manager_summary' ? 'voice_meeting_summary' : 'voice_meeting_turn',
          agentName: data.speakerName,
          provider: 'gemini',
          model: data.model || status?.model || 'gemini-3.5-flash-lite',
          isSimulated: false,
          estimatedInputTokens: data.estimatedInputTokens || 0,
          estimatedOutputTokens: data.estimatedOutputTokens || 0,
          latencyMs: data.latencyMs || 0,
          queueWaitMs: data.queueWaitMs || 0,
          retryCount: data.retryCount || 0,
          keySource: data.keySource,
          outcome: 'success',
          timestamp: new Date().toISOString(),
        });

        await speakAsync(turnMsg.text, language);
      }

      if (stopMeetingFlagRef.current) {
        finalStatus = 'stopped';
      }

      const meetingRecord: VoiceMeetingRecord = {
        id: makeId('mtg'),
        conversationId: conv.id,
        workspaceId: workspace.id,
        userId: user?.id || 'local-user',
        objective,
        language,
        participantAgentIds: chosenAgents.map((a) => a.id),
        participantNames: chosenAgents.map((a) => a.name),
        turns: meetingTurns,
        summary: finalSummary || (finalStatus === 'stopped' ? 'Meeting stopped early by user.' : 'Meeting ended before summary.'),
        status: finalStatus,
        maxTurns,
        totalEstimatedTokens: totalTokens,
        createdAt: conv.createdAt,
        updatedAt: new Date().toISOString(),
        persistenceSource: 'local_only',
      };

      const fsSave = await saveVoiceMeetingDoc({
        id: meetingRecord.id,
        conversationId: meetingRecord.conversationId,
        workspaceId: meetingRecord.workspaceId,
        objective: meetingRecord.objective,
        language: meetingRecord.language,
        participantAgentIds: meetingRecord.participantAgentIds,
        summary: meetingRecord.summary,
        status: meetingRecord.status,
        turnCount: meetingTurns.length,
        totalEstimatedTokens: totalTokens,
      });

      if (fsSave.saved) {
        meetingRecord.persistenceSource = 'firestore';
        setFirestoreNotice(null);
      } else {
        meetingRecord.persistenceSource = 'local_only';
        meetingRecord.persistenceError = fsSave.error;
        setFirestoreNotice(`Local session only — Firestore meeting write blocked: ${fsSave.error}`);
      }

      setMeetings((prev) => [meetingRecord, ...prev]);
      if (finalStatus === 'completed') {
        onNotify('success', `Meeting finished (${meetingTurns.length} turns, ~${totalTokens} est. tokens).`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        finalStatus = 'stopped';
      } else {
        finalStatus = 'blocked';
      }
    } finally {
      activeRequestIdRef.current = null;
      activeAbortRef.current = null;
      setMeetingRunning(false);
      setBusy(false);
    }
  };

  const toggleParticipant = (agentId: string) => {
    const maxAllowed = status?.maxMeetingParticipants || 6;
    if (participantIds.includes(agentId)) {
      setParticipantIds((prev) => prev.filter((id) => id !== agentId));
      return;
    }
    if (participantIds.length >= maxAllowed) {
      onNotify('warning', `Max ${maxAllowed} agents allowed per meeting.`);
      return;
    }
    setParticipantIds((prev) => [...prev, agentId]);
  };

  const handleMicToggle = () => {
    if (speech.isListening) {
      speech.stopListening();
      return;
    }
    // Explain why microphone access is needed before triggering browser prompt if not yet granted
    if (speech.permissionState !== 'granted') {
      setMicPermissionModalOpen(true);
      return;
    }
    speech.startListening();
  };

  const handleConfirmMicPermission = async () => {
    const granted = await speech.requestMicPermission();
    setMicPermissionModalOpen(false);
    if (granted) {
      speech.startListening();
    }
  };

  const languages = status?.supportedLanguages || DEFAULT_LANGUAGES;
  const activeAgentObj = selectableAgents.find((a) => a.id === selectedAgentId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Voice Command Center 2.0"
        description={`Speak or type in English, Hindi, Hinglish, and more for ${workspace.name}. Control AI teams, run automations, ask agents directly, or host interruptible voice meetings.`}
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('meeting-room')}
              className={primaryButtonClass()}
            >
              <Users className="h-4 w-4" />
              Avatar Meeting Room
            </button>
            <button
              type="button"
              onClick={() => setShowHistory((s) => !s)}
              className={secondaryButtonClass()}
            >
              <History className="h-4 w-4" />
              History ({conversations.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveConvId(null);
                speech.stopSpeaking();
              }}
              className={secondaryButtonClass()}
            >
              New Session
            </button>
          </>
        }
      />

      {/* Honest Provider, Browser Speech, & Firestore Status Notices */}
      <div className="space-y-2.5">
        {!statusLoading && !status?.configured && (
          <NoticeStrip
            tone="warning"
            title="AI Backend BLOCKED"
            message="No live AI Engine API key is configured on the server. Add it in Settings > Secrets to enable real Voice Command, AI Manager, and Team Meeting replies. No fake AI responses will be generated."
          />
        )}
        {!speech.isOnline && (
          <NoticeStrip
            tone="warning"
            title="Offline"
            message="You appear to be offline. Voice recognition and live AI requests require an active internet connection."
          />
        )}
        {!speech.recognitionSupported && (
          <NoticeStrip
            tone="info"
            title="Voice Input Unavailable"
            message="This browser does not expose SpeechRecognition. Use the text input below, or open in Chrome, Edge, or Safari for microphone dictation."
          />
        )}
        {speech.error && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-900 dark:text-rose-100">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{speech.error}</span>
            </div>
            <button
              type="button"
              onClick={speech.clearError}
              aria-label="Dismiss voice error"
              className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {firestoreNotice && (
          <NoticeStrip
            tone="info"
            title="Persistence Status (taskverse-ai-118c5)"
            message={firestoreNotice}
          />
        )}
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          {
            id: 'voice_command' as const,
            title: 'Voice Command',
            desc: 'Give commands to the entire workforce',
            icon: Mic,
          },
          {
            id: 'ai_manager' as const,
            title: 'AI Manager & 1:1 Agent',
            desc: 'Talk directly with manager or any agent',
            icon: BrainCircuit,
          },
          {
            id: 'team_meeting' as const,
            title: 'Team Meeting',
            desc: 'Selected AI members discuss in turns',
            icon: Users,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (meetingRunning) handleStopMeeting();
                setMode(tab.id);
              }}
              className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                active
                  ? 'border-violet-500 bg-violet-600/10 dark:bg-violet-500/15'
                  : 'border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] hover:border-slate-300 dark:hover:border-[#2A3856]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 ${active ? 'text-violet-600 dark:text-violet-400' : 'text-slate-500'}`} />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tab.title}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{tab.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Main Split Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Controls & Microphone Stage */}
        <section className={`lg:col-span-4 ${cardClass()} p-5 space-y-5`}>
          {/* Language & Voice Playback Bar */}
          <div className="space-y-3">
            <div>
              <label htmlFor="voice-lang" className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                <Globe className="h-3.5 w-3.5" />
                Voice & Reply Language
              </label>
              <select
                id="voice-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value as VoiceLanguageCode)}
                className={inputClass()}
              >
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.nativeLabel}
                  </option>
                ))}
              </select>
              {speech.synthesisSupported && !speech.hasMatchingVoice && (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                  No dedicated browser voice found for {language}; system default voice will be used.
                </p>
              )}
            </div>

            {/* Agent / Team Selection */}
            {mode === 'ai_manager' && (
              <div>
                <label htmlFor="voice-target-agent" className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  <Bot className="h-3.5 w-3.5" />
                  Speak Directly To
                </label>
                <select
                  id="voice-target-agent"
                  value={selectedAgentId}
                  onChange={(e) => setSelectedAgentId(e.target.value)}
                  className={inputClass()}
                >
                  <option value="manager">AI Team Manager (Orchestrator)</option>
                  {selectableAgents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.role})
                    </option>
                  ))}
                </select>
                {activeAgentObj && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {activeAgentObj.description}
                  </p>
                )}
              </div>
            )}

            {mode === 'team_meeting' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span>Meeting Participants ({participantIds.length}/{status?.maxMeetingParticipants || 6})</span>
                  <span className="text-[11px] text-slate-500">Max {status?.maxMeetingTurns || 10} turns</span>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {selectableAgents.map((a) => {
                    const checked = participantIds.includes(a.id);
                    return (
                      <label
                        key={a.id}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-violet-500 bg-violet-600/10 text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-[#1E2942] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleParticipant(a.id)}
                          disabled={meetingRunning}
                          className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                        />
                        <span className="font-medium truncate">{a.name}</span>
                        <span className="text-[10px] opacity-75 truncate ml-auto">{a.role}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Central Large Microphone Button */}
          <div className="flex flex-col items-center justify-center py-4 border-y border-slate-200 dark:border-[#1E2942]">
            <button
              type="button"
              onClick={handleMicToggle}
              disabled={!speech.recognitionSupported || busy || meetingRunning}
              aria-label={speech.isListening ? 'Stop listening' : 'Start voice command'}
              className={`relative flex h-24 w-24 items-center justify-center rounded-full transition-all focus:outline-none focus:ring-4 focus:ring-violet-500/40 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                speech.isListening
                  ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 scale-105'
                  : 'bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-600/25'
              }`}
            >
              {speech.isListening && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-2 border-rose-400 animate-ping"
                />
              )}
              {speech.isListening ? <MicOff className="h-9 w-9" /> : <Mic className="h-9 w-9" />}
            </button>

            <div className="mt-3 text-center">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {speech.isListening
                  ? 'Listening… say "Stop listening" anytime'
                  : speech.isPaused
                  ? 'Listening paused — edit or resume'
                  : busy
                  ? 'AI thinking…'
                  : speech.isSpeaking
                  ? 'AI speaking…'
                  : speech.recognitionSupported
                  ? 'Tap microphone to speak'
                  : 'Use text fallback below'}
              </div>
              <div className="mt-1 flex items-center justify-center gap-1 h-4" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={`w-1 rounded-full transition-all ${
                      speech.isListening
                        ? 'bg-rose-500 animate-pulse'
                        : speech.isSpeaking
                        ? 'bg-violet-500 animate-pulse'
                        : speech.isPaused
                        ? 'bg-amber-500'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                    style={{
                      height: speech.isListening || speech.isSpeaking ? `${8 + ((bar * 5) % 10)}px` : '4px',
                      animationDelay: `${bar * 120}ms`,
                    }}
                  />
                ))}
              </div>
              {(speech.isListening || speech.isPaused) && (
                <div className="mt-2.5 flex items-center justify-center gap-2">
                  {speech.isListening ? (
                    <button
                      type="button"
                      onClick={speech.pauseListening}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pause className="h-3 w-3" />
                      Pause Mic
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => speech.resumeListening()}
                      className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-violet-500 cursor-pointer"
                    >
                      <Play className="h-3 w-3" />
                      Resume Mic
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={speech.stopListening}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <Square className="h-3 w-3" />
                    Stop
                  </button>
                </div>
              )}
            </div>

            {speech.interimTranscript && (
              <div className="mt-3 w-full rounded-lg bg-slate-100 dark:bg-[#090E1C] px-3 py-2 text-xs text-slate-700 dark:text-slate-200 italic">
                “{speech.interimTranscript}”
              </div>
            )}

            {/* Playback, Voice Selection & Stop Speaking Controls */}
            <div className="mt-4 w-full space-y-2.5">
              {speech.synthesisSupported && speech.voices.length > 0 && (
                <div>
                  <label htmlFor="voice-tts-select" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Spoken Output Voice
                  </label>
                  <select
                    id="voice-tts-select"
                    value={speech.selectedVoiceURI}
                    onChange={(e) => speech.setSelectedVoiceURI(e.target.value)}
                    className={`${inputClass()} text-xs py-1.5`}
                  >
                    <option value="">Auto-match ({resolveSpeechLocale(language)})</option>
                    {[...speech.voices]
                      .sort((a, b) => {
                        const prefix = resolveSpeechLocale(language).split('-')[0].toLowerCase();
                        const aMatch = a.lang.toLowerCase().startsWith(prefix) ? 0 : 1;
                        const bMatch = b.lang.toLowerCase().startsWith(prefix) ? 0 : 1;
                        return aMatch - bMatch || a.name.localeCompare(b.name);
                      })
                      .slice(0, 40)
                      .map((v, idx) => {
                        const optionId = getVoiceOptionId(v);
                        return (
                          <option key={`${optionId}::${idx}`} value={optionId}>
                            {v.name} ({v.lang})
                          </option>
                        );
                      })}
                  </select>
                </div>
              )}

              <label className="flex items-center justify-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSendVoice}
                  onChange={(e) => setAutoSendVoice(e.target.checked)}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                Auto-send transcript (off = edit before sending)
              </label>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoSpeak;
                    setAutoSpeak(next);
                    speech.setIsMuted(!next);
                    if (!next) speech.stopSpeaking();
                  }}
                  className={secondaryButtonClass()}
                  aria-pressed={autoSpeak}
                >
                  {autoSpeak ? <Volume2 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" /> : <VolumeX className="h-3.5 w-3.5" />}
                  {autoSpeak ? 'Mute' : 'Unmute'}
                </button>
                {speech.permissionState === 'blocked' || speech.permissionState === 'denied' ? (
                  <button
                    type="button"
                    onClick={() => void handleConfirmMicPermission()}
                    className={secondaryButtonClass()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Mic
                  </button>
                ) : null}
                {speech.isSpeaking && (
                  <button
                    type="button"
                    onClick={speech.stopSpeaking}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <Square className="h-3 w-3" />
                    Interrupt
                  </button>
                )}
                {busy && !meetingRunning && (
                  <button
                    type="button"
                    onClick={() => void handleCancelRequest()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-500 cursor-pointer"
                  >
                    <Square className="h-3 w-3" />
                    Cancel Request
                  </button>
                )}
                {meetingRunning && (
                  <>
                    <button
                      type="button"
                      onClick={handleTogglePauseMeeting}
                      className={secondaryButtonClass()}
                    >
                      {meetingPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                      {meetingPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopMeeting}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                    >
                      <Square className="h-3 w-3" />
                      Stop Meeting
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Honest Capabilities Summary */}
          <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <div className="flex justify-between">
              <span>AI Model</span>
              <span className="font-mono text-slate-700 dark:text-slate-200">
                {status?.configured ? status.model : 'BLOCKED'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Speech Input</span>
              <span className="text-slate-700 dark:text-slate-200">
                {speech.recognitionSupported ? 'Web Speech API' : 'Unsupported'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Speech Output</span>
              <span className="text-slate-700 dark:text-slate-200">
                {speech.synthesisSupported ? 'SpeechSynthesis' : 'Unsupported'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Firebase Storage</span>
              <span className="text-slate-700 dark:text-slate-200">
                {activeConversation?.persistenceSource === 'firestore' ? 'Firestore' : 'Local session'}
              </span>
            </div>
          </div>
        </section>

        {/* Right Conversation Transcript & Input Fallback */}
        <section className={`lg:col-span-8 ${cardClass()} flex flex-col min-h-[540px]`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {mode === 'team_meeting'
                  ? 'Team Voice Meeting Transcript'
                  : mode === 'ai_manager'
                  ? `Direct Chat: ${selectedAgentId === 'manager' ? 'AI Team Manager' : activeAgentObj?.name || 'Agent'}`
                  : 'Live Voice Command Transcript'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {meetingRunning
                  ? `Turn ${meetingTurnCounter.current} of ${meetingTurnCounter.max} in progress`
                  : activeConversation
                  ? `${activeConversation.messages.length} messages · ${activeConversation.persistenceSource === 'firestore' ? 'Saved to Firestore' : 'Local session'}`
                  : 'Ready — press the microphone or type below'}
              </p>
            </div>
            {speech.isSpeaking && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-400">
                <Volume2 className="h-3.5 w-3.5 animate-pulse" />
                AI Speaking
              </span>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[460px]">
            {(!activeConversation || activeConversation.messages.length === 0) && (
              <div className="py-10 text-center space-y-4">
                <MessageSquare className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" />
                <div>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Start a voice command, direct manager chat, or team meeting.
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Sensitive actions (emails, deletions, spending, publishing, security changes) always require explicit approval.
                  </p>
                </div>
                {mode !== 'team_meeting' && (
                  <div className="flex flex-wrap justify-center gap-2 max-w-2xl mx-auto pt-2">
                    {QUICK_COMMANDS.map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => {
                          if (q.lang) setLanguage(q.lang);
                          setTextInput(q.text);
                        }}
                        className="rounded-lg border border-slate-200 dark:border-[#2A3856] bg-slate-50 dark:bg-[#090E1C] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-violet-500 transition-colors cursor-pointer"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeConversation?.messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border p-4 space-y-2 ${
                  m.speakerType === 'user'
                    ? 'ml-auto max-w-[85%] border-violet-500/40 bg-violet-600/10 dark:bg-violet-500/15'
                    : m.speakerType === 'system'
                    ? 'border-amber-300 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25'
                    : 'mr-auto max-w-[92%] border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <MetaLine
                    items={[
                      m.speakerName,
                      m.agentRole,
                      m.provider === 'gemini' ? m.model : m.provider === 'system' ? 'Status' : null,
                      m.latencyMs ? `${m.latencyMs}ms` : null,
                      formatTimeAgo(m.timestamp),
                    ]}
                  />
                  {m.speakerType !== 'user' && speech.synthesisSupported && (
                    <button
                      type="button"
                      onClick={() => speech.speak(m.text, m.language)}
                      aria-label={`Read reply from ${m.speakerName} aloud`}
                      className="text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {m.text}
                </p>

                {m.clarifyingQuestions && m.clarifyingQuestions.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-[#1E2942] space-y-1">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Clarifying Questions
                    </div>
                    {m.clarifyingQuestions.map((q, qi) => (
                      <button
                        key={qi}
                        type="button"
                        onClick={() => setTextInput(q)}
                        className="block text-left text-xs text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                      >
                        • {q}
                      </button>
                    ))}
                  </div>
                )}

                {m.actionProposals && m.actionProposals.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-[#1E2942] space-y-2">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Proposed Actions
                    </div>
                    {m.actionProposals.map((p) => (
                      <div
                        key={p.id}
                        className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                          p.requiresConfirmation && p.status === 'pending_confirmation'
                            ? 'border-amber-400/70 bg-amber-50/70 dark:bg-amber-950/30'
                            : 'border-slate-200 dark:border-[#2A3856] bg-white dark:bg-[#0F1629]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            {p.requiresConfirmation && <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />}
                            {p.label}
                          </span>
                          <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                            {p.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{p.summary}</p>
                        {p.confirmationReason && p.status === 'pending_confirmation' && (
                          <p className="text-amber-800 dark:text-amber-300 font-medium">
                            {p.confirmationReason}
                          </p>
                        )}
                        {p.executionResult && (
                          <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                            {p.executionResult}
                          </p>
                        )}
                        {(p.status === 'ready' || p.status === 'pending_confirmation') && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                p.requiresConfirmation
                                  ? setPendingConfirm(p)
                                  : void executeProposalAction(p, m.id)
                              }
                              className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-violet-500 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {p.requiresConfirmation ? 'Review & Confirm' : 'Run Action'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConversations((prev) =>
                                  prev.map((c) =>
                                    c.id !== activeConvId
                                      ? c
                                      : {
                                          ...c,
                                          messages: c.messages.map((msg) =>
                                            msg.id !== m.id
                                              ? msg
                                              : {
                                                  ...msg,
                                                  actionProposals: msg.actionProposals?.map((ap) =>
                                                    ap.id === p.id ? { ...ap, status: 'cancelled' } : ap
                                                  ),
                                                }
                                          ),
                                        }
                                  )
                                )
                              }
                              className="rounded-md border border-slate-300 dark:border-[#2A3856] px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>

          {/* Input Fallback Bar (Keyboard Accessible) */}
          <div className="p-4 border-t border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#0B1120] rounded-b-xl space-y-2.5">
            {mode === 'team_meeting' ? (
              <>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={meetingRunning ? meetingFollowup : meetingObjective}
                    onChange={(e) =>
                      meetingRunning
                        ? setMeetingFollowup(e.target.value)
                        : setMeetingObjective(e.target.value)
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (meetingRunning) {
                          const q = meetingFollowup.trim();
                          if (q) {
                            pendingFollowupsRef.current.push(q);
                            setMeetingFollowup('');
                            speech.stopSpeaking();
                            onNotify('info', 'Follow-up queued — AI Manager will answer next.');
                          }
                        } else {
                          void handleStartMeeting();
                        }
                      }
                    }}
                    placeholder={
                      meetingRunning
                        ? 'Interrupt or ask a follow-up question during the meeting…'
                        : language === 'hi-IN'
                        ? 'मीटिंग का उद्देश्य लिखें या बोलें…'
                        : language === 'hinglish'
                        ? 'Meeting ka objective likho ya bolo…'
                        : 'Speak or type meeting objective (e.g., Plan Q1 launch across research, marketing, and engineering)…'
                    }
                    className={inputClass()}
                  />
                  {meetingRunning ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const q = meetingFollowup.trim();
                          if (q) {
                            pendingFollowupsRef.current.push(q);
                            setMeetingFollowup('');
                            speech.stopSpeaking();
                            onNotify('info', 'Follow-up queued — AI Manager will answer next.');
                          }
                        }}
                        disabled={!meetingFollowup.trim()}
                        className={secondaryButtonClass()}
                      >
                        <Send className="h-4 w-4" />
                        Ask
                      </button>
                      <button
                        type="button"
                        onClick={handleTogglePauseMeeting}
                        className={secondaryButtonClass()}
                      >
                        {meetingPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                        {meetingPaused ? 'Resume' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        onClick={handleStopMeeting}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500 cursor-pointer"
                      >
                        <Square className="h-4 w-4" />
                        Stop
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStartMeeting()}
                      disabled={busy || participantIds.length === 0}
                      className={primaryButtonClass()}
                    >
                      <Play className="h-4 w-4" />
                      Start Meeting
                    </button>
                  )}
                </div>
                {!meetingRunning &&
                  activeConversation &&
                  activeConversation.mode === 'team_meeting' &&
                  activeConversation.messages.length >= 2 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleExtractMeetingTasks(activeConversation)}
                        disabled={extractingTasks || !status?.configured}
                        className={secondaryButtonClass()}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                        {extractingTasks ? 'Extracting tasks…' : 'Create Tasks from Meeting'}
                      </button>
                    </div>
                  )}
              </>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !busy) {
                      e.preventDefault();
                      void handleSubmitTurn(textInput);
                    }
                  }}
                  disabled={busy}
                  placeholder={
                    language === 'hi-IN'
                      ? 'बोलें या यहाँ अपना कमांड टाइप करें…'
                      : language === 'hinglish'
                      ? 'Bolo ya apna Hinglish command type karo (e.g., Marketing team ko task assign karo)…'
                      : 'Type or edit transcript before sending (text fallback always available)…'
                  }
                  className={inputClass()}
                />
                <button
                  type="button"
                  onClick={() => void handleSubmitTurn(textInput)}
                  disabled={busy || textInput.trim().length < 2}
                  className={primaryButtonClass()}
                >
                  <Send className="h-4 w-4" />
                  {busy ? 'Sending…' : 'Send'}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Microphone Permission Explanation Modal */}
      {micPermissionModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <Mic className="h-5 w-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Allow Microphone Access?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  TASKVERSE AI uses your browser’s speech recognition only while listening to convert your spoken Hindi, English, or Hinglish instructions into an editable transcript. Audio is not stored by our server, and you can type commands anytime instead.
                </p>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  On Android Chrome: tap the lock/tune icon in the address bar → Permissions → Microphone → Allow.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMicPermissionModalOpen(false)}
                className={secondaryButtonClass()}
              >
                Use Text Input
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmMicPermission()}
                className={primaryButtonClass()}
              >
                Enable Microphone
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved History Drawer / Section */}
      {showHistory && (
        <section className={`${cardClass()} p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Conversation & Meeting History ({workspace.name})
            </h2>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              aria-label="Close history"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {conversations.length === 0 && meetings.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No saved voice sessions in this workspace yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  Conversations ({conversations.length})
                </div>
                {conversations.slice(0, 10).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveConvId(c.id);
                      setMode(c.mode);
                      setShowHistory(false);
                    }}
                    className={`w-full text-left rounded-lg border p-3 hover:border-violet-500 transition-colors cursor-pointer ${
                      c.id === activeConvId
                        ? 'border-violet-500 bg-violet-600/10'
                        : 'border-slate-200 dark:border-[#1E2942]'
                    }`}
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {c.title}
                    </div>
                    <div className="mt-1">
                      <MetaLine
                        items={[
                          c.mode.replace(/_/g, ' '),
                          `${c.messages.length} msgs`,
                          c.language,
                          c.persistenceSource === 'firestore' ? 'Firestore' : 'Local',
                          formatTimeAgo(c.updatedAt),
                        ]}
                      />
                    </div>
                  </button>
                ))}
              </div>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  Saved Meetings ({meetings.length})
                </div>
                {meetings.slice(0, 10).map((mt) => (
                  <div
                    key={mt.id}
                    className="rounded-lg border border-slate-200 dark:border-[#1E2942] p-3 space-y-1"
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {mt.objective}
                    </div>
                    <MetaLine
                      items={[
                        mt.status,
                        `${mt.turns.length} turns`,
                        `~${mt.totalEstimatedTokens} tokens`,
                        mt.persistenceSource === 'firestore' ? 'Firestore' : 'Local',
                        formatTimeAgo(mt.updatedAt),
                      ]}
                    />
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                      {mt.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Explicit Confirmation Modal for Sensitive Actions */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
        >
          <div className={`${cardClass()} w-full max-w-md p-6 space-y-4 shadow-2xl`}>
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-6 w-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Explicit Confirmation Required
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {pendingConfirm.confirmationReason}
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] p-3 text-sm space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100">{pendingConfirm.label}</div>
              <div className="text-xs text-slate-600 dark:text-slate-400">{pendingConfirm.summary}</div>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className={secondaryButtonClass()}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const ownerMsg = activeConversation?.messages.find((m) =>
                    m.actionProposals?.some((p) => p.id === pendingConfirm.id)
                  );
                  if (ownerMsg) void executeProposalAction(pendingConfirm, ownerMsg.id);
                  else setPendingConfirm(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 cursor-pointer"
              >
                Confirm Action
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick link back to Security / Settings if provider blocked */}
      {!status?.configured && (
        <div className="flex flex-wrap gap-3 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="text-violet-700 dark:text-violet-400 font-medium hover:underline cursor-pointer"
          >
            Open Settings
          </button>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="text-violet-700 dark:text-violet-400 font-medium hover:underline cursor-pointer"
          >
            Open Security Center
          </button>
        </div>
      )}
    </div>
  );
}
