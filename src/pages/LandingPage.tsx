import {
  Activity,
  ArrowRight,
  Bot,
  Briefcase,
  Code2,
  Compass,
  FolderKanban,
  GitBranch,
  Headphones,
  Megaphone,
  PenTool,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { AIAgent, PageRoute, Project, WorkflowExecutionRecord } from '../types';
import { AI_TEAM_TEMPLATES, AITeamTemplate } from '../data/aiTeamTemplates';
import { HERO_IMAGE, COLLAB_IMAGE, FOUNDER_AVATAR } from '../data/seed';
import { MetaLine, SafeImage, formatTimeAgo, primaryButtonClass, secondaryButtonClass } from '../components/ui';
import { TaskverseLogo } from '../components/TaskverseLogo';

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

export function LandingPage({
  onNavigate,
  onUseTeamTemplate,
  onStartTeamBuilder,
  onStartRoast,
  onCreateAutomation,
  onStartOnboarding,
  agents = [],
  projects = [],
  workflowExecutions = [],
  isAuthenticated = false,
}: {
  onNavigate: (route: PageRoute) => void;
  onUseTeamTemplate?: (templateId: string) => void;
  onStartTeamBuilder?: () => void;
  onStartRoast?: () => void;
  onCreateAutomation?: () => void;
  onStartOnboarding?: () => void;
  agents?: AIAgent[];
  projects?: Project[];
  workflowExecutions?: WorkflowExecutionRecord[];
  isAuthenticated?: boolean;
}) {
  const handleStartBuilder = () => {
    if (onStartTeamBuilder) {
      onStartTeamBuilder();
    } else {
      onNavigate('team-builder');
    }
  };

  const handleCreateAutomation = () => {
    if (onCreateAutomation) {
      onCreateAutomation();
    } else {
      onNavigate('automation');
    }
  };

  const handleUseTemplate = (templateId: string) => {
    if (onUseTeamTemplate) {
      onUseTeamTemplate(templateId);
    } else {
      onNavigate('team-builder');
    }
  };

  const scrollToTeams = () => {
    const el = document.getElementById('ai-team-templates');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Show real workspace agents when available; otherwise show honest blueprint specialist roles from templates
  const showcaseAgents =
    agents.length > 0
      ? agents.slice(0, 6).map((a) => ({
          id: a.id,
          name: a.name,
          role: a.role,
          department: a.department,
          description: a.description,
          source: 'workspace' as const,
          templateId: undefined as string | undefined,
        }))
      : AI_TEAM_TEMPLATES.slice(0, 6).map((t) => ({
          id: t.roles[0].id,
          name: t.roles[0].name,
          role: t.roles[0].role,
          department: t.category,
          description: t.roles[0].description,
          source: 'template' as const,
          templateId: t.id,
        }));

  const recentProjects = projects.slice(0, 3);
  const recentAutomations = workflowExecutions.slice(0, 4);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F8FAFC] text-slate-900 dark:bg-[#070B16] dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-[#1E2942] bg-[#F8FAFC]/95 dark:bg-[#070B16]/95 backdrop-blur">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
          >
            <TaskverseLogo size={28} variant="auto" className="text-base" />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#ai-team-templates" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              AI Teams
            </a>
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
              onClick={() => onNavigate('pricing')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pricing
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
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

      {/* Hero Split — Build Your AI Team in Minutes */}
      <section className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-12 pb-10 lg:pt-16 lg:pb-14">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center py-2">
            <p className="text-xs font-semibold tracking-wide text-violet-700 dark:text-violet-400">
              Global AI Workforce Operating System
            </p>
            <h1 className="mt-3 text-[clamp(2.25rem,4.4vw,3.75rem)] font-semibold leading-[1.06] tracking-tight text-slate-900 dark:text-slate-100">
              Build Your AI Team in Minutes
            </h1>
            <p className="mt-5 text-base sm:text-lg leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              Create intelligent AI teams, assign roles, automate tasks, and get work done together.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => (onStartRoast ? onStartRoast() : onNavigate('meeting-room'))}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-orange-500 to-rose-600 px-5 py-3 min-h-[44px] text-sm font-semibold text-white shadow-lg shadow-orange-950/30 hover:from-orange-400 hover:to-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span aria-hidden="true">🔥</span>
                Roast My Business Idea
              </button>
              <button
                type="button"
                onClick={handleStartBuilder}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-5 py-3 min-h-[44px] text-sm font-semibold text-white hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Build Your AI Team
              </button>
              <button
                type="button"
                onClick={handleCreateAutomation}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#0F1629] px-5 py-3 min-h-[44px] text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <GitBranch className="h-4 w-4" />
                Create Automation
              </button>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={scrollToTeams}
                className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 hover:text-violet-700 dark:hover:text-violet-400 cursor-pointer"
              >
                Explore AI Teams
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              {onStartOnboarding && (
                <>
                  <button
                    type="button"
                    onClick={onStartOnboarding}
                    className="inline-flex items-center gap-1 font-medium text-violet-700 dark:text-violet-400 hover:underline underline-offset-4 cursor-pointer"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    Start Guided Setup
                  </button>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                </>
              )}
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="font-medium text-slate-600 dark:text-slate-300 hover:text-violet-700 dark:hover:text-violet-400 hover:underline underline-offset-4 cursor-pointer"
              >
                {isAuthenticated ? 'Go to Workspace' : 'Sign in or create account'}
              </button>
            </div>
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
            { label: 'Ready-Made AI Teams', value: '10', note: 'One-click templates with specialist roles' },
            { label: 'Workspace Isolation', value: 'Role-Based', note: 'Owner, Admin, Manager & Member' },
            { label: 'Starter Plan', value: '$0', note: 'Free workspace + local demo mode' },
            { label: 'AI Execution Engine', value: 'Real', note: 'Queued AI Engine + honest dry-runs' },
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

      {/* Ready-Made AI Team Templates (10 Teams) */}
      <section
        id="ai-team-templates"
        className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 border-t border-slate-200 dark:border-[#1E2942] scroll-mt-16"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-400">
              Ready-Made AI Team Templates
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Launch a specialized AI team in seconds
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Every template comes with an AI Team Manager, pre-scoped specialist roles, clear instructions, and human approval guardrails. Customize any role before launch.
            </p>
          </div>
          <button
            type="button"
            onClick={handleStartBuilder}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-700 dark:text-violet-400 hover:underline shrink-0 cursor-pointer"
          >
            Build a custom team
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {AI_TEAM_TEMPLATES.map((tpl) => {
            const Icon = TEMPLATE_ICONS[tpl.iconKey] || Sparkles;
            return (
              <article
                key={tpl.id}
                className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-5 flex flex-col justify-between hover:border-violet-500/70 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-9 w-9 rounded-lg bg-violet-600/10 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {tpl.roles.length} roles
                    </span>
                  </div>

                  <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {tpl.name}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {tpl.purpose}
                  </p>

                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-[#1E2942] space-y-1">
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Included roles
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                      {tpl.roles.map((r) => (
                        <li key={r.id} className="truncate">
                          • {r.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleUseTemplate(tpl.id)}
                  className={`${primaryButtonClass()} w-full mt-5 text-xs`}
                >
                  Use Template
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </article>
            );
          })}
        </div>
      </section>

      {/* Explore AI Agents */}
      <section className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 border-t border-slate-200 dark:border-[#1E2942]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-400">
              Explore AI Agents
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {agents.length > 0 ? 'Agents in your active workspace' : 'Specialist AI roles ready to launch'}
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              {agents.length > 0
                ? 'Inspect configured AI agents, customize their task instructions, or assign work directly.'
                : 'Preview core specialist roles included in our ready-made templates. Customize instructions before launch.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('agents')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-700 dark:text-violet-400 hover:underline shrink-0 cursor-pointer"
          >
            Open My AI Agents
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {showcaseAgents.map((ag) => (
            <div
              key={ag.id}
              className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="h-9 w-9 rounded-lg bg-violet-600/10 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                    <Bot className="h-4 w-4" />
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    {ag.department}
                  </span>
                </div>
                <h3 className="mt-3.5 text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {ag.name}
                </h3>
                <div className="mt-0.5 text-xs font-medium text-violet-700 dark:text-violet-400 truncate">
                  {ag.role}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                  {ag.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  ag.source === 'template' && ag.templateId
                    ? handleUseTemplate(ag.templateId)
                    : onNavigate('agents')
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline w-fit min-h-[36px] cursor-pointer"
              >
                {ag.source === 'template' ? 'Launch role via template' : 'Inspect agent'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Live Workspace Pulse: Recent Projects & Automation Activity */}
      <section className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 border-t border-slate-200 dark:border-[#1E2942]">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Projects */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FolderKanban className="h-4.5 w-4.5 text-violet-600 dark:text-violet-400" />
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Recent Projects
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('projects')}
                  className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All projects
                </button>
              </div>
              {recentProjects.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-slate-300 dark:border-[#2A3856] p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {isAuthenticated ? 'No projects created yet' : 'Sign in to view your workspace projects'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Launch an AI team or create a project to organize deliverables and review queues.
                  </p>
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {recentProjects.map((proj) => (
                    <div key={proj.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {proj.name}
                        </div>
                        <div className="mt-0.5">
                          <MetaLine items={[proj.status, formatTimeAgo(proj.createdAt)]} />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('projects')}
                        className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline shrink-0 cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className={`${secondaryButtonClass()} w-full sm:w-auto self-start`}
            >
              <Plus className="h-4 w-4" />
              {recentProjects.length === 0 ? 'Create Your First Project' : 'Manage Projects'}
            </button>
          </div>

          {/* Recent Automation Activity */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Activity className="h-4.5 w-4.5 text-violet-600 dark:text-violet-400" />
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Recent Automation Activity
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('workflows')}
                  className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Workflows
                </button>
              </div>
              {recentAutomations.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-slate-300 dark:border-[#2A3856] p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {isAuthenticated ? 'No automation runs recorded yet' : 'Automation logs appear once you run a workflow'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Build sequential or parallel workflows with retries, conditions, and human approvals.
                  </p>
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {recentAutomations.map((run) => (
                    <div key={run.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {run.workflowName}
                        </div>
                        <div className="mt-0.5">
                          <MetaLine
                            items={[
                              run.executionStrategy === 'parallel' ? 'Parallel Waves' : 'Sequential',
                              run.executionMode === 'demo_simulated' ? 'Simulated' : 'Live AI',
                              formatTimeAgo(run.startedAt),
                            ]}
                          />
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          run.status === 'Completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : run.status === 'Failed' || run.status === 'Blocked'
                            ? 'text-rose-700 dark:text-rose-400'
                            : run.status === 'Waiting Approval' || run.status === 'Paused'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-violet-700 dark:text-violet-400'
                        }`}
                      >
                        {run.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleCreateAutomation}
              className={`${secondaryButtonClass()} w-full sm:w-auto self-start`}
            >
              <GitBranch className="h-4 w-4" />
              Create Automation
            </button>
          </div>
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
                01. Guided AI Team Builder & Dashboard
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                Name your team, pick a category and goal, customize AI roles, designate a Team
                Leader, and launch into a live Team Dashboard to assign individual or whole-team
                tasks with real execution progress.
              </p>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={handleStartBuilder}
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
                Assemble Trigger, AI Agent, Condition, Approval, Action, and End nodes with
                conditional branching and prompt-to-workflow generation.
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
              separates simulated dry-runs from live server-queued AI Engine execution.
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
                  Role-based reviews · Explicit spend caps · Cloud Firestore & Local Demo sync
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
            <div className="inline-flex items-center">
              <TaskverseLogo size={24} variant="auto" className="text-sm" />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Build Your Team. Automate Your Work. Grow Together.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
            <button type="button" onClick={() => onNavigate('dashboard')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Dashboard</button>
            <button type="button" onClick={handleStartBuilder} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">AI Team Builder</button>
            <button type="button" onClick={() => onNavigate('marketplace')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Marketplace</button>
            <button type="button" onClick={() => onNavigate('security')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Security</button>
            <button type="button" onClick={() => onNavigate('brand-kit')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Brand Kit</button>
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
