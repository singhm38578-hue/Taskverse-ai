import assert from 'node:assert/strict';
import {
  formatPostExportText,
  parseSocialProfileUrl,
  zonedDateTimeToIso,
} from '../src/lib/socialProfileParser.ts';
import {
  buildSocialOAuthAuthorizationUrl,
  consumeSocialOAuthState,
  getSocialCallbackUrl,
  isAllowedSocialRequestOrigin,
} from '../server/socialMediaOAuth.ts';
import {
  createSocialPost,
  disconnectSocialAccount,
  getSocialPost,
  listWorkspaceSocialData,
  purgeWorkspaceSocialDataForTest,
  sanitizeLogMessage,
  updateSocialPost,
  upsertConnectedSocialAccount,
} from '../server/socialMediaStore.ts';
import {
  isValidPublicHttpsUrl,
  publishSocialPostNow,
} from '../server/socialMediaPublisher.ts';

const WS_A = 'test_social_ws_a_isolated';
const WS_B = 'test_social_ws_b_isolated';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const origAppUrl = process.env['APP_URL'];
const origXClientId = process.env['X_CLIENT_ID'];
const origXClientSecret = process.env['X_CLIENT_SECRET'];
const origYtClientId = process.env['YOUTUBE_CLIENT_ID'];
const origYtClientSecret = process.env['YOUTUBE_CLIENT_SECRET'];
const origFetch = globalThis.fetch;

async function main() {
  try {
    // 1. URL Detection & Security
    await test('parseSocialProfileUrl detects all 6 supported platforms with ownershipVerified=false', () => {
      const cases = [
        ['https://www.instagram.com/taskverse_ai/', 'instagram', '@taskverse_ai'],
        ['https://facebook.com/taskverseai', 'facebook_pages', 'taskverseai'],
        ['https://www.youtube.com/@taskverse', 'youtube', '@taskverse'],
        ['https://linkedin.com/in/rahul-sharma', 'linkedin', 'in/rahul-sharma'],
        ['https://in.pinterest.com/taskverse/', 'pinterest', '@taskverse'],
        ['https://x.com/taskverse_ai', 'x', '@taskverse_ai'],
      ] as const;

      for (const [url, expectedPlatform, expectedHandle] of cases) {
        const res = parseSocialProfileUrl(url);
        assert.equal(res.status, 'supported', `Expected supported for ${url}`);
        if (res.status === 'supported') {
          assert.equal(res.platform, expectedPlatform);
          assert.equal(res.handle, expectedHandle);
          assert.equal(res.ownershipVerified, false);
        }
      }
    });

    await test('parseSocialProfileUrl rejects unsafe schemes, credentials, local hosts, and spoofed domains', () => {
      assert.equal(parseSocialProfileUrl('javascript:alert(1)').status, 'invalid');
      assert.equal(parseSocialProfileUrl('data:text/html,<h1>x</h1>').status, 'invalid');
      assert.equal(parseSocialProfileUrl('https://user:pass@instagram.com/foo').status, 'invalid');
      assert.equal(parseSocialProfileUrl('http://localhost:3000/profile').status, 'invalid');
      assert.equal(parseSocialProfileUrl('http://127.0.0.1/admin').status, 'invalid');
      // Domain boundary defense: evil-instagram.com must NOT be treated as instagram
      const spoofed = parseSocialProfileUrl('https://evil-instagram.com/victim');
      assert.equal(spoofed.status, 'unsupported');
      // Known unsupported platforms
      const tiktok = parseSocialProfileUrl('https://www.tiktok.com/@creator');
      assert.equal(tiktok.status, 'unsupported');
      if (tiktok.status === 'unsupported') {
        assert.equal(tiktok.detectedName, 'TikTok');
      }
    });

    await test('isValidPublicHttpsUrl blocks SSRF targets and allows public HTTPS URLs', () => {
      assert.equal(isValidPublicHttpsUrl('https://cdn.example.com/image.png'), true);
      assert.equal(isValidPublicHttpsUrl('http://cdn.example.com/image.png'), false);
      assert.equal(isValidPublicHttpsUrl('https://localhost/a.png'), false);
      assert.equal(isValidPublicHttpsUrl('https://127.0.0.1/a.png'), false);
      assert.equal(isValidPublicHttpsUrl('https://169.254.169.254/latest/meta-data/'), false);
      assert.equal(isValidPublicHttpsUrl('https://metadata.google.internal/'), false);
      assert.equal(isValidPublicHttpsUrl('https://[::1]/a.png'), false);
      assert.equal(isValidPublicHttpsUrl('https://10.0.0.5/img.jpg'), false);
    });

    // 2. Timezone & Export Helpers
    await test('zonedDateTimeToIso converts Asia/Kolkata accurately to UTC ISO', () => {
      // 15:30 IST (+05:30) == 10:00 UTC
      const iso = zonedDateTimeToIso('2026-10-15', '15:30', 'Asia/Kolkata');
      assert.equal(iso, '2026-10-15T10:00:00.000Z');
      assert.equal(zonedDateTimeToIso('bad-date', '10:00', 'UTC'), null);
    });

    await test('formatPostExportText formats title, caption, hashtags, and media cleanly', () => {
      const text = formatPostExportText({
        title: 'Launch Day',
        content: 'We shipped!',
        hashtags: ['#launch', 'ai'],
        mediaUrl: 'https://example.com/pic.jpg',
      });
      assert.equal(text.includes('Launch Day'), true);
      assert.equal(text.includes('#launch #ai'), true);
      assert.equal(text.includes('Media: https://example.com/pic.jpg'), true);
    });

    // 3. OAuth State, PKCE, and Origin Validation
    await test('OAuth URL uses APP_URL callback, enforces PKCE for X, and consumes state single-use', () => {
      process.env['APP_URL'] = 'https://taskverse-test.example.com';
      process.env['X_CLIENT_ID'] = 'mock_x_client_id_only_for_test';
      process.env['X_CLIENT_SECRET'] = 'mock_x_secret_only_for_test';

      assert.equal(
        getSocialCallbackUrl('x'),
        'https://taskverse-test.example.com/auth/callback/social/x'
      );
      assert.equal(isAllowedSocialRequestOrigin('https://taskverse-test.example.com'), true);
      assert.equal(isAllowedSocialRequestOrigin('https://evil.example.com'), false);
      assert.equal(isAllowedSocialRequestOrigin(undefined), false);

      const built = buildSocialOAuthAuthorizationUrl({
        workspaceId: WS_A,
        platform: 'x',
        userId: 'u_test_1',
        userName: 'Test Owner',
      });
      assert.equal(built.ok, true);
      if (!built.ok) return;

      const parsedUrl = new URL(built.url);
      assert.equal(parsedUrl.searchParams.get('code_challenge_method'), 'S256');
      assert.ok(parsedUrl.searchParams.get('code_challenge'));
      const state = parsedUrl.searchParams.get('state') || '';

      // Wrong nonce rejected & consumes state
      assert.equal(consumeSocialOAuthState(state, 'wrong_nonce', 'x'), null);
      assert.equal(consumeSocialOAuthState(state, built.nonce, 'x'), null);

      // Fresh valid state: wrong platform rejected, valid flow succeeds once
      const built2 = buildSocialOAuthAuthorizationUrl({
        workspaceId: WS_A,
        platform: 'x',
        userId: 'u_test_1',
        userName: 'Test Owner',
      });
      assert.equal(built2.ok, true);
      if (!built2.ok) return;
      const state2 = new URL(built2.url).searchParams.get('state') || '';
      assert.equal(consumeSocialOAuthState(state2, built2.nonce, 'linkedin'), null);

      const built3 = buildSocialOAuthAuthorizationUrl({
        workspaceId: WS_A,
        platform: 'x',
        userId: 'u_test_1',
        userName: 'Test Owner',
      });
      assert.equal(built3.ok, true);
      if (!built3.ok) return;
      const state3 = new URL(built3.url).searchParams.get('state') || '';
      const record = consumeSocialOAuthState(state3, built3.nonce, 'x');
      assert.ok(record);
      assert.equal(record?.workspaceId, WS_A);
      assert.ok(record?.codeVerifier);
      // Replay blocked
      assert.equal(consumeSocialOAuthState(state3, built3.nonce, 'x'), null);
    });

    // 4. Token Protection & Sanitization
    await test('Token vault never leaks access/refresh tokens to client snapshots or logs', () => {
      const secretAccess = 'SUPER_SECRET_ACCESS_TOKEN_123456';
      const secretRefresh = 'SUPER_SECRET_REFRESH_TOKEN_987654';
      const saved = upsertConnectedSocialAccount({
        workspaceId: WS_A,
        platform: 'x',
        accountId: 'x_acc_1',
        accountName: 'Workspace A X',
        accountHandle: '@ws_a',
        permissions: ['tweet.read', 'tweet.write'],
        accessToken: secretAccess,
        refreshToken: secretRefresh,
        expiresInSeconds: 7200,
        connectedBy: 'Tester',
      });

      const serialized = JSON.stringify(saved);
      assert.equal(serialized.includes(secretAccess), false);
      assert.equal(serialized.includes(secretRefresh), false);
      assert.equal(saved.hasRefreshToken, true);

      const wsAData = listWorkspaceSocialData(WS_A);
      assert.equal(JSON.stringify(wsAData).includes(secretAccess), false);

      const sanitizedLog = sanitizeLogMessage(`Authorization: Bearer ${secretAccess} failed`);
      assert.equal(sanitizedLog.includes(secretAccess), false);
    });

    // 5. Workspace Isolation
    await test('Workspace B cannot view, modify, or disconnect Workspace A accounts or posts', () => {
      const wsAAccounts = listWorkspaceSocialData(WS_A).accounts;
      assert.equal(wsAAccounts.length, 1);
      const wsBAccounts = listWorkspaceSocialData(WS_B).accounts;
      assert.equal(wsBAccounts.length, 0);

      // Cannot disconnect WS_A account from WS_B
      assert.equal(disconnectSocialAccount(WS_B, wsAAccounts[0].id), false);
      assert.equal(listWorkspaceSocialData(WS_A).accounts.length, 1);

      // Post created in WS_A is invisible to WS_B
      const created = createSocialPost({
        workspaceId: WS_A,
        platform: 'x',
        accountId: wsAAccounts[0].id,
        content: 'Private WS A launch post',
        createdBy: 'Tester',
      });
      assert.ok(created.post);
      assert.equal(getSocialPost(WS_B, created.post!.id), null);
      assert.equal(listWorkspaceSocialData(WS_B).posts.length, 0);
    });

    // 6. Approval Gate, Publishing (MOCKED fetch), Retry Policy, Duplicate Guard
    await test('Approval gate blocks publishing until explicitly approved', async () => {
      const acc = listWorkspaceSocialData(WS_A).accounts[0];
      const post = createSocialPost({
        workspaceId: WS_A,
        platform: 'x',
        accountId: acc.id,
        content: 'Needs approval before sending',
        createdBy: 'Tester',
      }).post!;
      assert.equal(post.status, 'pending_approval');

      const blocked = await publishSocialPostNow({
        workspaceId: WS_A,
        postId: post.id,
        actor: 'Tester',
      });
      assert.equal(blocked.ok, false);
      assert.equal(blocked.errorType, 'policy');
    });

    await test('MOCKED API: X publish succeeds, duplicate post is blocked, 401 is NOT retried, 429 schedules retry', async () => {
      const acc = listWorkspaceSocialData(WS_A).accounts[0];

      // Success mock
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ data: { id: 'tweet_999' } }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const p1 = createSocialPost({
        workspaceId: WS_A,
        platform: 'x',
        accountId: acc.id,
        content: 'Mocked X publish success test',
        requiresApproval: false,
        createdBy: 'Tester',
      }).post!;

      const res1 = await publishSocialPostNow({ workspaceId: WS_A, postId: p1.id, actor: 'Tester' });
      assert.equal(res1.ok, true);
      assert.equal(res1.externalPostUrl, 'https://x.com/i/web/status/tweet_999');

      // Duplicate guard blocks saving identical content once published
      const dup = createSocialPost({
        workspaceId: WS_A,
        platform: 'x',
        accountId: acc.id,
        content: 'Mocked X publish success test',
        requiresApproval: false,
        createdBy: 'Tester',
      });
      assert.ok(dup.duplicateOf);
      assert.equal(dup.post, undefined);

      // Permanent 401 error: must NOT schedule retry
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ detail: 'Unauthorized token' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const p401 = createSocialPost({
        workspaceId: WS_A,
        platform: 'x',
        accountId: acc.id,
        content: 'Mocked 401 permanent failure test',
        requiresApproval: false,
        createdBy: 'Tester',
      }).post!;
      const r401 = await publishSocialPostNow({ workspaceId: WS_A, postId: p401.id, actor: 'Tester' });
      assert.equal(r401.ok, false);
      assert.equal(r401.errorType, 'permanent');
      assert.equal(r401.post?.nextRetryAt, undefined);

      // Temporary 429 error: must schedule retry with backoff
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ detail: 'Rate limit exceeded' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const p429 = createSocialPost({
        workspaceId: WS_A,
        platform: 'x',
        accountId: acc.id,
        content: 'Mocked 429 temporary rate limit test',
        requiresApproval: false,
        createdBy: 'Tester',
      }).post!;
      const r429 = await publishSocialPostNow({ workspaceId: WS_A, postId: p429.id, actor: 'Tester' });
      assert.equal(r429.ok, false);
      assert.equal(r429.errorType, 'temporary');
      assert.ok(r429.post?.nextRetryAt);

      // Reschedule & cancel
      const rescheduled = updateSocialPost(WS_A, p429.id, {
        scheduledAt: '2026-12-01T12:00:00.000Z',
        status: 'scheduled',
      });
      assert.equal(rescheduled?.status, 'scheduled');
      const cancelled = updateSocialPost(WS_A, p429.id, { status: 'cancelled', nextRetryAt: undefined });
      assert.equal(cancelled?.status, 'cancelled');
    });

    await test('YouTube direct publish honestly reports binary video upload requirement (no fake success)', async () => {
      process.env['YOUTUBE_CLIENT_ID'] = 'mock_yt_id';
      process.env['YOUTUBE_CLIENT_SECRET'] = 'mock_yt_secret';
      const ytAcc = upsertConnectedSocialAccount({
        workspaceId: WS_A,
        platform: 'youtube',
        accountId: 'yt_ch_1',
        accountName: 'Test YT Channel',
        accountHandle: '@testyt',
        permissions: ['https://www.googleapis.com/auth/youtube.readonly'],
        accessToken: 'mock_yt_access_token',
        expiresInSeconds: 3600,
        connectedBy: 'Tester',
      });

      const ytPost = createSocialPost({
        workspaceId: WS_A,
        platform: 'youtube',
        accountId: ytAcc.id,
        title: 'Demo Video SEO',
        content: 'Prepared description for creator upload',
        requiresApproval: false,
        createdBy: 'Tester',
      }).post!;

      const ytRes = await publishSocialPostNow({ workspaceId: WS_A, postId: ytPost.id, actor: 'Tester' });
      assert.equal(ytRes.ok, false);
      assert.equal(ytRes.errorType, 'permanent');
      assert.match(ytRes.error || '', /resumable video file binary upload/i);
    });

    console.log(`\nALL ${passed} SOCIAL AUTOMATION TESTS PASSED (mocked API calls; not live provider calls).`);
  } finally {
    globalThis.fetch = origFetch;
    if (origAppUrl === undefined) delete process.env['APP_URL']; else process.env['APP_URL'] = origAppUrl;
    if (origXClientId === undefined) delete process.env['X_CLIENT_ID']; else process.env['X_CLIENT_ID'] = origXClientId;
    if (origXClientSecret === undefined) delete process.env['X_CLIENT_SECRET']; else process.env['X_CLIENT_SECRET'] = origXClientSecret;
    if (origYtClientId === undefined) delete process.env['YOUTUBE_CLIENT_ID']; else process.env['YOUTUBE_CLIENT_ID'] = origYtClientId;
    if (origYtClientSecret === undefined) delete process.env['YOUTUBE_CLIENT_SECRET']; else process.env['YOUTUBE_CLIENT_SECRET'] = origYtClientSecret;
    purgeWorkspaceSocialDataForTest(WS_A);
    purgeWorkspaceSocialDataForTest(WS_B);
  }
}

void main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
