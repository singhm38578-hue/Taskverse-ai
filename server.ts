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
  deleteWorkspaceDiscussion,
  getWorkspaceDiscussionById,
  listWorkspaceDiscussions,
  normalizeDiscussionMode,
  normalizeDiscussionStatus,
  upsertWorkspaceDiscussion,
  type DiscussionMessageRecord,
  type DiscussionParticipantRecord,
} from './server/discussionStore.ts';
import {
  planDiscussionPerspectives,
  runAgentDiscussionTurn,
  runManagerConclusion,
  runManagerModerationTurn,
} from './server/discussionEngine.ts';
import {
  addVerifiedWorkspaceMember,
  bindWorkspaceOwner,
  createAuthMiddleware,
  extractBearerToken,
  getRequestCaller,
  isWorkspaceOwner,
  revokeUserFromAllWorkspaces,
  revokeWorkspaceMember,
  setLocalWorkspaceMembershipResolver,
  verifyFirebaseIdToken,
  verifyWorkspaceMembership,
} from './server/authMiddleware.ts';
import {
  checkFirestoreAgentWorkspace,
  resolveExecutionAuthorizationAndContext,
} from './server/taskExecutionAuth.ts';
import {
  getBYOKStatusForUser,
  looksLikeGeminiKey,
  removeBYOKForUser,
  storeValidatedBYOKForUser,
} from './server/byokStore.ts';
import {
  authorizeWorkspaceAction,
  isValidWorkspaceAction,
  normalizeRole,
} from './server/collabAuth.ts';
import {
  approveMarketingCampaign,
  createMarketingCampaign,
  createSalesOrder,
  deleteCustomer,
  deleteMarketingCampaign,
  deleteSalesOrder,
  findOverdueFollowUps,
  generateBusinessReport,
  getBusinessAutomationState,
  updateMarketingCampaign,
  updateSalesOrder,
  upsertCustomer,
  type CampaignStatus,
  type CustomerStage,
  type OrderStage,
} from './server/businessAutomationStore.ts';
import {
  addHubTaskComment,
  createHubInvitation,
  createHubProject,
  createHubTask,
  createHubWorkspace,
  deleteHubFile,
  exportUserHubData,
  getHubMembershipStatus,
  getHubRoleForUser,
  getHubState,
  getMemberUserId,
  markHubNotificationsRead,
  postHubMessage,
  removeHubMember,
  resolveHubFileForDownload,
  respondHubInvitation,
  revokeUserHubMemberships,
  updateHubMemberRole,
  updateHubPreferences,
  updateHubTaskStatus,
  uploadHubFile,
} from './server/collaborationHub.ts';
import {
  AGENT_TOOL_CATEGORIES,
  checkLoginLockout,
  checkRegistrationRateLimit,
  clearLoginFailures,
  evaluateAgentAction,
  getAgentSecurityPolicy,
  getSecurityWarnings,
  hashIpAddress,
  listSecurityEvents,
  purgeUserSecurityArtifacts,
  recordLoginFailure,
  recordRegistrationAttempt,
  recordSecurityEvent,
  summarizeUserAgent,
  updateAgentSecurityPolicy,
} from './server/securityCenter.ts';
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
  deleteAgentIdentity,
  formatAgentIdentityPrompt,
  getAgentIdentity,
  listWorkspaceAgentIdentities,
  upsertAgentIdentity,
} from './server/avatarIdentityStore.ts';
import {
  appendLearningActivity,
  buildWeeklyLearningReport,
  computeAgentPerformance,
  decideImprovementProposal,
  formatWorkforceLearningContext,
  generatePendingProposalsFromEvidence,
  listWorkspaceLearningData,
  saveFeedbackEntry,
  saveQualityEvaluation,
} from './server/workforceLearningStore.ts';
import {
  evaluateWorkDeterministic,
  evaluateWorkWithAI,
} from './server/workforceLearningEngine.ts';
import {
  SOCIAL_AI_TEAM_ROLES,
  SOCIAL_PLATFORM_LIST,
  SOCIAL_PLATFORM_SPECS,
  appendSocialLog,
  cleanText as cleanSocialText,
  createRecurringSocialRule,
  createSocialPost,
  deleteRecurringSocialRule,
  disconnectSocialAccount,
  getPlatformCredentials,
  getSocialPost,
  getTokenVaultMode,
  isValidSocialPlatform,
  listWorkspaceSocialData,
  toggleRecurringSocialRule,
  updateSocialPost,
} from './server/socialMediaStore.ts';
import type { SocialPlatformId } from './server/socialMediaStore.ts';
import {
  SOCIAL_OAUTH_STATE_COOKIE,
  buildSocialOAuthAuthorizationUrl,
  consumeSocialOAuthState,
  exchangeSocialCodeAndConnect,
  getSocialCallbackUrl,
  isAllowedSocialRequestOrigin,
  parseCookieHeader,
  renderSocialOAuthCallbackHtml,
} from './server/socialMediaOAuth.ts';
import {
  getSocialSchedulerStatus,
  isValidPublicHttpsUrl,
  publishSocialPostNow,
  refreshLiveAnalyticsForAccount,
  refreshSocialAccountToken,
  runDueSocialJobs,
  startSocialScheduler,
} from './server/socialMediaPublisher.ts';
import { generateSocialContentWithAI } from './server/socialMediaAI.ts';
import { parseSocialProfileUrl } from './src/lib/socialProfileParser.ts';
import {
  getEmailServiceHealth,
  sendWorkspaceInvitationEmail,
} from './server/emailService.ts';
import {
  createWebhook,
  deleteWebhook,
  getIntegrationsStatus,
  listWebhooks,
  markWebhookTriggered,
  verifyWebhookSecret,
} from './server/integrationsStore.ts';
import {
  buildCommandCenterCsv,
  buildCommandCenterSnapshot,
  listCommandCenterAudit,
  recordCommandCenterAudit,
} from './server/commandCenter.ts';
import type {
  DateRangePreset,
  ExportDatasetKind,
} from './server/commandCenter.ts';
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
  acquireVoiceDedupLock,
  buildVoiceDedupKey,
  coordinateMeetingSpeaker,
  extractMeetingActionItems,
  extractMeetingIntelligence,
  finishVoiceDedupLock,
  getVoiceStatus,
  normalizeRoomMode,
  processIndividualAgentTurn,
  processVoiceCommandOrManagerTurn,
  runBusinessRoastAudit,
  runTeamMeetingTurn,
  runUnifiedRoomTurn,
  synthesizeAgentSpeech,
} from './server/voiceEngine.ts';
import {
  deleteWorkspaceMeeting,
  getWorkspaceMeetingById,
  listWorkspaceMeetings,
  upsertWorkspaceMeeting,
} from './server/meetingStore.ts';
import {
  addMeetingActionItem,
  addMeetingReference,
  appendMeetingChatMessage,
  canAccessLiveMeeting,
  cleanRtcText,
  createDirectCall,
  createLiveMeeting,
  endLiveMeeting,
  getIceServersConfig,
  getLiveMeeting,
  getOnlinePresence,
  hostManageParticipant,
  inviteMemberToMeeting,
  joinLiveMeeting,
  leaveLiveMeeting,
  listCallsForUser,
  listLiveMeetings,
  registerRtcStreamClient,
  relayCallSignal,
  relayMeetingSignal,
  updateDirectCallAction,
  updateMeetingNotes,
  updateParticipantMediaState,
} from './server/realtimeRtcStore.ts';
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

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
setLocalWorkspaceMembershipResolver(getHubMembershipStatus);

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
  role: 'Member' | 'Owner';
  createdAt: string;
}

interface SessionRecord {
  sessionId: string;
  userId: string;
  userAgent: string;
  ipHash?: string;
  createdAt: number;
  lastSeenAt: number;
}

const usersByEmail = new Map<string, StoredUser>();
const usersById = new Map<string, StoredUser>();
const activeSessions = new Map<string, SessionRecord>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 24;
const MAX_LOCAL_USERS = 5000;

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
  session.lastSeenAt = Date.now();
  const user = usersById.get(session.userId);
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

const requireVerifiedAuth = createAuthMiddleware(resolveLocalSession, {
  onUnauthorized: ({ reason, path: reqPath, method, ip }) => {
    if (reqPath.startsWith('/api/health')) return;
    recordSecurityEvent({
      actorName: 'Unauthenticated Caller',
      actorRole: 'Anonymous',
      eventType: 'unauthorized_access',
      severity: reason === 'invalid_token' ? 'high' : 'warning',
      target: `${method} ${reqPath.slice(0, 100)}`,
      detail:
        reason === 'invalid_token'
          ? 'Rejected request carrying an invalid or expired Bearer token (401).'
          : 'Blocked unauthenticated request to a protected endpoint (401).',
      ipHash: hashIpAddress(ip),
      outcome: 'blocked',
    });
  },
});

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
const HEALTH_FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
  'taskverse-ai-118c5';

let cachedFirestoreHealth: { connected: boolean; status: string; checkedAt: number } | null = null;
const FIRESTORE_HEALTH_CACHE_MS = 60_000;

async function probeFirestoreHealth(): Promise<{ connected: boolean; status: string }> {
  const now = Date.now();
  if (cachedFirestoreHealth && now - cachedFirestoreHealth.checkedAt < FIRESTORE_HEALTH_CACHE_MS) {
    return { connected: cachedFirestoreHealth.connected, status: cachedFirestoreHealth.status };
  }
  try {
    const probeUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      HEALTH_FIREBASE_PROJECT_ID
    )}/databases/(default)/documents/test/connection`;
    const probeRes = await fetch(probeUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(2500),
    });
    // 200 or 403 proves the Firestore REST endpoint is live and enforcing Security Rules.
    const connected = probeRes.status === 200 || probeRes.status === 403;
    const status =
      probeRes.status === 403
        ? 'reachable_rules_active'
        : probeRes.status === 200
        ? 'connected'
        : `http_${probeRes.status}`;
    cachedFirestoreHealth = { connected, status, checkedAt: now };
    return { connected, status };
  } catch {
    cachedFirestoreHealth = { connected: false, status: 'unreachable', checkedAt: now };
    return { connected: false, status: 'unreachable' };
  }
}

app.get('/api/health', async (req: Request, res: Response) => {
  const callerUid = await resolveOptionalCallerUid(req);
  const aiStatus = getProviderStatus(callerUid);
  const fbHealth = await probeFirestoreHealth();
  const emailHealth = getEmailServiceHealth();
  res.json({
    status: 'ok',
    authMode: 'Firebase Auth (RS256 verified) + Local scrypt session',
    databaseMode: fbHealth.connected
      ? `Firestore reachable (${fbHealth.status}) + local workspace cache`
      : 'Local workspace cache + Firestore SDK configured',
    aiProvider: aiStatus.configured
      ? `AI Engine (${aiStatus.model}) — centralized server queue`
      : 'Unconfigured (Demo Simulated Mode available)',
    aiProviderStatus: aiStatus,
    executionBackendConnected: aiStatus.configured,
    firebaseConnected: fbHealth.connected,
    firebaseStatus: fbHealth.status,
    emailDeliveryConnected: emailHealth.connected,
    emailDeliveryConfigured: emailHealth.configured,
    emailDeliveryProvider: emailHealth.provider,
    emailDeliveryStatus: emailHealth.status,
    timestamp: new Date().toISOString(),
  });
});

// Transactional workspace invitation email delivery (Admin/Owner only; honest 503 in-app fallback when unconfigured)
app.post('/api/invitations/send-email', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  const toEmail = safeText(req.body?.email, 160);
  const toName = safeText(req.body?.name, 80);
  const workspaceName = safeText(req.body?.workspaceName, 100) || 'Workspace';
  const rawRole = safeText(req.body?.role, 24);
  const role: 'Admin' | 'Manager' | 'Member' =
    rawRole === 'Admin' || rawRole === 'Manager' ? rawRole : 'Member';

  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (actorRole !== 'Owner' && actorRole !== 'Admin') {
    res.status(403).json({
      code: 'ROLE_FORBIDDEN',
      error: 'Only Workspace Owners and Admins can send invitation emails.',
    });
    return;
  }

  const appUrl =
    (process.env.APP_URL || '').trim() ||
    `${req.protocol}://${req.get('host') || 'taskverse-ai-365799447579.asia-southeast1.run.app'}`;

  const result = await sendWorkspaceInvitationEmail({
    toEmail,
    toName,
    workspaceName,
    role,
    inviterName: caller.name || caller.email || 'Workspace Admin',
    appUrl,
    userId: caller.uid,
    workspaceId,
  });

  if (!result.sent) {
    res.status(result.statusCode).json({
      ok: false,
      sent: false,
      deliveryMode: result.deliveryMode,
      provider: result.provider,
      code: result.code,
      error: result.error,
    });
    return;
  }

  res.json({
    ok: true,
    sent: true,
    deliveryMode: result.deliveryMode,
    provider: result.provider,
    messageId: result.messageId,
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
      error: 'Enter a valid AI Engine API key (20–200 characters, no spaces).',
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
  const ipHash = hashIpAddress(req.ip);
  const regLimit = checkRegistrationRateLimit(ipHash);
  if (regLimit.limited) {
    recordSecurityEvent({
      actorName: 'Anonymous',
      actorRole: 'Anonymous',
      eventType: 'auth_lockout',
      severity: 'warning',
      target: 'POST /api/auth/register',
      detail: `Blocked registration attempt due to IP rate limit (${regLimit.retryAfterSeconds}s remaining).`,
      ipHash,
      outcome: 'blocked',
    });
    res.setHeader('Retry-After', String(regLimit.retryAfterSeconds));
    res.status(429).json({
      code: 'REGISTER_RATE_LIMITED',
      error: `Too many registration attempts. Try again in ${Math.ceil(regLimit.retryAfterSeconds / 60)} minute(s).`,
      retryAfterSeconds: regLimit.retryAfterSeconds,
    });
    return;
  }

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

  recordRegistrationAttempt(ipHash);

  if (usersByEmail.has(email)) {
    res.status(409).json({ error: 'An account with this email already exists in this session.' });
    return;
  }
  if (usersByEmail.size >= MAX_LOCAL_USERS) {
    res.status(503).json({
      error: 'Local registration capacity reached. Please sign in with Google or an existing account.',
    });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const user: StoredUser = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    name,
    email,
    salt,
    passwordHash: hashPassword(password, salt),
    role: 'Member',
    createdAt: new Date().toISOString(),
  };

  usersByEmail.set(email, user);
  usersById.set(user.id, user);

  const token = crypto.randomBytes(32).toString('hex');
  const sessionId = `sess_${crypto.randomBytes(6).toString('hex')}`;
  const nowMs = Date.now();
  activeSessions.set(token, {
    sessionId,
    userId: user.id,
    userAgent: summarizeUserAgent(req.headers['user-agent']),
    ipHash,
    createdAt: nowMs,
    lastSeenAt: nowMs,
  });

  recordSecurityEvent({
    userId: user.id,
    actorName: user.name,
    actorRole: user.role,
    eventType: 'auth_register',
    severity: 'info',
    target: 'POST /api/auth/register',
    detail: 'Created account using scrypt password hashing with least-privilege Member role.',
    ipHash,
    outcome: 'allowed',
  });

  res.status(201).json({
    token,
    sessionId,
    user: sanitizeUser(user),
    note: 'Account created in local server memory with scrypt password hashing.',
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const email = safeEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const ipHash = hashIpAddress(req.ip);

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const lock = checkLoginLockout(email, ipHash);
  if (lock.locked) {
    recordSecurityEvent({
      actorName: email,
      actorRole: 'Anonymous',
      eventType: 'auth_lockout',
      severity: 'critical',
      target: 'POST /api/auth/login',
      detail: `Blocked sign-in attempt during temporary lockout (${lock.retryAfterSeconds}s remaining).`,
      ipHash,
      outcome: 'blocked',
    });
    res.setHeader('Retry-After', String(lock.retryAfterSeconds));
    res.status(429).json({
      error: `Too many failed sign-in attempts. Try again in ${Math.ceil(lock.retryAfterSeconds / 60)} minute(s).`,
      retryAfterSeconds: lock.retryAfterSeconds,
    });
    return;
  }

  const user = usersByEmail.get(email);
  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    const fail = recordLoginFailure(email, ipHash);
    recordSecurityEvent({
      userId: user?.id,
      actorName: email,
      actorRole: 'Anonymous',
      eventType: fail.locked ? 'auth_lockout' : 'auth_login_failed',
      severity: fail.locked ? 'critical' : 'warning',
      target: 'POST /api/auth/login',
      detail: fail.locked
        ? `Triggered 15-minute lockout after ${fail.attemptsInWindow} failed sign-in attempts.`
        : `Failed sign-in attempt (${fail.attemptsInWindow} in current 15-minute window).`,
      ipHash,
      outcome: 'blocked',
    });
    if (fail.locked) {
      res.status(429).json({
        error: 'Too many failed sign-in attempts. Account login temporarily locked for 15 minutes.',
      });
      return;
    }
    res.status(401).json({ error: 'Invalid email or password for this session.' });
    return;
  }

  clearLoginFailures(email, ipHash);
  const token = crypto.randomBytes(32).toString('hex');
  const sessionId = `sess_${crypto.randomBytes(6).toString('hex')}`;
  const nowMs = Date.now();
  activeSessions.set(token, {
    sessionId,
    userId: user.id,
    userAgent: summarizeUserAgent(req.headers['user-agent']),
    ipHash,
    createdAt: nowMs,
    lastSeenAt: nowMs,
  });

  recordSecurityEvent({
    userId: user.id,
    actorName: user.name,
    actorRole: user.role,
    eventType: 'auth_login',
    severity: 'info',
    target: 'POST /api/auth/login',
    detail: `Signed in via local scrypt session (${summarizeUserAgent(req.headers['user-agent'])}).`,
    ipHash,
    outcome: 'allowed',
  });

  res.json({
    token,
    sessionId,
    user: sanitizeUser(user),
  });
});

app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
  const authUser = (req as Request & { authUser?: StoredUser }).authUser!;
  res.json({ user: sanitizeUser(authUser) });
});

app.post('/api/auth/logout', requireAuth, (req: Request, res: Response) => {
  const authToken = (req as Request & { authToken?: string }).authToken;
  const authUser = (req as Request & { authUser?: StoredUser }).authUser;
  if (authToken) activeSessions.delete(authToken);
  if (authUser) {
    recordSecurityEvent({
      userId: authUser.id,
      actorName: authUser.name,
      actorRole: authUser.role,
      eventType: 'auth_logout',
      severity: 'info',
      target: 'POST /api/auth/logout',
      detail: 'Signed out and invalidated current session token.',
      ipHash: hashIpAddress(req.ip),
      outcome: 'recorded',
    });
  }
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
  const rawWorkspaceId = req.body?.workspaceId;
  const requestId = safeText(req.body?.requestId || req.body?.idempotencyKey, 120) || taskId;
  const mode = req.body?.mode === 'demo_simulated' ? 'demo_simulated' : 'live';
  const requiresHumanApproval = Boolean(req.body?.requiresHumanApproval);
  const approvalGranted = Boolean(req.body?.approvalGranted);
  const rawAgent = req.body?.agent && typeof req.body.agent === 'object' ? req.body.agent : {};
  const rawAgentId = (rawAgent as Record<string, unknown>).id;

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

  const authHeaderPresent = Boolean(req.headers.authorization?.trim());
  const execAuth = await resolveExecutionAuthorizationAndContext({
    mode,
    rawWorkspaceId,
    rawAgentId,
    hasAuthHeader: authHeaderPresent,
    authenticate: async () => {
      const token = extractBearerToken(req);
      if (!token) return null;
      const localUser = resolveLocalSession(token);
      if (localUser) {
        return {
          uid: localUser.id,
          email: localUser.email,
          emailVerified: true,
          name: localUser.name,
          role: localUser.role,
          authSource: 'local_session',
          rawToken: token,
        };
      }
      const fb = await verifyFirebaseIdToken(token);
      if (!fb) return null;
      return {
        uid: fb.uid,
        email: fb.email,
        emailVerified: fb.emailVerified,
        name: fb.name,
        role: 'Member',
        authSource: 'firebase_auth',
        rawToken: token,
      };
    },
    verifyMembership: (wsId, caller) => verifyWorkspaceMembership(wsId, caller),
    checkAgentAccess: async (wsId, agId, caller) => {
      const mpAgent = getMarketplaceAgentRecord(agId);
      if (mpAgent && !canViewerAccessAgent(mpAgent, caller.uid)) {
        return 'forbidden';
      }
      return checkFirestoreAgentWorkspace(wsId, agId, caller);
    },
    readAgentMemory: (wsId, agId) => formatAgentMemoryContext(wsId, agId),
    readLearningContext: (wsId, agId) => formatWorkforceLearningContext(wsId, agId),
  });
  if (!execAuth.ok) {
    res.status(execAuth.status).json({ code: execAuth.code, error: execAuth.error });
    return;
  }

  const { userId, workspaceId, agentMemoryContext } = execAuth;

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

  const agentName = safeText((rawAgent as Record<string, unknown>).name, 80) || 'Specialist Agent';
  const agentRole = safeText((rawAgent as Record<string, unknown>).role, 80) || 'Research Agent';
  const agentInstructions =
    safeText((rawAgent as Record<string, unknown>).instructions, 1600) ||
    'Provide structured, accurate, concise deliverables for human review.';
  const rawCaps = (rawAgent as Record<string, unknown>).capabilities;
  const agentCapabilities = Array.isArray(rawCaps)
    ? rawCaps.filter((c): c is string => typeof c === 'string').slice(0, 12).map((c) => safeText(c, 80))
    : ['Structured analysis', 'Draft deliverable generation'];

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
      agentMemoryContext,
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
app.post('/api/collab/authorize', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId || 'ws-northstar', 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ allowed: false, error: membership.reason });
    return;
  }
  const { action, targetRole } = req.body || {};
  if (!isValidWorkspaceAction(action)) {
    res.status(400).json({ allowed: false, error: 'Unknown workspace action.' });
    return;
  }
  const verifiedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const decision = authorizeWorkspaceAction(verifiedRole, action, targetRole);
  res.status(decision.allowed ? 200 : 403).json(decision);
});

app.post('/api/collab/invitations', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId || 'ws-northstar', 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const verifiedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const role = safeText(req.body?.role, 32) || 'Member';
  const authz = authorizeWorkspaceAction(verifiedRole, 'invite_member', role);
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

app.post('/api/collab/reviews', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId || 'ws-northstar', 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const verifiedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(verifiedRole, 'review_work');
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

app.post('/api/collab/messages', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId || 'ws-northstar', 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const verifiedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(verifiedRole, 'send_message');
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
app.get('/api/workflows/state', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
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

async function authorizeWorkflowRoute(
  req: Request,
  res: Response,
  workspaceId: string,
  action: Parameters<typeof authorizeWorkspaceAction>[1]
): Promise<{ ok: true; uid: string; actorRole: ReturnType<typeof resolveHubActorRole>; actorName: string } | { ok: false }> {
  await new Promise<void>((resolve) => {
    requireVerifiedAuth(req, res, () => resolve());
  });
  if (res.headersSent) return { ok: false };
  const caller = getRequestCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return { ok: false };
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return { ok: false };
  }
  const verifiedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(verifiedRole, action);
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return { ok: false };
  }
  return {
    ok: true,
    uid: caller.uid,
    actorRole: verifiedRole,
    actorName: safeText(req.body?.actorName, 80) || caller.email || 'Member',
  };
}

app.post('/api/workflows/save', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_workflows');
  if (!auth.ok) return;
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
    timeoutSeconds: Number(req.body?.timeoutSeconds ?? 55),
    executionMode: req.body?.executionMode === 'live' ? 'live' : 'demo_simulated',
    executionStrategy: req.body?.executionStrategy === 'parallel' ? 'parallel' : 'sequential',
    nodes,
    edges,
    actorName: auth.actorName,
    templateId: safeText(req.body?.templateId, 80) || undefined,
  });
  res.status(201).json({ workflow: saved, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/duplicate', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_workflows');
  if (!auth.ok) return;
  const copy = duplicateWorkflowRecord(req.params.id, workspaceId, auth.actorName);
  if (!copy) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  res.status(201).json({ workflow: copy, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/activate', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'activate_workflow');
  if (!auth.ok) return;
  const out = setWorkflowActiveState(req.params.id, workspaceId, true);
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ workflow: out.workflow, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/deactivate', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'activate_workflow');
  if (!auth.ok) return;
  const out = setWorkflowActiveState(req.params.id, workspaceId, false);
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ workflow: out.workflow, state: getWorkspaceWorkflowState(workspaceId) });
});

app.delete('/api/workflows/:id', async (req: Request, res: Response) => {
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80);
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'activate_workflow');
  if (!auth.ok) return;
  const removed = deleteWorkflowRecord(req.params.id, workspaceId);
  if (!removed) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  res.json({ ok: true, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/:id/execute', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
  const mode = req.body?.mode === 'live' ? 'live' : 'demo_simulated';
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
    actorName: auth.actorName,
    actorRole: auth.actorRole,
    userId: auth.uid,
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
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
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
    actorName: auth.actorName,
    actorRole: auth.actorRole,
    availableAgents,
  });
  res.json({ ...result, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/retry', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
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

  const out = await retryFailedExecution({
    executionId: req.params.execId,
    workspaceId,
    userId: auth.uid,
    availableAgents,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, steps: out.steps, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/cancel', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
  const out = cancelWorkflowExecution(req.params.execId, workspaceId);
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/pause', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
  const out = pauseWorkflowExecution(req.params.execId, workspaceId);
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/executions/:execId/resume', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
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
    userId: auth.uid,
    availableAgents,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.json({ execution: out.execution, steps: out.steps, state: getWorkspaceWorkflowState(workspaceId) });
});

app.post('/api/workflows/approvals/:approvalId/decide', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'approve_workflow');
  if (!auth.ok) return;
  const decision = req.body?.decision;
  if (!['Approved', 'Rejected', 'Changes Requested'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be Approved, Rejected, or Changes Requested.' });
    return;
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

  const out = await decideWorkflowApproval({
    approvalId: req.params.approvalId,
    workspaceId,
    decision,
    comment: safeText(req.body?.comment, 800),
    actorName: auth.actorName,
    actorRole: auth.actorRole,
    userId: auth.uid,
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

app.post('/api/workflows/schedules', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_workflows');
  if (!auth.ok) return;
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

app.post('/api/workflows/secrets-metadata', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_security');
  if (!auth.ok) return;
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
// Business, CRM, Sales Orders & Marketing Campaigns (Inside Existing Workflows)
// ---------------------------------------------------------------------------
function isBusinessManager(role: string): boolean {
  const r = role.toLowerCase();
  return r === 'owner' || r === 'admin' || r === 'manager';
}

app.get('/api/workflows/business/state', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json(getBusinessAutomationState(workspaceId));
});

app.get('/api/workflows/business/report', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json({ report: generateBusinessReport(workspaceId) });
});

app.post('/api/workflows/business/contacts', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const name = safeText(req.body?.name, 120);
  if (name.length < 2) {
    res.status(400).json({ error: 'Contact name is required (at least 2 characters).' });
    return;
  }
  const contact = upsertCustomer({
    workspaceId,
    id: safeText(req.body?.id, 80) || undefined,
    name,
    email: safeText(req.body?.email, 160),
    company: safeText(req.body?.company, 120),
    stage: safeText(req.body?.stage, 40) as CustomerStage,
    ownerName: safeText(req.body?.ownerName, 100) || caller.name || caller.email || 'Member',
    followUpDueAt: safeText(req.body?.followUpDueAt, 40) || undefined,
    followUpDraft: safeText(req.body?.followUpDraft, 2000) || undefined,
    notes: safeText(req.body?.notes, 2000),
  });
  void emitWorkspaceWorkflowEvent({
    workspaceId,
    eventType: 'customer_created',
    idempotencyKey: `cust:${contact.id}:${contact.updatedAt}`,
    summary: `Customer contact saved: ${contact.name} (${contact.stage})`,
    payload: { id: contact.id, title: contact.name, customerName: contact.name, customerEmail: contact.email, stage: contact.stage, company: contact.company },
    actorName: caller.name || caller.email || 'Member',
    actorRole: resolveHubActorRole(req, workspaceId, caller.uid),
    availableAgents: [],
  }).catch(() => undefined);
  res.status(201).json({ contact, state: getBusinessAutomationState(workspaceId) });
});

app.patch('/api/workflows/business/contacts/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const contact = upsertCustomer({
    workspaceId,
    id: safeText(req.params.id, 80),
    name: safeText(req.body?.name, 120),
    email: req.body?.email !== undefined ? safeText(req.body.email, 160) : undefined,
    company: req.body?.company !== undefined ? safeText(req.body.company, 120) : undefined,
    stage: req.body?.stage ? (safeText(req.body.stage, 40) as CustomerStage) : undefined,
    ownerName: req.body?.ownerName !== undefined ? safeText(req.body.ownerName, 100) : undefined,
    followUpDueAt: req.body?.followUpDueAt !== undefined ? safeText(req.body.followUpDueAt, 40) : undefined,
    followUpDraft: req.body?.followUpDraft !== undefined ? safeText(req.body.followUpDraft, 2000) : undefined,
    notes: req.body?.notes !== undefined ? safeText(req.body.notes, 2000) : undefined,
  });
  res.json({ contact, state: getBusinessAutomationState(workspaceId) });
});

app.delete('/api/workflows/business/contacts/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || req.body?.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  if (!isBusinessManager(resolveHubActorRole(req, workspaceId, caller.uid))) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can delete customer contacts.' });
    return;
  }
  const deleted = deleteCustomer(workspaceId, safeText(req.params.id, 80));
  if (!deleted) {
    res.status(404).json({ error: 'Contact not found in this workspace.' });
    return;
  }
  res.json({ deleted: true, state: getBusinessAutomationState(workspaceId) });
});

app.post('/api/workflows/business/orders', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const title = safeText(req.body?.title, 160);
  if (title.length < 2) {
    res.status(400).json({ error: 'Order title is required.' });
    return;
  }
  const order = createSalesOrder({
    workspaceId,
    title,
    customerId: safeText(req.body?.customerId, 80) || undefined,
    customerName: safeText(req.body?.customerName, 120),
    amount: Number(req.body?.amount ?? 0),
    currency: safeText(req.body?.currency, 8) || 'USD',
    stage: (safeText(req.body?.stage, 40) as OrderStage) || 'Draft',
    notes: safeText(req.body?.notes, 2000),
    actorName: caller.name || caller.email || 'Member',
  });
  res.status(201).json({ order, state: getBusinessAutomationState(workspaceId) });
});

app.patch('/api/workflows/business/orders/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const updated = updateSalesOrder({
    workspaceId,
    id: safeText(req.params.id, 80),
    title: req.body?.title !== undefined ? safeText(req.body.title, 160) : undefined,
    customerName: req.body?.customerName !== undefined ? safeText(req.body.customerName, 120) : undefined,
    amount: req.body?.amount !== undefined ? Number(req.body.amount) : undefined,
    currency: req.body?.currency !== undefined ? safeText(req.body.currency, 8) : undefined,
    stage: req.body?.stage ? (safeText(req.body.stage, 40) as OrderStage) : undefined,
    notes: req.body?.notes !== undefined ? safeText(req.body.notes, 2000) : undefined,
    actorName: caller.name || caller.email || 'Member',
  });
  if (!updated) {
    res.status(404).json({ error: 'Order not found in this workspace.' });
    return;
  }
  if (req.body?.stage) {
    void emitWorkspaceWorkflowEvent({
      workspaceId,
      eventType: 'order_status_changed',
      idempotencyKey: `ord:${updated.id}:${updated.stage}:${updated.updatedAt}`,
      summary: `Order ${updated.reference} moved to ${updated.stage}`,
      payload: { orderId: updated.id, id: updated.id, title: updated.title, stage: updated.stage, amount: updated.amount, customerName: updated.customerName },
      actorName: caller.name || caller.email || 'Member',
      actorRole: resolveHubActorRole(req, workspaceId, caller.uid),
      availableAgents: [],
    }).catch(() => undefined);
  }
  res.json({ order: updated, state: getBusinessAutomationState(workspaceId) });
});

app.delete('/api/workflows/business/orders/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || req.body?.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  if (!isBusinessManager(resolveHubActorRole(req, workspaceId, caller.uid))) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can delete sales orders.' });
    return;
  }
  const deleted = deleteSalesOrder(workspaceId, safeText(req.params.id, 80));
  if (!deleted) {
    res.status(404).json({ error: 'Order not found in this workspace.' });
    return;
  }
  res.json({ deleted: true, state: getBusinessAutomationState(workspaceId) });
});

app.post('/api/workflows/business/campaigns', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const name = safeText(req.body?.name, 140);
  if (name.length < 2) {
    res.status(400).json({ error: 'Campaign name is required.' });
    return;
  }
  const campaign = createMarketingCampaign({
    workspaceId,
    name,
    objective: safeText(req.body?.objective, 300),
    channels: Array.isArray(req.body?.channels) ? req.body.channels.map((c: unknown) => safeText(c, 40)).filter(Boolean) : undefined,
    budgetAmount: Number(req.body?.budgetAmount ?? 0),
    currency: safeText(req.body?.currency, 8) || 'USD',
    startDate: safeText(req.body?.startDate, 40) || undefined,
    endDate: safeText(req.body?.endDate, 40) || undefined,
    notes: safeText(req.body?.notes, 2000),
  });
  res.status(201).json({ campaign, state: getBusinessAutomationState(workspaceId) });
});

app.patch('/api/workflows/business/campaigns/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const result = updateMarketingCampaign({
    workspaceId,
    id: safeText(req.params.id, 80),
    name: req.body?.name !== undefined ? safeText(req.body.name, 140) : undefined,
    objective: req.body?.objective !== undefined ? safeText(req.body.objective, 300) : undefined,
    channels: Array.isArray(req.body?.channels) ? req.body.channels.map((c: unknown) => safeText(c, 40)).filter(Boolean) : undefined,
    budgetAmount: req.body?.budgetAmount !== undefined ? Number(req.body.budgetAmount) : undefined,
    status: req.body?.status ? (safeText(req.body.status, 40) as CampaignStatus) : undefined,
    startDate: req.body?.startDate !== undefined ? safeText(req.body.startDate, 40) : undefined,
    endDate: req.body?.endDate !== undefined ? safeText(req.body.endDate, 40) : undefined,
    notes: req.body?.notes !== undefined ? safeText(req.body.notes, 2000) : undefined,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ campaign: result.campaign, state: getBusinessAutomationState(workspaceId) });
});

app.post('/api/workflows/business/campaigns/:id/approve', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!isBusinessManager(actorRole)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can approve campaign budget or launch.' });
    return;
  }
  const campaign = approveMarketingCampaign({
    workspaceId,
    id: safeText(req.params.id, 80),
    approverName: caller.name || caller.email || actorRole || 'Manager',
    launchNow: Boolean(req.body?.launchNow),
  });
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found in this workspace.' });
    return;
  }
  if (campaign.status === 'Active') {
    void emitWorkspaceWorkflowEvent({
      workspaceId,
      eventType: 'campaign_launched',
      idempotencyKey: `cmp:${campaign.id}:${campaign.approvedAt}`,
      summary: `Campaign launched: ${campaign.name}`,
      payload: { id: campaign.id, title: campaign.name, budgetAmount: campaign.budgetAmount, channels: campaign.channels.join(', ') },
      actorName: caller.name || caller.email || 'Manager',
      actorRole: actorRole || 'Manager',
      availableAgents: [],
    }).catch(() => undefined);
  }
  res.json({ campaign, state: getBusinessAutomationState(workspaceId) });
});

app.delete('/api/workflows/business/campaigns/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || req.body?.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  if (!isBusinessManager(resolveHubActorRole(req, workspaceId, caller.uid))) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can delete campaigns.' });
    return;
  }
  const deleted = deleteMarketingCampaign(workspaceId, safeText(req.params.id, 80));
  if (!deleted) {
    res.status(404).json({ error: 'Campaign not found in this workspace.' });
    return;
  }
  res.json({ deleted: true, state: getBusinessAutomationState(workspaceId) });
});

app.post('/api/workflows/business/scan-followups', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const overdue = findOverdueFollowUps(workspaceId);
  const todayKey = new Date().toISOString().slice(0, 10);
  let triggered = 0;
  for (const c of overdue.slice(0, 10)) {
    const out = await emitWorkspaceWorkflowEvent({
      workspaceId,
      eventType: 'customer_followup_due',
      idempotencyKey: `followup:${c.id}:${todayKey}`,
      summary: `Follow-up due for ${c.name}`,
      payload: { id: c.id, title: c.name, customerName: c.name, customerEmail: c.email, stage: c.stage, followUpDueAt: c.followUpDueAt },
      actorName: caller.name || caller.email || 'Member',
      actorRole: resolveHubActorRole(req, workspaceId, caller.uid),
      availableAgents: [],
    });
    if (!out.event.duplicateSkipped) triggered += out.executions.length;
  }
  res.json({
    overdueCount: overdue.length,
    workflowExecutionsTriggered: triggered,
    report: generateBusinessReport(workspaceId),
  });
});

// ---------------------------------------------------------------------------
// Agent Avatar Identity & Personality Routes (Auth + Workspace Isolated)
// ---------------------------------------------------------------------------
app.get('/api/agents/identities', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json({ identities: listWorkspaceAgentIdentities(workspaceId) });
});

app.put('/api/agents/:agentId/identity', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  const agentId = safeText(req.params.agentId, 80);
  if (!workspaceId || !agentId) {
    res.status(400).json({ error: 'workspaceId and agentId are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'INSUFFICIENT_ROLE',
      error: 'Guests and Viewers cannot customize AI agent identities.',
    });
    return;
  }

  const result = upsertAgentIdentity({
    workspaceId,
    agentId,
    displayName: req.body?.displayName,
    roleTitle: req.body?.roleTitle,
    personalityPresetId: req.body?.personalityPresetId,
    personalityTraits: req.body?.personalityTraits,
    communicationStyle: req.body?.communicationStyle,
    personalityInstructions: req.body?.personalityInstructions,
    voiceName: req.body?.voiceName,
    preferredLanguage: req.body?.preferredLanguage,
    avatarConfig: req.body?.avatarConfig,
    updatedBy: caller.name || caller.email || 'Workspace Member',
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({
    identity: result.identity,
    identities: listWorkspaceAgentIdentities(workspaceId),
  });
});

app.delete('/api/agents/:agentId/identity', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || ''), 80);
  const agentId = safeText(req.params.agentId, 80);
  if (!workspaceId || !agentId) {
    res.status(400).json({ error: 'workspaceId and agentId are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'INSUFFICIENT_ROLE',
      error: 'Guests and Viewers cannot reset AI agent identities.',
    });
    return;
  }
  const deleted = deleteAgentIdentity(workspaceId, agentId);
  res.json({ ok: true, reset: deleted, identities: listWorkspaceAgentIdentities(workspaceId) });
});

// ---------------------------------------------------------------------------
// Agent Memory & Context Management Routes (Auth + Workspace Isolated)
// ---------------------------------------------------------------------------
app.get('/api/agents/:agentId/memory', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || ''), 80);
  const agentId = safeText(req.params.agentId, 80);
  if (!workspaceId || !agentId) {
    res.status(400).json({ error: 'workspaceId and agentId are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json({ entries: listAgentMemory(workspaceId, agentId) });
});

app.post('/api/agents/:agentId/memory', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  const agentId = safeText(req.params.agentId, 80);
  const category = safeText(req.body?.category, 24) || 'fact';
  const content = safeText(req.body?.content, 600);
  if (!workspaceId || !agentId) {
    res.status(400).json({ error: 'workspaceId and agentId are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (derivedRole === 'Guest' || derivedRole === 'Viewer') {
    res.status(403).json({
      code: 'INSUFFICIENT_ROLE',
      error: 'Guests and Viewers cannot add agent memory.',
    });
    return;
  }

  const createdBy = caller.name || caller.email || 'Workspace Member';
  const result = addAgentMemory({ workspaceId, agentId, category, content, createdBy });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json({ entry: result.entry, entries: listAgentMemory(workspaceId, agentId) });
});

app.delete('/api/agents/:agentId/memory/:memoryId', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || ''), 80);
  const agentId = safeText(req.params.agentId, 80);
  const memoryId = safeText(req.params.memoryId, 80);
  if (!workspaceId || !agentId || !memoryId) {
    res.status(400).json({ error: 'workspaceId, agentId, and memoryId are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'INSUFFICIENT_ROLE',
      error: 'Guests and Viewers cannot delete agent memory.',
    });
    return;
  }
  const deleted = deleteAgentMemory(workspaceId, agentId, memoryId);
  if (!deleted) {
    res.status(404).json({ error: 'Memory entry not found.' });
    return;
  }
  res.json({ ok: true, entries: listAgentMemory(workspaceId, agentId) });
});

// ---------------------------------------------------------------------------
// Self-Improving AI Workforce Routes (Auth + Workspace Isolated)
// ---------------------------------------------------------------------------
app.get('/api/workforce-learning/state', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || ''), 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const data = listWorkspaceLearningData(workspaceId);
  const agentPerformance = computeAgentPerformance(workspaceId);
  res.json({
    workspaceId,
    ...data,
    agentPerformance,
    disclaimer:
      'Metrics come strictly from recorded workspace evaluations and human feedback. Configuration changes require explicit workspace member approval. No automatic model retraining or hidden background tasks run.',
  });
});

app.post('/api/workforce-learning/evaluate', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  const taskId = safeText(req.body?.taskId, 100);
  const taskTitle = safeText(req.body?.taskTitle, 200);
  const agentId = safeText(req.body?.agentId, 80);
  const agentName = safeText(req.body?.agentName, 80) || 'AI Agent';
  const agentRole = safeText(req.body?.agentRole, 80) || 'Specialist';
  const requirements = typeof req.body?.requirements === 'string' ? req.body.requirements.trim().slice(0, 2000) : '';
  const outputText = typeof req.body?.outputText === 'string' ? req.body.outputText.trim().slice(0, 30000) : '';
  const isSimulatedOutput = Boolean(req.body?.isSimulatedOutput);
  const requestedMode = req.body?.mode === 'ai_assisted' ? 'ai_assisted' : 'deterministic';

  if (!workspaceId || !taskTitle || !outputText) {
    res.status(400).json({ error: 'workspaceId, taskTitle, and outputText are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (derivedRole === 'Guest' || derivedRole === 'Viewer') {
    res.status(403).json({ code: 'INSUFFICIENT_ROLE', error: 'Guests and Viewers cannot run quality evaluations.' });
    return;
  }

  try {
    const evalResult =
      requestedMode === 'ai_assisted'
        ? await evaluateWorkWithAI({
            workspaceId,
            userId: caller.uid,
            agentName,
            taskTitle,
            requirements: requirements || taskTitle,
            outputText,
            isSimulatedOutput,
          })
        : evaluateWorkDeterministic({
            taskTitle,
            requirements: requirements || taskTitle,
            outputText,
            isSimulatedOutput,
          });

    const record = saveQualityEvaluation({
      workspaceId,
      taskId: taskId || `task-${Date.now()}`,
      taskTitle,
      agentId: agentId || agentName,
      agentName,
      agentRole,
      requirements: requirements || taskTitle,
      outputSnippet: outputText.slice(0, 600),
      ...evalResult,
      evaluatedBy: caller.name || caller.email || 'Member',
    });

    appendLearningActivity({
      workspaceId,
      actor: caller.name || caller.email || 'Member',
      actorRole: derivedRole,
      category: 'evaluation',
      action: `Evaluated "${taskTitle}" (${record.score}/100)`,
      detail: `${record.mode === 'ai_assisted' ? 'AI Engine-assisted' : 'Deterministic'} audit · Status: ${record.status} · Agent: ${agentName}`,
    });

    res.status(201).json({ evaluation: record });
  } catch (err) {
    const mapped = mapUpstreamError(err);
    res.status(mapped.status).json({
      code: mapped.code,
      error: mapped.message || (err instanceof Error ? err.message : 'Quality evaluation failed.'),
    });
  }
});

app.post('/api/workforce-learning/feedback', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  const taskId = safeText(req.body?.taskId, 100);
  const taskTitle = safeText(req.body?.taskTitle, 200);
  const agentId = safeText(req.body?.agentId, 80);
  const agentName = safeText(req.body?.agentName, 80) || 'AI Agent';
  const rawDecision = safeText(req.body?.decision, 32);
  const notes = safeText(req.body?.notes, 1000);
  const revisionInstructions = safeText(req.body?.revisionInstructions, 1200);
  const aiConclusion = safeText(req.body?.aiConclusion, 800);
  const correctedConclusion = safeText(req.body?.correctedConclusion, 800);
  const pinToMemory = Boolean(req.body?.pinToMemory);

  if (!workspaceId || !taskTitle) {
    res.status(400).json({ error: 'workspaceId and taskTitle are required.' });
    return;
  }
  const allowedDecisions = ['Approved', 'Rejected', 'Changes Requested', 'Correction'];
  if (!allowedDecisions.includes(rawDecision)) {
    res.status(400).json({ error: 'Decision must be Approved, Rejected, Changes Requested, or Correction.' });
    return;
  }
  if (rawDecision === 'Correction' && correctedConclusion.length < 3) {
    res.status(400).json({ error: 'Provide the corrected conclusion (at least 3 characters).' });
    return;
  }
  if ((rawDecision === 'Rejected' || rawDecision === 'Changes Requested') && notes.length < 3 && revisionInstructions.length < 3) {
    res.status(400).json({ error: 'Provide notes or revision instructions for rejection or change requests.' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (derivedRole === 'Guest' || derivedRole === 'Viewer') {
    res.status(403).json({ code: 'INSUFFICIENT_ROLE', error: 'Guests and Viewers cannot submit learning feedback.' });
    return;
  }

  const reviewerName = caller.name || caller.email || 'Member';
  let memoryEntryId: string | undefined;
  let actuallyPinned = false;

  if (pinToMemory && agentId) {
    const lessonText =
      rawDecision === 'Correction'
        ? `Correction on "${taskTitle}": Avoid "${(aiConclusion || 'previous conclusion').slice(0, 140)}". Use: "${correctedConclusion.slice(0, 260)}".`
        : `${rawDecision} feedback on "${taskTitle}": ${(revisionInstructions || notes).slice(0, 320)}`;
    const memRes = addAgentMemory({
      workspaceId,
      agentId,
      category: 'task_context',
      content: lessonText.slice(0, 600),
      createdBy: reviewerName,
    });
    if (memRes.ok) {
      memoryEntryId = memRes.entry.id;
      actuallyPinned = true;
    }
  }

  const entry = saveFeedbackEntry({
    workspaceId,
    taskId: taskId || `task-${Date.now()}`,
    taskTitle,
    agentId: agentId || agentName,
    agentName,
    decision: rawDecision as 'Approved' | 'Rejected' | 'Changes Requested' | 'Correction',
    notes: notes || (rawDecision === 'Correction' ? `Corrected conclusion for "${taskTitle}".` : `${rawDecision} by ${reviewerName}.`),
    revisionInstructions: revisionInstructions || undefined,
    aiConclusion: aiConclusion || undefined,
    correctedConclusion: correctedConclusion || undefined,
    pinnedToMemory: actuallyPinned,
    memoryEntryId,
    reviewerName,
    reviewerRole: derivedRole,
  });

  appendLearningActivity({
    workspaceId,
    actor: reviewerName,
    actorRole: derivedRole,
    category: rawDecision === 'Correction' ? 'correction' : 'feedback',
    action: `${rawDecision}: "${taskTitle}"`,
    detail: `Agent: ${agentName}${actuallyPinned ? ' · Pinned to agent memory' : ''}`,
  });

  res.status(201).json({ feedback: entry });
});

app.post('/api/workforce-learning/proposals/generate', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'INSUFFICIENT_ROLE',
      error: 'Guests and Viewers cannot generate improvement recommendations.',
    });
    return;
  }

  const created = generatePendingProposalsFromEvidence(workspaceId, caller.name || caller.email || 'Member');
  appendLearningActivity({
    workspaceId,
    actor: caller.name || caller.email || 'Member',
    actorRole: derivedRole,
    category: 'proposal',
    action: `Generated ${created.length} improvement recommendation(s)`,
    detail:
      created.length > 0
        ? `Awaiting approval: ${created.map((c) => c.title).join('; ').slice(0, 260)}`
        : 'No new recurring failure thresholds reached.',
  });

  res.json({ created, proposals: listWorkspaceLearningData(workspaceId).proposals });
});

app.post('/api/workforce-learning/proposals/:proposalId/decide', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  const proposalId = safeText(req.params.proposalId, 80);
  const decision = req.body?.decision === 'approve' ? 'approve' : req.body?.decision === 'reject' ? 'reject' : null;
  const decisionNote = safeText(req.body?.decisionNote, 400);

  if (!workspaceId || !proposalId || !decision) {
    res.status(400).json({ error: 'workspaceId, proposalId, and decision (approve|reject) are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'INSUFFICIENT_ROLE',
      error: 'Guests and Viewers cannot approve or reject workforce improvement changes.',
    });
    return;
  }

  const existing = listWorkspaceLearningData(workspaceId).proposals.find((p) => p.id === proposalId);
  if (!existing) {
    res.status(404).json({ error: 'Recommendation not found in this workspace.' });
    return;
  }
  if (existing.status !== 'Pending Approval') {
    res.status(409).json({ error: `Recommendation already resolved (${existing.status}).` });
    return;
  }

  const actor = caller.name || caller.email || 'Owner';
  let appliedMemoryId: string | undefined;
  if (decision === 'approve' && existing.proposedInstruction) {
    const mem = addAgentMemory({
      workspaceId,
      agentId: existing.targetAgentId,
      category: 'rule',
      content: existing.proposedInstruction.slice(0, 600),
      createdBy: actor,
    });
    if (mem.ok) {
      appliedMemoryId = mem.entry.id;
    }
  }

  const updated = decideImprovementProposal({
    workspaceId,
    proposalId,
    decision,
    decidedBy: actor,
    decidedRole: derivedRole,
    decisionNote,
    appliedMemoryId,
  });

  appendLearningActivity({
    workspaceId,
    actor,
    actorRole: derivedRole,
    category: 'approval',
    action: `${decision === 'approve' ? 'Approved & applied' : 'Rejected'} recommendation: "${existing.title}"`,
    detail:
      decision === 'approve'
        ? `Target agent: ${existing.targetAgentName}${appliedMemoryId ? ' · Added rule to agent memory' : ''}`
        : `Target agent: ${existing.targetAgentName}${decisionNote ? ` · Note: ${decisionNote}` : ''}`,
  });

  res.json({ proposal: updated });
});

app.post('/api/workforce-learning/reports/weekly', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80);
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const report = buildWeeklyLearningReport(workspaceId, caller.name || caller.email || 'Member');
  appendLearningActivity({
    workspaceId,
    actor: caller.name || caller.email || 'Member',
    actorRole: derivedRole,
    category: 'report',
    action: 'Generated Weekly AI Team Learning Report',
    detail: `${report.totalEvaluated} evaluation(s) · Avg score: ${report.averageScore ?? 'N/A'}`,
  });
  res.status(201).json({ report });
});

// ---------------------------------------------------------------------------
// Social Media Command Center & Official 3P OAuth Routes
// ---------------------------------------------------------------------------
const SOCIAL_STATE_COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback/social',
};

function canManageSocial(role: string): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager';
}

function canEditSocialContent(role: string): boolean {
  return role !== 'Guest' && role !== 'Viewer';
}

// CSRF guard: enforce exact Origin header on mutating /api/social/* requests
// that rely on cookies rather than an explicit Bearer Authorization header.
app.use('/api/social', (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const hasBearer =
    typeof req.headers.authorization === 'string' &&
    req.headers.authorization.toLowerCase().startsWith('bearer ');
  if (!hasBearer && req.headers.cookie && !isAllowedSocialRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin for cookie-authenticated social mutation.' });
    return;
  }
  next();
});

// Safe public profile/page/channel URL detector (never fetches URLs, never proves ownership)
app.post('/api/social/identify-url', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const result = parseSocialProfileUrl(rawUrl);
  if (result.status === 'supported') {
    const creds = getPlatformCredentials(result.platform);
    res.json({
      ...result,
      configured: creds.configured,
      missingEnvVars: creds.missingEnvVars,
      callbackUrl: getSocialCallbackUrl(result.platform),
      scopes: SOCIAL_PLATFORM_SPECS[result.platform].scopes,
      requiredReviewNote: SOCIAL_PLATFORM_SPECS[result.platform].requiredReviewNote,
      apiTierNote: SOCIAL_PLATFORM_SPECS[result.platform].apiTierNote,
      supportsDirectTextPost: SOCIAL_PLATFORM_SPECS[result.platform].supportsDirectTextPost,
      mediaNote: SOCIAL_PLATFORM_SPECS[result.platform].mediaNote,
    });
    return;
  }
  res.json(result);
});

// Official OAuth callback (both with and without trailing slash; never returns 502/503/504)
app.get(
  ['/auth/callback/social/:platform', '/auth/callback/social/:platform/'],
  async (req: Request, res: Response) => {
    const rawPlatform = req.params.platform;
    if (!isValidSocialPlatform(rawPlatform)) {
      res.status(400).type('html').send('<!doctype html><html><body><p>Unsupported social platform.</p></body></html>');
      return;
    }
    const platform: SocialPlatformId = rawPlatform;
    const error = typeof req.query.error === 'string' ? req.query.error : undefined;
    const errorDesc = typeof req.query.error_description === 'string' ? req.query.error_description : undefined;
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const cookies = parseCookieHeader(req.headers.cookie);
    const stateNonce = cookies[SOCIAL_OAUTH_STATE_COOKIE];

    res.clearCookie(SOCIAL_OAUTH_STATE_COOKIE, SOCIAL_STATE_COOKIE_OPTS);

    if (error) {
      res
        .status(400)
        .type('html')
        .send(renderSocialOAuthCallbackHtml(false, platform, errorDesc || error));
      return;
    }

    const stateRecord = consumeSocialOAuthState(state, stateNonce, platform);
    if (!code || !stateRecord) {
      res
        .status(400)
        .type('html')
        .send(renderSocialOAuthCallbackHtml(false, platform, 'Invalid or expired OAuth state. Please try connecting again.'));
      return;
    }

    try {
      await exchangeSocialCodeAndConnect({ platform, code, stateRecord });
      res.status(200).type('html').send(renderSocialOAuthCallbackHtml(true, platform));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OAuth token exchange failed.';
      appendSocialLog({
        workspaceId: stateRecord.workspaceId,
        level: 'error',
        category: 'oauth',
        platform,
        actor: stateRecord.userName || 'Owner',
        message: `OAuth callback failed for ${SOCIAL_PLATFORM_SPECS[platform].name}: ${msg}`,
      });
      res.status(500).type('html').send(renderSocialOAuthCallbackHtml(false, platform, msg));
    }
  }
);

app.get('/api/social/state', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  const data = listWorkspaceSocialData(workspaceId);
  const platforms = SOCIAL_PLATFORM_LIST.map((pid) => {
    const spec = SOCIAL_PLATFORM_SPECS[pid];
    const creds = getPlatformCredentials(pid);
    const connectedAccounts = data.accounts.filter((a) => a.platform === pid);
    return {
      id: spec.id,
      name: spec.name,
      shortName: spec.shortName,
      authStandard: spec.authStandard,
      scopes: spec.scopes,
      configured: creds.configured,
      missingEnvVars: creds.missingEnvVars,
      requiredClientIdEnvVars: spec.clientIdEnvVars,
      requiredClientSecretEnvVars: spec.clientSecretEnvVars,
      callbackUrl: getSocialCallbackUrl(pid),
      maxCharacters: spec.maxCharacters,
      rateLimitPerHour: spec.rateLimitPerHour,
      supportsDirectTextPost: spec.supportsDirectTextPost,
      mediaNote: spec.mediaNote,
      developerPortalUrl: spec.developerPortalUrl,
      requiredReviewNote: spec.requiredReviewNote,
      apiTierNote: spec.apiTierNote,
      connectedCount: connectedAccounts.filter((a) => a.status === 'connected').length,
    };
  });

  const failedPosts = data.posts.filter((p) => p.status === 'failed');
  res.json({
    workspaceId,
    tokenVaultMode: getTokenVaultMode(),
    geminiConfigured: getProviderStatus().configured,
    scheduler: getSocialSchedulerStatus(workspaceId),
    platforms,
    aiRoles: SOCIAL_AI_TEAM_ROLES,
    accounts: data.accounts,
    posts: data.posts,
    recurringRules: data.recurringRules,
    analytics: data.analytics,
    logs: data.logs,
    alerts: failedPosts.map((p) => ({
      postId: p.id,
      platform: p.platform,
      title: p.title || p.content.slice(0, 60),
      error: p.lastError || 'Publishing failed',
      errorType: p.lastErrorType,
      nextRetryAt: p.nextRetryAt,
      retryCount: p.retryCount,
      updatedAt: p.updatedAt,
    })),
    summary: {
      connectedAccounts: data.accounts.filter((a) => a.status === 'connected').length,
      scheduledPosts: data.posts.filter((p) => p.status === 'scheduled').length,
      publishedPosts: data.posts.filter((p) => p.status === 'published').length,
      failedPosts: failedPosts.length,
      pendingApprovals: data.posts.filter((p) => p.status === 'pending_approval').length,
      pausedPosts: data.posts.filter((p) => p.status === 'paused').length,
      activeWorkflows: data.recurringRules.filter((r) => !r.paused).length,
    },
  });
});

app.get('/api/social/oauth/url', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
  const platform = typeof req.query.platform === 'string' ? req.query.platform.trim() : '';
  if (!caller || !workspaceId || !isValidSocialPlatform(platform)) {
    res.status(400).json({ error: 'Valid workspaceId and platform are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can connect social accounts.' });
    return;
  }

  const built = buildSocialOAuthAuthorizationUrl({
    workspaceId,
    platform,
    userId: caller.uid,
    userName: caller.name || caller.email || 'Owner',
  });
  if (!built.ok) {
    res.status(400).json({
      error: built.error,
      missingEnvVars: built.missingEnvVars,
      redirectUri: built.redirectUri,
      configured: false,
    });
    return;
  }

  res.cookie(SOCIAL_OAUTH_STATE_COOKIE, built.nonce, {
    ...SOCIAL_STATE_COOKIE_OPTS,
    maxAge: 10 * 60 * 1000,
  });
  res.json({ url: built.url, redirectUri: built.redirectUri, platform });
});

app.delete('/api/social/accounts/:accountId', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId =
    typeof req.query.workspaceId === 'string'
      ? req.query.workspaceId.trim()
      : String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can disconnect social accounts.' });
    return;
  }
  const ok = disconnectSocialAccount(workspaceId, req.params.accountId);
  if (!ok) {
    res.status(404).json({ error: 'Social account not found in this workspace.' });
    return;
  }
  appendSocialLog({
    workspaceId,
    level: 'info',
    category: 'oauth',
    actor: caller.name || caller.email || 'Owner',
    message: `Disconnected social account (${req.params.accountId}) and purged encrypted tokens.`,
  });
  res.json({ disconnected: true });
});

app.post('/api/social/accounts/:accountId/refresh', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || req.query.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can refresh account tokens.' });
    return;
  }
  const result = await refreshSocialAccountToken(workspaceId, req.params.accountId, caller.name || 'Owner');
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/social/posts', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  const platform = req.body?.platform;
  const content = cleanSocialText(req.body?.content, 10000);
  if (!caller || !workspaceId || !isValidSocialPlatform(platform) || !content) {
    res.status(400).json({ error: 'workspaceId, valid platform, and content are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canEditSocialContent(role)) {
    res.status(403).json({ error: 'Viewers and Guests cannot create social posts.' });
    return;
  }

  const mediaUrlRaw = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
  if (mediaUrlRaw && !isValidPublicHttpsUrl(mediaUrlRaw)) {
    res.status(400).json({ error: 'mediaUrl must be a valid public https:// URL (private/local addresses are blocked).' });
    return;
  }
  const scheduledAtRaw = typeof req.body?.scheduledAt === 'string' ? req.body.scheduledAt.trim() : '';
  if (scheduledAtRaw && Number.isNaN(new Date(scheduledAtRaw).getTime())) {
    res.status(400).json({ error: 'scheduledAt must be a valid ISO date/time string.' });
    return;
  }

  const created = createSocialPost({
    workspaceId,
    platform,
    accountId: typeof req.body?.accountId === 'string' ? req.body.accountId : undefined,
    title: typeof req.body?.title === 'string' ? req.body.title : undefined,
    content,
    hashtags: Array.isArray(req.body?.hashtags) ? req.body.hashtags : [],
    mediaUrl: mediaUrlRaw || undefined,
    boardId: typeof req.body?.boardId === 'string' ? req.body.boardId : undefined,
    sourceAgentRole: typeof req.body?.sourceAgentRole === 'string' ? req.body.sourceAgentRole : undefined,
    contentType: typeof req.body?.contentType === 'string' ? req.body.contentType : 'post',
    // Approval required by default for safety
    requiresApproval: req.body?.requiresApproval === false && canManageSocial(role) ? false : true,
    scheduledAt: scheduledAtRaw ? new Date(scheduledAtRaw).toISOString() : undefined,
    createdBy: caller.name || caller.email || 'Member',
  });

  if (created.duplicateOf) {
    appendSocialLog({
      workspaceId,
      level: 'warning',
      category: 'duplicate',
      platform,
      actor: caller.name || 'Member',
      message: `Duplicate-post guard blocked saving identical already-published content (${created.duplicateOf.id}).`,
    });
    res.status(409).json({
      error: `Duplicate post prevented: identical content was already published (post ${created.duplicateOf.id}).`,
      duplicateOfId: created.duplicateOf.id,
    });
    return;
  }

  appendSocialLog({
    workspaceId,
    level: 'info',
    category: 'schedule',
    platform,
    postId: created.post?.id,
    actor: caller.name || 'Member',
    message: created.post?.scheduledAt
      ? `Created ${SOCIAL_PLATFORM_SPECS[platform].shortName} post scheduled for ${created.post.scheduledAt} (${created.post.status}).`
      : `Created ${SOCIAL_PLATFORM_SPECS[platform].shortName} draft (${created.post?.status}).`,
  });
  res.status(201).json({ post: created.post });
});

app.patch('/api/social/posts/:postId', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canEditSocialContent(role)) {
    res.status(403).json({ error: 'Viewers and Guests cannot modify social posts.' });
    return;
  }

  const existing = getSocialPost(workspaceId, req.params.postId);
  if (!existing) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  if (existing.status === 'published') {
    res.status(400).json({ error: 'Published posts cannot be modified.' });
    return;
  }

  const action = typeof req.body?.action === 'string' ? req.body.action : '';
  if (action === 'pause') {
    const updated = updateSocialPost(workspaceId, existing.id, { status: 'paused' });
    appendSocialLog({
      workspaceId, level: 'info', category: 'schedule', platform: existing.platform, postId: existing.id,
      actor: caller.name || 'Member', message: 'Paused scheduled social post.',
    });
    res.json({ post: updated });
    return;
  }
  if (action === 'resume') {
    const nextStatus =
      existing.requiresApproval && existing.approvalStatus !== 'Approved'
        ? 'pending_approval'
        : existing.scheduledAt
        ? 'scheduled'
        : 'draft';
    const updated = updateSocialPost(workspaceId, existing.id, { status: nextStatus });
    appendSocialLog({
      workspaceId, level: 'info', category: 'schedule', platform: existing.platform, postId: existing.id,
      actor: caller.name || 'Member', message: `Resumed post (status: ${nextStatus}).`,
    });
    res.json({ post: updated });
    return;
  }
  if (action === 'cancel') {
    const updated = updateSocialPost(workspaceId, existing.id, { status: 'cancelled', nextRetryAt: undefined });
    appendSocialLog({
      workspaceId, level: 'warning', category: 'schedule', platform: existing.platform, postId: existing.id,
      actor: caller.name || 'Member', message: 'Cancelled scheduled social post.',
    });
    res.json({ post: updated });
    return;
  }

  let nextMediaUrl = existing.mediaUrl;
  if (typeof req.body?.mediaUrl === 'string') {
    const trimmedMedia = cleanSocialText(req.body.mediaUrl, 600);
    if (trimmedMedia && !isValidPublicHttpsUrl(trimmedMedia)) {
      res.status(400).json({ error: 'mediaUrl must be a valid public https:// URL (private/local addresses are blocked).' });
      return;
    }
    nextMediaUrl = trimmedMedia || undefined;
  }
  let nextScheduledAt = existing.scheduledAt;
  if (typeof req.body?.scheduledAt === 'string') {
    const trimmedSched = req.body.scheduledAt.trim();
    if (trimmedSched && Number.isNaN(new Date(trimmedSched).getTime())) {
      res.status(400).json({ error: 'scheduledAt must be a valid ISO date/time string.' });
      return;
    }
    nextScheduledAt = trimmedSched ? new Date(trimmedSched).toISOString() : undefined;
  }

  const contentChanged = typeof req.body?.content === 'string' && req.body.content !== existing.content;
  const updated = updateSocialPost(workspaceId, existing.id, {
    title: typeof req.body?.title === 'string' ? cleanSocialText(req.body.title, 200) : existing.title,
    content: typeof req.body?.content === 'string' ? cleanSocialText(req.body.content, 10000) : existing.content,
    hashtags: Array.isArray(req.body?.hashtags)
      ? req.body.hashtags.map((h: unknown) => cleanSocialText(h, 60).replace(/^#*/, '')).filter(Boolean).slice(0, 30)
      : existing.hashtags,
    mediaUrl: nextMediaUrl,
    accountId: typeof req.body?.accountId === 'string' ? req.body.accountId || undefined : existing.accountId,
    scheduledAt: nextScheduledAt,
    // Reset approval whenever content changes on a previously approved post
    approvalStatus:
      contentChanged && existing.requiresApproval
        ? 'Pending'
        : existing.approvalStatus,
    status:
      contentChanged && existing.requiresApproval
        ? 'pending_approval'
        : existing.status,
  });
  res.json({ post: updated });
});

app.post('/api/social/posts/:postId/approve', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can approve social posts.' });
    return;
  }
  const existing = getSocialPost(workspaceId, req.params.postId);
  if (!existing) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const nextStatus = existing.scheduledAt ? 'scheduled' : 'draft';
  const updated = updateSocialPost(workspaceId, existing.id, {
    approvalStatus: 'Approved',
    approvedBy: caller.name || caller.email || 'Owner',
    approvedAt: new Date().toISOString(),
    approvalNote: cleanSocialText(req.body?.note, 400) || undefined,
    status: existing.status === 'pending_approval' || existing.status === 'failed' ? nextStatus : existing.status,
    nextRetryAt: undefined,
  });
  appendSocialLog({
    workspaceId,
    level: 'success',
    category: 'approval',
    platform: existing.platform,
    postId: existing.id,
    actor: caller.name || 'Owner',
    message: `Approved ${SOCIAL_PLATFORM_SPECS[existing.platform].shortName} post for publishing (${nextStatus}).`,
  });
  res.json({ post: updated });
});

app.post('/api/social/posts/:postId/reject', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can reject social posts.' });
    return;
  }
  const existing = getSocialPost(workspaceId, req.params.postId);
  if (!existing) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const updated = updateSocialPost(workspaceId, existing.id, {
    approvalStatus: 'Rejected',
    approvalNote: cleanSocialText(req.body?.note, 400) || 'Rejected during human review.',
    status: 'cancelled',
    nextRetryAt: undefined,
  });
  appendSocialLog({
    workspaceId,
    level: 'warning',
    category: 'approval',
    platform: existing.platform,
    postId: existing.id,
    actor: caller.name || 'Owner',
    message: `Rejected ${SOCIAL_PLATFORM_SPECS[existing.platform].shortName} post during review.`,
  });
  res.json({ post: updated });
});

app.post('/api/social/posts/:postId/publish', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can publish social posts.' });
    return;
  }
  const result = await publishSocialPostNow({
    workspaceId,
    postId: req.params.postId,
    actor: caller.name || caller.email || 'Owner',
  });
  if (!result.ok) {
    res.status(result.errorType === 'duplicate' ? 409 : 400).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/social/posts/:postId/retry', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can retry failed posts.' });
    return;
  }
  const result = await publishSocialPostNow({
    workspaceId,
    postId: req.params.postId,
    actor: caller.name || caller.email || 'Owner',
    isRetry: true,
  });
  if (!result.ok) {
    res.status(result.errorType === 'duplicate' ? 409 : 400).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/social/recurring', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  const name = cleanSocialText(req.body?.name, 140);
  const topicPillar = cleanSocialText(req.body?.topicPillar, 140);
  const contentTemplate = cleanSocialText(req.body?.contentTemplate, 2500);
  const platforms = Array.isArray(req.body?.platforms)
    ? req.body.platforms.filter(isValidSocialPlatform)
    : [];
  const freqRaw = String(req.body?.frequency || 'weekly');
  const frequency = (['daily', 'weekly', 'biweekly', 'monthly'].includes(freqRaw)
    ? freqRaw
    : 'weekly') as 'daily' | 'weekly' | 'biweekly' | 'monthly';

  if (!caller || !workspaceId || !name || !contentTemplate || platforms.length === 0) {
    res.status(400).json({ error: 'workspaceId, name, contentTemplate, and at least one platform are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can create recurring workflows.' });
    return;
  }

  const rule = createRecurringSocialRule({
    workspaceId,
    name,
    platforms,
    frequency,
    timeOfDayUtc: typeof req.body?.timeOfDayUtc === 'string' ? req.body.timeOfDayUtc : '09:00',
    topicPillar: topicPillar || name,
    contentTemplate,
    hashtags: Array.isArray(req.body?.hashtags) ? req.body.hashtags : [],
    requiresApproval: true,
    createdBy: caller.name || caller.email || 'Owner',
  });
  appendSocialLog({
    workspaceId,
    level: 'info',
    category: 'schedule',
    actor: caller.name || 'Owner',
    message: `Created recurring workflow "${rule.name}" (${rule.frequency}, approval required).`,
  });
  res.status(201).json({ rule });
});

app.post('/api/social/recurring/:ruleId/toggle', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  const paused = Boolean(req.body?.paused);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can pause or resume workflows.' });
    return;
  }
  const updated = toggleRecurringSocialRule(workspaceId, req.params.ruleId, paused);
  if (!updated) {
    res.status(404).json({ error: 'Recurring workflow not found.' });
    return;
  }
  appendSocialLog({
    workspaceId,
    level: 'info',
    category: 'schedule',
    actor: caller.name || 'Owner',
    message: `${paused ? 'Paused' : 'Resumed'} recurring workflow "${updated.name}".`,
  });
  res.json({ rule: updated });
});

app.delete('/api/social/recurring/:ruleId', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId =
    typeof req.query.workspaceId === 'string'
      ? req.query.workspaceId.trim()
      : String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can delete recurring workflows.' });
    return;
  }
  const ok = deleteRecurringSocialRule(workspaceId, req.params.ruleId);
  if (!ok) {
    res.status(404).json({ error: 'Recurring workflow not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.post('/api/social/scheduler/run', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canManageSocial(role)) {
    res.status(403).json({ error: 'Only Owner, Admin, or Manager can trigger the scheduler.' });
    return;
  }
  const result = await runDueSocialJobs('manual');
  res.json({ ...result, status: getSocialSchedulerStatus(workspaceId) });
});

app.post('/api/social/analytics/refresh', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const accounts = listWorkspaceSocialData(workspaceId).accounts;
  if (accounts.length === 0) {
    res.json({
      refreshed: 0,
      results: [],
      message: 'No official social media accounts are connected yet.',
    });
    return;
  }
  const results = [];
  for (const acc of accounts) {
    const r = await refreshLiveAnalyticsForAccount(workspaceId, acc.id, caller.name || 'Member');
    results.push({ accountId: acc.id, platform: acc.platform, accountName: acc.accountName, ...r });
  }
  res.json({
    refreshed: results.filter((r) => r.ok).length,
    results,
  });
});

app.post('/api/social/ai/generate', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = String(req.body?.workspaceId || '').trim();
  const modeRaw = String(req.body?.mode || 'single_post');
  const mode = (['single_post', 'adapt_post', 'content_calendar', 'video_metadata'].includes(modeRaw)
    ? modeRaw
    : 'single_post') as 'single_post' | 'adapt_post' | 'content_calendar' | 'video_metadata';
  const topicOrSource = cleanSocialText(req.body?.topicOrSource, 3500);
  const platforms = Array.isArray(req.body?.platforms)
    ? req.body.platforms.filter(isValidSocialPlatform)
    : [];

  if (!caller || !workspaceId || !topicOrSource || platforms.length === 0) {
    res.status(400).json({ error: 'workspaceId, topicOrSource, and at least one platform are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canEditSocialContent(role)) {
    res.status(403).json({ error: 'Viewers and Guests cannot generate AI social content.' });
    return;
  }

  try {
    const generated = await generateSocialContentWithAI({
      userId: caller.uid,
      workspaceId,
      mode,
      topicOrSource,
      tone: typeof req.body?.tone === 'string' ? cleanSocialText(req.body.tone, 120) : undefined,
      audience: typeof req.body?.audience === 'string' ? cleanSocialText(req.body.audience, 200) : undefined,
      platforms,
      daysCount: typeof req.body?.daysCount === 'number' ? req.body.daysCount : undefined,
      selectedRoleId: typeof req.body?.selectedRoleId === 'string' ? req.body.selectedRoleId : undefined,
    });
    appendSocialLog({
      workspaceId,
      level: 'success',
      category: 'ai',
      actor: caller.name || 'Member',
      message: `Generated ${generated.items.length} ${mode} draft(s) via ${generated.usedRole} (${generated.modelLabel}).`,
    });
    res.json(generated);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI content generation failed.';
    res.status(500).json({ error: msg });
  }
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
app.get('/api/integrations/status', async (req: Request, res: Response) => {
  const caller = await resolveOptionalCaller(req);
  res.json({ integrations: getIntegrationsStatus(caller?.uid) });
});

app.get('/api/integrations/webhooks', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json({ webhooks: listWebhooks(workspaceId) });
});

app.post('/api/integrations/webhooks', requireVerifiedAuth, async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_workflows');
  if (!auth.ok) return;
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
    createdBy: auth.actorName,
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

app.delete('/api/integrations/webhooks/:hookId', requireVerifiedAuth, async (req: Request, res: Response) => {
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_workflows');
  if (!auth.ok) return;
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
// AI Workforce Command Center Routes (Analytics, Controls, Audit, CSV Export)
// ---------------------------------------------------------------------------
app.get('/api/command-center/overview', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const dateRangeRaw = safeText(String(req.query.dateRange || '30d'), 10);
  const dateRange: DateRangePreset =
    dateRangeRaw === '7d' || dateRangeRaw === '30d' || dateRangeRaw === '90d' || dateRangeRaw === 'all'
      ? dateRangeRaw
      : '30d';

  const snapshot = buildCommandCenterSnapshot(
    {
      workspaceId,
      filters: {
        dateRange,
        startDate: safeText(String(req.query.startDate || ''), 20) || undefined,
        endDate: safeText(String(req.query.endDate || ''), 20) || undefined,
        teamId: safeText(String(req.query.teamId || ''), 80) || undefined,
        projectId: safeText(String(req.query.projectId || ''), 80) || undefined,
        agentId: safeText(String(req.query.agentId || ''), 80) || undefined,
      },
    },
    caller.uid
  );
  res.json(snapshot);
});

app.post('/api/command-center/overview', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const snapshot = buildCommandCenterSnapshot(
    {
      workspaceId,
      filters: req.body?.filters && typeof req.body.filters === 'object' ? req.body.filters : undefined,
      teams: Array.isArray(req.body?.teams) ? req.body.teams : [],
      agents: Array.isArray(req.body?.agents) ? req.body.agents : [],
      projects: Array.isArray(req.body?.projects) ? req.body.projects : [],
      tasks: Array.isArray(req.body?.tasks) ? req.body.tasks : [],
      executionLogs: Array.isArray(req.body?.executionLogs) ? req.body.executionLogs : [],
    },
    caller.uid
  );
  res.json(snapshot);
});

app.get('/api/command-center/audit', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  res.json({ logs: listCommandCenterAudit(workspaceId, 100) });
});

app.post('/api/command-center/control', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const action = safeText(req.body?.action, 40);
  const targetId = safeText(req.body?.targetId, 120);
  if (!targetId) {
    res.status(400).json({ error: 'Missing targetId for control action.' });
    return;
  }

  const authz = authorizeWorkspaceAction(actorRole, 'execute_workflow');
  if (!authz.allowed) {
    recordCommandCenterAudit({
      workspaceId,
      actorId: caller.uid,
      actorName: caller.name,
      actorRole,
      action:
        action === 'pause'
          ? 'pause_execution'
          : action === 'resume'
          ? 'resume_execution'
          : action === 'cancel'
          ? 'cancel_execution'
          : 'retry_execution',
      targetType: 'workflow_execution',
      targetId,
      outcome: 'blocked',
      detail: authz.reason || 'Role not permitted to control executions.',
    });
    res.status(403).json({ error: authz.reason });
    return;
  }

  const rawAgents = Array.isArray(req.body?.availableAgents) ? req.body.availableAgents : [];
  const availableAgents = rawAgents.slice(0, 50).map(
    (a: { id: string; name: string; role: string; instructions?: string; capabilities?: string[] }) => ({
      id: safeText(a.id, 80),
      name: safeText(a.name, 80),
      role: safeText(a.role, 80),
      instructions: safeText(a.instructions, 1200),
      capabilities: Array.isArray(a.capabilities) ? a.capabilities.slice(0, 10) : [],
    })
  );

  if (action === 'pause') {
    const out = pauseWorkflowExecution(targetId, workspaceId);
    recordCommandCenterAudit({
      workspaceId,
      actorId: caller.uid,
      actorName: caller.name,
      actorRole,
      action: 'pause_execution',
      targetType: 'workflow_execution',
      targetId,
      outcome: out.ok ? 'allowed' : 'error',
      detail: out.ok ? 'Paused workflow execution.' : out.error || 'Could not pause execution.',
    });
    if (!out.ok) {
      res.status(out.statusCode || 400).json({ error: out.error });
      return;
    }
    res.json({ ok: true, execution: out.execution, state: getWorkspaceWorkflowState(workspaceId) });
    return;
  }

  if (action === 'resume') {
    const out = await resumeWorkflowExecution({
      executionId: targetId,
      workspaceId,
      userId: caller.uid,
      availableAgents,
    });
    recordCommandCenterAudit({
      workspaceId,
      actorId: caller.uid,
      actorName: caller.name,
      actorRole,
      action: 'resume_execution',
      targetType: 'workflow_execution',
      targetId,
      outcome: out.ok ? 'allowed' : 'error',
      detail: out.ok ? `Resumed execution (status: ${out.execution?.status}).` : out.error || 'Could not resume execution.',
    });
    if (!out.ok) {
      res.status(out.statusCode || 400).json({ error: out.error });
      return;
    }
    res.json({ ok: true, execution: out.execution, steps: out.steps, state: getWorkspaceWorkflowState(workspaceId) });
    return;
  }

  if (action === 'cancel') {
    const out = cancelWorkflowExecution(targetId, workspaceId);
    recordCommandCenterAudit({
      workspaceId,
      actorId: caller.uid,
      actorName: caller.name,
      actorRole,
      action: 'cancel_execution',
      targetType: 'workflow_execution',
      targetId,
      outcome: out.ok ? 'allowed' : 'error',
      detail: out.ok ? 'Cancelled workflow execution.' : out.error || 'Could not cancel execution.',
    });
    if (!out.ok) {
      res.status(400).json({ error: out.error });
      return;
    }
    res.json({ ok: true, execution: out.execution, state: getWorkspaceWorkflowState(workspaceId) });
    return;
  }

  if (action === 'retry') {
    const out = await retryFailedExecution({
      executionId: targetId,
      workspaceId,
      userId: caller.uid,
      availableAgents,
    });
    recordCommandCenterAudit({
      workspaceId,
      actorId: caller.uid,
      actorName: caller.name,
      actorRole,
      action: 'retry_execution',
      targetType: 'workflow_execution',
      targetId,
      outcome: out.ok ? 'allowed' : 'error',
      detail: out.ok ? `Retried execution (status: ${out.execution?.status}).` : out.error || 'Could not retry execution.',
    });
    if (!out.ok) {
      res.status(out.statusCode || 400).json({ error: out.error });
      return;
    }
    res.json({ ok: true, execution: out.execution, steps: out.steps, state: getWorkspaceWorkflowState(workspaceId) });
    return;
  }

  if (action === 'record_task_action') {
    const note = safeText(req.body?.detail, 300) || 'Recorded task control action.';
    recordCommandCenterAudit({
      workspaceId,
      actorId: caller.uid,
      actorName: caller.name,
      actorRole,
      action: 'task_control',
      targetType: 'task',
      targetId,
      outcome: 'allowed',
      detail: note,
    });
    res.json({ ok: true });
    return;
  }

  res.status(400).json({ error: 'Unsupported control action. Use pause, resume, cancel, retry, or record_task_action.' });
});

app.post('/api/command-center/export-csv', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }

  const rawDataset = safeText(req.body?.dataset || 'overview', 20);
  const dataset: ExportDatasetKind =
    rawDataset === 'tasks' ||
    rawDataset === 'workflows' ||
    rawDataset === 'agents' ||
    rawDataset === 'audit'
      ? rawDataset
      : 'overview';

  const rawTasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
  const snapshot = buildCommandCenterSnapshot(
    {
      workspaceId,
      filters: req.body?.filters && typeof req.body.filters === 'object' ? req.body.filters : undefined,
      teams: Array.isArray(req.body?.teams) ? req.body.teams : [],
      agents: Array.isArray(req.body?.agents) ? req.body.agents : [],
      projects: Array.isArray(req.body?.projects) ? req.body.projects : [],
      tasks: rawTasks,
      executionLogs: Array.isArray(req.body?.executionLogs) ? req.body.executionLogs : [],
    },
    caller.uid
  );

  const built = buildCommandCenterCsv(snapshot, dataset, rawTasks);
  recordCommandCenterAudit({
    workspaceId,
    actorId: caller.uid,
    actorName: caller.name,
    actorRole: resolveHubActorRole(req, workspaceId, caller.uid),
    action: 'export_csv',
    targetType: 'report',
    targetId: dataset,
    outcome: 'allowed',
    detail: `Exported ${dataset} CSV (${built.rowCount} rows, range: ${snapshot.appliedFilters.dateRange}).`,
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
  res.send(built.csv);
});

// ---------------------------------------------------------------------------
// Global Collaboration Hub Routes (India-First, Global-Ready)
// ---------------------------------------------------------------------------
function resolveHubActorRole(_req: Request, workspaceId: string, uid: string): ReturnType<typeof normalizeRole> {
  // Server-stored hub membership role always takes precedence; never trust client-claimed roles
  const fallback = isWorkspaceOwner(workspaceId, uid) ? 'Owner' : 'Member';
  return getHubRoleForUser(workspaceId, uid, fallback);
}

app.get('/api/hub/state', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    recordSecurityEvent({
      workspaceId,
      userId: caller.uid,
      actorName: caller.name,
      actorRole: caller.role,
      eventType: 'workspace_access_denied',
      severity: 'high',
      target: `GET /api/hub/state (${workspaceId})`,
      detail: membership.reason || 'Cross-workspace access attempt blocked.',
      ipHash: hashIpAddress(req.ip),
      outcome: 'blocked',
    });
    res.status(403).json({ error: membership.reason });
    return;
  }
  const effectiveRole = resolveHubActorRole(req, workspaceId, caller.uid);
  res.json({
    ...getHubState(workspaceId, caller.uid),
    effectiveRole,
  });
});

app.post('/api/hub/workspaces', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const name = safeText(req.body?.name, 100);
  if (name.length < 2) {
    res.status(400).json({ error: 'Workspace name must be at least 2 characters.' });
    return;
  }
  const ws = createHubWorkspace({
    ownerId: caller.uid,
    ownerName: caller.name,
    ownerEmail: caller.email || `${caller.uid}@local.taskverse`,
    name,
    industry: safeText(req.body?.industry, 80) || 'Technology',
    description: safeText(req.body?.description, 300),
    country: safeText(req.body?.country, 60) || 'India',
    timezone: safeText(req.body?.timezone, 60) || 'Asia/Kolkata',
    language: safeText(req.body?.language, 10) || 'en-IN',
    currency: safeText(req.body?.currency, 10) || 'INR',
  });
  bindWorkspaceOwner(ws.id, caller.uid);
  res.status(201).json({ workspace: ws, state: getHubState(ws.id, caller.uid) });
});

app.put('/api/hub/preferences', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'edit_workspace');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const preferences = updateHubPreferences({
    workspaceId,
    actorName: caller.name,
    actorRole,
    language: safeText(req.body?.language, 10),
    timezone: safeText(req.body?.timezone, 60),
    currency: safeText(req.body?.currency, 10),
    country: safeText(req.body?.country, 60),
  });
  res.json({ preferences, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/invitations', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const targetRole = safeText(req.body?.role, 30) || 'Member';
  const authz = authorizeWorkspaceAction(actorRole, 'invite_member', targetRole);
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
    res.status(400).json({ error: 'Enter invitee full name (at least 2 characters).' });
    return;
  }
  const invitation = createHubInvitation({
    workspaceId,
    invitedById: caller.uid,
    invitedByName: caller.name,
    actorRole,
    name,
    email,
    role: targetRole,
    country: safeText(req.body?.country, 60) || 'India',
    phoneCountryCode: safeText(req.body?.phoneCountryCode, 10) || '+91',
    timezone: safeText(req.body?.timezone, 60) || 'Asia/Kolkata',
  });
  recordSecurityEvent({
    workspaceId,
    userId: caller.uid,
    actorName: caller.name,
    actorRole,
    eventType: 'invitation_created',
    severity: 'info',
    target: `${email} (${targetRole})`,
    detail: 'Queued in-app workspace invitation (no email provider configured).',
    ipHash: hashIpAddress(req.ip),
    outcome: 'allowed',
  });
  res.status(201).json({ invitation, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/invitations/:id/respond', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const action = safeText(req.body?.action, 16);
  if (action !== 'accept' && action !== 'reject' && action !== 'revoke') {
    res.status(400).json({ error: 'Action must be accept, reject, or revoke.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  let grantMemberOnAccept = false;
  if (action === 'revoke') {
    if (!membership.allowed) {
      res.status(403).json({ error: membership.reason });
      return;
    }
    const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
    const authz = authorizeWorkspaceAction(actorRole, 'invite_member');
    if (!authz.allowed) {
      res.status(403).json({ error: authz.reason });
      return;
    }
  } else if (!membership.allowed) {
    // Allow an authenticated invitee whose VERIFIED email matches the pending invitation to accept/reject
    if (caller.authSource === 'firebase_auth' && caller.emailVerified !== true) {
      res.status(403).json({
        error: 'Verify your email address in Firebase Auth before responding to this invitation.',
      });
      return;
    }
    const pre = getHubState(workspaceId, caller.uid).invitations.find(
      (i) => i.id === req.params.id && i.status === 'Pending In-App'
    );
    if (!pre || !caller.email || pre.email.toLowerCase() !== caller.email.toLowerCase()) {
      res.status(403).json({ error: 'You are not authorized to respond to this invitation.' });
      return;
    }
    grantMemberOnAccept = action === 'accept';
  }
  const out = respondHubInvitation({
    workspaceId,
    invitationId: safeText(req.params.id, 100),
    action,
    actorId: caller.uid,
    actorName: caller.name,
    actorRole: resolveHubActorRole(req, workspaceId, caller.uid),
  });
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  if (grantMemberOnAccept) {
    addVerifiedWorkspaceMember(workspaceId, caller.uid);
  }
  res.json({ ...out, state: getHubState(workspaceId, caller.uid) });
});

app.patch('/api/hub/members/:id/role', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const newRole = safeText(req.body?.role, 30);
  const authz = authorizeWorkspaceAction(actorRole, 'change_role', newRole);
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const out = updateHubMemberRole({
    workspaceId,
    memberId: safeText(req.params.id, 100),
    newRole,
    actorName: caller.name,
    actorRole,
  });
  if (!out.ok) {
    recordSecurityEvent({
      workspaceId,
      userId: caller.uid,
      actorName: caller.name,
      actorRole,
      eventType: 'permission_denied',
      severity: 'warning',
      target: `PATCH /api/hub/members/${req.params.id}/role`,
      detail: out.error,
      ipHash: hashIpAddress(req.ip),
      outcome: 'blocked',
    });
    res.status(out.status).json({ error: out.error });
    return;
  }
  recordSecurityEvent({
    workspaceId,
    userId: caller.uid,
    actorName: caller.name,
    actorRole,
    eventType: 'member_role_changed',
    severity: 'warning',
    target: `${out.member.email}`,
    detail: `Updated workspace member role to ${out.member.role}.`,
    ipHash: hashIpAddress(req.ip),
    outcome: 'allowed',
  });
  res.json({ ...out, state: getHubState(workspaceId, caller.uid) });
});

app.delete('/api/hub/members/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'remove_member');
  if (!authz.allowed) {
    recordSecurityEvent({
      workspaceId,
      userId: caller.uid,
      actorName: caller.name,
      actorRole,
      eventType: 'permission_denied',
      severity: 'warning',
      target: `DELETE /api/hub/members/${req.params.id}`,
      detail: authz.reason || 'Unauthorized member removal attempt.',
      ipHash: hashIpAddress(req.ip),
      outcome: 'blocked',
    });
    res.status(403).json({ error: authz.reason });
    return;
  }
  const removedUid = getMemberUserId(workspaceId, safeText(req.params.id, 100));
  const out = removeHubMember({
    workspaceId,
    memberId: safeText(req.params.id, 100),
    actorName: caller.name,
    actorRole,
  });
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  if (removedUid) revokeWorkspaceMember(workspaceId, removedUid);
  recordSecurityEvent({
    workspaceId,
    userId: caller.uid,
    actorName: caller.name,
    actorRole,
    eventType: 'member_removed',
    severity: 'warning',
    target: safeText(req.params.id, 100),
    detail: 'Removed member and revoked active workspace access immediately.',
    ipHash: hashIpAddress(req.ip),
    outcome: 'allowed',
  });
  res.json({ ok: true, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/projects', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'create_project');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const name = safeText(req.body?.name, 120);
  if (name.length < 2) {
    res.status(400).json({ error: 'Project name must be at least 2 characters.' });
    return;
  }
  const project = createHubProject({
    workspaceId,
    name,
    description: safeText(req.body?.description, 500),
    ownerName: caller.name,
    actorRole,
    memberIds: Array.isArray(req.body?.memberIds) ? req.body.memberIds : [],
    agentIds: Array.isArray(req.body?.agentIds) ? req.body.agentIds : [],
  });
  res.status(201).json({ project, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/tasks', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'assign_task');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const title = safeText(req.body?.title, 140);
  if (title.length < 2) {
    res.status(400).json({ error: 'Task title must be at least 2 characters.' });
    return;
  }
  const task = createHubTask({
    workspaceId,
    projectId: safeText(req.body?.projectId, 100) || undefined,
    title,
    description: safeText(req.body?.description, 800),
    assigneeType: req.body?.assigneeType === 'agent' ? 'agent' : 'human',
    assigneeId: safeText(req.body?.assigneeId, 100) || caller.uid,
    assigneeName: safeText(req.body?.assigneeName, 100) || caller.name,
    priority: safeText(req.body?.priority, 20),
    requiresApproval: Boolean(req.body?.requiresApproval),
    createdBy: caller.name,
    actorRole,
  });
  res.status(201).json({ task, state: getHubState(workspaceId, caller.uid) });
});

app.patch('/api/hub/tasks/:id/status', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const status = safeText(req.body?.status, 30) as 'To Do' | 'In Progress' | 'In Review' | 'Completed' | 'Changes Requested' | 'Rejected';
  const validStatuses = ['To Do', 'In Progress', 'In Review', 'Completed', 'Changes Requested', 'Rejected'];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: 'Invalid task status.' });
    return;
  }
  const isReviewAction = status === 'Rejected' || status === 'Changes Requested';
  const authz = authorizeWorkspaceAction(actorRole, isReviewAction ? 'review_work' : 'update_assigned_task');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const out = updateHubTaskStatus({
    workspaceId,
    taskId: safeText(req.params.id, 100),
    status,
    outputSummary: safeText(req.body?.outputSummary, 1000) || undefined,
    actorName: caller.name,
    actorRole,
  });
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  res.json({ ...out, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/messages', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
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
  const message = postHubMessage({
    workspaceId,
    channelType: req.body?.channelType === 'project' ? 'project' : 'workspace',
    projectId: safeText(req.body?.projectId, 100) || undefined,
    senderId: caller.uid,
    senderName: caller.name,
    senderRole: actorRole,
    senderType: req.body?.senderType === 'agent' ? 'agent' : 'human',
    body,
  });
  res.status(201).json({ message, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/tasks/:id/comments', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'comment_task');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const out = addHubTaskComment({
    workspaceId,
    taskId: safeText(req.params.id, 100),
    authorId: caller.uid,
    authorName: caller.name,
    authorRole: actorRole,
    body: safeText(req.body?.body, 1500),
  });
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  res.status(201).json({ ...out, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/files', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'send_message');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const out = uploadHubFile({
    workspaceId,
    projectId: safeText(req.body?.projectId, 100) || undefined,
    originalName: safeText(req.body?.originalName, 120),
    mimeType: safeText(req.body?.mimeType, 80),
    contentBase64: typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '',
    uploadedById: caller.uid,
    uploadedByName: caller.name,
    actorRole,
  });
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  res.status(201).json({ file: out.file, state: getHubState(workspaceId, caller.uid) });
});

app.get('/api/hub/files/:id/download', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const out = resolveHubFileForDownload(workspaceId, safeText(req.params.id, 100));
  if (!out.ok) {
    res.status(out.status).json({ error: out.error });
    return;
  }
  res.setHeader('Content-Type', out.file.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const safeFileName = out.file.originalName.replace(/[\r\n\x00-\x1f\x7f"\\;]/g, '_').slice(0, 120) || 'download';
  res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
  res.sendFile(out.filePath);
});

app.delete('/api/hub/files/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.body?.workspaceId || req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'create_project');
  if (!authz.allowed) {
    res.status(403).json({ error: authz.reason });
    return;
  }
  const ok = deleteHubFile(workspaceId, safeText(req.params.id, 100), caller.name, actorRole);
  if (!ok) {
    res.status(404).json({ error: 'Shared file not found.' });
    return;
  }
  res.json({ ok: true, state: getHubState(workspaceId, caller.uid) });
});

app.post('/api/hub/notifications/read', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const marked = markHubNotificationsRead(workspaceId, safeText(req.body?.notificationId, 100) || undefined);
  res.json({ ok: true, marked, state: getHubState(workspaceId, caller.uid) });
});

// ---------------------------------------------------------------------------
// Enterprise Security Center Routes (Sessions, Audit, Policies, Privacy)
// ---------------------------------------------------------------------------
app.get('/api/security/overview', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    recordSecurityEvent({
      workspaceId,
      userId: caller.uid,
      actorName: caller.name,
      actorRole: caller.role,
      eventType: 'workspace_access_denied',
      severity: 'high',
      target: `GET /api/security/overview (${workspaceId})`,
      detail: membership.reason || 'Cross-workspace security overview access blocked.',
      ipHash: hashIpAddress(req.ip),
      outcome: 'blocked',
    });
    res.status(403).json({ error: membership.reason });
    return;
  }
  const effectiveRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const sessions = [...activeSessions.entries()]
    .filter(([, s]) => s.userId === caller.uid && Date.now() - s.createdAt <= SESSION_TTL_MS)
    .map(([token, s]) => ({
      sessionId: s.sessionId,
      userAgent: s.userAgent,
      createdAt: new Date(s.createdAt).toISOString(),
      lastSeenAt: new Date(s.lastSeenAt).toISOString(),
      current: token === caller.rawToken,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt.localeCompare(a.lastSeenAt));

  const hubState = getHubState(workspaceId, caller.uid);
  const pendingInvitations = hubState.invitations.filter((i) => i.status === 'Pending In-App');
  const events = listSecurityEvents({ workspaceId, userId: caller.uid, limit: 80 });
  const warnings = getSecurityWarnings(workspaceId, caller.uid);
  const agentPolicy = getAgentSecurityPolicy(workspaceId);
  const permissionChanges = events.filter(
    (e) =>
      e.eventType === 'member_role_changed' ||
      e.eventType === 'member_removed' ||
      e.eventType === 'agent_policy_updated'
  );

  res.json({
    account: {
      uid: caller.uid,
      name: caller.name,
      email: caller.email,
      authSource: caller.authSource,
      effectiveRole,
      sessionManagementSupported: caller.authSource === 'local_session',
      emailVerificationNote:
        caller.authSource === 'firebase_auth'
          ? 'Verified via Firebase RS256 ID token. Firebase session revocation is managed in Firebase Auth.'
          : 'Authenticated via scrypt password hash and in-memory Bearer token with 24h TTL and lockout protection.',
    },
    workspace: {
      workspaceId,
      privateIsolation: true,
      activeMembersCount: hubState.members.length,
      pendingInvitationsCount: pendingInvitations.length,
      pendingInvitations,
    },
    sessions,
    toolCategories: AGENT_TOOL_CATEGORIES,
    agentPolicy,
    warnings,
    permissionChanges,
    events,
    privacy: {
      storageSummary:
        'Workspace hub, security logs, and policies store locally in data/*.json (mode 0600) with hashed IP indicators. Cloud records remain in Firestore under owner/member security rules.',
      dataExportSupported: true,
      accountDeletionSupported: caller.authSource === 'local_session',
      firestoreRulesModified: false,
      enterpriseCertificationClaimed: false,
    },
  });
});

app.post('/api/security/sessions/:sessionId/revoke', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  if (caller.authSource !== 'local_session') {
    res.status(400).json({
      error: 'Individual server session revocation applies only to local sessions. Use Firebase Auth sign-out for Google/Firebase sessions.',
    });
    return;
  }
  const targetSessionId = safeText(req.params.sessionId, 80);
  let foundToken: string | null = null;
  for (const [token, rec] of activeSessions.entries()) {
    if (rec.sessionId === targetSessionId && rec.userId === caller.uid) {
      foundToken = token;
      break;
    }
  }
  if (!foundToken) {
    res.status(404).json({ error: 'Session not found for your account.' });
    return;
  }
  activeSessions.delete(foundToken);
  recordSecurityEvent({
    userId: caller.uid,
    actorName: caller.name,
    actorRole: caller.role,
    eventType: 'session_revoked',
    severity: 'warning',
    target: targetSessionId,
    detail: 'User revoked an active session token.',
    ipHash: hashIpAddress(req.ip),
    outcome: 'allowed',
  });
  res.json({ ok: true, revokedCurrent: foundToken === caller.rawToken });
});

app.post('/api/security/sessions/revoke-others', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  if (caller.authSource !== 'local_session') {
    res.status(400).json({
      error: 'Revoking other sessions is supported for local server sessions only.',
    });
    return;
  }
  let revoked = 0;
  for (const [token, rec] of activeSessions.entries()) {
    if (rec.userId === caller.uid && token !== caller.rawToken) {
      activeSessions.delete(token);
      revoked += 1;
    }
  }
  recordSecurityEvent({
    userId: caller.uid,
    actorName: caller.name,
    actorRole: caller.role,
    eventType: 'sessions_revoked_all',
    severity: 'warning',
    target: 'other_sessions',
    detail: `Revoked ${revoked} other active session(s).`,
    ipHash: hashIpAddress(req.ip),
    outcome: 'allowed',
  });
  res.json({ ok: true, revoked });
});

app.put('/api/security/agent-policy', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const authz = authorizeWorkspaceAction(actorRole, 'manage_security');
  if (!authz.allowed) {
    recordSecurityEvent({
      workspaceId,
      userId: caller.uid,
      actorName: caller.name,
      actorRole,
      eventType: 'permission_denied',
      severity: 'high',
      target: `PUT /api/security/agent-policy (${workspaceId})`,
      detail: authz.reason || 'Non-Owner attempted to modify AI agent security policy.',
      ipHash: hashIpAddress(req.ip),
      outcome: 'blocked',
    });
    res.status(403).json({ error: authz.reason });
    return;
  }
  const policy = updateAgentSecurityPolicy({
    workspaceId,
    allowedToolCategories: req.body?.allowedToolCategories,
    requireApprovalForExternal: req.body?.requireApprovalForExternal,
    requireApprovalForDelete: req.body?.requireApprovalForDelete,
    requireApprovalForSecurity: req.body?.requireApprovalForSecurity,
    maxRunsPerMinute: req.body?.maxRunsPerMinute,
    blockUnknownTools: req.body?.blockUnknownTools,
    actorId: caller.uid,
    actorName: caller.name,
    actorRole,
  });
  res.json({ policy });
});

app.post('/api/security/agent-check', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const actorRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const agentId = safeText(req.body?.agentId, 80) || 'agent-unknown';
  const agentName = safeText(req.body?.agentName, 80) || 'AI Agent';
  const toolCategory = safeText(req.body?.toolCategory, 40) || 'unknown';
  const result = evaluateAgentAction({
    workspaceId,
    agentId,
    agentName,
    toolCategory,
    humanApproved: Boolean(req.body?.humanApproved),
    actorId: caller.uid,
    actorName: caller.name,
    actorRole,
  });
  res.status(result.status).json(result);
});

app.get('/api/security/audit', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const events = listSecurityEvents({
    workspaceId,
    userId: caller.uid,
    eventType: safeText(String(req.query.eventType || ''), 40) || undefined,
    severity: safeText(String(req.query.severity || ''), 20) || undefined,
    limit: 120,
  });
  res.json({ events });
});

app.get('/api/security/export', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ error: membership.reason });
    return;
  }
  const payload = {
    exportedAt: new Date().toISOString(),
    account: {
      uid: caller.uid,
      name: caller.name,
      email: caller.email,
      authSource: caller.authSource,
    },
    sessions: [...activeSessions.entries()]
      .filter(([, s]) => s.userId === caller.uid)
      .map(([, s]) => ({
        sessionId: s.sessionId,
        userAgent: s.userAgent,
        createdAt: new Date(s.createdAt).toISOString(),
        lastSeenAt: new Date(s.lastSeenAt).toISOString(),
      })),
    collaborationData: exportUserHubData(workspaceId, caller.uid),
    agentSecurityPolicy: getAgentSecurityPolicy(workspaceId),
    securityEvents: listSecurityEvents({ workspaceId, userId: caller.uid, limit: 200 }),
  };
  recordSecurityEvent({
    workspaceId,
    userId: caller.uid,
    actorName: caller.name,
    actorRole: resolveHubActorRole(req, workspaceId, caller.uid),
    eventType: 'data_exported',
    severity: 'info',
    target: `privacy-export-${workspaceId}.json`,
    detail: 'User exported personal account, workspace metadata, and security audit archive.',
    ipHash: hashIpAddress(req.ip),
    outcome: 'allowed',
  });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="taskverse-privacy-export-${workspaceId}.json"`);
  res.send(JSON.stringify(payload, null, 2));
});

app.delete('/api/security/account', requireVerifiedAuth, (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const confirmation = typeof req.body?.confirmation === 'string' ? req.body.confirmation.trim() : '';
  if (confirmation !== 'DELETE MY ACCOUNT') {
    res.status(400).json({
      error: 'Type DELETE MY ACCOUNT exactly to confirm permanent account deletion.',
    });
    return;
  }

  // Revoke server-side memberships and anonymize security artifacts
  const hubMembershipsRemoved = revokeUserHubMemberships(caller.uid);
  const workspaceAccessRevoked = revokeUserFromAllWorkspaces(caller.uid);
  removeBYOKForUser(caller.uid);

  let sessionsRevoked = 0;
  for (const [token, rec] of activeSessions.entries()) {
    if (rec.userId === caller.uid) {
      activeSessions.delete(token);
      sessionsRevoked += 1;
    }
  }

  if (caller.authSource === 'local_session') {
    const existing = usersById.get(caller.uid);
    if (existing) {
      usersByEmail.delete(existing.email);
      usersById.delete(existing.id);
    }
  }

  purgeUserSecurityArtifacts(caller.uid);
  recordSecurityEvent({
    actorName: 'Deleted Account',
    actorRole: 'Anonymous',
    eventType: 'account_deleted',
    severity: 'warning',
    target: 'account',
    detail: `Completed deletion: ${sessionsRevoked} session(s) revoked, ${hubMembershipsRemoved} hub membership(s) removed.`,
    outcome: 'allowed',
  });

  res.json({
    ok: true,
    sessionsRevoked,
    hubMembershipsRemoved,
    workspaceAccessRevoked,
    firebaseNote:
      caller.authSource === 'firebase_auth'
        ? 'Server workspace memberships and cached keys were removed. To delete your Google/Firebase Auth identity itself, complete re-authenticated deletion in Firebase Auth.'
        : 'Local account, credentials, and all active sessions were permanently removed.',
  });
});

// ---------------------------------------------------------------------------
// Phase 5: Self-Healing AI & Workflow Doctor Routes
// ---------------------------------------------------------------------------
app.get('/api/doctor/state', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(String(req.query.workspaceId || 'ws-northstar'), 80) || 'ws-northstar';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json(getWorkspaceDoctorState(workspaceId));
});

app.post('/api/doctor/scan', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'diagnose_workflow');
  if (!auth.ok) return;
  const scanResult = scanWorkspaceFailures(workspaceId);
  res.json({ ...scanResult, state: getWorkspaceDoctorState(workspaceId) });
});

app.post('/api/doctor/failures/:failureId/diagnose', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'diagnose_workflow');
  if (!auth.ok) return;
  const useAiAssist = Boolean(req.body?.useAiAssist);
  const out = await diagnoseFailure({
    failureId: req.params.failureId,
    workspaceId,
    useAiAssist,
    actorName: auth.actorName,
    actorRole: auth.actorRole,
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

app.post('/api/doctor/repairs/:suggestionId/request-approval', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'propose_repair');
  if (!auth.ok) return;
  const out = requestRepairApproval({
    suggestionId: req.params.suggestionId,
    workspaceId,
    actorName: auth.actorName,
    actorRole: auth.actorRole,
  });
  if (!out.ok) {
    res.status(out.statusCode || 400).json({ error: out.error });
    return;
  }
  res.status(201).json({ approval: out.approval, state: getWorkspaceDoctorState(workspaceId) });
});

app.post('/api/doctor/approvals/:approvalId/decide', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'approve_repair');
  if (!auth.ok) return;
  const decision = req.body?.decision;
  if (decision !== 'Approved' && decision !== 'Rejected') {
    res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
    return;
  }
  const out = await decideRepairApproval({
    approvalId: req.params.approvalId,
    workspaceId,
    decision,
    comment: safeText(req.body?.comment, 800),
    runControlledTest: Boolean(req.body?.runControlledTest),
    actorName: auth.actorName,
    actorRole: auth.actorRole,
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

app.post('/api/doctor/approvals/:approvalId/rollback', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'rollback_workflow');
  if (!auth.ok) return;
  const out = rollbackRepairApproval({
    approvalId: req.params.approvalId,
    workspaceId,
    actorName: auth.actorName,
    actorRole: auth.actorRole,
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
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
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
    actorName: auth.actorName,
    actorRole: auth.actorRole,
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

app.post('/api/doctor/recoveries/:attemptId/cancel', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'execute_workflow');
  if (!auth.ok) return;
  const out = cancelRecoveryAttempt(
    req.params.attemptId,
    workspaceId,
    auth.actorName,
    auth.actorRole
  );
  if (!out.ok) {
    res.status(400).json({ error: out.error });
    return;
  }
  res.json({ attempt: out.attempt, state: getWorkspaceDoctorState(workspaceId) });
});

app.post('/api/doctor/incidents', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_incidents');
  if (!auth.ok) return;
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
    actorName: auth.actorName,
    actorRole: auth.actorRole,
  });
  res.status(201).json({ incident: inc, state: getWorkspaceDoctorState(workspaceId) });
});

app.patch('/api/doctor/incidents/:incidentId', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_incidents');
  if (!auth.ok) return;
  const validStatuses = ['Open', 'Investigating', 'Awaiting Approval', 'Recovering', 'Resolved', 'Closed'];
  const status = validStatuses.includes(req.body?.status) ? req.body.status : undefined;
  const out = updateIncident({
    incidentId: req.params.incidentId,
    workspaceId,
    status,
    assignedReviewer: typeof req.body?.assignedReviewer === 'string' ? safeText(req.body.assignedReviewer, 80) : undefined,
    resolutionNotes: typeof req.body?.resolutionNotes === 'string' ? safeText(req.body.resolutionNotes, 1500) : undefined,
    note: safeText(req.body?.note, 400) || undefined,
    actorName: auth.actorName,
    actorRole: auth.actorRole,
  });
  if (!out.ok) {
    res.status(404).json({ error: out.error });
    return;
  }
  res.json({ incident: out.incident, state: getWorkspaceDoctorState(workspaceId) });
});

app.put('/api/doctor/settings', async (req: Request, res: Response) => {
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-northstar';
  const auth = await authorizeWorkflowRoute(req, res, workspaceId, 'manage_monitoring');
  if (!auth.ok) return;
  const settings = updateMonitoringSettings(
    workspaceId,
    req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : {},
    auth.actorName,
    auth.actorRole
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
          status: safeText(a.status, 32) || undefined,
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
    teams: arr(ctx.teams)
      .slice(0, 12)
      .map((item) => {
        const tm = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: safeText(tm.id, 80) || 'team',
          name: safeText(tm.name, 100) || 'Team',
          category: safeText(tm.category, 60) || undefined,
          memberCount: Math.max(0, Math.min(100, Number(tm.memberCount) || 0)),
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
          status: safeText(w.status, 32) || undefined,
          lastStatus: safeText(w.lastStatus, 32) || undefined,
          failedRuns: typeof w.failedRuns === 'number' ? Math.max(0, Math.min(1000, Math.round(w.failedRuns))) : undefined,
          runCount: typeof w.runCount === 'number' ? Math.max(0, Math.min(10000, Math.round(w.runCount))) : undefined,
        };
      }),
    failedExecutions: arr(ctx.failedExecutions)
      .slice(0, 8)
      .map((item) => {
        const f = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          id: safeText(f.id, 100) || 'exec',
          workflowId: safeText(f.workflowId, 80) || undefined,
          workflowName: safeText(f.workflowName, 120) || 'Workflow',
          error: safeText(f.error, 200) || undefined,
          status: safeText(f.status, 32) || 'Failed',
          retryable: Boolean(f.retryable),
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

  const dedupKey = buildVoiceDedupKey({
    workspaceId,
    userId: caller.uid,
    kind: mode,
    text: userText,
    requestId: req.body?.idempotencyKey ? safeText(req.body.idempotencyKey, 100) : undefined,
  });
  const lock = acquireVoiceDedupLock(dedupKey);
  if (lock.duplicate) {
    if (lock.inFlight) {
      res.status(409).json({
        code: 'DUPLICATE_IN_FLIGHT',
        error: 'This exact voice command is already being processed. Please wait a moment.',
      });
      return;
    }
    if (lock.cachedResult && typeof lock.cachedResult === 'object') {
      res.json({ ...(lock.cachedResult as Record<string, unknown>), deduplicated: true });
      return;
    }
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
    finishVoiceDedupLock(dedupKey, result, true);
    res.json(result);
  } catch (err) {
    finishVoiceDedupLock(dedupKey, undefined, false);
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

  const dedupKey = buildVoiceDedupKey({
    workspaceId,
    userId: caller.uid,
    kind: `agent:${safeText(rawAgent.id, 80) || 'agent'}`,
    text: userText,
    requestId: req.body?.idempotencyKey ? safeText(req.body.idempotencyKey, 100) : undefined,
  });
  const lock = acquireVoiceDedupLock(dedupKey);
  if (lock.duplicate) {
    if (lock.inFlight) {
      res.status(409).json({
        code: 'DUPLICATE_IN_FLIGHT',
        error: 'This exact message to the agent is already in progress. Please wait a moment.',
      });
      return;
    }
    if (lock.cachedResult && typeof lock.cachedResult === 'object') {
      res.json({ ...(lock.cachedResult as Record<string, unknown>), deduplicated: true });
      return;
    }
  }

  try {
    const resolvedAgentId = safeText(rawAgent.id, 80) || 'agent';
    const savedIdentity = getAgentIdentity(workspaceId, resolvedAgentId);
    const personalityContext = formatAgentIdentityPrompt(savedIdentity) ||
      (typeof rawAgent.personalityContext === 'string' ? rawAgent.personalityContext.slice(0, 1200) : '');
    const memoryContext = formatAgentMemoryContext(workspaceId, resolvedAgentId);

    const result = await processIndividualAgentTurn({
      agent: {
        id: resolvedAgentId,
        name: savedIdentity?.displayName || safeText(rawAgent.name, 80) || 'Agent',
        role: savedIdentity?.roleTitle || safeText(rawAgent.role, 80) || 'Specialist Agent',
        instructions: typeof rawAgent.instructions === 'string' ? rawAgent.instructions.slice(0, 800) : '',
        capabilities: Array.isArray(rawAgent.capabilities)
          ? rawAgent.capabilities.slice(0, 10).map((c) => safeText(c, 60)).filter(Boolean)
          : [],
        personalityContext: personalityContext || undefined,
        memoryContext: memoryContext || undefined,
      },
      userText,
      language,
      history: sanitizeVoiceHistory(req.body?.history),
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    finishVoiceDedupLock(dedupKey, result, true);
    res.json(result);
  } catch (err) {
    finishVoiceDedupLock(dedupKey, undefined, false);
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
  const turnKind: 'manager_intro' | 'agent_turn' | 'user_followup' | 'manager_summary' =
    kindRaw === 'manager_intro' ||
    kindRaw === 'agent_turn' ||
    kindRaw === 'user_followup' ||
    kindRaw === 'manager_summary'
      ? kindRaw
      : 'manager_intro';
  const userFollowupText =
    typeof req.body?.userFollowupText === 'string' ? req.body.userFollowupText.trim().slice(0, 600) : undefined;
  const turnIndex = Math.max(1, Math.min(MAX_MEETING_TURNS, Number(req.body?.turnIndex) || 1));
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

  const activeAgentIdForDedup = rawActive ? safeText(rawActive.id, 80) || 'agent' : 'manager';
  const dedupKey = buildVoiceDedupKey({
    workspaceId,
    userId: caller.uid,
    kind: `meeting:${turnKind}:${activeAgentIdForDedup}:${turnIndex}`,
    text: `${objective}|${userFollowupText || ''}`,
    requestId: req.body?.idempotencyKey ? safeText(req.body.idempotencyKey, 100) : undefined,
  });
  const lock = acquireVoiceDedupLock(dedupKey);
  if (lock.duplicate) {
    if (lock.inFlight) {
      res.status(409).json({
        code: 'DUPLICATE_IN_FLIGHT',
        error: 'This meeting turn is already being processed. Please wait a moment.',
      });
      return;
    }
    if (lock.cachedResult && typeof lock.cachedResult === 'object') {
      res.json({ ...(lock.cachedResult as Record<string, unknown>), deduplicated: true });
      return;
    }
  }

  try {
    const activeId = rawActive ? safeText(rawActive.id, 80) || 'agent' : '';
    const savedActiveIdentity = activeId ? getAgentIdentity(workspaceId, activeId) : null;
    const activePersonalityContext =
      formatAgentIdentityPrompt(savedActiveIdentity) ||
      (rawActive && typeof rawActive.personalityContext === 'string'
        ? rawActive.personalityContext.slice(0, 1200)
        : '');
    const activeMemoryContext = activeId ? formatAgentMemoryContext(workspaceId, activeId) : '';

    const roomMode = normalizeRoomMode(req.body?.roomMode);
    const result = await runTeamMeetingTurn({
      turnKind,
      roomMode,
      objective,
      userFollowupText,
      language,
      turnIndex,
      maxTurns,
      participants,
      activeAgent: rawActive
        ? {
            id: activeId,
            name: savedActiveIdentity?.displayName || safeText(rawActive.name, 80) || 'Agent',
            role: savedActiveIdentity?.roleTitle || safeText(rawActive.role, 80) || 'Specialist',
            instructions: typeof rawActive.instructions === 'string' ? rawActive.instructions.slice(0, 800) : '',
            capabilities: Array.isArray(rawActive.capabilities)
              ? rawActive.capabilities.slice(0, 10).map((c) => safeText(c, 60)).filter(Boolean)
              : [],
            personalityContext: activePersonalityContext || undefined,
            memoryContext: activeMemoryContext || undefined,
          }
        : undefined,
      transcript: sanitizeVoiceHistory(req.body?.transcript),
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    finishVoiceDedupLock(dedupKey, result, true);
    res.json(result);
  } catch (err) {
    finishVoiceDedupLock(dedupKey, undefined, false);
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

app.post('/api/voice/meeting-action-items', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const objective = typeof req.body?.objective === 'string' ? req.body.objective.trim().slice(0, 800) : '';
  const language = safeText(req.body?.language, 16) || 'en-US';
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const requestId = safeText(req.body?.requestId, 100) || undefined;
  const transcript = sanitizeVoiceHistory(req.body?.transcript);

  if (objective.length < 3) {
    res.status(400).json({ error: 'Provide a meeting objective.' });
    return;
  }
  if (transcript.length === 0) {
    res.status(400).json({ code: 'EMPTY_TRANSCRIPT', error: 'No meeting transcript available to extract tasks from.' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  try {
    const result = await extractMeetingActionItems({
      objective,
      language,
      transcript,
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    res.json(result);
  } catch (err) {
    const e = err as { statusCode?: number; code?: string; message?: string; retryCount?: number; queueWaitMs?: number };
    if (e?.code === 'EMPTY_TRANSCRIPT') {
      res.status(400).json({ code: e.code, error: e.message });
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
// Immersive AI Avatar Voice Meeting Room API
// ---------------------------------------------------------------------------
function canManageMeetingRole(role: string): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Manager';
}

function canUseUserFeatures(role: string): boolean {
  return (
    role === 'Owner' ||
    role === 'Admin' ||
    role === 'Manager' ||
    role === 'Member' ||
    role === 'Contributor' ||
    role === 'Reviewer'
  );
}

app.post('/api/meeting/tts', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1200) : '';
  const voice = safeText(req.body?.voice, 32) || undefined;
  const agentKey = safeText(req.body?.agentKey, 80) || 'default';
  const isManager = Boolean(req.body?.isManager);
  const language = safeText(req.body?.language, 16) || 'en-US';
  const style = safeText(req.body?.style, 140) || undefined;

  if (!text) {
    res.status(400).json({ code: 'EMPTY_TTS_TEXT', error: 'Text is required for speech synthesis.' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  try {
    const savedVoiceIdentity = !isManager ? getAgentIdentity(workspaceId, agentKey) : null;
    const effectiveVoice = voice || savedVoiceIdentity?.voiceName || undefined;
    const result = await synthesizeAgentSpeech({
      text,
      voice: effectiveVoice,
      agentKey,
      isManager,
      language,
      style,
      userId: caller.uid,
      workspaceId,
    });
    res.json(result);
  } catch (err) {
    const e = err as { statusCode?: number; code?: string; message?: string; retryAfterSeconds?: number };
    if (e?.code === 'EMPTY_TTS_TEXT' || e?.code === 'TTS_TIMEOUT' || e?.code === 'TTS_EMPTY_AUDIO') {
      res.status(e.statusCode || 502).json({ code: e.code, error: e.message });
      return;
    }
    const mapped = mapUpstreamError(err);
    const retryAfter = mapped.retryAfterSeconds ?? e?.retryAfterSeconds;
    if (retryAfter) res.setHeader('Retry-After', String(retryAfter));
    res.status(mapped.status).json({
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: retryAfter,
    });
  }
});

app.post('/api/meeting/coordinate', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const objective = typeof req.body?.objective === 'string' ? req.body.objective.trim().slice(0, 800) : '';
  const userText = typeof req.body?.userText === 'string' ? req.body.userText.trim().slice(0, 1200) : '';
  const language = safeText(req.body?.language, 16) || 'en-US';
  const requestId = safeText(req.body?.requestId, 100) || undefined;

  if (objective.length < 3 || userText.length < 2) {
    res.status(400).json({ error: 'Provide both a meeting objective and a spoken/typed message.' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  const rawParticipants = Array.isArray(req.body?.participants) ? req.body.participants : [];
  const participants = rawParticipants.slice(0, MAX_MEETING_PARTICIPANTS).map((p: unknown) => {
    const obj = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
    return {
      id: safeText(obj.id, 80) || 'agent',
      name: safeText(obj.name, 80) || 'Agent',
      role: safeText(obj.role, 80) || 'Specialist',
      capabilities: Array.isArray(obj.capabilities)
        ? obj.capabilities.slice(0, 6).map((c) => safeText(c, 60)).filter(Boolean)
        : [],
    };
  });

  try {
    const result = await coordinateMeetingSpeaker({
      objective,
      userText,
      language,
      participants,
      transcript: sanitizeVoiceHistory(req.body?.transcript),
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    res.json(result);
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

// Single-call multi-agent room turn (gemini-3.5-flash-lite): all active agents respond together in one fast request
app.post('/api/meeting/room-turn', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const roomMode = normalizeRoomMode(req.body?.roomMode);
  const objective = typeof req.body?.objective === 'string' ? req.body.objective.trim().slice(0, 800) : '';
  const userText = typeof req.body?.userText === 'string' ? req.body.userText.trim().slice(0, 1200) : '';
  const language = safeText(req.body?.language, 16) || 'en-IN';
  const requestId = safeText(req.body?.requestId, 100) || undefined;

  if (userText.length < 1) {
    res.status(400).json({ error: 'Type or speak a message to send to the room.' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  const rawParticipants = Array.isArray(req.body?.participants) ? req.body.participants : [];
  const participants = rawParticipants.slice(0, MAX_MEETING_PARTICIPANTS).map((p: unknown) => {
    const obj = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
    return {
      id: safeText(obj.id, 80) || 'agent',
      name: safeText(obj.name, 80) || 'Agent',
      role: safeText(obj.role, 80) || 'Specialist',
      personalityLabel: safeText(obj.personalityLabel, 60) || undefined,
      capabilities: Array.isArray(obj.capabilities)
        ? obj.capabilities.slice(0, 5).map((c) => safeText(c, 60)).filter(Boolean)
        : [],
    };
  });

  const effectiveObjective =
    objective.length >= 2
      ? objective
      : roomMode === 'chill'
      ? 'Chill podcast banter & hangout'
      : roomMode === 'study'
      ? 'Interactive study & brainstorm'
      : 'Startup strategy & execution';

  const dedupKey = buildVoiceDedupKey({
    workspaceId,
    userId: caller.uid,
    kind: `room-turn:${roomMode}`,
    text: `${effectiveObjective}|${userText}`,
    requestId: req.body?.idempotencyKey ? safeText(req.body.idempotencyKey, 100) : undefined,
  });
  const lock = acquireVoiceDedupLock(dedupKey);
  if (lock.duplicate) {
    if (lock.inFlight) {
      res.status(409).json({
        code: 'DUPLICATE_IN_FLIGHT',
        error: 'The room is already answering this message. Please wait a moment.',
      });
      return;
    }
    if (lock.cachedResult && typeof lock.cachedResult === 'object') {
      res.json({ ...(lock.cachedResult as Record<string, unknown>), deduplicated: true });
      return;
    }
  }

  try {
    const result = await runUnifiedRoomTurn({
      roomMode,
      objective: effectiveObjective,
      userText,
      language,
      participants,
      transcript: sanitizeVoiceHistory(req.body?.transcript),
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId,
      userId: caller.uid,
      workspaceId,
    });
    finishVoiceDedupLock(dedupKey, result, true);
    res.json(result);
  } catch (err) {
    finishVoiceDedupLock(dedupKey, undefined, false);
    const mapped = mapUpstreamError(err);
    if (mapped.retryAfterSeconds) res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    res.status(mapped.status).json({
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.post('/api/meeting/extract-intelligence', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const objective = typeof req.body?.objective === 'string' ? req.body.objective.trim().slice(0, 800) : '';
  const language = safeText(req.body?.language, 16) || 'en-US';
  const transcript = sanitizeVoiceHistory(req.body?.transcript);

  if (objective.length < 3) {
    res.status(400).json({ error: 'Provide a meeting objective.' });
    return;
  }
  if (transcript.length === 0) {
    res.status(400).json({ code: 'EMPTY_TRANSCRIPT', error: 'Meeting transcript is empty.' });
    return;
  }

  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }

  try {
    const result = await extractMeetingIntelligence({
      objective,
      language,
      transcript,
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      userId: caller.uid,
      workspaceId,
    });
    res.json(result);
  } catch (err) {
    const e = err as { statusCode?: number; code?: string; message?: string };
    if (e?.code === 'EMPTY_TRANSCRIPT') {
      res.status(400).json({ code: e.code, error: e.message });
      return;
    }
    const mapped = mapUpstreamError(err);
    res.status(mapped.status).json({
      code: mapped.code,
      error: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

// Rate-limited AI Business Roast & Audit endpoint (supports frictionless guest demo + signed-in users)
const guestRoastBuckets = new Map<string, number[]>();
const GUEST_ROAST_LIMIT = 8;
const GUEST_ROAST_WINDOW_MS = 15 * 60 * 1000;
const MAX_GUEST_ROAST_BUCKETS = 10_000;

function pruneGuestRoastBuckets(now: number): void {
  for (const [key, timestamps] of guestRoastBuckets) {
    const active = timestamps.filter((t) => now - t < GUEST_ROAST_WINDOW_MS);
    if (active.length === 0) {
      guestRoastBuckets.delete(key);
    } else if (active.length !== timestamps.length) {
      guestRoastBuckets.set(key, active);
    }
  }
  while (guestRoastBuckets.size >= MAX_GUEST_ROAST_BUCKETS) {
    const oldestKey = guestRoastBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    guestRoastBuckets.delete(oldestKey);
  }
}

app.post('/api/meeting/roast', async (req: Request, res: Response) => {
  const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim().slice(0, 800) : '';
  const rawLang = safeText(req.body?.language, 16) || 'hinglish';
  const language = ['hinglish', 'en-IN', 'en-US', 'hi-IN'].includes(rawLang) ? rawLang : 'hinglish';

  if (idea.length < 5) {
    res.status(400).json({ error: 'Enter your business or startup idea (at least 5 characters).' });
    return;
  }

  let userId = 'guest_demo';
  const token = extractBearerToken(req);
  if (token) {
    const localUser = resolveLocalSession(token);
    if (localUser) {
      userId = localUser.id;
    } else {
      try {
        const fb = await verifyFirebaseIdToken(token);
        if (fb) userId = fb.uid;
      } catch {
        // treat as guest demo if token expired
      }
    }
  }

  if (userId === 'guest_demo') {
    const ipKey = hashIpAddress(req.ip) || 'unknown-guest';
    const now = Date.now();
    const recent = (guestRoastBuckets.get(ipKey) || []).filter((t) => now - t < GUEST_ROAST_WINDOW_MS);
    if (recent.length >= GUEST_ROAST_LIMIT) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Guest demo roast limit reached (8 per 15 min). Please wait a few minutes or sign in.',
      });
      return;
    }
    if (!guestRoastBuckets.has(ipKey) && guestRoastBuckets.size >= MAX_GUEST_ROAST_BUCKETS) {
      pruneGuestRoastBuckets(now);
    }
    recent.push(now);
    guestRoastBuckets.set(ipKey, recent);
  }

  try {
    const workspaceId =
      userId === 'guest_demo'
        ? 'ws-demo-roast'
        : safeText(req.body?.workspaceId, 80) || 'ws-demo-roast';
    const result = await runBusinessRoastAudit({
      idea,
      language,
      userId,
      workspaceId,
    });
    res.json(result);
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

app.get('/api/meeting/history', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.query?.workspaceId, 80) || 'ws-default';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json({ meetings: listWorkspaceMeetings(workspaceId) });
});

app.post('/api/meeting/history', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'MEETING_ROLE_FORBIDDEN',
      error: `Guests and Viewers cannot start, update, or end meetings (your role: ${derivedRole}).`,
    });
    return;
  }

  const requestedId = safeText(req.body?.id, 80) || undefined;
  if (requestedId) {
    const existingMeeting = getWorkspaceMeetingById(workspaceId, requestedId);
    if (
      existingMeeting &&
      !canManageMeetingRole(derivedRole) &&
      existingMeeting.createdByUid !== caller.uid
    ) {
      res.status(403).json({
        code: 'MEETING_OWNER_REQUIRED',
        error: 'You cannot modify or end another user’s meeting unless you are Owner, Admin, or Manager.',
      });
      return;
    }
  }

  const saved = upsertWorkspaceMeeting({
    id: requestedId,
    workspaceId,
    createdByUid: caller.uid,
    createdByName: safeText(req.body?.createdByName || caller.name || caller.email || 'Owner', 80),
    createdByRole: derivedRole,
    title: safeText(req.body?.title, 140) || 'AI Team Meeting',
    objective: safeText(req.body?.objective, 800) || 'Team alignment',
    language: safeText(req.body?.language, 16) || 'en-US',
    participantAgentIds: Array.isArray(req.body?.participantAgentIds) ? req.body.participantAgentIds : [],
    participantNames: Array.isArray(req.body?.participantNames) ? req.body.participantNames : [],
    agenda: Array.isArray(req.body?.agenda) ? req.body.agenda : [],
    transcript: Array.isArray(req.body?.transcript) ? req.body.transcript : [],
    decisions: Array.isArray(req.body?.decisions) ? req.body.decisions : [],
    actionItems: Array.isArray(req.body?.actionItems) ? req.body.actionItems : [],
    summary: typeof req.body?.summary === 'string' ? req.body.summary : '',
    status: req.body?.status === 'live' || req.body?.status === 'ended_early' ? req.body.status : 'completed',
    mode: req.body?.mode === 'debate' ? 'debate' : 'room',
    debateRounds: typeof req.body?.debateRounds === 'number' ? req.body.debateRounds : undefined,
    rollingSummary: typeof req.body?.rollingSummary === 'string' ? req.body.rollingSummary : undefined,
    stopReason: typeof req.body?.stopReason === 'string' ? req.body.stopReason : undefined,
    startedAt: safeText(req.body?.startedAt, 40) || undefined,
    endedAt: safeText(req.body?.endedAt, 40) || undefined,
  });

  res.json({ meeting: saved });
});

app.delete('/api/meeting/history/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.query?.workspaceId || req.body?.workspaceId, 80) || 'ws-default';
  const meetingId = safeText(req.params.id, 80);
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  const existingMeeting = getWorkspaceMeetingById(workspaceId, meetingId);
  if (!existingMeeting) {
    res.status(404).json({ error: 'Meeting record not found.' });
    return;
  }
  const canDeleteMeeting =
    canManageMeetingRole(derivedRole) ||
    (canUseUserFeatures(derivedRole) && existingMeeting.createdByUid === caller.uid);
  if (!canDeleteMeeting) {
    res.status(403).json({
      code: 'MEETING_ROLE_FORBIDDEN',
      error: 'You can only delete meetings you created unless you are Owner, Admin, or Manager.',
    });
    return;
  }
  const deleted = deleteWorkspaceMeeting(workspaceId, meetingId);
  if (!deleted) {
    res.status(404).json({ error: 'Meeting record not found.' });
    return;
  }
  res.json({ deleted: true, id: meetingId });
});

// ---------------------------------------------------------------------------
// Multi-Agent Discussions, Brainstorming & Debates (Sequential AI Orchestration)
// ---------------------------------------------------------------------------

function sanitizeDiscussionId(raw: unknown): string {
  const s = safeText(raw, 80);
  return /^[a-zA-Z0-9_-]{4,80}$/.test(s) ? s : '';
}

function sanitizeDiscussionParticipants(raw: unknown): DiscussionParticipantRecord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: DiscussionParticipantRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = safeText(obj.id, 80);
    if (!id || !/^[a-zA-Z0-9_.:-]{1,80}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: safeText(obj.name, 80) || 'AI Agent',
      role: safeText(obj.role, 80) || 'Specialist',
      capabilities: Array.isArray(obj.capabilities)
        ? obj.capabilities.slice(0, 8).map((c) => safeText(c, 60)).filter(Boolean)
        : [],
      instructions: obj.instructions ? safeText(obj.instructions, 900) : undefined,
      perspective: obj.perspective ? safeText(obj.perspective, 320) : undefined,
      stanceLabel: obj.stanceLabel ? safeText(obj.stanceLabel, 60) : undefined,
    });
    if (out.length >= 6) break;
  }
  return out;
}

app.get('/api/discussions', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.query?.workspaceId, 80) || 'ws-default';
  const teamId = safeText(req.query?.teamId, 80) || undefined;
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  res.json({ discussions: listWorkspaceDiscussions(workspaceId, teamId) });
});

app.get('/api/discussions/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.query?.workspaceId, 80) || 'ws-default';
  const discussionId = sanitizeDiscussionId(req.params.id);
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  if (!discussionId) {
    res.status(400).json({ error: 'Invalid discussion ID.' });
    return;
  }
  const found = getWorkspaceDiscussionById(workspaceId, discussionId);
  if (!found) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  res.json({ discussion: found });
});

app.post('/api/discussions', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'DISCUSSION_ROLE_FORBIDDEN',
      error: `Guests and Viewers cannot start, update, or save team discussions (your role: ${derivedRole}).`,
    });
    return;
  }

  const topic = safeText(req.body?.topic, 600);
  if (topic.length < 4) {
    res.status(400).json({ error: 'Enter a clear discussion topic (at least 4 characters).' });
    return;
  }
  const participants = sanitizeDiscussionParticipants(req.body?.participantAgents);
  if (participants.length < 2) {
    res.status(400).json({ error: 'Select at least 2 AI agents for an agent-to-agent discussion.' });
    return;
  }

  const maxRounds = Math.max(1, Math.min(3, Math.round(Number(req.body?.maxRounds) || 2)));
  const maxTurns = Math.min(60, Math.max(2, participants.length * maxRounds + maxRounds + 1));

  const requestedDiscussionId = sanitizeDiscussionId(req.body?.id) || undefined;
  if (requestedDiscussionId) {
    const existingDiscussion = getWorkspaceDiscussionById(workspaceId, requestedDiscussionId);
    if (
      existingDiscussion &&
      !canManageMeetingRole(derivedRole) &&
      existingDiscussion.createdByUid !== caller.uid
    ) {
      res.status(403).json({
        code: 'DISCUSSION_OWNER_REQUIRED',
        error: 'You cannot modify or control another user’s debate unless you are Owner, Admin, or Manager.',
      });
      return;
    }
  }

  const saved = upsertWorkspaceDiscussion({
    id: requestedDiscussionId,
    workspaceId,
    teamId: safeText(req.body?.teamId, 80) || 'workspace-agents',
    teamName: safeText(req.body?.teamName, 120) || 'AI Team',
    createdByUid: caller.uid,
    createdByName: safeText(caller.name || caller.email || 'Owner', 80),
    createdByRole: derivedRole,
    mode: normalizeDiscussionMode(req.body?.mode),
    topic,
    language: safeText(req.body?.language, 16) || 'en-IN',
    participantAgents: participants,
    maxRounds,
    currentRound: Math.max(1, Math.min(maxRounds, Math.round(Number(req.body?.currentRound) || 1))),
    maxTurns,
    status: normalizeDiscussionStatus(req.body?.status),
    messages: Array.isArray(req.body?.messages) ? (req.body.messages as DiscussionMessageRecord[]) : [],
    conclusion: req.body?.conclusion,
  });

  res.json({ discussion: saved });
});

app.post('/api/discussions/turn', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.body?.workspaceId, 80) || 'ws-default';
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!canUseUserFeatures(derivedRole)) {
    res.status(403).json({
      code: 'DISCUSSION_ROLE_FORBIDDEN',
      error: `Guests and Viewers cannot run multi-agent discussions (your role: ${derivedRole}).`,
    });
    return;
  }

  const discussionId = sanitizeDiscussionId(req.body?.discussionId);
  const existing = discussionId ? getWorkspaceDiscussionById(workspaceId, discussionId) : null;
  if (!existing) {
    res.status(404).json({ error: 'Discussion session not found in this workspace.' });
    return;
  }
  if (!canManageMeetingRole(derivedRole) && existing.createdByUid !== caller.uid) {
    res.status(403).json({
      code: 'DISCUSSION_OWNER_REQUIRED',
      error: 'You cannot control or run turns in another user’s debate unless you are Owner, Admin, or Manager.',
    });
    return;
  }

  const step = safeText(req.body?.step, 30);
  const round = Math.max(1, Math.min(existing.maxRounds, Math.round(Number(req.body?.round) || existing.currentRound || 1)));
  const requestId = safeText(req.body?.requestId, 80) || undefined;

  try {
    if (step === 'plan') {
      const planned = await planDiscussionPerspectives({
        topic: existing.topic,
        mode: existing.mode,
        language: existing.language,
        participants: existing.participantAgents,
        userId: caller.uid,
        workspaceId,
        requestId,
      });
      const modMsg: DiscussionMessageRecord = {
        id: `dm-${Date.now()}-mgr-open`,
        round: 1,
        speakerType: 'manager',
        agentName: 'AI Team Manager',
        agentRole: 'Moderator',
        messageKind: 'moderation',
        text: planned.openingFrame,
        model: planned.model,
        latencyMs: planned.latencyMs,
        timestamp: new Date().toISOString(),
      };
      const updated = upsertWorkspaceDiscussion({
        ...existing,
        participantAgents: planned.participants,
        status: 'running',
        currentRound: 1,
        messages: [...existing.messages, modMsg],
      });
      res.json({ discussion: updated, message: modMsg });
      return;
    }

    if (step === 'agent_turn') {
      const agentId = safeText(req.body?.agentId, 80);
      const agent = existing.participantAgents.find((p) => p.id === agentId);
      if (!agent) {
        res.status(400).json({ error: 'Requested agent is not a validated participant in this discussion.' });
        return;
      }
      const validAgentTurns = existing.messages.filter((m) => m.speakerType === 'agent' && !m.failed).length;
      if (validAgentTurns >= existing.maxTurns) {
        res.status(400).json({ error: `Safe turn cap (${existing.maxTurns}) reached. Generate the final conclusion.` });
        return;
      }
      const respondingToId = safeText(req.body?.respondingToAgentId, 80);
      const respondingToAgentName = respondingToId
        ? existing.participantAgents.find((p) => p.id === respondingToId)?.name
        : [...existing.messages].reverse().find((m) => m.speakerType === 'agent' && !m.failed && m.agentId !== agent.id)?.agentName;

      const msg = await runAgentDiscussionTurn({
        topic: existing.topic,
        mode: existing.mode,
        language: existing.language,
        round,
        maxRounds: existing.maxRounds,
        agent,
        previousMessages: existing.messages,
        respondingToAgentName,
        userId: caller.uid,
        workspaceId,
        requestId,
      });

      const updated = upsertWorkspaceDiscussion({
        ...existing,
        status: 'running',
        currentRound: round,
        messages: [...existing.messages, msg],
      });
      res.json({ discussion: updated, message: msg });
      return;
    }

    if (step === 'moderate') {
      const modMsg = await runManagerModerationTurn({
        topic: existing.topic,
        mode: existing.mode,
        language: existing.language,
        round,
        maxRounds: existing.maxRounds,
        participants: existing.participantAgents,
        messages: existing.messages,
        userId: caller.uid,
        workspaceId,
        requestId,
      });
      const updated = upsertWorkspaceDiscussion({
        ...existing,
        status: 'running',
        currentRound: round,
        messages: [...existing.messages, modMsg],
      });
      res.json({ discussion: updated, message: modMsg });
      return;
    }

    if (step === 'conclude') {
      const { conclusion, managerMessage } = await runManagerConclusion({
        topic: existing.topic,
        mode: existing.mode,
        language: existing.language,
        participants: existing.participantAgents,
        messages: existing.messages,
        userId: caller.uid,
        workspaceId,
        requestId,
      });
      const hasFailures = existing.messages.some((m) => m.failed);
      const updated = upsertWorkspaceDiscussion({
        ...existing,
        status: hasFailures ? 'partial' : 'completed',
        conclusion,
        messages: [...existing.messages, managerMessage],
      });
      res.json({ discussion: updated, message: managerMessage, conclusion });
      return;
    }

    res.status(400).json({ error: 'Invalid discussion step. Expected plan, agent_turn, moderate, or conclude.' });
  } catch (err) {
    const mapped = mapUpstreamError(err);
    // Record honest failure on the discussion if an agent turn failed
    if (step === 'agent_turn') {
      const agentId = safeText(req.body?.agentId, 80);
      const agent = existing.participantAgents.find((p) => p.id === agentId);
      if (agent) {
        const failedMsg: DiscussionMessageRecord = {
          id: `dm-${Date.now()}-fail-${crypto.randomUUID().slice(0, 5)}`,
          round,
          speakerType: 'agent',
          agentId: agent.id,
          agentName: agent.name,
          agentRole: agent.role,
          messageKind: 'response',
          text: '',
          failed: true,
          error: mapped.message,
          timestamp: new Date().toISOString(),
        };
        upsertWorkspaceDiscussion({
          ...existing,
          status: 'partial',
          messages: [...existing.messages, failedMsg],
        });
      }
    }
    res.status(mapped.status || 500).json({
      code: mapped.code || 'DISCUSSION_TURN_FAILED',
      error: mapped.message || 'Discussion turn failed.',
      retryAfterSeconds: mapped.retryAfterSeconds,
      retryable: Boolean(mapped.retryAfterSeconds || mapped.status === 429 || mapped.status === 503 || mapped.status === 504),
    });
  }
});

app.delete('/api/discussions/:id', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req)!;
  const workspaceId = safeText(req.query?.workspaceId || req.body?.workspaceId, 80) || 'ws-default';
  const discussionId = sanitizeDiscussionId(req.params.id);
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const derivedRole = resolveHubActorRole(req, workspaceId, caller.uid);
  if (!discussionId) {
    res.status(400).json({ error: 'Invalid discussion ID.' });
    return;
  }
  const existingDiscussion = getWorkspaceDiscussionById(workspaceId, discussionId);
  if (!existingDiscussion) {
    res.status(404).json({ error: 'Discussion record not found.' });
    return;
  }
  const canDeleteDiscussion =
    canManageMeetingRole(derivedRole) ||
    (canUseUserFeatures(derivedRole) && existingDiscussion.createdByUid === caller.uid);
  if (!canDeleteDiscussion) {
    res.status(403).json({
      code: 'DISCUSSION_ROLE_FORBIDDEN',
      error: 'You can only delete discussions you created unless you are Owner, Admin, or Manager.',
    });
    return;
  }
  const deleted = deleteWorkspaceDiscussion(workspaceId, discussionId);
  if (!deleted) {
    res.status(404).json({ error: 'Discussion record not found.' });
    return;
  }
  res.json({ deleted: true, id: discussionId });
});


// ---------------------------------------------------------------------------
// Real-Time WebRTC Voice Calls & Multi-User Room Meetings (Authenticated SSE + REST Signaling)
// ---------------------------------------------------------------------------
function toRtcActor(req: Request, workspaceId: string) {
  const caller = getRequestCaller(req);
  if (!caller) return null;
  const role = resolveHubActorRole(req, workspaceId, caller.uid);
  return {
    uid: caller.uid,
    email: caller.email || '',
    name: caller.name || caller.email || 'Member',
    role,
  };
}

app.get('/api/rtc/stream', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.query.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const { cleanup } = registerRtcStreamClient({
    uid: actor.uid,
    email: actor.email,
    name: actor.name,
    workspaceId,
    role: actor.role,
    res,
  });

  req.on('close', cleanup);
  req.on('aborted', cleanup);
});

app.get('/api/rtc/state', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.query.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  res.json({
    workspaceId,
    self: actor,
    online: getOnlinePresence(workspaceId),
    iceConfig: getIceServersConfig(),
    calls: listCallsForUser(workspaceId, actor),
    meetings: listLiveMeetings(workspaceId, actor),
    aiLiveAudioSupported: false,
    aiModeNote:
      'Real-time bidirectional AI audio (Gemini Live WebSocket) is not configured in this environment. AI agents in live meetings reply with real context-aware text via gemini-3.5-flash-lite.',
  });
});

app.post('/api/rtc/calls', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const calleeEmail = cleanRtcText(req.body?.calleeEmail, 180).toLowerCase();
  const calleeName = cleanRtcText(req.body?.calleeName, 100);
  const calleeUid = cleanRtcText(req.body?.calleeUid, 120) || undefined;
  if (!caller || !workspaceId || (!calleeEmail && !calleeUid)) {
    res.status(400).json({ error: 'workspaceId and calleeEmail or calleeUid are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  if (actor.uid === calleeUid || (calleeEmail && actor.email.toLowerCase() === calleeEmail)) {
    res.status(400).json({ error: 'You cannot place a voice call to yourself.' });
    return;
  }
  const call = createDirectCall({
    workspaceId,
    caller: actor,
    calleeUid,
    calleeEmail,
    calleeName: calleeName || calleeEmail,
  });
  res.status(201).json({ call });
});

app.post('/api/rtc/calls/:callId/action', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const action = String(req.body?.action || '');
  if (!caller || !workspaceId || !['accept', 'reject', 'end', 'mute', 'reconnecting', 'connected'].includes(action)) {
    res.status(400).json({ error: 'workspaceId and valid call action are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = updateDirectCallAction({
    workspaceId,
    callId: req.params.callId,
    actor,
    action: action as 'accept' | 'reject' | 'end' | 'mute' | 'reconnecting' | 'connected',
    muted: typeof req.body?.muted === 'boolean' ? req.body.muted : undefined,
    reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ call: result.call });
});

app.post('/api/rtc/calls/:callId/signal', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const signalType = String(req.body?.signalType || '');
  if (!caller || !workspaceId || !['offer', 'answer', 'ice'].includes(signalType)) {
    res.status(400).json({ error: 'workspaceId and valid signalType (offer|answer|ice) are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = relayCallSignal({
    workspaceId,
    callId: req.params.callId,
    from: actor,
    signalType: signalType as 'offer' | 'answer' | 'ice',
    data: req.body?.data,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ delivered: result.delivered });
});

app.post('/api/rtc/meetings', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const title = cleanRtcText(req.body?.title, 120);
  if (!caller || !workspaceId || !title) {
    res.status(400).json({ error: 'workspaceId and meeting title are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  if (actor.role === 'Guest') {
    res.status(403).json({ error: 'Guests cannot create new workspace meetings.' });
    return;
  }
  const meeting = createLiveMeeting({
    workspaceId,
    host: actor,
    title,
    description: typeof req.body?.description === 'string' ? req.body.description : undefined,
    isPrivate: Boolean(req.body?.isPrivate),
    invitedEmails: Array.isArray(req.body?.invitedEmails) ? req.body.invitedEmails : [],
    invitedAgentIds: Array.isArray(req.body?.invitedAgentIds) ? req.body.invitedAgentIds : [],
  });
  res.status(201).json({ meeting });
});

app.get('/api/rtc/meetings/:meetingId', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.query.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const meeting = getLiveMeeting(workspaceId, req.params.meetingId);
  if (!meeting) {
    res.status(404).json({ error: 'Meeting not found in this workspace.' });
    return;
  }
  if (!canAccessLiveMeeting(meeting, actor)) {
    res.status(403).json({ error: 'You are not authorized to access this private meeting.' });
    return;
  }
  res.json({ meeting });
});

app.post('/api/rtc/meetings/:meetingId/join', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = joinLiveMeeting({
    workspaceId,
    meetingId: req.params.meetingId,
    user: actor,
    micEnabled: typeof req.body?.micEnabled === 'boolean' ? req.body.micEnabled : true,
    cameraEnabled: typeof req.body?.cameraEnabled === 'boolean' ? req.body.cameraEnabled : false,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ meeting: result.meeting });
});

app.post('/api/rtc/meetings/:meetingId/leave', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = leaveLiveMeeting(workspaceId, req.params.meetingId, actor);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ meeting: result.meeting });
});

app.post('/api/rtc/meetings/:meetingId/media', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const updated = updateParticipantMediaState({
    workspaceId,
    meetingId: req.params.meetingId,
    uid: caller.uid,
    micEnabled: typeof req.body?.micEnabled === 'boolean' ? req.body.micEnabled : undefined,
    cameraEnabled: typeof req.body?.cameraEnabled === 'boolean' ? req.body.cameraEnabled : undefined,
    screenSharing: typeof req.body?.screenSharing === 'boolean' ? req.body.screenSharing : undefined,
    connectionState: ['connecting', 'connected', 'reconnecting', 'disconnected'].includes(req.body?.connectionState)
      ? req.body.connectionState
      : undefined,
  });
  if (!updated) {
    res.status(404).json({ error: 'Active meeting participant not found.' });
    return;
  }
  res.json({ meeting: updated });
});

app.post('/api/rtc/meetings/:meetingId/participants/:targetUid', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const action = String(req.body?.action || '');
  if (!caller || !workspaceId || !['mute', 'unmute', 'remove'].includes(action)) {
    res.status(400).json({ error: 'workspaceId and valid action (mute|unmute|remove) are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = hostManageParticipant({
    workspaceId,
    meetingId: req.params.meetingId,
    actor,
    targetUid: req.params.targetUid,
    action: action as 'mute' | 'unmute' | 'remove',
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ meeting: result.meeting });
});

app.post('/api/rtc/meetings/:meetingId/end', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = endLiveMeeting(workspaceId, req.params.meetingId, actor);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ meeting: result.meeting });
});

app.post('/api/rtc/meetings/:meetingId/invite', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const email = cleanRtcText(req.body?.email, 180);
  if (!caller || !workspaceId || !email) {
    res.status(400).json({ error: 'workspaceId and email are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = inviteMemberToMeeting({ workspaceId, meetingId: req.params.meetingId, actor, email });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ meeting: result.meeting });
});

app.post('/api/rtc/meetings/:meetingId/chat', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const text = cleanRtcText(req.body?.text, 2500);
  if (!caller || !workspaceId || !text) {
    res.status(400).json({ error: 'workspaceId and message text are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const meeting = getLiveMeeting(workspaceId, req.params.meetingId);
  if (!meeting || !canAccessLiveMeeting(meeting, actor)) {
    res.status(meeting ? 403 : 404).json({ error: meeting ? 'Not authorized for this meeting.' : 'Meeting not found.' });
    return;
  }
  const msg = appendMeetingChatMessage({
    workspaceId,
    meetingId: meeting.id,
    senderType: 'user',
    senderId: actor.uid,
    senderName: actor.name,
    senderRole: actor.role,
    text,
    linkedTaskId: typeof req.body?.linkedTaskId === 'string' ? req.body.linkedTaskId : undefined,
    linkedProjectId: typeof req.body?.linkedProjectId === 'string' ? req.body.linkedProjectId : undefined,
  });
  res.status(201).json({ message: msg });
});

app.post('/api/rtc/meetings/:meetingId/references', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const kind = req.body?.kind === 'project' ? 'project' : req.body?.kind === 'task' ? 'task' : '';
  const refId = cleanRtcText(req.body?.refId, 100);
  const title = cleanRtcText(req.body?.title, 160);
  if (!caller || !workspaceId || !kind || !refId || !title) {
    res.status(400).json({ error: 'workspaceId, kind (project|task), refId, and title are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const meeting = getLiveMeeting(workspaceId, req.params.meetingId);
  if (!meeting || !canAccessLiveMeeting(meeting, actor)) {
    res.status(meeting ? 403 : 404).json({ error: meeting ? 'Not authorized.' : 'Meeting not found.' });
    return;
  }
  const updated = addMeetingReference({
    workspaceId,
    meetingId: meeting.id,
    kind,
    refId,
    title,
    status: typeof req.body?.status === 'string' ? req.body.status : undefined,
    assigneeName: typeof req.body?.assigneeName === 'string' ? req.body.assigneeName : undefined,
    addedBy: actor.name,
  });
  res.status(201).json({ meeting: updated });
});

app.post('/api/rtc/meetings/:meetingId/action-items', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const title = cleanRtcText(req.body?.title, 200);
  if (!caller || !workspaceId || !title) {
    res.status(400).json({ error: 'workspaceId and action item title are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const meeting = getLiveMeeting(workspaceId, req.params.meetingId);
  if (!meeting || !canAccessLiveMeeting(meeting, actor)) {
    res.status(meeting ? 403 : 404).json({ error: meeting ? 'Not authorized.' : 'Meeting not found.' });
    return;
  }
  const prioRaw = String(req.body?.priority || 'Medium');
  const priority = (['Low', 'Medium', 'High', 'Urgent'].includes(prioRaw) ? prioRaw : 'Medium') as
    | 'Low'
    | 'Medium'
    | 'High'
    | 'Urgent';
  const updated = addMeetingActionItem({
    workspaceId,
    meetingId: meeting.id,
    title,
    assigneeName: typeof req.body?.assigneeName === 'string' ? req.body.assigneeName : undefined,
    assigneeEmail: typeof req.body?.assigneeEmail === 'string' ? req.body.assigneeEmail : undefined,
    priority,
    projectId: typeof req.body?.projectId === 'string' ? req.body.projectId : undefined,
    createdInWorkspace: Boolean(req.body?.createdInWorkspace),
    createdBy: actor.name,
  });
  res.status(201).json({ meeting: updated });
});

app.patch('/api/rtc/meetings/:meetingId/notes', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const meeting = getLiveMeeting(workspaceId, req.params.meetingId);
  if (!meeting || !canAccessLiveMeeting(meeting, actor)) {
    res.status(meeting ? 403 : 404).json({ error: meeting ? 'Not authorized.' : 'Meeting not found.' });
    return;
  }
  const updated = updateMeetingNotes(
    workspaceId,
    meeting.id,
    typeof req.body?.notes === 'string' ? req.body.notes : meeting.notes,
    typeof req.body?.summary === 'string' ? req.body.summary : undefined
  );
  res.json({ meeting: updated });
});

app.post('/api/rtc/meetings/:meetingId/signal', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const toUid = cleanRtcText(req.body?.toUid, 120);
  const signalType = String(req.body?.signalType || '');
  if (!caller || !workspaceId || !toUid || !['offer', 'answer', 'ice'].includes(signalType)) {
    res.status(400).json({ error: 'workspaceId, toUid, and valid signalType are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const result = relayMeetingSignal({
    workspaceId,
    meetingId: req.params.meetingId,
    from: actor,
    toUid,
    signalType: signalType as 'offer' | 'answer' | 'ice',
    data: req.body?.data,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ delivered: result.delivered });
});

// Real context-aware AI text replies inside Live Room Meetings (explicitly labeled text-only, NOT fake live audio)
app.post('/api/rtc/meetings/:meetingId/ai-reply', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  const userText = cleanRtcText(req.body?.prompt, 1500);
  if (!caller || !workspaceId || !userText) {
    res.status(400).json({ error: 'workspaceId and prompt are required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const meeting = getLiveMeeting(workspaceId, req.params.meetingId);
  if (!meeting || !canAccessLiveMeeting(meeting, actor)) {
    res.status(meeting ? 403 : 404).json({ error: meeting ? 'Not authorized.' : 'Meeting not found.' });
    return;
  }

  const participants = Array.isArray(req.body?.agents) && req.body.agents.length > 0
    ? req.body.agents.slice(0, 4).map((a: Record<string, unknown>) => ({
        id: cleanRtcText(a?.id, 80) || 'ai-manager',
        name: cleanRtcText(a?.name, 80) || 'AI Team Manager',
        role: cleanRtcText(a?.role, 80) || 'AI Manager',
        instructions: cleanRtcText(a?.instructions, 500),
      }))
    : [{ id: 'ai-manager', name: 'AI Team Manager', role: 'Team Coordinator', instructions: 'Give practical, concise meeting guidance based on the actual discussion.' }];

  const transcriptHistory = meeting.chat.slice(-18).map((m) => ({
    speakerName: m.senderName,
    speakerType: m.senderType === 'user' ? ('user' as const) : ('agent' as const),
    text: m.text,
  }));

  try {
    const result = await runUnifiedRoomTurn({
      roomMode: 'business',
      objective: `${meeting.title}${meeting.description ? ` — ${meeting.description}` : ''}`,
      userText: `${userText}${meeting.references.length ? `\n\nReferenced items: ${meeting.references.map((r) => `${r.kind}:${r.title}`).join(', ')}` : ''}`,
      language: safeText(req.body?.language, 16) || 'en-US',
      participants,
      transcript: transcriptHistory,
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      requestId: `live-ai-${Date.now()}`,
      userId: caller.uid,
      workspaceId,
    });
    const added = [];
    for (const turn of result.turns || []) {
      const msg = appendMeetingChatMessage({
        workspaceId,
        meetingId: meeting.id,
        senderType: 'ai_agent',
        senderId: turn.agentId || 'ai-agent',
        senderName: `${turn.speakerName} (AI Text)`,
        senderRole: turn.agentRole || 'AI Agent',
        text: turn.text,
      });
      if (msg) added.push(msg);
    }
    res.json({ replies: added, aiAudioMode: 'text_only' });
  } catch (err) {
    const mapped = mapUpstreamError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/rtc/meetings/:meetingId/ai-summary', requireVerifiedAuth, async (req: Request, res: Response) => {
  const caller = getRequestCaller(req);
  const workspaceId = cleanRtcText(req.body?.workspaceId, 80);
  if (!caller || !workspaceId) {
    res.status(400).json({ error: 'workspaceId is required.' });
    return;
  }
  const membership = await verifyWorkspaceMembership(workspaceId, caller);
  if (!membership.allowed) {
    res.status(403).json({ code: 'WORKSPACE_FORBIDDEN', error: membership.reason });
    return;
  }
  const actor = toRtcActor(req, workspaceId)!;
  const meeting = getLiveMeeting(workspaceId, req.params.meetingId);
  if (!meeting || !canAccessLiveMeeting(meeting, actor)) {
    res.status(meeting ? 403 : 404).json({ error: meeting ? 'Not authorized.' : 'Meeting not found.' });
    return;
  }
  const transcript = meeting.chat.map((m) => ({
    speakerName: m.senderName,
    speakerType: m.senderType === 'user' ? ('user' as const) : ('agent' as const),
    text: m.text,
  }));
  try {
    const intel = await extractMeetingIntelligence({
      objective: `${meeting.title}${meeting.notes ? ` | Notes: ${meeting.notes.slice(0, 400)}` : ''}`,
      language: safeText(req.body?.language, 16) || 'en-US',
      transcript,
      workspaceContext: sanitizeVoiceContext(req.body?.workspaceContext),
      userId: caller.uid,
      workspaceId,
    });
    const summaryText = intel.summary || 'Summary could not be extracted from current discussion.';
    const updated = updateMeetingNotes(workspaceId, meeting.id, meeting.notes, summaryText);
    res.json({ meeting: updated, summary: summaryText, decisions: intel.decisions || [], suggestedActionItems: intel.actionItems || [] });
  } catch (err) {
    const mapped = mapUpstreamError(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Ensure unmatched API routes always return JSON 404 instead of SPA HTML
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({
    code: 'API_NOT_FOUND',
    error: 'API endpoint not found.',
  });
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
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        index: false,
        maxAge: '1h',
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  startSocialScheduler();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TASKVERSE AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TASKVERSE AI server:', err);
  process.exit(1);
});
