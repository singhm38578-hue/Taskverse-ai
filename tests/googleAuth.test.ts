/**
 * TASKVERSE AI — Google Login Unit & Error-Mapping Tests
 *
 * Run with: npx tsx tests/googleAuth.test.ts
 *
 * Tests:
 *  1. Synchronous signInPopup invocation (before any microtask/await)
 *  2. Popup success with email
 *  3. Popup success with null top-level email falling back to providerData[0].email
 *  4. Popup success with missing email on both top-level and providerData
 *  5. Profile creation failure does not swallow successful Google Auth credential
 *  6. auth/popup-closed-by-user rejects with clear message (no auto-redirect)
 *  7. auth/popup-blocked (async rejection & sync throw) falls back to redirect
 *  8. auth/unauthorized-domain clear error mapping
 *  9. Common Firebase Auth errors (operation-not-allowed, cancelled-popup-request, network, internal, generic)
 * 10. forceRedirect invokes signInRedirect synchronously and propagates sync/async errors
 */

import assert from 'node:assert/strict';
import type { User, UserCredential } from 'firebase/auth';
import {
  POPUP_RETRY_WITH_REDIRECT_CODES,
  executeGoogleSignIn,
  mapFirebaseAuthError,
  resolveFirebaseUserEmail,
} from '../src/lib/firebaseAuth.ts';

function makeCredential(overrides: Partial<User> = {}): UserCredential {
  const user = {
    uid: 'uid-google-1',
    displayName: 'Test User',
    email: 'user@example.com',
    emailVerified: true,
    photoURL: 'https://example.com/p.png',
    providerData: [{ providerId: 'google.com', email: 'user@example.com' }],
    getIdToken: async () => 'fake-id-token',
    ...overrides,
  } as unknown as User;
  return { user } as UserCredential;
}

function makeFbError(code: string, message = code): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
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

  await check('signInPopup is invoked synchronously before any microtask/await', async () => {
    let calledSync = false;
    const promise = executeGoogleSignIn({
      signInPopup: () => {
        calledSync = true;
        return Promise.resolve(makeCredential());
      },
      signInRedirect: async () => {},
      ensureProfile: async () => null,
    });
    assert.equal(calledSync, true, 'signInPopup must run synchronously inside the click stack');
    const res = await promise;
    assert.equal(res.status, 'signed_in');
  });

  await check('popup success returns signed_in with resolved email and profile', async () => {
    const res = await executeGoogleSignIn({
      signInPopup: async () => makeCredential({ email: 'founder@taskverse.ai' }),
      signInRedirect: async () => {
        throw new Error('should not redirect');
      },
      ensureProfile: async (u) => ({
        uid: u.uid,
        displayName: 'Founder',
        email: 'founder@taskverse.ai',
        photoURL: '',
        role: 'Owner',
        settings: {
          theme: 'dark',
          requireApprovalBeforeExternal: true,
          notifyOnTaskReview: true,
          defaultTimezone: 'UTC',
        },
      }),
    });
    assert.equal(res.status, 'signed_in');
    if (res.status !== 'signed_in') return;
    assert.equal(res.email, 'founder@taskverse.ai');
    assert.equal(res.emailMissing, false);
    assert.equal(res.profile?.role, 'Owner');
  });

  await check('null top-level email falls back to providerData[0].email', async () => {
    const cred = makeCredential({
      email: null,
      emailVerified: false,
      providerData: [{ providerId: 'google.com', email: 'singhm38578@gmail.com' } as User['providerData'][0]],
    });
    assert.equal(resolveFirebaseUserEmail(cred.user), 'singhm38578@gmail.com');
    const res = await executeGoogleSignIn({
      signInPopup: async () => cred,
      signInRedirect: async () => {},
      ensureProfile: async () => null,
    });
    assert.equal(res.status, 'signed_in');
    if (res.status !== 'signed_in') return;
    assert.equal(res.email, 'singhm38578@gmail.com');
    assert.equal(res.emailMissing, false);
  });

  await check('missing email on both top-level and providerData sets emailMissing=true', async () => {
    const cred = makeCredential({
      email: null,
      providerData: [{ providerId: 'google.com', email: null } as unknown as User['providerData'][0]],
    });
    assert.equal(resolveFirebaseUserEmail(cred.user), '');
    const res = await executeGoogleSignIn({
      signInPopup: async () => cred,
      signInRedirect: async () => {},
      ensureProfile: async () => null,
    });
    assert.equal(res.status, 'signed_in');
    if (res.status !== 'signed_in') return;
    assert.equal(res.email, '');
    assert.equal(res.emailMissing, true);
  });

  await check('profile creation failure does not block Google sign-in completion', async () => {
    const res = await executeGoogleSignIn({
      signInPopup: async () => makeCredential(),
      signInRedirect: async () => {},
      ensureProfile: async () => {
        throw makeFbError('permission-denied', 'Missing or insufficient permissions.');
      },
    });
    assert.equal(res.status, 'signed_in');
    if (res.status !== 'signed_in') return;
    assert.equal(res.profile, null);
  });

  await check('popup closed by user rejects without auto-redirect and offers retry message', async () => {
    let redirected = false;
    await assert.rejects(
      () =>
        executeGoogleSignIn({
          signInPopup: async () => {
            throw makeFbError('auth/popup-closed-by-user');
          },
          signInRedirect: async () => {
            redirected = true;
          },
          ensureProfile: async () => null,
        }),
      (err: unknown) => {
        assert.equal(redirected, false);
        assert.equal(POPUP_RETRY_WITH_REDIRECT_CODES.has('auth/popup-closed-by-user'), true);
        assert.match(mapFirebaseAuthError(err), /closed before completing/i);
        return true;
      }
    );
  });

  await check('popup blocked (async rejection) falls back to redirect sign-in', async () => {
    let redirectTarget = '';
    const res = await executeGoogleSignIn(
      {
        signInPopup: async () => {
          throw makeFbError('auth/popup-blocked');
        },
        signInRedirect: async (target) => {
          redirectTarget = target;
        },
        ensureProfile: async () => null,
      },
      { targetRoute: 'projects' }
    );
    assert.equal(res.status, 'redirecting');
    assert.equal(redirectTarget, 'projects');
  });

  await check('popup blocked (synchronous throw) falls back to redirect sign-in', async () => {
    let redirectTarget = '';
    const res = await executeGoogleSignIn(
      {
        signInPopup: () => {
          throw makeFbError('auth/popup-blocked');
        },
        signInRedirect: async (target) => {
          redirectTarget = target;
        },
        ensureProfile: async () => null,
      },
      { targetRoute: 'dashboard' }
    );
    assert.equal(res.status, 'redirecting');
    assert.equal(redirectTarget, 'dashboard');
  });

  await check('unauthorized domain maps to clear Authorized domains message', async () => {
    await assert.rejects(
      () =>
        executeGoogleSignIn({
          signInPopup: async () => {
            throw makeFbError('auth/unauthorized-domain');
          },
          signInRedirect: async () => {},
          ensureProfile: async () => null,
        }),
      (err: unknown) => {
        assert.match(mapFirebaseAuthError(err), /Authorized domains/i);
        return true;
      }
    );
  });

  await check('common Firebase Auth errors map to clear user-facing messages', async () => {
    assert.match(mapFirebaseAuthError(makeFbError('auth/operation-not-allowed')), /Sign-in method/i);
    assert.match(mapFirebaseAuthError(makeFbError('auth/cancelled-popup-request')), /already open/i);
    assert.match(mapFirebaseAuthError(makeFbError('auth/network-request-failed')), /Network error/i);
    assert.match(mapFirebaseAuthError(makeFbError('auth/internal-error')), /temporary OAuth error/i);
    assert.match(mapFirebaseAuthError(makeFbError('auth/popup-blocked')), /blocked/i);
    assert.match(mapFirebaseAuthError(new Error('Custom auth failure')), /Custom auth failure/);
  });

  await check('forceRedirect calls signInRedirect synchronously and propagates sync throws', async () => {
    let calledSync = false;
    const p = executeGoogleSignIn(
      {
        signInPopup: async () => {
          throw new Error('should not call popup');
        },
        signInRedirect: () => {
          calledSync = true;
          return Promise.resolve();
        },
        ensureProfile: async () => null,
      },
      { forceRedirect: true }
    );
    assert.equal(calledSync, true, 'signInRedirect must run synchronously when forceRedirect is true');
    assert.equal((await p).status, 'redirecting');

    await assert.rejects(
      () =>
        executeGoogleSignIn(
          {
            signInPopup: async () => makeCredential(),
            signInRedirect: () => {
              throw makeFbError('auth/unauthorized-domain');
            },
            ensureProfile: async () => null,
          },
          { forceRedirect: true }
        ),
      (err: unknown) => {
        assert.match(mapFirebaseAuthError(err), /Authorized domains/i);
        return true;
      }
    );
  });

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  assert.equal(failed.length, 0, `${failed.length} Google auth test(s) failed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
