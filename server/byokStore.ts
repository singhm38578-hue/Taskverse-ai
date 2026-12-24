import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VAULT_FILE = path.resolve(__dirname, '../data/byok-vault.json');

interface EncryptedSecret {
  iv: string;
  authTag: string;
  ciphertext: string;
  fingerprint: string;
  validatedAt: string;
  updatedAt: string;
  modelVerified: string;
}

export interface BYOKStatus {
  connected: boolean;
  keyFingerprint: string | null;
  validatedAt: string | null;
  updatedAt: string | null;
  modelVerified: string | null;
  persistenceMode: 'persistent_encrypted' | 'memory_encrypted';
  disclaimer: string;
}

const BYOK_DISCLAIMER =
  'When you connect your own Gemini API key, requests are billed against your Google AI / Cloud account. You are responsible for your own provider quotas, billing, and terms of service. Keys are encrypted server-side with AES-256-GCM and never stored in Firestore or returned to the browser.';

// Derive 32-byte key from BYOK_ENCRYPTION_KEY when configured.
// Otherwise use an ephemeral in-memory key (never written to disk).
const ENV_SECRET = process.env.BYOK_ENCRYPTION_KEY?.trim() || '';
const HAS_PERSISTENT_KEY = ENV_SECRET.length >= 16;
const MASTER_KEY: Buffer = HAS_PERSISTENT_KEY
  ? crypto.createHash('sha256').update(ENV_SECRET).digest()
  : crypto.randomBytes(32);

const memoryVault = new Map<string, EncryptedSecret>();

function readDiskVault(): Record<string, EncryptedSecret> {
  if (!HAS_PERSISTENT_KEY) return {};
  try {
    if (!fs.existsSync(VAULT_FILE)) return {};
    const raw = fs.readFileSync(VAULT_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, EncryptedSecret>) : {};
  } catch {
    return {};
  }
}

function writeDiskVault(data: Record<string, EncryptedSecret>): void {
  if (!HAS_PERSISTENT_KEY) return;
  try {
    const dir = path.dirname(VAULT_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(VAULT_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('[BYOK] Failed to persist encrypted vault metadata:', err instanceof Error ? err.message : 'unknown error');
  }
}

function getRecord(userId: string): EncryptedSecret | null {
  if (!userId) return null;
  if (HAS_PERSISTENT_KEY) {
    const disk = readDiskVault();
    return disk[userId] || null;
  }
  return memoryVault.get(userId) || null;
}

function saveRecord(userId: string, record: EncryptedSecret): void {
  if (HAS_PERSISTENT_KEY) {
    const disk = readDiskVault();
    disk[userId] = record;
    writeDiskVault(disk);
  } else {
    memoryVault.set(userId, record);
  }
}

function deleteRecord(userId: string): boolean {
  if (HAS_PERSISTENT_KEY) {
    const disk = readDiskVault();
    if (!(userId in disk)) return false;
    delete disk[userId];
    writeDiskVault(disk);
    return true;
  }
  return memoryVault.delete(userId);
}

function encryptApiKey(plainKey: string): { iv: string; authTag: string; ciphertext: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
  const enc = Buffer.concat([cipher.update(plainKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: enc.toString('base64'),
  };
}

function decryptApiKey(record: EncryptedSecret): string | null {
  try {
    const iv = Buffer.from(record.iv, 'base64');
    const authTag = Buffer.from(record.authTag, 'base64');
    const ciphertext = Buffer.from(record.ciphertext, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, iv);
    decipher.setAuthTag(authTag);
    const dec = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

export function maskFingerprint(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 4) return '****';
  return `••••${trimmed.slice(-4)}`;
}

export function getBYOKStatusForUser(userId: string): BYOKStatus {
  const rec = getRecord(userId);
  if (!rec) {
    return {
      connected: false,
      keyFingerprint: null,
      validatedAt: null,
      updatedAt: null,
      modelVerified: null,
      persistenceMode: HAS_PERSISTENT_KEY ? 'persistent_encrypted' : 'memory_encrypted',
      disclaimer: BYOK_DISCLAIMER,
    };
  }
  return {
    connected: true,
    keyFingerprint: rec.fingerprint,
    validatedAt: rec.validatedAt,
    updatedAt: rec.updatedAt,
    modelVerified: rec.modelVerified,
    persistenceMode: HAS_PERSISTENT_KEY ? 'persistent_encrypted' : 'memory_encrypted',
    disclaimer: BYOK_DISCLAIMER,
  };
}

export function getDecryptedBYOKForUser(userId: string): string | null {
  const rec = getRecord(userId);
  if (!rec) return null;
  return decryptApiKey(rec);
}

export function storeValidatedBYOKForUser(userId: string, apiKey: string, modelVerified: string): BYOKStatus {
  const trimmed = apiKey.trim();
  const encrypted = encryptApiKey(trimmed);
  const now = new Date().toISOString();
  saveRecord(userId, {
    ...encrypted,
    fingerprint: maskFingerprint(trimmed),
    validatedAt: now,
    updatedAt: now,
    modelVerified,
  });
  return getBYOKStatusForUser(userId);
}

export function removeBYOKForUser(userId: string): boolean {
  return deleteRecord(userId);
}

export function looksLikeGeminiKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 20 || trimmed.length > 200) return null;
  if (/\s/.test(trimmed)) return null;
  return trimmed;
}
