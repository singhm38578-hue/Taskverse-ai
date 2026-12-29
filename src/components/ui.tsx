import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, Layers, Loader2, RefreshCw } from 'lucide-react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 pb-6 border-b border-slate-200 dark:border-[#1E2942] sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function MetaLine({ items }: { items: (string | number | null | undefined)[] }) {
  const valid = items.filter((i) => i !== null && i !== undefined && String(i).trim() !== '');
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
      {valid.map((item, idx) => (
        <React.Fragment key={`${String(item)}-${idx}`}>
          {idx > 0 && (
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
          )}
          <span className="tabular-nums">{item}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

export function StatTile({
  label,
  value,
  subtext,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  subtext: string;
  tone?: 'default' | 'violet' | 'emerald' | 'amber' | 'rose';
}) {
  const toneClass = {
    default: 'text-slate-900 dark:text-slate-100',
    violet: 'text-violet-700 dark:text-violet-400',
    emerald: 'text-emerald-700 dark:text-emerald-400',
    amber: 'text-amber-700 dark:text-amber-400',
    rose: 'text-rose-700 dark:text-rose-400',
  }[tone];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-5 transition-colors">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`mt-2 text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight ${toneClass}`}>
        {value}
      </div>
      <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{subtext}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#2A3856] bg-white/60 dark:bg-[#0F1629]/60 px-6 py-12 text-center">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-violet-600 px-4 py-2.5 min-h-[42px] text-sm font-medium text-white hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingState({
  label = 'Loading workspace data…',
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] px-6 py-12 flex flex-col items-center justify-center gap-3 text-center"
    >
      <Loader2 className="h-5 w-5 animate-spin text-violet-600 dark:text-violet-400" />
      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-6 py-8 text-center"
    >
      <AlertTriangle className="h-6 w-6 text-rose-600 dark:text-rose-400 mx-auto" />
      <h3 className="mt-2.5 text-base font-semibold text-rose-950 dark:text-rose-100">{title}</h3>
      <p className="mt-1 text-sm text-rose-800 dark:text-rose-200/90 max-w-md mx-auto leading-relaxed">
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-[#0F1629] px-4 py-2 min-h-[42px] text-sm font-medium text-rose-800 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 transition-colors cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { type: 'success' | 'warning' | 'info'; message: string } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  const styles = {
    success:
      'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800/70 dark:text-emerald-200',
    warning:
      'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/60 dark:border-amber-800/70 dark:text-amber-200',
    info:
      'bg-slate-900 border-slate-700 text-slate-100 dark:bg-[#141D35] dark:border-[#2B3B5E] dark:text-slate-100',
  }[toast.type];

  const Icon = toast.type === 'success' ? CheckCircle2 : toast.type === 'warning' ? AlertTriangle : Info;

  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg max-w-md ${styles}`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="ml-1 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function NoticeStrip({
  tone = 'info',
  title,
  message,
}: {
  tone?: 'info' | 'warning';
  title: string;
  message: string;
}) {
  const cls =
    tone === 'warning'
      ? 'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/25 dark:text-amber-100'
      : 'border-slate-200 bg-slate-50/80 text-slate-700 dark:border-[#1E2942] dark:bg-[#0F1629] dark:text-slate-300';

  const iconCls =
    tone === 'warning'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-violet-600 dark:text-violet-400';

  const Icon = tone === 'warning' ? AlertTriangle : Info;

  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${cls}`}>
      <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconCls}`} />
      <div className="min-w-0">
        <span className="font-semibold">{title}: </span>
        <span className="opacity-90">{message}</span>
      </div>
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className,
  fallbackTitle,
  eager = false,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0F1629] via-[#171E3A] to-[#241B4B] text-slate-300 p-6 ${className || ''}`}
      >
        <Layers className="h-8 w-8 text-violet-400 mb-2" />
        <span className="text-xs font-medium text-center">{fallbackTitle || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function primaryButtonClass() {
  return 'inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 min-h-[40px] text-sm font-medium text-white hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
}

export function secondaryButtonClass() {
  return 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#0F1629] px-4 py-2 min-h-[40px] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer';
}

export function inputClass() {
  return 'w-full rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20';
}

export function cardClass() {
  return 'rounded-xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629]';
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function formatTimeAgo(iso: string): string {
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return formatShortDate(iso);
  } catch {
    return iso;
  }
}
