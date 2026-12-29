import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Check,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  AIAgent,
  AgentOutput,
  AgentStatus,
  AvatarDesignStyle,
  MeetingAvatarState,
  PageRoute,
  PersonalityPresetId,
  TaskItem,
  VoiceLanguageCode,
  WorkspaceRole,
} from '../types';
import {
  EmptyState,
  MetaLine,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';
import { MeetingAvatar } from '../components/MeetingAvatar';
import { CopyPromptButton } from '../components/CopyPromptButton';
import {
  AGENT_VOICE_OPTIONS,
  AVATAR_DESIGNS,
  AVATAR_PALETTES,
  PERSONALITY_PRESETS,
  getPersonalityPreset,
  resolveAgentIdentity,
} from '../data/avatarIdentities';
import type { AgentVoiceName, SavedAgentIdentityRecord } from '../data/avatarIdentities';

type MemoryCategory =
  | 'fact'
  | 'brand'
  | 'rule'
  | 'preference'
  | 'meeting_summary'
  | 'task_context';

const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  rule: 'Rule',
  brand: 'Brand',
  fact: 'Fact',
  preference: 'Preference',
  meeting_summary: 'Meeting Summary',
  task_context: 'Task Context',
};

const PREVIEW_STATES: { id: MeetingAvatarState; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'listening', label: 'Listening' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'responding', label: 'Responding' },
  { id: 'speaking', label: 'Speaking' },
];

export function AgentDetailsPage({
  agent,
  workspaceId,
  actorName,
  actorRole = 'Member',
  getAuthHeaders,
  tasks,
  outputs,
  onUpdateAgent,
  onDeleteAgent,
  onSelectTask,
  onNavigate,
}: {
  agent: AIAgent | undefined;
  workspaceId: string;
  actorName?: string;
  actorRole?: WorkspaceRole;
  getAuthHeaders: () => Promise<Record<string, string>>;
  tasks: TaskItem[];
  outputs: AgentOutput[];
  onUpdateAgent: (id: string, patch: Partial<AIAgent>) => void;
  onDeleteAgent: (id: string) => void;
  onSelectTask: (id: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const canEditIdentity =
    actorRole === 'Owner' ||
    actorRole === 'Admin' ||
    actorRole === 'Manager' ||
    actorRole === 'Member' ||
    actorRole === 'Contributor';

  const resolvedDefault = useMemo(
    () => (agent ? resolveAgentIdentity(agent) : null),
    [agent]
  );

  // Core agent config
  const [dailyLimit, setDailyLimit] = useState(agent?.dailyTaskLimit ?? 20);
  const [creditCap, setCreditCap] = useState(agent?.monthlyCreditCap ?? 250);
  const [status, setStatus] = useState<AgentStatus>(agent?.status ?? 'Ready');
  const [instructions, setInstructions] = useState(agent?.instructions ?? '');
  const [capabilitiesRaw, setCapabilitiesRaw] = useState(
    (agent?.capabilities || []).join(', ')
  );
  const [requireApproval, setRequireApproval] = useState(
    agent?.requiresApprovalForExternal ?? true
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Identity & Personality state
  const [displayName, setDisplayName] = useState(resolvedDefault?.displayName ?? agent?.name ?? '');
  const [roleTitle, setRoleTitle] = useState(resolvedDefault?.roleTitle ?? agent?.role ?? '');
  const [presetId, setPresetId] = useState<PersonalityPresetId>(
    resolvedDefault?.personalityPresetId ?? 'manager'
  );
  const [traits, setTraits] = useState<string[]>(resolvedDefault?.personalityTraits ?? []);
  const [communicationStyle, setCommunicationStyle] = useState(
    resolvedDefault?.communicationStyle ?? ''
  );
  const [personalityInstructions, setPersonalityInstructions] = useState(
    resolvedDefault?.personalityInstructions ?? ''
  );
  const [voiceName, setVoiceName] = useState<AgentVoiceName>(
    resolvedDefault?.voiceName ?? 'Kore'
  );
  const [preferredLanguage, setPreferredLanguage] = useState<VoiceLanguageCode>(
    resolvedDefault?.preferredLanguage ?? 'en-IN'
  );
  const [designId, setDesignId] = useState<AvatarDesignStyle>(
    resolvedDefault?.avatarConfig.designId ?? 'studio'
  );
  const [paletteId, setPaletteId] = useState<string>(
    resolvedDefault?.avatarConfig.paletteId ?? 'indigo-studio'
  );
  const [hairStyle, setHairStyle] = useState<number>(
    resolvedDefault?.avatarConfig.hairStyle ?? 0
  );
  const [glasses, setGlasses] = useState<boolean>(
    resolvedDefault?.avatarConfig.glasses ?? true
  );
  const [headset, setHeadset] = useState<boolean>(
    resolvedDefault?.avatarConfig.headset ?? true
  );

  const [identitySaving, setIdentitySaving] = useState(false);
  const [identityMsg, setIdentityMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Live Avatar Preview animation state
  const [previewState, setPreviewState] = useState<MeetingAvatarState>('idle');
  const [previewAmp, setPreviewAmp] = useState(0);
  const [voiceTesting, setVoiceTesting] = useState(false);
  const [voiceTestNote, setVoiceTestNote] = useState('');
  const testAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (previewState !== 'speaking') {
      setPreviewAmp(0);
      return;
    }
    let frame = 0;
    const timer = window.setInterval(() => {
      frame += 1;
      const wave = 0.25 + Math.abs(Math.sin(frame * 0.45)) * 0.55 + Math.abs(Math.cos(frame * 0.23)) * 0.18;
      setPreviewAmp(Math.min(0.98, wave));
    }, 85);
    return () => window.clearInterval(timer);
  }, [previewState]);

  useEffect(() => {
    return () => {
      if (testAudioRef.current) {
        testAudioRef.current.pause();
        testAudioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Load persisted server identity override
  const agentId = agent?.id;
  const loadIdentity = useCallback(async () => {
    if (!agentId || !agent) return;
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/agents/identities?workspaceId=${encodeURIComponent(workspaceId)}`,
        { headers: hdrs }
      );
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data.identities) ? (data.identities as SavedAgentIdentityRecord[]) : [];
      const found = list.find((item) => item.agentId === agentId);
      if (found) {
        const merged = resolveAgentIdentity(agent, found);
        setDisplayName(merged.displayName);
        setRoleTitle(merged.roleTitle);
        setPresetId(merged.personalityPresetId);
        setTraits(merged.personalityTraits);
        setCommunicationStyle(merged.communicationStyle);
        setPersonalityInstructions(merged.personalityInstructions);
        setVoiceName(merged.voiceName);
        if (merged.preferredLanguage) setPreferredLanguage(merged.preferredLanguage);
        setDesignId(merged.avatarConfig.designId);
        setPaletteId(merged.avatarConfig.paletteId);
        setHairStyle(merged.avatarConfig.hairStyle);
        setGlasses(merged.avatarConfig.glasses);
        setHeadset(merged.avatarConfig.headset);
      }
    } catch {
      // Keep local/default identity silently if offline
    }
  }, [agent, agentId, getAuthHeaders, workspaceId]);

  useEffect(() => {
    void loadIdentity();
  }, [loadIdentity]);

  // Memory state
  const [memoryEntries, setMemoryEntries] = useState<
    { id: string; category: MemoryCategory; content: string; createdBy: string; createdAt: string }[]
  >([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memorySaving, setMemorySaving] = useState(false);
  const [memoryCategory, setMemoryCategory] = useState<MemoryCategory>('rule');
  const [memoryInput, setMemoryInput] = useState('');
  const [memoryError, setMemoryError] = useState('');

  const loadMemory = useCallback(async () => {
    if (!agentId) return;
    setMemoryLoading(true);
    setMemoryError('');
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/agents/${encodeURIComponent(agentId)}/memory?workspaceId=${encodeURIComponent(workspaceId)}`,
        { headers: hdrs }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setMemoryError(body?.error || 'Sign in as a workspace member to view agent memory.');
        setMemoryEntries([]);
        return;
      }
      const data = await res.json();
      setMemoryEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      setMemoryError('Could not load agent memory from server.');
    } finally {
      setMemoryLoading(false);
    }
  }, [agentId, getAuthHeaders, workspaceId]);

  useEffect(() => {
    void loadMemory();
  }, [loadMemory]);

  const handleApplyPreset = (nextId: PersonalityPresetId) => {
    const preset = getPersonalityPreset(nextId);
    setPresetId(preset.id);
    setTraits(preset.traits);
    setCommunicationStyle(preset.communicationStyle);
    setPersonalityInstructions(preset.defaultInstructions);
    setVoiceName(preset.defaultVoice);
    setDesignId(preset.defaultDesign);
    setPaletteId(preset.defaultPaletteId);
    setIdentityMsg(null);
  };

  const handleSaveIdentity = async () => {
    if (!agent) return;
    setIdentitySaving(true);
    setIdentityMsg(null);
    const trimmedName = displayName.trim() || agent.name;
    const trimmedRole = roleTitle.trim() || agent.role;
    const avatarConfig = {
      designId,
      paletteId,
      hairStyle,
      glasses,
      headset,
    };

    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(`/api/agents/${encodeURIComponent(agent.id)}/identity`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          displayName: trimmedName,
          roleTitle: trimmedRole,
          personalityPresetId: presetId,
          personalityTraits: traits,
          communicationStyle: communicationStyle.trim(),
          personalityInstructions: personalityInstructions.trim(),
          voiceName,
          preferredLanguage,
          avatarConfig,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIdentityMsg({
          tone: 'err',
          text: data?.error || 'Could not save agent identity to server.',
        });
        return;
      }

      onUpdateAgent(agent.id, {
        name: trimmedName,
        role: trimmedRole,
        personalityPresetId: presetId,
        personalityTraits: traits,
        communicationStyle: communicationStyle.trim(),
        personalityInstructions: personalityInstructions.trim(),
        voiceName,
        preferredLanguage,
        avatarConfig,
      });

      setIdentityMsg({
        tone: 'ok',
        text: 'Avatar identity, personality, and voice saved and synced to the Meeting Room.',
      });
    } catch {
      setIdentityMsg({ tone: 'err', text: 'Server unreachable while saving identity.' });
    } finally {
      setIdentitySaving(false);
    }
  };

  const handleResetIdentity = async () => {
    if (!agent) return;
    setIdentitySaving(true);
    setIdentityMsg(null);
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/agents/${encodeURIComponent(agent.id)}/identity?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers: hdrs }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setIdentityMsg({ tone: 'err', text: data?.error || 'Could not reset identity.' });
        return;
      }
      const fallback = resolveAgentIdentity({
        id: agent.id,
        name: agent.name,
        role: agent.role,
        department: agent.department,
      });
      setDisplayName(fallback.displayName);
      setRoleTitle(fallback.roleTitle);
      setPresetId(fallback.personalityPresetId);
      setTraits(fallback.personalityTraits);
      setCommunicationStyle(fallback.communicationStyle);
      setPersonalityInstructions(fallback.personalityInstructions);
      setVoiceName(fallback.voiceName);
      setDesignId(fallback.avatarConfig.designId);
      setPaletteId(fallback.avatarConfig.paletteId);
      setHairStyle(fallback.avatarConfig.hairStyle);
      setGlasses(fallback.avatarConfig.glasses);
      setHeadset(fallback.avatarConfig.headset);
      setIdentityMsg({ tone: 'ok', text: 'Reset to default workspace identity.' });
    } catch {
      setIdentityMsg({ tone: 'err', text: 'Server unreachable while resetting identity.' });
    } finally {
      setIdentitySaving(false);
    }
  };

  const handleTestVoice = async () => {
    if (!agent) return;
    setVoiceTesting(true);
    setVoiceTestNote('');
    if (testAudioRef.current) {
      testAudioRef.current.pause();
      testAudioRef.current = null;
    }
    const preset = getPersonalityPreset(presetId);
    const sampleText =
      preferredLanguage === 'hi-IN'
        ? `नमस्ते, मैं ${displayName || agent.name} हूँ, आपका ${roleTitle || agent.role}।`
        : preferredLanguage === 'hinglish'
        ? `Hi, main ${displayName || agent.name} hoon, aapka ${roleTitle || agent.role}. Ready to collaborate.`
        : `Hello, I am ${displayName || agent.name}, your ${roleTitle || agent.role}. Ready to collaborate with the team.`;

    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch('/api/meeting/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          text: sampleText,
          voice: voiceName,
          agentKey: agent.id,
          language: preferredLanguage,
          style: preset.speechStyleHint,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.audioBase64) {
          const url = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
          const audioEl = new Audio(url);
          testAudioRef.current = audioEl;
          setPreviewState('speaking');
          setVoiceTestNote(`Playing real AI Engine voice: ${data.voice || voiceName}`);
          audioEl.onended = () => {
            setPreviewState('idle');
            setVoiceTesting(false);
          };
          audioEl.onerror = () => {
            setPreviewState('idle');
            setVoiceTesting(false);
            setVoiceTestNote('Audio playback blocked by browser.');
          };
          await audioEl.play();
          return;
        }
      }
      // Honest browser SpeechSynthesis fallback
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utt = new SpeechSynthesisUtterance(sampleText);
        utt.lang = preferredLanguage === 'hinglish' ? 'en-IN' : preferredLanguage;
        setPreviewState('speaking');
        setVoiceTestNote('AI Engine voice unavailable — previewing with browser SpeechSynthesis.');
        utt.onend = () => {
          setPreviewState('idle');
          setVoiceTesting(false);
        };
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utt);
        return;
      }
      setVoiceTestNote('Voice preview unavailable in this browser.');
    } catch {
      setVoiceTestNote('Could not reach speech service.');
    } finally {
      setVoiceTesting(false);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentId) return;
    const trimmed = memoryInput.trim();
    if (trimmed.length < 3) {
      setMemoryError('Enter at least 3 characters.');
      return;
    }
    setMemorySaving(true);
    setMemoryError('');
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/memory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          category: memoryCategory,
          content: trimmed,
          createdBy: actorName || 'Workspace Member',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMemoryError(data?.error || 'Could not save memory note.');
        return;
      }
      setMemoryEntries(Array.isArray(data.entries) ? data.entries : []);
      setMemoryInput('');
    } catch {
      setMemoryError('Server unreachable while saving memory.');
    } finally {
      setMemorySaving(false);
    }
  };

  const handleDeleteMemory = async (memoryId: string) => {
    if (!agentId) return;
    setMemoryError('');
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/agents/${encodeURIComponent(agentId)}/memory/${encodeURIComponent(memoryId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers: hdrs }
      );
      const data = await res.json();
      if (!res.ok) {
        setMemoryError(data?.error || 'Could not delete memory entry.');
        return;
      }
      setMemoryEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      setMemoryError('Server unreachable while removing memory.');
    }
  };

  if (!agent) {
    return (
      <EmptyState
        title="No agent selected"
        description="Choose an agent from My AI Agents to configure its avatar identity, personality, guardrails, and output history."
        actionLabel="Back to My AI Agents"
        onAction={() => onNavigate('agents')}
      />
    );
  }

  const assignedTasks = tasks.filter((t) => t.assigneeType === 'agent' && t.assigneeId === agent.id);
  const agentOutputs = outputs.filter((o) => o.agentId === agent.id);

  const handleSave = () => {
    const capabilities = capabilitiesRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);
    onUpdateAgent(agent.id, {
      dailyTaskLimit: Math.max(1, Math.min(500, dailyLimit)),
      monthlyCreditCap: Math.max(0, Math.min(50000, creditCap)),
      status,
      instructions: instructions.trim() || agent.instructions,
      capabilities: capabilities.length > 0 ? capabilities : agent.capabilities,
      requiresApprovalForExternal: requireApproval,
    });
  };

  const activePreset = getPersonalityPreset(presetId);

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('agents')}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to My AI Agents
      </button>

      <PageHeader
        title={displayName || agent.name}
        description={agent.description}
        actions={
          !confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className={secondaryButtonClass()}
            >
              <Trash2 className="h-4 w-4" />
              Remove Agent
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteAgent(agent.id);
                  onNavigate('agents');
                }}
                className="inline-flex items-center rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-rose-500 cursor-pointer"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className={secondaryButtonClass()}
              >
                Cancel
              </button>
            </div>
          )
        }
      />

      <MetaLine
        items={[
          roleTitle || agent.role,
          agent.department,
          `Personality: ${activePreset.label}`,
          `Voice: ${voiceName}`,
          `Status: ${agent.status}`,
          `Created ${formatShortDate(agent.createdAt)}`,
        ]}
      />

      {/* AI Avatar Identity & Personality Studio */}
      <section className={`${cardClass()} p-6 space-y-6`}>
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-[#1E2942] pb-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              AI Avatar Identity &amp; Personality Studio
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Customize this agent&apos;s appearance, personality archetype, communication style, and AI Engine voice. Saved settings sync straight into the Meeting Room and voice turns.
            </p>
          </div>
          {!canEditIdentity && (
            <span className="text-xs rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#0F1629] px-3 py-1.5 text-slate-600 dark:text-slate-300">
              View only — Guests and Viewers cannot edit agent settings
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Live Animated Preview Column */}
          <div className="lg:col-span-4 space-y-4">
            <MeetingAvatar
              agentKey={agent.id}
              name={displayName || agent.name}
              role={roleTitle || agent.role}
              personalityLabel={activePreset.label}
              voiceName={voiceName}
              state={previewState}
              audioLevel={previewState === 'speaking' ? previewAmp : 0}
              avatarConfig={{
                designId,
                paletteId,
                hairStyle,
                glasses,
                headset,
              }}
              previewBadge="Preview"
              onClick={() =>
                setPreviewState((prev) => (prev === 'speaking' ? 'idle' : 'speaking'))
              }
            />

            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Preview animation state
              </div>
              <div className="grid grid-cols-5 gap-1">
                {PREVIEW_STATES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setPreviewState(st.id)}
                    className={`rounded-lg px-1.5 py-1.5 text-[10px] font-semibold border transition-colors cursor-pointer ${
                      previewState === st.id
                        ? 'border-violet-500 bg-violet-600 text-white'
                        : 'border-slate-200 dark:border-[#23314F] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#141E36]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Preview mode uses a gentle test wave. Inside live meetings, mouth movement tracks real AI Engine audio amplitude (not phoneme visemes).
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Voice Preview ({voiceName})
                </span>
                <button
                  type="button"
                  disabled={voiceTesting}
                  onClick={() => void handleTestVoice()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {voiceTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5" />}
                  Test Voice
                </button>
              </div>
              {voiceTestNote && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{voiceTestNote}</p>
              )}
            </div>
          </div>

          {/* Customization Controls Column */}
          <div className="lg:col-span-8 space-y-5">
            {/* Name & Role */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="id-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Display Name
                </label>
                <input
                  id="id-name"
                  type="text"
                  maxLength={80}
                  disabled={!canEditIdentity}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className={inputClass()}
                />
              </div>
              <div>
                <label htmlFor="id-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Professional Role
                </label>
                <input
                  id="id-role"
                  type="text"
                  maxLength={80}
                  disabled={!canEditIdentity}
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className={inputClass()}
                />
              </div>
            </div>

            {/* Avatar Appearance */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Visual Avatar Design &amp; Palette
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {AVATAR_DESIGNS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={!canEditIdentity}
                    onClick={() => setDesignId(d.id)}
                    className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                      designId === d.id
                        ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/35 text-violet-900 dark:text-violet-100'
                        : 'border-slate-200 dark:border-[#23314F] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#141E36]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{d.label}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                      {d.description}
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {AVATAR_PALETTES.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    disabled={!canEditIdentity}
                    onClick={() => setPaletteId(pal.id)}
                    title={pal.label}
                    aria-label={pal.label}
                    className={`h-8 w-8 rounded-full border-2 flex items-center justify-center cursor-pointer transition-transform ${
                      paletteId === pal.id ? 'border-white scale-110 ring-2 ring-violet-500' : 'border-transparent hover:scale-105'
                    }`}
                    style={{ background: `linear-gradient(135deg, ${pal.bgFrom}, ${pal.accent})` }}
                  >
                    {paletteId === pal.id && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">Style:</span>
                  {[0, 1, 2, 3].map((idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={!canEditIdentity}
                      onClick={() => setHairStyle(idx)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        hairStyle === idx
                          ? 'border-violet-500 bg-violet-600 text-white'
                          : 'border-slate-200 dark:border-[#23314F] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Hair {idx + 1}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditIdentity}
                    checked={glasses}
                    onChange={(e) => setGlasses(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-violet-600"
                  />
                  Glasses / Visor
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditIdentity}
                    checked={headset}
                    onChange={(e) => setHeadset(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-violet-600"
                  />
                  Studio Headset
                </label>
              </div>
            </div>

            {/* Personality Engine Presets */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Personality Archetype
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PERSONALITY_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canEditIdentity}
                    onClick={() => handleApplyPreset(p.id)}
                    className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                      presetId === p.id
                        ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/35 text-violet-900 dark:text-violet-100'
                        : 'border-slate-200 dark:border-[#23314F] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#141E36]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{p.label}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {p.traits.join(' · ')}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Voice & Language Config */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="id-voice" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Voice Identity (AI Engine — 5 Studio Voices)
                </label>
                <select
                  id="id-voice"
                  disabled={!canEditIdentity}
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value as AgentVoiceName)}
                  className={inputClass()}
                >
                  {AGENT_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.description}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="id-lang" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Preferred Speaking Language
                </label>
                <select
                  id="id-lang"
                  disabled={!canEditIdentity}
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as VoiceLanguageCode)}
                  className={inputClass()}
                >
                  <option value="en-IN">English (India)</option>
                  <option value="en-US">English (US)</option>
                  <option value="hi-IN">Hindi (हिन्दी)</option>
                  <option value="hinglish">Hinglish (Hindi + English)</option>
                  <option value="es-ES">Spanish</option>
                  <option value="fr-FR">French</option>
                  <option value="de-DE">German</option>
                  <option value="ja-JP">Japanese</option>
                  <option value="ar-SA">Arabic</option>
                  <option value="pt-BR">Portuguese (BR)</option>
                </select>
              </div>
            </div>

            {/* Communication Style & Custom Personality Instructions */}
            <div className="space-y-3">
              <div>
                <label htmlFor="id-comm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Communication Style
                </label>
                <input
                  id="id-comm"
                  type="text"
                  maxLength={320}
                  disabled={!canEditIdentity}
                  value={communicationStyle}
                  onChange={(e) => setCommunicationStyle(e.target.value)}
                  className={inputClass()}
                />
              </div>
              <div>
                <label htmlFor="id-pers-inst" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Custom Personality Guidance
                </label>
                <textarea
                  id="id-pers-inst"
                  rows={3}
                  maxLength={1200}
                  disabled={!canEditIdentity}
                  value={personalityInstructions}
                  onChange={(e) => setPersonalityInstructions(e.target.value)}
                  className={inputClass()}
                />
                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  Personality instructions shape tone and perspective only. System security rules and human approval gates remain enforced on the server.
                </p>
              </div>
            </div>

            {identityMsg && (
              <p
                className={`text-xs font-medium ${
                  identityMsg.tone === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {identityMsg.text}
              </p>
            )}

            {canEditIdentity && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={identitySaving}
                  onClick={() => void handleSaveIdentity()}
                  className={primaryButtonClass()}
                >
                  {identitySaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Save Identity &amp; Personality
                </button>
                <button
                  type="button"
                  disabled={identitySaving}
                  onClick={() => void handleResetIdentity()}
                  className={secondaryButtonClass()}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Default
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <section className={`${cardClass()} p-6 space-y-4`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              System Instructions &amp; Capabilities
            </h2>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label htmlFor="ag-inst" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Instructions passed to the execution engine
                </label>
                <CopyPromptButton text={instructions} label="Copy Prompt" size="xs" />
              </div>
              <textarea
                id="ag-inst"
                rows={4}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="ag-caps" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Capabilities (comma-separated)
              </label>
              <input
                id="ag-caps"
                type="text"
                value={capabilitiesRaw}
                onChange={(e) => setCapabilitiesRaw(e.target.value)}
                className={inputClass()}
              />
            </div>
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <section className={`${cardClass()} p-6`}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Available Tools
              </h3>
              <ul className="mt-3 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {agent.tools.map((t) => (
                  <li key={t}>• {t}</li>
                ))}
              </ul>
            </section>
            <section className={`${cardClass()} p-6`}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Permission Boundaries
              </h3>
              <ul className="mt-3 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {agent.permissions.map((p) => (
                  <li key={p}>• {p}</li>
                ))}
              </ul>
            </section>
          </div>

          <section className={`${cardClass()} p-6 space-y-4`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <Brain className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  Agent Memory &amp; Context ({memoryEntries.length}/30)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Workspace-isolated rules, brand facts, meeting summaries, and task context injected into this agent&apos;s live runs and meetings.
                </p>
              </div>
            </div>

            <form onSubmit={handleAddMemory} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={memoryCategory}
                  onChange={(e) => setMemoryCategory(e.target.value as MemoryCategory)}
                  className={`${inputClass()} sm:w-44 shrink-0`}
                  aria-label="Memory category"
                >
                  {(Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {MEMORY_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={600}
                  value={memoryInput}
                  onChange={(e) => setMemoryInput(e.target.value)}
                  placeholder="e.g. Q1 launch focuses on mobile-first onboarding in India."
                  className={`${inputClass()} flex-1`}
                />
                <button
                  type="submit"
                  disabled={memorySaving || memoryInput.trim().length < 3}
                  className={`${primaryButtonClass()} shrink-0`}
                >
                  {memorySaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Pin
                </button>
              </div>
              {memoryError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{memoryError}</p>
              )}
            </form>

            {memoryLoading ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-2">Loading memory…</div>
            ) : memoryEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#23314F] px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                No memory notes pinned yet. Add rules, meeting summaries, or task context so this agent stays consistent across runs.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942] rounded-lg border border-slate-200 dark:border-[#1E2942] overflow-hidden">
                {memoryEntries.map((entry) => (
                  <div key={entry.id} className="px-4 py-3 flex items-start justify-between gap-3 bg-slate-50/60 dark:bg-[#090E1C]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold uppercase text-violet-700 dark:text-violet-400">
                          {MEMORY_CATEGORY_LABELS[entry.category] || entry.category}
                        </span>
                        <span>· {entry.createdBy}</span>
                        <span>· {formatShortDate(entry.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                        {entry.content}
                      </p>
                    </div>
                    {canEditIdentity && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMemory(entry.id)}
                        aria-label="Delete memory note"
                        className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer pt-0.5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Task History ({assignedTasks.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Open Task Manager
              </button>
            </div>
            {assignedTasks.length === 0 ? (
              <div className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                No tasks assigned to this agent yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {assignedTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectTask(t.id);
                      onNavigate('task-details');
                    }}
                    className="w-full text-left px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-[#141E36] flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {t.title}
                      </div>
                      <MetaLine items={[t.priority, `Due ${t.dueDate}`, `Attempts: ${t.attempts || 0}`]} />
                    </div>
                    <span className="text-xs text-slate-600 dark:text-slate-300 shrink-0">
                      {t.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Output History ({agentOutputs.length})
              </h3>
            </div>
            {agentOutputs.length === 0 ? (
              <div className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                No outputs generated by this agent yet. Run a task in AI Manager or Task Details.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {agentOutputs.map((out) => (
                  <div key={out.id} className="px-6 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {out.taskTitle}
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {out.isSimulated ? 'Simulated' : out.model} · {formatShortDate(out.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">
                      {out.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="lg:col-span-5">
          <section className={`${cardClass()} p-6 space-y-4`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Guardrails &amp; Settings
            </h2>

            <div>
              <label htmlFor="ag-status" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Agent Status
              </label>
              <select
                id="ag-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AgentStatus)}
                className={inputClass()}
              >
                <option value="Ready">Ready</option>
                <option value="Blueprint">Blueprint</option>
                <option value="Awaiting Backend">Awaiting Backend</option>
                <option value="Paused">Paused</option>
                <option value="Archived">Archived</option>
              </select>
            </div>

            <div>
              <label htmlFor="ag-limit" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Daily Task Limit
              </label>
              <input
                id="ag-limit"
                type="number"
                min={1}
                max={500}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Number(e.target.value))}
                className={`${inputClass()} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="ag-cap" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Monthly Credit Cap
              </label>
              <input
                id="ag-cap"
                type="number"
                min={0}
                max={50000}
                value={creditCap}
                onChange={(e) => setCreditCap(Number(e.target.value))}
                className={`${inputClass()} font-mono tabular-nums`}
              />
            </div>

            <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-violet-600"
              />
              <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Require explicit human approval before executing external actions.
              </span>
            </label>

            <button
              type="button"
              onClick={handleSave}
              className={`${primaryButtonClass()} w-full mt-2`}
            >
              Save Agent Configuration
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
