import {
  User,
  UserCredential,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  OperationType,
  appCheck,
  auth,
  authPersistenceReady,
  db,
  googleProvider,
  handleFirestoreError,
} from './firebase';

const REDIRECT_TARGET_KEY = 'taskverse_google_redirect_target_v1';
const REDIRECT_TTL_MS = 5 * 60 * 1000;

export interface FirebaseUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: 'Owner' | 'Admin' | 'Manager' | 'Member';
  settings: {
    theme: 'dark' | 'light';
    requireApprovalBeforeExternal: boolean;
    notifyOnTaskReview: boolean;
    defaultTimezone: string;
  };
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GoogleSignInResult =
  | {
      status: 'signed_in';
      credential: UserCredential;
      profile: FirebaseUserProfile | null;
      email: string;
      emailMissing: boolean;
    }
  | {
      status: 'redirecting';
    };

export interface RedirectAuthOutcome {
  credential: UserCredential | null;
  profile: FirebaseUserProfile | null;
  targetRoute: string | null;
  error: string | null;
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
]);

export const POPUP_RETRY_WITH_REDIRECT_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/operation-not-supported-in-this-environment',
]);

export function getFirebaseErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : '';
}

export function resolveFirebaseUserEmail(
  fbUser: Pick<User, 'email' | 'providerData'>
): string {
  const direct = typeof fbUser.email === 'string' ? fbUser.email.trim() : '';
  if (direct) return direct;
  if (Array.isArray(fbUser.providerData)) {
    for (const provider of fbUser.providerData) {
      const candidate = typeof provider?.email === 'string' ? provider.email.trim() : '';
      if (candidate) return candidate;
    }
  }
  return '';
}

export function isMobileAuthBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
}

export function saveRedirectTarget(route: string): void {
  try {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(
      REDIRECT_TARGET_KEY,
      JSON.stringify({ route, startedAt: Date.now() })
    );
  } catch {
    // ignore storage restrictions
  }
}

export function hasPendingRedirectFlag(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const raw = window.sessionStorage.getItem(REDIRECT_TARGET_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { route?: string; startedAt?: number };
    if (!parsed.startedAt || Date.now() - parsed.startedAt > REDIRECT_TTL_MS) {
      window.sessionStorage.removeItem(REDIRECT_TARGET_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function consumeRedirectTarget(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem(REDIRECT_TARGET_KEY);
    window.sessionStorage.removeItem(REDIRECT_TARGET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { route?: string; startedAt?: number };
    if (!parsed.startedAt || Date.now() - parsed.startedAt > REDIRECT_TTL_MS) {
      return null;
    }
    return typeof parsed.route === 'string' && parsed.route.trim() ? parsed.route.trim() : null;
  } catch {
    return null;
  }
}

export function clearRedirectTarget(): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(REDIRECT_TARGET_KEY);
    }
  } catch {
    // ignore
  }
}

async function waitForAuthPersistence(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      authPersistenceReady,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 2000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function mapFirebaseAuthError(error: unknown): string {
  const code = getFirebaseErrorCode(error);
  const currentHost =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'this domain';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists in Firebase Auth.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters.';
    case 'auth/invalid-credential':
      return 'Invalid credentials or expired Google OAuth token. Please try signing in again.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Invalid email or password.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing. You can retry or use redirect sign-in below.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window was already open. Wait a moment and try again, or use redirect sign-in below.';
    case 'auth/redirect-cancelled-by-user':
      return 'Google redirect sign-in was cancelled before completing.';
    case 'auth/popup-blocked':
      return 'Browser blocked the Google sign-in popup. Allow popups or use redirect sign-in below.';
    case 'auth/operation-not-allowed':
      return 'Google or Email sign-in is not enabled in Firebase Console → Authentication → Sign-in method.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'This browser environment does not support popup sign-in. Try redirect sign-in in a standard Chrome or Safari tab.';
    case 'auth/unauthorized-domain':
      return `Domain "${currentHost}" is not listed under Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists using a different sign-in method (such as Email/Password). Sign in with that method first.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is disabled or blocked. Enable cookies and site storage to keep your Google sign-in session.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error contacting Firebase Authentication. Check your connection and try again.';
    case 'auth/internal-error':
      if (!appCheck) {
        return 'Firebase Authentication rejected the request (temporary OAuth error or App Check verification is not initialized on this environment). Set VITE_FIREBASE_APP_CHECK_SITE_KEY or check Firebase Console → App Check → Authentication enforcement.';
      }
      return 'Firebase Authentication encountered a temporary OAuth error. Retry in a moment or verify OAuth and App Check settings in Firebase Console.';
    case 'auth/argument-error':
      return 'Firebase Authentication configuration error. Reload the page and retry.';
    default:
      return error instanceof Error ? error.message : 'Firebase authentication failed.';
  }
}

export function isFirestorePermissionDenied(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const combined = `${code} ${msg}`.toLowerCase();
  return (
    combined.includes('permission-denied') ||
    combined.includes('missing or insufficient permissions')
  );
}

// Deduplicate concurrent profile creation per UID (e.g. popup/redirect result + onAuthStateChanged firing together)
const inFlightProfiles = new Map<string, Promise<FirebaseUserProfile | null>>();

export async function ensureUserProfile(
  fbUser: User,
  displayNameOverride?: string
): Promise<FirebaseUserProfile | null> {
  const existingPromise = inFlightProfiles.get(fbUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const work = (async (): Promise<FirebaseUserProfile | null> => {
    const path = `users/${fbUser.uid}`;
    const ref = doc(db, 'users', fbUser.uid);
    let existingSnap;
    try {
      existingSnap = await getDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    if (existingSnap.exists()) {
      // Preserve existing profile, settings, and role untouched
      return existingSnap.data() as FirebaseUserProfile;
    }

    const cleanName = (displayNameOverride || fbUser.displayName || fbUser.email?.split('@')[0] || 'User')
      .trim()
      .slice(0, 80);
    const cleanEmail = (fbUser.email || '').trim().toLowerCase().slice(0, 160);
    const isGlobalOwnerAccount = Boolean(fbUser.emailVerified && cleanEmail === 'singhm38578@gmail.com');
    const profile: FirebaseUserProfile = {
      uid: fbUser.uid,
      displayName: cleanName,
      email: cleanEmail,
      photoURL: (fbUser.photoURL || '').slice(0, 400),
      role: isGlobalOwnerAccount ? 'Owner' : 'Member', // Only single verified Global Owner holds global Owner role
      settings: {
        theme: 'dark',
        requireApprovalBeforeExternal: true,
        notifyOnTaskReview: true,
        defaultTimezone: 'UTC',
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(ref, profile);
      return profile;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  })();

  inFlightProfiles.set(fbUser.uid, work);
  try {
    return await work;
  } finally {
    if (inFlightProfiles.get(fbUser.uid) === work) {
      inFlightProfiles.delete(fbUser.uid);
    }
  }
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<{ credential: UserCredential; profile: FirebaseUserProfile | null }> {
  await waitForAuthPersistence();
  const trimmedName = name.trim().slice(0, 80);
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (trimmedName) {
    await updateProfile(credential.user, { displayName: trimmedName });
  }
  let profile: FirebaseUserProfile | null = null;
  try {
    profile = await ensureUserProfile(credential.user, trimmedName);
  } catch {
    // Allow auth session to complete even if Firestore rules block profile write before deployment
    profile = null;
  }
  return { credential, profile };
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<{ credential: UserCredential; profile: FirebaseUserProfile | null }> {
  await waitForAuthPersistence();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  let profile: FirebaseUserProfile | null = null;
  try {
    profile = await ensureUserProfile(credential.user);
  } catch {
    // Allow auth session to complete even if Firestore rules block read/write before deployment
    profile = null;
  }
  return { credential, profile };
}

export function startGoogleRedirectSignIn(targetRoute = 'dashboard'): Promise<void> {
  // Call signInWithRedirect synchronously from the click gesture (no preceding await)
  saveRedirectTarget(targetRoute);
  let redirectPromise: Promise<void>;
  try {
    redirectPromise = signInWithRedirect(auth, googleProvider);
  } catch (err) {
    clearRedirectTarget();
    return Promise.reject(err);
  }
  return redirectPromise.catch((err) => {
    clearRedirectTarget();
    throw err;
  });
}

export interface GoogleSignInDeps {
  signInPopup: () => Promise<UserCredential>;
  signInRedirect: (targetRoute: string) => Promise<void>;
  ensureProfile: (user: User) => Promise<FirebaseUserProfile | null>;
}

/**
 * Pure Google sign-in runner that invokes signInPopup (or signInRedirect)
 * synchronously before any await/microtask so browsers preserve transient user activation.
 */
export function executeGoogleSignIn(
  deps: GoogleSignInDeps,
  options?: {
    targetRoute?: string;
    forceRedirect?: boolean;
  }
): Promise<GoogleSignInResult> {
  const targetRoute = options?.targetRoute || 'dashboard';

  if (options?.forceRedirect) {
    let redirectCall: Promise<void>;
    try {
      redirectCall = deps.signInRedirect(targetRoute);
    } catch (err) {
      return Promise.reject(err);
    }
    return redirectCall.then(() => ({ status: 'redirecting' as const }));
  }

  let popupCall: Promise<UserCredential>;
  try {
    popupCall = deps.signInPopup();
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    if (POPUP_FALLBACK_CODES.has(code)) {
      return deps.signInRedirect(targetRoute).then(() => ({ status: 'redirecting' as const }));
    }
    return Promise.reject(err);
  }

  return popupCall.then(
    async (credential): Promise<GoogleSignInResult> => {
      const email = resolveFirebaseUserEmail(credential.user);
      let profile: FirebaseUserProfile | null = null;
      try {
        profile = await deps.ensureProfile(credential.user);
      } catch {
        profile = null;
      }
      return {
        status: 'signed_in',
        credential,
        profile,
        email,
        emailMissing: !email,
      };
    },
    (err) => {
      const code = getFirebaseErrorCode(err);
      if (POPUP_FALLBACK_CODES.has(code)) {
        return deps.signInRedirect(targetRoute).then(() => ({ status: 'redirecting' as const }));
      }
      throw err;
    }
  );
}

export function loginWithGoogle(options?: {
  targetRoute?: string;
  forceRedirect?: boolean;
}): Promise<GoogleSignInResult> {
  return executeGoogleSignIn(
    {
      signInPopup: () => signInWithPopup(auth, googleProvider),
      signInRedirect: (targetRoute) => startGoogleRedirectSignIn(targetRoute),
      ensureProfile: (user) => ensureUserProfile(user),
    },
    options
  );
}

// Guard so React StrictMode double-effect never consumes getRedirectResult twice
let redirectResultPromise: Promise<RedirectAuthOutcome> | null = null;

export function consumeGoogleRedirectResult(): Promise<RedirectAuthOutcome> {
  if (redirectResultPromise) {
    return redirectResultPromise;
  }
  redirectResultPromise = (async (): Promise<RedirectAuthOutcome> => {
    await waitForAuthPersistence();
    try {
      const credential = await getRedirectResult(auth);
      if (!credential) {
        return { credential: null, profile: null, targetRoute: null, error: null };
      }
      const targetRoute = consumeRedirectTarget() || 'dashboard';
      let profile: FirebaseUserProfile | null = null;
      try {
        profile = await ensureUserProfile(credential.user);
      } catch {
        profile = null;
      }
      return { credential, profile, targetRoute, error: null };
    } catch (err) {
      const targetRoute = consumeRedirectTarget();
      return {
        credential: null,
        profile: null,
        targetRoute,
        error: mapFirebaseAuthError(err),
      };
    }
  })();
  return redirectResultPromise;
}

export async function resetPasswordWithEmail(email: string): Promise<void> {
  const trimmed = email.trim();
  if (!trimmed) {
    throw new Error('Enter your email address first to receive a password reset link.');
  }
  await sendPasswordResetEmail(auth, trimmed);
}

export async function logoutFirebase(): Promise<void> {
  clearRedirectTarget();
  await signOut(auth);
}

export function subscribeToFirebaseAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}
