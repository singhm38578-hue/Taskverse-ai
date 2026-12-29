import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { ViralShareCardButton } from './ViralShareCardModal';

export interface BusinessRoastData {
  title: string;
  verdict: string;
  burnScore: number;
  summary: string;
  turns: {
    speakerName: 'Orchestra Manager' | 'Signal Scout' | 'Growth Strategist';
    speakerRole: string;
    text: string;
  }[];
  fixes: {
    step: number;
    title: string;
    ownerAgent: 'Orchestra Manager' | 'Signal Scout' | 'Growth Strategist';
    detail: string;
  }[];
}

const ROAST_EXAMPLES = [
  'D2C protein chai brand for Indian Gen-Z sold via Instagram Reels',
  'AI wedding planner on WhatsApp for tier-2 Indian families',
  '60-minute doorstep laptop repair subscription for freelancers',
];

const SPEAKER_STYLES: Record<string, { border: string; badge: string; dot: string }> = {
  'Orchestra Manager': {
    border: 'border-violet-500/40 bg-violet-950/20',
    badge: 'text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-500',
  },
  'Signal Scout': {
    border: 'border-cyan-500/40 bg-cyan-950/20',
    badge: 'text-cyan-700 dark:text-cyan-300',
    dot: 'bg-cyan-500',
  },
  'Growth Strategist': {
    border: 'border-orange-500/40 bg-orange-950/20',
    badge: 'text-orange-700 dark:text-orange-300',
    dot: 'bg-orange-500',
  },
};

export function BusinessRoastPanel({
  workspaceId,
  agentNames,
  getAuthHeaders,
  onCreateFixTask,
  onClose,
}: {
  workspaceId: string;
  agentNames: string[];
  getAuthHeaders: () => Promise<Record<string, string>>;
  onCreateFixTask?: (fix: { title: string; detail: string; ownerAgent: string }) => void;
  onClose?: () => void;
}) {
  const [idea, setIdea] = useState('');
  const [language, setLanguage] = useState<'hinglish' | 'en-IN' | 'en-US' | 'hi-IN'>('hinglish');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roast, setRoast] = useState<BusinessRoastData | null>(null);
  const [addedSteps, setAddedSteps] = useState<number[]>([]);
  const [speaking, setSpeaking] = useState(false);

  const stopSpeech = () => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
    setSpeaking(false);
  };

  const handleReadAloud = () => {
    if (!roast) return;
    if (speaking) {
      stopSpeech();
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    stopSpeech();
    const script = [
      roast.title,
      roast.verdict,
      ...roast.turns.map((t) => `${t.speakerName}: ${t.text}`),
      '3-step actionable fix:',
      ...roast.fixes.map((f) => `Step ${f.step}: ${f.title}. ${f.detail}`),
    ].join('. ');
    const utter = new SpeechSynthesisUtterance(script);
    utter.lang = language === 'hi-IN' ? 'hi-IN' : 'en-IN';
    utter.rate = 1.02;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleRunRoast = async () => {
    const trimmed = idea.trim();
    if (trimmed.length < 5) {
      setError('Enter your business or startup idea (at least 5 characters).');
      return;
    }
    stopSpeech();
    setLoading(true);
    setError(null);
    setAddedSteps([]);
    try {
      const hdrs = await getAuthHeaders().catch(() => ({} as Record<string, string>));
      const res = await fetch('/api/meeting/roast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          idea: trimmed,
          language,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.roast) {
        setError(data?.error || 'Could not start AI Business Roast. Please try again.');
        return;
      }
      setRoast(data.roast as BusinessRoastData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error running roast.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-orange-300/70 dark:border-orange-500/40 bg-gradient-to-br from-orange-50 via-white to-rose-50 dark:from-[#1A0E0A] dark:via-[#0D1426] dark:to-[#180B18] p-5 sm:p-6 space-y-5 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
            <span aria-hidden="true">🔥</span>
            AI Business Roast &amp; Audit Mode
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            Pitch your idea. Get brutally honest feedback + a 3-step fix.
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Orchestra Manager, Signal Scout, and Growth Strategist debate flaws first in witty Hinglish/English, then hand you an actionable fix plan.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onClose();
            }}
            aria-label="Close roast panel"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Input area */}
      <div className="space-y-3">
        <textarea
          rows={3}
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          placeholder="Example: A hyperlocal subscription app delivering fresh home-cooked tiffins to PG students in Pune..."
          className="w-full rounded-xl border border-orange-300/80 dark:border-orange-500/35 bg-white dark:bg-[#090E1C] px-3.5 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
        />

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Try:</span>
          {ROAST_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setIdea(ex)}
              className="rounded-lg border border-orange-200 dark:border-orange-900/60 bg-white/80 dark:bg-[#0B1120] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:border-orange-500 cursor-pointer"
            >
              {ex.slice(0, 42)}…
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <label htmlFor="roast-lang" className="font-medium">
              Vibe / Language
            </label>
            <select
              id="roast-lang"
              value={language}
              onChange={(e) =>
                setLanguage(e.target.value as 'hinglish' | 'en-IN' | 'en-US' | 'hi-IN')
              }
              className="min-h-[40px] rounded-xl border border-slate-300 dark:border-[#23314F] bg-white dark:bg-[#090E1C] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            >
              <option value="hinglish">Hinglish (Mix)</option>
              <option value="en-IN">English (India)</option>
              <option value="en-US">English (US)</option>
              <option value="hi-IN">Hindi (हिन्दी)</option>
            </select>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunRoast()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-gradient-to-r from-orange-500 to-rose-600 hover:from-orange-400 hover:to-rose-500 disabled:opacity-60 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-orange-950/25 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Panel is roasting…
              </>
            ) : (
              <>
                <span aria-hidden="true">🔥</span>
                Roast My Business Idea
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Results */}
      {roast && (
        <div className="space-y-5 pt-4 border-t border-orange-200/80 dark:border-orange-900/40">
          {/* Verdict header */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-orange-300/70 dark:border-orange-500/40 bg-white/90 dark:bg-[#090E1C]/85 p-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-gradient-to-r from-orange-500 to-rose-600 px-2.5 py-1 text-xs font-bold text-white">
                  Burn Score: {roast.burnScore}/10
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {roast.title}
                </h3>
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                &ldquo;{roast.verdict}&rdquo;
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">{roast.summary}</p>
            </div>
            <button
              type="button"
              onClick={handleReadAloud}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              {speaking ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
              {speaking ? 'Stop Voice' : 'Listen'}
            </button>
          </div>

          {/* Debate transcript */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Live Panel Roast (Flaws First)
            </h4>
            <div className="space-y-2.5">
              {roast.turns.map((turn, idx) => {
                const style = SPEAKER_STYLES[turn.speakerName] || SPEAKER_STYLES['Orchestra Manager'];
                return (
                  <div
                    key={`${turn.speakerName}-${idx}`}
                    className={`rounded-xl border p-3.5 ${style.border}`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                      <span className={style.badge}>{turn.speakerName}</span>
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        · {turn.speakerRole}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                      {turn.text}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3-Step Actionable Fix */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              3-Step Actionable Fix
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {roast.fixes.map((fix) => {
                const added = addedSteps.includes(fix.step);
                return (
                  <div
                    key={fix.step}
                    className="rounded-xl border border-emerald-300/70 dark:border-emerald-700/40 bg-emerald-50/70 dark:bg-emerald-950/20 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                          {fix.step}
                        </span>
                        <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          {fix.ownerAgent}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {fix.title}
                      </div>
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {fix.detail}
                      </p>
                    </div>
                    {onCreateFixTask && (
                      <button
                        type="button"
                        disabled={added}
                        onClick={() => {
                          onCreateFixTask(fix);
                          setAddedSteps((prev) => [...prev, fix.step]);
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-800/60 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        {added ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        {added ? 'Added to Tasks' : 'Add as Task'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Viral Share Card Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-orange-200/70 dark:border-orange-900/40">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              Think your friends can survive the roast? Share your card!
            </span>
            <ViralShareCardButton
              payload={{
                kind: 'roast',
                title: roast.title,
                subtitle: roast.verdict,
                summary: roast.summary,
                scoreLabel: `🔥 Burn Score: ${roast.burnScore}/10`,
                highlights: roast.fixes.map((f) => `${f.title} — ${f.detail}`),
                agentNames,
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
