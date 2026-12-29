import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Code2,
  Compass,
  GitBranch,
  Headphones,
  Megaphone,
  PenTool,
  Rocket,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { AI_TEAM_TEMPLATES, AITeamTemplate } from '../data/aiTeamTemplates';
import { PageRoute } from '../types';
import { primaryButtonClass, secondaryButtonClass } from './ui';

interface WorkGoalOption {
  id: string;
  label: string;
  description: string;
  templateIds: string[];
  icon: React.ComponentType<{ className?: string }>;
}

const WORK_GOALS: WorkGoalOption[] = [
  {
    id: 'marketing',
    label: 'Marketing & Growth',
    description: 'Plan campaigns, write conversion copy, and analyze audience growth.',
    templateIds: ['tpl-team-marketing', 'tpl-team-growth', 'tpl-team-social'],
    icon: Megaphone,
  },
  {
    id: 'content',
    label: 'Content & Social Media',
    description: 'Draft articles, short-form scripts, and community replies.',
    templateIds: ['tpl-team-content', 'tpl-team-social', 'tpl-team-marketing'],
    icon: PenTool,
  },
  {
    id: 'support',
    label: 'Customer Support',
    description: 'Triage inquiries, draft accurate replies, and keep tone consistent.',
    templateIds: ['tpl-team-support', 'tpl-team-productivity'],
    icon: Headphones,
  },
  {
    id: 'sales',
    label: 'Sales & Lead Gen',
    description: 'Research prospects, prepare outreach drafts, and track follow-ups.',
    templateIds: ['tpl-team-sales', 'tpl-team-growth', 'tpl-team-research'],
    icon: TrendingUp,
  },
  {
    id: 'research',
    label: 'Research & Strategy',
    description: 'Synthesize market briefings, competitor snapshots, and action plans.',
    templateIds: ['tpl-team-research', 'tpl-team-growth'],
    icon: Search,
  },
  {
    id: 'engineering',
    label: 'Website & Product Dev',
    description: 'Spec features, review code architecture, and outline QA checklists.',
    templateIds: ['tpl-team-webdev', 'tpl-team-productivity'],
    icon: Code2,
  },
  {
    id: 'operations',
    label: 'Operations & Productivity',
    description: 'Organize SOPs, summarize weekly status, and automate recurring flows.',
    templateIds: ['tpl-team-productivity', 'tpl-team-support', 'tpl-team-research'],
    icon: Zap,
  },
  {
    id: 'personal',
    label: 'Personal Assistant',
    description: 'Manage daily priorities, prep meeting notes, and organize plans.',
    templateIds: ['tpl-team-personal', 'tpl-team-productivity'],
    icon: Briefcase,
  },
];

const TEMPLATE_ICONS: Record<AITeamTemplate['iconKey'], React.ComponentType<{ className?: string }>> = {
  megaphone: Megaphone,
  trending: TrendingUp,
  share: Share2,
  pen: PenTool,
  search: Search,
  headphones: Headphones,
  briefcase: Briefcase,
  code: Code2,
  zap: Zap,
  sparkles: Sparkles,
};

export function SmartOnboardingModal({
  open,
  onClose,
  onComplete,
  onLaunchTemplate,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
  onLaunchTemplate: (templateId: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedGoalId, setSelectedGoalId] = useState<string>('marketing');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedGoal = WORK_GOALS.find((g) => g.id === selectedGoalId) || WORK_GOALS[0];
  const recommendedTemplates = selectedGoal.templateIds
    .map((id) => AI_TEAM_TEMPLATES.find((t) => t.id === id))
    .filter((t): t is AITeamTemplate => Boolean(t));

  const finishAndClose = (destination?: PageRoute) => {
    onComplete();
    onClose();
    if (destination) onNavigate(destination);
  };

  const handleUseRecommended = (templateId: string) => {
    onComplete();
    onClose();
    onLaunchTemplate(templateId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] bg-white/95 dark:bg-[#0F1629]/95 backdrop-blur">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-400">
              Guided Setup · Step {step} of 4
            </div>
            <h2
              id="onboarding-title"
              className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {step === 1 && 'Welcome to TASKVERSE AI'}
              {step === 2 && 'What is your primary work goal?'}
              {step === 3 && 'Recommended AI Team Templates'}
              {step === 4 && 'Your First-Task Tutorial'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guided setup"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#17223B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 shrink-0 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step Progress Bar */}
        <div className="grid grid-cols-4 gap-1 px-5 sm:px-6 pt-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className={`h-1.5 rounded-full transition-colors ${
                n <= step ? 'bg-violet-600' : 'bg-slate-200 dark:bg-[#1E2942]'
              }`}
            />
          ))}
        </div>

        {/* Step Content */}
        <div className="p-5 sm:p-6 space-y-5">
          {step === 1 && (
            <div className="space-y-5">
              <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
                TASKVERSE AI is your workspace for building specialized AI teams, running structured
                automations, and keeping every critical action under human review.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-4 space-y-2">
                  <Sparkles className="h-5 w-5 text-violet-600 dark:text-violet-400" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    1. Build AI Teams
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Launch ready-made squads with a Team Manager and clear per-role instructions.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-4 space-y-2">
                  <GitBranch className="h-5 w-5 text-violet-600 dark:text-violet-400" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    2. Automate Flows
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Connect triggers, conditions, parallel AI steps, retries, and pause/resume controls.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-4 space-y-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    3. Stay in Control
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Approve outputs before release and see clearly when a run is Live AI Engine vs Simulated Demo.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#1E2942]">
                <button
                  type="button"
                  onClick={() => finishAndClose()}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 min-h-[40px] px-2 cursor-pointer"
                >
                  Skip setup for now
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className={primaryButtonClass()}
                >
                  Choose My Work Goal
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Pick the area you want help with first. We will recommend the best matching AI team
                templates for your workspace.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {WORK_GOALS.map((goal) => {
                  const Icon = goal.icon;
                  const active = selectedGoalId === goal.id;
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      onClick={() => setSelectedGoalId(goal.id)}
                      className={`text-left rounded-xl border p-4 min-h-[76px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 cursor-pointer ${
                        active
                          ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/25'
                          : 'border-slate-200 dark:border-[#1E2942] bg-slate-50/60 dark:bg-[#090E1C] hover:border-violet-500/60'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="h-9 w-9 rounded-lg bg-violet-600/10 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {goal.label}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">
                            {goal.description}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#1E2942]">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className={secondaryButtonClass()}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className={primaryButtonClass()}
                >
                  See Recommended Teams
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Compass className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>Matched for {selectedGoal.label}</span>
              </div>

              <div className="space-y-3">
                {recommendedTemplates.map((tpl) => {
                  const Icon = TEMPLATE_ICONS[tpl.iconKey] || Sparkles;
                  return (
                    <div
                      key={tpl.id}
                      className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-lg bg-violet-600/10 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {tpl.name}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {tpl.purpose}
                          </p>
                          <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {tpl.roles.map((r) => r.name).join(' · ')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUseRecommended(tpl.id)}
                        className={`${primaryButtonClass()} w-full sm:w-auto text-xs`}
                      >
                        <Rocket className="h-3.5 w-3.5" />
                        Use This Team
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#1E2942]">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className={secondaryButtonClass()}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Change Goal
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className={secondaryButtonClass()}
                >
                  First-Task Tutorial
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Follow these three quick steps to complete your first real AI task inside TASKVERSE AI:
              </p>

              <ol className="space-y-3">
                {[
                  {
                    n: 'Step 1',
                    title: 'Create or pick an AI Team',
                    body: 'Open AI Team Builder, choose a template or custom roles, edit task instructions if needed, and click Save & Launch.',
                  },
                  {
                    n: 'Step 2',
                    title: 'Assign a clear task objective',
                    body: 'Describe one concrete deliverable (for example: "Draft a 3-email product launch sequence") and assign it to an agent or your AI Manager.',
                  },
                  {
                    n: 'Step 3',
                    title: 'Run, validate & approve output',
                    body: 'Choose Live AI Engine (when configured) or Simulated Demo Mode, run the output quality check, then approve or revise before marking complete.',
                  },
                ].map((item) => (
                  <li
                    key={item.n}
                    className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-4 flex items-start gap-3"
                  >
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.n}: {item.title}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-[#1E2942]">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className={secondaryButtonClass()}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => finishAndClose('automation')}
                    className={secondaryButtonClass()}
                  >
                    <GitBranch className="h-4 w-4" />
                    Create Automation
                  </button>
                  <button
                    type="button"
                    onClick={() => finishAndClose('dashboard')}
                    className={secondaryButtonClass()}
                  >
                    Go to Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUseRecommended(recommendedTemplates[0]?.id || AI_TEAM_TEMPLATES[0].id)}
                    className={primaryButtonClass()}
                  >
                    <Sparkles className="h-4 w-4" />
                    Build First Team
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
