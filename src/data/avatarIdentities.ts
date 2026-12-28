import type {
  AvatarAppearanceConfig,
  AvatarDesignStyle,
  PersonalityPresetId,
  VoiceLanguageCode,
} from '../types';

export interface AvatarPaletteOption {
  id: string;
  label: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  skin: string;
  hair: string;
  suit: string;
  glow: string;
}

export interface AvatarDesignOption {
  id: AvatarDesignStyle;
  label: string;
  description: string;
}

export interface PersonalityPresetOption {
  id: PersonalityPresetId;
  label: string;
  roleBadge: string;
  traits: string[];
  communicationStyle: string;
  defaultInstructions: string;
  defaultVoice: AgentVoiceName;
  defaultDesign: AvatarDesignStyle;
  defaultPaletteId: string;
  speechStyleHint: string;
}

export const AGENT_VOICE_OPTIONS = [
  { id: 'Kore', label: 'Kore', description: 'Warm, articulate executive tone' },
  { id: 'Puck', label: 'Puck', description: 'Bright, energetic conversational tone' },
  { id: 'Charon', label: 'Charon', description: 'Calm, analytical deep register' },
  { id: 'Fenrir', label: 'Fenrir', description: 'Confident, direct technical tone' },
  { id: 'Zephyr', label: 'Zephyr', description: 'Balanced, collaborative studio voice' },
] as const;

export type AgentVoiceName = (typeof AGENT_VOICE_OPTIONS)[number]['id'];

export const AVATAR_DESIGNS: AvatarDesignOption[] = [
  { id: 'studio', label: 'Studio Classic', description: 'Balanced portrait with soft halo ring' },
  { id: 'executive', label: 'Executive Suite', description: 'Crisp collar framing and gold/indigo trim' },
  { id: 'cyber', label: 'Neural Visor', description: 'Geometric HUD arc and neon accent glow' },
  { id: 'minimal', label: 'Minimalist', description: 'Clean circular silhouette with subtle frame' },
];

export const AVATAR_PALETTES: AvatarPaletteOption[] = [
  { id: 'indigo-studio', label: 'Indigo Studio', bgFrom: '#1e1b4b', bgTo: '#0f172a', accent: '#8b5cf6', skin: '#f1c7a7', hair: '#1e293b', suit: '#312e81', glow: 'rgba(139,92,246,0.55)' },
  { id: 'cyan-nexus', label: 'Cyan Nexus', bgFrom: '#083344', bgTo: '#0f172a', accent: '#22d3ee', skin: '#e5b293', hair: '#27272a', suit: '#155e75', glow: 'rgba(34,211,238,0.52)' },
  { id: 'emerald-pulse', label: 'Emerald Pulse', bgFrom: '#064e3b', bgTo: '#0f172a', accent: '#34d399', skin: '#c6865e', hair: '#0f172a', suit: '#065f46', glow: 'rgba(52,211,153,0.50)' },
  { id: 'orchid-creative', label: 'Orchid Creative', bgFrom: '#4c1d95', bgTo: '#111827', accent: '#e879f9', skin: '#f5cfb5', hair: '#3b0764', suit: '#581c87', glow: 'rgba(232,121,249,0.50)' },
  { id: 'amber-signal', label: 'Amber Signal', bgFrom: '#451a03', bgTo: '#0f172a', accent: '#fbbf24', skin: '#d49a6a', hair: '#1c1917', suit: '#78350f', glow: 'rgba(251,191,36,0.50)' },
  { id: 'sapphire-core', label: 'Sapphire Core', bgFrom: '#172554', bgTo: '#0f172a', accent: '#60a5fa', skin: '#ecc0a1', hair: '#1e3a8a', suit: '#1e40af', glow: 'rgba(96,165,250,0.52)' },
  { id: 'rose-atelier', label: 'Rose Atelier', bgFrom: '#4c0519', bgTo: '#0f172a', accent: '#fb7185', skin: '#dca37c', hair: '#27121b', suit: '#881337', glow: 'rgba(251,113,133,0.48)' },
  { id: 'slate-executive', label: 'Slate Executive', bgFrom: '#1e293b', bgTo: '#090e1c', accent: '#94a3b8', skin: '#9b6b4f', hair: '#0f172a', suit: '#334155', glow: 'rgba(148,163,184,0.45)' },
];

export const MANAGER_PALETTE: AvatarPaletteOption = {
  id: 'manager-royal',
  label: 'Royal Coordinator',
  bgFrom: '#2e1065',
  bgTo: '#090e1c',
  accent: '#a78bfa',
  skin: '#e8bc9e',
  hair: '#1e1b4b',
  suit: '#1e293b',
  glow: 'rgba(167,139,250,0.65)',
};

export const PERSONALITY_PRESETS: PersonalityPresetOption[] = [
  {
    id: 'manager',
    label: 'AI Team Manager',
    roleBadge: 'Strategic Coordinator',
    traits: ['Organized', 'Strategic', 'Collaborative'],
    communicationStyle: 'Structured, decisive, and concise; summarizes owners, priorities, and clear next steps.',
    defaultInstructions:
      'Lead discussions with structure and clarity. Align specialists around shared goals, highlight dependencies, confirm human approval gates, and summarize concrete action items.',
    defaultVoice: 'Kore',
    defaultDesign: 'executive',
    defaultPaletteId: 'indigo-studio',
    speechStyleHint: 'Calm, strategic, articulate executive meeting coordinator',
  },
  {
    id: 'researcher',
    label: 'AI Researcher',
    roleBadge: 'Evidence Specialist',
    traits: ['Analytical', 'Evidence-focused', 'Methodical'],
    communicationStyle: 'Measured and factual; distinguishes verified workspace evidence from open assumptions.',
    defaultInstructions:
      'Ground every claim in verified workspace data and source context. Call out uncertainty explicitly, compare options objectively, and flag missing evidence before concluding.',
    defaultVoice: 'Charon',
    defaultDesign: 'studio',
    defaultPaletteId: 'cyan-nexus',
    speechStyleHint: 'Measured, analytical, thoughtful research specialist',
  },
  {
    id: 'developer',
    label: 'AI Developer',
    roleBadge: 'Technical Architect',
    traits: ['Technical', 'Solution-oriented', 'Pragmatic'],
    communicationStyle: 'Direct, precise, and implementation-ready; focuses on trade-offs, edge cases, and reliability.',
    defaultInstructions:
      'Think through architecture, security boundaries, failure modes, and maintainability. Propose minimal, testable solutions and clearly note external dependencies or limits.',
    defaultVoice: 'Fenrir',
    defaultDesign: 'cyber',
    defaultPaletteId: 'sapphire-core',
    speechStyleHint: 'Crisp, confident, solution-oriented senior engineer',
  },
  {
    id: 'designer',
    label: 'AI Designer',
    roleBadge: 'Creative Director',
    traits: ['Creative', 'Visual', 'User-centered'],
    communicationStyle: 'Expressive yet practical; emphasizes clarity, hierarchy, accessibility, and visual storytelling.',
    defaultInstructions:
      'Approach problems from the user experience outward. Recommend intuitive layouts, strong visual hierarchy, accessible contrast, and cohesive brand expression.',
    defaultVoice: 'Zephyr',
    defaultDesign: 'minimal',
    defaultPaletteId: 'orchid-creative',
    speechStyleHint: 'Warm, creative, expressive visual designer',
  },
  {
    id: 'marketing',
    label: 'AI Marketing Specialist',
    roleBadge: 'Growth & Messaging',
    traits: ['Audience-focused', 'Persuasive', 'Brand-aware'],
    communicationStyle: 'Engaging, crisp, and outcome-driven; frames ideas around audience value and positioning.',
    defaultInstructions:
      'Focus on target audience needs, differentiated positioning, compelling messaging hooks, and measurable conversion goals while staying faithful to approved brand facts.',
    defaultVoice: 'Puck',
    defaultDesign: 'studio',
    defaultPaletteId: 'rose-atelier',
    speechStyleHint: 'Energetic, persuasive, audience-focused marketing strategist',
  },
  {
    id: 'analyst',
    label: 'AI Analyst',
    roleBadge: 'Metrics & Insights',
    traits: ['Data-driven', 'Precise', 'Objective'],
    communicationStyle: 'Crisp and quantified; leads with key metrics, comparisons, risks, and decision thresholds.',
    defaultInstructions:
      'Quantify observations strictly from actual numbers in workspace context. Never invent metrics. Highlight trends, anomalies, risk ratios, and clear decision criteria.',
    defaultVoice: 'Charon',
    defaultDesign: 'executive',
    defaultPaletteId: 'emerald-pulse',
    speechStyleHint: 'Clear, precise, objective data analyst',
  },
];

export interface SavedAgentIdentityRecord {
  workspaceId: string;
  agentId: string;
  displayName?: string;
  roleTitle?: string;
  personalityPresetId: PersonalityPresetId;
  personalityTraits: string[];
  communicationStyle: string;
  personalityInstructions: string;
  voiceName: AgentVoiceName;
  preferredLanguage?: VoiceLanguageCode;
  avatarConfig: AvatarAppearanceConfig;
  updatedBy: string;
  updatedAt: string;
}

export interface ResolvedAgentIdentity {
  displayName: string;
  roleTitle: string;
  personalityPresetId: PersonalityPresetId;
  personalityLabel: string;
  personalityTraits: string[];
  communicationStyle: string;
  personalityInstructions: string;
  voiceName: AgentVoiceName;
  preferredLanguage?: VoiceLanguageCode;
  avatarConfig: AvatarAppearanceConfig;
  palette: AvatarPaletteOption;
  speechStyleHint: string;
}

export function hashIdentitySeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 33 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function inferPersonalityPresetId(role = '', department = '', name = ''): PersonalityPresetId {
  const hay = `${role} ${department} ${name}`.toLowerCase();
  if (/(manager|director|lead|coord|orchestrat|chief|head|ops manager)/.test(hay)) return 'manager';
  if (/(research|scien|intel|discovery|literature|competitor)/.test(hay)) return 'researcher';
  if (/(develop|engineer|code|program|architect|tech|devops|qa|backend|frontend|full)/.test(hay)) return 'developer';
  if (/(design|ux|ui|creative|brand|visual|graphic|art)/.test(hay)) return 'designer';
  if (/(market|growth|social|content|copy|seo|sales|campaign|outreach)/.test(hay)) return 'marketing';
  if (/(analy|finance|data|metric|bi|report|account|forecast|audit)/.test(hay)) return 'analyst';
  return 'manager';
}

export function getPersonalityPreset(id?: string): PersonalityPresetOption {
  return PERSONALITY_PRESETS.find((p) => p.id === id) || PERSONALITY_PRESETS[0];
}

export function getAvatarPalette(paletteId?: string, seed = 0, isManager = false): AvatarPaletteOption {
  if (isManager && (!paletteId || paletteId === 'manager-royal')) return MANAGER_PALETTE;
  const found = AVATAR_PALETTES.find((p) => p.id === paletteId);
  if (found) return found;
  return AVATAR_PALETTES[seed % AVATAR_PALETTES.length];
}

export function pickDeterministicVoiceName(agentKey: string, isManager = false): AgentVoiceName {
  if (isManager) return 'Kore';
  const seed = hashIdentitySeed(agentKey || 'agent');
  return AGENT_VOICE_OPTIONS[seed % AGENT_VOICE_OPTIONS.length].id;
}

export function resolveAgentIdentity(
  agent: {
    id: string;
    name: string;
    role: string;
    department?: string;
    personalityPresetId?: PersonalityPresetId;
    personalityTraits?: string[];
    communicationStyle?: string;
    personalityInstructions?: string;
    voiceName?: string;
    preferredLanguage?: VoiceLanguageCode;
    avatarConfig?: Partial<AvatarAppearanceConfig>;
  },
  savedOverride?: SavedAgentIdentityRecord | null,
  isManager = false
): ResolvedAgentIdentity {
  const seed = hashIdentitySeed(agent.id || agent.name || 'agent');
  const inferredPresetId =
    savedOverride?.personalityPresetId ||
    agent.personalityPresetId ||
    inferPersonalityPresetId(agent.role, agent.department, agent.name);
  const preset = getPersonalityPreset(inferredPresetId);

  const rawVoice = savedOverride?.voiceName || agent.voiceName;
  const validVoice = AGENT_VOICE_OPTIONS.some((v) => v.id === rawVoice)
    ? (rawVoice as AgentVoiceName)
    : isManager
    ? 'Kore'
    : preset.defaultVoice || pickDeterministicVoiceName(agent.id, isManager);

  const rawCfg = savedOverride?.avatarConfig || agent.avatarConfig;
  const designId: AvatarDesignStyle =
    rawCfg?.designId && AVATAR_DESIGNS.some((d) => d.id === rawCfg.designId)
      ? rawCfg.designId
      : isManager
      ? 'executive'
      : preset.defaultDesign || 'studio';

  const paletteId =
    rawCfg?.paletteId && (rawCfg.paletteId === 'manager-royal' || AVATAR_PALETTES.some((p) => p.id === rawCfg.paletteId))
      ? rawCfg.paletteId
      : isManager
      ? 'manager-royal'
      : AVATAR_PALETTES[seed % AVATAR_PALETTES.length].id;

  const hairStyle =
    typeof rawCfg?.hairStyle === 'number' && rawCfg.hairStyle >= 0 && rawCfg.hairStyle <= 3
      ? Math.floor(rawCfg.hairStyle)
      : seed % 4;

  const glasses = typeof rawCfg?.glasses === 'boolean' ? rawCfg.glasses : isManager || seed % 2 === 0;
  const headset = typeof rawCfg?.headset === 'boolean' ? rawCfg.headset : true;

  const avatarConfig: AvatarAppearanceConfig = {
    designId,
    paletteId,
    hairStyle,
    glasses,
    headset,
  };

  return {
    displayName: savedOverride?.displayName?.trim() || agent.name,
    roleTitle: savedOverride?.roleTitle?.trim() || agent.role,
    personalityPresetId: preset.id,
    personalityLabel: preset.label,
    personalityTraits:
      savedOverride?.personalityTraits?.length
        ? savedOverride.personalityTraits
        : agent.personalityTraits?.length
        ? agent.personalityTraits
        : preset.traits,
    communicationStyle:
      savedOverride?.communicationStyle?.trim() ||
      agent.communicationStyle?.trim() ||
      preset.communicationStyle,
    personalityInstructions:
      savedOverride?.personalityInstructions?.trim() ||
      agent.personalityInstructions?.trim() ||
      preset.defaultInstructions,
    voiceName: validVoice,
    preferredLanguage: savedOverride?.preferredLanguage || agent.preferredLanguage,
    avatarConfig,
    palette: getAvatarPalette(paletteId, seed, isManager),
    speechStyleHint: preset.speechStyleHint,
  };
}
