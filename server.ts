import crypto from 'crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  cancelGeminiRequest,
  executeAgentTask,
  generateWorkPlan,
  getAIMetrics,
  getProviderStatus,
  mapUpstreamError,
  validateAgentOutput,
  validateGeminiApiKey,
} from './server/aiEngine.ts';
import {
  createAuthMiddleware,
  extractBearerToken,
  getRequestCaller,
  verifyFirebaseIdToken,
  verifyWorkspaceMembership,
} from './server/authMiddleware.ts';
import {
  getBYOKStatusForUser,
  looksLikeGeminiKey,
  removeBYOKForUser,
  storeValidatedBYOKForUser,
} from './server/byokStore.ts';
import {
  authorizeWorkspaceAction,
  isValidWorkspaceAction,
} from './server/collabAuth.ts';
import {
  cancelWorkflowExecution,
  decideWorkflowApproval,
  deleteWorkflowRecord,
  duplicateWorkflowRecord,
  emitWorkspaceWorkflowEvent,
  executeWorkflowRun,
  generateWorkflowFromPrompt,
  getWorkspaceWorkflowState,
  pauseWorkflowExecution,
  registerSecretMetadata,
  resumeWorkflowExecution,
  retryFailedExecution,
  saveWorkflowRecord,
  setWorkflowActiveState,
  upsertScheduleRecord,
  validateWorkflowGraph,
} from './server/workflowEngine.ts';
import {
  addAgentMemory,
  deleteAgentMemory,
  formatAgentMemoryContext,
  listAgentMemory,
} from './server/agentMemoryStore.ts';
import {
  createWebhook,
  deleteWebhook,
  getIntegrationsStatus,
  listWebhooks,
  markWebhookTriggered,
  verifyWebhookSecret,
} from './server/integrationsStore.ts';
import {
  cancelRecoveryAttempt,
  createIncident,
  decideRepairApproval,
  diagnoseFailure,
  getWorkspaceDoctorState,
  requestRepairApproval,
  rollbackRepairApproval,
  runSafeRecoveryRetry,
  scanWorkspaceFailures,
  updateIncident,
  updateMonitoringSettings,
} from './server/workflowDoctor.ts';
import {
  MAX_MEETING_PARTICIPANTS,
  MAX_MEETING_TURNS,
  type VoiceTranscriptTurn,
  type VoiceWorkspaceContext,
  getVoiceStatus,
  processIndividualAgentTurn,
  processVoiceCommandOrManagerTurn,
  runTeamMeetingTurn,
} from './server/voiceEngine.ts';
import {
  executeAgentSkill,
  getAgentSkillById,
  listAgentSkills,
} from './server/agentSkills.ts';
import {
  MARKETPLACE_CATEGORIES,
  SAFE_AGENT_PERMISSIONS,
  canViewerAccessAgent,
  createCustomMarketplaceAgent,
  deleteCustomMarketplaceAgent,
  duplicateMarketplaceAgent,
  getMarketplaceAgentRecord,
  listMarketplaceAgents,
  rateMarketplaceAgent,
  recordAgentInstall,
  recordAgentVerifiedExecution,
  reportMarketplaceAgent,
  toPublicView,
  updateCustomMarketplaceAgent,
} from './server/marketplaceStore.ts';
import {
  INTEGRATION_CENTER_CATEGORIES,
  createCustomConnection,
  deleteCustomConnection,
  disconnectCustomConnection,
  getAIToolsSummary,
  getFullIntegrationCatalog,
  listCustomConnections,
  listIntegrationLogs,
  reconnectCustomConnection,
  recordIntegrationLog,
  runCustomConnectionRequest,
} from './server/integrationsCenter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

// Reject unexpected dangerous payloads and set baseline security headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// ---------------------------------------------------------------------------
// In-Memory Auth Store (scrypt + random salt + timingSafeEqual)
// Note: Firebase setup was declined by user; this provides honest local demo
// authentication for the current server runtime with no plaintext passwords.
// ---------------------------------------------------------------------------
interface StoredUser {
  id: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  role: 'Owner';
  createdAt: string;
}

interface SessionRecord {
  userId: string;
  createdAt: number;
}

const usersByEmail = new Map<string, StoredUser>();
const usersById = new Map<string, StoredUser>();
const activeSessions = new Map<string, SessionRecord>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 24;

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, storedHex: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(storedHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function safeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 120) return null;
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(trimmed) ? trimmed : null;
}

function safeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    authMode: 'local_session' as const,
  };
}

function getAuthToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 && token.length <= 128 ? token : null;
}

function resolveLocalSession(token: string) {
  const session = activeSessions.get(token);
  if (!session || Date.now() - session.createdAt > SESSION_TTL_MS) {
    activeSessions.delete(token);
    return null;
  }
  const user = usersById.get(session.userId);
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

const requireVerifiedAuth = createAuthMiddleware(resolveLocalSession);

async function resolveOptionalCallerUid(req: Request): Promise<string | undefined> {
  const token = extractBearerToken(req);
  if (!token) return undefined;
  const local = resolveLocalSession(token);
  if (local) return local.id;
  try {
    const fb = await verifyFirebaseIdToken(token);
    return fb?.uid;
  } catch {
    return undefined;
  }
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = getAuthToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const session = activeSessions.get(token);
  if (!session || Date.now() - session.createdAt > SESSION_TTL_MS) {
    activeSessions.delete(token);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const user = usersById.get(session.userId);
  if (!user) {
    res.status(401).json({ error: 'Account session invalid.' });
    return;
  }
  (req as Request & { authUser?: StoredUser; authToken?: string }).authUser = user;
  (req as Request & { authUser?: StoredUser; authToken?: string }).authToken = token;
  next();
}

// ---------------------------------------------------------------------------
// AI Provider Abstraction Layer
// Phase 1 uses DemoPlannerProvider so no paid AI API key is required.
// LiveProvider remains intentionally disconnected until configured server-side.
// ---------------------------------------------------------------------------
interface PlannedAgentSpec {
  tempId: string;
  name: string;
  role: string;
  department: string;
  description: string;
  responsibilities: string[];
  tools: string[];
  permissions: string[];
  dailyTaskLimit: number;
  monthlyCreditCap: number;
  requiresApprovalForExternal: boolean;
  selected: boolean;
}

interface TeamPlanProvider {
  id: 'demo_planner_engine';
  isLiveAI: false;
  plan(prompt: string): {
    engine: 'demo_planner_engine';
    isLiveAI: false;
    industryDetected: string;
    summary: string;
    originalPrompt: string;
    agents: PlannedAgentSpec[];
    generatedAt: string;
  };
}

function detectDomain(prompt: string): {
  label: string;
  researchFocus: string;
  marketingFocus: string;
  designFocus: string;
  supportFocus: string;
  analyticsFocus: string;
} {
  const p = prompt.toLowerCase();
  if (/(cloth|apparel|fashion|store|e-commerce|ecommerce|shopify|retail|merch|brand)/.test(p)) {
    return {
      label: 'E-Commerce & Apparel Retail',
      researchFocus: 'seasonal apparel trends, fabric suppliers, and competitor pricing',
      marketingFocus: 'collection launch campaigns, social lookbooks, and email retention flows',
      designFocus: 'product page visual briefs, banner layouts, and campaign moodboards',
      supportFocus: 'sizing guidance, order status drafts, and return policy resolution',
      analyticsFocus: 'SKU sell-through, margin tracking, and campaign conversion cohorts',
    };
  }
  if (/(saas|software|app|platform|b2b|startup|developer|api|product)/.test(p)) {
    return {
      label: 'B2B Software & SaaS',
      researchFocus: 'buyer personas, feature gap analysis, and competitive positioning',
      marketingFocus: 'product launch messaging, developer docs copy, and funnel campaigns',
      designFocus: 'interface specification briefs, onboarding flows, and landing graphics',
      supportFocus: 'technical troubleshooting drafts, bug triage, and onboarding guides',
      analyticsFocus: 'activation funnels, retention cohorts, and trial-to-paid metrics',
    };
  }
  if (/(agency|client|consult|freelanc|studio|creative|marketing)/.test(p)) {
    return {
      label: 'Digital Agency & Client Services',
      researchFocus: 'client industry briefs, audience insights, and market benchmarks',
      marketingFocus: 'proposal decks, pitch narratives, and outbound content sequences',
      designFocus: 'brand kit concepts, client slide templates, and social asset specs',
      supportFocus: 'client status updates, intake checklists, and feedback consolidation',
      analyticsFocus: 'project margin health, deliverable velocity, and retainer forecasting',
    };
  }
  if (/(content|youtube|podcast|creator|media|newsletter|video|social)/.test(p)) {
    return {
      label: 'Creator & Media Studio',
      researchFocus: 'trending topic angles, audience Q&A signals, and guest background briefs',
      marketingFocus: 'multi-channel distribution schedules, newsletter drafts, and hooks',
      designFocus: 'thumbnail concepts, visual brand templates, and carousel storyboards',
      supportFocus: 'community comment triage, sponsorship inquiries, and FAQ responses',
      analyticsFocus: 'watch retention patterns, subscriber growth, and sponsor ROI tracking',
    };
  }
  return {
    label: 'General Business Operations',
    researchFocus: 'market benchmarks, vendor comparisons, and customer demand signals',
    marketingFocus: 'messaging frameworks, launch calendars, and outbound email drafts',
    designFocus: 'brand asset briefs, presentation layouts, and campaign visuals',
    supportFocus: 'customer inquiry drafts, ticket categorization, and help center updates',
    analyticsFocus: 'weekly KPI summaries, cost monitoring, and operational bottlenecks',
  };
}

const demoPlannerProvider: TeamPlanProvider = {
  id: 'demo_planner_engine',
  isLiveAI: false,
  plan(prompt: string) {
    const domain = detectDomain(prompt);
    const now = Date.now();
    const agents: PlannedAgentSpec[] = [
      {
        tempId: `prop-${now}-1`,
        name: 'Orchestra Manager',
        role: 'AI Manager',
        department: 'Command',
        description: `Coordinates task handoffs, approval queues, and priority sequencing for your ${domain.label} workforce.`,
        responsibilities: [
          'Break down business goals into structured subtasks',
          'Route work across specialist agents and human owners',
          'Flag external actions for mandatory human approval',
          'Compile daily execution readiness briefings',
        ],
        tools: ['Task Router', 'Approval Queue', 'Workspace Knowledge', 'Audit Logger'],
        permissions: ['Read workspace state', 'Create draft tasks', 'Request human review'],
        dailyTaskLimit: 25,
        monthlyCreditCap: 400,
        requiresApprovalForExternal: true,
        selected: true,
      },
      {
        tempId: `prop-${now}-2`,
        name: 'Signal Scout',
        role: 'Research Agent',
        department: 'Intelligence',
        description: `Structured planning specialist focused on ${domain.researchFocus}.`,
        responsibilities: [
          `Synthesize briefs on ${domain.researchFocus}`,
          'Maintain competitor feature and pricing comparison tables',
          'Prepare source-cited opportunity memos for team review',
        ],
        tools: ['Brief Builder', 'Competitor Matrix', 'Document Reader'],
        permissions: ['Read workspace documents', 'Save draft research notes'],
        dailyTaskLimit: 18,
        monthlyCreditCap: 250,
        requiresApprovalForExternal: true,
        selected: true,
      },
      {
        tempId: `prop-${now}-3`,
        name: 'Campaign Architect',
        role: 'Marketing Agent',
        department: 'Growth',
        description: `Plans and drafts ${domain.marketingFocus} before human sign-off.`,
        responsibilities: [
          `Draft ${domain.marketingFocus}`,
          'Adapt approved messaging across email, web, and social formats',
          'Check brand voice consistency across campaign assets',
        ],
        tools: ['Copy Workspace', 'Campaign Calendar', 'Brand Voice Rules'],
        permissions: ['Read brand guidelines', 'Draft campaigns (no direct publish)'],
        dailyTaskLimit: 20,
        monthlyCreditCap: 300,
        requiresApprovalForExternal: true,
        selected: true,
      },
      {
        tempId: `prop-${now}-4`,
        name: 'Atelier Spec Lead',
        role: 'Design Agent',
        department: 'Creative',
        description: `Produces structured ${domain.designFocus} aligned with visual standards.`,
        responsibilities: [
          `Generate ${domain.designFocus}`,
          'Review layout hierarchies and copy lengths for clarity',
          'Hand off structured creative briefs to human designers',
        ],
        tools: ['Creative Brief Studio', 'Brand Token Library', 'Asset Checklist'],
        permissions: ['Read asset metadata', 'Create design specs'],
        dailyTaskLimit: 15,
        monthlyCreditCap: 220,
        requiresApprovalForExternal: true,
        selected: true,
      },
      {
        tempId: `prop-${now}-5`,
        name: 'Care Desk Assistant',
        role: 'Customer Support Agent',
        department: 'Operations',
        description: `Prepares accurate responses for ${domain.supportFocus} pending reviewer approval.`,
        responsibilities: [
          `Draft replies covering ${domain.supportFocus}`,
          'Classify incoming inquiries by urgency and policy impact',
          'Escalate refunds, legal notices, or exceptions to humans',
        ],
        tools: ['Help Center Index', 'Reply Draft Queue', 'Escalation Router'],
        permissions: ['Read FAQ docs', 'Stage replies (external send locked)'],
        dailyTaskLimit: 35,
        monthlyCreditCap: 300,
        requiresApprovalForExternal: true,
        selected: true,
      },
      {
        tempId: `prop-${now}-6`,
        name: 'Ledger Analyst',
        role: 'Business Analyst',
        department: 'Analytics',
        description: `Tracks ${domain.analyticsFocus} and highlights weekly cost efficiency trends.`,
        responsibilities: [
          `Summarize ${domain.analyticsFocus}`,
          'Track credit utilization and flag threshold warnings',
          'Prepare executive decision tables with variance notes',
        ],
        tools: ['Metrics Workspace', 'CSV Schema Checker', 'Credit Ledger'],
        permissions: ['Read workspace KPIs', 'Generate summary reports'],
        dailyTaskLimit: 12,
        monthlyCreditCap: 200,
        requiresApprovalForExternal: true,
        selected: true,
      },
    ];

    return {
      engine: 'demo_planner_engine',
      isLiveAI: false,
      industryDetected: domain.label,
      summary: `Demo Agent-Planning Engine drafted a 6-role blueprint tailored for ${domain.label}. No live LLM API was called and no agents are created until you approve.`,
      originalPrompt: prompt,
      agents,
      generatedAt: new Date().toISOString(),
    };
  },
};

// ---------------------------------------------------------------------------
// API Routes
// ---------------------------------------------------------------------------
app.get('/api/health', async (req: Request, res: Response) => {
  const callerUid = await resolveOptionalCallerUid(req);
  const aiStatus = getProviderStatus(callerUid);
  res.json({
    status: 'ok',
    authMode: 'Firebase Auth (RS256 verified) + Local scrypt session',
    databaseMode: 'Local workspace cache + Firestore SDK configured',
    aiProvider: aiStatus.configured
      ? `Gemini (${aiStatus.model}) — centralized server queue`
      : 'Unconfigured (Demo Simulated Mode available)',
    aiProviderStatus: aiStatus,
    executionBackendConnected: aiStatus.configured,
    firebaseConnected: false,
    emailDeliveryConnected: false,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/ai/status', async (req: Request, res: Response) => {
  const callerUid = await resolveOptionalCallerUid(req);
  res.json(getProviderStatus(callerUid));
});

// Central AI Usage & Cost Metrics (Authenticated + Workspace-Verified + User-Scoped)
app.get('/api/ai/metrics', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId query parameter is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json(getAIMetrics(workspaceId, caller.uid));
});

// Cancel Queued or In-Flight AI Request (Owner-Verified)
app.post('/api/ai/requests/:requestId/cancel', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const requestId = safeText(req.params.requestId, 120);
  if (!requestId) {
    res.status(400).json({ error: 'Valid requestId is required.' });
    return;
  }
  const result = cancelGeminiRequest(requestId, caller.uid);
  if (result.status === 'forbidden') {
    res.status(403).json({ error: 'You cannot cancel another user’s request.' });
    return;
  }
  res.status(result.cancelled ? 200 : 404).json(result);
});

// BYOK — Encrypted Server-Side API Key Settings (Isolated Per Authenticated User)
app.get('/api/byok/status', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  res.json(getBYOKStatusForUser(caller.uid));
});

app.post('/api/byok/connect', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const candidate = looksLikeGeminiKey(req.body?.apiKey);
  if (!candidate) {
    res.status(400).json({
      code: 'INVALID_KEY_FORMAT',
      error: 'Enter a valid Gemini API key (20–200 characters, no spaces).',
    });
    return;
  }

  const validation = await validateGeminiApiKey(candidate);
  if (!validation.valid) {
    res.status(400).json({
      code: validation.code || 'KEY_VALIDATION_FAILED',
      error: validation.error || 'Server-side validation failed for this API key.',
    });
    return;
  }

  const status = storeValidatedBYOKForUser(caller.uid, candidate, validation.model);
  console.log(`[BYOK] Connected validated key for user=${caller.uid} model=${validation.model}`);
  res.status(201).json(status);
});

app.delete('/api/byok/disconnect', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  removeBYOKForUser(caller.uid);
  console.log(`[BYOK] Removed key for user=${caller.uid}`);
  res.json(getBYOKStatusForUser(caller.uid));
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const email = safeEmail(req.body?.email);
  const name = safeText(req.body?.name, 80);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (name.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }
  if (usersByEmail.has(email)) {
    res.status(409).json({ error: 'An account with this email already exists in this session.' });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const user: StoredUser = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    name,
    email,
    salt,
    passwordHash: hashPassword(password, salt),
    role: 'Owner',
    createdAt: new Date().toISOString(),
  };

  usersByEmail.set(email, user);
  usersById.set(user.id, user);

  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { userId: user.id, createdAt: Date.now() });

  res.status(201).json({
    token,
    user: sanitizeUser(user),
    note: 'Account created in local server memory with scrypt password hashing.',
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const email = safeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = usersByEmail.get(email);
  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password for this session.' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { userId: user.id, createdAt: Date.now() });

  res.json({
    token,
    user: sanitizeUser(user),
  });
});

app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
  const authUser = (req as Request & { authUser?: StoredUser }).authUser!;
  res.json({ user: sanitizeUser(authUser) });
});

app.post('/api/auth/logout', requireAuth, (req: Request, res: Response) => {
  const authToken = (req as Request & { authToken?: string }).authToken;
  if (authToken) activeSessions.delete(authToken);
  res.json({ ok: true });
});

app.post('/api/planner/propose-team', (req: Request, res: Response) => {
  const prompt = safeText(req.body?.description, 1000);
  if (prompt.length < 10) {
    res.status(400).json({
      error: 'Please describe your desired team in at least 10 characters.',
    });
    return;
  }
  const proposal = demoPlannerProvider.plan(prompt);
  res.json(proposal);
});

// Phase 2: AI Manager Execution Plan Generator (Live calls require auth + central queue)
app.post('/api/manager/plan', async (req: Request, res: Response) => {
  const objective = safeText(req.body?.objective, 1500);
  const mode = req.body?.mode === 'demo_simulated' ? 'demo_simulated' : 'live';
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const requestId = safeText(req.body?.requestId || req.body?.idempotencyKey, 120) || undefined;
  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents
    .slice(0, 20)
    .filter((a: unknown): a is { id: string; name: string; role: string; description?: string } => {
      if (!a || typeof a !== 'object') return false;
      const rec = a as Record<string, unknown>;
      return typeof rec.id === 'string' && typeof rec.name === 'string' && typeof rec.role === 'string';
    })
    .map((a: { id: string; name: string; role: string; description?: string }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      description: safeText(a.description, 240),
    }));

  if (objective.length < 10) {
    res.status(400).json({ error: 'Please describe your work objective in at least 10 characters.' });
    return;
  }

  let userId = 'demo-simulated';
  if (mode === 'live') {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (!membership.allowed) {
      res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
      return;
    }
    userId = caller.uid;
  }

  try {
    const plan = await generateWorkPlan(objective, availableAgents, mode, {
      requestId,
      userId,
      workspaceId,
    });
    res.json(plan);
  } catch (err) {
    const mapped = mapUpstreamError(err);
    const meta = err as { retryCount?: number; queueWaitMs?: number };
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(mapped.status).json({
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
      retryCount: meta?.retryCount ?? 0,
      queueWaitMs: meta?.queueWaitMs ?? 0,
    });
  }
});

// Phase 2: Sequential Specialized Agent Task Execution Engine (Central Queue + Auth)
app.post('/api/execution/run-task', async (req: Request, res: Response) => {
  const taskId = safeText(req.body?.taskId, 80);
  const taskTitle = safeText(req.body?.taskTitle, 180);
  const taskDescription = safeText(req.body?.taskDescription, 2000);
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const requestId = safeText(req.body?.requestId || req.body?.idempotencyKey, 120) || taskId;
  const mode = req.body?.mode === 'demo_simulated' ? 'demo_simulated' : 'live';
  const requiresHumanApproval = Boolean(req.body?.requiresHumanApproval);
  const approvalGranted = Boolean(req.body?.approvalGranted);
  const rawAgent = req.body?.agent && typeof req.body.agent === 'object' ? req.body.agent : {};

  if (!taskId || taskTitle.length < 2) {
    res.status(400).json({ error: 'Valid taskId and taskTitle (at least 2 characters) are required.' });
    return;
  }

  if (taskDescription.length < 3) {
    res.status(400).json({ error: 'Provide clear task instructions (taskDescription must be at least 3 characters).' });
    return;
  }

  if (requiresHumanApproval && !approvalGranted) {
    res.status(403).json({
      code: 'HUMAN_APPROVAL_REQUIRED',
      error:
        'This task is flagged as requiring human approval before execution (external, publishing, financial, or irreversible action). Approve it first.',
    });
    return;
  }

  let userId = 'demo-simulated';
  if (mode === 'live') {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (!membership.allowed) {
      res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
      return;
    }
    userId = caller.uid;
  }

  const rawDeps = Array.isArray(req.body?.dependencyOutputs) ? req.body.dependencyOutputs : [];
  const dependencyOutputs = rawDeps
    .slice(0, 6)
    .filter((d: unknown): d is { taskTitle: string; agentName: string; output: string } => {
      if (!d || typeof d !== 'object') return false;
      const r = d as Record<string, unknown>;
      return typeof r.output === 'string' && typeof r.taskTitle === 'string';
    })
    .map((d: { taskTitle: string; agentName: string; output: string }) => ({
      taskTitle: safeText(d.taskTitle, 140),
      agentName: safeText(d.agentName, 80) || 'Specialist Agent',
      output: d.output.slice(0, 3500),
    }));

  const agentId = safeText((rawAgent as Record<string, unknown>).id, 80);
  const agentName = safeText((rawAgent as Record<string, unknown>).name, 80) || 'Specialist Agent';
  const agentRole = safeText((rawAgent as Record<string, unknown>).role, 80) || 'Research Agent';
  const agentInstructions =
    safeText((rawAgent as Record<string, unknown>).instructions, 1600) ||
    'Provide structured, accurate, concise deliverables for human review.';
  const rawCaps = (rawAgent as Record<string, unknown>).capabilities;
  const agentCapabilities = Array.isArray(rawCaps)
    ? rawCaps.filter((c): c is string => typeof c === 'string').slice(0, 12).map((c) => safeText(c, 80))
    : ['Structured analysis', 'Draft deliverable generation'];
  const agentMemoryContext = agentId ? formatAgentMemoryContext(workspaceId, agentId) : '';

  try {
    const result = await executeAgentTask({
      taskId,
      requestId,
      userId,
      workspaceId,
      taskTitle,
      taskDescription,
      agentName,
      agentRole,
      agentInstructions,
      agentCapabilities,
      agentMemoryContext: agentMemoryContext || undefined,
      dependencyOutputs,
      revisionInstructions: safeText(req.body?.revisionInstructions, 1200) || undefined,
      mode,
    });
    res.json(result);
  } catch (err) {
    const mapped = mapUpstreamError(err);
    const meta = err as { retryCount?: number; queueWaitMs?: number };
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(mapped.status).json({
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
      retryCount: meta?.retryCount ?? 0,
      queueWaitMs: meta?.queueWaitMs ?? 0,
    });
  }
});

// Deterministic Output Validation & Quality Gate (optional batch support for AI Manager)
app.post('/api/execution/validate-output', (req: Request, res: Response) => {
  const taskTitle = safeText(req.body?.taskTitle, 200);
  const outputText = typeof req.body?.outputText === 'string' ? req.body.outputText.slice(0, 30000) : '';
  const objective = safeText(req.body?.objective, 1000);
  const taskDescription = safeText(req.body?.taskDescription, 2000);
  const expectedFormat =
    req.body?.expectedFormat === 'json' || req.body?.expectedFormat === 'bullet_summary'
      ? req.body.expectedFormat
      : 'markdown';
  const isSimulated = Boolean(req.body?.isSimulated);

  if (!taskTitle || taskTitle.length < 2) {
    res.status(400).json({ error: 'taskTitle (at least 2 characters) is required for validation.' });
    return;
  }
  if (!outputText.trim()) {
    res.status(400).json({ error: 'outputText is required for validation.' });
    return;
  }

  const report = validateAgentOutput({
    objective,
    taskTitle,
    taskDescription,
    outputText,
    expectedFormat,
    isSimulated,
  });
  res.json(report);
});

// Phase 3: Server-Side RBAC & Collaboration Endpoints
app.post('/api/collab/authorize', (req: Request, res: Response) => {
  const { actorRole, action, targetRole } = req.body || {};
  if (!isValidWorkspaceAction(action)) {
    res.status(400).json({ allowed: false, error: 'Unknown workspace action.' });
    return;
  }
  const decision = authorizeWorkspaceAction(actorRole, action, targetRole);
  res.status(decision.allowed ? 200 : 403).json(decision);
});

app.post('/api/collab/invitations', (req: Request, res: Response) => {
  const actorRole = req.body?.actorRole;
  const role = safeText(req.body?.role, 32) || 'Member';
  const authz = authorizeWorkspaceAction(actorRole, 'invite_member', role);
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }

  const email = safeEmail(req.body?.email);
  const name = safeText(req.body?.name, 80);
  if (!email) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (name.length < 2) {
    res.status(400).json({ error: 'Enter the invitee full name (at least 2 characters).' });
    return;
  }

  res.status(201).json({
    id: `inv_${crypto.randomBytes(6).toString('hex')}`,
    email,
    name,
    role,
    status: 'Pending In-App',
    deliveryMode: 'in_app_only',
    emailSent: false,
    note: 'Invitation record created in workspace queue. No outbound email was sent because no email delivery provider is configured.',
    createdAt: new Date().toISOString(),
  });
});

app.post('/api/collab/reviews', (req: Request, res: Response) => {
  const actorRole = req.body?.actorRole;
  const authz = authorizeWorkspaceAction(actorRole, 'review_work');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }

  const decision = req.body?.decision;
  const notes = safeText(req.body?.notes, 1000);
  const revisionInstructions = safeText(req.body?.revisionInstructions, 1200);
  if (!['Approved', 'Rejected', 'Changes Requested'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be Approved, Rejected, or Changes Requested.' });
    return;
  }
  if ((decision === 'Rejected' || decision === 'Changes Requested') && notes.length < 3 && revisionInstructions.length < 3) {
    res.status(400).json({ error: 'Provide feedback or revision instructions when rejecting or requesting changes.' });
    return;
  }

  res.status(201).json({
    ok: true,
    decision,
    notes,
    revisionInstructions: revisionInstructions || undefined,
    verifiedRole: authz.actorRole,
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/collab/messages', (req: Request, res: Response) => {
  const actorRole = req.body?.actorRole;
  const authz = authorizeWorkspaceAction(actorRole, 'send_message');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }

  const body = safeText(req.body?.body, 2000);
  if (!body) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  res.status(201).json({
    id: `msg_${crypto.randomBytes(6).toString('hex')}`,
    body,
    deliveryMode: 'local_workspace_only',
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// Phase 4: Intelligent Automation Execution Engine Routes
// ---------------------------------------------------------------------------
app.get('/api/workflows/state', (req: Request, res: Response) => {
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  res.json(getWorkspaceWorkflowState(workspaceId));
});

app.post('/api/workflows/validate', (req: Request, res: Response) => {
  const nodes = Array.isArray(req.body?.nodes) ? req.body.nodes : [];
  const edges = Array.isArray(req.body?.edges) ? req.body.edges : [];
  const name = safeText(req.body?.name, 120) || 'Untitled Workflow';
  const result = validateWorkflowGraph({ name, nodes, edges });
  res.json({
    valid: result.valid,
    workflowName: name,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    hasExternalAction: result.hasExternalAction,
    executionBackendConnected: true,
    backgroundSchedulerActive: false,
    executionStatus: result.valid ? 'validated_ready' : 'validation_failed',
    message: result.valid
      ? result.hasExternalAction
        ? 'Graph validated, but external action nodes will be blocked until connectors are configured.'
        : 'Workflow graph passed all Phase 4 sequential, condition, and AI node validation checks.'
      : 'Workflow validation found issues that must be resolved before activation or execution.',
    issues: result.issues,
    warnings: result.warnings,
    validatedAt: new Date().toISOString(),
  });
});

app.post('/api/workflows/save', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_workflows');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const name = safeText(req.body?.name, 120);
  if (name.length < 2) {
    res.status(400).json({ error: 'Workflow name must be at least 2 characters.' });
    return;
  }
  const nodes = Array.isArray(req.body?.nodes) ? req.body.nodes : [];
  const edges = Array.isArray(req.body?.edges) ? req.body.edges : [];
  const saved = saveWorkflowRecord({
    id: safeText(req.body?.id, 80) || undefined,
    workspaceId,
    name,
    description: safeText(req.body?.description, 400),
    triggerType: req.body?.triggerType,
    maxRetries: Number(req.body?.maxRetries ?? 2),
    timeoutSeconds: Number(req.body?.timeoutSeconds ?? 30),
    executionMode: req.body?.executionMode === 'live' ? 'live' : 'demo_simulated',
    executionStrategy: req.body?.executionStrategy === 'parallel' ? 'parallel' : 'sequential',
    nodes,
    edges,
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    templateId: safeText(req.body?.templateId, 80) || undefined,
  });
  res.status(201).json({ workflow: saved, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/duplicate', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_workflows');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const copy = duplicateWorkflowRecord(
    req.params.id,
    workspaceId,
    safeText(req.body?.actorName, 80) || 'Owner'
  );
  if (!copy) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  res.status(201).json({ workflow: copy, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/activate', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'activate_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = setWorkflowActiveState(req.params.id, workspaceId, true);
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ workflow: out.workflow, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/deactivate', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'activate_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = setWorkflowActiveState(req.params.id, workspaceId, false);
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ workflow: out.workflow, state: getWorkspaceWorkflowState(workspaceId) });
});

app.delete('/api/workflows/:id', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole || req.query.actorRole, 'activate_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80);
  const removed = deleteWorkflowRecord(req.params.id, workspaceId);
  if (!removed) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  res.json({ ok: true, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/execute', async (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'execute_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const mode = req.body?.mode === 'live' ? 'live' : 'demo_simulated';
  if (mode === 'live') {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (!membership.allowed) {
      res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
      return;
    }
  }
  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents.map(
    (a: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      instructions: safeText(a.instructions, 1200),
      capabilities: Array.isArray(a.capabilities) ? a.capabilities.slice(0, 10) : [],
    })
  );

  const out = await executeWorkflowRun({
    workflowId: req.params.id,
    workspaceId,
    triggerEvent: req.body?.triggerEvent || 'manual',
    payload: req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {},
    idempotencyKey: safeText(req.body?.idempotencyKey, 120) || undefined,
    mode,
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
    userId: mode === 'live' ? getRequestCaller(req)?.uid : undefined,
    availableAgents,
  });

  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.status(201).json({
    execution: out.execution,
    steps: out.steps,
    state: getWorkspaceWorkflowState(workspaceId),
  });
});

app.post('/api/workflows/events/emit', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const eventType = req.body?.eventType || 'workspace_event';
  const idempotencyKey = safeText(req.body?.idempotencyKey, 160) || `${workspaceId}-${eventType}-${Date.now()}`;
  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents.map(
    (a: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      instructions: safeText(a.instructions, 1200),
      capabilities: Array.isArray(a.capabilities) ? a.capabilities.slice(0, 10) : [],
    })
  );

  const result = await emitWorkspaceWorkflowEvent({
    workspaceId,
    eventType,
    idempotencyKey,
    summary: safeText(req.body?.summary, 240) || `Event: ${eventType}`,
    payload: req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {},
    actorName: safeText(req.body?.actorName, 80) || 'System',
    actorRole: safeText(req.body?.actorRole, 40) || 'Owner',
    availableAgents,
  });
  res.json({ ...result, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/retry', async (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'execute_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents.map(
    (a: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      instructions: safeText(a.instructions, 1200),
      capabilities: Array.isArray(a.capabilities) ? a.capabilities.slice(0, 10) : [],
    })
  );

  const wsStateForRetry = getWorkspaceWorkflowState(workspaceId);
  const execForRetry = wsStateForRetry.workflow_executions.find((e) => e.id === req.params.execId);
  let retryUserId: string | undefined;
  if (execForRetry?.executionMode === 'live') {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (!membership.allowed) {
      res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
      return;
    }
    retryUserId = caller.uid;
  }

  const out = await retryFailedExecution({
    executionId: req.params.execId,
    workspaceId,
    userId: retryUserId,
    availableAgents,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, steps: out.steps, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/cancel', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'execute_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = cancelWorkflowExecution(req.params.execId, workspaceId);
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/pause', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'execute_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = pauseWorkflowExecution(req.params.execId, workspaceId);
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/resume', async (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'execute_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const wsStateForResume = getWorkspaceWorkflowState(workspaceId);
  const execForResume = wsStateForResume.workflow_executions.find((e) => e.id === req.params.execId);
  let resumeUserId: string | undefined;
  if (execForResume?.executionMode === 'live') {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (!membership.allowed) {
      res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
      return;
    }
    resumeUserId = caller.uid;
  }
  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents.map(
    (a: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      instructions: safeText(a.instructions, 1200),
      capabilities: Array.isArray(a.capabilities) ? a.capabilities.slice(0, 10) : [],
    })
  );
  const out = await resumeWorkflowExecution({
    executionId: req.params.execId,
    workspaceId,
    userId: resumeUserId,
    availableAgents,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, steps: out.steps, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/approvals/:approvalId/decide', async (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'approve_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const decision = req.body?.decision;
  if (!['Approved', 'Rejected', 'Changes Requested'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be Approved, Rejected, or Changes Requested.' });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents.map(
    (a: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      instructions: safeText(a.instructions, 1200),
      capabilities: Array.isArray(a.capabilities) ? a.capabilities.slice(0, 10) : [],
    })
  );

  let approveUserId: string | undefined;
  if (decision === 'Approved') {
    const wsStateForApprove = getWorkspaceWorkflowState(workspaceId);
    const apForApprove = wsStateForApprove.workflow_approvals.find((a) => a.id === req.params.approvalId);
    const execForApprove = apForApprove
      ? wsStateForApprove.workflow_executions.find((e) => e.id === apForApprove.executionId)
      : undefined;
    if (execForApprove?.executionMode === 'live') {
      await new Promise<void>((resolve) => {
        requireVerifiedAuth(req, res, () => resolve());
      });
      if (res.headersSent) return;
      const caller = getRequestCaller(req)!;
      const membership = await verifyWorkspaceMembership(workspaceId, caller);
      if (!membership.allowed) {
        res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
        return;
      }
      approveUserId = caller.uid;
    }
  }

  const out = await decideWorkflowApproval({
    approvalId: req.params.approvalId,
    workspaceId,
    decision,
    comment: safeText(req.body?.comment, 800),
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
    userId: approveUserId,
    availableAgents,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({
    approval: out.approval,
    execution: out.execution,
    steps: out.steps,
    state: getWorkspaceWorkflowState(workspaceId),
  });
});

app.post('/api/workflows/schedules', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_workflows');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const workflowId = safeText(req.body?.workflowId, 80);
  if (!workflowId) {
    res.status(400).json({ error: 'workflowId is required.' });
    return;
  }
  const schedule = upsertScheduleRecord({
    workspaceId,
    workflowId,
    workflowName: safeText(req.body?.workflowName, 120) || 'Scheduled Workflow',
    frequency: ['once', 'daily', 'weekly'].includes(req.body?.frequency) ? req.body.frequency : 'daily',
    timeOfDay: safeText(req.body?.timeOfDay, 10) || '09:00',
    dayOfWeek: typeof req.body?.dayOfWeek === 'number' ? req.body.dayOfWeek : undefined,
    onceAt: safeText(req.body?.onceAt, 40) || undefined,
    timezone: safeText(req.body?.timezone, 64) || 'UTC',
    status: req.body?.status === 'Paused' ? 'Paused' : 'Manual Only',
  });
  res.status(201).json({ schedule, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/secrets-metadata', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_security');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const name = safeText(req.body?.name, 64);
  if (!name) {
    res.status(400).json({ error: 'Secret name is required.' });
    return;
  }
  const metadata = registerSecretMetadata({
    workspaceId,
    name,
    scope: safeText(req.body?.scope, 140),
  });
  res.status(201).json({ metadata, state: getWorkspaceWorkflowState(workspaceId) });
});

// Prompt-to-Workflow Generation (real Gemini in live mode; labeled deterministic blueprint in demo_simulated)
app.post('/api/workflows/generate-from-prompt', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const prompt = safeText(req.body?.prompt, 1200);
  const mode = req.body?.mode === 'live' ? 'live' : 'demo_simulated';
  if (prompt.length < 6) {
    res.status(400).json({ error: 'Please describe your automation in at least 6 characters.' });
    return;
  }

  let userId: string | undefined;
  if (mode === 'live') {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (!membership.allowed) {
      res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
      return;
    }
    userId = caller.uid;
  }

  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents
    .slice(0, 12)
    .filter((a: unknown): a is { id: string; name: string; role: string } => Boolean(a && typeof a === 'object'))
    .map((a: { id: string; name: string; role: string }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
    }));

  try {
    const result = await generateWorkflowFromPrompt({
      workspaceId,
      userId,
      prompt,
      mode,
      availableAgents,
    });
    res.status(201).json(result);
  } catch (err) {
    const mapped = mapUpstreamError(err);
    const explicitStatus = (err as { status?: number })?.status;
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(explicitStatus || mapped.status || 400).json({
      code: mapped.code,
      error: mapped.message || (err instanceof Error ? err.message : 'Workflow generation failed.'),
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

// ---------------------------------------------------------------------------
// Agent Memory & Context Management Routes
// ---------------------------------------------------------------------------
app.get('/api/agents/:agentId/memory', (req: Request, res: Response) => {
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const agentId = safeText(req.params.agentId, 80);
  if (!agentId) {
    res.status(400).json({ error: 'agentId is required.' });
    return;
  }
  res.json({ entries: listAgentMemory(workspaceId, agentId) });
});

app.post('/api/agents/:agentId/memory', (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const agentId = safeText(req.params.agentId, 80);
  const category = safeText(req.body?.category, 24) || 'fact';
  const content = safeText(req.body?.content, 600);
  const createdBy = safeText(req.body?.createdBy, 80) || 'Workspace Member';

  const result = addAgentMemory({ workspaceId, agentId, category, content, createdBy });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json({ entry: result.entry, entries: listAgentMemory(workspaceId, agentId) });
});

app.delete('/api/agents/:agentId/memory/:memoryId', (req: Request, res: Response) => {
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80);
  const agentId = safeText(req.params.agentId, 80);
  const memoryId = safeText(req.params.memoryId, 80);
  const deleted = deleteAgentMemory(workspaceId, agentId, memoryId);
  if (!deleted) {
    res.status(404).json({ error: 'Memory entry not found.' });
    return;
  }
  res.json({ ok: true, entries: listAgentMemory(workspaceId, agentId) });
});

// ---------------------------------------------------------------------------
// Global AI Agent Marketplace & Reusable Skills Routes
// ---------------------------------------------------------------------------
async function resolveOptionalCaller(req: Request): Promise<{
  uid: string;
  email: string;
  name: string;
  role: string;
  authSource: 'local_session' | 'firebase_auth';
  rawToken: string;
} | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  const local = resolveLocalSession(token);
  if (local) {
    return {
      uid: local.id,
      email: local.email,
      name: local.name,
      role: local.role,
      authSource: 'local_session',
      rawToken: token,
    };
  }
  try {
    const fb = await verifyFirebaseIdToken(token);
    if (fb) {
      return {
        uid: fb.uid,
        email: fb.email || '',
        name: fb.name,
        role: 'Member',
        authSource: 'firebase_auth',
        rawToken: token,
      };
    }
  } catch {
    return null;
  }
  return null;
}

app.get('/api/marketplace/skills', (_req: Request, res: Response) => {
  res.json({
    skills: listAgentSkills(),
    categories: MARKETPLACE_CATEGORIES,
    permissions: SAFE_AGENT_PERMISSIONS,
  });
});

app.post('/api/marketplace/skills/:skillId/execute', async (req: Request, res: Response) => {
  const skillId = safeText(req.params.skillId, 80);
  const input = req.body?.input && typeof req.body.input === 'object' && !Array.isArray(req.body.input)
    ? (req.body.input as Record<string, unknown>)
    : {};
  const rawPerms = Array.isArray(req.body?.grantedPermissions)
    ? req.body.grantedPermissions.filter((p: unknown): p is string => typeof p === 'string')
    : SAFE_AGENT_PERMISSIONS.map((p) => p.id);

  // If testing against a specific marketplace agent, enforce access control on private agents
  const agentId = safeText(req.body?.agentId, 100);
  let effectivePermissions = rawPerms;
  if (agentId) {
    const agent = getMarketplaceAgentRecord(agentId);
    if (!agent) {
      res.status(404).json({ error: 'Marketplace agent not found.' });
      return;
    }
    const optionalCaller = await resolveOptionalCaller(req);
    if (!canViewerAccessAgent(agent, optionalCaller?.uid)) {
      res.status(403).json({ code: 'PRIVATE_AGENT_FORBIDDEN', error: 'You do not have access to execute this private agent.' });
      return;
    }
    effectivePermissions = agent.permissions;
  }

  const result = executeAgentSkill(skillId, input, effectivePermissions);
  if (!result.ok) {
    const status =
      result.code === 'SKILL_NOT_FOUND'
        ? 404
        : result.code === 'PERMISSION_DENIED'
        ? 403
        : 400;
    res.status(status).json(result);
    return;
  }
  res.json(result);
});

app.get('/api/marketplace/agents', async (req: Request, res: Response) => {
  const caller = await resolveOptionalCaller(req);
  const search = safeText(String(req.query.search || ''), 120);
  const category = safeText(String(req.query.category || ''), 60);
  const rawVis = String(req.query.visibility || 'all');
  const visibility: 'all' | 'public' | 'mine' =
    rawVis === 'public' || rawVis === 'mine' ? rawVis : 'all';
  const verifiedOnly = String(req.query.verifiedOnly || '') === 'true';

  if (visibility === 'mine' && !caller) {
    res.status(401).json({ code: 'AUTH_REQUIRED', error: 'Sign in to view your private custom agents.' });
    return;
  }

  const agents = listMarketplaceAgents({
    viewerUid: caller?.uid || null,
    search,
    category,
    visibility,
    verifiedOnly,
  });

  res.json({
    agents,
    categories: MARKETPLACE_CATEGORIES,
    permissions: SAFE_AGENT_PERMISSIONS,
  });
});

app.get('/api/marketplace/agents/:id', async (req: Request, res: Response) => {
  const id = safeText(req.params.id, 100);
  const record = getMarketplaceAgentRecord(id);
  if (!record) {
    res.status(404).json({ error: 'Agent not found.' });
    return;
  }
  const caller = await resolveOptionalCaller(req);
  if (!canViewerAccessAgent(record, caller?.uid || null)) {
    res.status(403).json({ code: 'PRIVATE_AGENT_FORBIDDEN', error: 'This agent is private and accessible only to its owner.' });
    return;
  }
  res.json({ agent: toPublicView(record, caller?.uid || null) });
});

app.post('/api/marketplace/agents', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const result = createCustomMarketplaceAgent({
    ownerId: caller.uid,
    ownerDisplayName: caller.name,
    workspaceId: safeText(req.body?.workspaceId, 80) || 'ws-default',
    name: safeText(req.body?.name, 80),
    role: safeText(req.body?.role, 80),
    category: safeText(req.body?.category, 60),
    description: safeText(req.body?.description, 500),
    instructions: typeof req.body?.instructions === 'string' ? req.body.instructions : '',
    capabilities: req.body?.capabilities,
    supportedTasks: req.body?.supportedTasks,
    skillIds: req.body?.skillIds,
    inputRequirement: safeText(req.body?.inputRequirement, 300),
    outputRequirement: safeText(req.body?.outputRequirement, 300),
    permissions: req.body?.permissions,
    dailyTaskLimit: req.body?.dailyTaskLimit,
    monthlyCreditCap: req.body?.monthlyCreditCap,
    visibility: req.body?.visibility === 'public' ? 'public' : 'private',
    confirmPublicPermission: Boolean(req.body?.confirmPublicPermission),
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ agent: result.agent });
});

app.patch('/api/marketplace/agents/:id', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const id = safeText(req.params.id, 100);
  const result = updateCustomMarketplaceAgent(id, caller.uid, {
    name: req.body?.name !== undefined ? safeText(req.body.name, 80) : undefined,
    role: req.body?.role !== undefined ? safeText(req.body.role, 80) : undefined,
    category: req.body?.category !== undefined ? safeText(req.body.category, 60) : undefined,
    description: req.body?.description !== undefined ? safeText(req.body.description, 500) : undefined,
    instructions: typeof req.body?.instructions === 'string' ? req.body.instructions : undefined,
    capabilities: req.body?.capabilities,
    supportedTasks: req.body?.supportedTasks,
    skillIds: req.body?.skillIds,
    inputRequirement: req.body?.inputRequirement !== undefined ? safeText(req.body.inputRequirement, 300) : undefined,
    outputRequirement: req.body?.outputRequirement !== undefined ? safeText(req.body.outputRequirement, 300) : undefined,
    permissions: req.body?.permissions,
    dailyTaskLimit: req.body?.dailyTaskLimit,
    monthlyCreditCap: req.body?.monthlyCreditCap,
    visibility: req.body?.visibility === 'public' ? 'public' : req.body?.visibility === 'private' ? 'private' : undefined,
    confirmPublicPermission: Boolean(req.body?.confirmPublicPermission),
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ agent: result.agent });
});

app.post('/api/marketplace/agents/:id/duplicate', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const id = safeText(req.params.id, 100);
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const result = duplicateMarketplaceAgent(id, caller.uid, caller.name, workspaceId);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ agent: result.agent });
});

app.delete('/api/marketplace/agents/:id', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const id = safeText(req.params.id, 100);
  const result = deleteCustomMarketplaceAgent(id, caller.uid);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/marketplace/agents/:id/test', async (req: Request, res: Response) => {
  const id = safeText(req.params.id, 100);
  const agent = getMarketplaceAgentRecord(id);
  if (!agent) {
    res.status(404).json({ error: 'Agent not found.' });
    return;
  }

  const mode = req.body?.mode === 'live' ? 'live' : 'demo_simulated';
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const taskInput = safeText(req.body?.taskInput, 1800);
  if (taskInput.length < 5) {
    res.status(400).json({ error: 'Provide a test prompt of at least 5 characters.' });
    return;
  }

  let callerUid = 'demo-simulated';
  if (mode === 'live' || agent.visibility === 'private') {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    if (!canViewerAccessAgent(agent, caller.uid)) {
      res.status(403).json({ code: 'PRIVATE_AGENT_FORBIDDEN', error: 'Only the owner can test this private agent.' });
      return;
    }
    if (mode === 'live') {
      const membership = await verifyWorkspaceMembership(workspaceId, caller);
      if (!membership.allowed) {
        res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
        return;
      }
    }
    callerUid = caller.uid;
  }

  const skillSnippets = agent.skillIds
    .map((sid) => getAgentSkillById(sid))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .map((s) => `[Skill: ${s.name}] ${s.instructionSnippet}`)
    .join('\n');
  const combinedInstructions = skillSnippets
    ? `${agent.instructions}\n\n${skillSnippets}`.slice(0, 2600)
    : agent.instructions;

  try {
    const result = await executeAgentTask({
      taskId: `mkt-test-${agent.id}-${Date.now()}`,
      requestId: `mkt-test-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      userId: callerUid,
      workspaceId,
      taskTitle: `Marketplace Test: ${agent.name}`,
      taskDescription: taskInput,
      agentName: agent.name,
      agentRole: agent.role,
      agentInstructions: combinedInstructions,
      agentCapabilities: agent.capabilities,
      dependencyOutputs: [],
      mode,
    });
    const updated = recordAgentVerifiedExecution(agent.id, mode);
    res.json({
      result,
      agent: updated ? toPublicView(updated, callerUid === 'demo-simulated' ? null : callerUid) : null,
    });
  } catch (err) {
    const mapped = mapUpstreamError(err);
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(mapped.status).json({
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.post('/api/marketplace/agents/:id/install', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const id = safeText(req.params.id, 100);
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const result = recordAgentInstall(id, caller.uid, workspaceId);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ agent: result.agent });
});

app.post('/api/marketplace/agents/:id/rate', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const id = safeText(req.params.id, 100);
  const score = Number(req.body?.score);
  const comment = safeText(req.body?.comment, 400);
  const result = rateMarketplaceAgent(id, caller.uid, caller.name, score, comment);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ agent: result.agent });
});

app.post('/api/marketplace/agents/:id/report', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const id = safeText(req.params.id, 100);
  const allowedReasons = new Set(['unsafe_instructions', 'spam', 'misleading', 'inappropriate', 'other']);
  const rawReason = String(req.body?.reason || 'other');
  const reason = (allowedReasons.has(rawReason) ? rawReason : 'other') as
    | 'unsafe_instructions'
    | 'spam'
    | 'misleading'
    | 'inappropriate'
    | 'other';
  const details = safeText(req.body?.details, 500);
  const result = reportMarketplaceAgent(id, caller.uid, reason, details);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, reportCount: result.reportCount });
});

// ---------------------------------------------------------------------------
// Integrations Status & Signed Inbound Webhook Routes
// ---------------------------------------------------------------------------
app.get('/api/integrations/status', (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  res.json({ integrations: getIntegrationsStatus(caller?.uid) });
});

app.get('/api/integrations/webhooks', (req: Request, res: Response) => {
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  res.json({ webhooks: listWebhooks(workspaceId) });
});

app.post('/api/integrations/webhooks', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_workflows');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const name = safeText(req.body?.name, 100);
  const eventType = safeText(req.body?.eventType, 40) || 'workspace_event';
  const allowedEvents = new Set([
    'task_created',
    'task_status_changed',
    'project_created',
    'agent_task_completed',
    'human_approval_received',
    'workspace_event',
  ]);
  const safeEvent = (allowedEvents.has(eventType) ? eventType : 'workspace_event') as
    | 'task_created'
    | 'task_status_changed'
    | 'project_created'
    | 'agent_task_completed'
    | 'human_approval_received'
    | 'workspace_event';

  const out = createWebhook({
    workspaceId,
    name,
    eventType: safeEvent,
    createdBy: safeText(req.body?.createdBy, 80) || 'Owner',
  });
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.status(201).json({
    webhook: out.webhook,
    secret: out.secret,
    webhooks: listWebhooks(workspaceId),
    note: 'Save this secret now — it is hashed server-side and will not be displayed again.',
  });
});

app.delete('/api/integrations/webhooks/:hookId', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole || req.query.actorRole, 'manage_workflows');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80);
  const deleted = deleteWebhook(workspaceId, safeText(req.params.hookId, 80));
  if (!deleted) {
    res.status(404).json({ error: 'Webhook not found.' });
    return;
  }
  res.json({ ok: true, webhooks: listWebhooks(workspaceId) });
});

app.post('/api/webhooks/inbound/:hookId', async (req: Request, res: Response) => {
  const hookId = safeText(req.params.hookId, 80);
  const headerSecret = String(req.headers['x-taskverse-webhook-token'] || '').trim();
  const bearerSecret = extractBearerToken(req) || '';
  const presented = headerSecret || bearerSecret;

  const verification = verifyWebhookSecret(hookId, presented);
  if (!verification.ok) {
    res.status(verification.status).json({ error: verification.error });
    return;
  }

  const hook = verification.webhook;
  const payload = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const idempotencyKey =
    safeText(String(req.headers['x-idempotency-key'] || payload.idempotencyKey || ''), 140) ||
    `wh-${hook.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  const result = await emitWorkspaceWorkflowEvent({
    workspaceId: hook.workspaceId,
    eventType: hook.eventType,
    idempotencyKey,
    summary: `Inbound webhook "${hook.name}" (${hook.eventType})`,
    payload,
    actorName: `Webhook:${hook.name}`,
    actorRole: 'Owner',
    availableAgents: [],
  });
  markWebhookTriggered(hook.id);
  recordIntegrationLog({
    workspaceId: hook.workspaceId,
    integrationId: hook.id,
    integrationName: hook.name,
    action: 'webhook_trigger',
    status: 'success',
    httpStatus: 200,
    summary: `Dispatched "${hook.eventType}" to ${result.event.triggeredExecutionIds.length} workflow(s)${result.event.duplicateSkipped ? ' (duplicate skipped)' : ''}.`,
    actorName: `Webhook:${hook.name}`,
  });

  res.status(200).json({
    ok: true,
    webhookId: hook.id,
    workspaceId: hook.workspaceId,
    eventType: hook.eventType,
    matchedWorkflows: result.event.matchedWorkflowIds.length,
    triggeredExecutions: result.event.triggeredExecutionIds.length,
    duplicateSkipped: result.event.duplicateSkipped,
  });
});

// ---------------------------------------------------------------------------
// Global Integrations Center Routes (Catalog, Custom HTTPS APIs, Logs, AI Tools)
// ---------------------------------------------------------------------------
app.get('/api/integrations/catalog', async (req: Request, res: Response) => {
  const caller = await resolveOptionalCaller(req);
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const catalog = getFullIntegrationCatalog(workspaceId, caller?.uid);
  let customConnections: ReturnType<typeof listCustomConnections> = [];
  if (caller) {
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (membership.allowed) {
      customConnections = listCustomConnections(workspaceId);
    }
  }
  res.json({
    categories: INTEGRATION_CENTER_CATEGORIES,
    catalog,
    customConnections,
  });
});

app.get('/api/integrations/ai-tools', async (req: Request, res: Response) => {
  const caller = await resolveOptionalCaller(req);
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const summary = getAIToolsSummary(workspaceId, caller?.uid);
  if (!caller) {
    res.json({
      ...summary,
      availableTools: summary.availableTools.filter((t) => !t.id.startsWith('capi-')),
    });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  res.json(
    membership.allowed
      ? summary
      : { ...summary, availableTools: summary.availableTools.filter((t) => !t.id.startsWith('capi-')) }
  );
});

app.get('/api/integrations/logs', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  res.json({ logs: listIntegrationLogs(workspaceId) });
});

app.post('/api/integrations/custom', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const out = await createCustomConnection({
    workspaceId,
    ownerId: caller.uid,
    actorName: caller.name,
    name: safeText(req.body?.name, 80),
    category: safeText(req.body?.category, 60) || 'Custom APIs',
    description: safeText(req.body?.description, 300),
    baseUrl: safeText(req.body?.baseUrl, 500),
    method: safeText(req.body?.method, 10) || 'GET',
    authType: safeText(req.body?.authType, 20) || 'none',
    authHeaderName: safeText(req.body?.authHeaderName, 60),
    secretValue: typeof req.body?.secretValue === 'string' ? req.body.secretValue.slice(0, 1000) : '',
    defaultParams: req.body?.defaultParams && typeof req.body.defaultParams === 'object' ? req.body.defaultParams : undefined,
    permissions: req.body?.permissions,
    requiresApproval: typeof req.body?.requiresApproval === 'boolean' ? req.body.requiresApproval : undefined,
  });
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  res.status(201).json({ connection: out.connection });
});

app.post('/api/integrations/custom/:id/verify', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const out = await runCustomConnectionRequest({
    workspaceId,
    connectionId: safeText(req.params.id, 100),
    action: 'verify',
    actorName: caller.name,
    approvalGranted: true,
    queryParams: req.body?.queryParams,
    bodyPayload: req.body?.bodyPayload,
  });
  if (!out.ok) {
    res.status(out.status).json({ code: out.code, error: out.error, connection: out.connection });
    return;
  }
  res.json(out);
});

app.post('/api/integrations/custom/:id/execute', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const out = await runCustomConnectionRequest({
    workspaceId,
    connectionId: safeText(req.params.id, 100),
    action: 'execute',
    actorName: caller.name,
    approvalGranted: Boolean(req.body?.approvalGranted),
    queryParams: req.body?.queryParams,
    bodyPayload: req.body?.bodyPayload,
  });
  if (!out.ok) {
    res.status(out.status).json({ code: out.code, error: out.error, connection: out.connection });
    return;
  }
  res.json(out);
});

app.post('/api/integrations/custom/:id/disconnect', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const out = disconnectCustomConnection(workspaceId, safeText(req.params.id, 100), caller.name);
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  res.json(out);
});

app.post('/api/integrations/custom/:id/reconnect', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const out = reconnectCustomConnection(
    workspaceId,
    safeText(req.params.id, 100),
    typeof req.body?.secretValue === 'string' ? req.body.secretValue.slice(0, 1000) : '',
    caller.name
  );
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  res.json(out);
});

app.delete('/api/integrations/custom/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const deleted = deleteCustomConnection(workspaceId, safeText(req.params.id, 100), caller.name);
  if (!deleted) {
    res.status(404).json({ error: 'Integration connection not found.' });
    return;
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Phase 5: Self-Healing AI & Workflow Doctor Routes
// ---------------------------------------------------------------------------
app.get('/api/doctor/state', (req: Request, res: Response) => {
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  res.json(getWorkspaceDoctorState(workspaceId));
});

app.post('/api/doctor/scan', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'diagnose_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const scanResult = scanWorkspaceFailures(workspaceId);
  res.json({ ...scanResult, state: getWorkspaceDoctorState(workspaceId) });
});

app.post('/api/doctor/failures/:failureId/diagnose', async (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'diagnose_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const useAiAssist = Boolean(req.body?.useAiAssist);
  if (useAiAssist) {
    await new Promise<void>((resolve) => {
      requireVerifiedAuth(req, res, () => resolve());
    });
    if (res.headersSent) return;
    const caller = getRequestCaller(req)!;
    const membership = await verifyWorkspaceMembership(workspaceId, caller);
    if (!membership.allowed) {
      res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
      return;
    }
  }
  const out = await diagnoseFailure({
    failureId: req.params.failureId,
    workspaceId,
    useAiAssist,
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.status(201).json({
    diagnostic: out.diagnostic,
    suggestion: out.suggestion,
    state: getWorkspaceDoctorState(workspaceId),
  });
});

app.post('/api/doctor/repairs/:suggestionId/request-approval', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'propose_repair');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = requestRepairApproval({
    suggestionId: req.params.suggestionId,
    workspaceId,
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.status(201).json({ approval: out.approval, state: getWorkspaceDoctorState(workspaceId) });
});

app.post('/api/doctor/approvals/:approvalId/decide', async (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'approve_repair');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const decision = req.body?.decision;
  if (decision !== 'Approved' && decision !== 'Rejected') {
    res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = await decideRepairApproval({
    approvalId: req.params.approvalId,
    workspaceId,
    decision,
    comment: safeText(req.body?.comment, 800),
    runControlledTest: Boolean(req.body?.runControlledTest),
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({
    approval: out.approval,
    state: getWorkspaceDoctorState(workspaceId),
    workflowState: getWorkspaceWorkflowState(workspaceId),
  });
});

app.post('/api/doctor/approvals/:approvalId/rollback', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'rollback_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = rollbackRepairApproval({
    approvalId: req.params.approvalId,
    workspaceId,
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({
    approval: out.approval,
    state: getWorkspaceDoctorState(workspaceId),
    workflowState: getWorkspaceWorkflowState(workspaceId),
  });
});

app.post('/api/doctor/failures/:failureId/recover', async (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'execute_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents.map(
    (a: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      instructions: safeText(a.instructions, 1200),
      capabilities: Array.isArray(a.capabilities) ? a.capabilities.slice(0, 10) : [],
    })
  );
  const recoveryType = req.body?.recoveryType === 'safe_auto_retry' ? 'safe_auto_retry' : 'manual_retry';
  const out = await runSafeRecoveryRetry({
    failureId: req.params.failureId,
    workspaceId,
    recoveryType,
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
    availableAgents,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error, attempt: out.attempt, state: getWorkspaceDoctorState(workspaceId) });
    return;
  }
  res.json({
    attempt: out.attempt,
    state: getWorkspaceDoctorState(workspaceId),
    workflowState: getWorkspaceWorkflowState(workspaceId),
  });
});

app.post('/api/doctor/recoveries/:attemptId/cancel', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'execute_workflow');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const out = cancelRecoveryAttempt(
    req.params.attemptId,
    workspaceId,
    safeText(req.body?.actorName, 80) || 'Owner',
    authz.actorRole
  );
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ attempt: out.attempt, state: getWorkspaceDoctorState(workspaceId) });
});

app.post('/api/doctor/incidents', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_incidents');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const title = safeText(req.body?.title, 160);
  if (title.length < 3) {
    res.status(400).json({ error: 'Incident title must be at least 3 characters.' });
    return;
  }
  const severity = ['Low', 'Medium', 'High', 'Critical'].includes(req.body?.severity) ? req.body.severity : 'Medium';
  const inc = createIncident({
    workspaceId,
    title,
    severity,
    affectedWorkflowIds: Array.isArray(req.body?.affectedWorkflowIds) ? req.body.affectedWorkflowIds.slice(0, 10) : [],
    affectedWorkflowNames: Array.isArray(req.body?.affectedWorkflowNames) ? req.body.affectedWorkflowNames.slice(0, 10) : [],
    failureId: safeText(req.body?.failureId, 80) || undefined,
    assignedReviewer: safeText(req.body?.assignedReviewer, 80) || undefined,
    diagnosis: safeText(req.body?.diagnosis, 1200) || 'Pending investigation.',
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
  });
  res.status(201).json({ incident: inc, state: getWorkspaceDoctorState(workspaceId) });
});

app.patch('/api/doctor/incidents/:incidentId', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_incidents');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const validStatuses = ['Open', 'Investigating', 'Awaiting Approval', 'Recovering', 'Resolved', 'Closed'];
  const status = validStatuses.includes(req.body?.status) ? req.body.status : undefined;
  const out = updateIncident({
    incidentId: req.params.incidentId,
    workspaceId,
    status,
    assignedReviewer: typeof req.body?.assignedReviewer === 'string' ? safeText(req.body.assignedReviewer, 80) : undefined,
    resolutionNotes: typeof req.body?.resolutionNotes === 'string' ? safeText(req.body.resolutionNotes, 1500) : undefined,
    note: safeText(req.body?.note, 400) || undefined,
    actorName: safeText(req.body?.actorName, 80) || 'Owner',
    actorRole: authz.actorRole,
  });
  if (!out.ok) {
    res.status(404).json({ error: out.error });
    return;
  }
  res.json({ incident: out.incident, state: getWorkspaceDoctorState(workspaceId) });
});

app.put('/api/doctor/settings', (req: Request, res: Response) => {
  const authz = authorizeWorkspaceAction(req.body?.actorRole, 'manage_monitoring');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const settings = updateMonitoringSettings(
    workspaceId,
    req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : {},
    safeText(req.body?.actorName, 80) || 'Owner',
    authz.actorRole
  );
  res.json({ settings, state: getWorkspaceDoctorState(workspaceId) });
});

// ---------------------------------------------------------------------------
// Voice Command Center Endpoints (Real server-side Gemini; no fake replies)
// ---------------------------------------------------------------------------
function sanitizeVoiceContext(raw: unknown): VoiceWorkspaceContext {
  const ctx = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    workspaceName: safeText(ctx.workspaceName, 100) || 'Workspace',
    actorName: safeText(ctx.actorName, 80) || 'User',
    actorRole: safeText(ctx.actorRole, 40) || 'Member',
    agents: arr(ctx.agents)
      .slice(0, 20)
      .map((item) => {
        const a = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: safeText(a.id, 80) || 'agent',
          name: safeText(a.name, 80) || 'Agent',
          role: safeText(a.role, 80) || 'Specialist',
          description: safeText(a.description, 200),
          capabilities: Array.isArray(a.capabilities)
            ? a.capabilities.slice(0, 10).map((c) => safeText(c, 60)).filter(Boolean)
            : [],
        };
      }),
    members: arr(ctx.members)
      .slice(0, 20)
      .map((item) => {
        const m = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: safeText(m.id, 80) || 'member',
          name: safeText(m.name, 80) || 'Member',
          role: safeText(m.role, 40) || 'Member',
        };
      }),
    projects: arr(ctx.projects)
      .slice(0, 15)
      .map((item) => {
        const p = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: safeText(p.id, 80) || 'project',
          name: safeText(p.name, 120) || 'Project',
          status: safeText(p.status, 32) || 'Active',
        };
      }),
    tasks: arr(ctx.tasks)
      .slice(0, 20)
      .map((item) => {
        const t = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: safeText(t.id, 80) || 'task',
          title: safeText(t.title, 140) || 'Task',
          status: safeText(t.status, 32) || 'Pending',
          priority: safeText(t.priority, 20) || 'Medium',
          assigneeName: safeText(t.assigneeName, 80) || 'Unassigned',
        };
      }),
    workflows: arr(ctx.workflows)
      .slice(0, 12)
      .map((item) => {
        const w = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: safeText(w.id, 80) || 'wf',
          name: safeText(w.name, 120) || 'Workflow',
          isActive: Boolean(w.isActive),
        };
      }),
  };
}

function sanitizeVoiceHistory(raw: unknown): VoiceTranscriptTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-14)
    .map((item) => {
      const t = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const st = String(t.speakerType || 'user');
      const speakerType: VoiceTranscriptTurn['speakerType'] =
        st === 'manager' || st === 'agent' || st === 'system' ? st : 'user';
      return {
        speakerType,
        speakerName: safeText(t.speakerName, 80) || 'Speaker',
        agentRole: safeText(t.agentRole, 80) || undefined,
        text: typeof t.text === 'string' ? t.text.trim().slice(0, 900) : '',
      };
    })
    .filter((t) => t.text.length > 0);
}

app.get('/api/voice/status', async (req: Request, res: Response) => {
  const callerUid = await resolveOptionalCallerUid(req);
  const base = getVoiceStatus();
  res.json({
    ...base,
    ...getProviderStatus(callerUid),
  });
});

app.post('/api/voice/command', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const mode = req.body?.mode === 'ai_manager' ? 'ai_manager' : 'voice_command';
  const userText = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1500) : '';
  const language = safeText(req.body?.language, 16) || 'en-US';
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const requestId = safeText(req.body?.requestId || req.body?.commandId, 100) || undefined;

  if (userText.length < 2) {
    res.status(400).json({ error: 'Please speak or type a command (at least 2 characters).' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  try {
    const result = await processVoiceCommandOrManagerTurn({
      mode,
      userText,
      language,
      history: sanitizeVoiceHistory(req.body?.history),
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    res.json(result);
  } catch (err) {
    const mapped = mapUpstreamError(err);
    const meta = err as { retryCount?: number; queueWaitMs?: number };
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(mapped.status).json({
      blocked: mapped.code === 'AI_PROVIDER_NOT_CONFIGURED',
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
      retryCount: meta?.retryCount ?? 0,
      queueWaitMs: meta?.queueWaitMs ?? 0,
    });
  }
});

app.post('/api/voice/agent-turn', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const userText = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1500) : '';
  const language = safeText(req.body?.language, 16) || 'en-US';
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const requestId = safeText(req.body?.requestId || req.body?.commandId, 100) || undefined;
  const rawAgent = req.body?.agent && typeof req.body.agent === 'object' ? (req.body.agent as Record<string, unknown>) : null;

  if (!rawAgent) {
    res.status(400).json({ error: 'Select an AI agent before sending a message.' });
    return;
  }
  if (userText.length < 2) {
    res.status(400).json({ error: 'Please speak or type a message (at least 2 characters).' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  try {
    const result = await processIndividualAgentTurn({
      agent: {
        id: safeText(rawAgent.id, 80) || 'agent',
        name: safeText(rawAgent.name, 80) || 'Agent',
        role: safeText(rawAgent.role, 80) || 'Specialist Agent',
        instructions: typeof rawAgent.instructions === 'string' ? rawAgent.instructions.slice(0, 800) : '',
        capabilities: Array.isArray(rawAgent.capabilities)
          ? rawAgent.capabilities.slice(0, 10).map((c) => safeText(c, 60)).filter(Boolean)
          : [],
      },
      userText,
      language,
      history: sanitizeVoiceHistory(req.body?.history),
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    res.json(result);
  } catch (err) {
    const mapped = mapUpstreamError(err);
    const meta = err as { retryCount?: number; queueWaitMs?: number };
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(mapped.status).json({
      blocked: mapped.code === 'AI_PROVIDER_NOT_CONFIGURED',
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
      retryCount: meta?.retryCount ?? 0,
      queueWaitMs: meta?.queueWaitMs ?? 0,
    });
  }
});

app.post('/api/voice/meeting-turn', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const objective = typeof req.body?.objective === 'string' ? req.body.objective.trim().slice(0, 800) : '';
  const language = safeText(req.body?.language, 16) || 'en-US';
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const requestId = safeText(req.body?.requestId || req.body?.commandId, 100) || undefined;
  const kindRaw = String(req.body?.turnKind || '');
  const turnKind: 'manager_intro' | 'agent_turn' | 'manager_summary' =
    kindRaw === 'manager_intro' || kindRaw === 'agent_turn' || kindRaw === 'manager_summary'
      ? kindRaw
      : 'manager_intro';
  const turnIndex = Math.max(1, Math.min(MAX_MEETING_TURNS + 1, Number(req.body?.turnIndex) || 1));
  const maxTurns = Math.max(2, Math.min(MAX_MEETING_TURNS, Number(req.body?.maxTurns) || MAX_MEETING_TURNS));

  if (objective.length < 3) {
    res.status(400).json({ error: 'Provide a meeting objective (at least 3 characters).' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  const rawParticipants = Array.isArray(req.body?.participants) ? req.body.participants : [];
  const participants = rawParticipants
    .slice(0, MAX_MEETING_PARTICIPANTS + 1)
    .map((p: unknown) => {
      const obj = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
      return {
        id: safeText(obj.id, 80) || 'agent',
        name: safeText(obj.name, 80) || 'Agent',
        role: safeText(obj.role, 80) || 'Specialist',
      };
    });

  if (participants.length === 0) {
    res.status(400).json({ error: 'Select at least one AI agent to join the meeting.' });
    return;
  }

  const rawActive =
    req.body?.activeAgent && typeof req.body.activeAgent === 'object'
      ? (req.body.activeAgent as Record<string, unknown>)
      : null;

  try {
    const result = await runTeamMeetingTurn({
      turnKind,
      objective,
      language,
      turnIndex,
      maxTurns,
      participants,
      activeAgent: rawActive
        ? {
            id: safeText(rawActive.id, 80) || 'agent',
            name: safeText(rawActive.name, 80) || 'Agent',
            role: safeText(rawActive.role, 80) || 'Specialist',
            instructions: typeof rawActive.instructions === 'string' ? rawActive.instructions.slice(0, 800) : '',
            capabilities: Array.isArray(rawActive.capabilities)
              ? rawActive.capabilities.slice(0, 10).map((c) => safeText(c, 60)).filter(Boolean)
              : [],
          }
        : undefined,
      transcript: sanitizeVoiceHistory(req.body?.transcript),
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    res.json(result);
  } catch (err) {
    const e = err as { statusCode?: number; code?: string; message?: string; retryCount?: number; queueWaitMs?: number };
    if (e?.code === 'PARTICIPANT_LIMIT_EXCEEDED' || e?.code === 'MEETING_TURN_LIMIT') {
      res.status(e.statusCode || 400).json({ code: e.code, error: e.message });
      return;
    }
    const mapped = mapUpstreamError(err);
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(mapped.status).json({
      blocked: mapped.code === 'AI_PROVIDER_NOT_CONFIGURED',
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
      retryCount: e?.retryCount ?? 0,
      queueWaitMs: e?.queueWaitMs ?? 0,
    });
  }
});

// ---------------------------------------------------------------------------
// Static / Vite Dev Middleware
// ---------------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TASKVERSE AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TASKVERSE AI server:', err);
  process.exit(1);
});
