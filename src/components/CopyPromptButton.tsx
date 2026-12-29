import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy } from 'lucide-react';
import { copyTextToClipboard } from '../lib/clipboard';

export function CopyPromptButton({
  text,
  label = 'Copy Prompt',
  copiedLabel = 'Copied successfully',
  className = '',
  size = 'sm',
  variant = 'default',
  disabled = false,
  onCopyResult,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  size?: 'xs' | 'sm';
  variant?: 'default' | 'dark';
  disabled?: boolean;
  onCopyResult?: (ok: boolean, error?: string) => void;
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [errorText, setErrorText] = useState<string>('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const isDisabled = disabled || !text || !text.trim();

  const handleCopy = async () => {
    if (isDisabled) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const result = await copyTextToClipboard(text);
    if (result.ok) {
      setErrorText('');
      setStatus('copied');
      onCopyResult?.(true);
      timerRef.current = window.setTimeout(() => setStatus('idle'), 2400);
    } else {
      setErrorText(result.error || 'Could not copy to clipboard.');
      setStatus('error');
      onCopyResult?.(false, result.error);
      timerRef.current = window.setTimeout(() => setStatus('idle'), 4500);
    }
  };

  const sizeClass =
    size === 'xs'
      ? 'min-h-[34px] px-2.5 py-1.5 text-[11px] gap-1.5'
      : 'min-h-[38px] px-3 py-1.5 text-xs gap-1.5';

  const toneClass =
    status === 'copied'
      ? 'border-emerald-500/70 bg-emerald-50 text-emerald-800 dark:border-emerald-600/70 dark:bg-emerald-950/60 dark:text-emerald-200'
      : status === 'error'
      ? 'border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200'
      : variant === 'dark'
      ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700 hover:border-slate-500'
      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 hover:border-violet-400 dark:border-[#2A3856] dark:bg-[#11192E] dark:text-slate-100 dark:hover:bg-[#192441] dark:hover:border-violet-500';

  return (
    <span className={`inline-flex flex-col items-start gap-1 relative z-10 shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => void handleCopy()}
        disabled={isDisabled}
        aria-label={status === 'copied' ? copiedLabel : label}
        title={status === 'error' && errorText ? errorText : label}
        className={`inline-flex items-center justify-center rounded-lg border font-semibold whitespace-nowrap transition-colors shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${sizeClass} ${toneClass}`}
      >
        {status === 'copied' ? (
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : status === 'error' ? (
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{status === 'copied' ? copiedLabel : status === 'error' ? 'Copy failed' : label}</span>
      </button>
      {status === 'error' && errorText && (
        <span role="alert" className="text-[11px] text-rose-700 dark:text-rose-300 leading-snug max-w-[240px]">
          {errorText}
        </span>
      )}
    </span>
  );
}
