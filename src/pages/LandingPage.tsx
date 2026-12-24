import { ArrowRight, ShieldCheck, Users, GitBranch, Sparkles } from 'lucide-react';
import { PageRoute } from '../types';
import { HERO_IMAGE, COLLAB_IMAGE, FOUNDER_AVATAR } from '../data/seed';
import { SafeImage, primaryButtonClass } from '../components/ui';

export function LandingPage({
  onNavigate,
}: {
  onNavigate: (route: PageRoute) => void;
}) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#070B16] dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-[#1E2942] bg-[#F8FAFC]/95 dark:bg-[#070B16]/95 backdrop-blur">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            TASKVERSE AI
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#platform" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#workflows" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Workflows
            </a>
            <button
              type="button"
              onClick={() => onNavigate('marketplace')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Marketplace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Security
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pricing
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className={`${primaryButtonClass()} text-xs sm:text-sm`}
            >
              Open Console
            </button>
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <section className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-12 pb-10 lg:pt-16 lg:pb-14">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center py-2">
            <p className="text-xs font-medium text-violet-700 dark:text-violet-400">
              Global AI Workforce Operating System
            </p>
            <h1 className="mt-3 text-[clamp(2.25rem,4.2vw,3.65rem)] font-semibold leading-[1.08] tracking-tight text-slate-900 dark:text-slate-100">
              Build Your Team. Automate Your Work. Grow Together.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              Design structured digital workforces pairing specialist AI agents with human
              reviewers. Draft visual automations, enforce approval gates before external
              actions, and keep credit spend transparent across every workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('team-builder')}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-3 text-sm font-medium text-white hover:bg-violet-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Build My AI Team
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in or create account
              </button>
            </div>
            <p className="mt-5 text-xs text-slate-500 dark:text-slate-400">
              Free workspace tier · Local Demo Mode plus optional live Gemini AI &amp; BYOK support
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] sm:min-h-[380px] rounded-2xl overflow-hidden border border-slate-200 dark:border-[#1E2942] bg-[#0F1629]">
              <SafeImage
                src={HERO_IMAGE}
                alt="TASKVERSE AI operations command room overlooking a twilight skyline"
                fallbackTitle="TASKVERSE AI Global Command Architecture"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#070B16]/85 via-[#070B16]/25 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 text-slate-100">
                <div className="text-xs text-violet-300">Workspace Governance</div>
                <div className="mt-1 text-base font-medium leading-snug">
                  Every external action pauses behind explicit human approval before leaving your workspace.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Foundation Strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 pt-8 border-t border-slate-200 dark:border-[#1E2942]">
          {[
            { label: 'Starter Plan', value: '$0', note: 'Free workspace + local demo mode' },
            { label: 'Workspace Isolation', value: 'Role-Based', note: 'Owner, Admin, Manager & Member' },
            { label: 'Demo Task Credits', value: '100', note: 'Separated from live Gemini quota' },
            { label: 'AI Quota Guard', value: 'Queued', note: 'Sequential retries + encrypted BYOK' },
          ].map((stat) => (
            <div key={stat.label} className="space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</div>
              <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {stat.value}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{stat.note}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities Asymmetric Bento */}
      <section id="platform" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 border-t border-slate-200 dark:border-[#1E2942]">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Designed for operating teams, not casual chat threads
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Every workflow links role boundaries, credit caps, and human review checkpoints so
            startups and businesses can design reliable AI operations from day one.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-7 flex flex-col justify-between">
            <div>
              <Sparkles className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              <h3 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-100">
                01. Natural-Language AI Team Builder
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                Describe the business or department you want to run. The demo planner drafts an AI
                Manager alongside Research, Marketing, Design, Customer Support, and Business
                Analyst roles—complete with tool lists, permissions, and task limits for your
                explicit approval.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate('team-builder')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Open AI Team Builder
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-7 flex flex-col justify-between">
            <div>
              <GitBranch className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              <h3 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-100">
                02. Automation Studio
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Assemble Trigger, AI Agent, Condition, Approval, Action, and End nodes. Validate
                draft graphs structurally without faking live execution.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate('automation')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Open Automation Studio
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-7 flex flex-col justify-between">
            <div>
              <ShieldCheck className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              <h3 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-100">
                03. Security & Audit Center
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Enforce role-based permissions, track immutable workspace actions, and inspect
                server-side secret boundaries before connecting external tools.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate('security')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Inspect Security Center
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-7 flex flex-col justify-between">
            <div>
              <Users className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              <h3 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-100">
                04. Human + AI Collaboration Queue
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                Invite team members, assign Owner through Viewer roles, route AI-generated drafts
                for review, and approve or reject deliverables with reviewer notes recorded in your
                audit log.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => onNavigate('team')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Manage Human Team
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Human + AI Collaboration Feature Split */}
      <section id="workflows" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 border-t border-slate-200 dark:border-[#1E2942]">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-slate-200 dark:border-[#1E2942] bg-[#0F1629]">
            <SafeImage
              src={COLLAB_IMAGE}
              alt="Operations team reviewing structured workflows together"
              fallbackTitle="Human and AI Team Collaboration"
              className="w-full h-full min-h-[280px] object-cover"
            />
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Honest operational status at every step
            </h2>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
              TASKVERSE AI never fabricates background executions or claims an agent sent live
              emails without authorization. Every workflow, voice action, and agent run clearly
              separates simulated dry-runs from live server-queued Gemini execution.
            </p>
            <div className="mt-6 flex items-center gap-4 pt-6 border-t border-slate-200 dark:border-[#1E2942]">
              <SafeImage
                src={FOUNDER_AVATAR}
                alt="Rohan Mehta, Operations Lead"
                fallbackTitle="RM"
                className="h-11 w-11 rounded-full object-cover shrink-0 border border-slate-200 dark:border-[#2A3856]"
              />
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Built for accountable founders & operators
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Role-based reviews · Explicit spend caps · Local demo persistence active
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0B1120]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <div className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              TASKVERSE AI
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Build Your Team. Automate Your Work. Grow Together.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
            <button type="button" onClick={() => onNavigate('dashboard')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Dashboard</button>
            <button type="button" onClick={() => onNavigate('team-builder')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">AI Team Builder</button>
            <button type="button" onClick={() => onNavigate('marketplace')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Marketplace</button>
            <button type="button" onClick={() => onNavigate('security')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Security</button>
            <button type="button" onClick={() => onNavigate('pricing')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Pricing</button>
            <button type="button" onClick={() => onNavigate('help')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Help</button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Privacy</button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Terms</button>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            © 2026 TASKVERSE AI
          </div>
        </div>
      </footer>
    </div>
  );
}
