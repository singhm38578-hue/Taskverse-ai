import fs from 'node:fs';
import path from 'node:path';

export type ServerPersonalityPresetId =
  | 'manager'
  | 'researcher'
  | 'developer'
  | 'designer'
  | 'marketing'
  | 'analyst';

export type ServerAvatarDesignStyle = 'studio' | 'executive' | 'cyber' | 'minimal';

export type ServerVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface ServerAvatarConfig {
  designId: ServerAvatarDesignStyle;
  paletteId: string;
  hairStyle: number;
  glasses: boolean;
  headset: boolean;
}

export interface StoredAgentIdentity {
  workspaceId: string;
  agentId: string;
  displayName?: string;
  roleTitle?: string;
  personalityPresetId: ServerPersonalityPresetId;
  personalityTraits: string[];
  communicationStyle: string;
  personalityInstructions: string;
  voiceName: ServerVoiceName;
  preferredLanguage?: string;
  avatarConfig: ServerAvatarConfig;
  updatedBy: string;
  updatedAt: string;
}

interface IdentityStoreShape {
  identities: StoredAgentIdentity[];
}

const VALID_PRESETS = new Set<ServerPersonalityPresetId>([
  'manager',
  'researcher',
  'developer',
  'designer',
  'marketing',
  'analyst',
]);
const VALID_DESIGNS = new Set<ServerAvatarDesignStyle>(['studio', 'executive', 'cyber', 'minimal']);
const VALID_VOICES = new Set<ServerVoiceName>(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const VALID_PALETTES = new Set<string>([
  'indigo-studio',
  'cyan-nexus',
  'emerald-pulse',
  'orchid-creative',
  'amber-signal',
  'sapphire-core',
  'rose-atelier',
  'slate-executive',
  'manager-royal',
]);
const VALID_LANGUAGES = new Set<string>([
  'en-US',
  'en-IN',
  'hi-IN',
  'hinglish',
  'es-ES',
  'fr-FR',
  'de-DE',
  'ja-JP',
  'ar-SA',
  'pt-BR',
]);

const MAX_IDENTITIES = 1000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'agent-identities.json');

let storeCache: IdentityStoreShape | null = null;

function ensureLoaded(): IdentityStoreShape {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<IdentityStoreShape>;
      if (Array.isArray(parsed.identities)) {
        storeCache = { identities: parsed.identities };
        return storeCache;
      }
    }
  } catch {
    // Fallback to clean store if file cannot be read
  }
  storeCache = { identities: [] };
  return storeCache;
}

function persistStore(): void {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(storeCache, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal in read-only environments
  }
}

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen) : '';
}

export function listWorkspaceAgentIdentities(workspaceId: string): StoredAgentIdentity[] {
  const ws = cleanStr(workspaceId, 80);
  if (!ws) return [];
  return ensureLoaded().identities.filter((item) => item.workspaceId === ws);
}

export function getAgentIdentity(workspaceId: string, agentId: string): StoredAgentIdentity | null {
  const ws = cleanStr(workspaceId, 80);
  const ag = cleanStr(agentId, 80);
  if (!ws || !ag) return null;
  return ensureLoaded().identities.find((item) => item.workspaceId === ws && item.agentId === ag) || null;
}

export function upsertAgentIdentity(input: {
  workspaceId: string;
  agentId: string;
  displayName?: unknown;
  roleTitle?: unknown;
  personalityPresetId?: unknown;
  personalityTraits?: unknown;
  communicationStyle?: unknown;
  personalityInstructions?: unknown;
  voiceName?: unknown;
  preferredLanguage?: unknown;
  avatarConfig?: unknown;
  updatedBy: string;
}): { ok: true; identity: StoredAgentIdentity } | { ok: false; error: string } {
  const workspaceId = cleanStr(input.workspaceId, 80);
  const agentId = cleanStr(input.agentId, 80);
  if (!workspaceId || !agentId) {
    return { ok: false, error: 'workspaceId and agentId are required.' };
  }

  const rawPreset = cleanStr(input.personalityPresetId, 24) as ServerPersonalityPresetId;
  const personalityPresetId: ServerPersonalityPresetId = VALID_PRESETS.has(rawPreset)
    ? rawPreset
    : 'manager';

  const rawVoice = cleanStr(input.voiceName, 24) as ServerVoiceName;
  const voiceName: ServerVoiceName = VALID_VOICES.has(rawVoice) ? rawVoice : 'Kore';

  const rawLang = cleanStr(input.preferredLanguage, 16);
  const preferredLanguage = rawLang && VALID_LANGUAGES.has(rawLang) ? rawLang : undefined;

  const traits = Array.isArray(input.personalityTraits)
    ? Array.from(
        new Set(
          input.personalityTraits
            .map((t) => cleanStr(t, 40))
            .filter((t) => t.length >= 2)
        )
      ).slice(0, 6)
    : [];

  const rawCfg =
    input.avatarConfig && typeof input.avatarConfig === 'object'
      ? (input.avatarConfig as Record<string, unknown>)
      : {};
  const rawDesign = cleanStr(rawCfg.designId, 24) as ServerAvatarDesignStyle;
  const designId: ServerAvatarDesignStyle = VALID_DESIGNS.has(rawDesign) ? rawDesign : 'studio';
  const rawPalette = cleanStr(rawCfg.paletteId, 32);
  const paletteId = VALID_PALETTES.has(rawPalette) ? rawPalette : 'indigo-studio';
  const rawHair = Number(rawCfg.hairStyle);
  const hairStyle = Number.isFinite(rawHair) ? Math.max(0, Math.min(3, Math.floor(rawHair))) : 0;

  const record: StoredAgentIdentity = {
    workspaceId,
    agentId,
    displayName: cleanStr(input.displayName, 80) || undefined,
    roleTitle: cleanStr(input.roleTitle, 80) || undefined,
    personalityPresetId,
    personalityTraits: traits,
    communicationStyle: cleanStr(input.communicationStyle, 320),
    personalityInstructions: cleanStr(input.personalityInstructions, 1200),
    voiceName,
    preferredLanguage,
    avatarConfig: {
      designId,
      paletteId,
      hairStyle,
      glasses: Boolean(rawCfg.glasses),
      headset: rawCfg.headset === undefined ? true : Boolean(rawCfg.headset),
    },
    updatedBy: cleanStr(input.updatedBy, 80) || 'Member',
    updatedAt: new Date().toISOString(),
  };

  const store = ensureLoaded();
  const idx = store.identities.findIndex(
    (item) => item.workspaceId === workspaceId && item.agentId === agentId
  );
  if (idx >= 0) {
    store.identities[idx] = record;
  } else {
    store.identities.unshift(record);
    if (store.identities.length > MAX_IDENTITIES) {
      store.identities.splice(MAX_IDENTITIES);
    }
  }
  persistStore();
  return { ok: true, identity: record };
}

export function deleteAgentIdentity(workspaceId: string, agentId: string): boolean {
  const ws = cleanStr(workspaceId, 80);
  const ag = cleanStr(agentId, 80);
  if (!ws || !ag) return false;
  const store = ensureLoaded();
  const before = store.identities.length;
  store.identities = store.identities.filter(
    (item) => !(item.workspaceId === ws && item.agentId === ag)
  );
  if (store.identities.length === before) return false;
  persistStore();
  return true;
}

export function formatAgentIdentityPrompt(identity: StoredAgentIdentity | null): string {
  if (!identity) return '';
  const parts: string[] = [
    `Personality Archetype: ${identity.personalityPresetId}`,
  ];
  if (identity.personalityTraits.length > 0) {
    parts.push(`Personality Traits: ${identity.personalityTraits.join(', ')}`);
  }
  if (identity.communicationStyle) {
    parts.push(`Communication Style: ${identity.communicationStyle}`);
  }
  if (identity.personalityInstructions) {
    parts.push(`Owner Personality Guidance: ${identity.personalityInstructions}`);
  }
  return parts.join('\n');
}
