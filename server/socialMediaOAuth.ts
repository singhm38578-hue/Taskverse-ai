import crypto from 'node:crypto';
import {
  SOCIAL_PLATFORM_SPECS,
  appendSocialLog,
  getPlatformCredentials,
  upsertConnectedSocialAccount,
} from './socialMediaStore.ts';
import type { SocialPlatformId, SanitizedSocialAccount } from './socialMediaStore.ts';

export const SOCIAL_OAUTH_STATE_COOKIE = 'social_oauth_nonce';
const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 500;

interface PendingSocialOAuthState {
  nonceHash: string;
  workspaceId: string;
  platform: SocialPlatformId;
  userId: string;
  userName: string;
  codeVerifier?: string;
  expiresAt: number;
}

const g = globalThis as typeof globalThis & {
  __socialOAuthStates?: Map<string, PendingSocialOAuthState>;
};
const pendingStates = (g.__socialOAuthStates ??= new Map<string, PendingSocialOAuthState>());

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getSocialCallbackUrl(platform: SocialPlatformId): string {
  return `${getAppUrl()}/auth/callback/social/${platform}`;
}

export function getExpectedSocialOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedSocialRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedSocialOrigin();
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier, 'ascii').digest());
  return { verifier, challenge };
}

export function buildSocialOAuthAuthorizationUrl(input: {
  workspaceId: string;
  platform: SocialPlatformId;
  userId: string;
  userName: string;
}):
  | { ok: true; url: string; nonce: string; redirectUri: string }
  | { ok: false; error: string; missingEnvVars: string[]; redirectUri: string } {
  const spec = SOCIAL_PLATFORM_SPECS[input.platform];
  const creds = getPlatformCredentials(input.platform);
  const redirectUri = getSocialCallbackUrl(input.platform);

  if (!creds.configured) {
    return {
      ok: false,
      error: `${spec.name} OAuth credentials are not configured (${creds.missingEnvVars.join(', ')} missing in Settings > Secrets).`,
      missingEnvVars: creds.missingEnvVars,
      redirectUri,
    };
  }

  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const pkce = input.platform === 'x' ? createPkcePair() : null;

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    workspaceId: input.workspaceId,
    platform: input.platform,
    userId: input.userId,
    userName: input.userName,
    codeVerifier: pkce?.verifier,
    expiresAt: now + STATE_TTL_MS,
  });

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope:
      input.platform === 'pinterest'
        ? spec.scopes.join(',')
        : spec.scopes.join(' '),
    state,
  });

  if (input.platform === 'youtube') {
    params.set('access_type', 'offline');
    params.set('prompt', 'consent');
  }
  if (pkce) {
    params.set('code_challenge', pkce.challenge);
    params.set('code_challenge_method', 'S256');
  }

  return {
    ok: true,
    url: `${spec.authorizeUrl}?${params.toString()}`,
    nonce,
    redirectUri,
  };
}

export function consumeSocialOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedPlatform: SocialPlatformId
): PendingSocialOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use CSRF consumption
  if (entry.expiresAt <= Date.now()) return null;
  if (entry.platform !== expectedPlatform) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) return null;
  return entry;
}

export function renderSocialOAuthCallbackHtml(
  success: boolean,
  platform: SocialPlatformId,
  detail?: string
): string {
  const payload = success
    ? { type: 'SOCIAL_OAUTH_SUCCESS', platform }
    : {
        type: 'SOCIAL_OAUTH_ERROR',
        platform,
        error: detail || 'Authorization could not be completed.',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const heading = success
    ? `${SOCIAL_PLATFORM_SPECS[platform].shortName} connected`
    : `${SOCIAL_PLATFORM_SPECS[platform].shortName} connection failed`;
  const bodyText = success
    ? 'This window should close automatically and update your Social Media Command Center.'
    : 'You can close this window and review the error inside TASKVERSE AI.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${heading} - TASKVERSE AI</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;background:#0b0f19;color:#f1f5f9;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <h1 style="font-size:18px;margin:0 0 8px;">${heading}</h1>
    <p style="font-size:14px;color:#94a3b8;margin:0;">${bodyText}</p>
  </body>
</html>`;
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, timeoutMs = 15_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    const rawText = await resp.text();
    let json: Record<string, unknown> = {};
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      json = { raw: rawText.slice(0, 300) };
    }
    return { ok: resp.ok, status: resp.status, json };
  } finally {
    clearTimeout(timer);
  }
}

export async function exchangeSocialCodeAndConnect(input: {
  platform: SocialPlatformId;
  code: string;
  stateRecord: PendingSocialOAuthState;
}): Promise<SanitizedSocialAccount> {
  const { platform, code, stateRecord } = input;
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  const creds = getPlatformCredentials(platform);
  if (!creds.configured) {
    throw new Error(`${spec.name} OAuth credentials are not configured on the server.`);
  }

  const redirectUri = getSocialCallbackUrl(platform);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  });

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  };

  if (platform === 'pinterest' || platform === 'x') {
    if (creds.clientSecret) {
      const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`, 'utf8').toString('base64');
      headers.Authorization = `Basic ${basic}`;
    } else {
      body.set('client_id', creds.clientId);
    }
    if (stateRecord.codeVerifier) {
      body.set('code_verifier', stateRecord.codeVerifier);
    }
  } else {
    body.set('client_id', creds.clientId);
    body.set('client_secret', creds.clientSecret);
  }

  const tokenResp = await fetchJsonWithTimeout(spec.tokenUrl, {
    method: 'POST',
    headers,
    body: body.toString(),
  });

  const accessToken = typeof tokenResp.json.access_token === 'string' ? tokenResp.json.access_token : '';
  const refreshToken = typeof tokenResp.json.refresh_token === 'string' ? tokenResp.json.refresh_token : undefined;
  const expiresIn =
    typeof tokenResp.json.expires_in === 'number'
      ? tokenResp.json.expires_in
      : undefined;

  if (!tokenResp.ok || !accessToken) {
    const errMsg =
      typeof tokenResp.json.error_description === 'string'
        ? tokenResp.json.error_description
        : typeof tokenResp.json.error === 'string'
        ? tokenResp.json.error
        : `Token exchange failed (HTTP ${tokenResp.status})`;
    throw new Error(errMsg);
  }

  // Fetch verified account identity from official platform API (never fake identities!)
  const identity = await fetchVerifiedAccountIdentity(platform, accessToken);

  const saved = upsertConnectedSocialAccount({
    workspaceId: stateRecord.workspaceId,
    platform,
    accountId: identity.accountId,
    accountName: identity.accountName,
    accountHandle: identity.accountHandle,
    profileImageUrl: identity.profileImageUrl,
    pageOrChannelId: identity.pageOrChannelId,
    boardId: identity.boardId,
    permissions: identity.permissions.length > 0 ? identity.permissions : spec.scopes,
    accessToken,
    refreshToken,
    expiresInSeconds: expiresIn,
    connectedBy: stateRecord.userName || stateRecord.userId,
  });

  appendSocialLog({
    workspaceId: stateRecord.workspaceId,
    level: 'success',
    category: 'oauth',
    platform,
    actor: stateRecord.userName || 'Owner',
    message: `Connected verified ${spec.name} account "${saved.accountName}" (${saved.accountHandle}).`,
  });

  return saved;
}

async function fetchVerifiedAccountIdentity(
  platform: SocialPlatformId,
  accessToken: string
): Promise<{
  accountId: string;
  accountName: string;
  accountHandle: string;
  profileImageUrl?: string;
  pageOrChannelId?: string;
  boardId?: string;
  permissions: string[];
}> {
  const bearer = { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' };

  if (platform === 'facebook_pages') {
    const pages = await fetchJsonWithTimeout(
      'https://graph.facebook.com/v21.0/me/accounts?fields=id,name,picture{url},tasks',
      { method: 'GET', headers: bearer }
    );
    const list = Array.isArray(pages.json.data) ? (pages.json.data as Record<string, unknown>[]) : [];
    if (!pages.ok || list.length === 0) {
      throw new Error('No managed Facebook Pages returned by Meta Graph API.');
    }
    const page = list[0];
    return {
      accountId: String(page.id),
      accountName: String(page.name || 'Facebook Page'),
      accountHandle: `page:${String(page.id)}`,
      pageOrChannelId: String(page.id),
      permissions: Array.isArray(page.tasks) ? page.tasks.map(String) : SOCIAL_PLATFORM_SPECS.facebook_pages.scopes,
    };
  }

  if (platform === 'instagram') {
    const pages = await fetchJsonWithTimeout(
      'https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account{id,username,profile_picture_url}',
      { method: 'GET', headers: bearer }
    );
    const list = Array.isArray(pages.json.data) ? (pages.json.data as Record<string, unknown>[]) : [];
    const pageWithIg = list.find((p) => p.instagram_business_account && typeof p.instagram_business_account === 'object');
    if (!pages.ok || !pageWithIg) {
      throw new Error('No Instagram Business/Creator account linked to your Facebook Pages was found.');
    }
    const ig = pageWithIg.instagram_business_account as Record<string, unknown>;
    return {
      accountId: String(ig.id),
      accountName: String(ig.username || pageWithIg.name || 'Instagram Business'),
      accountHandle: ig.username ? `@${String(ig.username)}` : String(ig.id),
      profileImageUrl: typeof ig.profile_picture_url === 'string' ? ig.profile_picture_url : undefined,
      pageOrChannelId: String(ig.id),
      permissions: SOCIAL_PLATFORM_SPECS.instagram.scopes,
    };
  }

  if (platform === 'youtube') {
    const ch = await fetchJsonWithTimeout(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
      { method: 'GET', headers: bearer }
    );
    const items = Array.isArray(ch.json.items) ? (ch.json.items as Record<string, unknown>[]) : [];
    if (!ch.ok || items.length === 0) {
      throw new Error('No YouTube channel found on this authorized Google account.');
    }
    const snippet = (items[0].snippet || {}) as Record<string, unknown>;
    const thumbs = (snippet.thumbnails || {}) as Record<string, { url?: string }>;
    return {
      accountId: String(items[0].id),
      accountName: String(snippet.title || 'YouTube Channel'),
      accountHandle: String(snippet.customUrl || items[0].id),
      profileImageUrl: thumbs.default?.url,
      pageOrChannelId: String(items[0].id),
      permissions: SOCIAL_PLATFORM_SPECS.youtube.scopes,
    };
  }

  if (platform === 'linkedin') {
    const me = await fetchJsonWithTimeout('https://api.linkedin.com/v2/userinfo', {
      method: 'GET',
      headers: bearer,
    });
    if (!me.ok || !me.json.sub) {
      throw new Error('Failed to fetch LinkedIn profile identity via OpenID userinfo.');
    }
    return {
      accountId: String(me.json.sub),
      accountName: String(me.json.name || 'LinkedIn Member'),
      accountHandle: String(me.json.email || `urn:li:person:${String(me.json.sub)}`),
      profileImageUrl: typeof me.json.picture === 'string' ? me.json.picture : undefined,
      permissions: SOCIAL_PLATFORM_SPECS.linkedin.scopes,
    };
  }

  if (platform === 'pinterest') {
    const me = await fetchJsonWithTimeout('https://api.pinterest.com/v5/user_account', {
      method: 'GET',
      headers: bearer,
    });
    if (!me.ok || !me.json.username) {
      throw new Error('Failed to fetch Pinterest account profile.');
    }
    let boardId: string | undefined;
    const boards = await fetchJsonWithTimeout('https://api.pinterest.com/v5/boards?page_size=1', {
      method: 'GET',
      headers: bearer,
    });
    const bItems = Array.isArray(boards.json.items) ? (boards.json.items as Record<string, unknown>[]) : [];
    if (bItems.length > 0 && bItems[0].id) boardId = String(bItems[0].id);

    return {
      accountId: String(me.json.username),
      accountName: String(me.json.business_name || me.json.username),
      accountHandle: `@${String(me.json.username)}`,
      profileImageUrl: typeof me.json.profile_image === 'string' ? me.json.profile_image : undefined,
      boardId,
      permissions: SOCIAL_PLATFORM_SPECS.pinterest.scopes,
    };
  }

  // X API v2
  const me = await fetchJsonWithTimeout('https://api.twitter.com/2/users/me?user.fields=profile_image_url', {
    method: 'GET',
    headers: bearer,
  });
  const data = (me.json.data || {}) as Record<string, unknown>;
  if (!me.ok || !data.id) {
    throw new Error('Failed to fetch X user profile via /2/users/me.');
  }
  return {
    accountId: String(data.id),
    accountName: String(data.name || data.username || 'X Account'),
    accountHandle: data.username ? `@${String(data.username)}` : String(data.id),
    profileImageUrl: typeof data.profile_image_url === 'string' ? data.profile_image_url : undefined,
    permissions: SOCIAL_PLATFORM_SPECS.x.scopes,
  };
}
