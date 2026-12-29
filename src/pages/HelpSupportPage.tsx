import { ArrowLeft, HelpCircle, KeyRound, Mic, ShieldCheck, Users } from 'lucide-react';
import { PageRoute } from '../types';
import { NoticeStrip, cardClass, primaryButtonClass, secondaryButtonClass } from '../components/ui';

export function HelpSupportPage({
  onNavigate,
  embedded = false,
}: {
  onNavigate: (route: PageRoute) => void;
  embedded?: boolean;
}) {
  const faqs = [
    {
      icon: Users,
      q: 'Why does Google Sign-In show an unauthorized domain error?',
      a: 'Add your deployed domain under Firebase Console → Authentication → Settings → Authorized domains, and verify Email/Password and Google providers are enabled under Sign-in method.',
    },
    {
      icon: ShieldCheck,
      q: 'Where is my workspace data stored right now?',
      a: 'When signed in with Firebase Auth and hardened rules are deployed, Workspaces, Members, Projects, Tasks, Team Chat, Notifications, Reviews, Invitations, and Activity Logs sync in real time with Cloud Firestore. A safe one-time migrator copies existing local data without deleting the backup until verified. Demo Mode stays local; task comments, agents, and workflows remain local or server-stored.',
    },
    {
      icon: KeyRound,
      q: 'How do I avoid HTTP 429 rate-limit or quota errors?',
      a: 'All live AI calls share a sequential server queue with spacing between calls. You can also connect your own AI Engine API key (BYOK) inside Settings → API Key Settings. Keys are validated server-side and encrypted with AES-256-GCM.',
    },
    {
      icon: Mic,
      q: 'Why is microphone input unavailable in my browser?',
      a: 'Speech recognition requires Web Speech API support (available in modern Chrome/Edge on HTTPS). If your browser does not support it, use the built-in text input fallback in the Voice Command Center.',
    },
  ];

  const content = (
    <div className="space-y-6">
      {!embedded && (
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to home
        </button>
      )}

      <div className={`${cardClass()} p-7 sm:p-9 space-y-6`}>
        <div className="flex items-start gap-3">
          <HelpCircle className="h-6 w-6 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Help & Support
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Quick answers for setting up authentication, live AI Engine execution, BYOK keys,
              and voice commands.
            </p>
          </div>
        </div>

        <NoticeStrip
          tone="info"
          title="Before Public Launch"
          message="Dedicated support ticketing and automated email responses are not connected yet. Before inviting external customers, configure your official support email address and verify Firebase Auth authorized domains."
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {faqs.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.q}
                className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#0B1120] p-5 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Icon className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
                  <span>{item.q}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.a}
                </p>
              </div>
            );
          })}
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={primaryButtonClass()}
          >
            Open Settings & BYOK
          </button>
          <button
            type="button"
            onClick={() => onNavigate('usage')}
            className={secondaryButtonClass()}
          >
            Check AI Usage & Queue
          </button>
          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="text-xs text-slate-600 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 ml-auto cursor-pointer"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onNavigate('terms')}
            className="text-xs text-slate-600 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 cursor-pointer"
          >
            Terms of Service
          </button>
        </div>
      </div>
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B16] px-5 sm:px-8 py-10">
      <div className="max-w-4xl mx-auto">{content}</div>
    </div>
  );
}
