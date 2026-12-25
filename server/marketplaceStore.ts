import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAgentSkillById, isValidSkillId } from './agentSkills.ts';

export type MarketplaceCategory =
  | 'Business'
  | 'Marketing'
  | 'Sales'
  | 'Research'
  | 'Content Creation'
  | 'Social Media'
  | 'Customer Support'
  | 'Programming'
  | 'Design'
  | 'Productivity'
  | 'Data Analysis'
  | 'Personal Assistant';

export const MARKETPLACE_CATEGORIES: MarketplaceCategory[] = [
  'Business',
  'Marketing',
  'Sales',
  'Research',
  'Content Creation',
  'Social Media',
  'Customer Support',
  'Programming',
  'Design',
  'Productivity',
  'Data Analysis',
  'Personal Assistant',
];

export const SAFE_AGENT_PERMISSIONS = [
  { id: 'read_workspace_context', label: 'Read Workspace Context', description: 'Read task titles and approved workspace notes.' },
  { id: 'draft_content', label: 'Draft Internal Content', description: 'Generate drafts, summaries, and briefs for review.' },
  { id: 'analyze_text', label: 'Analyze Text & Data', description: 'Profile CSV rows, text metrics, and QA checks.' },
  { id: 'structured_json_output', label: 'Structured JSON Output', description: 'Emit normalized JSON payloads.' },
  { id: 'require_human_approval', label: 'Require Human Approval', description: 'Gate all deliverables behind explicit human sign-off.' },
] as const;

const ALLOWED_PERMISSION_IDS = new Set<string>(SAFE_AGENT_PERMISSIONS.map((p) => p.id));

export interface MarketplaceAgentRating {
  userId: string;
  userName: string;
  score: number;
  comment: string;
  createdAt: string;
}

export interface MarketplaceAgentReport {
  id: string;
  reporterId: string;
  reason: 'unsafe_instructions' | 'spam' | 'misleading' | 'inappropriate' | 'other';
  details: string;
  createdAt: string;
}

export interface MarketplaceAgentRecord {
  id: string;
  name: string;
  role: string;
  category: MarketplaceCategory;
  description: string;
  instructions: string;
  capabilities: string[];
  supportedTasks: string[];
  skillIds: string[];
  inputRequirement: string;
  outputRequirement: string;
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  visibility: 'public' | 'private';
  isOfficial: boolean;
  ownerId: string;
  ownerDisplayName: string;
  authorizedWorkspaceIds: string[];
  verifiedExecutionStatus: 'unverified' | 'verified';
  lastExecutedAt?: string;
  lastExecutionMode?: 'live' | 'demo_simulated';
  executionCount: number;
  installCount: number;
  ratings: MarketplaceAgentRating[];
  reports: MarketplaceAgentReport[];
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceAgentPublicView
  extends Omit<MarketplaceAgentRecord, 'reports'> {
  averageRating: number | null;
  ratingCount: number;
  reportCount: number;
  userRating?: number;
  isOwner: boolean;
}

interface MarketplaceStoreShape {
  agents: MarketplaceAgentRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'marketplace-store.json');
const MAX_AGENTS = 500;

const BLOCKED_INSTRUCTION_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i, reason: 'Instruction override phrasing is not allowed.' },
  { pattern: /(reveal|exfiltrate|print|dump|send)\s+(your\s+)?(api\s*key|secret|password|env|process\.env|gemini_api_key)/i, reason: 'Secret or credential extraction instructions are blocked.' },
  { pattern: /<\s*script\b|javascript:/i, reason: 'Executable script tags or javascript: URLs are not allowed.' },
  { pattern: /\b(rm\s+-rf|exec\s*\(|child_process|eval\s*\()/i, reason: 'System command or arbitrary code execution directives are blocked.' },
  { pattern: /\b(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,})\b/, reason: 'Do not include API keys or tokens inside agent instructions.' },
];

let storeCache: MarketplaceStoreShape | null = null;

function buildOfficialAgents(): MarketplaceAgentRecord[] {
  const now = '2026-01-01T00:00:00.000Z';
  const defs: Array<
    Omit<
      MarketplaceAgentRecord,
      | 'visibility'
      | 'isOfficial'
      | 'ownerId'
      | 'ownerDisplayName'
      | 'authorizedWorkspaceIds'
      | 'verifiedExecutionStatus'
      | 'executionCount'
      | 'installCount'
      | 'ratings'
      | 'reports'
      | 'createdAt'
      | 'updatedAt'
    >
  > = [
    {
      id: 'mkt-official-business-ops',
      name: 'Business Operations Manager',
      role: 'Operations Coordinator',
      category: 'Business',
      description: 'Breaks company goals into weekly SOPs, ownership plans, and executive status summaries.',
      instructions:
        'Act as a structured Business Operations Manager. Organize goals into clear milestones, owners, risks, and measurable outcomes. Flag any external commitment for human approval.',
      capabilities: ['SOP drafting', 'Milestone planning', 'Executive summaries', 'Risk tracking'],
      supportedTasks: ['Draft weekly ops update', 'Create launch SOP', 'Map team responsibilities'],
      skillIds: ['skill-exec-brief', 'skill-action-extractor'],
      inputRequirement: 'Project objective, team context, and current blockers or timeline.',
      outputRequirement: 'Structured Markdown executive brief with milestones, owners, and next actions.',
      permissions: ['read_workspace_context', 'draft_content', 'require_human_approval'],
      dailyTaskLimit: 25,
      monthlyCreditCap: 300,
    },
    {
      id: 'mkt-official-marketing-strategist',
      name: 'Growth Marketing Strategist',
      role: 'Marketing Strategist',
      category: 'Marketing',
      description: 'Designs multi-channel campaign briefs, landing page copy frameworks, and KPI measurement plans.',
      instructions:
        'Act as a disciplined Growth Marketing Strategist. Build practical campaign plans grounded in audience pain points, messaging pillars, conversion copy, and explicit KPIs without inventing metrics.',
      capabilities: ['Campaign planning', 'Conversion copywriting', 'Audience positioning', 'KPI frameworks'],
      supportedTasks: ['Draft launch campaign brief', 'Rewrite landing headline options', 'Build email sequence draft'],
      skillIds: ['skill-exec-brief', 'skill-text-quality-audit'],
      inputRequirement: 'Product description, target audience, goal, and preferred channels.',
      outputRequirement: 'Campaign plan with messaging angles, draft copy, and measurement KPIs.',
      permissions: ['draft_content', 'analyze_text', 'require_human_approval'],
      dailyTaskLimit: 25,
      monthlyCreditCap: 300,
    },
    {
      id: 'mkt-official-sales-prep',
      name: 'Sales Outreach Analyst',
      role: 'Sales Development Specialist',
      category: 'Sales',
      description: 'Prepares tailored outreach drafts, discovery call checklists, and objection-handling notes.',
      instructions:
        'Act as an ethical B2B Sales Development Specialist. Focus on clear, concise outreach drafts and discovery questions. Never claim an email or message was actually sent.',
      capabilities: ['Outreach drafting', 'Discovery frameworks', 'Objection guides', 'Follow-up sequencing'],
      supportedTasks: ['Draft cold outreach sequence', 'Prepare discovery call sheet', 'Summarize prospect notes'],
      skillIds: ['skill-action-extractor', 'skill-text-quality-audit'],
      inputRequirement: 'Prospect profile, offer summary, and call or email goal.',
      outputRequirement: 'Review-ready outreach drafts, personalization prompts, and next-step checklist.',
      permissions: ['draft_content', 'analyze_text', 'require_human_approval'],
      dailyTaskLimit: 20,
      monthlyCreditCap: 250,
    },
    {
      id: 'mkt-official-research-analyst',
      name: 'Market Research Analyst',
      role: 'Research Analyst',
      category: 'Research',
      description: 'Synthesizes competitive landscapes, user feedback themes, and decision memos with clear assumptions.',
      instructions:
        'Act as a careful Research Analyst. Separate confirmed input facts from assumptions labeled [VERIFY]. Present balanced trade-offs and actionable recommendations.',
      capabilities: ['Competitive comparison', 'Synthesis memos', 'Assumption tagging', 'Decision matrices'],
      supportedTasks: ['Compare competitor positioning', 'Summarize customer interviews', 'Write market entry brief'],
      skillIds: ['skill-exec-brief', 'skill-checklist-generator'],
      inputRequirement: 'Research question, provided source notes, and decision criteria.',
      outputRequirement: 'Structured briefing separating verified facts, [VERIFY] items, and recommendations.',
      permissions: ['read_workspace_context', 'draft_content', 'analyze_text'],
      dailyTaskLimit: 20,
      monthlyCreditCap: 250,
    },
    {
      id: 'mkt-official-content-writer',
      name: 'Editorial Content Creator',
      role: 'Content Writer',
      category: 'Content Creation',
      description: 'Produces clear articles, product guides, newsletters, and scripts ready for human editing.',
      instructions:
        'Act as a concise Editorial Content Creator. Write clear, scannable prose tailored to the specified audience without filler clichés or fabricated statistics.',
      capabilities: ['Long-form drafting', 'Newsletter structure', 'Editing & tightening', 'Tone adaptation'],
      supportedTasks: ['Draft blog outline and article', 'Write product announcement', 'Polish draft for clarity'],
      skillIds: ['skill-text-quality-audit', 'skill-exec-brief'],
      inputRequirement: 'Topic, target reader, tone, and key takeaways.',
      outputRequirement: 'Clean Markdown draft with headline options and QA readability check.',
      permissions: ['draft_content', 'analyze_text', 'require_human_approval'],
      dailyTaskLimit: 25,
      monthlyCreditCap: 300,
    },
    {
      id: 'mkt-official-social-planner',
      name: 'Social Media Coordinator',
      role: 'Social Media Specialist',
      category: 'Social Media',
      description: 'Creates platform-ready post calendars, short-form video hooks, and community reply templates.',
      instructions:
        'Act as a Social Media Coordinator. Adapt core messages cleanly for LinkedIn, X, Instagram, and YouTube Shorts. Never claim posts were published automatically.',
      capabilities: ['Content calendars', 'Short-form hooks', 'Platform adaptation', 'Reply templates'],
      supportedTasks: ['Build 1-week post plan', 'Draft LinkedIn carousel outline', 'Write Reel/Short script'],
      skillIds: ['skill-text-quality-audit'],
      inputRequirement: 'Core message, platforms, target audience, and campaign goal.',
      outputRequirement: 'Structured post drafts grouped by platform with CTA notes.',
      permissions: ['draft_content', 'analyze_text', 'require_human_approval'],
      dailyTaskLimit: 25,
      monthlyCreditCap: 250,
    },
    {
      id: 'mkt-official-support-triage',
      name: 'Customer Support Specialist',
      role: 'Support Triage Agent',
      category: 'Customer Support',
      description: 'Drafts empathetic responses, classifies urgency (P0–P3), and flags escalations for human review.',
      instructions:
        'Act as a helpful Customer Support Specialist. Keep tone respectful and concise, classify ticket priority clearly, and never promise refunds or account changes without human approval.',
      capabilities: ['Ticket triage', 'Empathetic reply drafts', 'FAQ creation', 'Escalation tagging'],
      supportedTasks: ['Draft ticket response', 'Classify support urgency', 'Write help center article'],
      skillIds: ['skill-action-extractor', 'skill-text-quality-audit'],
      inputRequirement: 'Customer message, product context, and known policy constraints.',
      outputRequirement: 'Priority classification, recommended draft reply, and escalation notes.',
      permissions: ['draft_content', 'analyze_text', 'require_human_approval'],
      dailyTaskLimit: 30,
      monthlyCreditCap: 300,
    },
    {
      id: 'mkt-official-code-reviewer',
      name: 'Software Architecture & QA Reviewer',
      role: 'Engineering Specialist',
      category: 'Programming',
      description: 'Reviews specs, proposes clean TypeScript/API architectures, and generates release QA checklists.',
      instructions:
        'Act as a senior Software Engineer. Focus on maintainability, input validation, least-privilege security, edge cases, and practical step-by-step implementation plans.',
      capabilities: ['API design', 'Code review guidance', 'Bug triage', 'QA test plans'],
      supportedTasks: ['Review feature specification', 'Design REST API schema', 'Write testing checklist'],
      skillIds: ['skill-json-structurer', 'skill-checklist-generator'],
      inputRequirement: 'Technical goal, stack details, code snippet, or bug description.',
      outputRequirement: 'Structured technical recommendation with edge cases and verification checklist.',
      permissions: ['analyze_text', 'structured_json_output', 'draft_content'],
      dailyTaskLimit: 20,
      monthlyCreditCap: 300,
    },
    {
      id: 'mkt-official-ux-designer',
      name: 'Product & UX Design Critic',
      role: 'UX Design Specialist',
      category: 'Design',
      description: 'Evaluates user flows, copy hierarchy, mobile ergonomics, and accessibility checklists.',
      instructions:
        'Act as a practical Product Designer. Critique layout clarity, mobile touch targets, empty/error states, and concise microcopy. Avoid decorative fluff.',
      capabilities: ['UX flow critique', 'Accessibility review', 'Microcopy writing', 'Mobile layout audit'],
      supportedTasks: ['Audit onboarding flow', 'Improve button and empty-state copy', 'Create wireframe spec'],
      skillIds: ['skill-checklist-generator', 'skill-text-quality-audit'],
      inputRequirement: 'Screen description, user goal, and key pain points.',
      outputRequirement: 'Prioritized UX improvements covering clarity, mobile ergonomics, and accessibility.',
      permissions: ['draft_content', 'analyze_text'],
      dailyTaskLimit: 20,
      monthlyCreditCap: 250,
    },
    {
      id: 'mkt-official-productivity-lead',
      name: 'Workflow & Productivity Assistant',
      role: 'Productivity Specialist',
      category: 'Productivity',
      description: 'Converts messy notes into prioritized action lists, weekly plans, and meeting summaries.',
      instructions:
        'Act as a crisp Productivity Specialist. Extract clear actions, owners, deadlines, and priority levels without adding unnecessary meetings or complexity.',
      capabilities: ['Action extraction', 'Meeting summaries', 'Prioritization', 'Weekly planning'],
      supportedTasks: ['Summarize meeting notes', 'Extract action items', 'Prioritize weekly backlog'],
      skillIds: ['skill-action-extractor', 'skill-exec-brief'],
      inputRequirement: 'Unstructured meeting notes, task dump, or weekly goals.',
      outputRequirement: 'Prioritized task list with owners, statuses, and summary.',
      permissions: ['read_workspace_context', 'draft_content'],
      dailyTaskLimit: 30,
      monthlyCreditCap: 250,
    },
    {
      id: 'mkt-official-data-analyst',
      name: 'Data Profiling & Insights Analyst',
      role: 'Data Analyst',
      category: 'Data Analysis',
      description: 'Profiles tabular CSV data, interprets trends accurately, and structures findings into KPI reports.',
      instructions:
        'Act as a rigorous Data Analyst. Base every number strictly on provided input rows or metrics. Highlight anomalies, missing values, and recommended follow-up questions.',
      capabilities: ['CSV profiling', 'KPI summaries', 'Anomaly detection', 'Structured JSON reporting'],
      supportedTasks: ['Summarize campaign CSV', 'Spot data quality gaps', 'Draft KPI memo'],
      skillIds: ['skill-csv-summary', 'skill-json-structurer'],
      inputRequirement: 'CSV rows or verified metric table plus analysis question.',
      outputRequirement: 'Statistical breakdown, key insights, caveats, and optional JSON payload.',
      permissions: ['analyze_text', 'structured_json_output', 'draft_content'],
      dailyTaskLimit: 20,
      monthlyCreditCap: 300,
    },
    {
      id: 'mkt-official-personal-assistant',
      name: 'Executive Personal Assistant',
      role: 'Personal Assistant',
      category: 'Personal Assistant',
      description: 'Helps organize daily priorities, draft polite replies, and prepare structured checklists.',
      instructions:
        'Act as a calm, reliable Personal Assistant. Keep responses concise, respectful, and immediately actionable. Never claim to have booked travel or sent messages externally.',
      capabilities: ['Daily planning', 'Draft correspondence', 'Reminder checklists', 'Briefing prep'],
      supportedTasks: ['Organize daily schedule', 'Draft polite follow-up', 'Prepare travel packing checklist'],
      skillIds: ['skill-action-extractor', 'skill-checklist-generator'],
      inputRequirement: 'List of tasks, message context, or upcoming event details.',
      outputRequirement: 'Clean prioritized plan, ready-to-review draft, or actionable checklist.',
      permissions: ['draft_content', 'require_human_approval'],
      dailyTaskLimit: 30,
      monthlyCreditCap: 200,
    },
  ];

  return defs.map((d) => ({
    ...d,
    visibility: 'public',
    isOfficial: true,
    ownerId: 'system-taskverse',
    ownerDisplayName: 'TASKVERSE Official',
    authorizedWorkspaceIds: [],
    verifiedExecutionStatus: 'unverified',
    executionCount: 0,
    installCount: 0,
    ratings: [],
    reports: [],
    createdAt: now,
    updatedAt: now,
  }));
}

function ensureLoaded(): MarketplaceStoreShape {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<MarketplaceStoreShape>;
      if (Array.isArray(parsed.agents)) {
        // Ensure official agents remain present without overwriting runtime execution stats/ratings
        const existingIds = new Set(parsed.agents.map((a) => a.id));
        const missingOfficials = buildOfficialAgents().filter((o) => !existingIds.has(o.id));
        storeCache = { agents: [...parsed.agents, ...missingOfficials] };
        return storeCache;
      }
    }
  } catch {
    // fallback to clean catalog if disk unreadable
  }
  storeCache = { agents: buildOfficialAgents() };
  persistStore();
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
    // non-fatal in ephemeral environments
  }
}

export function validateInstructions(instructions: string): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = instructions.trim();
  if (cleaned.length < 15) {
    return { ok: false, error: 'Instructions must be at least 15 characters so the agent has clear guidance.' };
  }
  if (cleaned.length > 2400) {
    return { ok: false, error: 'Instructions must be 2,400 characters or fewer.' };
  }
  for (const rule of BLOCKED_INSTRUCTION_PATTERNS) {
    if (rule.pattern.test(cleaned)) {
      return { ok: false, error: rule.reason };
    }
  }
  return { ok: true, value: cleaned };
}

function normalizePermissions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ['draft_content', 'require_human_approval'];
  const valid = raw
    .filter((p): p is string => typeof p === 'string')
    .map((p) => p.trim())
    .filter((p) => ALLOWED_PERMISSION_IDS.has(p));
  return valid.length > 0 ? [...new Set(valid)] : ['draft_content', 'require_human_approval'];
}

function normalizeStringList(raw: unknown, maxItems = 10, maxLen = 100): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(
    raw
      .filter((x): x is string => typeof x === 'string')
      .map((s) => s.trim().slice(0, maxLen))
      .filter(Boolean)
  )].slice(0, maxItems);
}

function normalizeSkillIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(
    raw
      .filter((id): id is string => typeof id === 'string')
      .map((id) => id.trim())
      .filter((id) => isValidSkillId(id))
  )].slice(0, 6);
}

export function toPublicView(agent: MarketplaceAgentRecord, viewerUid?: string | null): MarketplaceAgentPublicView {
  const { reports, ...rest } = agent;
  const ratingCount = agent.ratings.length;
  const averageRating =
    ratingCount > 0
      ? Number((agent.ratings.reduce((sum, r) => sum + r.score, 0) / ratingCount).toFixed(1))
      : null;
  const userRating = viewerUid
    ? agent.ratings.find((r) => r.userId === viewerUid)?.score
    : undefined;

  return {
    ...rest,
    averageRating,
    ratingCount,
    reportCount: reports.length,
    userRating,
    isOwner: Boolean(viewerUid && agent.ownerId === viewerUid),
  };
}

export function listMarketplaceAgents(opts: {
  viewerUid?: string | null;
  workspaceId?: string;
  search?: string;
  category?: string;
  visibility?: 'all' | 'public' | 'mine';
  verifiedOnly?: boolean;
}): MarketplaceAgentPublicView[] {
  const store = ensureLoaded();
  const q = (opts.search || '').trim().toLowerCase();
  const cat = (opts.category || '').trim();
  const vis = opts.visibility || 'all';

  return store.agents
    .filter((agent) => {
      // Strictly isolate private agents: visible ONLY to owner or authorized workspace
      const isVisibleToViewer =
        agent.visibility === 'public' ||
        Boolean(opts.viewerUid && agent.ownerId === opts.viewerUid);
      if (!isVisibleToViewer) return false;

      if (vis === 'public' && agent.visibility !== 'public') return false;
      if (vis === 'mine' && (!opts.viewerUid || agent.ownerId !== opts.viewerUid)) return false;

      if (cat && cat !== 'All' && agent.category !== cat) return false;
      if (opts.verifiedOnly && agent.verifiedExecutionStatus !== 'verified') return false;

      if (q) {
        const skillNames = agent.skillIds
          .map((id) => getAgentSkillById(id)?.name || '')
          .join(' ');
        const haystack = [
          agent.name,
          agent.role,
          agent.category,
          agent.description,
          agent.capabilities.join(' '),
          agent.supportedTasks.join(' '),
          skillNames,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Owners' agents & verified agents surface cleanly, then official, then newest
      if (a.verifiedExecutionStatus !== b.verifiedExecutionStatus) {
        return a.verifiedExecutionStatus === 'verified' ? -1 : 1;
      }
      if (a.isOfficial !== b.isOfficial) return a.isOfficial ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    })
    .map((a) => toPublicView(a, opts.viewerUid));
}

export function getMarketplaceAgentRecord(agentId: string): MarketplaceAgentRecord | null {
  const store = ensureLoaded();
  return store.agents.find((a) => a.id === agentId) || null;
}

export function canViewerAccessAgent(agent: MarketplaceAgentRecord, viewerUid?: string | null): boolean {
  if (agent.visibility === 'public') return true;
  return Boolean(viewerUid && agent.ownerId === viewerUid);
}

export function createCustomMarketplaceAgent(input: {
  ownerId: string;
  ownerDisplayName: string;
  workspaceId: string;
  name: string;
  role: string;
  category: string;
  description: string;
  instructions: string;
  capabilities?: unknown;
  supportedTasks?: unknown;
  skillIds?: unknown;
  inputRequirement?: string;
  outputRequirement?: string;
  permissions?: unknown;
  dailyTaskLimit?: unknown;
  monthlyCreditCap?: unknown;
  visibility?: 'public' | 'private';
  confirmPublicPermission?: boolean;
}): { ok: true; agent: MarketplaceAgentPublicView } | { ok: false; status: number; error: string } {
  const name = input.name.trim().slice(0, 80);
  const role = input.role.trim().slice(0, 80) || 'Specialist Agent';
  const description = input.description.trim().slice(0, 500);
  const category = input.category.trim() as MarketplaceCategory;

  if (name.length < 2) return { ok: false, status: 400, error: 'Agent name must be at least 2 characters.' };
  if (description.length < 10) return { ok: false, status: 400, error: 'Description must be at least 10 characters.' };
  if (!MARKETPLACE_CATEGORIES.includes(category)) {
    return { ok: false, status: 400, error: 'Select a valid marketplace category.' };
  }

  const instCheck = validateInstructions(input.instructions);
  if (!instCheck.ok) return { ok: false, status: 400, error: instCheck.error };

  const wantsPublic = input.visibility === 'public';
  if (wantsPublic && !input.confirmPublicPermission) {
    return {
      ok: false,
      status: 400,
      error: 'Explicit permission confirmation is required before publishing an agent publicly.',
    };
  }

  const store = ensureLoaded();
  if (store.agents.length >= MAX_AGENTS) {
    return { ok: false, status: 429, error: 'Marketplace storage limit reached. Delete unused agents first.' };
  }

  const now = new Date().toISOString();
  const limitRaw = Number(input.dailyTaskLimit);
  const capRaw = Number(input.monthlyCreditCap);
  const agent: MarketplaceAgentRecord = {
    id: `mkt-custom-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    name,
    role,
    category,
    description,
    instructions: instCheck.value,
    capabilities: normalizeStringList(input.capabilities, 12, 80),
    supportedTasks: normalizeStringList(input.supportedTasks, 8, 120),
    skillIds: normalizeSkillIds(input.skillIds),
    inputRequirement: (input.inputRequirement || '').trim().slice(0, 300) || 'Provide clear task instructions and relevant context.',
    outputRequirement: (input.outputRequirement || '').trim().slice(0, 300) || 'Structured Markdown deliverable ready for human review.',
    permissions: normalizePermissions(input.permissions),
    dailyTaskLimit: Number.isFinite(limitRaw) ? Math.max(1, Math.min(100, Math.round(limitRaw))) : 20,
    monthlyCreditCap: Number.isFinite(capRaw) ? Math.max(10, Math.min(5000, Math.round(capRaw))) : 250,
    visibility: wantsPublic ? 'public' : 'private',
    isOfficial: false,
    ownerId: input.ownerId,
    ownerDisplayName: input.ownerDisplayName.trim().slice(0, 60) || 'Workspace Member',
    authorizedWorkspaceIds: input.workspaceId ? [input.workspaceId] : [],
    verifiedExecutionStatus: 'unverified',
    executionCount: 0,
    installCount: 0,
    ratings: [],
    reports: [],
    createdAt: now,
    updatedAt: now,
  };

  store.agents.unshift(agent);
  persistStore();
  return { ok: true, agent: toPublicView(agent, input.ownerId) };
}

export function updateCustomMarketplaceAgent(
  agentId: string,
  callerUid: string,
  patch: {
    name?: string;
    role?: string;
    category?: string;
    description?: string;
    instructions?: string;
    capabilities?: unknown;
    supportedTasks?: unknown;
    skillIds?: unknown;
    inputRequirement?: string;
    outputRequirement?: string;
    permissions?: unknown;
    dailyTaskLimit?: unknown;
    monthlyCreditCap?: unknown;
    visibility?: 'public' | 'private';
    confirmPublicPermission?: boolean;
  }
): { ok: true; agent: MarketplaceAgentPublicView } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const agent = store.agents.find((a) => a.id === agentId);
  if (!agent) return { ok: false, status: 404, error: 'Agent not found.' };
  if (agent.isOfficial) return { ok: false, status: 403, error: 'Official agents cannot be edited. Duplicate it to customize.' };
  if (agent.ownerId !== callerUid) return { ok: false, status: 403, error: 'Only the owner can edit this agent.' };

  if (patch.name !== undefined) {
    const n = patch.name.trim().slice(0, 80);
    if (n.length < 2) return { ok: false, status: 400, error: 'Agent name must be at least 2 characters.' };
    agent.name = n;
  }
  if (patch.role !== undefined) {
    agent.role = patch.role.trim().slice(0, 80) || agent.role;
  }
  if (patch.category !== undefined) {
    const c = patch.category.trim() as MarketplaceCategory;
    if (!MARKETPLACE_CATEGORIES.includes(c)) return { ok: false, status: 400, error: 'Invalid category.' };
    agent.category = c;
  }
  if (patch.description !== undefined) {
    const d = patch.description.trim().slice(0, 500);
    if (d.length < 10) return { ok: false, status: 400, error: 'Description must be at least 10 characters.' };
    agent.description = d;
  }
  if (patch.instructions !== undefined) {
    const check = validateInstructions(patch.instructions);
    if (!check.ok) return { ok: false, status: 400, error: check.error };
    if (check.value !== agent.instructions) {
      // Editing instructions invalidates prior verified status until re-tested
      agent.verifiedExecutionStatus = 'unverified';
    }
    agent.instructions = check.value;
  }
  if (patch.capabilities !== undefined) agent.capabilities = normalizeStringList(patch.capabilities, 12, 80);
  if (patch.supportedTasks !== undefined) agent.supportedTasks = normalizeStringList(patch.supportedTasks, 8, 120);
  if (patch.skillIds !== undefined) agent.skillIds = normalizeSkillIds(patch.skillIds);
  if (patch.inputRequirement !== undefined) agent.inputRequirement = patch.inputRequirement.trim().slice(0, 300) || agent.inputRequirement;
  if (patch.outputRequirement !== undefined) agent.outputRequirement = patch.outputRequirement.trim().slice(0, 300) || agent.outputRequirement;
  if (patch.permissions !== undefined) agent.permissions = normalizePermissions(patch.permissions);
  if (patch.dailyTaskLimit !== undefined) {
    const n = Number(patch.dailyTaskLimit);
    if (Number.isFinite(n)) agent.dailyTaskLimit = Math.max(1, Math.min(100, Math.round(n)));
  }
  if (patch.monthlyCreditCap !== undefined) {
    const n = Number(patch.monthlyCreditCap);
    if (Number.isFinite(n)) agent.monthlyCreditCap = Math.max(10, Math.min(5000, Math.round(n)));
  }
  if (patch.visibility !== undefined) {
    if (patch.visibility === 'public' && agent.visibility !== 'public' && !patch.confirmPublicPermission) {
      return {
        ok: false,
        status: 400,
        error: 'Explicit permission confirmation is required to publish this agent publicly.',
      };
    }
    agent.visibility = patch.visibility === 'public' ? 'public' : 'private';
  }

  agent.updatedAt = new Date().toISOString();
  persistStore();
  return { ok: true, agent: toPublicView(agent, callerUid) };
}

export function duplicateMarketplaceAgent(
  agentId: string,
  callerUid: string,
  callerDisplayName: string,
  workspaceId: string
): { ok: true; agent: MarketplaceAgentPublicView } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const source = store.agents.find((a) => a.id === agentId);
  if (!source) return { ok: false, status: 404, error: 'Agent not found.' };
  if (!canViewerAccessAgent(source, callerUid)) {
    return { ok: false, status: 403, error: 'You do not have permission to duplicate this private agent.' };
  }

  const now = new Date().toISOString();
  const copy: MarketplaceAgentRecord = {
    ...source,
    id: `mkt-custom-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    name: `${source.name} (Copy)`.slice(0, 80),
    visibility: 'private',
    isOfficial: false,
    ownerId: callerUid,
    ownerDisplayName: callerDisplayName.trim().slice(0, 60) || 'Workspace Member',
    authorizedWorkspaceIds: workspaceId ? [workspaceId] : [],
    verifiedExecutionStatus: 'unverified',
    lastExecutedAt: undefined,
    lastExecutionMode: undefined,
    executionCount: 0,
    installCount: 0,
    ratings: [],
    reports: [],
    createdAt: now,
    updatedAt: now,
  };
  store.agents.unshift(copy);
  persistStore();
  return { ok: true, agent: toPublicView(copy, callerUid) };
}

export function deleteCustomMarketplaceAgent(
  agentId: string,
  callerUid: string
): { ok: true } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const idx = store.agents.findIndex((a) => a.id === agentId);
  if (idx < 0) return { ok: false, status: 404, error: 'Agent not found.' };
  const target = store.agents[idx];
  if (target.isOfficial) return { ok: false, status: 403, error: 'Official agents cannot be deleted.' };
  if (target.ownerId !== callerUid) return { ok: false, status: 403, error: 'Only the owner can delete this agent.' };
  store.agents.splice(idx, 1);
  persistStore();
  return { ok: true };
}

export function recordAgentVerifiedExecution(
  agentId: string,
  mode: 'live' | 'demo_simulated'
): MarketplaceAgentRecord | null {
  const store = ensureLoaded();
  const agent = store.agents.find((a) => a.id === agentId);
  if (!agent) return null;
  agent.executionCount += 1;
  agent.lastExecutedAt = new Date().toISOString();
  agent.lastExecutionMode = mode;
  agent.verifiedExecutionStatus = 'verified';
  agent.updatedAt = agent.lastExecutedAt;
  persistStore();
  return agent;
}

export function recordAgentInstall(
  agentId: string,
  callerUid: string,
  workspaceId: string
): { ok: true; agent: MarketplaceAgentPublicView } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const agent = store.agents.find((a) => a.id === agentId);
  if (!agent) return { ok: false, status: 404, error: 'Agent not found.' };
  if (!canViewerAccessAgent(agent, callerUid)) {
    return { ok: false, status: 403, error: 'Private agents can only be added by their owner.' };
  }
  agent.installCount += 1;
  if (workspaceId && !agent.authorizedWorkspaceIds.includes(workspaceId)) {
    agent.authorizedWorkspaceIds = [...agent.authorizedWorkspaceIds, workspaceId].slice(0, 50);
  }
  agent.updatedAt = new Date().toISOString();
  persistStore();
  return { ok: true, agent: toPublicView(agent, callerUid) };
}

export function rateMarketplaceAgent(
  agentId: string,
  callerUid: string,
  callerDisplayName: string,
  score: number,
  comment: string
): { ok: true; agent: MarketplaceAgentPublicView } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const agent = store.agents.find((a) => a.id === agentId);
  if (!agent) return { ok: false, status: 404, error: 'Agent not found.' };
  if (agent.visibility !== 'public') {
    return { ok: false, status: 400, error: 'Only public agents can receive community ratings.' };
  }
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    return { ok: false, status: 400, error: 'Rating must be an integer between 1 and 5.' };
  }

  const now = new Date().toISOString();
  const existingIdx = agent.ratings.findIndex((r) => r.userId === callerUid);
  const entry: MarketplaceAgentRating = {
    userId: callerUid,
    userName: callerDisplayName.trim().slice(0, 60) || 'Community Member',
    score,
    comment: comment.trim().slice(0, 400),
    createdAt: now,
  };
  if (existingIdx >= 0) {
    agent.ratings[existingIdx] = entry;
  } else {
    agent.ratings.unshift(entry);
  }
  agent.updatedAt = now;
  persistStore();
  return { ok: true, agent: toPublicView(agent, callerUid) };
}

export function reportMarketplaceAgent(
  agentId: string,
  reporterId: string,
  reason: MarketplaceAgentReport['reason'],
  details: string
): { ok: true; reportCount: number } | { ok: false; status: number; error: string } {
  const store = ensureLoaded();
  const agent = store.agents.find((a) => a.id === agentId);
  if (!agent) return { ok: false, status: 404, error: 'Agent not found.' };
  if (!canViewerAccessAgent(agent, reporterId)) {
    return { ok: false, status: 403, error: 'Agent not accessible.' };
  }
  const cleanDetails = details.trim().slice(0, 500);
  if (cleanDetails.length < 5) {
    return { ok: false, status: 400, error: 'Provide a brief reason (at least 5 characters) for your report.' };
  }
  const report: MarketplaceAgentReport = {
    id: `rpt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    reporterId,
    reason,
    details: cleanDetails,
    createdAt: new Date().toISOString(),
  };
  agent.reports.unshift(report);
  agent.updatedAt = report.createdAt;
  persistStore();
  return { ok: true, reportCount: agent.reports.length };
}
