import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  AppCheck,
  ReCaptchaEnterpriseProvider,
  initializeAppCheck,
} from 'firebase/app-check';
import {
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import { Firestore, doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyD0u3Q1rywKgqCJ3DfKK63GqoJ0TsoKyz8',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'taskverse-ai-118c5.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'taskverse-ai-118c5',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'taskverse-ai-118c5.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '379117063285',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:379117063285:web:5c6dc990887b222848bc3c',
};

export const firebaseProjectId = firebaseConfig.projectId;

const APP_CHECK_GLOBAL_KEY = '__taskverseFirebaseAppCheck__';

function resolveAppCheckSiteKey(rawValue?: unknown): string | null {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.length < 20) return null;
  if (/^(YOUR_|REPLACE_|<)/i.test(trimmed)) return null;
  return trimmed;
}

function initAppCheckOnce(firebaseApp: FirebaseApp): AppCheck | null {
  if (typeof window === 'undefined') return null;

  const globalStore = globalThis as Record<string, unknown>;
  const existing = globalStore[APP_CHECK_GLOBAL_KEY] as AppCheck | undefined;
  if (existing) return existing;

  const siteKey = resolveAppCheckSiteKey(import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY);
  if (!siteKey) return null;

  try {
    const instance = initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
    globalStore[APP_CHECK_GLOBAL_KEY] = instance;
    return instance;
  } catch (err) {
    console.warn(
      'Firebase App Check initialization skipped:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

// Initialize Firebase exactly once across HMR / module reloads
export const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize App Check strictly BEFORE Auth and Firestore so all client requests can attach tokens.
// Debug tokens are intentionally never configured here.
export const appCheck: AppCheck | null = initAppCheckOnce(app);

export const auth: Auth = getAuth(app);

// Explicitly persist Firebase Auth across reloads and mobile Google redirect round-trips
export const authPersistenceReady: Promise<void> =
  typeof window !== 'undefined'
    ? setPersistence(auth, browserLocalPersistence).catch((err) => {
        console.warn(
          'Firebase Auth browserLocalPersistence fallback:',
          err instanceof Error ? err.message : String(err)
        );
      })
    : Promise.resolve();

// Connect to the existing default Firestore database
export const db: Firestore = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface FirestoreConnectionResult {
  connected: boolean;
  projectId: string;
  status: 'connected' | 'permission_denied_rules_active' | 'offline_or_misconfigured' | 'error';
  message: string;
}

/**
 * Startup connectivity probe using getDocFromServer against default Firestore.
 * A permission-denied response proves the project & Firestore endpoint are reachable
 * and enforcing security rules (never treated as an unrestricted success).
 */
export async function testFirestoreConnection(): Promise<FirestoreConnectionResult> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      connected: true,
      projectId: firebaseProjectId,
      status: 'connected',
      message: 'Connected to default Firestore database on taskverse-ai-118c5.',
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const lower = msg.toLowerCase();
    if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
      return {
        connected: true,
        projectId: firebaseProjectId,
        status: 'permission_denied_rules_active',
        message: 'Firestore endpoint reached and enforcing Security Rules (unauthenticated read denied as expected).',
      };
    }
    if (lower.includes('the client is offline') || lower.includes('unavailable')) {
      return {
        connected: false,
        projectId: firebaseProjectId,
        status: 'offline_or_misconfigured',
        message: 'Client could not reach Firestore (offline, database not created, or network blocked).',
      };
    }
    return {
      connected: false,
      projectId: firebaseProjectId,
      status: 'error',
      message: msg,
    };
  }
}
