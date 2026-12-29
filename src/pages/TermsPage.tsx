import { ArrowLeft, FileText } from 'lucide-react';
import { PageRoute } from '../types';
import { cardClass } from '../components/ui';

export function TermsPage({
  onNavigate,
  embedded = false,
}: {
  onNavigate: (route: PageRoute) => void;
  embedded?: boolean;
}) {
  const sections = [
    {
      title: '1. Service Scope & Preview Status',
      body: 'TASKVERSE AI provides workspace planning, AI team coordination, visual automation drafting, voice command workflows, and governance tools. Features explicitly marked Demo, Preview Only, or Coming Soon (including paid Growth and Enterprise billing tiers) are not commercially billed.',
    },
    {
      title: '2. Accounts & Workspace Governance',
      body: 'You are responsible for keeping your sign-in credentials secure and assigning accurate workspace roles (Owner, Admin, Manager, Member). You must not attempt to bypass authentication, probe other workspaces, or exceed platform rate limits.',
    },
    {
      title: '3. Human Approval for High-Impact Actions',
      body: 'AI agents assist with planning, drafting, and analysis only. You must independently review outputs and provide explicit human confirmation before sending external emails or messages, deleting records, spending funds, publishing content, or changing security settings.',
    },
    {
      title: '4. Bring Your Own Key (BYOK) Responsibility',
      body: 'If you supply a personal AI Engine API key, you remain solely responsible for compliance with your AI provider terms of service, API quotas, and any usage charges billed directly by your provider. TASKVERSE AI does not guarantee free or ₹0 usage unless verified directly in your provider billing console.',
    },
    {
      title: '5. Availability & Quota Limits',
      body: 'Live AI requests run through a shared sequential server queue with per-user and per-workspace hourly limits. Upstream rate limits (HTTP 429) or daily quota exhaustion may temporarily pause live AI execution without fabricating fallback answers.',
    },
    {
      title: '6. Changes to These Terms',
      body: 'These terms will be updated as commercial billing, persistent multi-device Firestore sync, and dedicated support SLAs launch. Continued use after updates indicates acceptance of the revised terms.',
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
          <FileText className="h-6 w-6 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Terms of Service
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Last updated: December 24, 2026 · Public Launch Readiness Draft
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
            onClick={() => onNavigate('privacy')}
            className="hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 cursor-pointer"
          >
            Privacy Policy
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
