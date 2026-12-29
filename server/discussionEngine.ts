import crypto from 'crypto';
import { executeGeminiInteraction, REQUEST_TIMEOUT_MS } from './aiEngine.ts';
import type {
  DiscussionActionItemRecord,
  DiscussionConclusionRecord,
  DiscussionMessageRecord,
  DiscussionMode,
  DiscussionParticipantRecord,
} from './discussionStore.ts';

export const DISCUSSION_MODE_LABELS: Record<DiscussionMode, string> = {
  team_discussion: 'Team Discussion',
  brainstorming: 'Brainstorming',
  debate: 'Debate Mode',
  problem_solving: 'Problem Solving',
  decision_meeting: 'Decision Meeting',
  review_mode: 'Review Mode',
};

const MODE_DIRECTIVES: Record<DiscussionMode, string> = {
  team_discussion:
    'Collaborate constructively. Build on prior agents’ ideas, share your professional view grounded in your role, and ask one sharp question to a teammate when useful.',
  brainstorming:
    'Generate genuinely distinct, creative solutions from your domain angle. Do NOT repeat ideas already suggested; combine or twist prior ideas into bolder options.',
  debate:
    'Argue your assigned side rigorously and respectfully. In Round 2+, directly challenge a previous agent’s argument with a specific counterargument, OR explicitly state if strong reasoning persuaded you to revise part of your position.',
  problem_solving:
    'Diagnose root causes, stress-test proposed solutions for execution risks or blind spots, and refine a concrete practical fix.',
  decision_meeting:
    'Compare the options proposed so far using explicit criteria (cost, speed, risk, impact) and push clearly toward the strongest recommendation.',
  review_mode:
    'Critically review prior agents’ work and proposals. Point out specific weaknesses, unsupported assumptions, edge cases, and concrete improvements.',
};

function languageDirective(language: string): string {
  if (language === 'hinglish') {
    return 'Respond in natural Roman-script Hinglish (conversational mix of Hindi + English startup/business terms).';
  }
  if (language === 'hi-IN') {
    return 'Respond in natural Hindi (हिन्दी).';
  }
  return `Respond clearly in ${language || 'English'}.`;
}

function parseJsonSafe(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const s = cleaned.indexOf('{');
    const e = cleaned.lastIndexOf('}');
    if (s >= 0 && e > s) {
      try {
        const parsed = JSON.parse(cleaned.slice(s, e + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function formatTranscriptForContext(messages: DiscussionMessageRecord[]): string {
  const successful = messages.filter((m) => !m.failed && m.text.trim().length > 0);
  if (successful.length === 0) return '(No prior arguments yet — you are opening the discussion.)';
  const windowSize = 6;
  const recent = successful.slice(-windowSize);
  const older = successful.slice(0, Math.max(0, successful.length - windowSize));

  const recentText = recent
    .map((m) => {
      const target = m.respondingToAgentName ? ` → responding to ${m.respondingToAgentName}` : '';
      const stance = m.stance ? ` [${m.stance}]` : '';
      return `Round ${m.round} | ${m.agentName} (${m.agentRole})${stance}${target}:\n${m.text.slice(0, 500)}`;
    })
    .join('\n\n');

  if (older.length === 0) return recentText;

  const olderDigest = older
    .slice(-12)
    .map((m) => {
      const stance = m.stance ? ` [${m.stance}]` : '';
      const clip = m.text.replace(/\s+/g, ' ').trim().slice(0, 100);
      return `- R${m.round} ${m.agentName}${stance}: ${clip}${m.text.length > 100 ? '…' : ''}`;
    })
    .join('\n');

  return `Earlier Rounds Digest (${older.length} message${older.length === 1 ? '' : 's'}):\n${olderDigest}\n\nLatest Arguments:\n${recentText}`;
}

export async function planDiscussionPerspectives(input: {
  topic: string;
  mode: DiscussionMode;
  language: string;
  participants: DiscussionParticipantRecord[];
  userId: string;
  workspaceId: string;
  requestId?: string;
}): Promise<{
  participants: DiscussionParticipantRecord[];
  openingFrame: string;
  model: string;
  latencyMs: number;
}> {
  const modeLabel = DISCUSSION_MODE_LABELS[input.mode];
  const roster = input.participants
    .map(
      (p) =>
        `- id: "${p.id}" | Name: ${p.name} | Role: ${p.role} | Skills: ${(p.capabilities || []).slice(0, 5).join(', ') || 'General'}`
    )
    .join('\n');

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId,
    workspaceId: input.workspaceId,
    agentName: 'AI Team Manager',
    operation: 'voice_meeting_turn',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 50_000),
    maxOutputTokens: 420,
    cacheTtlMs: 30_000,
    systemInstruction: [
      `You are the AI Team Manager setting up a structured ${modeLabel}.`,
      languageDirective(input.language),
      'Assign each participating AI agent a distinct, non-overlapping perspective or stance suited to their real role and skills.',
      input.mode === 'debate'
        ? 'CRITICAL FOR DEBATE MODE: Ensure opposing/contrasting stances (e.g., Pro/Optimist, Skeptic/Critic, Pragmatic/Balanced) so the debate has genuine tension and never repeats the same opinion.'
        : 'Ensure each agent examines a distinct angle relevant to the topic.',
      'Do NOT invent citations, statistics, or external studies.',
      'Return STRICT valid JSON only: {"openingFrame":"1-2 crisp sentences framing the discussion","assignments":[{"id":"agentId","stanceLabel":"2-4 word label","perspective":"1 sentence angle this agent must focus on"}]}',
    ].join('\n'),
    input: [`Mode: ${modeLabel}`, `Topic: "${input.topic}"`, 'Team Members:', roster].join('\n'),
    label: `Plan ${modeLabel} perspectives`,
  });

  const parsed = parseJsonSafe(response.outputText);
  const rawAssignments = Array.isArray(parsed?.assignments) ? parsed.assignments : [];

  const defaultDebateStances = [
    { label: 'Strong Advocate', desc: 'Argues the strongest case in favor with practical upside.' },
    { label: 'Critical Skeptic', desc: 'Challenges weak assumptions, hidden risks, and downsides.' },
    { label: 'Pragmatic Realist', desc: 'Balances trade-offs and tests real-world feasibility.' },
    { label: 'Systems Thinker', desc: 'Focuses on long-term second-order consequences.' },
    { label: 'Execution Lead', desc: 'Evaluates what is actually actionable in the next 90 days.' },
    { label: 'Customer Voice', desc: 'Represents end-user needs, trust, and adoption barriers.' },
  ];

  const mapped = input.participants.map((p, idx) => {
    const found = rawAssignments.find(
      (a) =>
        a &&
        typeof a === 'object' &&
        String((a as Record<string, unknown>).id || '') === p.id
    ) as Record<string, unknown> | undefined;
    const fallback = defaultDebateStances[idx % defaultDebateStances.length];
    return {
      ...p,
      stanceLabel: String(
        found?.stanceLabel ||
          (input.mode === 'debate' ? fallback.label : p.role)
      )
        .trim()
        .slice(0, 60),
      perspective: String(
        found?.perspective ||
          (input.mode === 'debate'
            ? fallback.desc
            : `Contribute from your ${p.role} perspective without repeating teammates.`)
      )
        .trim()
        .slice(0, 320),
    };
  });

  return {
    participants: mapped,
    openingFrame: String(
      parsed?.openingFrame ||
        `We are starting a structured ${modeLabel} on "${input.topic}". Each agent will speak from a distinct perspective and build on or challenge prior points.`
    )
      .trim()
      .slice(0, 600),
    model: response.model,
    latencyMs: response.latencyMs,
  };
}

export async function runAgentDiscussionTurn(input: {
  topic: string;
  mode: DiscussionMode;
  language: string;
  round: number;
  maxRounds: number;
  agent: DiscussionParticipantRecord;
  previousMessages: DiscussionMessageRecord[];
  respondingToAgentName?: string;
  userId: string;
  workspaceId: string;
  requestId?: string;
}): Promise<DiscussionMessageRecord> {
  const modeLabel = DISCUSSION_MODE_LABELS[input.mode];
  const priorContext = formatTranscriptForContext(input.previousMessages);
  const hasPriorAgentTurn = input.previousMessages.some((m) => m.speakerType === 'agent' && !m.failed);

  const kind: DiscussionMessageRecord['messageKind'] = !hasPriorAgentTurn
    ? 'opening'
    : input.mode === 'debate' || input.mode === 'review_mode'
    ? 'challenge'
    : 'response';

  const systemInstruction = [
    `You are ${input.agent.name} (${input.agent.role}) participating in a real sequential multi-agent ${modeLabel} inside TASKVERSE AI.`,
    input.agent.instructions
      ? `Your existing role instructions (style/domain guidance only): ${input.agent.instructions.slice(0, 650)}`
      : '',
    input.agent.capabilities?.length
      ? `Your skills: ${input.agent.capabilities.slice(0, 8).join(', ')}`
      : '',
    input.agent.stanceLabel ? `Assigned perspective/stance: ${input.agent.stanceLabel}` : '',
    input.agent.perspective ? `Focus angle: ${input.agent.perspective}` : '',
    `Mode rule: ${MODE_DIRECTIVES[input.mode]}`,
    languageDirective(input.language),
    'CONVERSATION RULES:',
    '- Read the previous agents’ messages carefully and directly reference at least one teammate by name when prior messages exist.',
    '- Do NOT repeat points already made; advance the discussion with new reasoning, a counterargument, a refinement, or a pointed question.',
    '- If another agent made a strong point that shifts your view, explicitly say so and refine your stance.',
    '- Never invent citations, studies, or fake statistics. Clearly label assumptions as assumptions.',
    '- Keep your turn focused and punchy: 3–5 concise sentences (max ~110 words).',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = [
    `Discussion Mode: ${modeLabel}`,
    `Round: ${input.round} of ${input.maxRounds}`,
    `Topic: "${input.topic}"`,
    input.respondingToAgentName
      ? `Directly respond to / engage with: ${input.respondingToAgentName}`
      : '',
    '',
    'Prior Discussion Context:',
    priorContext,
    '',
    `Deliver your Round ${input.round} contribution as ${input.agent.name}.`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId,
    workspaceId: input.workspaceId,
    agentName: input.agent.name,
    operation: 'voice_meeting_turn',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 55_000),
    maxOutputTokens: 340,
    systemInstruction,
    input: prompt,
    label: `${modeLabel} R${input.round}: ${input.agent.name}`,
  });

  return {
    id: `dm-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
    round: input.round,
    speakerType: 'agent',
    agentId: input.agent.id,
    agentName: input.agent.name,
    agentRole: input.agent.role,
    respondingToAgentName: input.respondingToAgentName,
    stance: input.agent.stanceLabel,
    messageKind: kind,
    text: response.outputText.trim().slice(0, 2200),
    model: response.model,
    latencyMs: response.latencyMs,
    timestamp: new Date().toISOString(),
  };
}

export async function runManagerModerationTurn(input: {
  topic: string;
  mode: DiscussionMode;
  language: string;
  round: number;
  maxRounds: number;
  participants: DiscussionParticipantRecord[];
  messages: DiscussionMessageRecord[];
  userId: string;
  workspaceId: string;
  requestId?: string;
}): Promise<DiscussionMessageRecord> {
  const modeLabel = DISCUSSION_MODE_LABELS[input.mode];
  const spokenIds = new Set(
    input.messages.filter((m) => m.speakerType === 'agent' && !m.failed).map((m) => m.agentId)
  );
  const quietAgents = input.participants.filter((p) => !spokenIds.has(p.id)).map((p) => p.name);

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId,
    workspaceId: input.workspaceId,
    agentName: 'AI Team Manager',
    operation: 'voice_meeting_turn',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 50_000),
    maxOutputTokens: 260,
    systemInstruction: [
      `You are the AI Team Manager moderating Round ${input.round}/${input.maxRounds} of a ${modeLabel}.`,
      languageDirective(input.language),
      'Keep the discussion sharply on-topic. Briefly note what has converged, flag any unsupported claim or assumption (without inventing citations), prevent repetition, and frame ONE pointed follow-up prompt for the next round.',
      quietAgents.length > 0
        ? `Invite quiet agent(s) to contribute if relevant: ${quietAgents.join(', ')}.`
        : '',
      'Be crisp: 2–4 sentences.',
    ]
      .filter(Boolean)
      .join('\n'),
    input: [
      `Topic: "${input.topic}"`,
      '',
      'Discussion So Far:',
      formatTranscriptForContext(input.messages),
    ].join('\n'),
    label: `Manager moderation R${input.round}`,
  });

  return {
    id: `dm-${Date.now()}-mgr-mod`,
    round: input.round,
    speakerType: 'manager',
    agentName: 'AI Team Manager',
    agentRole: 'Moderator',
    messageKind: 'moderation',
    text: response.outputText.trim().slice(0, 1800),
    model: response.model,
    latencyMs: response.latencyMs,
    timestamp: new Date().toISOString(),
  };
}

export async function runManagerConclusion(input: {
  topic: string;
  mode: DiscussionMode;
  language: string;
  participants: DiscussionParticipantRecord[];
  messages: DiscussionMessageRecord[];
  userId: string;
  workspaceId: string;
  requestId?: string;
}): Promise<{
  conclusion: DiscussionConclusionRecord;
  managerMessage: DiscussionMessageRecord;
}> {
  const modeLabel = DISCUSSION_MODE_LABELS[input.mode];
  const validCount = input.messages.filter((m) => m.speakerType === 'agent' && !m.failed).length;
  const failedAgents = input.messages
    .filter((m) => m.failed)
    .map((m) => m.agentName);

  const response = await executeGeminiInteraction({
    requestId: input.requestId,
    userId: input.userId,
    workspaceId: input.workspaceId,
    agentName: 'AI Team Manager',
    operation: 'voice_meeting_summary',
    timeoutMs: Math.max(REQUEST_TIMEOUT_MS, 60_000),
    maxOutputTokens: 750,
    systemInstruction: [
      `You are the AI Team Manager delivering the final balanced synthesis of a ${modeLabel}.`,
      languageDirective(input.language),
      'Base your conclusion strictly on the actual successful agent messages provided. Never claim a failed agent participated. Never invent citations or present opinions as verified facts.',
      'Return STRICT valid JSON only matching this schema:',
      '{"summary":"3-4 sentence balanced synthesis","agreements":["..."],"disagreements":["..."],"factsVsAssumptions":"Clearly distinguish grounded observations, opinions, and untested assumptions","recommendedDecision":"1-2 sentence concrete recommendation","actionItems":[{"title":"...","description":"...","assigneeRole":"...","priority":"High"}]}',
    ].join('\n'),
    input: [
      `Topic: "${input.topic}"`,
      `Successful agent turns: ${validCount}`,
      failedAgents.length > 0 ? `Failed turns (did NOT participate): ${failedAgents.join(', ')}` : '',
      'Participating Roles:',
      input.participants.map((p) => `- ${p.name} (${p.role})`).join('\n'),
      '',
      'Actual Discussion Transcript:',
      formatTranscriptForContext(input.messages),
    ]
      .filter(Boolean)
      .join('\n'),
    label: `Manager final conclusion (${modeLabel})`,
  });

  const parsed = parseJsonSafe(response.outputText);
  const now = new Date().toISOString();

  const actionItems: DiscussionActionItemRecord[] = Array.isArray(parsed?.actionItems)
    ? parsed.actionItems
        .slice(0, 5)
        .map((it) => {
          const obj = it && typeof it === 'object' ? (it as Record<string, unknown>) : {};
          const pr = String(obj.priority || 'Medium');
          const priority: 'Low' | 'Medium' | 'High' | 'Urgent' =
            pr === 'Low' || pr === 'Medium' || pr === 'High' || pr === 'Urgent' ? pr : 'Medium';
          return {
            id: `dact-${crypto.randomUUID().slice(0, 6)}`,
            title: String(obj.title || '').trim().slice(0, 140),
            description: String(obj.description || '').trim().slice(0, 420),
            assigneeRole: String(obj.assigneeRole || '').trim().slice(0, 80) || undefined,
            priority,
            createdInWorkspace: false,
          };
        })
        .filter((it) => it.title.length >= 3)
    : [];

  const conclusion: DiscussionConclusionRecord = {
    summary: String(parsed?.summary || response.outputText.slice(0, 800))
      .trim()
      .slice(0, 2000),
    agreements: Array.isArray(parsed?.agreements)
      ? parsed.agreements.slice(0, 6).map((s) => String(s).trim().slice(0, 300)).filter(Boolean)
      : [],
    disagreements: Array.isArray(parsed?.disagreements)
      ? parsed.disagreements.slice(0, 6).map((s) => String(s).trim().slice(0, 300)).filter(Boolean)
      : [],
    factsVsAssumptions: String(
      parsed?.factsVsAssumptions ||
        'All points in this discussion represent AI agent reasoning and perspectives, not externally verified statistics.'
    )
      .trim()
      .slice(0, 1100),
    recommendedDecision: String(parsed?.recommendedDecision || '').trim().slice(0, 800),
    actionItems,
    generatedAt: now,
  };

  const managerMessage: DiscussionMessageRecord = {
    id: `dm-${Date.now()}-mgr-final`,
    round: Math.max(1, ...input.messages.map((m) => m.round), 1),
    speakerType: 'manager',
    agentName: 'AI Team Manager',
    agentRole: 'Final Conclusion',
    messageKind: 'conclusion',
    text: conclusion.summary,
    model: response.model,
    latencyMs: response.latencyMs,
    timestamp: now,
  };

  return { conclusion, managerMessage };
}
