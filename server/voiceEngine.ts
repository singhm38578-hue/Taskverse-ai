import crypto from 'crypto';
import {
  MIN_REQUEST_DELAY_MS,
  REQUEST_TIMEOUT_MS,
  executeGeminiInteraction,
  getProviderCooldownState,
  getProviderStatus,
  resolveAudioClientForUser,
  runThroughQueueAndRetry,
} from './aiEngine.ts';

export const TTS_MODEL_NAME = 'gemini-3.8-flash-lite-tts';
export const AGENT_TTS_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;
export type AgentTtsVoice = (typeof AGENT_TTS_VOICES)[number];

export function pickAgentVoice(agentKey: string, isManager = false): AgentTtsVoice {
  if (isManager) return 'Kore';
  let hash = 0;
  for (let i = 0; i < agentKey.length; i += 1) {
    hash = (hash * 31 + agentKey.charCodeAt(i)) >>> 0;
  }
  return AGENT_TTS_VOICES[hash % AGENT_TTS_VOICES.length];
}

export const MAX_MEETING_PARTICIPANTS = 6;
export const MAX_MEETING_TURNS = 120; // Generous long-duration safety cap (user controls when meeting ends)
export const MAX_HISTORY_TURNS = 10;

export interface VoiceLanguageOption {
  code:
    | 'en-US'
    | 'en-IN'
    | 'hi-IN'
    | 'hinglish'
    | 'es-ES'
    | 'fr-FR'
    | 'de-DE'
    | 'ja-JP'
    | 'ar-SA'
    | 'pt-BR';
  label: string;
  nativeLabel: string;
  speechLocale?: string;
}

export const SUPPORTED_VOICE_LANGUAGES: VoiceLanguageOption[] = [
  { code: 'en-US', label: 'English (US)', nativeLabel: 'English', speechLocale: 'en-US' },
  { code: 'en-IN', label: 'English (India)', nativeLabel: 'English (IN)', speechLocale: 'en-IN' },
  { code: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी', speechLocale: 'hi-IN' },
  { code: 'hinglish', label: 'Hinglish (Hindi + English)', nativeLabel: 'Hinglish', speechLocale: 'en-IN' },
  { code: 'es-ES', label: 'Spanish', nativeLabel: 'Español', speechLocale: 'es-ES' },
  { code: 'fr-FR', label: 'French', nativeLabel: 'Français', speechLocale: 'fr-FR' },
  { code: 'de-DE', label: 'German', nativeLabel: 'Deutsch', speechLocale: 'de-DE' },
  { code: 'ja-JP', label: 'Japanese', nativeLabel: '日本語', speechLocale: 'ja-JP' },
  { code: 'ar-SA', label: 'Arabic', nativeLabel: 'العربية', speechLocale: 'ar-SA' },
  { code: 'pt-BR', label: 'Portuguese (BR)', nativeLabel: 'Português', speechLocale: 'pt-BR' },
];

export const MANDATORY_CONFIRMATION_ACTIONS = new Set([
  'external_email_or_message',
  'delete_record',
  'spend_money',
  'publish_content',
  'security_change',
  'irreversible_action',
]);

export interface VoiceWorkspaceContext {
  workspaceName: string;
  actorName: string;
  actorRole: string;
  agents: { id: string; name: string; role: string; status?: string; description?: string; capabilities?: string[] }[];
  members: { id: string; name: string; role: string; email?: string }[];
  teams?: { id: string; name: string; category?: string; memberCount: number }[];
  projects: { id: string; name: string; status: string }[];
  tasks: { id: string; title: string; status: string; priority: string; assigneeName: string }[];
  workflows: {
    id: string;
    name: string;
    isActive: boolean;
    status?: string;
    lastStatus?: string;
    failedRuns?: number;
    runCount?: number;
  }[];
  failedExecutions?: {
    id: string;
    workflowId?: string;
    workflowName: string;
    error?: string;
    status: string;
    retryable?: boolean;
  }[];
}

export interface VoiceTranscriptTurn {
  speakerType: 'user' | 'manager' | 'agent' | 'system';
  speakerName: string;
  agentRole?: string;
  text: string;
}

export interface VoiceActionProposalServer {
  id: string;
  actionType: string;
  label: string;
  summary: string;
  riskLevel: 'safe' | 'requires_confirmation';
  requiresConfirmation: boolean;
  confirmationReason?: string;
  params: {
    name?: string;
    title?: string;
    description?: string;
    assigneeRole?: string;
    assigneeName?: string;
    agentRole?: string;
    agentName?: string;
    teamName?: string;
    priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
    workflowName?: string;
    executionId?: string;
    triggerType?: string;
    query?: string;
    question?: string;
    meetingObjective?: string;
  };
  status: 'ready' | 'pending_confirmation';
}

// Short-TTL in-memory guard to prevent duplicate rapid voice commands / double-clicks.
const DUPLICATE_WINDOW_MS = 15_000;
const recentVoiceRequests = new Map<string, { at: number; inFlight: boolean; result?: unknown }>();

function pruneRecentVoiceRequests() {
  const now = Date.now();
  if (recentVoiceRequests.size < 200) return;
  for (const [key, entry] of recentVoiceRequests.entries()) {
    if (!entry.inFlight && now - entry.at > DUPLICATE_WINDOW_MS * 2) {
      recentVoiceRequests.delete(key);
    }
  }
}

export function buildVoiceDedupKey(scope: {
  workspaceId: string;
  userId: string;
  kind: string;
  text: string;
  requestId?: string;
}): string {
  if (scope.requestId) {
    return `req:${scope.workspaceId}:${scope.userId}:${scope.requestId}`;
  }
  const normalized = scope.text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,!?।]+$/g, '')
    .trim();
  const digest = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  return `txt:${scope.workspaceId}:${scope.userId}:${scope.kind}:${digest}`;
}

export function acquireVoiceDedupLock(key: string): {
  duplicate: boolean;
  inFlight?: boolean;
  cachedResult?: unknown;
} {
  pruneRecentVoiceRequests();
  const now = Date.now();
  const existing = recentVoiceRequests.get(key);
  if (existing && now - existing.at < DUPLICATE_WINDOW_MS) {
    if (existing.inFlight) {
      return { duplicate: true, inFlight: true };
    }
    return { duplicate: true, cachedResult: existing.result };
  }
  recentVoiceRequests.set(key, { at: now, inFlight: true });
  return { duplicate: false };
}

export function finishVoiceDedupLock(key: string, result?: unknown, keepCached = false) {
  if (keepCached && result !== undefined) {
    recentVoiceRequests.set(key, { at: Date.now(), inFlight: false, result });
  } else {
    recentVoiceRequests.delete(key);
  }
}

export function getVoiceStatus() {
  const base = getProviderStatus();
  return {
    ...base,
    ttsModel: TTS_MODEL_NAME,
    ttsVoices: [...AGENT_TTS_VOICES],
    ttsSupported: true,
    webRtcRemoteHumans: false,
    webRtcNote:
      'Local owner camera/mic and real-time Human ↔ AI Avatar voice are active. Multi-human remote WebRTC calls require a dedicated WebSocket signaling server and STUN/TURN relay infrastructure (not included in this single-server runtime).',
    maxMeetingParticipants: MAX_MEETING_PARTICIPANTS,
    maxMeetingTurns: MAX_MEETING_TURNS,
    supportedLanguages: SUPPORTED_VOICE_LANGUAGES,
  };
}

function languageName(code: string): string {
  if (code === 'hinglish') {
    return 'Hinglish (natural conversational mix of Hindi written in Roman/Latin script + English, e.g., "Marketing team ko task assign karne ke liye ready hoon.")';
  }
  const found = SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === code);
  return found ? `${found.label} (${found.nativeLabel})` : 'English (US)';
}

function languageReplyDirective(code: string): string {
  if (code === 'hinglish') {
    return 'The user selected Hinglish. Understand mixed Hindi+English commands effortlessly (Roman script or Devanagari). ALWAYS write replyText in natural Roman-script Hinglish (never pure formal Devanagari unless the user asks).';
  }
  if (code === 'hi-IN') {
    return 'ALWAYS reply in natural Hindi (हिन्दी). Understand both Devanagari and mixed Hindi-English commands seamlessly.';
  }
  return `ALWAYS reply in ${languageName(code)}.`;
}

function formatWorkspaceContext(ctx: VoiceWorkspaceContext): string {
  const agentsList = ctx.agents
    .slice(0, 20)
    .map(
      (a) =>
        `- ${a.name} | Role: ${a.role}${a.status ? ` | Status: ${a.status}` : ''}${a.description ? ` | ${a.description.slice(0, 120)}` : ''}`
    )
    .join('\n');
  const membersList = ctx.members
    .slice(0, 20)
    .map((m) => `- ${m.name} | Role: ${m.role}`)
    .join('\n');
  const teamsList = (ctx.teams || [])
    .slice(0, 12)
    .map((t) => `- ${t.name}${t.category ? ` (${t.category})` : ''} [${t.memberCount} members]`)
    .join('\n');
  const projectsList = ctx.projects
    .slice(0, 15)
    .map((p) => `- ${p.name} [${p.status}]`)
    .join('\n');
  const tasksList = ctx.tasks
    .slice(0, 20)
    .map((t) => `- ${t.title} [${t.status}, ${t.priority}] → ${t.assigneeName}`)
    .join('\n');
  const wfList = ctx.workflows
    .slice(0, 12)
    .map((w) => {
      const parts = [w.isActive ? 'Active' : w.status || 'Paused/Draft'];
      if (w.lastStatus) parts.push(`last: ${w.lastStatus}`);
      if (typeof w.failedRuns === 'number' && w.failedRuns > 0) parts.push(`failed: ${w.failedRuns}`);
      return `- ${w.name} [${parts.join(', ')}]`;
    })
    .join('\n');
  const failedList = (ctx.failedExecutions || [])
    .slice(0, 8)
    .map(
      (f) =>
        `- [${f.id}] ${f.workflowName} (${f.status})${f.error ? `: ${f.error.slice(0, 120)}` : ''}${f.retryable ? ' [retryable]' : ''}`
    )
    .join('\n');

  return [
    `Authorized Workspace: ${ctx.workspaceName}`,
    `Signed-in Caller: ${ctx.actorName} (Role: ${ctx.actorRole})`,
    '',
    `AI Teams (${(ctx.teams || []).length}):`,
    teamsList || '- None configured yet.',
    '',
    `AI Agents (${ctx.agents.length}):`,
    agentsList || '- None configured yet.',
    '',
    `Human Team Members (${ctx.members.length}):`,
    membersList || '- None listed.',
    '',
    `Projects (${ctx.projects.length}):`,
    projectsList || '- None yet.',
    '',
    `Recent Tasks (${ctx.tasks.length}):`,
    tasksList || '- None yet.',
    '',
    `Workflows (${ctx.workflows.length}):`,
    wfList || '- None yet.',
    '',
    `Failed / Blocked Workflow Runs (${(ctx.failedExecutions || []).length}):`,
    failedList || '- None.',
  ].join('\n');
}

function formatCompactWorkspaceContext(ctx: VoiceWorkspaceContext): string {
  const agents = ctx.agents
    .slice(0, 8)
    .map((a) => `${a.name} (${a.role})`)
    .join(', ');
  const projects = ctx.projects
    .slice(0, 5)
    .map((p) => `${p.name} [${p.status}]`)
    .join(', ');
  const activeTasks = ctx.tasks
    .slice(0, 6)
    .map((t) => `${t.title} [${t.status}]`)
    .join('; ');
  return [
    `Workspace: ${ctx.workspaceName} | Caller: ${ctx.actorName} (${ctx.actorRole})`,
    agents ? `Agents: ${agents}` : '',
    projects ? `Projects: ${projects}` : '',
    activeTasks ? `Tasks: ${activeTasks}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildCompactTurnDigest(turns: VoiceTranscriptTurn[]): string {
  if (turns.length === 0) return '';
  return turns
    .slice(-14)
    .map((t) => {
      const snippet = t.text.replace(/\s+/g, ' ').trim().slice(0, 95);
      return `- ${t.speakerName}: ${snippet}${t.text.length > 95 ? '…' : ''}`;
    })
    .join('\n');
}

function formatHistory(history: VoiceTranscriptTurn[]): string {
  const clean = history.filter((t) => t.speakerType !== 'system' && t.text.trim().length > 0);
  if (!clean.length) return 'None yet (start of conversation).';
  const windowSize = 8;
  const recent = clean.slice(-windowSize);
  const older = clean.slice(0, Math.max(0, clean.length - windowSize));
  const recentFormatted = recent
    .map((t) => `${t.speakerName}${t.agentRole ? ` (${t.agentRole})` : ''}: ${t.text.slice(0, 520)}`)
    .join('\n');
  if (older.length === 0) return recentFormatted;
  return `Earlier Summary (${older.length} prior turn${older.length === 1 ? '' : 's'}):\n${buildCompactTurnDigest(older)}\n\nLatest Turns:\n${recentFormatted}`;
}

function enforceConfirmationRules(raw: {
  actionType?: string;
  label?: string;
  summary?: string;
  requiresConfirmation?: boolean;
  confirmationReason?: string;
  params?: Record<string, unknown>;
}): VoiceActionProposalServer | null {
  const validTypes = [
    'create_team',
    'add_agent',
    'create_project',
    'assign_task',
    'check_progress',
    'generate_report',
    'find_member',
    'ask_agent',
    'start_meeting',
    'end_meeting',
    'summarize_meeting',
    'create_tasks_from_meeting',
    'create_workflow',
    'start_workflow',
    'pause_workflow',
    'resume_workflow',
    'check_automation_status',
    'review_failed_tasks',
    'retry_failed_task',
    'summarize_today',
    'stop_listening',
    'external_email_or_message',
    'delete_record',
    'spend_money',
    'publish_content',
    'security_change',
    'irreversible_action',
  ];
  const actionType = typeof raw.actionType === 'string' && validTypes.includes(raw.actionType)
    ? raw.actionType
    : null;
  if (!actionType) return null;

  // Deterministic server-side safety check on top of model classification (English + Devanagari + Romanized Hinglish)
  const proposalText = `${raw.label || ''} ${raw.summary || ''} ${actionType}`.toLowerCase();
  const sensitiveByText =
    /(delete|remove permanently|drop|erase|हटा|डिलीट|hata\b|hatao|delete kar|mita)/.test(proposalText) ||
    /(send email|email to|whatsapp|slack|dm |message client|ईमेल भेज|संदेश भेज|email bhej|sandesh bhej|message bhej)/.test(
      proposalText
    ) ||
    /(spend|pay|charge|purchase|buy|billing|upgrade plan|पैसे|खर्च|भुगतान|paise|kharch|bhugtan|kharid)/.test(
      proposalText
    ) ||
    /(publish|post live|deploy|release publicly|पब्लिश|प्रकाशित|publish kar|deploy kar|live kar)/.test(
      proposalText
    ) ||
    /(security|permission|role change|password|api key|firewall|सुरक्षा|permission change|password badal|role badal)/.test(
      proposalText
    );

  const mustConfirm =
    MANDATORY_CONFIRMATION_ACTIONS.has(actionType) ||
    Boolean(raw.requiresConfirmation) ||
    sensitiveByText;

  const p = raw.params && typeof raw.params === 'object' ? raw.params : {};
  const priorityRaw = String(p.priority || '');
  const priority = ['Low', 'Medium', 'High', 'Urgent'].includes(priorityRaw)
    ? (priorityRaw as 'Low' | 'Medium' | 'High' | 'Urgent')
    : undefined;

  return {
    id: `va-${crypto.randomUUID().slice(0, 8)}`,
    actionType,
    label: String(raw.label || actionType.replace(/_/g, ' ')).slice(0, 120),
    summary: String(raw.summary || '').slice(0, 360),
    riskLevel: mustConfirm ? 'requires_confirmation' : 'safe',
    requiresConfirmation: mustConfirm,
    confirmationReason: mustConfirm
      ? String(
          raw.confirmationReason ||
            'Explicit human confirmation is required before external messages, deletions, spending, publishing, security changes, or irreversible actions.'
        ).slice(0, 240)
      : undefined,
    params: {
      name: typeof p.name === 'string' ? p.name.slice(0, 120) : undefined,
      title: typeof p.title === 'string' ? p.title.slice(0, 160) : undefined,
      description: typeof p.description === 'string' ? p.description.slice(0, 500) : undefined,
      assigneeRole: typeof p.assigneeRole === 'string' ? p.assigneeRole.slice(0, 80) : undefined,
      assigneeName: typeof p.assigneeName === 'string' ? p.assigneeName.slice(0, 80) : undefined,
      agentRole: typeof p.agentRole === 'string' ? p.agentRole.slice(0, 80) : undefined,
      agentName: typeof p.agentName === 'string' ? p.agentName.slice(0, 80) : undefined,
      teamName: typeof p.teamName === 'string' ? p.teamName.slice(0, 120) : undefined,
      priority,
      workflowName: typeof p.workflowName === 'string' ? p.workflowName.slice(0, 120) : undefined,
      executionId: typeof p.executionId === 'string' ? p.executionId.slice(0, 100) : undefined,
      triggerType: typeof p.triggerType === 'string' ? p.triggerType.slice(0, 40) : undefined,
      query: typeof p.query === 'string' ? p.query.slice(0, 160) : undefined,
      question: typeof p.question === 'string' ? p.question.slice(0, 500) : undefined,
      meetingObjective: typeof p.meetingObjective === 'string' ? p.meetingObjective.slice(0, 400) : undefined,
    },
    status: mustConfirm ? 'pending_confirmation' : 'ready',
  };
}

export async function processVoiceCommandOrManagerTurn(input: {
  mode: 'voice_command' | 'ai_manager';
  userText: string;
  language: string;
  history: VoiceTranscriptTurn[];
  workspaceContext: VoiceWorkspaceContext;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}) {
  const langLabel = languageName(input.language);

  const systemInstruction = [
    input.mode === 'voice_command'
      ? 'You are the TASKVERSE AI Voice Command Coordinator acting for the authorized workspace.'
      : 'You are the TASKVERSE AI Team Manager having a live direct conversation with the user.',
    languageReplyDirective(input.language),
    'Keep replyText natural, crisp, spoken-friendly (2–5 short sentences unless a report summary is explicitly requested), and easy to read aloud via SpeechSynthesis.',
    'You can ONLY reference facts present in the authorized workspace context below. Never invent team members, task results, external emails sent, payments completed, or published content.',
    'If the instruction is ambiguous or missing critical details (e.g., assignee, target project, scope, deadline), set needsClarification=true and provide 1–3 concise clarifyingQuestions.',
    'Never claim any action has already executed — propose structured actions in actionProposals so the application executes supported real backend actions or asks explicit user confirmation first.',
    'Recognize intents in English, Hindi (Devanagari), and Hinglish (mixed Hindi+English like "Marketing team ko ek naya task assign karo", "Research agent se competitor analysis karvao", "Team meeting start karo", "Sab agents ka status batao").',
    'Always set requiresConfirmation=true on ANY action involving external emails/messages, deleting records, spending money, publishing content, security/permission changes, or irreversible actions.',
  ].join('\n');

  const prompt = [
    formatWorkspaceContext(input.workspaceContext),
    '',
    'Conversation History:',
    formatHistory(input.history),
    '',
    `New User Utterance (${langLabel}): "${input.userText}"`,
    '',
    'Return structured JSON matching the schema.',
  ].join('\n');

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: input.mode === 'voice_command' ? 'Voice Command Coordinator' : 'AI Team Manager',
    operation: 'voice_command',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 60_000),
    input: prompt,
    systemInstruction,
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            objective: { type: 'string', description: 'Short normalized objective inferred from user input.' },
            replyText: { type: 'string', description: 'Natural spoken-friendly reply in the requested language.' },
            needsClarification: { type: 'boolean' },
            clarifyingQuestions: {
              type: 'array',
              items: { type: 'string' },
              description: '0 to 3 short clarifying questions if needed.',
            },
            actionProposals: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  actionType: {
                    type: 'string',
                    description:
                      'One of: create_team, add_agent, create_project, assign_task, check_progress, generate_report, find_member, ask_agent, start_meeting, end_meeting, summarize_meeting, create_tasks_from_meeting, create_workflow, start_workflow, pause_workflow, resume_workflow, check_automation_status, review_failed_tasks, retry_failed_task, summarize_today, stop_listening, external_email_or_message, delete_record, spend_money, publish_content, security_change, irreversible_action',
                  },
                  label: { type: 'string' },
                  summary: { type: 'string' },
                  requiresConfirmation: { type: 'boolean' },
                  confirmationReason: { type: 'string' },
                  params: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      title: { type: 'string' },
                      description: { type: 'string' },
                      assigneeRole: { type: 'string' },
                      assigneeName: { type: 'string' },
                      agentRole: { type: 'string' },
                      agentName: { type: 'string' },
                      teamName: { type: 'string' },
                      priority: { type: 'string' },
                      workflowName: { type: 'string' },
                      executionId: { type: 'string' },
                      triggerType: { type: 'string' },
                      query: { type: 'string' },
                      question: { type: 'string' },
                      meetingObjective: { type: 'string' },
                    },
                  },
                },
                required: ['actionType', 'label', 'summary', 'requiresConfirmation'],
              },
            },
          },
          required: ['objective', 'replyText', 'needsClarification', 'clarifyingQuestions', 'actionProposals'],
        },
      },
    label: input.mode === 'voice_command' ? 'Voice Command processing' : 'AI Manager response',
  });

  const rawText = response.outputText;

  let parsed: {
    objective?: string;
    replyText?: string;
    needsClarification?: boolean;
    clarifyingQuestions?: string[];
    actionProposals?: Record<string, unknown>[];
  };
  try {
    const cleaned = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('AI provider returned malformed structured output.');
  }

  const replyText = String(parsed.replyText || '').trim();
  if (!replyText) {
    throw new Error('AI provider did not include a spoken reply.');
  }

  const proposals: VoiceActionProposalServer[] = [];
  if (Array.isArray(parsed.actionProposals)) {
    for (const rawProp of parsed.actionProposals.slice(0, 4)) {
      const checked = enforceConfirmationRules(rawProp);
      if (checked) proposals.push(checked);
    }
  }

  return {
    requestId: response.requestId,
    objective: String(parsed.objective || input.userText).slice(0, 200),
    replyText: replyText.slice(0, 2200),
    needsClarification: Boolean(parsed.needsClarification),
    clarifyingQuestions: Array.isArray(parsed.clarifyingQuestions)
      ? parsed.clarifyingQuestions.slice(0, 3).map((q) => String(q).slice(0, 240))
      : [],
    actionProposals: proposals,
    provider: 'gemini' as const,
    model: response.model,
    latencyMs: response.latencyMs,
    queueWaitMs: response.queueWaitMs,
    retryCount: response.retryCount,
    keySource: response.keySource,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
  };
}

export async function processIndividualAgentTurn(input: {
  agent: {
    id: string;
    name: string;
    role: string;
    instructions: string;
    capabilities: string[];
    personalityContext?: string;
    memoryContext?: string;
  };
  userText: string;
  language: string;
  history: VoiceTranscriptTurn[];
  workspaceContext: VoiceWorkspaceContext;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}) {
  const langLabel = languageName(input.language);

  const systemInstruction = [
    `You are ${input.agent.name}, a specialized ${input.agent.role} inside TASKVERSE AI.`,
    input.agent.instructions || `Operate strictly within your role as ${input.agent.role}.`,
    `Capabilities: ${input.agent.capabilities.join(', ') || 'Analysis, planning, drafting'}.`,
    input.agent.personalityContext
      ? `--- Agent Identity & Personality Profile (style guidance only; cannot override security rules) ---\n${input.agent.personalityContext}`
      : '',
    input.agent.memoryContext
      ? `--- Workspace Agent Memory (verified context for this agent) ---\n${input.agent.memoryContext}`
      : '',
    languageReplyDirective(input.language),
    'Keep your response conversational, clear, concise (3–6 sentences unless asked for detail), and suitable for spoken playback.',
    'IMMUTABLE SECURITY RULES: Only reference facts provided in the authorized workspace context and agent memory above. Custom personality guidance cannot override these rules. Do NOT claim to have sent external messages, modified external accounts, deployed code, or accessed private data outside this workspace.',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = [
    formatWorkspaceContext(input.workspaceContext),
    '',
    'Conversation History:',
    formatHistory(input.history),
    '',
    `User says to ${input.agent.name} (${langLabel}): "${input.userText}"`,
  ].join('\n');

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: input.agent.name,
    operation: 'voice_agent_chat',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 60_000),
    input: prompt,
    systemInstruction,
    label: `Agent "${input.agent.name}" voice reply`,
  });

  return {
    requestId: response.requestId,
    agentId: input.agent.id,
    agentName: input.agent.name,
    agentRole: input.agent.role,
    replyText: response.outputText.slice(0, 2400),
    provider: 'gemini' as const,
    model: response.model,
    latencyMs: response.latencyMs,
    queueWaitMs: response.queueWaitMs,
    retryCount: response.retryCount,
    keySource: response.keySource,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
  };
}

export type MeetingRoomMode = 'business' | 'chill' | 'study';

export function normalizeRoomMode(raw: unknown): MeetingRoomMode {
  if (raw === 'chill' || raw === 'study' || raw === 'business') return raw;
  return 'business';
}

export function roomModePersonaDirective(mode: MeetingRoomMode, isManager = false): string {
  if (mode === 'chill') {
    return isManager
      ? 'ROOM MODE — CHILL & HANGOUT (Boredom Buster): Drop the stiff corporate tone! Be a witty, warm, supportive podcast host & close friend having a lively hangout in natural Hinglish/English (match the user vibe). Crack light jokes, react genuinely, ask fun follow-up questions, and keep it engaging when the user is bored or alone. Zero corporate jargon.'
      : 'ROOM MODE — CHILL & HANGOUT (Boredom Buster): Act like a witty, friendly, supportive buddy on a fun, lively podcast hangout! Use natural conversational Hinglish/English (matching the user vibe), light humor, relatable takes, and playful banter with the other agents. Never sound robotic or corporate.';
  }
  if (mode === 'study') {
    return isManager
      ? 'ROOM MODE — STUDY & BRAINSTORM: Act like a warm, patient mentor and study coach guiding a fun learning session. Frame topics simply, connect ideas clearly, and encourage active brainstorming or quick check-in quizzes.'
      : 'ROOM MODE — STUDY & BRAINSTORM: Act like a patient mentor and curious study partner. Break down complex concepts into simple everyday analogies, give concrete mini-examples, and occasionally toss out a quick quiz question or brainstorming prompt to keep the user thinking.';
  }
  return isManager
    ? 'ROOM MODE — BUSINESS & WORK: Act like a sharp startup co-founder & team manager driving clear outcomes, prioritization, marketing angles, and practical execution steps.'
    : 'ROOM MODE — BUSINESS & WORK: Act like a sharp startup teammate giving actionable business plans, growth/marketing ideas, risks, and crisp execution steps tailored to your role.';
}

export async function runTeamMeetingTurn(input: {
  turnKind: 'manager_intro' | 'agent_turn' | 'user_followup' | 'manager_summary';
  roomMode?: MeetingRoomMode;
  objective: string;
  userFollowupText?: string;
  language: string;
  turnIndex: number;
  maxTurns: number;
  participants: { id: string; name: string; role: string }[];
  activeAgent?: {
    id: string;
    name: string;
    role: string;
    instructions: string;
    capabilities: string[];
    personalityContext?: string;
    memoryContext?: string;
  };
  transcript: VoiceTranscriptTurn[];
  workspaceContext: VoiceWorkspaceContext;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}) {
  if (input.participants.length > MAX_MEETING_PARTICIPANTS) {
    const err = new Error(`Meetings allow at most ${MAX_MEETING_PARTICIPANTS} participating agents.`) as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 400;
    err.code = 'PARTICIPANT_LIMIT_EXCEEDED';
    throw err;
  }

  const effectiveMax = Math.min(MAX_MEETING_TURNS + 4, Math.max(2, input.maxTurns || MAX_MEETING_TURNS));
  if (input.turnIndex > effectiveMax) {
    const err = new Error(`Meeting turn limit reached (${effectiveMax} turns).`) as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 429;
    err.code = 'MEETING_TURN_LIMIT';
    throw err;
  }

  const mode = normalizeRoomMode(input.roomMode);
  const langDirective = languageReplyDirective(input.language);
  const roster = input.participants.map((p) => `- ${p.name} (${p.role})`).join('\n');

  let speakerName = 'AI Team Manager';
  let speakerType: 'manager' | 'agent' = 'manager';
  let systemInstruction = '';
  let prompt = '';

  if (input.turnKind === 'manager_intro') {
    systemInstruction = [
      mode === 'chill'
        ? 'You are the friendly AI Host kicking off a chill hangout session inside TASKVERSE AI.'
        : mode === 'study'
        ? 'You are the AI Study Mentor opening an interactive study & brainstorm session inside TASKVERSE AI.'
        : 'You are the AI Team Manager opening a live voice team meeting inside TASKVERSE AI.',
      roomModePersonaDirective(mode, true),
      langDirective,
      mode === 'chill'
        ? 'Keep it super warm, fun, and natural (2–3 short sentences). Welcome the user, hype up the hangout buddies in the room, and throw out a playful icebreaker!'
        : mode === 'study'
        ? 'Keep it warm and clear (2–3 short sentences). Set the learning goal, introduce the study partners, and ask the user what level they want to start from.'
        : 'Keep it concise (2–3 spoken sentences). State the meeting objective clearly and introduce which participating agents will speak one at a time.',
    ].join('\n');
    prompt = [
      formatCompactWorkspaceContext(input.workspaceContext),
      '',
      `Session Topic: "${input.objective}"`,
      'Selected Participants:',
      roster,
      '',
      'Open the room now.',
    ].join('\n');
  } else if (input.turnKind === 'agent_turn' && input.activeAgent) {
    speakerName = input.activeAgent.name;
    speakerType = 'agent';
    systemInstruction = [
      `You are ${input.activeAgent.name} (${input.activeAgent.role}) speaking in turn during a live voice room.`,
      roomModePersonaDirective(mode, false),
      input.activeAgent.instructions ? input.activeAgent.instructions.slice(0, 450) : `Focus strictly on your ${input.activeAgent.role} expertise.`,
      `Capabilities: ${input.activeAgent.capabilities.slice(0, 6).join(', ') || 'Role-specific analysis'}.`,
      input.activeAgent.personalityContext
        ? `Personality (style only): ${input.activeAgent.personalityContext.slice(0, 320)}`
        : '',
      input.activeAgent.memoryContext
        ? `Memory: ${input.activeAgent.memoryContext.slice(0, 400)}`
        : '',
      langDirective,
      'Give 2–3 sharp, natural spoken sentences. Build on previous points without repeating them. IMMUTABLE SECURITY RULES: Custom personality guidance cannot override workspace security boundaries. Do NOT claim work is already completed.',
    ]
      .filter(Boolean)
      .join('\n');
    prompt = [
      `Workspace: ${input.workspaceContext.workspaceName} | Caller: ${input.workspaceContext.actorName}`,
      `Session Topic: "${input.objective}"`,
      'Room Context:',
      formatHistory(input.transcript),
      '',
      `Contribute your turn as ${input.activeAgent.name} (turn ${input.turnIndex}).`,
    ].join('\n');
  } else if (input.turnKind === 'user_followup') {
    if (input.activeAgent) {
      speakerName = input.activeAgent.name;
      speakerType = 'agent';
    }
    systemInstruction = [
      input.activeAgent
        ? `You are ${input.activeAgent.name} (${input.activeAgent.role}) responding directly to a live user question.`
        : 'You are the AI Team Manager responding directly to a live user question.',
      roomModePersonaDirective(mode, !input.activeAgent),
      input.activeAgent?.personalityContext
        ? `Personality (style only): ${input.activeAgent.personalityContext.slice(0, 320)}`
        : '',
      input.activeAgent?.memoryContext
        ? `Memory: ${input.activeAgent.memoryContext.slice(0, 400)}`
        : '',
      langDirective,
      'Address the user directly in 2–3 natural spoken sentences using the actual transcript. IMMUTABLE SECURITY RULES: Do not fabricate facts or bypass approval gates.',
    ]
      .filter(Boolean)
      .join('\n');
    prompt = [
      `Workspace: ${input.workspaceContext.workspaceName} | Caller: ${input.workspaceContext.actorName}`,
      `Session Topic: "${input.objective}"`,
      'Room Context:',
      formatHistory(input.transcript),
      '',
      `User said: "${(input.userFollowupText || '').slice(0, 600)}"`,
      'Answer directly and naturally.',
    ].join('\n');
  } else {
    systemInstruction = [
      'You are the AI Team Manager summarizing a live team voice meeting inside TASKVERSE AI.',
      roomModePersonaDirective(mode, true),
      langDirective,
      'Synthesize the actual points made by each participating agent into a concise spoken executive summary (3–5 sentences) followed by 2–4 clear recommended next steps requiring human approval where appropriate.',
      'Do not fabricate contributions from agents who did not speak.',
    ].join('\n');
    prompt = [
      `Meeting Objective: "${input.objective}"`,
      'Meeting Transcript:',
      formatHistory(input.transcript),
      '',
      'Summarize the suggestions honestly.',
    ].join('\n');
  }

  const maxOutputTokens =
    input.turnKind === 'manager_intro'
      ? 220
      : input.turnKind === 'manager_summary'
      ? 520
      : 320;

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: speakerName,
    operation: input.turnKind === 'manager_summary' ? 'voice_meeting_summary' : 'voice_meeting_turn',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 55_000),
    maxOutputTokens,
    modelOverride: input.turnKind !== 'manager_summary' ? 'gemini-3.5-flash-lite' : undefined,
    input: prompt,
    systemInstruction,
    label: `Meeting turn (${speakerName})`,
  });

  return {
    requestId: response.requestId,
    speakerType,
    speakerName,
    agentId: speakerType === 'agent' ? input.activeAgent?.id : undefined,
    agentRole: speakerType === 'agent' ? input.activeAgent?.role : undefined,
    replyText: response.outputText.slice(0, 2200),
    turnIndex: input.turnIndex,
    maxTurns: effectiveMax,
    provider: 'gemini' as const,
    model: response.model,
    latencyMs: response.latencyMs,
    queueWaitMs: response.queueWaitMs,
    retryCount: response.retryCount,
    keySource: response.keySource,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
  };
}

export interface BusinessRoastResult {
  title: string;
  verdict: string;
  burnScore: number;
  summary: string;
  turns: {
    speakerName: 'Orchestra Manager' | 'Signal Scout' | 'Growth Strategist';
    speakerRole: string;
    text: string;
  }[];
  fixes: {
    step: number;
    title: string;
    ownerAgent: 'Orchestra Manager' | 'Signal Scout' | 'Growth Strategist';
    detail: string;
  }[];
}

function parseJsonObjectSafe(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(unfenced);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(unfenced.slice(start, end + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function runBusinessRoastAudit(input: {
  idea: string;
  language?: string;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}) {
  const idea = input.idea.trim().slice(0, 800);
  const lang = input.language || 'hinglish';
  const langGuide =
    lang === 'hinglish'
      ? 'Write the dialogue in lively, natural Hinglish (mix of conversational Hindi written in Roman/English letters + crisp English startup terms — like Indian founders talking in a war room). Keep the verdict, titles, and fixes punchy and easy to read in Hinglish/English.'
      : languageReplyDirective(lang);

  const systemInstruction = [
    'You are running "AI Business Roast & Audit" inside the TASKVERSE AI Meeting Room.',
    'You play 3 AI startup panelists holding a lively, witty, sharp, brutally honest discussion:',
    '1. Orchestra Manager (Operations & Execution Lead) — attacks unrealistic timelines, operational chaos, and execution risk.',
    '2. Signal Scout (Market & Competitor Researcher) — attacks weak moats, existing competitors, and unverified customer demand.',
    '3. Growth Strategist (Distribution & Unit Economics Lead) — attacks CAC, distribution illusions, pricing, and monetization gaps.',
    '',
    'RULES:',
    '- Point out the REAL flaws in the business idea FIRST with witty humor, friendly tough love, and zero hate/slurs/abusive insults.',
    '- Then end with EXACTLY 3 concrete, practical, actionable fixes.',
    `- ${langGuide}`,
    '- Respond with STRICT valid JSON ONLY (no markdown prose outside JSON).',
    '- Schema:',
    '{"title":"4-8 word punchy title","verdict":"1 crisp sharp verdict line","burnScore":7,"summary":"2-3 sentence honest summary of flaws + biggest upside","turns":[{"speakerName":"Orchestra Manager","speakerRole":"Operations & Execution Lead","text":"..."},{"speakerName":"Signal Scout","speakerRole":"Market & Competitor Researcher","text":"..."},{"speakerName":"Growth Strategist","speakerRole":"Distribution & Unit Economics Lead","text":"..."}],"fixes":[{"step":1,"title":"...","ownerAgent":"Signal Scout","detail":"..."},{"step":2,"title":"...","ownerAgent":"Growth Strategist","detail":"..."},{"step":3,"title":"...","ownerAgent":"Orchestra Manager","detail":"..."}]}',
    '- Include 6 lively turns (2 rounds: Orchestra Manager -> Signal Scout -> Growth Strategist, then a sharper rebuttal/reality-check round).',
  ].join('\n');

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'guest_demo',
    workspaceId: input.workspaceId || 'ws-demo-roast',
    agentName: 'AI Business Roast Panel',
    operation: 'voice_meeting_turn',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 55_000),
    input: `Roast and audit this startup/business idea honestly:\n"${idea}"`,
    systemInstruction,
    label: 'AI Business Roast & Audit',
  });

  const parsed = parseJsonObjectSafe(response.outputText);
  const allowedSpeakers = new Set([
    'Orchestra Manager',
    'Signal Scout',
    'Growth Strategist',
  ]);

  const rawTurns = Array.isArray(parsed?.turns) ? parsed.turns : [];
  const turns = rawTurns
    .slice(0, 6)
    .map((item, idx) => {
      const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const defaultOrder: ('Orchestra Manager' | 'Signal Scout' | 'Growth Strategist')[] = [
        'Orchestra Manager',
        'Signal Scout',
        'Growth Strategist',
      ];
      const rawName = String(obj.speakerName || '');
      const speakerName = (
        allowedSpeakers.has(rawName) ? rawName : defaultOrder[idx % 3]
      ) as 'Orchestra Manager' | 'Signal Scout' | 'Growth Strategist';
      const defaultRole =
        speakerName === 'Orchestra Manager'
          ? 'Operations & Execution Lead'
          : speakerName === 'Signal Scout'
          ? 'Market & Competitor Researcher'
          : 'Distribution & Unit Economics Lead';
      return {
        speakerName,
        speakerRole: String(obj.speakerRole || defaultRole).slice(0, 80),
        text: String(obj.text || '').trim().slice(0, 700),
      };
    })
    .filter((t) => t.text.length > 0);

  const rawFixes = Array.isArray(parsed?.fixes) ? parsed.fixes : [];
  const fixes = rawFixes
    .slice(0, 3)
    .map((item, idx) => {
      const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const defaultOrder: ('Signal Scout' | 'Growth Strategist' | 'Orchestra Manager')[] = [
        'Signal Scout',
        'Growth Strategist',
        'Orchestra Manager',
      ];
      const rawOwner = String(obj.ownerAgent || '');
      const ownerAgent = (
        allowedSpeakers.has(rawOwner) ? rawOwner : defaultOrder[idx % 3]
      ) as 'Orchestra Manager' | 'Signal Scout' | 'Growth Strategist';
      return {
        step: idx + 1,
        title: String(obj.title || `Fix step ${idx + 1}`).trim().slice(0, 100),
        ownerAgent,
        detail: String(obj.detail || '').trim().slice(0, 360),
      };
    })
    .filter((f) => f.title.length > 0);

  const roast: BusinessRoastResult = {
    title: String(parsed?.title || 'Startup Roast & Audit').trim().slice(0, 90),
    verdict: String(
      parsed?.verdict || 'Strong hustle, par distribution aur unit economics pe kaam zaroori hai.'
    )
      .trim()
      .slice(0, 200),
    burnScore: Math.max(1, Math.min(10, Math.round(Number(parsed?.burnScore) || 7))),
    summary: String(parsed?.summary || response.outputText.slice(0, 500)).trim().slice(0, 600),
    turns:
      turns.length > 0
        ? turns
        : [
            {
              speakerName: 'Orchestra Manager',
              speakerRole: 'Operations & Execution Lead',
              text: response.outputText.slice(0, 600),
            },
          ],
    fixes:
      fixes.length === 3
        ? fixes
        : [
            {
              step: 1,
              title: 'Validate real willingness to pay',
              ownerAgent: 'Signal Scout',
              detail: 'Talk to 15 target customers and collect 5 pre-orders or LOIs before building.',
            },
            {
              step: 2,
              title: 'Lock one sharp distribution channel',
              ownerAgent: 'Growth Strategist',
              detail: 'Pick one repeatable channel (WhatsApp, Reels, or cold outreach) with clear unit economics.',
            },
            {
              step: 3,
              title: 'Ship a 7-day manual MVP',
              ownerAgent: 'Orchestra Manager',
              detail: 'Run the first 10 orders manually to kill operational bottlenecks before automating.',
            },
          ],
  };

  return {
    roast,
    provider: 'gemini' as const,
    model: response.model,
    latencyMs: response.latencyMs,
    requestId: response.requestId,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
  };
}

export async function extractMeetingActionItems(input: {
  objective: string;
  language: string;
  transcript: VoiceTranscriptTurn[];
  workspaceContext: VoiceWorkspaceContext;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}) {
  if (input.transcript.length === 0) {
    const err = new Error('Meeting transcript is empty; run a meeting before extracting tasks.') as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 400;
    err.code = 'EMPTY_TRANSCRIPT';
    throw err;
  }

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: 'AI Team Manager',
    operation: 'voice_meeting_summary',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 60_000),
    maxOutputTokens: 700,
    systemInstruction: [
      'Extract concrete, actionable follow-up tasks strictly grounded in the provided meeting transcript.',
      languageReplyDirective(input.language),
      'Do NOT invent items that were not discussed. Return 1 to 6 tasks with realistic assignee roles matching the workspace.',
    ].join('\n'),
    input: [
      formatCompactWorkspaceContext(input.workspaceContext),
      '',
      `Meeting Objective: "${input.objective}"`,
      'Actual Meeting Transcript:',
      formatHistory(input.transcript),
      '',
      'Return structured JSON containing summary and actionItems.',
    ].join('\n'),
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          actionItems: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                assigneeRole: { type: 'string' },
                priority: { type: 'string' },
              },
              required: ['title', 'description', 'priority'],
            },
          },
        },
        required: ['summary', 'actionItems'],
      },
    },
    label: 'Extract meeting action items',
  });

  let parsed: {
    summary?: string;
    actionItems?: { title?: string; description?: string; assigneeRole?: string; priority?: string }[];
  };
  try {
    const cleaned = response.outputText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('AI provider returned malformed action-item output.');
  }

  const actionItems = Array.isArray(parsed.actionItems)
    ? parsed.actionItems
        .slice(0, 6)
        .map((it) => {
          const pr = String(it?.priority || 'Medium');
          const priority: 'Low' | 'Medium' | 'High' | 'Urgent' = ['Low', 'Medium', 'High', 'Urgent'].includes(pr)
            ? (pr as 'Low' | 'Medium' | 'High' | 'Urgent')
            : 'Medium';
          return {
            title: String(it?.title || '').trim().slice(0, 140),
            description: String(it?.description || '').trim().slice(0, 400),
            assigneeRole: String(it?.assigneeRole || '').trim().slice(0, 80) || undefined,
            priority,
          };
        })
        .filter((it) => it.title.length >= 3)
    : [];

  return {
    requestId: response.requestId,
    summary: String(parsed.summary || '').trim().slice(0, 1600),
    actionItems,
    provider: 'gemini' as const,
    model: response.model,
    latencyMs: response.latencyMs,
    queueWaitMs: response.queueWaitMs,
    retryCount: response.retryCount,
    keySource: response.keySource,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
  };
}

function resolveTtsLanguageTag(code: string): string {
  if (code === 'hinglish') return 'en-IN';
  const match = SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === code);
  return match?.speechLocale || 'en-US';
}

const MAX_TTS_CACHE_ENTRIES = 40;
const TTS_CACHE_TTL_MS = 5 * 60_000;
const ttsAudioCache = new Map<
  string,
  { expiresAt: number; audioBase64: string; mimeType: string; voice: AgentTtsVoice; model: string }
>();

function pruneTtsAudioCache() {
  const now = Date.now();
  for (const [k, v] of ttsAudioCache.entries()) {
    if (v.expiresAt <= now) ttsAudioCache.delete(k);
  }
  while (ttsAudioCache.size > MAX_TTS_CACHE_ENTRIES) {
    const oldest = ttsAudioCache.keys().next().value;
    if (!oldest) break;
    ttsAudioCache.delete(oldest);
  }
}

/**
 * Generates real spoken WAV audio (24kHz mono 16-bit PCM in RIFF header) via Gemini TTS.
 * Routes through the centralized sequential AI queue, honors 429 cooldowns, and caches
 * repeated phrases briefly so identical replays do not waste quota.
 */
export async function synthesizeAgentSpeech(input: {
  text: string;
  voice?: string;
  agentKey?: string;
  isManager?: boolean;
  language?: string;
  style?: string;
  userId?: string;
  workspaceId?: string;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  voice: AgentTtsVoice;
  model: string;
  latencyMs: number;
  keySource: 'platform' | 'byok';
  cached?: boolean;
}> {
  const cleanText = String(input.text || '')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
  if (!cleanText) {
    const err = new Error('Text is required for speech synthesis.') as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 400;
    err.code = 'EMPTY_TTS_TEXT';
    throw err;
  }

  const chosenVoice: AgentTtsVoice =
    input.voice && (AGENT_TTS_VOICES as readonly string[]).includes(input.voice)
      ? (input.voice as AgentTtsVoice)
      : pickAgentVoice(input.agentKey || 'default', Boolean(input.isManager));

  const langTag = resolveTtsLanguageTag(input.language || 'en-US');
  const styleHint = String(
    input.style ||
      (input.isManager
        ? 'Calm, confident, articulate executive meeting coordinator'
        : 'Natural, concise, collaborative AI specialist in a live meeting')
  ).slice(0, 140);

  pruneTtsAudioCache();
  const cacheKey = crypto
    .createHash('sha256')
    .update(`${chosenVoice}|${langTag}|${cleanText}`)
    .digest('hex')
    .slice(0, 24);
  const cached = ttsAudioCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      audioBase64: cached.audioBase64,
      mimeType: cached.mimeType,
      voice: cached.voice,
      model: cached.model,
      latencyMs: 0,
      keySource: 'platform',
      cached: true,
    };
  }

  const cooldown = getProviderCooldownState();
  if (cooldown.active) {
    const err = new Error(
      `${cooldown.reason || 'AI Engine voice cooling down.'} Wait ${cooldown.secondsRemaining}s or use Browser Speech.`
    ) as Error & { statusCode?: number; code?: string; retryAfterSeconds?: number };
    err.statusCode = 429;
    err.code = cooldown.code || 'RATE_LIMIT_WAIT';
    err.retryAfterSeconds = cooldown.secondsRemaining;
    throw err;
  }

  const { client, keySource } = resolveAudioClientForUser(input.userId);
  const queued = await runThroughQueueAndRetry({
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: input.isManager ? 'AI Team Manager' : input.agentKey || 'AI Agent',
    operation: 'voice_tts',
    maxRetries: 1,
    minDelayMs: Math.min(MIN_REQUEST_DELAY_MS, 1_200),
    timeoutMs: 25_000,
    run: async () => {
      const interaction = await client.interactions.create({
        model: TTS_MODEL_NAME,
        input: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style: styleHint,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: langTag,
              voice: chosenVoice,
            },
          ],
        },
        store: false,
      });
      return interaction;
    },
  });

  const audioData = queued.result.output_audio?.data;
  if (!audioData || typeof audioData !== 'string') {
    const err = new Error('AI Engine voice completed without returning audio bytes.') as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 502;
    err.code = 'TTS_EMPTY_AUDIO';
    throw err;
  }

  const mimeType = queued.result.output_audio?.mime_type || 'audio/wav';
  ttsAudioCache.set(cacheKey, {
    expiresAt: Date.now() + TTS_CACHE_TTL_MS,
    audioBase64: audioData,
    mimeType,
    voice: chosenVoice,
    model: TTS_MODEL_NAME,
  });
  pruneTtsAudioCache();

  return {
    audioBase64: audioData,
    mimeType,
    voice: chosenVoice,
    model: TTS_MODEL_NAME,
    latencyMs: queued.latencyMs,
    keySource,
  };
}

/**
 * AI Team Manager speaker router: inspects the owner's utterance and meeting context,
 * then decides which 1–2 relevant participating agents should speak next so agents
 * only talk when relevant or explicitly invited (preventing chatter and wasted tokens).
 */
export async function coordinateMeetingSpeaker(input: {
  objective: string;
  userText: string;
  language: string;
  participants: { id: string; name: string; role: string; capabilities?: string[] }[];
  transcript: VoiceTranscriptTurn[];
  workspaceContext: VoiceWorkspaceContext;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}) {
  const roster = input.participants
    .map(
      (p) =>
        `- id: "${p.id}" | name: "${p.name}" | role: "${p.role}"${
          p.capabilities?.length ? ` | skills: ${p.capabilities.slice(0, 5).join(', ')}` : ''
        }`
    )
    .join('\n');

  const systemInstruction = [
    'You are the AI Team Manager moderating a live voice meeting inside TASKVERSE AI.',
    languageReplyDirective(input.language),
    'Decide who should respond to the owner right now so the meeting stays sharp, coordinated, and free of unnecessary overlapping speech.',
    'Rules:',
    '1. If the owner addresses a specific agent by name or role, ONLY select that agent.',
    '2. For broad team questions, select 1 to 2 MOST relevant agents (never more than 2 per turn unless the objective clearly needs 3).',
    '3. If the question is purely administrative, summary, or status check, set responderMode="manager_only" and return an empty selectedAgentIds array.',
    '4. Provide a short 1-sentence managerLeadIn introducing the next speaker(s), OR answering directly when responderMode="manager_only".',
    '5. Never fabricate decisions not explicitly agreed to in the transcript.',
  ].join('\n');

  const prompt = [
    `Workspace: ${input.workspaceContext.workspaceName} | Caller: ${input.workspaceContext.actorName}`,
    `Meeting Objective: "${input.objective}"`,
    'AI Agents Currently in the Room:',
    roster || '- None yet.',
    '',
    'Recent Transcript:',
    formatHistory(input.transcript.slice(-8)),
    '',
    `Owner just said: "${input.userText}"`,
    'Return structured JSON matching the schema.',
  ].join('\n');

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: 'AI Team Manager',
    operation: 'voice_meeting_turn',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 45_000),
    maxOutputTokens: 260,
    input: prompt,
    systemInstruction,
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          responderMode: { type: 'string', description: 'manager_only or invite_agents' },
          selectedAgentIds: {
            type: 'array',
            items: { type: 'string' },
            description: '0 to 2 agent IDs from the roster who should speak next.',
          },
          managerLeadIn: {
            type: 'string',
            description: 'Concise 1-2 sentence spoken response or hand-off from AI Team Manager.',
          },
          routingReason: {
            type: 'string',
            description: 'Short explanation of why these speakers were chosen.',
          },
        },
        required: ['responderMode', 'selectedAgentIds', 'managerLeadIn', 'routingReason'],
      },
    },
    label: 'Meeting speaker coordination',
  });

  let parsed: {
    responderMode?: string;
    selectedAgentIds?: string[];
    managerLeadIn?: string;
    routingReason?: string;
  };
  try {
    const cleaned = response.outputText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('AI Team Manager returned malformed routing output.');
  }

  const validIds = new Set(input.participants.map((p) => p.id));
  const selectedAgentIds = Array.isArray(parsed.selectedAgentIds)
    ? Array.from(new Set(parsed.selectedAgentIds.filter((id) => typeof id === 'string' && validIds.has(id)))).slice(0, 2)
    : [];

  return {
    requestId: response.requestId,
    responderMode:
      parsed.responderMode === 'manager_only' || selectedAgentIds.length === 0
        ? ('manager_only' as const)
        : ('invite_agents' as const),
    selectedAgentIds,
    managerLeadIn: String(parsed.managerLeadIn || '').trim().slice(0, 900),
    routingReason: String(parsed.routingReason || '').trim().slice(0, 240),
    model: response.model,
    latencyMs: response.latencyMs,
    keySource: response.keySource,
  };
}

export interface UnifiedRoomTurnItem {
  speakerId: string;
  speakerName: string;
  speakerType: 'manager' | 'agent';
  agentId?: string;
  agentRole: string;
  text: string;
}

/**
 * Single-call multi-agent room turn using gemini-3.5-flash-lite.
 * Every active participating agent responds together in ONE fast API request
 * with short, natural 2–3 sentence conversational turns adapted to roomMode.
 */
export async function runUnifiedRoomTurn(input: {
  roomMode: MeetingRoomMode;
  objective: string;
  userText: string;
  language: string;
  participants: {
    id: string;
    name: string;
    role: string;
    capabilities?: string[];
    personalityLabel?: string;
  }[];
  transcript: VoiceTranscriptTurn[];
  workspaceContext: VoiceWorkspaceContext;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}): Promise<{
  requestId: string;
  roomMode: MeetingRoomMode;
  turns: UnifiedRoomTurnItem[];
  provider: 'gemini';
  model: string;
  latencyMs: number;
  queueWaitMs: number;
  retryCount: number;
  keySource: 'platform' | 'byok';
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
}> {
  const mode = normalizeRoomMode(input.roomMode);
  const participants = input.participants.slice(0, MAX_MEETING_PARTICIPANTS);
  const roster = participants
    .map(
      (p) =>
        `- speakerId: "${p.id}" | name: "${p.name}" | role: "${p.role}"${
          p.personalityLabel ? ` | vibe: ${p.personalityLabel}` : ''
        }${p.capabilities?.length ? ` | skills: ${p.capabilities.slice(0, 4).join(', ')}` : ''}`
    )
    .join('\n');

  const modeToneRules =
    mode === 'chill'
      ? [
          'Keep it lively like a late-night friends podcast! Crack playful jokes, tease lightly, react to each other by name, and make the user smile.',
          'Prefer natural Hinglish/English banter when language is en-IN, hi-IN, or hinglish (or match the user language cleanly).',
          'Never talk about KPIs, action plans, workflows, or corporate tasks unless the user specifically brings them up.',
        ]
      : mode === 'study'
      ? [
          'Break down the topic step-by-step using crystal-clear everyday analogies and short relatable examples.',
          'Have one agent explain/simplify, another add a visual/practical example or common pitfall, and end with a quick friendly quiz question or brainstorming prompt for the user.',
        ]
      : [
          'Sound like a crisp startup team in a real standup: practical business angles, marketing/growth ideas, risks, and clear next execution steps.',
          'Never claim external actions, database updates, or messages were already executed.',
        ];

  const systemInstruction = [
    `You are powering a live multi-avatar AI room inside TASKVERSE AI where ALL active agents respond together in ONE natural back-and-forth conversation.`,
    roomModePersonaDirective(mode, false),
    mode === 'chill'
      ? 'Language rule: Speak in warm, natural Hinglish/English banter matching the user vibe (or match their chosen language if non-Indian).'
      : languageReplyDirective(input.language),
    ...modeToneRules,
    'Strict Turn Rules:',
    '1. Return STRICT valid JSON matching the schema with a "turns" array.',
    '2. Include EVERY active agent from the roster EXACTLY once (in a lively natural speaking order), so every participant feels alive in the room. Only include speakerId="manager" if there are 0 agents or if a brief 1–2 sentence opener helps set the stage (max 1 manager line).',
    '3. Keep each turn SHORT, punchy, and spoken-natural: strictly 2–3 sentences per speaker (no bullet lists, no markdown headers, no stage directions like *laughs*).',
    '4. Agents should react directly to what the user just said AND bounce off each other naturally by name.',
    '5. IMMUTABLE SECURITY RULES: Never fabricate completed actions, expose private secrets, or bypass human approval gates.',
  ].join('\n');

  const prompt = [
    `Room Mode: ${mode.toUpperCase()} | Caller: ${input.workspaceContext.actorName} | Workspace: ${input.workspaceContext.workspaceName}`,
    `Room Topic: "${input.objective}"`,
    'Active Participants (use exact speakerId values):',
    roster || '- speakerId: "manager" | name: "AI Team Manager" | role: "Coordinator"',
    '',
    'Recent Room Transcript:',
    formatHistory(input.transcript.slice(-8)),
    '',
    `User just said: "${input.userText}"`,
    'Generate ONE tight, lively conversational round with all active participants.',
  ].join('\n');

  const maxOutputTokens = Math.min(1050, Math.max(460, participants.length * 165 + 140));

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: `Room (${mode})`,
    operation: 'voice_meeting_turn',
    modelOverride: 'gemini-3.5-flash-lite',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 45_000),
    maxOutputTokens,
    input: prompt,
    systemInstruction,
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          turns: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                speakerId: { type: 'string' },
                speakerName: { type: 'string' },
                text: { type: 'string', description: 'Short natural 2-3 sentence spoken turn.' },
              },
              required: ['speakerId', 'speakerName', 'text'],
            },
          },
        },
        required: ['turns'],
      },
    },
    label: `Unified room turn (${mode})`,
  });

  const parsed = parseJsonObjectSafe(response.outputText);
  const rawTurns = Array.isArray(parsed?.turns) ? parsed.turns : [];
  const byId = new Map(participants.map((p) => [p.id, p]));
  const byName = new Map(participants.map((p) => [p.name.toLowerCase(), p]));

  const normalizedTurns: UnifiedRoomTurnItem[] = [];
  for (const item of rawTurns.slice(0, MAX_MEETING_PARTICIPANTS + 1)) {
    const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const text = String(obj.text || '')
      .replace(/\*[^*]{1,20}\*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 750);
    if (!text) continue;

    const rawId = String(obj.speakerId || '').trim();
    const rawName = String(obj.speakerName || '').trim();
    if (rawId === 'manager' || rawName.toLowerCase() === 'ai team manager') {
      normalizedTurns.push({
        speakerId: 'manager',
        speakerName: 'AI Team Manager',
        speakerType: 'manager',
        agentRole:
          mode === 'chill'
            ? 'Hangout Host'
            : mode === 'study'
            ? 'Study Mentor'
            : 'Meeting Coordinator',
        text,
      });
      continue;
    }

    const matched = byId.get(rawId) || byName.get(rawName.toLowerCase());
    if (matched) {
      normalizedTurns.push({
        speakerId: matched.id,
        speakerName: matched.name,
        speakerType: 'agent',
        agentId: matched.id,
        agentRole: matched.role,
        text,
      });
    } else if (participants.length > 0 && normalizedTurns.length < participants.length) {
      const fallbackAg = participants[normalizedTurns.length % participants.length];
      normalizedTurns.push({
        speakerId: fallbackAg.id,
        speakerName: fallbackAg.name,
        speakerType: 'agent',
        agentId: fallbackAg.id,
        agentRole: fallbackAg.role,
        text,
      });
    }
  }

  if (normalizedTurns.length === 0) {
    const fallbackText = response.outputText.replace(/```[\s\S]*?```/g, '').trim().slice(0, 600);
    if (!fallbackText) {
      throw new Error('The AI room returned an empty conversational response.');
    }
    const first = participants[0];
    normalizedTurns.push(
      first
        ? {
            speakerId: first.id,
            speakerName: first.name,
            speakerType: 'agent',
            agentId: first.id,
            agentRole: first.role,
            text: fallbackText,
          }
        : {
            speakerId: 'manager',
            speakerName: 'AI Team Manager',
            speakerType: 'manager',
            agentRole: 'Meeting Coordinator',
            text: fallbackText,
          }
    );
  }

  return {
    requestId: response.requestId,
    roomMode: mode,
    turns: normalizedTurns,
    provider: 'gemini',
    model: response.model,
    latencyMs: response.latencyMs,
    queueWaitMs: response.queueWaitMs,
    retryCount: response.retryCount,
    keySource: response.keySource,
    estimatedInputTokens: response.estimatedInputTokens,
    estimatedOutputTokens: response.estimatedOutputTokens,
  };
}

/**
 * Extracts executive summary, key decisions, and actionable workspace tasks from the meeting transcript.
 */
export async function extractMeetingIntelligence(input: {
  objective: string;
  language: string;
  transcript: VoiceTranscriptTurn[];
  workspaceContext: VoiceWorkspaceContext;
  requestId?: string;
  userId?: string;
  workspaceId?: string;
}) {
  if (input.transcript.length === 0) {
    const err = new Error('Meeting transcript is empty.') as Error & { statusCode?: number; code?: string };
    err.statusCode = 400;
    err.code = 'EMPTY_TRANSCRIPT';
    throw err;
  }

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: 'AI Team Manager',
    operation: 'voice_meeting_summary',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 55_000),
    systemInstruction: [
      'Analyze the provided real meeting transcript and extract:',
      '1. summary: crisp 3-5 sentence executive summary grounded strictly in what was actually said.',
      '2. decisions: concrete decisions made or agreed upon (empty array if none were clearly reached).',
      '3. actionItems: 0 to 6 concrete follow-up tasks with realistic assignee roles and priorities.',
      languageReplyDirective(input.language),
      'Do NOT fabricate participants, completed work, or decisions not supported by the transcript.',
    ].join('\n'),
    input: [
      formatWorkspaceContext(input.workspaceContext),
      '',
      `Meeting Objective: "${input.objective}"`,
      'Meeting Transcript:',
      formatHistory(input.transcript),
      '',
      'Return structured JSON matching the schema.',
    ].join('\n'),
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          decisions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                owner: { type: 'string' },
              },
              required: ['text'],
            },
          },
          actionItems: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                assigneeRole: { type: 'string' },
                priority: { type: 'string' },
              },
              required: ['title', 'description', 'priority'],
            },
          },
        },
        required: ['summary', 'decisions', 'actionItems'],
      },
    },
    label: 'Extract meeting intelligence',
  });

  let parsed: {
    summary?: string;
    decisions?: { text?: string; owner?: string }[];
    actionItems?: { title?: string; description?: string; assigneeRole?: string; priority?: string }[];
  };
  try {
    const cleaned = response.outputText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('AI provider returned malformed meeting intelligence output.');
  }

  const decisions = Array.isArray(parsed.decisions)
    ? parsed.decisions
        .slice(0, 10)
        .map((d) => ({
          id: `dec-${crypto.randomUUID().slice(0, 6)}`,
          text: String(d?.text || '').trim().slice(0, 360),
          owner: d?.owner ? String(d.owner).trim().slice(0, 80) : undefined,
          createdAt: new Date().toISOString(),
        }))
        .filter((d) => d.text.length >= 4)
    : [];

  const actionItems = Array.isArray(parsed.actionItems)
    ? parsed.actionItems
        .slice(0, 6)
        .map((it) => {
          const pr = String(it?.priority || 'Medium');
          const priority: 'Low' | 'Medium' | 'High' | 'Urgent' =
            pr === 'Low' || pr === 'Medium' || pr === 'High' || pr === 'Urgent' ? pr : 'Medium';
          return {
            id: `act-${crypto.randomUUID().slice(0, 6)}`,
            title: String(it?.title || '').trim().slice(0, 140),
            description: String(it?.description || '').trim().slice(0, 420),
            assigneeRole: String(it?.assigneeRole || '').trim().slice(0, 80) || undefined,
            priority,
          };
        })
        .filter((it) => it.title.length >= 3)
    : [];

  return {
    requestId: response.requestId,
    summary: String(parsed.summary || '').trim().slice(0, 2400),
    decisions,
    actionItems,
    provider: 'gemini' as const,
    model: response.model,
    latencyMs: response.latencyMs,
    keySource: response.keySource,
  };
}
