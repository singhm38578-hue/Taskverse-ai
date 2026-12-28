import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type SocialPlatformId =
  | 'instagram'
  | 'facebook_pages'
  | 'youtube'
  | 'linkedin'
  | 'pinterest'
  | 'x';

export interface SocialPlatformSpec {
  id: SocialPlatformId;
  name: string;
  shortName: string;
  authStandard: 'OAuth 2.0' | 'OAuth 2.0 + PKCE';
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  clientIdEnvVars: string[];
  clientSecretEnvVars: string[];
  optionalClientSecret?: boolean;
  maxCharacters: number;
  rateLimitPerHour: number;
  supportsDirectTextPost: boolean;
  mediaNote: string;
  developerPortalUrl: string;
  requiredReviewNote: string;
  apiTierNote: string;
}

export const SOCIAL_PLATFORM_SPECS: Record<SocialPlatformId, SocialPlatformSpec> = {
  instagram: {
    id: 'instagram',
    name: 'Instagram Business',
    shortName: 'Instagram',
    authStandard: 'OAuth 2.0',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scopes: [
      'instagram_basic',
      'instagram_content_publish',
      'instagram_manage_insights',
      'pages_show_list',
      'pages_read_engagement',
    ],
    clientIdEnvVars: ['INSTAGRAM_CLIENT_ID', 'META_APP_ID', 'FACEBOOK_APP_ID'],
    clientSecretEnvVars: ['INSTAGRAM_CLIENT_SECRET', 'META_APP_SECRET', 'FACEBOOK_APP_SECRET'],
    maxCharacters: 2200,
    rateLimitPerHour: 25,
    supportsDirectTextPost: false,
    mediaNote: 'Requires a public HTTPS image or video URL (Instagram Graph API does not allow text-only posts).',
    developerPortalUrl: 'https://developers.facebook.com/apps/',
    requiredReviewNote: 'Requires a Meta App, Business/Creator Instagram account linked to a Facebook Page, and Meta App Review for live non-tester users.',
    apiTierNote: 'Free official Meta Graph API (25–50 published posts per 24h rolling window).',
  },
  facebook_pages: {
    id: 'facebook_pages',
    name: 'Facebook Pages',
    shortName: 'Facebook',
    authStandard: 'OAuth 2.0',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scopes: [
      'pages_show_list',
      'pages_read_engagement',
      'pages_manage_posts',
      'read_insights',
    ],
    clientIdEnvVars: ['FACEBOOK_APP_ID', 'META_APP_ID'],
    clientSecretEnvVars: ['FACEBOOK_APP_SECRET', 'META_APP_SECRET'],
    maxCharacters: 63206,
    rateLimitPerHour: 30,
    supportsDirectTextPost: true,
    mediaNote: 'Supports text, links, and public HTTPS photo URLs on managed Facebook Pages.',
    developerPortalUrl: 'https://developers.facebook.com/apps/',
    requiredReviewNote: 'Requires a Meta App with pages_manage_posts approved via Meta App Review for production users.',
    apiTierNote: 'Free official Meta Graph API.',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    shortName: 'YouTube',
    authStandard: 'OAuth 2.0',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
    ],
    clientIdEnvVars: ['YOUTUBE_CLIENT_ID', 'GOOGLE_CLIENT_ID'],
    clientSecretEnvVars: ['YOUTUBE_CLIENT_SECRET', 'GOOGLE_CLIENT_SECRET'],
    maxCharacters: 5000,
    rateLimitPerHour: 6,
    supportsDirectTextPost: false,
    mediaNote: 'Prepares SEO titles, descriptions, and tags. Publishing requires a real video binary upload (resumable YouTube upload API).',
    developerPortalUrl: 'https://console.cloud.google.com/apis/credentials',
    requiredReviewNote: 'Requires YouTube Data API v3 enabled in Google Cloud and OAuth consent screen verification for sensitive upload scopes.',
    apiTierNote: 'Free Google API quota (default 10,000 units/day; ~1,600 units per video upload).',
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    shortName: 'LinkedIn',
    authStandard: 'OAuth 2.0',
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scopes: ['openid', 'profile', 'email', 'w_member_social'],
    clientIdEnvVars: ['LINKEDIN_CLIENT_ID'],
    clientSecretEnvVars: ['LINKEDIN_CLIENT_SECRET'],
    maxCharacters: 3000,
    rateLimitPerHour: 20,
    supportsDirectTextPost: true,
    mediaNote: 'Supports text and article/link shares via official LinkedIn REST Posts API.',
    developerPortalUrl: 'https://www.linkedin.com/developers/apps',
    requiredReviewNote: 'Enable "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect". Company Page posting requires additional Marketing Developer Platform approval.',
    apiTierNote: 'Free official member posting API after app setup.',
  },
  pinterest: {
    id: 'pinterest',
    name: 'Pinterest',
    shortName: 'Pinterest',
    authStandard: 'OAuth 2.0',
    authorizeUrl: 'https://www.pinterest.com/oauth/',
    tokenUrl: 'https://api.pinterest.com/v5/oauth/token',
    scopes: ['user_accounts:read', 'boards:read', 'pins:read', 'pins:write'],
    clientIdEnvVars: ['PINTEREST_APP_ID', 'PINTEREST_CLIENT_ID'],
    clientSecretEnvVars: ['PINTEREST_APP_SECRET', 'PINTEREST_CLIENT_SECRET'],
    maxCharacters: 500,
    rateLimitPerHour: 20,
    supportsDirectTextPost: false,
    mediaNote: 'Requires a destination Board ID and a public HTTPS image URL to create a Pin.',
    developerPortalUrl: 'https://developers.pinterest.com/apps/',
    requiredReviewNote: 'Requires Pinterest App approval (Trial access only works in sandbox; Standard access required for live public posting).',
    apiTierNote: 'Free official Pinterest API v5 subject to app approval.',
  },
  x: {
    id: 'x',
    name: 'X (Twitter)',
    shortName: 'X',
    authStandard: 'OAuth 2.0 + PKCE',
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    scopes: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'],
    clientIdEnvVars: ['X_CLIENT_ID', 'TWITTER_CLIENT_ID'],
    clientSecretEnvVars: ['X_CLIENT_SECRET', 'TWITTER_CLIENT_SECRET'],
    optionalClientSecret: true,
    maxCharacters: 280,
    rateLimitPerHour: 15,
    supportsDirectTextPost: true,
    mediaNote: 'Supports text posts up to 280 characters via official X API v2 (/2/tweets).',
    developerPortalUrl: 'https://developer.x.com/en/portal/dashboard',
    requiredReviewNote: 'Requires X Developer App with OAuth 2.0 User Context Read and Write permissions.',
    apiTierNote: 'X API Free tier allows limited writes (up to 500 posts/month); higher limits and analytics reads require paid X API tiers.',
  },
};

export const SOCIAL_PLATFORM_LIST: SocialPlatformId[] = [
  'instagram',
  'facebook_pages',
  'youtube',
  'linkedin',
  'pinterest',
  'x',
];

export interface SocialAiRoleDef {
  id: string;
  name: string;
  role: string;
  department: string;
  specialty: string;
  instructions: string;
  capabilities: string[];
  tools: string[];
}

export const SOCIAL_AI_TEAM_ROLES: SocialAiRoleDef[] = [
  {
    id: 'social-content-strategist',
    name: 'Content Strategist',
    role: 'Content Strategist',
    department: 'Social Media',
    specialty: 'Campaign pillars, audience positioning, and weekly/monthly content plans.',
    instructions: 'Build data-grounded social strategies aligned to audience intent, funnel goals, and realistic organic cadence. Never fabricate past metrics.',
    capabilities: ['Content pillars', 'Campaign planning', 'Audience positioning'],
    tools: ['Content Calendar', 'Platform Matrix'],
  },
  {
    id: 'social-media-manager',
    name: 'Social Media Manager',
    role: 'Social Media Manager',
    department: 'Social Media',
    specialty: 'Cross-platform scheduling, brand voice QA, and approval coordination.',
    instructions: 'Maintain cohesive brand voice across Instagram, Facebook Pages, YouTube, LinkedIn, Pinterest, and X. Route every post through human approval before publishing.',
    capabilities: ['Editorial oversight', 'Brand voice QA', 'Approval routing'],
    tools: ['Publishing Queue', 'Approval Gate'],
  },
  {
    id: 'social-caption-writer',
    name: 'Caption Writer',
    role: 'Caption Writer',
    department: 'Social Media',
    specialty: 'Platform-native hooks, captions, threads, and CTAs within char limits.',
    instructions: 'Write concise, high-clarity captions tailored to each platform limit (X <= 280 chars, Pinterest <= 500, LinkedIn <= 3000, Instagram <= 2200). Avoid clickbait or fake urgency.',
    capabilities: ['Hooks & CTAs', 'Post adaptation', 'Thread writing'],
    tools: ['Draft Studio', 'Character Guard'],
  },
  {
    id: 'social-hashtag-researcher',
    name: 'Hashtag Researcher',
    role: 'Hashtag Researcher',
    department: 'Social Media',
    specialty: 'Relevant discoverability tags and SEO keyword phrasing per platform.',
    instructions: 'Suggest focused, non-spammy hashtag sets matched to platform norms (3–5 for LinkedIn, 1–3 for X, 5–12 for Instagram, tags for YouTube). Never invent trending volume statistics.',
    capabilities: ['Tag grouping', 'YouTube SEO tags', 'Keyword mapping'],
    tools: ['Tag Library', 'SEO Keywords'],
  },
  {
    id: 'social-creative-assistant',
    name: 'Creative Assistant',
    role: 'Creative Assistant',
    department: 'Social Media',
    specialty: 'Visual briefs, carousel slides, short video scripts, and thumbnail concepts.',
    instructions: 'Produce clear creative briefs, carousel slide copy, thumbnail ideas, and video scripts ready for designers or creators. Flag media requirements before scheduling.',
    capabilities: ['Visual briefs', 'Carousel copy', 'Video scripts'],
    tools: ['Creative Briefs', 'Media Validator'],
  },
  {
    id: 'social-publishing-manager',
    name: 'Publishing Manager',
    role: 'Publishing Manager',
    department: 'Social Media',
    specialty: 'Pre-flight compliance, duplicate checks, schedule readiness, and retry triage.',
    instructions: 'Check approval status, media URL requirements, character limits, and duplicate post risk before authorizing API publishing. Never bypass explicit human approval.',
    capabilities: ['Pre-flight QA', 'Duplicate checks', 'Failure triage'],
    tools: ['Scheduler Engine', 'Retry Monitor'],
  },
  {
    id: 'social-performance-analyst',
    name: 'Performance Analyst',
    role: 'Performance Analyst',
    department: 'Social Media',
    specialty: 'Interpreting real API engagement metrics and recommending experiments.',
    instructions: 'Analyze only verified metrics returned by official platform APIs. If no live analytics exist yet, clearly state that real data is unavailable instead of estimating numbers.',
    capabilities: ['Engagement review', 'A/B ideas', 'Channel comparison'],
    tools: ['Analytics Reader', 'Report Builder'],
  },
];

// ---------------------------------------------------------------------------
// AES-256-GCM Token Vault (Reuses existing BYOK_ENCRYPTION_KEY pattern)
// ---------------------------------------------------------------------------
interface EncryptedTokenPayload {
  iv: string;
  authTag: string;
  ciphertext: string;
}

const ENV_KEY = process.env.BYOK_ENCRYPTION_KEY?.trim() || '';
const HAS_PERSISTENT_KEY = ENV_KEY.length >= 16;
const MASTER_KEY = HAS_PERSISTENT_KEY
  ? crypto.createHash('sha256').update(ENV_KEY, 'utf8').digest()
  : crypto.randomBytes(32);

const memoryTokenVault = new Map<
  string,
  { access?: EncryptedTokenPayload; refresh?: EncryptedTokenPayload }
>();

export function getTokenVaultMode(): 'persistent_encrypted' | 'memory_encrypted' {
  return HAS_PERSISTENT_KEY ? 'persistent_encrypted' : 'memory_encrypted';
}

function encryptToken(plain: string): EncryptedTokenPayload {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    ciphertext: enc.toString('base64'),
  };
}

function decryptToken(payload: EncryptedTokenPayload | undefined): string | null {
  if (!payload) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      MASTER_KEY,
      Buffer.from(payload.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

export function getPlatformCredentials(platform: SocialPlatformId): {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  missingEnvVars: string[];
} {
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  const clientId = spec.clientIdEnvVars.map((k) => process.env[k]?.trim() || '').find(Boolean) || '';
  const clientSecret =
    spec.clientSecretEnvVars.map((k) => process.env[k]?.trim() || '').find(Boolean) || '';

  const missingEnvVars: string[] = [];
  if (!clientId) missingEnvVars.push(spec.clientIdEnvVars[0]);
  if (!clientSecret && !spec.optionalClientSecret) missingEnvVars.push(spec.clientSecretEnvVars[0]);

  return {
    configured: Boolean(clientId && (clientSecret || spec.optionalClientSecret)),
    clientId,
    clientSecret,
    missingEnvVars,
  };
}

// ---------------------------------------------------------------------------
// Workspace-Isolated Records
// ---------------------------------------------------------------------------
export interface StoredSocialAccountRecord {
  id: string;
  workspaceId: string;
  platform: SocialPlatformId;
  status: 'connected' | 'expired' | 'disconnected' | 'error';
  accountId: string;
  accountName: string;
  accountHandle: string;
  profileImageUrl?: string;
  pageOrChannelId?: string;
  boardId?: string;
  permissions: string[];
  tokenExpiresAt?: string;
  hasRefreshToken: boolean;
  lastError?: string;
  connectedBy: string;
  connectedAt: string;
  updatedAt: string;
  encryptedAccessToken?: EncryptedTokenPayload;
  encryptedRefreshToken?: EncryptedTokenPayload;
}

export interface SanitizedSocialAccount {
  id: string;
  workspaceId: string;
  platform: SocialPlatformId;
  status: 'connected' | 'expired' | 'disconnected' | 'error';
  accountId: string;
  accountName: string;
  accountHandle: string;
  profileImageUrl?: string;
  pageOrChannelId?: string;
  boardId?: string;
  permissions: string[];
  tokenExpiresAt?: string;
  isTokenExpired: boolean;
  hasRefreshToken: boolean;
  vaultMode: 'persistent_encrypted' | 'memory_encrypted';
  lastError?: string;
  connectedBy: string;
  connectedAt: string;
  updatedAt: string;
}

export type SocialPostStatus =
  | 'draft'
  | 'pending_approval'
  | 'scheduled'
  | 'paused'
  | 'publishing'
  | 'published'
  | 'failed'
  | 'cancelled';

export interface StoredSocialPost {
  id: string;
  workspaceId: string;
  platform: SocialPlatformId;
  accountId?: string;
  title?: string;
  content: string;
  hashtags: string[];
  mediaUrl?: string;
  boardId?: string;
  sourceAgentRole?: string;
  contentType: 'post' | 'caption' | 'thread' | 'video_metadata' | 'pin' | 'adapted';
  status: SocialPostStatus;
  requiresApproval: boolean;
  approvalStatus: 'Pending' | 'Approved' | 'Rejected';
  approvedBy?: string;
  approvedAt?: string;
  approvalNote?: string;
  scheduledAt?: string;
  publishedAt?: string;
  externalPostId?: string;
  externalPostUrl?: string;
  idempotencyKey: string;
  retryCount: number;
  maxRetries: number;
  nextRetryAt?: string;
  lastError?: string;
  lastErrorType?: 'temporary' | 'permanent' | 'duplicate' | 'policy' | 'missing_auth';
  recurringRuleId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredRecurringSocialRule {
  id: string;
  workspaceId: string;
  name: string;
  platforms: SocialPlatformId[];
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly';
  timeOfDayUtc: string;
  topicPillar: string;
  contentTemplate: string;
  hashtags: string[];
  requiresApproval: boolean;
  paused: boolean;
  lastRunAt?: string;
  nextRunAt: string;
  runsCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSocialAnalyticsSnapshot {
  id: string;
  workspaceId: string;
  accountId: string;
  platform: SocialPlatformId;
  accountName: string;
  source: 'official_api';
  followers?: number | null;
  postsCount?: number | null;
  impressions?: number | null;
  engagementCount?: number | null;
  viewsCount?: number | null;
  note?: string;
  fetchedAt: string;
}

export interface StoredSocialLog {
  id: string;
  workspaceId: string;
  level: 'info' | 'warning' | 'error' | 'success';
  category: 'oauth' | 'approval' | 'schedule' | 'publish' | 'retry' | 'duplicate' | 'alert' | 'analytics' | 'ai';
  platform?: SocialPlatformId;
  postId?: string;
  actor: string;
  message: string;
  timestamp: string;
}

interface SocialStoreShape {
  accounts: StoredSocialAccountRecord[];
  posts: StoredSocialPost[];
  recurringRules: StoredRecurringSocialRule[];
  analytics: StoredSocialAnalyticsSnapshot[];
  logs: StoredSocialLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'social-command-center.json');
const MAX_LOGS = 500;
const MAX_POSTS = 1000;

let storeCache: SocialStoreShape | null = null;

function ensureLoaded(): SocialStoreShape {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SocialStoreShape>;
      storeCache = {
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
        posts: Array.isArray(parsed.posts) ? parsed.posts : [],
        recurringRules: Array.isArray(parsed.recurringRules) ? parsed.recurringRules : [],
        analytics: Array.isArray(parsed.analytics) ? parsed.analytics : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
      return storeCache;
    }
  } catch {
    // Fallback to empty store
  }
  storeCache = {
    accounts: [],
    posts: [],
    recurringRules: [],
    analytics: [],
    logs: [],
  };
  return storeCache;
}

function persistStore(): void {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const sanitizedAccounts = storeCache.accounts.map((acc) =>
      HAS_PERSISTENT_KEY
        ? acc
        : { ...acc, encryptedAccessToken: undefined, encryptedRefreshToken: undefined }
    );
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ ...storeCache, accounts: sanitizedAccounts }, null, 2),
      'utf8'
    );
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Ephemeral/read-only filesystem fallback
  }
}

export function cleanText(value: unknown, maxLen: number): string {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen)
    : '';
}

export function sanitizeLogMessage(msg: string): string {
  return msg
    .replace(/(access_token|refresh_token|client_secret|authorization|bearer\s+)[=:\s]*[^\s&"',}]+/gi, '$1=[REDACTED]')
    .slice(0, 500);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function computePostIdempotencyKey(input: {
  workspaceId: string;
  platform: SocialPlatformId;
  accountId?: string;
  title?: string;
  content: string;
  mediaUrl?: string;
}): string {
  const normalized = [
    cleanText(input.workspaceId, 80).toLowerCase(),
    input.platform,
    cleanText(input.accountId, 100).toLowerCase(),
    cleanText(input.title, 200).toLowerCase().replace(/\s+/g, ' '),
    cleanText(input.content, 5000).toLowerCase().replace(/\s+/g, ' '),
    cleanText(input.mediaUrl, 600).toLowerCase(),
  ].join('|');
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 32);
}

export function isValidSocialPlatform(value: unknown): value is SocialPlatformId {
  return typeof value === 'string' && value in SOCIAL_PLATFORM_SPECS;
}

export function appendSocialLog(input: {
  workspaceId: string;
  level: StoredSocialLog['level'];
  category: StoredSocialLog['category'];
  platform?: SocialPlatformId;
  postId?: string;
  actor: string;
  message: string;
}): StoredSocialLog {
  const store = ensureLoaded();
  const entry: StoredSocialLog = {
    id: makeId('slog'),
    workspaceId: cleanText(input.workspaceId, 80),
    level: input.level,
    category: input.category,
    platform: input.platform,
    postId: input.postId ? cleanText(input.postId, 100) : undefined,
    actor: cleanText(input.actor, 80) || 'System',
    message: sanitizeLogMessage(cleanText(input.message, 500)),
    timestamp: new Date().toISOString(),
  };
  store.logs.unshift(entry);
  if (store.logs.length > MAX_LOGS) store.logs.splice(MAX_LOGS);
  persistStore();
  return entry;
}

export function sanitizeAccountForClient(rec: StoredSocialAccountRecord): SanitizedSocialAccount {
  const expiresMs = rec.tokenExpiresAt ? new Date(rec.tokenExpiresAt).getTime() : NaN;
  const isTokenExpired = Boolean(rec.tokenExpiresAt && Number.isFinite(expiresMs) && expiresMs <= Date.now());
  return {
    id: rec.id,
    workspaceId: rec.workspaceId,
    platform: rec.platform,
    status: isTokenExpired && rec.status === 'connected' ? 'expired' : rec.status,
    accountId: rec.accountId,
    accountName: rec.accountName,
    accountHandle: rec.accountHandle,
    profileImageUrl: rec.profileImageUrl,
    pageOrChannelId: rec.pageOrChannelId,
    boardId: rec.boardId,
    permissions: rec.permissions,
    tokenExpiresAt: rec.tokenExpiresAt,
    isTokenExpired,
    hasRefreshToken: rec.hasRefreshToken,
    vaultMode: getTokenVaultMode(),
    lastError: rec.lastError,
    connectedBy: rec.connectedBy,
    connectedAt: rec.connectedAt,
    updatedAt: rec.updatedAt,
  };
}

export function upsertConnectedSocialAccount(input: {
  workspaceId: string;
  platform: SocialPlatformId;
  accountId: string;
  accountName: string;
  accountHandle: string;
  profileImageUrl?: string;
  pageOrChannelId?: string;
  boardId?: string;
  permissions: string[];
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  connectedBy: string;
}): SanitizedSocialAccount {
  const store = ensureLoaded();
  const ws = cleanText(input.workspaceId, 80);
  const acctId = cleanText(input.accountId, 120);
  const nowIso = new Date().toISOString();
  const expiresAt =
    typeof input.expiresInSeconds === 'number' && input.expiresInSeconds > 0
      ? new Date(Date.now() + input.expiresInSeconds * 1000).toISOString()
      : undefined;

  const existingIdx = store.accounts.findIndex(
    (a) => a.workspaceId === ws && a.platform === input.platform && a.accountId === acctId
  );
  const id = existingIdx >= 0 ? store.accounts[existingIdx].id : makeId('sacc');

  const encAccess = encryptToken(input.accessToken);
  const encRefresh = input.refreshToken ? encryptToken(input.refreshToken) : undefined;
  if (!HAS_PERSISTENT_KEY) {
    memoryTokenVault.set(id, { access: encAccess, refresh: encRefresh });
  }

  const record: StoredSocialAccountRecord = {
    id,
    workspaceId: ws,
    platform: input.platform,
    status: 'connected',
    accountId: acctId,
    accountName: cleanText(input.accountName, 120) || SOCIAL_PLATFORM_SPECS[input.platform].name,
    accountHandle: cleanText(input.accountHandle, 120) || acctId,
    profileImageUrl: cleanText(input.profileImageUrl, 500) || undefined,
    pageOrChannelId: cleanText(input.pageOrChannelId, 120) || undefined,
    boardId: cleanText(input.boardId, 120) || undefined,
    permissions: input.permissions.map((p) => cleanText(p, 120)).filter(Boolean).slice(0, 20),
    tokenExpiresAt: expiresAt,
    hasRefreshToken: Boolean(input.refreshToken),
    lastError: undefined,
    connectedBy: cleanText(input.connectedBy, 80) || 'Owner',
    connectedAt: existingIdx >= 0 ? store.accounts[existingIdx].connectedAt : nowIso,
    updatedAt: nowIso,
    encryptedAccessToken: HAS_PERSISTENT_KEY ? encAccess : undefined,
    encryptedRefreshToken: HAS_PERSISTENT_KEY ? encRefresh : undefined,
  };

  if (existingIdx >= 0) store.accounts[existingIdx] = record;
  else store.accounts.unshift(record);
  persistStore();
  return sanitizeAccountForClient(record);
}

export function getSocialAccountDecryptedTokens(workspaceId: string, accountId: string): {
  account: StoredSocialAccountRecord;
  accessToken: string | null;
  refreshToken: string | null;
} | null {
  const store = ensureLoaded();
  const rec = store.accounts.find((a) => a.workspaceId === workspaceId && a.id === accountId);
  if (!rec) return null;
  const mem = memoryTokenVault.get(rec.id);
  const accessPayload = HAS_PERSISTENT_KEY ? rec.encryptedAccessToken : mem?.access || rec.encryptedAccessToken;
  const refreshPayload = HAS_PERSISTENT_KEY ? rec.encryptedRefreshToken : mem?.refresh || rec.encryptedRefreshToken;
  return {
    account: rec,
    accessToken: decryptToken(accessPayload),
    refreshToken: decryptToken(refreshPayload),
  };
}

export function updateSocialAccountTokens(input: {
  workspaceId: string;
  accountId: string;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
}): SanitizedSocialAccount | null {
  const store = ensureLoaded();
  const rec = store.accounts.find(
    (a) => a.workspaceId === input.workspaceId && a.id === input.accountId
  );
  if (!rec) return null;
  const encAccess = encryptToken(input.accessToken);
  const encRefresh = input.refreshToken ? encryptToken(input.refreshToken) : undefined;
  if (!HAS_PERSISTENT_KEY) {
    const existingMem = memoryTokenVault.get(rec.id);
    memoryTokenVault.set(rec.id, {
      access: encAccess,
      refresh: encRefresh || existingMem?.refresh,
    });
  } else {
    rec.encryptedAccessToken = encAccess;
    if (encRefresh) rec.encryptedRefreshToken = encRefresh;
  }
  rec.status = 'connected';
  rec.lastError = undefined;
  if (typeof input.expiresInSeconds === 'number' && input.expiresInSeconds > 0) {
    rec.tokenExpiresAt = new Date(Date.now() + input.expiresInSeconds * 1000).toISOString();
  }
  if (input.refreshToken) rec.hasRefreshToken = true;
  rec.updatedAt = new Date().toISOString();
  persistStore();
  return sanitizeAccountForClient(rec);
}

export function markSocialAccountError(
  workspaceId: string,
  accountId: string,
  status: 'expired' | 'error',
  error: string
): void {
  const store = ensureLoaded();
  const rec = store.accounts.find((a) => a.workspaceId === workspaceId && a.id === accountId);
  if (!rec) return;
  rec.status = status;
  rec.lastError = sanitizeLogMessage(error);
  rec.updatedAt = new Date().toISOString();
  persistStore();
}

export function disconnectSocialAccount(workspaceId: string, accountId: string): boolean {
  const store = ensureLoaded();
  const idx = store.accounts.findIndex((a) => a.workspaceId === workspaceId && a.id === accountId);
  if (idx < 0) return false;
  memoryTokenVault.delete(accountId);
  store.accounts.splice(idx, 1);
  persistStore();
  return true;
}

export function getWorkspaceSocialAccounts(workspaceId: string): SanitizedSocialAccount[] {
  const ws = cleanText(workspaceId, 80);
  return ensureLoaded()
    .accounts.filter((a) => a.workspaceId === ws)
    .map(sanitizeAccountForClient);
}

export function findRawSocialAccount(workspaceId: string, accountId: string): StoredSocialAccountRecord | null {
  return (
    ensureLoaded().accounts.find((a) => a.workspaceId === workspaceId && a.id === accountId) || null
  );
}

// ---------------------------------------------------------------------------
// Posts & Duplicate Prevention
// ---------------------------------------------------------------------------
export function findDuplicatePublishedOrActivePost(
  workspaceId: string,
  idempotencyKey: string,
  excludePostId?: string
): StoredSocialPost | null {
  const ws = cleanText(workspaceId, 80);
  return (
    ensureLoaded().posts.find(
      (p) =>
        p.workspaceId === ws &&
        p.id !== excludePostId &&
        p.idempotencyKey === idempotencyKey &&
        (p.status === 'published' || p.status === 'publishing')
    ) || null
  );
}

export function createSocialPost(input: {
  workspaceId: string;
  platform: SocialPlatformId;
  accountId?: string;
  title?: string;
  content: string;
  hashtags?: string[];
  mediaUrl?: string;
  boardId?: string;
  sourceAgentRole?: string;
  contentType?: StoredSocialPost['contentType'];
  requiresApproval?: boolean;
  scheduledAt?: string;
  maxRetries?: number;
  recurringRuleId?: string;
  createdBy: string;
}): { post?: StoredSocialPost; duplicateOf?: StoredSocialPost } {
  const store = ensureLoaded();
  const ws = cleanText(input.workspaceId, 80);
  const content = cleanText(input.content, 10000);
  const title = cleanText(input.title, 200) || undefined;
  const mediaUrl = cleanText(input.mediaUrl, 600) || undefined;
  const idempotencyKey = computePostIdempotencyKey({
    workspaceId: ws,
    platform: input.platform,
    accountId: input.accountId,
    title,
    content,
    mediaUrl,
  });

  // Duplicate check against already published/publishing identical content
  const duplicate = findDuplicatePublishedOrActivePost(ws, idempotencyKey);
  if (duplicate) {
    return { duplicateOf: duplicate };
  }

  // Enforce approval-before-publishing by default!
  const requiresApproval = input.requiresApproval !== false;
  const hasSchedule = Boolean(input.scheduledAt && !Number.isNaN(new Date(input.scheduledAt).getTime()));
  const status: SocialPostStatus = requiresApproval
    ? 'pending_approval'
    : hasSchedule
    ? 'scheduled'
    : 'draft';

  const nowIso = new Date().toISOString();
  const record: StoredSocialPost = {
    id: makeId('spost'),
    workspaceId: ws,
    platform: input.platform,
    accountId: cleanText(input.accountId, 100) || undefined,
    title,
    content,
    hashtags: Array.isArray(input.hashtags)
      ? input.hashtags
          .map((h) => cleanText(h, 60).replace(/^#*/, ''))
          .filter(Boolean)
          .slice(0, 30)
      : [],
    mediaUrl,
    boardId: cleanText(input.boardId, 100) || undefined,
    sourceAgentRole: cleanText(input.sourceAgentRole, 80) || undefined,
    contentType: input.contentType || 'post',
    status,
    requiresApproval,
    approvalStatus: requiresApproval ? 'Pending' : 'Approved',
    scheduledAt: hasSchedule ? new Date(input.scheduledAt as string).toISOString() : undefined,
    idempotencyKey,
    retryCount: 0,
    maxRetries: Math.max(0, Math.min(5, Math.round(Number(input.maxRetries ?? 3)))),
    recurringRuleId: cleanText(input.recurringRuleId, 100) || undefined,
    createdBy: cleanText(input.createdBy, 80) || 'Member',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.posts.unshift(record);
  if (store.posts.length > MAX_POSTS) store.posts.splice(MAX_POSTS);
  persistStore();
  return { post: record };
}

export function getSocialPost(workspaceId: string, postId: string): StoredSocialPost | null {
  return (
    ensureLoaded().posts.find((p) => p.workspaceId === workspaceId && p.id === postId) || null
  );
}

export function updateSocialPost(
  workspaceId: string,
  postId: string,
  patch: Partial<StoredSocialPost>
): StoredSocialPost | null {
  const store = ensureLoaded();
  const idx = store.posts.findIndex((p) => p.workspaceId === workspaceId && p.id === postId);
  if (idx < 0) return null;
  const current = store.posts[idx];
  const next: StoredSocialPost = {
    ...current,
    ...patch,
    id: current.id,
    workspaceId: current.workspaceId,
    updatedAt: new Date().toISOString(),
  };
  if (patch.content !== undefined || patch.title !== undefined || patch.mediaUrl !== undefined || patch.accountId !== undefined) {
    next.idempotencyKey = computePostIdempotencyKey({
      workspaceId: next.workspaceId,
      platform: next.platform,
      accountId: next.accountId,
      title: next.title,
      content: next.content,
      mediaUrl: next.mediaUrl,
    });
  }
  store.posts[idx] = next;
  persistStore();
  return next;
}

export function listAllSocialPosts(): StoredSocialPost[] {
  return ensureLoaded().posts;
}

export function listWorkspaceSocialPosts(workspaceId: string): StoredSocialPost[] {
  const ws = cleanText(workspaceId, 80);
  return ensureLoaded().posts.filter((p) => p.workspaceId === ws);
}

// ---------------------------------------------------------------------------
// Recurring Content Workflows
// ---------------------------------------------------------------------------
export function computeNextRecurringRun(
  frequency: StoredRecurringSocialRule['frequency'],
  timeOfDayUtc: string,
  fromDate = new Date()
): string {
  const [hhStr, mmStr] = (timeOfDayUtc || '09:00').split(':');
  const hh = Math.max(0, Math.min(23, Number(hhStr) || 9));
  const mm = Math.max(0, Math.min(59, Number(mmStr) || 0));
  const next = new Date(fromDate.getTime());
  next.setUTCHours(hh, mm, 0, 0);
  if (next.getTime() <= fromDate.getTime()) {
    const addDays =
      frequency === 'daily'
        ? 1
        : frequency === 'weekly'
        ? 7
        : frequency === 'biweekly'
        ? 14
        : 30;
    next.setUTCDate(next.getUTCDate() + addDays);
  }
  return next.toISOString();
}

export function createRecurringSocialRule(input: {
  workspaceId: string;
  name: string;
  platforms: SocialPlatformId[];
  frequency: StoredRecurringSocialRule['frequency'];
  timeOfDayUtc: string;
  topicPillar: string;
  contentTemplate: string;
  hashtags?: string[];
  requiresApproval?: boolean;
  createdBy: string;
}): StoredRecurringSocialRule {
  const store = ensureLoaded();
  const nowIso = new Date().toISOString();
  const rule: StoredRecurringSocialRule = {
    id: makeId('srec'),
    workspaceId: cleanText(input.workspaceId, 80),
    name: cleanText(input.name, 140),
    platforms: input.platforms.filter(isValidSocialPlatform).slice(0, 6),
    frequency: input.frequency,
    timeOfDayUtc: /^\d{2}:\d{2}$/.test(input.timeOfDayUtc) ? input.timeOfDayUtc : '09:00',
    topicPillar: cleanText(input.topicPillar, 140),
    contentTemplate: cleanText(input.contentTemplate, 2500),
    hashtags: Array.isArray(input.hashtags)
      ? input.hashtags.map((h) => cleanText(h, 60).replace(/^#*/, '')).filter(Boolean).slice(0, 20)
      : [],
    // Always enforce explicit approval by default
    requiresApproval: input.requiresApproval !== false,
    paused: false,
    nextRunAt: computeNextRecurringRun(input.frequency, input.timeOfDayUtc),
    runsCount: 0,
    createdBy: cleanText(input.createdBy, 80) || 'Owner',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.recurringRules.unshift(rule);
  persistStore();
  return rule;
}

export function toggleRecurringSocialRule(
  workspaceId: string,
  ruleId: string,
  paused: boolean
): StoredRecurringSocialRule | null {
  const store = ensureLoaded();
  const rule = store.recurringRules.find((r) => r.workspaceId === workspaceId && r.id === ruleId);
  if (!rule) return null;
  rule.paused = paused;
  rule.updatedAt = new Date().toISOString();
  persistStore();
  return rule;
}

export function advanceRecurringSocialRule(ruleId: string): StoredRecurringSocialRule | null {
  const store = ensureLoaded();
  const rule = store.recurringRules.find((r) => r.id === ruleId);
  if (!rule) return null;
  const now = new Date();
  rule.lastRunAt = now.toISOString();
  rule.runsCount += 1;
  const futureBase = new Date(now.getTime() + 60_000);
  rule.nextRunAt = computeNextRecurringRun(rule.frequency, rule.timeOfDayUtc, futureBase);
  rule.updatedAt = now.toISOString();
  persistStore();
  return rule;
}

export function deleteRecurringSocialRule(workspaceId: string, ruleId: string): boolean {
  const store = ensureLoaded();
  const idx = store.recurringRules.findIndex((r) => r.workspaceId === workspaceId && r.id === ruleId);
  if (idx < 0) return false;
  store.recurringRules.splice(idx, 1);
  persistStore();
  return true;
}

export function listAllRecurringSocialRules(): StoredRecurringSocialRule[] {
  return ensureLoaded().recurringRules;
}

export function listWorkspaceRecurringRules(workspaceId: string): StoredRecurringSocialRule[] {
  const ws = cleanText(workspaceId, 80);
  return ensureLoaded().recurringRules.filter((r) => r.workspaceId === ws);
}

// ---------------------------------------------------------------------------
// Analytics Snapshots (real official API reads only)
// ---------------------------------------------------------------------------
export function saveSocialAnalyticsSnapshot(
  input: Omit<StoredSocialAnalyticsSnapshot, 'id' | 'fetchedAt'>
): StoredSocialAnalyticsSnapshot {
  const store = ensureLoaded();
  const rec: StoredSocialAnalyticsSnapshot = {
    ...input,
    id: makeId('sanl'),
    fetchedAt: new Date().toISOString(),
  };
  store.analytics = [
    rec,
    ...store.analytics.filter(
      (a) => !(a.workspaceId === input.workspaceId && a.accountId === input.accountId)
    ),
  ].slice(0, 200);
  persistStore();
  return rec;
}

export function listWorkspaceSocialData(workspaceId: string) {
  const ws = cleanText(workspaceId, 80);
  const store = ensureLoaded();
  return {
    accounts: store.accounts.filter((a) => a.workspaceId === ws).map(sanitizeAccountForClient),
    posts: store.posts.filter((p) => p.workspaceId === ws),
    recurringRules: store.recurringRules.filter((r) => r.workspaceId === ws),
    analytics: store.analytics.filter((a) => a.workspaceId === ws),
    logs: store.logs.filter((l) => l.workspaceId === ws),
  };
}

/**
 * Safely deletes QA/test workspace records (never exposed as public route).
 */
export function purgeWorkspaceSocialDataForTest(workspaceId: string): void {
  const store = ensureLoaded();
  for (const acc of store.accounts) {
    if (acc.workspaceId === workspaceId) memoryTokenVault.delete(acc.id);
  }
  store.accounts = store.accounts.filter((a) => a.workspaceId !== workspaceId);
  store.posts = store.posts.filter((p) => p.workspaceId !== workspaceId);
  store.recurringRules = store.recurringRules.filter((r) => r.workspaceId !== workspaceId);
  store.analytics = store.analytics.filter((a) => a.workspaceId !== workspaceId);
  store.logs = store.logs.filter((l) => l.workspaceId !== workspaceId);
  persistStore();
}
