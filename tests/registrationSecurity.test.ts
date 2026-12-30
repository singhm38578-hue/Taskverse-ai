import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  checkRegistrationRateLimit,
  clearRegistrationRateLimitsForTest,
  recordRegistrationAttempt,
} from '../server/securityCenter.ts';

let passed = 0;

function runTest(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

runTest('Allows up to 5 registration attempts per IP hash within window', () => {
  clearRegistrationRateLimitsForTest();
  const ip = 'iphash-alpha';
  for (let i = 1; i <= 5; i += 1) {
    const check = checkRegistrationRateLimit(ip);
    assert.equal(check.limited, false, `Attempt ${i} should not be limited`);
    const rec = recordRegistrationAttempt(ip);
    assert.equal(rec.attemptsInWindow, i);
  }
  const sixth = checkRegistrationRateLimit(ip);
  assert.equal(sixth.limited, true);
  assert.ok(sixth.retryAfterSeconds > 0 && sixth.retryAfterSeconds <= 15 * 60);
});

runTest('Isolates registration rate limits per IP hash', () => {
  clearRegistrationRateLimitsForTest();
  for (let i = 0; i < 5; i += 1) {
    recordRegistrationAttempt('iphash-blocked');
  }
  assert.equal(checkRegistrationRateLimit('iphash-blocked').limited, true);
  assert.equal(checkRegistrationRateLimit('iphash-other-user').limited, false);
  assert.equal(checkRegistrationRateLimit('iphash-other-user').attemptsInWindow, 0);
});

runTest('Clear helper resets buckets cleanly', () => {
  recordRegistrationAttempt('iphash-reset');
  clearRegistrationRateLimitsForTest();
  assert.equal(checkRegistrationRateLimit('iphash-reset').limited, false);
  assert.equal(checkRegistrationRateLimit('iphash-reset').attemptsInWindow, 0);
});

runTest('POST /api/auth/register enforces least-privilege Member role and ignores client role escalation', () => {
  const serverSource = fs.readFileSync('server.ts', 'utf8');
  const regStart = serverSource.indexOf("app.post('/api/auth/register'");
  const regEnd = serverSource.indexOf("app.post('/api/auth/login'");
  assert.ok(regStart !== -1 && regEnd > regStart, 'Register route block not found');
  const regBlock = serverSource.slice(regStart, regEnd);

  assert.match(regBlock, /checkRegistrationRateLimit\(ipHash\)/);
  assert.match(regBlock, /recordRegistrationAttempt\(ipHash\)/);
  assert.match(regBlock, /res\.status\(429\)/);
  assert.match(regBlock, /Retry-After/);
  assert.match(regBlock, /MAX_LOCAL_USERS/);
  assert.match(regBlock, /role:\s*'Member'/);
  assert.doesNotMatch(regBlock, /role:\s*'Owner'/);
  assert.doesNotMatch(regBlock, /req\.body\?\.role/);
  assert.doesNotMatch(regBlock, /req\.body\.role/);
});

runTest('Unmatched /api routes (including /api/workspaces) return JSON 404 before static/SPA fallback', () => {
  const serverSource = fs.readFileSync('server.ts', 'utf8');
  const api404Idx = serverSource.indexOf("app.use('/api',");
  const startServerIdx = serverSource.indexOf('async function startServer()');
  assert.ok(api404Idx !== -1 && startServerIdx > api404Idx, 'API 404 middleware must precede startServer fallback');
  const block = serverSource.slice(api404Idx, startServerIdx);
  assert.match(block, /res\.status\(404\)\.json\(/);
  assert.match(block, /API_NOT_FOUND/);
  assert.equal(serverSource.includes("app.get('/api/workspaces'"), false);
});

runTest('GET /api/health dynamically probes Firebase reachability and honestly reports email delivery status', () => {
  const serverSource = fs.readFileSync('server.ts', 'utf8');
  const healthStart = serverSource.indexOf("app.get('/api/health'");
  const healthEnd = serverSource.indexOf("app.get('/api/ai/status'");
  assert.ok(healthStart !== -1 && healthEnd > healthStart, 'Health route block not found');
  const healthBlock = serverSource.slice(healthStart, healthEnd);

  assert.match(healthBlock, /probeFirestoreHealth\(\)/);
  assert.match(healthBlock, /firebaseConnected:\s*fbHealth\.connected/);
  assert.match(healthBlock, /emailDeliveryConnected:\s*emailHealth\.connected/);
  assert.match(healthBlock, /emailDeliveryConfigured:\s*emailHealth\.configured/);
  assert.match(healthBlock, /emailDeliveryStatus:\s*emailHealth\.status/);
  assert.doesNotMatch(healthBlock, /firebaseConnected:\s*false/);
  assert.doesNotMatch(healthBlock, /emailDeliveryConnected:\s*true/);
});

runTest('Key protected routes enforce requireVerifiedAuth middleware', () => {
  const serverSource = fs.readFileSync('server.ts', 'utf8');
  for (const sig of [
    "app.get('/api/ai/metrics', requireVerifiedAuth",
    "app.get('/api/byok/status', requireVerifiedAuth",
    "app.get('/api/hub/state', requireVerifiedAuth",
    "app.post('/api/hub/workspaces', requireVerifiedAuth",
  ]) {
    assert.ok(serverSource.includes(sig), `Missing requireVerifiedAuth guard on: ${sig}`);
  }
});

runTest('index.html exposes valid Product Hunt SEO & OG metadata matching actual image asset', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /<title>TASKVERSE AI/);
  assert.match(html, /<meta\s+name="description"/);
  assert.match(html, /<link\s+rel="canonical"/);
  assert.match(html, /property="og:image"\s+content="https:\/\/taskverse-ai-365799447579\.asia-southeast1\.run\.app\/og-image\.jpg"/);
  assert.match(html, /property="og:image:width"\s+content="1376"/);
  assert.match(html, /property="og:image:height"\s+content="768"/);
  assert.match(html, /name="twitter:image"\s+content="https:\/\/taskverse-ai-365799447579\.asia-southeast1\.run\.app\/og-image\.jpg"/);
  assert.ok(fs.existsSync('public/og-image.jpg'), 'public/og-image.jpg missing');
});

console.log(`\nSummary: ${passed}/8 registration, routing, health & SEO regression checks passed.`);
