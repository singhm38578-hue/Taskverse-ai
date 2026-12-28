import {
  SOCIAL_PLATFORM_SPECS,
  advanceRecurringSocialRule,
  appendSocialLog,
  createSocialPost,
  findDuplicatePublishedOrActivePost,
  getPlatformCredentials,
  getSocialAccountDecryptedTokens,
  getSocialPost,
  listAllRecurringSocialRules,
  listAllSocialPosts,
  markSocialAccountError,
  saveSocialAnalyticsSnapshot,
  updateSocialAccountTokens,
  updateSocialPost,
} from './socialMediaStore.ts';
import type {
  SocialPlatformId,
  StoredSocialAnalyticsSnapshot,
  StoredSocialPost,
} from './socialMediaStore.ts';

// Per-workspace+platform sliding-window rate limiter
const publishHistory = new Map<string, number[]>();

function checkAndRecordRateLimit(workspaceId: string, platform: SocialPlatformId): boolean {
  const key = `${workspaceId}:${platform}`;
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const maxPerHour = SOCIAL_PLATFORM_SPECS[platform].rateLimitPerHour;
  const timestamps = (publishHistory.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxPerHour) {
    publishHistory.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  publishHistory.set(key, timestamps);
  return true;
}

export function isValidPublicHttpsUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isBlockedIpv6 =
      host.includes(':') &&
      (host === '::1' ||
        host === '::' ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        host.startsWith('fe80:') ||
        host.startsWith('::ffff:'));
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      isBlockedIpv6 ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost') ||
      host === 'metadata.google.internal'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function composePostText(post: StoredSocialPost): string {
  const base = post.content.trim();
  const tags = post.hashtags.length
    ? `\n\n${post.hashtags.map((h) => `#${h.replace(/^#/, '')}`).join(' ')}`
    : '';
  return `${base}${tags}`.trim();
}

export async function refreshSocialAccountToken(
  workspaceId: string,
  accountId: string,
  actor: string
): Promise<{ ok: true; expiresAt?: string } | { ok: false; error: string }> {
  const bundle = getSocialAccountDecryptedTokens(workspaceId, accountId);
  if (!bundle) return { ok: false, error: 'Social account not found in this workspace.' };
  if (!bundle.refreshToken) {
    return {
      ok: false,
      error: `${SOCIAL_PLATFORM_SPECS[bundle.account.platform].name} did not issue a refresh token. Reconnect via OAuth.`,
    };
  }
  const spec = SOCIAL_PLATFORM_SPECS[bundle.account.platform];
  const creds = getPlatformCredentials(bundle.account.platform);
  if (!creds.configured) {
    return { ok: false, error: `${spec.name} OAuth credentials are missing on the server.` };
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: bundle.refreshToken,
    });
    if (bundle.account.platform === 'x' || bundle.account.platform === 'pinterest') {
      if (creds.clientSecret) {
        headers.Authorization = `Basic ${Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64')}`;
      } else {
        body.set('client_id', creds.clientId);
      }
    } else {
      body.set('client_id', creds.clientId);
      body.set('client_secret', creds.clientSecret);
    }

    const resp = await fetch(spec.tokenUrl, { method: 'POST', headers, body: body.toString() });
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok || typeof data.access_token !== 'string') {
      const msg = typeof data.error_description === 'string' ? data.error_description : `HTTP ${resp.status}`;
      markSocialAccountError(workspaceId, accountId, 'expired', `Token refresh failed: ${msg}`);
      return { ok: false, error: `Token refresh failed: ${msg}` };
    }

    const updated = updateSocialAccountTokens({
      workspaceId,
      accountId,
      accessToken: data.access_token,
      refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
      expiresInSeconds: typeof data.expires_in === 'number' ? data.expires_in : undefined,
    });

    appendSocialLog({
      workspaceId,
      level: 'success',
      category: 'oauth',
      platform: bundle.account.platform,
      actor,
      message: `Refreshed OAuth access token for "${bundle.account.accountName}".`,
    });
    return { ok: true, expiresAt: updated?.tokenExpiresAt };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error refreshing token';
    return { ok: false, error: msg };
  }
}

export interface PublishAttemptResult {
  ok: boolean;
  post: StoredSocialPost | null;
  error?: string;
  errorType?: 'temporary' | 'permanent' | 'duplicate' | 'policy' | 'missing_auth';
  externalPostId?: string;
  externalPostUrl?: string;
}

export async function publishSocialPostNow(input: {
  workspaceId: string;
  postId: string;
  actor: string;
  isRetry?: boolean;
}): Promise<PublishAttemptResult> {
  const post = getSocialPost(input.workspaceId, input.postId);
  if (!post) return { ok: false, post: null, error: 'Post not found.', errorType: 'permanent' };

  const spec = SOCIAL_PLATFORM_SPECS[post.platform];

  if (post.status === 'cancelled' || post.status === 'paused') {
    return {
      ok: false,
      post,
      error: `Post is ${post.status}. Resume or reschedule before publishing.`,
      errorType: 'policy',
    };
  }

  // Mandatory explicit user approval gate
  if (post.requiresApproval && post.approvalStatus !== 'Approved') {
    appendSocialLog({
      workspaceId: input.workspaceId,
      level: 'warning',
      category: 'approval',
      platform: post.platform,
      postId: post.id,
      actor: input.actor,
      message: 'Blocked publish attempt: explicit user approval is required before publishing.',
    });
    return {
      ok: false,
      post,
      error: 'Explicit user approval is required before publishing this post.',
      errorType: 'policy',
    };
  }

  // Duplicate-post prevention
  const duplicate = findDuplicatePublishedOrActivePost(input.workspaceId, post.idempotencyKey, post.id);
  if (duplicate) {
    const updated = updateSocialPost(input.workspaceId, post.id, {
      status: 'failed',
      lastError: `Duplicate blocked: identical content was already published (post ${duplicate.id}).`,
      lastErrorType: 'duplicate',
      nextRetryAt: undefined,
    });
    appendSocialLog({
      workspaceId: input.workspaceId,
      level: 'warning',
      category: 'duplicate',
      platform: post.platform,
      postId: post.id,
      actor: input.actor,
      message: `Duplicate-post prevention blocked re-publishing identical content (matches ${duplicate.id}).`,
    });
    return {
      ok: false,
      post: updated,
      error: `Duplicate post blocked (matches already-published post ${duplicate.id}).`,
      errorType: 'duplicate',
    };
  }

  // Character limit validation
  const fullText = composePostText(post);
  if (fullText.length > spec.maxCharacters) {
    const updated = updateSocialPost(input.workspaceId, post.id, {
      status: 'failed',
      lastError: `Content exceeds ${spec.name} limit (${fullText.length}/${spec.maxCharacters} characters).`,
      lastErrorType: 'permanent',
      nextRetryAt: undefined,
    });
    return { ok: false, post: updated, error: updated?.lastError, errorType: 'permanent' };
  }

  // Verify real connected account + decrypted token
  if (!post.accountId) {
    const updated = updateSocialPost(input.workspaceId, post.id, {
      status: 'failed',
      lastError: `No connected ${spec.name} account selected. Connect an official OAuth account first.`,
      lastErrorType: 'missing_auth',
      nextRetryAt: undefined,
    });
    appendSocialLog({
      workspaceId: input.workspaceId,
      level: 'error',
      category: 'alert',
      platform: post.platform,
      postId: post.id,
      actor: input.actor,
      message: `Publishing alert: no authorized ${spec.name} account is attached.`,
    });
    return { ok: false, post: updated, error: updated?.lastError, errorType: 'missing_auth' };
  }

  const bundle = getSocialAccountDecryptedTokens(input.workspaceId, post.accountId);
  if (!bundle || !bundle.accessToken) {
    const updated = updateSocialPost(input.workspaceId, post.id, {
      status: 'failed',
      lastError: `Missing active OAuth token for ${spec.name}. Reconnect the account via official OAuth.`,
      lastErrorType: 'missing_auth',
      nextRetryAt: undefined,
    });
    appendSocialLog({
      workspaceId: input.workspaceId,
      level: 'error',
      category: 'alert',
      platform: post.platform,
      postId: post.id,
      actor: input.actor,
      message: `Publishing alert: OAuth access token unavailable for ${spec.name}.`,
    });
    return { ok: false, post: updated, error: updated?.lastError, errorType: 'missing_auth' };
  }

  // Auto-refresh expired token if refresh token exists
  let activeAccessToken = bundle.accessToken;
  if (
    bundle.account.tokenExpiresAt &&
    new Date(bundle.account.tokenExpiresAt).getTime() <= Date.now()
  ) {
    if (bundle.refreshToken) {
      const refreshed = await refreshSocialAccountToken(input.workspaceId, bundle.account.id, 'Scheduler');
      if (!refreshed.ok) {
        const updated = updateSocialPost(input.workspaceId, post.id, {
          status: 'failed',
          lastError: `Account token expired and refresh failed: ${refreshed.error}`,
          lastErrorType: 'missing_auth',
          nextRetryAt: undefined,
        });
        return { ok: false, post: updated, error: updated?.lastError, errorType: 'missing_auth' };
      }
      activeAccessToken = getSocialAccountDecryptedTokens(input.workspaceId, bundle.account.id)?.accessToken || '';
    } else {
      markSocialAccountError(input.workspaceId, bundle.account.id, 'expired', 'Access token expired.');
      const updated = updateSocialPost(input.workspaceId, post.id, {
        status: 'failed',
        lastError: `${spec.name} access token expired. Reconnect via OAuth.`,
        lastErrorType: 'missing_auth',
        nextRetryAt: undefined,
      });
      return { ok: false, post: updated, error: updated?.lastError, errorType: 'missing_auth' };
    }
  }

  // Rate limit protection
  if (!checkAndRecordRateLimit(input.workspaceId, post.platform)) {
    const retryAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const updated = updateSocialPost(input.workspaceId, post.id, {
      status: 'failed',
      retryCount: post.retryCount + 1,
      nextRetryAt: post.retryCount + 1 <= post.maxRetries ? retryAt : undefined,
      lastError: `Platform rate-limit guard hit (${spec.rateLimitPerHour}/hr). Scheduled retry.`,
      lastErrorType: 'temporary',
    });
    appendSocialLog({
      workspaceId: input.workspaceId,
      level: 'warning',
      category: 'retry',
      platform: post.platform,
      postId: post.id,
      actor: input.actor,
      message: `Rate limit guard delayed publishing on ${spec.name}; retry scheduled.`,
    });
    return { ok: false, post: updated, error: updated?.lastError, errorType: 'temporary' };
  }

  // Mark publishing (acts as lock against concurrent duplicate execution)
  updateSocialPost(input.workspaceId, post.id, { status: 'publishing', lastError: undefined });

  try {
    const result = await executeOfficialPlatformPublish({
      platform: post.platform,
      accessToken: activeAccessToken,
      accountId: bundle.account.accountId,
      pageOrChannelId: bundle.account.pageOrChannelId,
      boardId: post.boardId || bundle.account.boardId,
      text: fullText,
      title: post.title,
      mediaUrl: post.mediaUrl,
    });

    const published = updateSocialPost(input.workspaceId, post.id, {
      status: 'published',
      publishedAt: new Date().toISOString(),
      externalPostId: result.externalPostId,
      externalPostUrl: result.externalPostUrl,
      nextRetryAt: undefined,
      lastError: undefined,
      lastErrorType: undefined,
    });

    appendSocialLog({
      workspaceId: input.workspaceId,
      level: 'success',
      category: 'publish',
      platform: post.platform,
      postId: post.id,
      actor: input.actor,
      message: `Published to ${spec.name} via official API (ID: ${result.externalPostId}).`,
    });

    return {
      ok: true,
      post: published,
      externalPostId: result.externalPostId,
      externalPostUrl: result.externalPostUrl,
    };
  } catch (err) {
    const parsed = err as Error & { isTemporary?: boolean };
    const isTemporary = Boolean(parsed.isTemporary);
    const nextRetries = input.isRetry ? post.retryCount + 1 : post.retryCount + 1;
    const canRetry = isTemporary && nextRetries <= post.maxRetries;
    const backoffMinutes = Math.pow(2, Math.max(0, nextRetries - 1)) * 2; // 2m, 4m, 8m...
    const nextRetryAt = canRetry ? new Date(Date.now() + backoffMinutes * 60_000).toISOString() : undefined;

    const updated = updateSocialPost(input.workspaceId, post.id, {
      status: 'failed',
      retryCount: nextRetries,
      nextRetryAt,
      lastError: parsed.message.slice(0, 400),
      lastErrorType: isTemporary ? 'temporary' : 'permanent',
    });

    appendSocialLog({
      workspaceId: input.workspaceId,
      level: 'error',
      category: canRetry ? 'retry' : 'alert',
      platform: post.platform,
      postId: post.id,
      actor: input.actor,
      message: canRetry
        ? `Temporary ${spec.name} error (${parsed.message.slice(0, 180)}). Auto-retry ${nextRetries}/${post.maxRetries} scheduled.`
        : `Publishing failed on ${spec.name}: ${parsed.message.slice(0, 220)}`,
    });

    return {
      ok: false,
      post: updated,
      error: updated?.lastError,
      errorType: isTemporary ? 'temporary' : 'permanent',
    };
  }
}

async function executeOfficialPlatformPublish(input: {
  platform: SocialPlatformId;
  accessToken: string;
  accountId: string;
  pageOrChannelId?: string;
  boardId?: string;
  title?: string;
  text: string;
  mediaUrl?: string;
}): Promise<{ externalPostId: string; externalPostUrl?: string }> {
  const bearer = {
    Authorization: `Bearer ${input.accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const makeApiErr = (msg: string, status: number) => {
    const e = new Error(msg) as Error & { isTemporary?: boolean };
    e.isTemporary = status === 429 || status >= 500 || status === 408;
    return e;
  };

  if (input.platform === 'facebook_pages') {
    const pageId = input.pageOrChannelId || input.accountId;
    const body: Record<string, string> = { message: input.text };
    if (input.mediaUrl && isValidPublicHttpsUrl(input.mediaUrl)) {
      body.link = input.mediaUrl;
    }
    const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`, {
      method: 'POST',
      headers: bearer,
      body: JSON.stringify(body),
    });
    const data = (await resp.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!resp.ok || !data.id) {
      throw makeApiErr(data.error?.message || `Facebook API error (HTTP ${resp.status})`, resp.status);
    }
    return { externalPostId: data.id, externalPostUrl: `https://www.facebook.com/${data.id}` };
  }

  if (input.platform === 'instagram') {
    if (!isValidPublicHttpsUrl(input.mediaUrl)) {
      throw makeApiErr(
        'Instagram publishing requires a valid public HTTPS image URL (mediaUrl). Text-only posts are not supported by Instagram Graph API.',
        400
      );
    }
    const igUserId = input.pageOrChannelId || input.accountId;
    const createResp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: bearer,
        body: JSON.stringify({ image_url: input.mediaUrl, caption: input.text }),
      }
    );
    const createData = (await createResp.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!createResp.ok || !createData.id) {
      throw makeApiErr(createData.error?.message || `Instagram container error (HTTP ${createResp.status})`, createResp.status);
    }
    const pubResp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
      {
        method: 'POST',
        headers: bearer,
        body: JSON.stringify({ creation_id: createData.id }),
      }
    );
    const pubData = (await pubResp.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!pubResp.ok || !pubData.id) {
      throw makeApiErr(pubData.error?.message || `Instagram publish error (HTTP ${pubResp.status})`, pubResp.status);
    }
    return { externalPostId: pubData.id };
  }

  if (input.platform === 'youtube') {
    throw makeApiErr(
      'YouTube API publishing requires a resumable video file binary upload. Titles, descriptions, and tags are prepared here for creator upload.',
      400
    );
  }

  if (input.platform === 'linkedin') {
    const resp = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        ...bearer,
        'LinkedIn-Version': '202411',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        author: `urn:li:person:${input.accountId}`,
        commentary: input.text,
        visibility: 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      }),
    });
    const restLiId = resp.headers.get('x-restli-id');
    if (!resp.ok || !restLiId) {
      const errData = (await resp.json().catch(() => ({}))) as { message?: string };
      throw makeApiErr(errData.message || `LinkedIn API error (HTTP ${resp.status})`, resp.status);
    }
    return {
      externalPostId: restLiId,
      externalPostUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(restLiId)}`,
    };
  }

  if (input.platform === 'pinterest') {
    if (!input.boardId) {
      throw makeApiErr('Pinterest requires a target boardId before creating a Pin.', 400);
    }
    if (!isValidPublicHttpsUrl(input.mediaUrl)) {
      throw makeApiErr('Pinterest publishing requires a valid public HTTPS image URL.', 400);
    }
    const resp = await fetch('https://api.pinterest.com/v5/pins', {
      method: 'POST',
      headers: bearer,
      body: JSON.stringify({
        board_id: input.boardId,
        title: (input.title || input.text.slice(0, 90)).slice(0, 100),
        description: input.text.slice(0, 500),
        media_source: { source_type: 'image_url', url: input.mediaUrl },
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!resp.ok || !data.id) {
      throw makeApiErr(data.message || `Pinterest API error (HTTP ${resp.status})`, resp.status);
    }
    return { externalPostId: data.id, externalPostUrl: `https://www.pinterest.com/pin/${data.id}/` };
  }

  // X API v2
  const resp = await fetch('https://api.twitter.com/2/tweets', {
    method: 'POST',
    headers: bearer,
    body: JSON.stringify({ text: input.text.slice(0, 280) }),
  });
  const data = (await resp.json().catch(() => ({}))) as { data?: { id?: string }; detail?: string; title?: string };
  if (!resp.ok || !data.data?.id) {
    throw makeApiErr(data.detail || data.title || `X API error (HTTP ${resp.status})`, resp.status);
  }
  return { externalPostId: data.data.id, externalPostUrl: `https://x.com/i/web/status/${data.data.id}` };
}

export async function refreshLiveAnalyticsForAccount(
  workspaceId: string,
  accountId: string,
  actor: string
): Promise<{ ok: true; snapshot: StoredSocialAnalyticsSnapshot } | { ok: false; error: string }> {
  const bundle = getSocialAccountDecryptedTokens(workspaceId, accountId);
  if (!bundle || !bundle.accessToken) {
    return { ok: false, error: 'Account is not connected with an active OAuth token.' };
  }
  const { account, accessToken } = bundle;
  const headers = { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' };

  try {
    let followers: number | null = null;
    let postsCount: number | null = null;
    let viewsCount: number | null = null;
    let note = '';

    if (account.platform === 'youtube') {
      const resp = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${encodeURIComponent(account.accountId)}`,
        { headers }
      );
      const data = (await resp.json().catch(() => ({}))) as {
        items?: { statistics?: { subscriberCount?: string; videoCount?: string; viewCount?: string } }[];
      };
      if (!resp.ok || !data.items?.[0]?.statistics) {
        return { ok: false, error: `YouTube statistics returned HTTP ${resp.status}.` };
      }
      const s = data.items[0].statistics;
      followers = Number(s.subscriberCount ?? 0);
      postsCount = Number(s.videoCount ?? 0);
      viewsCount = Number(s.viewCount ?? 0);
    } else if (account.platform === 'x') {
      const resp = await fetch(
        'https://api.twitter.com/2/users/me?user.fields=public_metrics',
        { headers }
      );
      const data = (await resp.json().catch(() => ({}))) as {
        data?: { public_metrics?: { followers_count?: number; tweet_count?: number } };
      };
      if (!resp.ok || !data.data?.public_metrics) {
        return { ok: false, error: `X metrics returned HTTP ${resp.status} (paid tier may be required).` };
      }
      followers = data.data.public_metrics.followers_count ?? null;
      postsCount = data.data.public_metrics.tweet_count ?? null;
    } else if (account.platform === 'instagram') {
      const resp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(account.accountId)}?fields=followers_count,media_count`,
        { headers }
      );
      const data = (await resp.json().catch(() => ({}))) as {
        followers_count?: number;
        media_count?: number;
        error?: { message?: string };
      };
      if (!resp.ok) {
        return { ok: false, error: data.error?.message || `Instagram API returned HTTP ${resp.status}.` };
      }
      followers = data.followers_count ?? null;
      postsCount = data.media_count ?? null;
    } else if (account.platform === 'facebook_pages') {
      const resp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(account.accountId)}?fields=followers_count,fan_count`,
        { headers }
      );
      const data = (await resp.json().catch(() => ({}))) as {
        followers_count?: number;
        fan_count?: number;
        error?: { message?: string };
      };
      if (!resp.ok) {
        return { ok: false, error: data.error?.message || `Facebook API returned HTTP ${resp.status}.` };
      }
      followers = data.followers_count ?? data.fan_count ?? null;
    } else if (account.platform === 'pinterest') {
      const resp = await fetch('https://api.pinterest.com/v5/user_account', { headers });
      const data = (await resp.json().catch(() => ({}))) as {
        follower_count?: number;
        pin_count?: number;
      };
      if (!resp.ok) return { ok: false, error: `Pinterest API returned HTTP ${resp.status}.` };
      followers = data.follower_count ?? null;
      postsCount = data.pin_count ?? null;
    } else {
      note = 'LinkedIn member analytics requires Marketing Developer Platform permissions.';
    }

    const snapshot = saveSocialAnalyticsSnapshot({
      workspaceId,
      accountId: account.id,
      platform: account.platform,
      accountName: account.accountName,
      source: 'official_api',
      followers,
      postsCount,
      viewsCount,
      impressions: null,
      engagementCount: null,
      note: note || undefined,
    });

    appendSocialLog({
      workspaceId,
      level: 'info',
      category: 'analytics',
      platform: account.platform,
      actor,
      message: `Fetched official analytics snapshot for "${account.accountName}".`,
    });
    return { ok: true, snapshot };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Analytics fetch failed.' };
  }
}

// ---------------------------------------------------------------------------
// In-Process Scheduler Engine (honest Cloud Run scale-to-zero status)
// ---------------------------------------------------------------------------
const SCHEDULER_INTERVAL_MS = 30_000;
let schedulerRunning = false;
let schedulerTickInFlight = false;
let schedulerTimer: NodeJS.Timeout | null = null;
let lastTickAt: string | null = null;
let lastProcessedCount = 0;

export async function runDueSocialJobs(triggerSource: 'interval' | 'manual' = 'manual') {
  if (schedulerTickInFlight) {
    return { skipped: true, reason: 'Tick already in flight', processedPosts: 0, generatedFromRules: 0 };
  }
  schedulerTickInFlight = true;
  const now = Date.now();
  let processedPosts = 0;
  let generatedFromRules = 0;

  try {
    // 1. Materialize due recurring workflows as Pending Approval drafts (never auto-publish without approval!)
    const dueRules = listAllRecurringSocialRules().filter(
      (r) => !r.paused && new Date(r.nextRunAt).getTime() <= now
    );
    for (const rule of dueRules) {
      for (const platform of rule.platforms) {
        const result = createSocialPost({
          workspaceId: rule.workspaceId,
          platform,
          title: `${rule.name} — ${rule.topicPillar}`,
          content: rule.contentTemplate,
          hashtags: rule.hashtags,
          contentType: 'post',
          requiresApproval: true,
          recurringRuleId: rule.id,
          createdBy: `Workflow: ${rule.name}`,
        });
        if (result.post) {
          generatedFromRules += 1;
          appendSocialLog({
            workspaceId: rule.workspaceId,
            level: 'info',
            category: 'schedule',
            platform,
            postId: result.post.id,
            actor: 'Scheduler',
            message: `Recurring workflow "${rule.name}" created a draft awaiting explicit approval.`,
          });
        }
      }
      advanceRecurringSocialRule(rule.id);
    }

    // 2. Execute due approved scheduled posts & due retry-eligible failed posts
    const allPosts = listAllSocialPosts();
    const duePosts = allPosts.filter((p) => {
      if (p.status === 'scheduled') {
        if (p.requiresApproval && p.approvalStatus !== 'Approved') return false;
        return Boolean(p.scheduledAt && new Date(p.scheduledAt).getTime() <= now);
      }
      if (p.status === 'failed' && p.lastErrorType === 'temporary' && p.nextRetryAt) {
        if (p.requiresApproval && p.approvalStatus !== 'Approved') return false;
        return p.retryCount <= p.maxRetries && new Date(p.nextRetryAt).getTime() <= now;
      }
      return false;
    });

    for (const post of duePosts.slice(0, 10)) {
      await publishSocialPostNow({
        workspaceId: post.workspaceId,
        postId: post.id,
        actor: triggerSource === 'manual' ? 'Manual Scheduler Run' : 'In-Process Scheduler',
        isRetry: post.status === 'failed',
      });
      processedPosts += 1;
    }

    lastTickAt = new Date().toISOString();
    lastProcessedCount = processedPosts + generatedFromRules;
    return { skipped: false, processedPosts, generatedFromRules, ranAt: lastTickAt };
  } finally {
    schedulerTickInFlight = false;
  }
}

export function startSocialScheduler(): void {
  if (schedulerRunning) return;
  schedulerRunning = true;
  schedulerTimer = setInterval(() => {
    void runDueSocialJobs('interval');
  }, SCHEDULER_INTERVAL_MS);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

export function getSocialSchedulerStatus(workspaceId?: string) {
  const now = Date.now();
  const posts = listAllSocialPosts().filter((p) => !workspaceId || p.workspaceId === workspaceId);
  const dueScheduled = posts.filter(
    (p) =>
      p.status === 'scheduled' &&
      (!p.requiresApproval || p.approvalStatus === 'Approved') &&
      Boolean(p.scheduledAt && new Date(p.scheduledAt).getTime() <= now)
  ).length;
  const pendingRetries = posts.filter(
    (p) => p.status === 'failed' && p.lastErrorType === 'temporary' && Boolean(p.nextRetryAt)
  ).length;
  return {
    mode: 'in_process_interval' as const,
    isRunning: schedulerRunning,
    intervalSeconds: SCHEDULER_INTERVAL_MS / 1000,
    lastTickAt,
    lastProcessedCount,
    dueScheduledCount: dueScheduled,
    pendingRetryCount: pendingRetries,
    alwaysOnExternalCronAttached: false,
    note: 'In-process scheduler checks every 30s while the server is running. On scale-to-zero Cloud Run instances, attach a free external scheduler ping (e.g. Cloud Scheduler) for guaranteed off-hours delivery.',
  };
}
