import assert from 'node:assert/strict';
import {
  classifyFirestoreError,
  runWorkspaceSubscriptionWithAuthGate,
} from '../src/lib/firestoreCloud.ts';
import type { Workspace } from '../src/types.ts';

function makeWorkspace(id: string): Workspace {
  const now = new Date().toISOString();
  return {
    id,
    name: `WS ${id}`,
    industry: 'AI',
    description: '',
    ownerId: 'uid-1',
    ownerEmail: 'owner@example.com',
    plan: 'Free Demo Plan',
    createdAt: now,
    updatedAt: now,
    agentLimit: 8,
    demoCreditsTotal: 100,
    demoCreditsUsed: 0,
    liveCreditsTotal: 0,
    liveCreditsUsed: 0,
    dailyAiRunLimit: 25,
  };
}

function makePermissionDenied() {
  const err = new Error('Missing or insufficient permissions.') as Error & { code?: string };
  err.code = 'permission-denied';
  return err;
}

async function runTests() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  };

  check('classifyFirestoreError mentions App Check when uninitialized', () => {
    const info = classifyFirestoreError(makePermissionDenied(), {
      expectedUid: 'uid-1',
      authUid: 'uid-1',
      appCheckInitialized: false,
    });
    assert.equal(info.kind, 'permission_denied');
    assert.equal(info.appCheckInitialized, false);
    assert.equal(info.authUidMatches, true);
    assert.match(info.message, /firestore\.rules/i);
    assert.match(info.message, /App Check/i);
    assert.match(info.message, /VITE_FIREBASE_APP_CHECK_SITE_KEY/);
  });

  check('classifyFirestoreError omits unset App Check hint when initialized', () => {
    const info = classifyFirestoreError(makePermissionDenied(), {
      expectedUid: 'uid-1',
      authUid: 'uid-1',
      appCheckInitialized: true,
    });
    assert.equal(info.kind, 'permission_denied');
    assert.equal(info.appCheckInitialized, true);
    assert.doesNotMatch(info.message, /VITE_FIREBASE_APP_CHECK_SITE_KEY/);
  });

  check('classifyFirestoreError flags auth UID mismatch as unauthenticated', () => {
    const info = classifyFirestoreError(makePermissionDenied(), {
      expectedUid: 'uid-1',
      authUid: null,
      appCheckInitialized: false,
    });
    assert.equal(info.kind, 'unauthenticated');
    assert.equal(info.authUidMatches, false);
    assert.match(info.message, /session is not ready/i);
  });

  check('defers Firestore listener until Firebase Auth UID matches', () => {
    let currentUid: string | null = null;
    const hooks: { auth: ((uid: string | null) => void) | null } = { auth: null };
    let memberSubCount = 0;
    const delivered: Workspace[][] = [];

    const unsub = runWorkspaceSubscriptionWithAuthGate(
      'uid-1',
      {
        getCurrentUid: () => currentUid,
        observeAuthUid: (cb) => {
          hooks.auth = cb;
          return () => {
            hooks.auth = null;
          };
        },
        isAppCheckInitialized: () => false,
        subscribeByMemberIds: (_uid, onSnap) => {
          memberSubCount += 1;
          onSnap([makeWorkspace('ws-1')]);
          return () => {};
        },
        subscribeByOwnerId: () => () => {},
      },
      (ws) => delivered.push(ws),
      () => assert.fail('unexpected error')
    );

    assert.equal(memberSubCount, 0);
    currentUid = 'uid-other';
    hooks.auth?.('uid-other');
    assert.equal(memberSubCount, 0);

    currentUid = 'uid-1';
    hooks.auth?.('uid-1');
    assert.equal(memberSubCount, 1);
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0][0].id, 'ws-1');
    unsub();
  });

  check('falls back to ownerId query on memberIds permission-denied and reports honest error if both deny', () => {
    const currentUid: string | null = 'uid-1';
    const hooks: {
      memberErr: ((err: unknown) => void) | null;
      ownerErr: ((err: unknown) => void) | null;
    } = { memberErr: null, ownerErr: null };
    let memberSubCount = 0;
    let ownerSubCount = 0;
    const errors: ReturnType<typeof classifyFirestoreError>[] = [];

    const unsub = runWorkspaceSubscriptionWithAuthGate(
      'uid-1',
      {
        getCurrentUid: () => currentUid,
        observeAuthUid: () => () => {},
        isAppCheckInitialized: () => false,
        subscribeByMemberIds: (_uid, _onSnap, onErr) => {
          memberSubCount += 1;
          hooks.memberErr = onErr;
          return () => {};
        },
        subscribeByOwnerId: (_uid, _onSnap, onErr) => {
          ownerSubCount += 1;
          hooks.ownerErr = onErr;
          return () => {};
        },
      },
      () => {},
      (err) => errors.push(err)
    );

    assert.equal(memberSubCount, 1);
    assert.equal(ownerSubCount, 0);

    hooks.memberErr?.(makePermissionDenied());
    assert.equal(ownerSubCount, 1);
    assert.equal(errors.length, 0);

    hooks.ownerErr?.(makePermissionDenied());
    assert.equal(errors.length, 1);
    assert.equal(errors[0].kind, 'permission_denied');
    assert.match(errors[0].message, /App Check/i);
    unsub();
  });

  check('sign-out tears down active listener and suppresses late permission-denied race', () => {
    let currentUid: string | null = 'uid-1';
    const hooks: {
      auth: ((uid: string | null) => void) | null;
      memberErr: ((err: unknown) => void) | null;
    } = { auth: null, memberErr: null };
    let unsubscribed = 0;
    let errorCount = 0;

    const unsub = runWorkspaceSubscriptionWithAuthGate(
      'uid-1',
      {
        getCurrentUid: () => currentUid,
        observeAuthUid: (cb) => {
          hooks.auth = cb;
          return () => {};
        },
        isAppCheckInitialized: () => true,
        subscribeByMemberIds: (_uid, _onSnap, onErr) => {
          hooks.memberErr = onErr;
          return () => {
            unsubscribed += 1;
          };
        },
        subscribeByOwnerId: () => () => {},
      },
      () => {},
      () => {
        errorCount += 1;
      }
    );

    currentUid = null;
    hooks.auth?.(null);
    assert.equal(unsubscribed, 1);

    hooks.memberErr?.(makePermissionDenied());
    assert.equal(errorCount, 0);
    unsub();
  });

  check('ownerId fallback stays active if auth listener re-emits the same UID', () => {
    const currentUid: string | null = 'uid-1';
    const hooks: {
      auth: ((uid: string | null) => void) | null;
      memberErr: ((err: unknown) => void) | null;
    } = { auth: null, memberErr: null };
    let memberSubCount = 0;
    let ownerSubCount = 0;

    const unsub = runWorkspaceSubscriptionWithAuthGate(
      'uid-1',
      {
        getCurrentUid: () => currentUid,
        observeAuthUid: (cb) => {
          hooks.auth = cb;
          return () => {};
        },
        isAppCheckInitialized: () => true,
        subscribeByMemberIds: (_uid, _onSnap, onErr) => {
          memberSubCount += 1;
          hooks.memberErr = onErr;
          return () => {};
        },
        subscribeByOwnerId: () => {
          ownerSubCount += 1;
          return () => {};
        },
      },
      () => {},
      () => assert.fail('unexpected error')
    );

    hooks.memberErr?.(makePermissionDenied());
    assert.equal(memberSubCount, 1);
    assert.equal(ownerSubCount, 1);

    hooks.auth?.('uid-1');
    assert.equal(memberSubCount, 1);
    assert.equal(ownerSubCount, 1);
    unsub();
  });

  console.log(`\nSummary: ${passed}/${passed} passed.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
