import { executeGeminiInteraction } from './aiEngine.ts';
import { SOCIAL_AI_TEAM_ROLES, SOCIAL_PLATFORM_SPECS } from './socialMediaStore.ts';
import type { SocialPlatformId } from './socialMediaStore.ts';

export interface GeneratedSocialItem {
  platform: SocialPlatformId;
  title: string;
  content: string;
  hashtags: string[];
  suggestedDay?: string;
  creativeBrief?: string;
  sourceAgentRole: string;
  contentType: 'post' | 'caption' | 'thread' | 'video_metadata' | 'pin' | 'adapted';
}

export async function generateSocialContentWithAI(input: {
  userId: string;
  workspaceId: string;
  mode: 'single_post' | 'adapt_post' | 'content_calendar' | 'video_metadata';
  topicOrSource: string;
  tone?: string;
  audience?: string;
  platforms: SocialPlatformId[];
  daysCount?: number;
  selectedRoleId?: string;
}): Promise<{ items: GeneratedSocialItem[]; modelLabel: string; usedRole: string }> {
  const platforms = input.platforms.length > 0 ? input.platforms : (['linkedin'] as SocialPlatformId[]);
  const roleDef =
    SOCIAL_AI_TEAM_ROLES.find((r) => r.id === input.selectedRoleId) ||
    (input.mode === 'content_calendar'
      ? SOCIAL_AI_TEAM_ROLES[0]
      : input.mode === 'video_metadata'
      ? SOCIAL_AI_TEAM_ROLES[4]
      : SOCIAL_AI_TEAM_ROLES[2]);

  const platformConstraints = platforms
    .map((p) => {
      const s = SOCIAL_PLATFORM_SPECS[p];
      return `- ${p} (${s.name}): max ${s.maxCharacters} chars. ${s.mediaNote}`;
    })
    .join('\n');

  const taskInstruction =
    input.mode === 'adapt_post'
      ? `Adapt the source post below into distinct platform-native versions for each requested platform.`
      : input.mode === 'content_calendar'
      ? `Create a ${Math.max(3, Math.min(14, Number(input.daysCount) || 7))}-day content calendar distributing posts across the requested platforms. Include suggestedDay like "Day 1", "Day 2", etc.`
      : input.mode === 'video_metadata'
      ? `Prepare SEO-ready video title, compelling description, short opening hook, and relevant hashtags/tags for each requested platform.`
      : `Create one polished, ready-for-review post/caption tailored for each requested platform.`;

  const resp = await executeGeminiInteraction({
    userId: input.userId,
    workspaceId: input.workspaceId,
    agentName: roleDef.name,
    operation: 'agent_execution',
    timeoutMs: 50_000,
    systemInstruction: [
      `You are the ${roleDef.role} inside the TASKVERSE AI Social Media Command Center.`,
      roleDef.instructions,
      'Always produce factual, honest copy with zero invented statistics, fake testimonials, or claims that a post was already published.',
      'Return valid JSON matching the requested schema.',
    ].join('\n'),
    input: [
      taskInstruction,
      `Tone: ${input.tone || 'Professional, clear, and engaging'}`,
      `Target Audience: ${input.audience || 'Founders, operators, and modern teams'}`,
      `Platforms & Rules:\n${platformConstraints}`,
      '',
      `Brief / Source Post:\n${input.topicOrSource.slice(0, 3500)}`,
    ].join('\n'),
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                platform: { type: 'string', enum: platforms },
                title: { type: 'string' },
                content: { type: 'string' },
                hashtags: { type: 'array', items: { type: 'string' } },
                suggestedDay: { type: 'string' },
                creativeBrief: { type: 'string' },
              },
              required: ['platform', 'title', 'content', 'hashtags'],
            },
          },
        },
        required: ['items'],
      },
    },
    label: `Social AI (${input.mode})`,
  });

  const cleaned = resp.outputText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  let parsed: { items?: Record<string, unknown>[] };
  try {
    parsed = JSON.parse(cleaned) as { items?: Record<string, unknown>[] };
  } catch {
    throw new Error('AI provider returned malformed social content output. Please try again.');
  }
  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  if (rawItems.length === 0) {
    throw new Error('AI Engine returned no content items. Try refining your topic or brief.');
  }

  const contentType: GeneratedSocialItem['contentType'] =
    input.mode === 'adapt_post'
      ? 'adapted'
      : input.mode === 'video_metadata'
      ? 'video_metadata'
      : input.mode === 'single_post'
      ? 'caption'
      : 'post';

  const items: GeneratedSocialItem[] = rawItems.map((it) => {
    const pCandidate = String(it.platform || platforms[0]) as SocialPlatformId;
    const p: SocialPlatformId = platforms.includes(pCandidate) ? pCandidate : platforms[0];
    const maxLen = SOCIAL_PLATFORM_SPECS[p].maxCharacters;
    return {
      platform: p,
      title: String(it.title || '').slice(0, 180),
      content: String(it.content || '').slice(0, maxLen),
      hashtags: Array.isArray(it.hashtags)
        ? it.hashtags.map((h) => String(h).replace(/^#*/, '').trim()).filter(Boolean).slice(0, 18)
        : [],
      suggestedDay: typeof it.suggestedDay === 'string' ? it.suggestedDay.slice(0, 40) : undefined,
      creativeBrief: typeof it.creativeBrief === 'string' ? it.creativeBrief.slice(0, 400) : undefined,
      sourceAgentRole: roleDef.role,
      contentType,
    };
  });

  return {
    items,
    modelLabel: resp.model || 'gemini',
    usedRole: roleDef.role,
  };
}
