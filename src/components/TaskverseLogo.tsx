import React from 'react';

export type LogoVariant =
  | 'primary'
  | 'icon'
  | 'app-icon'
  | 'dark'
  | 'white'
  | 'mono';

/**
 * Geometric vector emblem fusing:
 * - Letter T (structured crossbar + vertical pillar)
 * - Multi-agent connected neural nodes (4 precision anchor nodes)
 * - Digital infinity loop (human + AI continuous collaboration)
 */
export function TaskverseLogoMark({
  size = 32,
  tone = 'color-dark',
  className = '',
}: {
  size?: number;
  tone?: 'color-dark' | 'color-light' | 'mono-dark' | 'mono-light';
  className?: string;
}) {
  const isMono = tone === 'mono-dark' || tone === 'mono-light';
  const isLightBg = tone === 'color-light' || tone === 'mono-light';
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');

  const stemColor = isMono
    ? isLightBg
      ? '#0A0A0A'
      : '#FFFFFF'
    : isLightBg
    ? '#0B1120'
    : '#FFFFFF';

  const barStroke = isMono
    ? isLightBg
      ? '#0A0A0A'
      : '#FFFFFF'
    : `url(#tv-bar-${uid})`;

  const loopStroke = isMono
    ? isLightBg
      ? '#0A0A0A'
      : '#FFFFFF'
    : `url(#tv-loop-${uid})`;

  const nodeLeft = isMono ? (isLightBg ? '#0A0A0A' : '#FFFFFF') : '#06B6D4';
  const nodeRight = isMono ? (isLightBg ? '#0A0A0A' : '#FFFFFF') : '#7C3AED';
  const nodeCenter = stemColor;
  const nodeBottom = isMono ? (isLightBg ? '#0A0A0A' : '#FFFFFF') : '#2563EB';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {!isMono && (
        <defs>
          <linearGradient id={`tv-bar-${uid}`} x1="12" y1="17" x2="52" y2="17" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isLightBg ? '#0B1120' : '#22D3EE'} />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
          <linearGradient id={`tv-loop-${uid}`} x1="10" y1="24" x2="54" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
      )}
      <path d="M16 17H48" stroke={barStroke} strokeWidth="4.6" strokeLinecap="round" />
      <path
        d="M21 26C15.5 26 12.5 29.8 12.5 34.2C12.5 38.6 15.8 42.4 21 42.4C27.2 42.4 30.2 37.5 32 34.2C33.8 30.9 36.8 26 43 26C48.2 26 51.5 29.8 51.5 34.2C51.5 38.6 48.5 42.4 43 42.4C36.8 42.4 33.8 37.5 32 34.2"
        stroke={loopStroke}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M32 17V49" stroke={stemColor} strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="16" cy="17" r="3.4" fill={nodeLeft} />
      <circle cx="48" cy="17" r="3.4" fill={nodeRight} />
      <circle cx="32" cy="17" r="3.6" fill={nodeCenter} />
      <circle cx="32" cy="49" r="3.4" fill={nodeBottom} />
    </svg>
  );
}

export function TaskverseLogo({
  size = 28,
  variant = 'auto',
  className = '',
}: {
  size?: number;
  variant?: 'auto' | 'dark' | 'light' | 'mono-dark' | 'mono-light';
  className?: string;
}) {
  if (variant === 'auto') {
    return (
      <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
        <TaskverseLogoMark size={size} tone="color-dark" className="hidden dark:block shrink-0" />
        <TaskverseLogoMark size={size} tone="color-light" className="block dark:hidden shrink-0" />
        <span className="font-display font-bold tracking-[0.06em] text-slate-900 dark:text-white whitespace-nowrap">
          TASKVERSE{' '}
          <span className="text-blue-600 dark:text-cyan-400 font-semibold">AI</span>
        </span>
      </span>
    );
  }

  const tone =
    variant === 'dark'
      ? 'color-dark'
      : variant === 'light'
      ? 'color-light'
      : variant === 'mono-dark'
      ? 'mono-dark'
      : 'mono-light';

  const textMain =
    variant === 'dark' || variant === 'mono-dark' ? 'text-white' : 'text-[#0B1120]';
  const textAccent =
    variant === 'dark'
      ? 'text-cyan-400'
      : variant === 'light'
      ? 'text-blue-600'
      : variant === 'mono-dark'
      ? 'text-white/80'
      : 'text-[#0A0A0A]';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <TaskverseLogoMark size={size} tone={tone} className="shrink-0" />
      <span className={`font-display font-bold tracking-[0.06em] whitespace-nowrap ${textMain}`}>
        TASKVERSE <span className={`font-semibold ${textAccent}`}>AI</span>
      </span>
    </span>
  );
}

/**
 * Generates standalone crisp vector SVG markup for instant download or 4K PNG export.
 */
export function buildTaskverseLogoSvg(variant: LogoVariant): string {
  const isMono = variant === 'mono';
  const isLight = variant === 'white' || variant === 'mono';
  const bg =
    variant === 'white' || variant === 'mono'
      ? '#FFFFFF'
      : variant === 'dark'
      ? '#050811'
      : '#070B16';

  const stem = isMono ? '#0A0A0A' : isLight ? '#0B1120' : '#FFFFFF';
  const wordColor = isMono ? '#0A0A0A' : isLight ? '#0B1120' : '#FFFFFF';
  const aiColor = isMono ? '#0A0A0A' : isLight ? '#2563EB' : '#22D3EE';
  const barPaint = isMono ? '#0A0A0A' : 'url(#tvBar)';
  const loopPaint = isMono ? '#0A0A0A' : 'url(#tvLoop)';
  const nodeL = isMono ? '#0A0A0A' : '#06B6D4';
  const nodeR = isMono ? '#0A0A0A' : '#7C3AED';
  const nodeB = isMono ? '#0A0A0A' : '#2563EB';

  const defs = isMono
    ? ''
    : `<defs>
    <linearGradient id="tvBar" x1="12" y1="17" x2="52" y2="17" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${isLight ? '#0B1120' : '#22D3EE'}" />
      <stop offset="100%" stop-color="#2563EB" />
    </linearGradient>
    <linearGradient id="tvLoop" x1="10" y1="24" x2="54" y2="44" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#22D3EE" />
      <stop offset="50%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#7C3AED" />
    </linearGradient>
  </defs>`;

  const markPaths = `
    <path d="M16 17H48" stroke="${barPaint}" stroke-width="4.6" stroke-linecap="round" />
    <path d="M21 26C15.5 26 12.5 29.8 12.5 34.2C12.5 38.6 15.8 42.4 21 42.4C27.2 42.4 30.2 37.5 32 34.2C33.8 30.9 36.8 26 43 26C48.2 26 51.5 29.8 51.5 34.2C51.5 38.6 48.5 42.4 43 42.4C36.8 42.4 33.8 37.5 32 34.2" stroke="${loopPaint}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M32 17V49" stroke="${stem}" stroke-width="4.2" stroke-linecap="round" />
    <circle cx="16" cy="17" r="3.4" fill="${nodeL}" />
    <circle cx="48" cy="17" r="3.4" fill="${nodeR}" />
    <circle cx="32" cy="17" r="3.6" fill="${stem}" />
    <circle cx="32" cy="49" r="3.4" fill="${nodeB}" />`;

  if (variant === 'icon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="512" height="512" fill="none">
  ${defs}
  <rect width="256" height="256" fill="#070B16" />
  <g transform="translate(32, 32) scale(3)">${markPaths}</g>
</svg>`;
  }

  if (variant === 'app-icon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="512" height="512" fill="none">
  ${defs}
  <rect width="256" height="256" rx="60" fill="#070B16" />
  <rect x="2" y="2" width="252" height="252" rx="58" stroke="#1E2942" stroke-width="4" />
  <g transform="translate(36, 36) scale(2.875)">${markPaths}</g>
</svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 200" width="1520" height="400" fill="none">
  ${defs}
  <rect width="760" height="200" fill="${bg}" />
  <g transform="translate(64, 36) scale(2)">${markPaths}</g>
  <text x="218" y="118" font-family="Plus Jakarta Sans, Inter, DM Sans, system-ui, sans-serif" font-size="60" font-weight="800" letter-spacing="4.5" fill="${wordColor}">TASKVERSE</text>
  <text x="615" y="118" font-family="Plus Jakarta Sans, Inter, DM Sans, system-ui, sans-serif" font-size="60" font-weight="700" letter-spacing="3" fill="${aiColor}">AI</text>
</svg>`;
}
