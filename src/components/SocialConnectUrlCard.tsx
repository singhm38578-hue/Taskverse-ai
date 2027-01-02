import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  SOCIAL_PERMISSION_SUMMARIES,
  parseSocialProfileUrl,
  type SocialPlatformId,
} from '../lib/socialProfileParser';
import type { SocialPlatformInfo } from '../types';
import { cardClass, inputClass, primaryButtonClass, secondaryButtonClass } from './ui';

export function SocialConnectUrlCard({
  platforms,
  canManage,
  isAuthenticated,
  connectingPlatform,
  onStartOAuth,
  onOpenSetup,
}: {
  platforms?: SocialPlatformInfo[];
  canManage: boolean;
  isAuthenticated: boolean;
  connectingPlatform: SocialPlatformId | null;
  onStartOAuth: (platformInfo: SocialPlatformInfo) => void;
  onOpenSetup: (platformInfo: SocialPlatformInfo) => void;
}) {
  const [rawUrl, setRawUrl] = useState('');
  const [checkedUrl, setCheckedUrl] = useState('');

  const detection = useMemo(() => {
    if (!checkedUrl.trim()) return null;
    return parseSocialProfileUrl(checkedUrl);
  }, [checkedUrl]);

  const matchedPlatform = useMemo(() => {
    if (!detection || detection.status !== 'supported' || !platforms) return null;
    return platforms.find((p) => p.id === detection.platform) || null;
  }, [detection, platforms]);

  const handleIdentify = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckedUrl(rawUrl.trim());
  };

  return (
    <section className={`${cardClass()} p-4 sm:p-5 space-y-4`}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Connect Social Account by Profile URL
          </h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Paste a public profile, page, or channel URL to identify the platform and review permissions. Never enter passwords.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
          <Lock className="h-3.5 w-3.5" />
          Official OAuth 2.0 only
        </span>
      </div>

      <form onSubmit={handleIdentify} className="flex flex-col gap-2.5 sm:flex-row">
        <input
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={rawUrl}
          onChange={(e) => {
            setRawUrl(e.target.value);
            if (!e.target.value.trim()) setCheckedUrl('');
          }}
          placeholder="https://instagram.com/yourhandle or https://youtube.com/@yourchannel"
          aria-label="Public social media profile URL"
          className={`${inputClass()} min-h-[44px] flex-1`}
        />
        <button type="submit" className={`${primaryButtonClass()} min-h-[44px] shrink-0 whitespace-nowrap`}>
          <Search className="h-4 w-4" />
          Identify Platform
        </button>
      </form>

      <div className="flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Examples:</span>
        {[
          'https://instagram.com/example',
          'https://facebook.com/example',
          'https://youtube.com/@example',
          'https://linkedin.com/in/example',
          'https://pinterest.com/example',
          'https://x.com/example',
        ].map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => {
              setRawUrl(ex);
              setCheckedUrl(ex);
            }}
            className="text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
          >
            {ex.replace('https://', '').split('/')[0]}
          </button>
        ))}
      </div>

      {detection?.status === 'invalid' && (
        <div
          role="alert"
          className="rounded-lg border border-rose-300 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/25 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{detection.reason}</span>
        </div>
      )}

      {detection?.status === 'unsupported' && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-900 dark:text-amber-200">
              {detection.detectedName} — Unsupported
            </span>
            <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">Not Supported</span>
          </div>
          <p className="text-amber-900/90 dark:text-amber-200/90">{detection.reason}</p>
        </div>
      )}

      {detection?.status === 'supported' && (
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {detection.platformName}
                </span>
                <span className="text-xs font-mono text-violet-700 dark:text-violet-400">
                  {detection.handle}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{detection.accountType}</p>
            </div>
            <span className="shrink-0 text-[11px] font-medium text-amber-800 dark:text-amber-300">
              {matchedPlatform?.connectedCount
                ? `Authorization Ready (${matchedPlatform.connectedCount} connected)`
                : matchedPlatform?.configured
                ? 'Authorization Required'
                : isAuthenticated
                ? 'Setup Required'
                : 'Not Verified'}
            </span>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-amber-300/70 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{detection.verificationNote}</span>
          </div>

          <div>
            <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
              Permissions Requested During Official Authorization
            </p>
            <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
              {SOCIAL_PERMISSION_SUMMARIES[detection.platform].map((perm) => (
                <li key={perm.scope} className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" aria-hidden="true" />
                  <span>
                    {perm.plainLabel}{' '}
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">({perm.scope})</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {isAuthenticated && matchedPlatform ? (
              matchedPlatform.configured ? (
                <button
                  type="button"
                  disabled={!canManage || connectingPlatform === matchedPlatform.id}
                  onClick={() => onStartOAuth(matchedPlatform)}
                  className={`${primaryButtonClass()} min-h-[42px]`}
                >
                  {connectingPlatform === matchedPlatform.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Link2 className="h-4 w-4" />
                  )}
                  Authorize {matchedPlatform.shortName} via Official OAuth
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenSetup(matchedPlatform)}
                  className={`${secondaryButtonClass()} min-h-[42px]`}
                >
                  View OAuth Setup Requirements
                </button>
              )
            ) : (
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Sign in to start official OAuth authorization for {detection.platformName}.
              </span>
            )}
            <a
              href={detection.canonicalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[42px] items-center gap-1 px-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              Open Public Link <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
