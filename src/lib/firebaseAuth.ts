import {
  User,
  UserCredential,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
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
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from './firebase';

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

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists in Firebase Auth.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Invalid email or password.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Browser blocked the Google sign-in popup. Allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Firebase Console → Authentication → Sign-in method.';
    case 'auth/unauthorized-domain':
      return 'This app domain is not listed under Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error contacting Firebase Authentication.';
    default:
      return error instanceof Error ? error.message : 'Firebase authentication failed.';
  }
}

export async function ensureUserProfile(
  fbUser: User,
  displayNameOverride?: string
): Promise<FirebaseUserProfile | null> {
  const path = `users/${fbUser.uid}`;
  const ref = doc(db, 'users', fbUser.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as FirebaseUserProfile;
    }
    const cleanName = (displayNameOverride || fbUser.displayName || fbUser.email?.split('@')[0] || 'User')
      .trim()
      .slice(0, 80);
    const cleanEmail = (fbUser.email || '').trim().toLowerCase().slice(0, 160);
    const profile: FirebaseUserProfile = {
      uid: fbUser.uid,
      displayName: cleanName,
      email: cleanEmail,
      photoURL: (fbUser.photoURL || '').slice(0, 400),
      role: 'Member', // Never allow self-assigned Owner/Admin privilege on registration
      settings: {
        theme: 'dark',
        requireApprovalBeforeExternal: true,
        notifyOnTaskReview: true,
        defaultTimezone: 'UTC',
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<{ credential: UserCredential; profile: FirebaseUserProfile | null }> {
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

export async function loginWithGoogle(): Promise<{
  credential: UserCredential;
  profile: FirebaseUserProfile | null;
}> {
  const credential = await signInWithPopup(auth, googleProvider);
  let profile: FirebaseUserProfile | null = null;
  try {
    profile = await ensureUserProfile(credential.user);
  } catch {
    profile = null;
  }
  return { credential, profile };
}

export async function resetPasswordWithEmail(email: string): Promise<void> {
  const trimmed = email.trim();
  if (!trimmed) {
    throw new Error('Enter your email address first to receive a password reset link.');
  }
  await sendPasswordResetEmail(auth, trimmed);
}

export async function logoutFirebase(): Promise<void> {
  await signOut(auth);
}

export function subscribeToFirebaseAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}
