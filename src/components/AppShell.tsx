import React, { useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Sparkles,
  Bot,
  CheckSquare,
  GitBranch,
  History,
  Users,
  Store,
  BarChart3,
  ShieldCheck,
  Settings,
  CreditCard,
  Sun,
  Moon,
  Menu,
  X,
  LogOut,
  ChevronRight,
  UserCheck,
  BrainCircuit,
  Activity,
  Briefcase,
  MessageSquare,
  ClipboardCheck,
  Bell,
  MailPlus,
  Stethoscope,
  Mic,
  HelpCircle,
  Plug,
  Gauge,
  Globe2,
  Video,
  TrendingUp,
  Share2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { PageRoute, UserAccount, Workspace } from '../types';
import { TaskverseLogo } from './TaskverseLogo';
import { QUOTA_FALLBACK_MESSAGE, retryLiveAi, useByokState } from '../lib/byokClient';

interface NavGroup {
  label: string;
  items: { route: PageRoute; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { route: 'command-center', label: 'Command Center', icon: Gauge },
      { route: 'voice-command', label: 'Voice Command', icon: Mic },
      { route: 'meeting-room', label: 'Meeting Room', icon: Video },
      { route: 'ai-manager', label: 'AI Manager', icon: BrainCircuit },
      { route: 'workspaces', label: 'Workspaces', icon: FolderKanban },
      { route: 'team-builder', label: 'AI Team Builder', icon: Sparkles },
      { route: 'agents', label: 'My AI Agents', icon: Bot },
      { route: 'self-improving', label: 'Self-Improving AI', icon: TrendingUp },
      { route: 'tasks', label: 'Task Manager', icon: CheckSquare },
    ],
  },
  {
    label: 'Collaboration',
    items: [
      { route: 'collaboration-hub', label: 'Collaboration Hub', icon: Globe2 },
      { route: 'projects', label: 'Projects', icon: Briefcase },
      { route: 'reviews', label: 'Reviews', icon: ClipboardCheck },
      { route: 'team-chat', label: 'Team Chat', icon: MessageSquare },
      { route: 'notifications', label: 'Notifications', icon: Bell },
      { route: 'invitations', label: 'Invitations', icon: MailPlus },
      { route: 'team', label: 'Members', icon: Users },
    ],
  },
  {
    label: 'Execution & Flows',
    items: [
      { route: 'workflows', label: 'Workflow Dashboard', icon: Activity },
      { route: 'workflow-doctor', label: 'Workflow Doctor', icon: Stethoscope },
      { route: 'automation', label: 'Automation Studio', icon: GitBranch },
      { route: 'execution-logs', label: 'Execution History', icon: Activity },
      { route: 'history', label: 'Workflow History', icon: History },
      { route: 'social-command-center', label: 'Social Command Center', icon: Share2 },
      { route: 'integrations', label: 'Integrations Center', icon: Plug },
      { route: 'marketplace', label: 'Marketplace', icon: Store },
    ],
  },
  {
    label: 'Governance',
    items: [
      { route: 'usage', label: 'Usage & Cost', icon: BarChart3 },
      { route: 'security', label: 'Security Center', icon: ShieldCheck },
      { route: 'pricing', label: 'Pricing', icon: CreditCard },
      { route: 'settings', label: 'Settings', icon: Settings },
      { route: 'help', label: 'Help & Support', icon: HelpCircle },
    ],
  },
];

const ROUTE_TITLES: Record<PageRoute, string> = {
  landing: 'Home',
  auth: 'Sign In',
  dashboard: 'Dashboard',
  'command-center': 'Command Center',
  'voice-command': 'Voice Command Center',
  'meeting-room': 'AI Avatar Meeting Room',
  'ai-manager': 'AI Manager',
  workspaces: 'My Workspaces',
  'team-builder': 'AI Team Builder',
  agents: 'My AI Agents',
  'agent-details': 'Agent Details',
  'self-improving': 'Self-Improving AI Workforce',
  'social-command-center': 'Social Media Command Center',
  tasks: 'Task Manager',
  'task-details': 'Task Details',
  projects: 'Projects',
  'collaboration-hub': 'Global Collaboration Hub',
  'project-details': 'Project Details',
  'team-chat': 'Team Chat',
  reviews: 'Human Reviews',
  notifications: 'Notifications',
  invitations: 'Invitations',
  automation: 'Automation Studio',
  workflows: 'Workflow Dashboard',
  'workflow-doctor': 'AI Workflow Doctor',
  history: 'Workflow History',
  'execution-logs': 'Execution History',
  team: 'Human Team Management',
  marketplace: 'Agent Marketplace',
  usage: 'Usage and Cost',
  security: 'Security Center',
  integrations: 'Integrations Center',
  settings: 'User Settings',
  pricing: 'Pricing',
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
  'brand-kit': 'Brand Identity & Logo Kit',
  help: 'Help & Support',
};

export function AppShell({
  activeRoute,
  onNavigate,
  workspaces,
  activeWorkspace,
  onSwitchWorkspace,
  user,
  onSignOut,
  theme,
  onToggleTheme,
  unreadNotifications = 0,
  pendingReviews = 0,
  onOpenByokModal,
  children,
}: {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  onSwitchWorkspace: (id: string) => void;
  user: UserAccount | null;
  onSignOut: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  unreadNotifications?: number;
  pendingReviews?: number;
  onOpenByokModal?: () => void;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const byok = useByokState();

  const demoRemaining = Math.max(0, activeWorkspace.demoCreditsTotal - activeWorkspace.demoCreditsUsed);
  const creditPct = Math.min(
    100,
    Math.round((activeWorkspace.demoCreditsUsed / Math.max(1, activeWorkspace.demoCreditsTotal)) * 100)
  );

  const handleNav = (route: PageRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-[#1E2942] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('landing')}
          className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
        >
          <TaskverseLogo size={26} variant="auto" className="text-sm" />
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#17223B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2942]">
        <label
          htmlFor="ws-switcher"
          className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
        >
          Active Workspace
        </label>
        <select
          id="ws-switcher"
          value={activeWorkspace.id}
          onChange={(e) => onSwitchWorkspace(e.target.value)}
          className="w-full rounded-lg border border-slate-200 dark:border-[#2A3856] bg-slate-50 dark:bg-[#090E1C] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-violet-500 focus:outline-none cursor-pointer"
        >
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name}
            </option>
          ))}
        </select>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeRoute === item.route ||
                  (item.route === 'agents' && activeRoute === 'agent-details') ||
                  (item.route === 'projects' && activeRoute === 'project-details') ||
                  (item.route === 'tasks' && activeRoute === 'task-details');
                const count =
                  item.route === 'notifications'
                    ? unreadNotifications
                    : item.route === 'reviews'
                    ? pendingReviews
                    : 0;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleNav(item.route)}
                    className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 lg:py-2 min-h-[42px] lg:min-h-0 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 cursor-pointer ${
                      isActive
                        ? 'bg-violet-600/12 text-violet-700 dark:bg-violet-500/18 dark:text-violet-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#141E36] dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0 opacity-85" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {count > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-violet-700 dark:text-violet-300">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-[#1E2942] space-y-3 shrink-0">
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {activeWorkspace.plan}
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {demoRemaining}/{activeWorkspace.demoCreditsTotal}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1E2942] overflow-hidden">
            <div
              className="h-full rounded-full bg-violet-600 transition-all"
              style={{ width: `${creditPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
            Demo credits remaining · Live AI credits: 0
          </p>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
          {user ? (
            <>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {user.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {user.authMode === 'firebase_auth'
                    ? 'Firebase Auth'
                    : user.authMode === 'local_session'
                    ? 'Session active'
                    : 'Demo session'}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-10 w-10 lg:h-8 lg:w-8 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#17223B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 shrink-0 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 min-h-[40px] lg:min-h-[34px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#17223B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Sign in or register
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <button type="button" onClick={() => handleNav('privacy')} className="py-1 px-0.5 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer">Privacy</button>
          <span>·</span>
          <button type="button" onClick={() => handleNav('terms')} className="py-1 px-0.5 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer">Terms</button>
          <span>·</span>
          <button type="button" onClick={() => handleNav('brand-kit')} className="py-1 px-0.5 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer">Brand</button>
          <span>·</span>
          <button type="button" onClick={() => handleNav('help')} className="py-1 px-0.5 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer">Help</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-hidden flex bg-[#F8FAFC] text-slate-900 dark:bg-[#070B16] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0B1120] z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-white dark:bg-[#0B1120] border-r border-slate-200 dark:border-[#1E2942] z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 dark:border-[#1E2942] bg-white/95 dark:bg-[#070B16]/95 backdrop-blur px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#17223B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                {activeWorkspace.name}
              </span>
              <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {ROUTE_TITLES[activeRoute]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenByokModal && (
              <button
                type="button"
                onClick={onOpenByokModal}
                aria-label="Add Free API Key"
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 sm:px-3 min-h-[40px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                  byok.demoFallbackActive
                    ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/70'
                    : byok.hasGeminiKey || byok.hasGroqKey
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-950/60'
                    : 'border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100 dark:border-violet-700/70 dark:bg-violet-950/40 dark:text-violet-200 dark:hover:bg-violet-950/60'
                }`}
              >
                <span className="hidden sm:inline">🔑 Add Free API Key</span>
                <span className="sm:hidden">🔑 API Key</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-[#2A3856] bg-white dark:bg-[#0F1629] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#17223B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {activeRoute !== 'team-builder' && (
              <button
                type="button"
                onClick={() => onNavigate('team-builder')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 sm:px-3.5 min-h-[40px] text-xs sm:text-sm font-medium text-white hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Build My AI Team</span>
                <span className="sm:hidden">AI Team</span>
              </button>
            )}
          </div>
        </header>

        {byok.demoFallbackActive && (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-4 sm:px-6 lg:px-8 py-2.5"
          >
            <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                <span className="leading-snug">
                  <strong className="font-semibold">DEMO MODE:</strong>{' '}
                  {byok.demoFallbackReason || QUOTA_FALLBACK_MESSAGE}
                  {byok.cooldownSecondsRemaining > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] opacity-80">
                      (Cooldown: {byok.cooldownSecondsRemaining}s)
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => retryLiveAi()}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-[#0F1629] px-2.5 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Live AI
                </button>
                {onOpenByokModal && (
                  <button
                    type="button"
                    onClick={onOpenByokModal}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500 cursor-pointer whitespace-nowrap"
                  >
                    🔑 Add Free API Key
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
