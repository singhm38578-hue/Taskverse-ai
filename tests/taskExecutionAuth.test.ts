/**
 * TASKVERSE AI — Security Fix #2 Regression Tests
 *
 * Verifies POST /api/execution/run-task authorization & private memory isolation
 * across demo_simulated and live modes.
 *
 * Run with: npx tsx tests/taskExecutionAuth.test.ts
 */

import assert from 'node:assert/strict';
import {
  addVerifiedWorkspaceMember,
  bindWorkspaceOwner,
  setLocalWorkspaceMembershipResolver,
  type LocalWorkspaceMembershipStatus,
  type VerifiedCaller,
} from '../server/authMiddleware.ts';
import {
  checkFirestoreAgentWorkspace,
  resolveExecutionAuthorizationAndContext,
} from '../server/taskExecutionAuth.ts';
import { executeAgentTask } from '../server/aiEngine.ts';

function makeCaller(uid: string, authSource: 'local_session' | 'firebase_auth' = 'local_session'): VerifiedCaller {
  return {
    uid,
    email: `${uid}@test.local`,
    emailVerified: true,
    name: uid,
    role: 'Member',
    authSource,
    rawToken: `tok-${uid}`,
  };
}

function makeMemorySpies() {
  const memoryCalls: Array<{ ws: string; ag: string }> = [];
  const learningCalls: Array<{ ws: string; ag: string }> = [];
  const fixtures = new Map<string, { memory: string; learning: string }>([
    ['ws-a:ag-a', { memory: 'SECRET_MEM_ALPHA', learning: 'SECRET_LEARN_ALPHA' }],
    ['ws-b:ag-b', { memory: 'SECRET_MEM_BETA', learning: 'SECRET_LEARN_BETA' }],
  ]);

  return {
    memoryCalls,
    learningCalls,
    readAgentMemory: (ws: string, ag: string) => {
      memoryCalls.push({ ws, ag });
      return fixtures.get(`${ws}:${ag}`)?.memory || '';
    },
    readLearningContext: (ws: string, ag: string) => {
      learningCalls.push({ ws, ag });
      return fixtures.get(`${ws}:${ag}`)?.learning || '';
    },
  };
}

function mockFetch(handler: (url: string) => { status: number; body?: unknown } | 'throw'): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const result = handler(url);
    if (result === 'throw') throw new Error('Simulated network outage');
    return new Response(JSON.stringify(result.body ?? {}), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
}

async function runTests() {
  const results: Array<{ name: string; status: 'PASS' | 'FAIL'; error?: string }> = [];
  const check = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      results.push({ name, status: 'PASS' });
      console.log(`PASS  ${name}`);
    } catch (err) {
      results.push({ name, status: 'FAIL', error: err instanceof Error ? err.message : String(err) });
      console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : err}`);
    }
  };

  // Seed persisted hub status mock
  const persisted = new Map<string, LocalWorkspaceMembershipStatus>([
    ['ws-a:owner-a', 'owner'],
    ['ws-a:member-a', 'member'],
    ['ws-a:revoked-a', 'inactive'],
    ['ws-b:owner-b', 'owner'],
  ]);
  setLocalWorkspaceMembershipResolver((ws, uid) => persisted.get(`${ws}:${uid}`) ?? 'none');

  // Bind trusted ownership in memory
  bindWorkspaceOwner('ws-a', 'owner-a');
  addVerifiedWorkspaceMember('ws-a', 'member-a');
  bindWorkspaceOwner('ws-b', 'owner-b');

  // 1. Authorized workspace owner executing demo mode
  await check('authorized owner executing demo_simulated succeeds without reading/exposing private memory', async () => {
    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'demo_simulated',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('owner-a'),
      verifyMembership: async (ws, c) => ({ allowed: ws === 'ws-a' && c.uid === 'owner-a' }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.privateContextLoaded, false);
    assert.equal(res.agentMemoryContext, undefined);
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);

    const out = await executeAgentTask({
      taskId: 't-demo-1',
      requestId: 'r-demo-1',
      userId: res.userId,
      workspaceId: res.workspaceId,
      taskTitle: 'Demo Outline',
      taskDescription: 'Draft a launch summary.',
      agentName: 'Alpha Agent',
      agentRole: 'Strategist',
      agentInstructions: 'Be concise.',
      agentCapabilities: ['Analysis'],
      agentMemoryContext: res.agentMemoryContext,
      dependencyOutputs: [],
      mode: 'demo_simulated',
    });
    assert.equal(out.isSimulated, true);
    assert.equal(out.outputText.includes('SECRET_MEM'), false);
    assert.equal(out.outputText.includes('SECRET_LEARN'), false);
  });

  // 2. Authorized active member executing demo mode
  await check('authorized active member executing demo_simulated succeeds safely', async () => {
    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'demo_simulated',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('member-a'),
      verifyMembership: async (ws, c) => ({ allowed: ws === 'ws-a' && c.uid === 'member-a' }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, true);
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  // 3. Unauthenticated demo request: preview works, zero private memory reads
  await check('unauthenticated demo_simulated request runs safe preview with zero private memory reads', async () => {
    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'demo_simulated',
      rawWorkspaceId: 'ws-b',
      rawAgentId: 'ag-b',
      hasAuthHeader: false,
      authenticate: async () => null,
      verifyMembership: async () => ({ allowed: false, code: 'WORKSPACE_FORBIDDEN' }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.userId, 'demo-simulated');
    assert.equal(res.workspaceId, 'demo-preview');
    assert.equal(res.agentMemoryContext, undefined);
    assert.equal(res.privateContextLoaded, false);
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  // 4. User from workspace A attempting workspace B memory access (demo & live)
  await check('workspace A user denied workspace B in both demo_simulated and live modes with zero reads', async () => {
    for (const mode of ['demo_simulated', 'live'] as const) {
      const spies = makeMemorySpies();
      const res = await resolveExecutionAuthorizationAndContext({
        mode,
        rawWorkspaceId: 'ws-b',
        rawAgentId: 'ag-b',
        hasAuthHeader: true,
        authenticate: async () => makeCaller('member-a'),
        verifyMembership: async (ws, c) =>
          ws === 'ws-a' && c.uid === 'member-a'
            ? { allowed: true }
            : { allowed: false, code: 'WORKSPACE_FORBIDDEN', reason: 'Not a member.' },
        readAgentMemory: spies.readAgentMemory,
        readLearningContext: spies.readLearningContext,
      });
      assert.equal(res.ok, false);
      if (res.ok) continue;
      assert.equal(res.status, 403);
      assert.equal(res.code, 'WORKSPACE_FORBIDDEN');
      assert.equal(res.error.includes('SECRET_'), false);
      assert.equal(spies.memoryCalls.length, 0);
      assert.equal(spies.learningCalls.length, 0);
    }
  });

  // 5. Agent ID belonging to a different workspace (Firestore check + resolver mismatch)
  await check('mismatched agentId belonging to another workspace is rejected with zero memory reads', async () => {
    const fbCaller = makeCaller('uid-a', 'firebase_auth');
    const mismatchFetch = mockFetch(() => ({
      status: 200,
      body: { fields: { workspaceId: { stringValue: 'ws-b' } } },
    }));
    const agentStatus = await checkFirestoreAgentWorkspace('ws-a', 'ag-b', fbCaller, mismatchFetch);
    assert.equal(agentStatus, 'mismatch');

    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'live',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'ag-b',
      hasAuthHeader: true,
      authenticate: async () => fbCaller,
      verifyMembership: async () => ({ allowed: true }),
      checkAgentAccess: async (ws, ag, c) => checkFirestoreAgentWorkspace(ws, ag, c, mismatchFetch),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 403);
    assert.equal(res.code, 'AGENT_WORKSPACE_MISMATCH');
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  // 6. Unknown / missing / malformed workspace or agent IDs rejected
  await check('missing, malformed, and unknown workspace/agent IDs fail closed', async () => {
    const spies = makeMemorySpies();
    const missingWs = await resolveExecutionAuthorizationAndContext({
      mode: 'live',
      rawWorkspaceId: '',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('owner-a'),
      verifyMembership: async () => ({ allowed: true }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(missingWs.ok, false);
    if (!missingWs.ok) assert.equal(missingWs.code, 'INVALID_WORKSPACE_ID');

    const badAgent = await resolveExecutionAuthorizationAndContext({
      mode: 'live',
      rawWorkspaceId: 'ws-a',
      rawAgentId: '../secret',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('owner-a'),
      verifyMembership: async () => ({ allowed: true }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(badAgent.ok, false);
    if (!badAgent.ok) assert.equal(badAgent.code, 'INVALID_AGENT_ID');

    const unknownWs = await resolveExecutionAuthorizationAndContext({
      mode: 'demo_simulated',
      rawWorkspaceId: 'ws-does-not-exist',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('owner-a'),
      verifyMembership: async () => ({ allowed: false, code: 'WORKSPACE_NOT_FOUND', reason: 'Not found.' }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(unknownWs.ok, false);
    if (!unknownWs.ok) {
      assert.equal(unknownWs.status, 403);
      assert.equal(unknownWs.code, 'WORKSPACE_NOT_FOUND');
    }
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  // 7. Inactive / revoked membership denied
  await check('inactive/revoked membership is denied with zero memory reads', async () => {
    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'demo_simulated',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('revoked-a'),
      verifyMembership: async () => ({ allowed: false, code: 'MEMBERSHIP_INACTIVE', reason: 'Inactive.' }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.equal(res.status, 403);
    assert.equal(res.code, 'MEMBERSHIP_INACTIVE');
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  // 8. Authorization resolver / Firestore unavailable fails closed (503)
  await check('unavailable authorization resolver and Firestore agent check fail closed with 503', async () => {
    const spies = makeMemorySpies();
    const res1 = await resolveExecutionAuthorizationAndContext({
      mode: 'demo_simulated',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('owner-a'),
      verifyMembership: async () => ({ allowed: false, code: 'AUTHZ_UNAVAILABLE', reason: 'Outage.' }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res1.ok, false);
    if (!res1.ok) {
      assert.equal(res1.status, 503);
      assert.equal(res1.code, 'AUTHZ_UNAVAILABLE');
    }

    const fbCaller = makeCaller('uid-a', 'firebase_auth');
    const outageFetch = mockFetch(() => 'throw');
    const res2 = await resolveExecutionAuthorizationAndContext({
      mode: 'live',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => fbCaller,
      verifyMembership: async () => ({ allowed: true }),
      checkAgentAccess: async (ws, ag, c) => checkFirestoreAgentWorkspace(ws, ag, c, outageFetch),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res2.ok, false);
    if (!res2.ok) {
      assert.equal(res2.status, 503);
      assert.equal(res2.code, 'AUTHZ_UNAVAILABLE');
    }
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  // 9. Authorized live execution loads ONLY scoped (workspaceId, agentId) private context
  await check('authorized live execution loads strictly scoped memory and learning context', async () => {
    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'live',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'ag-a',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('owner-a'),
      verifyMembership: async (ws, c) => ({ allowed: ws === 'ws-a' && c.uid === 'owner-a' }),
      checkAgentAccess: async () => 'ok',
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.privateContextLoaded, true);
    assert.ok(res.agentMemoryContext?.includes('SECRET_MEM_ALPHA'));
    assert.ok(res.agentMemoryContext?.includes('SECRET_LEARN_ALPHA'));
    assert.equal(res.agentMemoryContext?.includes('BETA'), false);
    assert.deepEqual(spies.memoryCalls, [{ ws: 'ws-a', ag: 'ag-a' }]);
    assert.deepEqual(spies.learningCalls, [{ ws: 'ws-a', ag: 'ag-a' }]);
  });

  // 10. Private marketplace agent forbidden
  await check('private agent forbidden check blocks execution with zero memory reads', async () => {
    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'live',
      rawWorkspaceId: 'ws-a',
      rawAgentId: 'mkt-private-b',
      hasAuthHeader: true,
      authenticate: async () => makeCaller('owner-a'),
      verifyMembership: async () => ({ allowed: true }),
      checkAgentAccess: async () => 'forbidden',
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 403);
      assert.equal(res.code, 'PRIVATE_AGENT_FORBIDDEN');
    }
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  // 11. Invalid auth token on demo_simulated fails closed with 401 and zero reads
  await check('invalid Authorization header on demo_simulated returns 401 with zero reads', async () => {
    const spies = makeMemorySpies();
    const res = await resolveExecutionAuthorizationAndContext({
      mode: 'demo_simulated',
      rawWorkspaceId: 'ws-b',
      rawAgentId: 'ag-b',
      hasAuthHeader: true,
      authenticate: async () => null,
      verifyMembership: async () => ({ allowed: true }),
      readAgentMemory: spies.readAgentMemory,
      readLearningContext: spies.readLearningContext,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 401);
      assert.equal(res.code, 'AUTH_INVALID');
    }
    assert.equal(spies.memoryCalls.length, 0);
    assert.equal(spies.learningCalls.length, 0);
  });

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  assert.equal(failed.length, 0, `${failed.length} task execution auth test(s) failed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
