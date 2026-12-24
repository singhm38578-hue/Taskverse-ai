import crypto from 'crypto';
import {
  REQUEST_TIMEOUT_MS,
  executeGeminiInteraction,
  getProviderStatus,
} from './aiEngine.ts';

export const MAX_MEETING_PARTICIPANTS = 6;
export const MAX_MEETING_TURNS = 10; // Hard cap: intro + up to 6 agent turns + summary (+ optional user follow-up guard)
export const MAX_HISTORY_TURNS = 14;

export interface VoiceLanguageOption {
  code: 'en-US' | 'en-IN' | 'hi-IN' | 'es-ES' | 'fr-FR' | 'de-DE' | 'ja-JP' | 'ar-SA' | 'pt-BR';
  label: string;
  nativeLabel: string;
}

export const SUPPORTED_VOICE_LANGUAGES: VoiceLanguageOption[] = [
  { code: 'en-US', label: 'English (US)', nativeLabel: 'English' },
  { code: 'en-IN', label: 'English (India)', nativeLabel: 'English (IN)' },
  { code: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es-ES', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr-FR', label: 'French', nativeLabel: 'Français' },
  { code: 'de-DE', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'ja-JP', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ar-SA', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'pt-BR', label: 'Portuguese (BR)', nativeLabel: 'Português' },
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
  agents: { id: string; name: string; role: string; description?: string; capabilities?: string[] }[];
  members: { id: string; name: string; role: string; email?: string }[];
  projects: { id: string; name: string; status: string }[];
  tasks: { id: string; title: string; status: string; priority: string; assigneeName: string }[];
  workflows: { id: string; name: string; isActive: boolean }[];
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
    priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
    workflowName?: string;
    query?: string;
    meetingObjective?: string;
  };
  status: 'ready' | 'pending_confirmation';
}

export function getVoiceStatus() {
  const base = getProviderStatus();
  return {
    ...base,
    maxMeetingParticipants: MAX_MEETING_PARTICIPANTS,
    maxMeetingTurns: MAX_MEETING_TURNS,
    supportedLanguages: SUPPORTED_VOICE_LANGUAGES,
  };
}

function languageName(code: string): string {
  const found = SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === code);
  return found ? `${found.label} (${found.nativeLabel})` : 'English (US)';
}

function formatWorkspaceContext(ctx: VoiceWorkspaceContext): string {
  const agentsList = ctx.agents
    .slice(0, 20)
    .map((a) => `- ${a.name} | Role: ${a.role}${a.description ? ` | ${a.description.slice(0, 120)}` : ''}`)
    .join('\n');
  const membersList = ctx.members
    .slice(0, 20)
    .map((m) => `- ${m.name} | Role: ${m.role}`)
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
    .map((w) => `- ${w.name} [${w.isActive ? 'Active' : 'Paused/Draft'}]`)
    .join('\n');

  return [
    `Authorized Workspace: ${ctx.workspaceName}`,
    `Signed-in Caller: ${ctx.actorName} (Role: ${ctx.actorRole})`,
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
  ].join('\n');
}

function formatHistory(history: VoiceTranscriptTurn[]): string {
  if (!history.length) return 'None yet (start of conversation).';
  return history
    .slice(-MAX_HISTORY_TURNS)
    .map((t) => `${t.speakerName}${t.agentRole ? ` (${t.agentRole})` : ''}: ${t.text.slice(0, 700)}`)
    .join('\n');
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
    'create_project',
    'assign_task',
    'check_progress',
    'generate_report',
    'find_member',
    'start_meeting',
    'pause_workflow',
    'summarize_today',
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

  // Deterministic server-side safety check on top of model classification
  const proposalText = `${raw.label || ''} ${raw.summary || ''} ${actionType}`.toLowerCase();
  const sensitiveByText =
    /(delete|remove permanently|drop|erase|हटा|डिलीट)/.test(proposalText) ||
    /(send email|email to|whatsapp|slack|dm |message client|ईमेल भेज|संदेश भेज)/.test(proposalText) ||
    /(spend|pay|charge|purchase|buy|billing|upgrade plan|पैसे|खर्च|भुगतान)/.test(proposalText) ||
    /(publish|post live|deploy|release publicly|पब्लिश|प्रकाशित)/.test(proposalText) ||
    /(security|permission|role change|password|api key|firewall|सुरक्षा)/.test(proposalText);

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
      priority,
      workflowName: typeof p.workflowName === 'string' ? p.workflowName.slice(0, 120) : undefined,
      query: typeof p.query === 'string' ? p.query.slice(0, 160) : undefined,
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
    `ALWAYS reply in ${langLabel}. Keep replyText natural, crisp, spoken-friendly (2–5 short sentences unless a report summary is explicitly requested), and easy to read aloud via SpeechSynthesis.`,
    'You can ONLY reference facts present in the authorized workspace context below. Never invent team members, task results, external emails sent, payments completed, or published content.',
    'If the instruction is ambiguous or missing critical details (e.g., assignee, target project, scope, deadline), set needsClarification=true and provide 1–3 concise clarifyingQuestions.',
    'Never claim any action has already executed — propose structured actions in actionProposals so the application executes supported local/backend actions or asks explicit user confirmation first.',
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
                      'One of: create_project, assign_task, check_progress, generate_report, find_member, start_meeting, pause_workflow, summarize_today, external_email_or_message, delete_record, spend_money, publish_content, security_change, irreversible_action',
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
                      priority: { type: 'string' },
                      workflowName: { type: 'string' },
                      query: { type: 'string' },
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
  agent: { id: string; name: string; role: string; instructions: string; capabilities: string[] };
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
    `ALWAYS reply in ${langLabel}. Keep your response conversational, clear, concise (3–6 sentences unless asked for detail), and suitable for spoken playback.`,
    'Only reference facts provided in the authorized workspace context below. Do NOT claim to have sent external messages, modified external accounts, deployed code, or accessed private data outside this workspace.',
  ].join('\n');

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

export async function runTeamMeetingTurn(input: {
  turnKind: 'manager_intro' | 'agent_turn' | 'manager_summary';
  objective: string;
  language: string;
  turnIndex: number;
  maxTurns: number;
  participants: { id: string; name: string; role: string }[];
  activeAgent?: { id: string; name: string; role: string; instructions: string; capabilities: string[] };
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

  const effectiveMax = Math.min(MAX_MEETING_TURNS, Math.max(2, input.maxTurns || MAX_MEETING_TURNS));
  if (input.turnIndex > effectiveMax) {
    const err = new Error(`Meeting turn limit reached (${effectiveMax} turns).`) as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 429;
    err.code = 'MEETING_TURN_LIMIT';
    throw err;
  }

  const langLabel = languageName(input.language);
  const roster = input.participants.map((p) => `- ${p.name} (${p.role})`).join('\n');

  let speakerName = 'AI Team Manager';
  let speakerType: 'manager' | 'agent' = 'manager';
  let systemInstruction = '';
  let prompt = '';

  if (input.turnKind === 'manager_intro') {
    systemInstruction = [
      'You are the AI Team Manager opening a live voice team meeting inside TASKVERSE AI.',
      `Speak in ${langLabel}. Keep it concise (2–3 spoken sentences).`,
      'State the meeting objective clearly and introduce which participating agents will speak one at a time.',
    ].join('\n');
    prompt = [
      formatWorkspaceContext(input.workspaceContext),
      '',
      `Meeting Objective: "${input.objective}"`,
      'Selected Participants:',
      roster,
      '',
      'Open the meeting now.',
    ].join('\n');
  } else if (input.turnKind === 'agent_turn' && input.activeAgent) {
    speakerName = input.activeAgent.name;
    speakerType = 'agent';
    systemInstruction = [
      `You are ${input.activeAgent.name} (${input.activeAgent.role}) speaking in turn during a structured team voice meeting.`,
      input.activeAgent.instructions || `Focus strictly on your ${input.activeAgent.role} expertise.`,
      `Capabilities: ${input.activeAgent.capabilities.join(', ') || 'Role-specific analysis'}.`,
      `Speak in ${langLabel}. Give 2–4 sharp, concrete spoken sentences tailored to your role. Build on previous points without repeating them. Do NOT claim work is already completed or ask other agents to loop back to you.`,
    ].join('\n');
    prompt = [
      formatWorkspaceContext(input.workspaceContext),
      '',
      `Meeting Objective: "${input.objective}"`,
      'Meeting Transcript So Far:',
      formatHistory(input.transcript),
      '',
      `It is your turn (${input.turnIndex}/${effectiveMax}). Contribute your specific recommendation, risk check, or proposed deliverable as ${input.activeAgent.name}.`,
    ].join('\n');
  } else {
    systemInstruction = [
      'You are the AI Team Manager closing a structured team voice meeting inside TASKVERSE AI.',
      `Speak in ${langLabel}. Synthesize the actual points made by each participating agent into a concise spoken executive summary (3–5 sentences) followed by 2–4 clear recommended next steps requiring human approval where appropriate.`,
      'Do not fabricate contributions from agents who did not speak.',
    ].join('\n');
    prompt = [
      `Meeting Objective: "${input.objective}"`,
      'Full Meeting Transcript:',
      formatHistory(input.transcript),
      '',
      'Summarize the suggestions honestly and conclude the meeting.',
    ].join('\n');
  }

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId || 'system',
    workspaceId: input.workspaceId || 'ws-default',
    agentName: speakerName,
    operation: input.turnKind === 'manager_summary' ? 'voice_meeting_summary' : 'voice_meeting_turn',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 60_000),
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
