import React from 'react';
import { MicOff, WifiOff } from 'lucide-react';
import type { AvatarAppearanceConfig, MeetingAudioEngine, MeetingAvatarState } from '../types';
import {
  AVATAR_PALETTES,
  MANAGER_PALETTE,
  getAvatarPalette,
  hashIdentitySeed,
} from '../data/avatarIdentities';

export const MeetingAvatar: React.FC<{
  agentKey: string;
  name: string;
  role: string;
  isManager?: boolean;
  state: MeetingAvatarState;
  audioLevel?: number; // Real RMS 0..1 from AnalyserNode (or approximate cadence when browser_tts / preview)
  audioEngine?: MeetingAudioEngine | null;
  voiceName?: string;
  personalityLabel?: string;
  avatarConfig?: Partial<AvatarAppearanceConfig>;
  isSelectedTarget?: boolean;
  previewBadge?: string;
  onClick?: () => void;
  onSelect?: (agentKey: string) => void;
  compact?: boolean;
}> = React.memo(({
  agentKey,
  name,
  role,
  isManager = false,
  state,
  audioLevel = 0,
  audioEngine,
  voiceName,
  personalityLabel,
  avatarConfig,
  isSelectedTarget = false,
  previewBadge,
  onClick,
  onSelect,
  compact = false,
}) => {
  const seed = hashIdentitySeed(agentKey || name);
  const designId = avatarConfig?.designId || (isManager ? 'executive' : 'studio');
  const palette = avatarConfig?.paletteId
    ? getAvatarPalette(avatarConfig.paletteId, seed, isManager)
    : isManager
    ? MANAGER_PALETTE
    : AVATAR_PALETTES[seed % AVATAR_PALETTES.length];
  const hairStyle =
    typeof avatarConfig?.hairStyle === 'number'
      ? Math.max(0, Math.min(3, Math.floor(avatarConfig.hairStyle)))
      : seed % 4;
  const hasGlasses =
    typeof avatarConfig?.glasses === 'boolean' ? avatarConfig.glasses : isManager || seed % 2 === 0;
  const hasHeadset =
    typeof avatarConfig?.headset === 'boolean' ? avatarConfig.headset : true;

  const isSpeaking = state === 'speaking';
  const isResponding = state === 'responding';
  const isThinking = state === 'thinking';
  const isListening = state === 'listening';
  const isMuted = state === 'muted';
  const isDisconnected = state === 'disconnected';

  // Clamp real-time mouth openness (driven directly by Web Audio RMS amplitude when speaking)
  const clampedAmp = isSpeaking ? Math.max(0.08, Math.min(1, audioLevel)) : 0;
  const mouthHeight = isSpeaking ? 3 + clampedAmp * 13 : isResponding ? 5.5 : 2.5;
  const mouthWidth = isSpeaking ? 16 + clampedAmp * 10 : isResponding ? 20 : 18;
  const jawOffset = isSpeaking ? clampedAmp * 2.5 : isResponding ? 0.8 : 0;
  const headTilt = isListening
    ? -2.5
    : isThinking
    ? 2.2
    : isResponding
    ? -1.2
    : isSpeaking
    ? (clampedAmp - 0.3) * 3
    : 0;

  const ringColor = isSpeaking
    ? palette.accent
    : isResponding
    ? '#38bdf8'
    : isThinking
    ? '#c084fc'
    : isListening
    ? '#22d3ee'
    : isSelectedTarget
    ? '#a78bfa'
    : designId === 'cyber'
    ? palette.accent
    : 'rgba(148,163,184,0.22)';

  const statusLabel = isSpeaking
    ? 'Speaking'
    : isResponding
    ? 'Responding'
    : isThinking
    ? 'Thinking'
    : isListening
    ? 'Listening'
    : isMuted
    ? 'Muted'
    : isDisconnected
    ? 'Disconnected'
    : 'Ready';

  const syncCaption = isSpeaking
    ? previewBadge
      ? 'Preview animation'
      : audioEngine === 'gemini_tts'
      ? 'Audio-synced mouth'
      : 'Approx. animation'
    : isResponding
    ? 'Preparing voice reply…'
    : null;

  const clipId = `avatar-clip-${agentKey.replace(/[^a-zA-Z0-9_-]/g, '')}-${designId}`;

  return (
    <button
      type="button"
      onClick={onSelect ? () => onSelect(agentKey) : onClick}
      className={`group relative w-full text-left rounded-2xl border overflow-hidden transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060A14] ${
        isSpeaking
          ? 'border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_0_28px_-4px_rgba(16,185,129,0.55)]'
          : isResponding
          ? 'border-sky-400 ring-1 ring-sky-400/40 shadow-[0_0_22px_-6px_rgba(56,189,248,0.55)]'
          : isThinking
          ? 'border-violet-400 ring-1 ring-violet-400/40'
          : isListening
          ? 'border-cyan-400/70'
          : isSelectedTarget
          ? 'border-violet-500 ring-1 ring-violet-500/50'
          : isDisconnected
          ? 'border-dashed border-slate-700 grayscale opacity-65'
          : 'border-slate-800/90 hover:border-slate-600'
      }`}
      style={{
        background:
          designId === 'minimal'
            ? `radial-gradient(circle at 50% 30%, ${palette.bgFrom} 0%, ${palette.bgTo} 85%)`
            : `linear-gradient(155deg, ${palette.bgFrom} 0%, ${palette.bgTo} 100%)`,
      }}
      aria-label={`${name} (${role}) — ${statusLabel}`}
    >
      {/* Design-specific subtle backdrop */}
      {designId === 'cyber' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        />
      )}
      {designId === 'executive' && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-0.5 opacity-80"
          style={{ background: `linear-gradient(90deg, transparent, ${palette.accent}, transparent)` }}
        />
      )}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 25%, rgba(255,255,255,0.16) 0%, transparent 60%)',
        }}
      />

      {/* Top status text & optional role tag */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-3 pt-2.5">
        <span
          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${
            isSpeaking
              ? 'text-emerald-300'
              : isResponding
              ? 'text-sky-200'
              : isThinking
              ? 'text-violet-200'
              : isListening
              ? 'text-cyan-200'
              : isMuted
              ? 'text-amber-300'
              : isDisconnected
              ? 'text-slate-400'
              : 'text-slate-300'
          }`}
        >
          {(isSpeaking || isResponding || isThinking || isListening) && (
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isSpeaking
                  ? 'bg-emerald-400 motion-safe:animate-pulse'
                  : isResponding
                  ? 'bg-sky-300 motion-safe:animate-pulse'
                  : isThinking
                  ? 'bg-violet-300 motion-safe:animate-pulse'
                  : 'bg-cyan-300'
              }`}
            />
          )}
          {statusLabel}
        </span>

        {previewBadge ? (
          <span className="text-[10px] font-medium text-slate-200 whitespace-nowrap">
            {previewBadge}
          </span>
        ) : isSelectedTarget ? (
          <span className="rounded-md bg-violet-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap">
            Selected
          </span>
        ) : isManager ? (
          <span className="text-[10px] font-medium text-indigo-200 whitespace-nowrap">
            Lead Manager
          </span>
        ) : null}
      </div>

      {/* Animated Geometric-Portrait SVG Avatar */}
      <div className={`relative z-10 flex items-center justify-center ${compact ? 'py-2' : 'py-3 sm:py-4'}`}>
        <div className="relative flex items-center justify-center">
          {/* Dynamic halo ring reacting to real audio level */}
          <div
            className="pointer-events-none absolute rounded-full transition-transform duration-75"
            style={{
              width: compact ? 88 : 118,
              height: compact ? 88 : 118,
              border: `${designId === 'cyber' ? 2.5 : 2}px ${designId === 'cyber' ? 'dashed' : 'solid'} ${ringColor}`,
              boxShadow: isSpeaking
                ? `0 0 ${16 + clampedAmp * 26}px ${palette.glow}`
                : isResponding
                ? '0 0 20px rgba(56,189,248,0.5)'
                : isThinking
                ? `0 0 18px ${palette.glow}`
                : 'none',
              transform: isSpeaking
                ? `scale(${1 + clampedAmp * 0.14})`
                : isResponding
                ? 'scale(1.06)'
                : 'scale(1)',
            }}
          />

          <svg
            viewBox="0 0 140 140"
            className={`${compact ? 'w-20 h-20' : 'w-24 h-24 sm:w-28 sm:h-28'} select-none overflow-visible`}
            aria-hidden="true"
          >
            <defs>
              <clipPath id={clipId}>
                <circle cx="70" cy="70" r="58" />
              </clipPath>
            </defs>

            {/* Circular portrait backing */}
            <circle
              cx="70"
              cy="70"
              r="58"
              fill={designId === 'minimal' ? palette.bgTo : '#0b1120'}
              stroke={palette.accent}
              strokeOpacity={designId === 'executive' ? '0.65' : designId === 'cyber' ? '0.8' : '0.35'}
              strokeWidth={designId === 'executive' ? '2.4' : '1.5'}
            />

            <g clipPath={`url(#${clipId})`}>
              {/* Shoulders / collar */}
              <path
                d="M18 136 C22 104 44 96 70 96 C96 96 118 104 122 136 Z"
                fill={palette.suit}
              />
              {designId === 'executive' ? (
                <>
                  <path d="M52 96 L70 119 L88 96 Z" fill="#f8fafc" opacity="0.9" />
                  <path d="M66 104 L70 129 L74 104 L70 99 Z" fill={palette.accent} />
                </>
              ) : (
                <>
                  <path d="M54 96 L70 116 L86 96 Z" fill="#0f172a" opacity="0.7" />
                  <line x1="70" y1="116" x2="70" y2="136" stroke={palette.accent} strokeWidth="2.5" strokeOpacity="0.8" />
                </>
              )}

              {/* Cyber shoulder telemetry nodes */}
              {designId === 'cyber' && (
                <>
                  <circle cx="42" cy="116" r="2.6" fill={palette.accent} opacity="0.85" />
                  <circle cx="98" cy="116" r="2.6" fill={palette.accent} opacity="0.85" />
                  <line x1="42" y1="116" x2="56" y2="108" stroke={palette.accent} strokeWidth="1.2" opacity="0.6" />
                  <line x1="98" y1="116" x2="84" y2="108" stroke={palette.accent} strokeWidth="1.2" opacity="0.6" />
                </>
              )}

              {/* Head group with gentle tilt & speaking bounce */}
              <g
                style={{
                  transform: `rotate(${headTilt}deg) translateY(${isSpeaking ? -clampedAmp * 2 : isResponding ? -1.5 : 0}px)`,
                  transformOrigin: '70px 72px',
                  transition: 'transform 90ms ease-out',
                }}
              >
                {/* Neck */}
                <rect x="61" y="82" width="18" height="18" rx="6" fill={palette.skin} opacity="0.9" />

                {/* Ears */}
                <circle cx="42" cy="66" r="5.5" fill={palette.skin} />
                <circle cx="98" cy="66" r="5.5" fill={palette.skin} />

                {/* Optional headset */}
                {hasHeadset && (
                  <>
                    <path
                      d="M39 66 C39 36 101 36 101 66"
                      fill="none"
                      stroke={palette.accent}
                      strokeWidth="2.5"
                      strokeOpacity={isManager ? 0.95 : 0.65}
                    />
                    <rect x="36" y="61" width="6" height="12" rx="3" fill={palette.accent} />
                    <rect x="98" y="61" width="6" height="12" rx="3" fill={palette.accent} />
                    <path
                      d="M100 71 Q98 84 82 84"
                      fill="none"
                      stroke={isMuted ? '#f59e0b' : palette.accent}
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </>
                )}

                {/* Face shape */}
                <path
                  d="M44 58 C44 37 96 37 96 58 L96 69 C96 86 84 95 70 95 C56 95 44 86 44 69 Z"
                  fill={palette.skin}
                />

                {/* Subtle jaw expansion while speaking */}
                {(isSpeaking || isResponding) && (
                  <ellipse
                    cx="70"
                    cy={82 + jawOffset * 0.5}
                    rx="16"
                    ry={9 + jawOffset * 0.6}
                    fill={palette.skin}
                  />
                )}

                {/* Hair silhouettes (0..3) */}
                {hairStyle === 0 && (
                  <path
                    d="M42 58 C42 32 98 32 98 58 C94 46 82 42 70 43 C56 42 46 47 42 58 Z"
                    fill={palette.hair}
                  />
                )}
                {hairStyle === 1 && (
                  <path
                    d="M41 62 C38 34 94 28 99 56 C92 43 76 47 64 42 C52 44 45 50 41 62 Z"
                    fill={palette.hair}
                  />
                )}
                {hairStyle === 2 && (
                  <path
                    d="M43 56 C43 34 97 34 97 56 C90 48 80 46 70 46 C60 46 50 48 43 56 Z"
                    fill={palette.hair}
                  />
                )}
                {hairStyle === 3 && (
                  <path
                    d="M40 70 C36 33 104 33 100 70 C98 52 88 42 70 41 C52 42 42 52 40 70 Z"
                    fill={palette.hair}
                  />
                )}

                {/* Eyebrows */}
                <line
                  x1="53"
                  y1={isThinking ? 57 : isResponding ? 54 : 56}
                  x2="64"
                  y2={isThinking ? 55 : isResponding ? 54 : 56}
                  stroke={palette.hair}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="76"
                  y1={isThinking ? 55 : isResponding ? 54 : 56}
                  x2="87"
                  y2={isThinking ? 57 : isResponding ? 54 : 56}
                  stroke={palette.hair}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />

                {/* Eyes */}
                <circle cx="58.5" cy="64" r="3.2" fill="#0f172a" />
                <circle cx="59.5" cy="63" r="1" fill="#ffffff" />
                <circle cx="81.5" cy="64" r="3.2" fill="#0f172a" />
                <circle cx="82.5" cy="63" r="1" fill="#ffffff" />

                {/* Glasses / smart visor */}
                {hasGlasses && designId === 'cyber' && (
                  <g fill="rgba(56,189,248,0.14)" stroke={palette.accent} strokeWidth="1.8">
                    <rect x="47" y="58" width="46" height="12" rx="4" />
                    <line x1="70" y1="58" x2="70" y2="70" strokeOpacity="0.45" />
                  </g>
                )}
                {hasGlasses && designId !== 'cyber' && (
                  <g fill="none" stroke={palette.accent} strokeWidth="1.6" strokeOpacity="0.85">
                    <rect x="50" y="59" width="17" height="10" rx="3" />
                    <rect x="73" y="59" width="17" height="10" rx="3" />
                    <line x1="67" y1="64" x2="73" y2="64" />
                  </g>
                )}

                {/* Nose */}
                <path d="M70 67 L68 74 L72 74" fill="none" stroke="rgba(120,70,45,0.4)" strokeWidth="1.4" strokeLinecap="round" />

                {/* Mouth — real amplitude-driven opening & jaw sync */}
                {isSpeaking ? (
                  <g>
                    <ellipse
                      cx="70"
                      cy={81 + jawOffset * 0.45}
                      rx={mouthWidth / 2}
                      ry={mouthHeight / 2}
                      fill="#4c1d24"
                    />
                    <rect
                      x={70 - mouthWidth * 0.34}
                      y={81 + jawOffset * 0.45 - mouthHeight * 0.42}
                      width={mouthWidth * 0.68}
                      height={Math.min(3, mouthHeight * 0.32)}
                      rx="1.2"
                      fill="#f8fafc"
                      opacity="0.9"
                    />
                  </g>
                ) : isResponding ? (
                  <ellipse cx="70" cy="82" rx="8.5" ry="3.2" fill="#4c1d24" opacity="0.85" />
                ) : (
                  <path
                    d={isListening ? 'M62 81 Q70 84 78 81' : isThinking ? 'M63 82 L77 81' : 'M61 80 Q70 86 79 80'}
                    fill="none"
                    stroke="#7c3d3d"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                  />
                )}
              </g>

              {/* Thinking orbital dots */}
              {isThinking && (
                <g>
                  <circle cx="52" cy="24" r="3" fill="#c084fc">
                    <animate attributeName="opacity" values="0.2;1;0.2" dur="1.1s" repeatCount="indefinite" begin="0s" />
                  </circle>
                  <circle cx="70" cy="21" r="3.5" fill="#a78bfa">
                    <animate attributeName="opacity" values="0.2;1;0.2" dur="1.1s" repeatCount="indefinite" begin="0.25s" />
                  </circle>
                  <circle cx="88" cy="24" r="3" fill="#818cf8">
                    <animate attributeName="opacity" values="0.2;1;0.2" dur="1.1s" repeatCount="indefinite" begin="0.5s" />
                  </circle>
                </g>
              )}

              {/* Responding active pulse bar */}
              {isResponding && (
                <g>
                  <rect x="52" y="19" width="36" height="5" rx="2.5" fill="#38bdf8" opacity="0.4">
                    <animate attributeName="opacity" values="0.25;0.9;0.25" dur="0.9s" repeatCount="indefinite" />
                  </rect>
                </g>
              )}
            </g>
          </svg>

          {/* Muted / disconnected corner overlays */}
          {isMuted && (
            <span className="absolute -bottom-1 -right-1 rounded-full bg-amber-600 p-1.5 text-white shadow">
              <MicOff className="h-3 w-3" />
            </span>
          )}
          {isDisconnected && (
            <span className="absolute -bottom-1 -right-1 rounded-full bg-slate-700 p-1.5 text-slate-200 shadow">
              <WifiOff className="h-3 w-3" />
            </span>
          )}
        </div>
      </div>

      {/* Soundwave bar driven by real RMS amplitude */}
      {isSpeaking && (
        <div className="relative z-10 flex items-end justify-center gap-1 h-4 mb-1 px-4" aria-hidden="true">
          {[0.4, 0.75, 1, 0.85, 0.55, 0.9, 0.45].map((w, idx) => (
            <span
              key={idx}
              className="w-1 rounded-full transition-all duration-75"
              style={{
                height: `${Math.max(3, Math.round(clampedAmp * w * 16))}px`,
                backgroundColor: palette.accent,
              }}
            />
          ))}
        </div>
      )}

      {/* Footer identity plate */}
      <div className="relative z-10 px-3 pb-2.5 pt-1 bg-gradient-to-t from-black/55 to-transparent">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-white truncate">{name}</div>
            <div className="text-[11px] text-slate-300/90 truncate">{role}</div>
          </div>
          {voiceName && (
            <span className="text-[10px] font-mono text-slate-400 shrink-0 hidden sm:inline">
              {voiceName}
            </span>
          )}
        </div>
        {personalityLabel && !compact && (
          <div className="mt-0.5 text-[10px] text-violet-200/80 truncate">{personalityLabel}</div>
        )}
        {syncCaption && (
          <div
            className={`mt-0.5 text-[10px] truncate ${
              isResponding ? 'text-sky-300/90' : 'text-emerald-300/85'
            }`}
          >
            {syncCaption}
          </div>
        )}
      </div>
    </button>
  );
});
MeetingAvatar.displayName = 'MeetingAvatar';
