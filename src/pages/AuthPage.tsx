import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { PageRoute, UserAccount } from '../types';
import {
  POPUP_RETRY_WITH_REDIRECT_CODES,
  getFirebaseErrorCode,
  loginWithEmail,
  loginWithGoogle,
  mapFirebaseAuthError,
  registerWithEmail,
  resetPasswordWithEmail,
} from '../lib/firebaseAuth';
import { firebaseProjectId } from '../lib/firebase';
import { NoticeStrip, inputClass, primaryButtonClass, secondaryButtonClass } from '../components/ui';

export function AuthPage({
  targetRoute = 'dashboard',
  externalError = null,
  onClearExternalError,
  onAuthSuccess,
  onContinueDemo,
  onNavigate,
}: {
  targetRoute?: PageRoute;
  externalError?: string | null;
  onClearExternalError?: () => void;
  onAuthSuccess: (token: string, user: UserAccount) => void;
  onContinueDemo: () => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [offerRedirectRetry, setOfferRedirectRetry] = useState(false);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (mode === 'forgot') {
      if (!email.includes('@') || email.trim().length < 5) {
        setError('Enter a valid email address.');
        return;
      }
      setSubmitting(true);
      try {
        await resetPasswordWithEmail(email.trim());
        setSuccess('Password reset email sent. Check your inbox (and spam folder) for the Firebase reset link.');
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register' && name.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!email.includes('@') || email.trim().length < 5) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const result =
        mode === 'register'
          ? await registerWithEmail(name.trim(), email.trim(), password)
          : await loginWithEmail(email.trim(), password);
      const fbUser = result.credential.user;
      const idToken = await fbUser.getIdToken();
      onAuthSuccess(idToken, {
        id: fbUser.uid,
        name: result.profile?.displayName || fbUser.displayName || name.trim() || fbUser.email?.split('@')[0] || 'User',
        email: fbUser.email || email.trim(),
        role: result.profile?.role || 'Member',
        avatarUrl: fbUser.photoURL || undefined,
        authMode: 'firebase_auth',
      });
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = (forceRedirect = false) => {
    if (submitting || googleInFlightRef.current) return;
    googleInFlightRef.current = true;
    // Start Firebase popup/redirect synchronously inside the click handler stack
    const loginPromise = loginWithGoogle({ targetRoute, forceRedirect });

    setError('');
    setSuccess('');
    setOfferRedirectRetry(false);
    onClearExternalError?.();
    setGoogleBusy(true);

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
          setSuccess('Redirecting to Google sign-in…');
          if (redirectGuardRef.current !== null) {
            window.clearTimeout(redirectGuardRef.current);
          }
          redirectGuardRef.current = window.setTimeout(() => {
            googleInFlightRef.current = false;
            setGoogleBusy(false);
            setSuccess('');
            setOfferRedirectRetry(true);
            setError('Google redirect did not open. Check that redirects/cookies are allowed and try again.');
          }, 12000);
          return;
        }
        const fbUser = result.credential.user;
        const idToken = await fbUser.getIdToken();
        if (result.emailMissing) {
          console.warn('[GoogleAuth] Sign-in succeeded without an email claim on the Google account.');
        }
        onAuthSuccess(idToken, {
          id: fbUser.uid,
          name:
            result.profile?.displayName ||
            fbUser.displayName ||
            result.email.split('@')[0] ||
            'User',
          email: result.email,
          role: result.profile?.role || 'Member',
          avatarUrl: fbUser.photoURL || undefined,
          authMode: 'firebase_auth',
        });
        googleInFlightRef.current = false;
        setGoogleBusy(false);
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
        setGoogleBusy(false);
      });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B16] flex flex-col justify-center px-4 py-12">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-6 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to home
        </button>

        <div className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-7 sm:p-8">
          <div className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            TASKVERSE AI
          </div>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {mode === 'register'
              ? 'Create workspace account'
              : mode === 'forgot'
              ? 'Reset your password'
              : 'Sign in to workspace'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Authenticated via Firebase project <span className="font-mono text-xs">{firebaseProjectId}</span>.
          </p>

          {mode !== 'forgot' && (
          <div className="mt-5 grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setSuccess('');
              }}
              className={`rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#1A2440] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setSuccess('');
              }}
              className={`rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#1A2440] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Create Account
            </button>
          </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Rohan Mehta"
                  className={inputClass()}
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className={inputClass()}
                autoComplete="email"
              />
            </div>

            {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Password
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setSuccess('');
                    }}
                    className="text-[11px] text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className={inputClass()}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              />
            </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200"
              >
                {error}
              </div>
            )}

            {success && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200"
              >
                {success}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleBusy}
              className={`${primaryButtonClass()} w-full py-2.5`}
            >
              {submitting
                ? mode === 'forgot'
                  ? 'Sending reset link...'
                  : 'Authenticating...'
                : mode === 'register'
                ? 'Create Firebase Account'
                : mode === 'forgot'
                ? 'Send Password Reset Link'
                : 'Sign In with Email'}
            </button>
          </form>

          {mode === 'forgot' ? (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setSuccess('');
              }}
              className="mt-3 w-full text-center text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Back to Sign In
            </button>
          ) : (
            <div className="mt-3 space-y-2">
              <button
                type="button"
                disabled={submitting || googleBusy}
                onClick={() => handleGoogleSignIn(false)}
                className={`${secondaryButtonClass()} w-full py-2.5 inline-flex items-center justify-center gap-2`}
              >
                {googleBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {googleBusy ? 'Connecting to Google…' : 'Continue with Google'}
              </button>
              {offerRedirectRetry && (
                <button
                  type="button"
                  onClick={() => {
                    googleInFlightRef.current = false;
                    setGoogleBusy(false);
                    handleGoogleSignIn(true);
                  }}
                  className="w-full text-center text-xs text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                >
                  Use redirect sign-in instead (recommended for mobile)
                </button>
              )}
            </div>
          )}

          <div className="my-5 border-t border-slate-200 dark:border-[#1E2942]" />

          <button
            type="button"
            onClick={onContinueDemo}
            className={`${secondaryButtonClass()} w-full`}
          >
            Continue in Local Demo Mode
          </button>

          <div className="mt-4 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-violet-600 dark:text-violet-400" />
            <span>
              Profiles are stored by Firebase UID in Firestore with owner-only security rules. Enable
              Email/Password and Google in Firebase Console if prompted.
            </span>
          </div>
        </div>

        <div className="mt-4">
          <NoticeStrip
            tone="info"
            title="Local Demo Still Available"
            message="All workspace planning features remain accessible without blocking existing workflows."
          />
        </div>
        <div className="mt-4 flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 cursor-pointer">
            Privacy Policy
          </button>
          <button type="button" onClick={() => onNavigate('terms')} className="hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 cursor-pointer">
            Terms
          </button>
          <button type="button" onClick={() => onNavigate('help')} className="hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 cursor-pointer">
            Help
          </button>
        </div>
      </div>
    </div>
  );
}
