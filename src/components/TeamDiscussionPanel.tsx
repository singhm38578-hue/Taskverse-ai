import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  History,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Square,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AIAgent, TaskPriority, VoiceLanguageCode } from '../types';
import { getAgentAvatarTone, getAgentInitials } from '../data/aiTeamTemplates';
import { CopyPromptButton } from './CopyPromptButton';
import { ViralShareCardButton } from './ViralShareCardModal';
import { auth } from '../lib/firebase';
import {
  QUOTA_FALLBACK_MESSAGE,
  parseRetryAfterSec,
  recordQuotaFallback,
} from '../lib/byokClient';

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

export interface DiscussionParticipant {
  id: string;
  name: string;
  role: string;
  capabilities: string[];
  instructions?: string;
  perspective?: string;
  stanceLabel?: string;
}

export interface DiscussionMessage {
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

export interface DiscussionActionItem {
  id: string;
  title: string;
  description: string;
  assigneeRole?: string;
  priority: TaskPriority;
  createdInWorkspace?: boolean;
}

export interface DiscussionConclusion {
  summary: string;
  agreements: string[];
  disagreements: string[];
  factsVsAssumptions: string;
  recommendedDecision: string;
  actionItems: DiscussionActionItem[];
  generatedAt: string;
}

export interface DiscussionRecord {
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
  participantAgents: DiscussionParticipant[];
  maxRounds: number;
  currentRound: number;
  maxTurns: number;
  status: DiscussionStatus;
  messages: DiscussionMessage[];
  conclusion?: DiscussionConclusion;
  createdAt: string;
  updatedAt: string;
}

const MODE_OPTIONS: { id: DiscussionMode; label: string; hint: string }[] = [
  { id: 'team_discussion', label: 'Team Discussion', hint: 'Collaborate, build on ideas & ask teammates questions' },
  { id: 'brainstorming', label: 'Brainstorming', hint: 'Generate distinct creative solutions without repeating' },
  { id: 'debate', label: 'Debate Mode', hint: 'Opposing perspectives, challenges & counterarguments' },
  { id: 'problem_solving', label: 'Problem Solving', hint: 'Diagnose root causes, stress-test & refine fixes' },
  { id: 'decision_meeting', label: 'Decision Meeting', hint: 'Compare options by trade-offs & recommend conclusion' },
  { id: 'review_mode', label: 'Review Mode', hint: 'Examine work, spot weaknesses & suggest upgrades' },
];

const QUICK_TOPICS: Record<DiscussionMode, string[]> = {
  team_discussion: ['How should our team ship faster without hurting quality?'],
  brainstorming: ['3 viral launch ideas for our next product release'],
  debate: ['Will AI create more jobs or eliminate more jobs?'],
  problem_solving: ['Why do new users drop off during onboarding and how do we fix it?'],
  decision_meeting: ['Should we focus first on organic content or paid ads?'],
  review_mode: ['Review our current marketing funnel and identify its weakest step'],
};

interface TurnStep {
  step: 'plan' | 'agent_turn' | 'moderate' | 'conclude';
  round: number;
  agentId?: string;
  agentName?: string;
  respondingToAgentId?: string;
  respondingToAgentName?: string;
}

function buildExecutionPlan(
  participants: DiscussionParticipant[],
  maxRounds: number,
  mode: DiscussionMode
): TurnStep[] {
  const steps: TurnStep[] = [{ step: 'plan', round: 1 }];
  let lastAgent: DiscussionParticipant | null = null;
  for (let round = 1; round <= maxRounds; round += 1) {
    // Rotate speaker order on Round 2+ so different agents lead & challenge previous ones
    const ordered =
      round % 2 === 1
        ? participants
        : [...participants.slice(1), participants[0]].filter(Boolean);
    for (const ag of ordered) {
      const target =
        lastAgent && lastAgent.id !== ag.id ? lastAgent : ordered.find((p) => p.id !== ag.id) || null;
      steps.push({
        step: 'agent_turn',
        round,
        agentId: ag.id,
        agentName: ag.name,
        respondingToAgentId: target?.id,
        respondingToAgentName: target?.name,
      });
      lastAgent = ag;
    }
    if (round < maxRounds && (mode === 'debate' || mode === 'decision_meeting' || mode === 'review_mode' || round === 1)) {
      steps.push({ step: 'moderate', round });
    }
  }
  steps.push({ step: 'conclude', round: maxRounds });
  return steps;
}

async function defaultAuthHeaders(): Promise<Record<string, string>> {
  try {
    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      if (token) return { Authorization: `Bearer ${token}` };
    }
  } catch {
    // unauthenticated fallback
  }
  return {};
}

export function TeamDiscussionPanel({
  workspaceId,
  teamId,
  teamName,
  agents,
  initialSelectedIds,
  canManage = true,
  canDeleteAny,
  currentUserId,
  language = 'en-IN',
  darkSurface = false,
  getAuthHeaders,
  onCreateTask,
  onSpeakText,
  onStopSpeech,
  onNotify,
  onSpeakerStatusChange,
}: {
  workspaceId: string;
  teamId: string;
  teamName: string;
  agents: AIAgent[];
  initialSelectedIds?: string[];
  canManage?: boolean;
  canDeleteAny?: boolean;
  currentUserId?: string;
  language?: VoiceLanguageCode;
  darkSurface?: boolean;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onCreateTask?: (item: {
    title: string;
    description: string;
    assigneeRole?: string;
    priority: TaskPriority;
  }) => void;
  onSpeakText?: (speaker: { id: string; name: string; isManager: boolean; text: string }) => Promise<void>;
  onStopSpeech?: () => void;
  onNotify?: (kind: 'success' | 'warning' | 'info', msg: string) => void;
  onSpeakerStatusChange?: (status: { activeAgentId: string | null; label: string }) => void;
}) {
  const [mode, setMode] = useState<DiscussionMode>('debate');
  const [topic, setTopic] = useState('');
  const [maxRounds, setMaxRounds] = useState<1 | 2 | 3>(2);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const base =
      initialSelectedIds && initialSelectedIds.length >= 2
        ? initialSelectedIds.filter((id) => agents.some((a) => a.id === id))
        : agents.slice(0, 3).map((a) => a.id);
    return base.slice(0, 6);
  });
  const [voicePlayback, setVoicePlayback] = useState(Boolean(onSpeakText));
  const [discLanguage, setDiscLanguage] = useState<VoiceLanguageCode>(language);

  const [history, setHistory] = useState<DiscussionRecord[]>([]);
  const [activeDiscussion, setActiveDiscussion] = useState<DiscussionRecord | null>(null);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stepLabel, setStepLabel] = useState('');
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const planRef = useRef<TurnStep[]>([]);
  const cursorRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const pausedRef = useRef(false);
  const stoppedRef = useRef(false);
  const runIdRef = useRef(0);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const topicInputRef = useRef<HTMLTextAreaElement | null>(null);

  const resolveHeaders = useCallback(async () => {
    if (getAuthHeaders) return getAuthHeaders();
    return defaultAuthHeaders();
  }, [getAuthHeaders]);

  // Keep selectedIds valid when team/agents change
  useEffect(() => {
    setSelectedIds((prev) => {
      const valid = prev.filter((id) => agents.some((a) => a.id === id));
      if (valid.length >= 2) return valid;
      const fallback = (initialSelectedIds || []).filter((id) => agents.some((a) => a.id === id));
      if (fallback.length >= 2) return fallback.slice(0, 6);
      return agents.slice(0, Math.min(3, agents.length)).map((a) => a.id);
    });
  }, [agents, initialSelectedIds, teamId]);

  const loadHistory = useCallback(async () => {
    try {
      const hdrs = await resolveHeaders();
      const qs = new URLSearchParams({ workspaceId });
      if (teamId) qs.set('teamId', teamId);
      const res = await fetch(`/api/discussions?${qs.toString()}`, { headers: hdrs });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.discussions)) {
          setHistory(data.discussions as DiscussionRecord[]);
        }
      }
    } catch {
      // ignore if unauthenticated/offline
    }
  }, [resolveHeaders, teamId, workspaceId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeDiscussion?.messages.length]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stoppedRef.current = true;
      abortRef.current?.abort();
      onStopSpeech?.();
    };
  }, [onStopSpeech]);

  const selectedAgents = useMemo(
    () => agents.filter((a) => selectedIds.includes(a.id)),
    [agents, selectedIds]
  );

  const toggleAgent = (id: string) => {
    if (running) return;
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const runLoop = useCallback(
    async (record: DiscussionRecord, startIndex: number) => {
      const myRunId = (runIdRef.current += 1);
      stoppedRef.current = false;
      pausedRef.current = false;
      setRunning(true);
      setPaused(false);
      setErrorMsg('');

      let current = record;
      const plan = planRef.current;

      for (let i = startIndex; i < plan.length; i += 1) {
        if (runIdRef.current !== myRunId || stoppedRef.current) break;
        if (pausedRef.current) {
          cursorRef.current = i;
          setRunning(false);
          setPaused(true);
          setStepLabel('Paused — click Resume to continue');
          onSpeakerStatusChange?.({ activeAgentId: null, label: 'Discussion paused' });
          return;
        }

        cursorRef.current = i;
        const item = plan[i];
        const statusText =
          item.step === 'plan'
            ? 'AI Team Manager is assigning perspectives…'
            : item.step === 'agent_turn'
            ? `${item.agentName || 'AI Agent'} (Round ${item.round}/${current.maxRounds})${
                item.respondingToAgentName ? ` → responding to ${item.respondingToAgentName}` : ''
              }…`
            : item.step === 'moderate'
            ? `AI Team Manager is moderating Round ${item.round}…`
            : 'AI Team Manager is writing balanced conclusion…';

        setStepLabel(statusText);
        setActiveSpeakerId(item.step === 'agent_turn' ? item.agentId || null : 'manager');
        onSpeakerStatusChange?.({
          activeAgentId: item.step === 'agent_turn' ? item.agentId || null : 'manager',
          label: statusText,
        });

        const controller = new AbortController();
        abortRef.current = controller;

        try {
          const hdrs = await resolveHeaders();
          const res = await fetch('/api/discussions/turn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hdrs },
            signal: controller.signal,
            body: JSON.stringify({
              workspaceId,
              discussionId: current.id,
              step: item.step,
              round: item.round,
              agentId: item.agentId,
              respondingToAgentId: item.respondingToAgentId,
              requestId: `${current.id}-${i}-${Date.now()}`,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (runIdRef.current !== myRunId || stoppedRef.current) break;

          if (!res.ok) {
            const errText = data?.error || `Request failed (${res.status}).`;
            setErrorMsg(errText);
            if (res.status === 401 || res.status === 403) {
              // Auth or permission failure stops loop cleanly
              stoppedRef.current = true;
              break;
            }
            if (item.step === 'agent_turn') {
              // Keep partial results and record honest failed turn from server
              void loadHistory();
              current = {
                ...current,
                status: 'partial',
                messages: [
                  ...current.messages,
                  {
                    id: `dm-fail-${Date.now()}`,
                    round: item.round,
                    speakerType: 'agent',
                    agentId: item.agentId,
                    agentName: item.agentName || 'AI Agent',
                    agentRole:
                      current.participantAgents.find((p) => p.id === item.agentId)?.role ||
                      'Specialist',
                    messageKind: 'response',
                    text: '',
                    failed: true,
                    error: errText,
                    timestamp: new Date().toISOString(),
                  },
                ],
              };
              setActiveDiscussion(current);
              if (res.status === 429) {
                // Stop remaining turns on rate limit so we don't burn quota
                const waitSec = parseRetryAfterSec(res, data);
                recordQuotaFallback('Default Server AI', waitSec);
                cursorRef.current = i + 1;
                setPaused(true);
                pausedRef.current = true;
                setRunning(false);
                setErrorMsg(QUOTA_FALLBACK_MESSAGE);
                setStepLabel(`DEMO MODE — ${QUOTA_FALLBACK_MESSAGE}`);
                onSpeakerStatusChange?.({ activeAgentId: null, label: 'Paused (rate limit)' });
                return;
              }
              continue;
            }
            if (item.step === 'conclude') break;
            continue;
          }

          if (data.discussion) {
            current = data.discussion as DiscussionRecord;
            setActiveDiscussion(current);
            setHistory((prev) => {
              const rest = prev.filter((d) => d.id !== current.id);
              return [current, ...rest];
            });
          }

          if (
            voicePlayback &&
            onSpeakText &&
            data.message &&
            typeof data.message.text === 'string' &&
            data.message.text.trim() &&
            !stoppedRef.current &&
            !pausedRef.current &&
            runIdRef.current === myRunId
          ) {
            await onSpeakText({
              id:
                data.message.speakerType === 'manager'
                  ? 'manager'
                  : data.message.agentId || 'agent',
              name: data.message.agentName,
              isManager: data.message.speakerType === 'manager',
              text: data.message.text,
            });
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') break;
          const msg = err instanceof Error ? err.message : 'Network error during discussion turn.';
          setErrorMsg(msg);
          if (item.step !== 'agent_turn') break;
        } finally {
          if (abortRef.current === controller) abortRef.current = null;
        }
      }

      if (runIdRef.current === myRunId) {
        setRunning(false);
        setActiveSpeakerId(null);
        setStepLabel(
          stoppedRef.current
            ? 'Stopped — partial discussion saved'
            : current.conclusion
            ? 'Discussion complete'
            : 'Discussion ended'
        );
        onSpeakerStatusChange?.({ activeAgentId: null, label: '' });
        void loadHistory();
      }
    },
    [loadHistory, onSpeakText, onSpeakerStatusChange, resolveHeaders, voicePlayback, workspaceId]
  );

  const handleStartDiscussion = async () => {
    if (running) return;
    if (!canManage) {
      setErrorMsg('Guests and Viewers cannot start discussions or debates.');
      return;
    }
    if (selectedAgents.length < 2) {
      setErrorMsg(
        agents.length < 2
          ? 'Add at least 2 AI agents in AI Team Builder to run a debate.'
          : 'Select at least 2 AI agents below for an agent-to-agent debate.'
      );
      return;
    }
    if (topic.trim().length < 4) {
      setErrorMsg('Enter a debate topic (at least 4 characters) or pick a quick topic above.');
      topicInputRef.current?.focus();
      return;
    }

    setErrorMsg('');
    setStepLabel('Creating discussion session…');
    try {
      const hdrs = await resolveHeaders();
      const res = await fetch('/api/discussions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          teamId,
          teamName,
          mode,
          topic: topic.trim(),
          language: discLanguage,
          maxRounds,
          status: 'running',
          participantAgents: selectedAgents.map((a) => ({
            id: a.id,
            name: a.name,
            role: a.role,
            capabilities: a.capabilities,
            instructions: a.instructions,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not start discussion (check login and permissions).');
        setStepLabel('');
        return;
      }
      const created = data.discussion as DiscussionRecord;
      setActiveDiscussion(created);
      planRef.current = buildExecutionPlan(created.participantAgents, created.maxRounds, created.mode);
      cursorRef.current = 0;
      await runLoop(created, 0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach server.');
      setStepLabel('');
    }
  };

  const handlePause = () => {
    pausedRef.current = true;
    onStopSpeech?.();
    setStepLabel('Pausing after current turn…');
  };

  const handleResume = () => {
    if (!activeDiscussion || running) return;
    void runLoop(activeDiscussion, cursorRef.current);
  };

  const handleStop = () => {
    stoppedRef.current = true;
    pausedRef.current = false;
    runIdRef.current += 1;
    abortRef.current?.abort();
    onStopSpeech?.();
    setRunning(false);
    setPaused(false);
    setActiveSpeakerId(null);
    setStepLabel('Interrupted — partial discussion preserved');
    onSpeakerStatusChange?.({ activeAgentId: null, label: '' });
    if (activeDiscussion) {
      void resolveHeaders().then((hdrs) =>
        fetch('/api/discussions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          body: JSON.stringify({ ...activeDiscussion, status: 'stopped' }),
        }).catch(() => undefined)
      );
    }
  };

  const handleConcludeNow = async () => {
    if (!activeDiscussion || running) return;
    planRef.current = [{ step: 'conclude', round: activeDiscussion.currentRound }];
    cursorRef.current = 0;
    await runLoop(activeDiscussion, 0);
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      const hdrs = await resolveHeaders();
      const res = await fetch(
        `/api/discussions/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers: hdrs }
      );
      if (res.ok) {
        setHistory((prev) => prev.filter((d) => d.id !== id));
        if (activeDiscussion?.id === id) setActiveDiscussion(null);
        onNotify?.('info', 'Discussion deleted.');
      } else {
        const data = await res.json().catch(() => ({}));
        onNotify?.('warning', data?.error || 'Could not delete discussion.');
      }
    } catch {
      onNotify?.('warning', 'Could not delete discussion.');
    }
  };

  const handleCreateActionTask = (item: DiscussionActionItem) => {
    if (!onCreateTask || !activeDiscussion || item.createdInWorkspace) return;
    onCreateTask({
      title: item.title,
      description: `${item.description}\n\n(From ${
        MODE_OPTIONS.find((m) => m.id === activeDiscussion.mode)?.label || 'Team Discussion'
      }: ${activeDiscussion.topic})`,
      assigneeRole: item.assigneeRole,
      priority: item.priority,
    });
    const updatedConclusion: DiscussionConclusion | undefined = activeDiscussion.conclusion
      ? {
          ...activeDiscussion.conclusion,
          actionItems: activeDiscussion.conclusion.actionItems.map((a) =>
            a.id === item.id ? { ...a, createdInWorkspace: true } : a
          ),
        }
      : undefined;
    const updated: DiscussionRecord = {
      ...activeDiscussion,
      conclusion: updatedConclusion,
    };
    setActiveDiscussion(updated);
    setHistory((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    void resolveHeaders().then((hdrs) =>
      fetch('/api/discussions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify(updated),
      }).catch(() => undefined)
    );
    onNotify?.('success', `Task "${item.title}" added to Workspace Task Manager.`);
  };

  const surfaceCard = darkSurface
    ? 'rounded-2xl border border-slate-700/80 bg-[#0B1120] text-slate-100'
    : 'rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0D1426] text-slate-900 dark:text-slate-100';

  const subtleBox = darkSurface
    ? 'rounded-xl border border-slate-800 bg-[#060A14]'
    : 'rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C]';

  const fieldCls = darkSurface
    ? 'w-full rounded-xl border border-slate-700 bg-[#060A14] px-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500'
    : 'w-full rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500';

  const currentModeMeta = MODE_OPTIONS.find((m) => m.id === mode) || MODE_OPTIONS[0];
  const transcriptCopyText = activeDiscussion
    ? [
        `Mode: ${MODE_OPTIONS.find((m) => m.id === activeDiscussion.mode)?.label || activeDiscussion.mode}`,
        `Topic: ${activeDiscussion.topic}`,
        '',
        ...activeDiscussion.messages
          .filter((m) => !m.failed)
          .map(
            (m) =>
              `[Round ${m.round}] ${m.agentName} (${m.agentRole})${
                m.respondingToAgentName ? ` → ${m.respondingToAgentName}` : ''
              }:\n${m.text}`
          ),
        ...(activeDiscussion.conclusion
          ? [
              '',
              '=== FINAL CONCLUSION ===',
              activeDiscussion.conclusion.summary,
              activeDiscussion.conclusion.recommendedDecision
                ? `Recommendation: ${activeDiscussion.conclusion.recommendedDecision}`
                : '',
            ]
          : []),
      ]
        .filter(Boolean)
        .join('\n\n')
    : '';

  return (
    <section className={`${surfaceCard} p-4 sm:p-5 space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-violet-500" />
            Agent-to-Agent Discussions &amp; Debate Engine
          </h3>
          <p className={`text-xs ${darkSurface ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
            Real sequential turns: each AI reads prior arguments, challenges or builds on teammates, and closes with a moderated AI Team Manager conclusion.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          className={`inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
            darkSurface
              ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
              : 'border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          History ({history.length})
        </button>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {MODE_OPTIONS.map((opt) => {
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={running}
              onClick={() => setMode(opt.id)}
              className={`rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                active
                  ? 'border-violet-500 bg-violet-600 text-white'
                  : darkSurface
                  ? 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
                  : 'border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] text-slate-700 dark:text-slate-300 hover:border-violet-400'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <p className={`text-[11px] -mt-2 ${darkSurface ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {currentModeMeta.hint}
      </p>

      {/* Topic & Copy Prompt */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold">Discussion / Debate Topic</label>
          <CopyPromptButton
            text={topic}
            label="Copy Prompt"
            size="xs"
            variant={darkSurface ? 'dark' : 'default'}
          />
        </div>
        <textarea
          ref={topicInputRef}
          rows={2}
          disabled={running}
          value={topic}
          onChange={(e) => {
            setTopic(e.target.value);
            if (errorMsg && e.target.value.trim().length >= 4) setErrorMsg('');
          }}
          placeholder='e.g. "Will AI create more jobs or eliminate more jobs?"'
          className={fieldCls}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_TOPICS[mode].map((q) => (
            <button
              key={q}
              type="button"
              disabled={running}
              onClick={() => setTopic(q)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                darkSurface
                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-violet-500'
                  : 'border-slate-200 dark:border-[#23314F] bg-slate-50 dark:bg-[#090E1C] text-slate-700 dark:text-slate-300 hover:border-violet-400'
              }`}
            >
              Try: {q}
            </button>
          ))}
        </div>
      </div>

      {/* Agents + Rounds + Controls */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-violet-500" />
            Participating Agents ({selectedIds.length}/6 — select 2+)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Debate rounds"
              disabled={running}
              value={maxRounds}
              onChange={(e) => setMaxRounds((Number(e.target.value) as 1 | 2 | 3) || 2)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                darkSurface
                  ? 'border-slate-700 bg-slate-900 text-white'
                  : 'border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] text-slate-900 dark:text-white'
              }`}
            >
              <option value={1}>1 Round</option>
              <option value={2}>2 Rounds</option>
              <option value={3}>3 Rounds</option>
            </select>
            <select
              aria-label="Discussion language"
              disabled={running}
              value={discLanguage}
              onChange={(e) => setDiscLanguage(e.target.value as VoiceLanguageCode)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                darkSurface
                  ? 'border-slate-700 bg-slate-900 text-white'
                  : 'border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] text-slate-900 dark:text-white'
              }`}
            >
              <option value="en-IN">English (India)</option>
              <option value="en-US">English (US)</option>
              <option value="hinglish">Hinglish (Mix)</option>
              <option value="hi-IN">Hindi (हिन्दी)</option>
            </select>
            {onSpeakText && (
              <button
                type="button"
                onClick={() => {
                  if (voicePlayback) onStopSpeech?.();
                  setVoicePlayback((v) => !v);
                }}
                className={`inline-flex items-center gap-1 min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  voicePlayback
                    ? 'border-violet-500 bg-violet-600/20 text-violet-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                {voicePlayback ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                {voicePlayback ? 'Voice ON' : 'Text Only'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {agents.map((ag) => {
            const checked = selectedIds.includes(ag.id);
            const activeMeta = activeDiscussion?.participantAgents.find((p) => p.id === ag.id);
            const speaking = activeSpeakerId === ag.id;
            return (
              <button
                key={ag.id}
                type="button"
                disabled={running}
                onClick={() => toggleAgent(ag.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer disabled:opacity-75 ${
                  speaking
                    ? 'border-cyan-400 bg-cyan-500/15 ring-1 ring-cyan-400'
                    : checked
                    ? darkSurface
                      ? 'border-violet-500 bg-violet-950/50 text-white'
                      : 'border-violet-500 bg-violet-50 dark:bg-violet-950/40 text-slate-900 dark:text-white'
                    : darkSurface
                    ? 'border-slate-800 bg-slate-900/60 text-slate-400'
                    : 'border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] text-slate-500'
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold shrink-0 ${getAgentAvatarTone(
                    ag.id
                  )}`}
                >
                  {getAgentInitials(ag.name)}
                </span>
                <span className="min-w-0">
                  <span className="font-semibold block truncate max-w-[140px]">{ag.name}</span>
                  <span className="text-[10px] opacity-75 block truncate max-w-[140px]">
                    {activeMeta?.stanceLabel || ag.role}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {!running && !paused && (
          <button
            type="button"
            disabled={!canManage}
            onClick={() => void handleStartDiscussion()}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-45 px-4 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer"
          >
            <Play className="h-4 w-4" />
            Start {currentModeMeta.label}
          </button>
        )}
        {!running && !paused && canManage && agents.length < 2 && (
          <span className="text-[11px] text-amber-600 dark:text-amber-300">
            At least 2 AI agents are required for a debate.
          </span>
        )}
        {running && (
          <button
            type="button"
            onClick={handlePause}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl bg-amber-600 hover:bg-amber-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer"
          >
            <Pause className="h-4 w-4" />
            Pause
          </button>
        )}
        {paused && !running && (
          <button
            type="button"
            onClick={handleResume}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer"
          >
            <Play className="h-4 w-4" />
            Resume
          </button>
        )}
        {(running || paused) && (
          <button
            type="button"
            onClick={handleStop}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Stop / Interrupt
          </button>
        )}
        {!running && activeDiscussion && !activeDiscussion.conclusion && activeDiscussion.messages.some((m) => !m.failed) && (
          <button
            type="button"
            disabled={!canManage}
            onClick={() => void handleConcludeNow()}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              darkSurface
                ? 'border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800'
                : 'border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] text-slate-800 dark:text-slate-100 hover:bg-slate-50'
            }`}
          >
            <Crown className="h-3.5 w-3.5 text-amber-500" />
            Generate Manager Conclusion
          </button>
        )}
        {!canManage && (
          <span className="text-[11px] text-amber-600 dark:text-amber-300">
            View-only mode — Guests and Viewers cannot start discussions.
          </span>
        )}
      </div>

      {stepLabel && (
        <div className="flex items-center gap-2 text-xs font-medium text-violet-700 dark:text-violet-300">
          {running && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
          <span>{stepLabel}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Saved History Drawer */}
      {showHistory && (
        <div className={`${subtleBox} p-3 space-y-2 max-h-60 overflow-y-auto`}>
          <div className="text-xs font-semibold">Saved Team Discussions</div>
          {history.length === 0 ? (
            <p className="text-[11px] opacity-70">No saved discussions yet for this workspace.</p>
          ) : (
            history.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (running) return;
                    setActiveDiscussion(d);
                    setShowHistory(false);
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="font-semibold truncate">{d.topic}</div>
                  <div className="text-[10px] opacity-70">
                    {MODE_OPTIONS.find((m) => m.id === d.mode)?.label || d.mode} · {d.participantAgents.length} agents · {d.status}
                  </div>
                </button>
                {canManage &&
                  (canDeleteAny !== false ||
                    (Boolean(currentUserId || auth.currentUser?.uid) &&
                      d.createdByUid === (currentUserId || auth.currentUser?.uid))) && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteHistory(d.id)}
                    aria-label="Delete discussion"
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Active Discussion Feed */}
      {activeDiscussion && (
        <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold">
              {MODE_OPTIONS.find((m) => m.id === activeDiscussion.mode)?.label} · Round {activeDiscussion.currentRound}/{activeDiscussion.maxRounds} · Status: <span className="uppercase">{activeDiscussion.status}</span>
            </div>
            <CopyPromptButton
              text={transcriptCopyText}
              label="Copy Transcript"
              size="xs"
              variant={darkSurface ? 'dark' : 'default'}
            />
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {activeDiscussion.messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                  m.failed
                    ? 'border-rose-400/60 bg-rose-50 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200'
                    : m.speakerType === 'manager'
                    ? darkSurface
                      ? 'border-violet-700/60 bg-violet-950/35'
                      : 'border-violet-200 dark:border-violet-800/60 bg-violet-50/70 dark:bg-violet-950/30'
                    : subtleBox
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {m.speakerType === 'manager' ? (
                      <Crown className="h-3.5 w-3.5 text-amber-500" />
                    ) : (
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold ${getAgentAvatarTone(
                          m.agentId || m.agentName
                        )}`}
                      >
                        {getAgentInitials(m.agentName)}
                      </span>
                    )}
                    <span className="font-semibold">{m.agentName}</span>
                    <span className="opacity-70">· {m.agentRole}</span>
                    {m.stance && (
                      <span className="text-[10px] font-semibold text-violet-600 dark:text-violet-300">
                        [{m.stance}]
                      </span>
                    )}
                    {m.respondingToAgentName && (
                      <span className="text-[10px] opacity-75">
                        ↳ responding to {m.respondingToAgentName}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] opacity-60">R{m.round}</span>
                </div>
                {m.failed ? (
                  <p className="text-[11px]">
                    Turn failed (agent did not contribute): {m.error || 'Request error.'}
                  </p>
                ) : (
                  <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                )}
              </div>
            ))}
            <div ref={feedEndRef} />
          </div>

          {/* Final Balanced Manager Conclusion */}
          {activeDiscussion.conclusion && (
            <div
              className={`rounded-xl border p-4 space-y-3 text-xs ${
                darkSurface
                  ? 'border-emerald-700/60 bg-emerald-950/25'
                  : 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/25'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Team Manager Final Conclusion
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <CopyPromptButton
                    text={`${activeDiscussion.conclusion.summary}\n\nRecommendation: ${activeDiscussion.conclusion.recommendedDecision}\n\nFacts vs Assumptions: ${activeDiscussion.conclusion.factsVsAssumptions}`}
                    label="Copy Conclusion"
                    size="xs"
                    variant={darkSurface ? 'dark' : 'default'}
                  />
                  <ViralShareCardButton
                    compact
                    payload={{
                      kind: 'meeting',
                      title: activeDiscussion.topic,
                      subtitle: MODE_OPTIONS.find((m) => m.id === activeDiscussion.mode)?.label,
                      summary: activeDiscussion.conclusion.summary,
                      highlights: activeDiscussion.conclusion.agreements.slice(0, 3),
                      agentNames: activeDiscussion.participantAgents.map((p) => p.name),
                    }}
                  />
                </div>
              </div>

              <p className="leading-relaxed">{activeDiscussion.conclusion.summary}</p>

              {activeDiscussion.conclusion.recommendedDecision && (
                <div>
                  <span className="font-semibold">Recommended Decision: </span>
                  {activeDiscussion.conclusion.recommendedDecision}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeDiscussion.conclusion.agreements.length > 0 && (
                  <div>
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                      Agreements
                    </div>
                    <ul className="space-y-1 list-disc list-inside">
                      {activeDiscussion.conclusion.agreements.map((a, idx) => (
                        <li key={idx}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeDiscussion.conclusion.disagreements.length > 0 && (
                  <div>
                    <div className="font-semibold text-amber-700 dark:text-amber-300 mb-1">
                      Disagreements
                    </div>
                    <ul className="space-y-1 list-disc list-inside">
                      {activeDiscussion.conclusion.disagreements.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {activeDiscussion.conclusion.factsVsAssumptions && (
                <div className="text-[11px] opacity-85 border-t border-slate-300/40 dark:border-slate-700/50 pt-2">
                  <span className="font-semibold">Facts vs Opinions &amp; Assumptions: </span>
                  {activeDiscussion.conclusion.factsVsAssumptions}
                </div>
              )}

              {activeDiscussion.conclusion.actionItems.length > 0 && onCreateTask && (
                <div className="space-y-2 pt-2 border-t border-slate-300/40 dark:border-slate-700/50">
                  <div className="font-semibold">Actionable Tasks</div>
                  {activeDiscussion.conclusion.actionItems.map((it) => (
                    <div
                      key={it.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 dark:border-slate-700/70 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">{it.title}</div>
                        <div className="text-[11px] opacity-75">
                          {it.description} · {it.assigneeRole || 'AI Team'} · {it.priority}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={it.createdInWorkspace}
                        onClick={() => handleCreateActionTask(it)}
                        className="shrink-0 min-h-[34px] rounded-lg bg-violet-600 disabled:bg-emerald-700/60 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        {it.createdInWorkspace ? 'Created' : 'Create Task'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
