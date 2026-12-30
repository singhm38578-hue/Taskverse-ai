import { FormEvent, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, Shield, X } from 'lucide-react';
import { PageRoute, UserAccount, WorkspaceRole } from '../types';
import {
  POPUP_RETRY_WITH_REDIRECT_CODES,
  getFirebaseErrorCode,
  loginWithEmail,
  loginWithGoogle,
  mapFirebaseAuthError,
  registerWithEmail,
  resetPasswordWithEmail,
} from '../lib/firebaseAuth';
import { inputClass, primaryButtonClass, secondaryButtonClass } from './ui';

type ModalTab = 'login' | 'signup' | 'forgot';

export function AuthModal({
  open,
  reason,
  initialTab = 'login',
  targetRoute = 'dashboard',
  externalError = null,
  onClearExternalError,
  onClose,
  onAuthSuccess,
  onContinueDemo,
}: {
  open: boolean;
  reason?: string | null;
  initialTab?: ModalTab;
  targetRoute?: PageRoute;
  externalError?: string | null;
  onClearExternalError?: () => void;
  onClose: () => void;
  onAuthSuccess: (token: string, account: UserAccount) => void;
  onContinueDemo: () => void;
}) {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [offerRedirectRetry, setOfferRedirectRetry] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const redirectGuardRef = useRef<number | null>(null);
  const popupHintRef = useRef<number | null>(null);
  const googleInFlightRef = useRef(false);

  useEffect(() => {
    if (externalError) {
      setError(externalError);
    }
  }, [externalError]);

  useEffect(() => {
    return () => {
      if (redirectGuardRef.current !== null) {
        window.clearTimeout(redirectGuardRef.current);
      }
      if (popupHintRef.current !== null) {
        window.clearTimeout(popupHintRef.current);
      }
    };
  }, []);

  if (!open) return null;

  const isBusy = loading || googleLoading;

  const switchTab = (next: ModalTab) => {
    setTab(next);
    setError(null);
    setSuccessMsg(null);
  };

  const handleGoogleSignIn = (forceRedirect = false) => {
    if (loading || googleInFlightRef.current) return;
    googleInFlightRef.current = true;
    // Start Firebase popup/redirect synchronously inside the click handler stack
    const loginPromise = loginWithGoogle({ targetRoute, forceRedirect });

    setError(null);
    setSuccessMsg(null);
    setOfferRedirectRetry(false);
    onClearExternalError?.();
    setGoogleLoading(true);

    if (popupHintRef.current !== null) {
      window.clearTimeout(popupHintRef.current);
    }
    if (!forceRedirect) {
      popupHintRef.current = window.setTimeout(() => {
        if (!googleInFlightRef.current) return;
        setOfferRedirectRetry(true);
        setError(
          'Google sign-in popup has not completed yet. Check if your browser blocked the popup, or use redirect sign-in below.'
        );
      }, 15000);
    }

    void loginPromise
      .then(async (result) => {
        if (popupHintRef.current !== null) {
          window.clearTimeout(popupHintRef.current);
          popupHintRef.current = null;
        }
        if (result.status === 'redirecting') {
          setSuccessMsg('Redirecting to Google sign-in…');
          if (redirectGuardRef.current !== null) {
            window.clearTimeout(redirectGuardRef.current);
          }
          redirectGuardRef.current = window.setTimeout(() => {
            googleInFlightRef.current = false;
            setGoogleLoading(false);
            setSuccessMsg(null);
            setOfferRedirectRetry(true);
            setError('Google redirect did not open. Check that redirects/cookies are allowed and try again.');
          }, 12000);
          return;
        }
        const { credential, profile, email: resolvedEmail, emailMissing } = result;
        const token = await credential.user.getIdToken();
        if (emailMissing) {
          console.warn('[GoogleAuth] Sign-in succeeded without an email claim on the Google account.');
        }
        const role: WorkspaceRole = profile?.role || 'Member';
        onAuthSuccess(token, {
          id: credential.user.uid,
          name:
            profile?.displayName ||
            credential.user.displayName ||
            resolvedEmail.split('@')[0] ||
            'User',
          email: resolvedEmail,
          role,
          avatarUrl: credential.user.photoURL || undefined,
          authMode: 'firebase_auth',
        });
        googleInFlightRef.current = false;
        setGoogleLoading(false);
      })
      .catch((err) => {
        if (popupHintRef.current !== null) {
          window.clearTimeout(popupHintRef.current);
          popupHintRef.current = null;
        }
        const code = getFirebaseErrorCode(err);
        console.error('[GoogleAuth] Sign-in failed:', code || 'unknown', err instanceof Error ? err.message : String(err));
        setOfferRedirectRetry(POPUP_RETRY_WITH_REDIRECT_CODES.has(code));
        setError(mapFirebaseAuthError(err));
        googleInFlightRef.current = false;
        setGoogleLoading(false);
      });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError(null);
    setSuccessMsg(null);

    if (tab === 'forgot') {
      if (!email.trim()) {
        setError('Enter the email address associated with your account.');
        return;
      }
      setLoading(true);
      try {
        await resetPasswordWithEmail(email);
        setSuccessMsg('Password reset email sent. Check your inbox (and spam folder) for the Firebase reset link.');
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Enter your email address and password.');
      return;
    }
    if (tab === 'signup' && name.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (tab === 'signup' && password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      if (tab === 'signup') {
        const { credential, profile } = await registerWithEmail(name, email, password);
        const token = await credential.user.getIdToken();
        onAuthSuccess(token, {
          id: credential.user.uid,
          name: profile?.displayName || name.trim(),
          email: credential.user.email || email.trim(),
          role: profile?.role || 'Member',
          avatarUrl: credential.user.photoURL || undefined,
          authMode: 'firebase_auth',
        });
      } else {
        const { credential, profile } = await loginWithEmail(email, password);
        const token = await credential.user.getIdToken();
        onAuthSuccess(token, {
          id: credential.user.uid,
          name: profile?.displayName || credential.user.displayName || email.split('@')[0],
          email: credential.user.email || email.trim(),
          role: profile?.role || 'Member',
          avatarUrl: credential.user.photoURL || undefined,
          authMode: 'firebase_auth',
        });
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-slate-200 dark:border-[#1E2942]">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-600 dark:text-violet-400">
              <Shield className="h-3.5 w-3.5" />
              TASKVERSE AI · Firebase Auth
            </div>
            <h2 id="auth-modal-title" className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
              {tab === 'login' ? 'Sign in to continue' : tab === 'signup' ? 'Create your account' : 'Reset password'}
            </h2>
            {reason && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{reason}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {tab !== 'forgot' && (
            <div className="grid grid-cols-2 rounded-lg border border-slate-200 dark:border-[#1E2942] p-0.5 bg-slate-50 dark:bg-[#0B1120]">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`rounded-md py-1.5 text-xs font-medium cursor-pointer transition ${
                  tab === 'login'
                    ? 'bg-white dark:bg-[#17223B] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchTab('signup')}
                className={`rounded-md py-1.5 text-xs font-medium cursor-pointer transition ${
                  tab === 'signup'
                    ? 'bg-white dark:bg-[#17223B] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-300 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-300 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab !== 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => handleGoogleSignIn(false)}
                disabled={isBusy}
                className={`${secondaryButtonClass()} w-full justify-center`}
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.95H1.29v3.1A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l4.01-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4.01 3.1C6.24 6.86 8.88 4.75 12 4.75z"
                    />
                  </svg>
                )}
                {googleLoading ? 'Connecting to Google…' : 'Continue with Google'}
              </button>
              {offerRedirectRetry && (
                <button
                  type="button"
                  onClick={() => {
                    googleInFlightRef.current = false;
                    setGoogleLoading(false);
                    handleGoogleSignIn(true);
                  }}
                  className="w-full text-center text-xs text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                >
                  Use redirect sign-in instead (recommended for mobile)
                </button>
              )}

              <div className="relative flex items-center gap-2 text-[11px] text-slate-400">
                <div className="flex-1 border-t border-slate-200 dark:border-[#1E2942]" />
                <span>or with email</span>
                <div className="flex-1 border-t border-slate-200 dark:border-[#1E2942]" />
              </div>
            </>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {tab === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass()}
                  placeholder="Rohan Mehta"
                  autoComplete="name"
                  disabled={isBusy}
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass()}
                placeholder="you@company.com"
                autoComplete="email"
                disabled={isBusy}
                required
              />
            </div>

            {tab !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {tab === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchTab('forgot')}
                      className="text-[11px] text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass()}
                  placeholder={tab === 'signup' ? 'At least 8 characters' : 'Enter password'}
                  autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                  disabled={isBusy}
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className={`${primaryButtonClass()} w-full justify-center`}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : tab === 'forgot' ? (
                <KeyRound className="h-4 w-4" />
              ) : null}
              {tab === 'login'
                ? 'Sign In'
                : tab === 'signup'
                ? 'Create Account'
                : 'Send Reset Link'}
            </button>
          </form>

          {tab === 'forgot' ? (
            <button
              type="button"
              onClick={() => switchTab('login')}
              className="w-full text-center text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Back to Sign In
            </button>
          ) : (
            <div className="pt-2 border-t border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Want to look around offline first?</span>
              <button
                type="button"
                onClick={onContinueDemo}
                className="text-violet-600 dark:text-violet-400 font-medium hover:underline cursor-pointer"
              >
                Use Local Demo
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
