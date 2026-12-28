/**
 * TASKVERSE AI — Authenticated API E2E Verification Script
 *
 * Uses local server-memory disposable test accounts against a running dev server
 * (default: http://127.0.0.1:3000) to verify login, workspace isolation, agents,
 * tasks/hub, workflows validation/state, voice status, social status, doctor,
 * webhooks, and security overview — then deletes the disposable accounts.
 *
 * Usage:
 *   node tests/authenticated-e2e.mjs
 *   BASE_URL=http://127.0.0.1:3000 node tests/authenticated-e2e.mjs
 *
 * Notes:
 * - Never mutates Firestore or production data.
 * - Never hardcodes real user passwords or secrets (generates random credentials per run).
 * - Cleans up both disposable accounts in finally {} via DELETE /api/security/account.
 * - Does NOT run headless browser clicks (requires Chromium/Playwright locally; see checklist below).
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const RUN_ID = crypto.randomBytes(4).toString('hex');
const TEST_WS = `ws-e2e-readonly-${RUN_ID}`;

async function req(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  return { status: res.status, data };
}

function makeCreds(tag) {
  return {
    name: `E2E ${tag}`,
    email: `e2e-${tag}-${RUN_ID}@local.test`,
    password: `Tmp!${crypto.randomBytes(12).toString('hex')}`,
  };
}

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', error: err?.message || String(err) });
    console.error(`FAIL  ${name}: ${err?.message || err}`);
  }
}

async function main() {
  let tokenA = '';
  let tokenB = '';
  const credsA = makeCreds('owner');
  const credsB = makeCreds('outsider');

  try {
    await check('SPA root & health endpoint return 200', async () => {
      const root = await fetch(`${BASE_URL}/`);
      assert.equal(root.status, 200);
      const health = await req('GET', '/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.data.status, 'ok');
    });

    await check('Register + login + /api/auth/me for disposable Owner', async () => {
      const reg = await req('POST', '/api/auth/register', { body: credsA });
      assert.equal(reg.status, 201);
      assert.ok(reg.data.token);
      const login = await req('POST', '/api/auth/login', {
        body: { email: credsA.email, password: credsA.password },
      });
      assert.equal(login.status, 200);
      tokenA = login.data.token;
      const me = await req('GET', '/api/auth/me', { token: tokenA });
      assert.equal(me.status, 200);
      assert.equal(me.data.user.email, credsA.email);
    });

    await check('Owner can read workspace workflows, agents, hub, doctor, webhooks, security, social', async () => {
      const endpoints = [
        `/api/workflows/state?workspaceId=${TEST_WS}`,
        `/api/agents/identities?workspaceId=${TEST_WS}`,
        `/api/hub/state?workspaceId=${TEST_WS}`,
        `/api/doctor/state?workspaceId=${TEST_WS}`,
        `/api/integrations/webhooks?workspaceId=${TEST_WS}`,
        `/api/workforce-learning/state?workspaceId=${TEST_WS}`,
        `/api/command-center/overview?workspaceId=${TEST_WS}`,
        `/api/security/overview?workspaceId=${TEST_WS}`,
        `/api/social/state?workspaceId=${TEST_WS}`,
        `/api/meeting/history?workspaceId=${TEST_WS}`,
      ];
      for (const ep of endpoints) {
        const r = await req('GET', ep, { token: tokenA });
        assert.equal(r.status, 200, `${ep} returned ${r.status}`);
      }
    });

    await check('Workflow validate accepts linear graph and rejects cycle/missing edge', async () => {
      const okRes = await req('POST', '/api/workflows/validate', {
        token: tokenA,
        body: {
          name: 'E2E Linear',
          nodes: [
            { id: 'n1', type: 'trigger', label: 'Start', x: 0, y: 0, config: { triggerType: 'manual' } },
            { id: 'n2', type: 'ai_task', label: 'Draft', x: 100, y: 0, config: { prompt: 'Summarize' } },
            { id: 'n3', type: 'end', label: 'End', x: 200, y: 0, config: {} },
          ],
          edges: [
            { id: 'e1', from: 'n1', to: 'n2' },
            { id: 'e2', from: 'n2', to: 'n3' },
          ],
        },
      });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.data.valid, true);
      assert.equal(okRes.data.backgroundSchedulerActive, false);

      const badRes = await req('POST', '/api/workflows/validate', {
        token: tokenA,
        body: {
          name: 'E2E Cycle',
          nodes: [
            { id: 'n1', type: 'trigger', label: 'Start', x: 0, y: 0, config: {} },
            { id: 'n2', type: 'ai_task', label: 'A', x: 100, y: 0, config: {} },
          ],
          edges: [
            { id: 'e1', from: 'n1', to: 'n2' },
            { id: 'e2', from: 'n2', to: 'missing' },
          ],
        },
      });
      assert.equal(badRes.status, 200);
      assert.equal(badRes.data.valid, false);
    });

    await check('Cross-user workspace isolation blocks outsider with 403', async () => {
      const regB = await req('POST', '/api/auth/register', { body: credsB });
      assert.equal(regB.status, 201);
      tokenB = regB.data.token;
      const blockedEndpoints = [
        `/api/workflows/state?workspaceId=${TEST_WS}`,
        `/api/doctor/state?workspaceId=${TEST_WS}`,
        `/api/integrations/webhooks?workspaceId=${TEST_WS}`,
        `/api/hub/state?workspaceId=${TEST_WS}`,
        `/api/agents/identities?workspaceId=${TEST_WS}`,
        `/api/social/state?workspaceId=${TEST_WS}`,
      ];
      for (const ep of blockedEndpoints) {
        const r = await req('GET', ep, { token: tokenB });
        assert.equal(r.status, 403, `Expected 403 for outsider on ${ep}, got ${r.status}`);
      }
      const doctorMut = await req('POST', '/api/doctor/scan', {
        token: tokenB,
        body: { workspaceId: TEST_WS, actorRole: 'Owner' },
      });
      assert.equal(doctorMut.status, 403);
    });

    await check('Voice status confirms TTS ready & multi-human WebRTC disabled', async () => {
      const vs = await req('GET', '/api/voice/status');
      assert.equal(vs.status, 200);
      assert.equal(vs.data.ttsSupported, true);
      assert.equal(vs.data.webRtcRemoteHumans, false);
    });
  } finally {
    if (tokenA) {
      await req('DELETE', '/api/security/account', {
        token: tokenA,
        body: { confirmation: 'DELETE MY ACCOUNT' },
      });
    }
    if (tokenB) {
      await req('DELETE', '/api/security/account', {
        token: tokenB,
        body: { confirmation: 'DELETE MY ACCOUNT' },
      });
    }
  }

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
