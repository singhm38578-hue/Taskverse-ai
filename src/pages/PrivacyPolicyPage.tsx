import { ArrowLeft, Shield } from 'lucide-react';
import { PageRoute } from '../types';
import { cardClass } from '../components/ui';

export function PrivacyPolicyPage({
  onNavigate,
  embedded = false,
}: {
  onNavigate: (route: PageRoute) => void;
  embedded?: boolean;
}) {
  const sections = [
    {
      title: '1. Information We Process',
      body: 'When you sign in with Firebase Authentication (Email/Password or Google), we receive your Firebase UID, display name, email address, and optional profile photo URL. When you use Local Demo Mode, workspace data stays in your browser localStorage and is never uploaded to cloud servers unless you trigger a live AI action.',
    },
    {
      title: '2. Workspace Data & Storage',
      body: 'When signed in with Firebase Auth and authorized Firestore security rules are deployed (project taskverse-ai-118c5), Workspaces, Members, Projects, Tasks, Team Chat, Notifications, Reviews, Invitations, Activity Logs, and Voice Conversations sync with Cloud Firestore. Demo Mode and unmigrated local backups remain in browser localStorage; task comments, agents, and workflows currently use local or server storage.',
    },
    {
      title: '3. AI Requests & Bring Your Own Key (BYOK)',
      body: 'Live AI requests pass through our centralized server-side AI Engine gateway so platform credentials remain hidden from browser code. If you connect a personal AI Engine API key (BYOK), it is validated on the server and encrypted using AES-256-GCM. Raw keys are never written to Firestore, logged, or sent back to the browser.',
    },
    {
      title: '4. Voice Recognition & Microphone Access',
      body: 'Voice input uses your browser’s built-in Web Speech API (SpeechRecognition / webkitSpeechRecognition) and SpeechSynthesis only when you activate the microphone or spoken reply controls. Audio processing depends on your browser vendor.',
    },
    {
      title: '5. Usage Monitoring & Cookies',
      body: 'TASKVERSE AI does not embed third-party advertising trackers or marketing cookies. Basic route-view counters and sanitized client error logs (with credentials redacted) are held in memory for diagnostics only.',
    },
    {
      title: '6. Data Control & Removal',
      body: 'You can remove your connected BYOK key immediately from Settings, clear local workspace demo data from Settings, or sign out at any time. To request deletion of your Firebase Auth account or Firestore records before full self-service deletion launches, contact the workspace administrator.',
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
          <Shield className="h-6 w-6 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Privacy Policy
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Last updated: December 24, 2026 · Applies to TASKVERSE AI web application
            </p>
          </div>
        </div>

        <div className="space-y-5">
          {sections.map((section) => (
            <section key={section.title} className="space-y-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {section.title}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {section.body}
              </p>
            </section>
          ))}
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-[#1E2942] flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={() => onNavigate('terms')}
            className="hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 cursor-pointer"
          >
            Terms of Service
          </button>
          <button
            type="button"
            onClick={() => onNavigate('help')}
            className="hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 cursor-pointer"
          >
            Help & Support
          </button>
        </div>
      </div>
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B16] px-5 sm:px-8 py-10">
      <div className="max-w-3xl mx-auto">{content}</div>
    </div>
  );
}
