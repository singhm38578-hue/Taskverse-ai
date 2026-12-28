import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type AgentMemoryCategory =
  | 'fact'
  | 'brand'
  | 'rule'
  | 'preference'
  | 'meeting_summary'
  | 'task_context';

export interface AgentMemoryEntry {
  id: string;
  workspaceId: string;
  agentId: string;
  category: AgentMemoryCategory;
  content: string;
  createdBy: string;
  createdAt: string;
}

interface AgentMemoryStoreShape {
  entries: AgentMemoryEntry[];
}

const MAX_ENTRIES_PER_AGENT = 30;
const MAX_TOTAL_ENTRIES = 1000;
const MAX_CONTENT_LENGTH = 600;
const VALID_CATEGORIES = new Set<AgentMemoryCategory>([
  'fact',
  'brand',
  'rule',
  'preference',
  'meeting_summary',
  'task_context',
]);

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'agent-memory.json');

let memoryStore: AgentMemoryStoreShape | null = null;

function ensureLoaded(): AgentMemoryStoreShape {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AgentMemoryStoreShape>;
      if (Array.isArray(parsed.entries)) {
        memoryStore = { entries: parsed.entries };
        return memoryStore;
      }
    }
  } catch {
    // Fallback to clean in-memory store if disk read fails
  }
  memoryStore = { entries: [] };
  return memoryStore;
}

function persistStore(): void {
  if (!memoryStore) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(memoryStore, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal in read-only or ephemeral containers
  }
}

export function listAgentMemory(workspaceId: string, agentId: string): AgentMemoryEntry[] {
  const store = ensureLoaded();
  return store.entries.filter(
    (e) => e.workspaceId === workspaceId && e.agentId === agentId
  );
}

export function addAgentMemory(input: {
  workspaceId: string;
  agentId: string;
  category: string;
  content: string;
  createdBy: string;
}): { ok: true; entry: AgentMemoryEntry } | { ok: false; error: string } {
  const workspaceId = input.workspaceId.trim().slice(0, 80);
  const agentId = input.agentId.trim().slice(0, 80);
  const content = input.content.trim().slice(0, MAX_CONTENT_LENGTH);
  const rawCat = input.category.trim().toLowerCase() as AgentMemoryCategory;
  const category: AgentMemoryCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : 'fact';

  if (!workspaceId || !agentId) {
    return { ok: false, error: 'workspaceId and agentId are required.' };
  }
  if (content.length < 3) {
    return { ok: false, error: 'Memory note must be at least 3 characters.' };
  }

  const store = ensureLoaded();
  const existingForAgent = store.entries.filter(
    (e) => e.workspaceId === workspaceId && e.agentId === agentId
  );
  if (existingForAgent.length >= MAX_ENTRIES_PER_AGENT) {
    return {
      ok: false,
      error: `Maximum ${MAX_ENTRIES_PER_AGENT} memory entries reached for this agent. Remove an older note first.`,
    };
  }

  const entry: AgentMemoryEntry = {
    id: `mem-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    workspaceId,
    agentId,
    category,
    content,
    createdBy: input.createdBy.trim().slice(0, 80) || 'Member',
    createdAt: new Date().toISOString(),
  };

  store.entries.unshift(entry);
  if (store.entries.length > MAX_TOTAL_ENTRIES) {
    store.entries.splice(MAX_TOTAL_ENTRIES);
  }
  persistStore();
  return { ok: true, entry };
}

export function deleteAgentMemory(
  workspaceId: string,
  agentId: string,
  memoryId: string
): boolean {
  const store = ensureLoaded();
  const before = store.entries.length;
  store.entries = store.entries.filter(
    (e) =>
      !(
        e.id === memoryId &&
        e.workspaceId === workspaceId &&
        e.agentId === agentId
      )
  );
  if (store.entries.length === before) return false;
  persistStore();
  return true;
}

export function formatAgentMemoryContext(workspaceId: string, agentId: string): string {
  const entries = listAgentMemory(workspaceId, agentId);
  if (entries.length === 0) return '';
  return entries
    .slice(0, 20)
    .map((e) => `- [${e.category.toUpperCase()}] ${e.content}`)
    .join('\n')
    .slice(0, 3200);
}
