/**
 * TASKVERSE AI — Authorization & Workspace Ownership Regression Tests
 *
 * Run with: npx tsx tests/authMiddleware.test.ts
 *
 * Verifies:
 *  - Valid owner & valid member access (local_session and firebase_auth)
 *  - Non-member denial (WORKSPACE_FORBIDDEN)
 *  - Arbitrary unknown workspace ID denial (WORKSPACE_NOT_FOUND) — no first-caller claim
 *  - Existing Firestore workspace after cold start (owner/member allowed; local_session attacker denied)
 *  - Unavailable Firestore verification & throwing local resolver (AUTHZ_UNAVAILABLE fail-closed)
 *  - Inactive/revoked membership denial & cache revocation (MEMBERSHIP_INACTIVE)
 *  - Server restart / empty in-memory map recovery via persisted local membership resolver
 *  - Deterministic starter workspace isolation (ws-studio-north-<shortUidTag>)
 *  - Ownership conflict protection (WORKSPACE_OWNER_CONFLICT)
 */

import assert from 'node:assert/strict';
import {
  addVerifiedWorkspaceMember,
  bindWorkspaceOwner,
  computeShortUidTag,
  setLocalWorkspaceMembershipResolver,
  verifyWorkspaceMembership,
  type LocalWorkspaceMembershipStatus,
  type VerifiedCaller,
} from '../server/authMiddleware.ts';

function makeLocalCaller(uid: string): VerifiedCaller {
  return {
    uid,
    email: `${uid}@local.test`,
    emailVerified: true,
    name: uid,
    role: 'Owner',
    authSource: 'local_session',
    rawToken: `tok-${uid}`,
  };
}

function makeFirebaseCaller(uid: string): VerifiedCaller {
  return {
    uid,
    email: `${uid}@cloud.test`,
    emailVerified: true,
    name: uid,
    role: 'Member',
    authSource: 'firebase_auth',
    rawToken: `fb-${uid}`,
  };
}

function mockFetch(
  handler: (url: string) => { status: number; body?: unknown } | 'throw'
): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const result = handler(url);
    if (result === 'throw') throw new Error('Simulated network failure');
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

  // Simulated persisted local store (mimics collaborationHub.ts after server restart)
  const persisted = new Map<string, LocalWorkspaceMembershipStatus>();
  setLocalWorkspaceMembershipResolver((wsId, uid) => persisted.get(`${wsId}:${uid}`) ?? 'none');

  // 1. Arbitrary unknown workspace IDs cannot be claimed by first local_session caller
  await check('local_session: arbitrary unknown workspace ID fails closed (no first-caller claim)', async () => {
    const attacker = makeLocalCaller('usr_attacker_1');
    for (const targetId of ['ws-unknown-1', 'ws-northstar', 'ws-studio-north', 'ws-real-firestore-99']) {
      const res = await verifyWorkspaceMembership(targetId, attacker);
      assert.equal(res.allowed, false, `Expected denial for ${targetId}`);
      assert.equal(res.code, 'WORKSPACE_NOT_FOUND', `Expected WORKSPACE_NOT_FOUND for ${targetId}`);
    }
    // Crafting a non-starter ID with caller's own UID tag is also rejected for local_session
    const crafted = `ws-victim-${computeShortUidTag(attacker.uid)}`;
    const craftedRes = await verifyWorkspaceMembership(crafted, attacker);
    assert.equal(craftedRes.allowed, false);
    assert.equal(craftedRes.code, 'WORKSPACE_NOT_FOUND');
  });

  // 2. Valid owner & valid member via trusted in-memory binding; non-member blocked
  await check('local_session: valid bound owner & member allowed; non-member denied', async () => {
    const wsId = 'ws-hub-bound-1';
    const owner = makeLocalCaller('usr_owner_1');
    const member = makeLocalCaller('usr_member_1');
    const outsider = makeLocalCaller('usr_outsider_1');

    assert.equal(bindWorkspaceOwner(wsId, owner.uid), true);
    addVerifiedWorkspaceMember(wsId, member.uid);

    assert.equal((await verifyWorkspaceMembership(wsId, owner)).allowed, true);
    assert.equal((await verifyWorkspaceMembership(wsId, member)).allowed, true);

    const denied = await verifyWorkspaceMembership(wsId, outsider);
    assert.equal(denied.allowed, false);
    assert.equal(denied.code, 'WORKSPACE_FORBIDDEN');
  });

  // 3. Server restart / empty in-memory map: persisted owner & member recover; outsider & unknown denied
  await check('local_session: cold-start recovery via persisted Hub store allows owner/member and blocks outsider', async () => {
    const wsId = 'ws-hub-persisted-after-restart';
    const owner = makeLocalCaller('usr_owner_2');
    const member = makeLocalCaller('usr_member_2');
    const outsider = makeLocalCaller('usr_outsider_2');

    // Only present in persisted store — in-memory maps have NO entry for wsId
    persisted.set(`${wsId}:${owner.uid}`, 'owner');
    persisted.set(`${wsId}:${member.uid}`, 'member');

    // Outsider hits first after restart — must NOT claim ownership
    const firstAttacker = await verifyWorkspaceMembership(wsId, outsider);
    assert.equal(firstAttacker.allowed, false);
    assert.equal(firstAttacker.code, 'WORKSPACE_NOT_FOUND');

    // Legitimate owner & member still succeed after cold start
    assert.equal((await verifyWorkspaceMembership(wsId, owner)).allowed, true);
    assert.equal((await verifyWorkspaceMembership(wsId, member)).allowed, true);

    // Outsider remains blocked after binding is populated
    const laterAttacker = await verifyWorkspaceMembership(wsId, outsider);
    assert.equal(laterAttacker.allowed, false);
    assert.equal(laterAttacker.code, 'WORKSPACE_FORBIDDEN');
  });

  // 4. Inactive/removed local member fails closed and evicts cached membership
  await check('local_session: inactive membership denied and revokes cached access', async () => {
    const wsId = 'ws-hub-revoked-1';
    const owner = makeLocalCaller('usr_owner_3');
    const member = makeLocalCaller('usr_member_3');

    bindWorkspaceOwner(wsId, owner.uid);
    addVerifiedWorkspaceMember(wsId, member.uid);
    assert.equal((await verifyWorkspaceMembership(wsId, member)).allowed, true);

    // Member is removed in persisted store
    persisted.set(`${wsId}:${member.uid}`, 'inactive');
    const res = await verifyWorkspaceMembership(wsId, member);
    assert.equal(res.allowed, false);
    assert.equal(res.code, 'MEMBERSHIP_INACTIVE');

    // Even if persisted store entry is cleared, cached membership was revoked
    persisted.delete(`${wsId}:${member.uid}`);
    const afterClear = await verifyWorkspaceMembership(wsId, member);
    assert.equal(afterClear.allowed, false);
    assert.equal(afterClear.code, 'WORKSPACE_FORBIDDEN');

    // Owner remains allowed
    assert.equal((await verifyWorkspaceMembership(wsId, owner)).allowed, true);
  });

  // 5. Persisted resolver error fails closed with AUTHZ_UNAVAILABLE
  await check('local_session: throwing persisted membership resolver fails closed', async () => {
    const prev = (wsId: string, uid: string) => persisted.get(`${wsId}:${uid}`) ?? 'none';
    setLocalWorkspaceMembershipResolver(() => {
      throw new Error('Disk read error');
    });
    try {
      const caller = makeLocalCaller('usr_err_1');
      const res = await verifyWorkspaceMembership('ws-err-1', caller);
      assert.equal(res.allowed, false);
      assert.equal(res.code, 'AUTHZ_UNAVAILABLE');
    } finally {
      setLocalWorkspaceMembershipResolver(prev);
    }
  });

  // 6. Owner conflict protection
  await check('local_session: owner conflict rejected instead of overwriting owner', async () => {
    const wsId = 'ws-conflict-1';
    const ownerA = makeLocalCaller('usr_owner_a');
    const impostorB = makeLocalCaller('usr_owner_b');
    bindWorkspaceOwner(wsId, ownerA.uid);

    persisted.set(`${wsId}:${impostorB.uid}`, 'owner');
    const res = await verifyWorkspaceMembership(wsId, impostorB);
    assert.equal(res.allowed, false);
    assert.equal(res.code, 'WORKSPACE_OWNER_CONFLICT');
  });

  // 7. Deterministic starter workspace (ws-studio-north-<shortUidTag>) stays user-scoped
  await check('local_session: deterministic starter workspace allowed only for matching UID', async () => {
    const alice = makeLocalCaller('usr_alice_starter');
    const bob = makeLocalCaller('usr_bob_starter');
    const aliceStarter = `ws-studio-north-${computeShortUidTag(alice.uid)}`;

    // Bob cannot claim Alice's starter workspace ID
    const bobFirst = await verifyWorkspaceMembership(aliceStarter, bob);
    assert.equal(bobFirst.allowed, false);
    assert.equal(bobFirst.code, 'WORKSPACE_NOT_FOUND');

    // Alice can bootstrap her own starter workspace
    assert.equal((await verifyWorkspaceMembership(aliceStarter, alice)).allowed, true);

    // Bob remains blocked afterwards
    const bobAfter = await verifyWorkspaceMembership(aliceStarter, bob);
    assert.equal(bobAfter.allowed, false);
    assert.equal(bobAfter.code, 'WORKSPACE_FORBIDDEN');
  });

  // 8. Existing Firestore workspace after cold start (firebase_auth ok; local_session attacker denied)
  await check('firebase_auth + local_session: existing Firestore workspace after cold start', async () => {
    const wsId = 'ws-fs-coldstart-1';
    const fbOwner = makeFirebaseCaller('uid-fs-owner');
    const fbMember = makeFirebaseCaller('uid-fs-member');
    const localAttacker = makeLocalCaller('usr_local_hijack');

    // Local attacker hits unbound Firestore workspace first after cold start -> DENIED
    const hijack = await verifyWorkspaceMembership(wsId, localAttacker);
    assert.equal(hijack.allowed, false);
    assert.equal(hijack.code, 'WORKSPACE_NOT_FOUND');

    // Firestore owner verifies cleanly
    const ownerFetch = mockFetch((url) => {
      if (url.includes(`workspace_members/${wsId}_${fbOwner.uid}`)) {
        return {
          status: 200,
          body: { fields: { status: { stringValue: 'Active' }, role: { stringValue: 'Owner' } } },
        };
      }
      return { status: 404 };
    });
    assert.equal((await verifyWorkspaceMembership(wsId, fbOwner, ownerFetch)).allowed, true);

    // Firestore member verifies cleanly
    const memberFetch = mockFetch((url) => {
      if (url.includes(`workspace_members/${wsId}_${fbMember.uid}`)) {
        return {
          status: 200,
          body: { fields: { status: { stringValue: 'Active' }, role: { stringValue: 'Member' } } },
        };
      }
      return { status: 404 };
    });
    assert.equal((await verifyWorkspaceMembership(wsId, fbMember, memberFetch)).allowed, true);
  });

  // 9. Unavailable Firestore verification fails closed for unbound workspace
  await check('firebase_auth: unavailable Firestore fails closed (AUTHZ_UNAVAILABLE)', async () => {
    const wsId = 'ws-fs-outage-1';
    const caller = makeFirebaseCaller('uid-fs-outage');
    const outageFetch = mockFetch(() => 'throw');
    const res = await verifyWorkspaceMembership(wsId, caller, outageFetch);
    assert.equal(res.allowed, false);
    assert.equal(res.code, 'AUTHZ_UNAVAILABLE');

    const http503Fetch = mockFetch(() => ({ status: 503 }));
    const res503 = await verifyWorkspaceMembership(wsId, caller, http503Fetch);
    assert.equal(res503.allowed, false);
    assert.equal(res503.code, 'AUTHZ_UNAVAILABLE');
  });

  // 10. Inactive Firestore membership denied & cached membership revoked
  await check('firebase_auth: inactive Firestore membership denied (MEMBERSHIP_INACTIVE)', async () => {
    const wsId = 'ws-fs-inactive-1';
    const caller = makeFirebaseCaller('uid-fs-revoked');
    addVerifiedWorkspaceMember(wsId, caller.uid);

    const inactiveFetch = mockFetch((url) => {
      if (url.includes(`workspace_members/${wsId}_${caller.uid}`)) {
        return {
          status: 200,
          body: { fields: { status: { stringValue: 'Revoked' }, role: { stringValue: 'Member' } } },
        };
      }
      return { status: 404 };
    });
    const res = await verifyWorkspaceMembership(wsId, caller, inactiveFetch);
    assert.equal(res.allowed, false);
    assert.equal(res.code, 'MEMBERSHIP_INACTIVE');
  });

  // 11. Firebase auth unknown workspace (not_found) fails closed
  await check('firebase_auth: unknown workspace not_found fails closed (WORKSPACE_NOT_FOUND)', async () => {
    const caller = makeFirebaseCaller('uid-fs-unknown');
    const notFoundFetch = mockFetch(() => ({ status: 404 }));
    const res = await verifyWorkspaceMembership('ws-does-not-exist', caller, notFoundFetch);
    assert.equal(res.allowed, false);
    assert.equal(res.code, 'WORKSPACE_NOT_FOUND');
  });

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  assert.equal(failed.length, 0, `${failed.length} auth middleware test(s) failed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
