import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AIAgent,
  AgentOutput,
  AppSettings,
  AppState,
  AuditLogEntry,
  BoardColumnStatus,
  ChatMessage,
  ExecutionLog,
  ExecutionMode,
  HumanMember,
  MarketplaceTemplate,
  PageRoute,
  Project,
  ProjectStatus,
  ProposedAgent,
  ProviderHealthInfo,
  ReviewRecord,
  TaskComment,
  TaskItem,
  TaskPriority,
  TaskStatus,
  TriggerEventType,
  UsageRecord,
  UserAccount,
  WorkPlan,
  WorkflowDraft,
  WorkflowDoctorState,
  WorkflowEngineState,
  WorkflowExecutionRecord,
  WorkflowExecutionStepRecord,
  WorkflowInternalEffect,
  DoctorRiskLevel,
  IncidentStatus,
  MonitoringSettings,
  Workspace,
  WorkspaceInvitation,
  WorkspaceNotification,
  WorkspaceRole,
  type GlobalMarketplaceAgent,
} from './types';
import { STORAGE_KEY, createInitialState, migrateToPhase2 } from './data/seed';
import { AppShell } from './components/AppShell';
import { ByokModal } from './components/ByokModal';
import { ToastBanner } from './components/ui';
import { LandingPage } from './pages/LandingPage';
import {
  ByokError,
  ByokProvider,
  QUOTA_FALLBACK_MESSAGE,
  extractJsonFromText,
  generateInstantDemoReply,
  isQuotaOrRateLimitResponse,
  parseRetryAfterSec,
  recordQuotaFallback,
  resolveProviderPriority,
  tryByokTextChain,
} from './lib/byokClient';
import type { CreateAITeamPayload } from './pages/TeamBuilderPage';
import {
  canManageAITeam,
  decodeTeamFromProject,
  encodeTeamNotes,
  normalizeTeamMembers,
  type AITeamCategory,
  type AITeamMemberMeta,
  type AITeamRecord,
} from './data/aiTeamTemplates';
import { auth, testFirestoreConnection } from './lib/firebase';
import {
  consumeGoogleRedirectResult,
  ensureUserProfile,
  isFirestorePermissionDenied,
  logoutFirebase,
  subscribeToFirebaseAuth,
} from './lib/firebaseAuth';
import { getUserProfile } from './lib/firestoreService';
import { CloudSyncBanner } from './components/CloudSyncBanner';
import { AuthModal } from './components/AuthModal';
import { RealtimeRtcProvider } from './lib/realtimeRtcClient';
import { GlobalVoiceCallBar } from './components/GlobalVoiceCallBar';

const SmartOnboardingModal = lazy(() =>
  import('./components/SmartOnboardingModal').then((m) => ({ default: m.SmartOnboardingModal }))
);
const SystemStatusPanel = lazy(() =>
  import('./components/SystemStatusPanel').then((m) => ({ default: m.SystemStatusPanel }))
);
const IntegrationsPanel = lazy(() =>
  import('./components/IntegrationsPanel').then((m) => ({ default: m.IntegrationsPanel }))
);
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const CommandCenterPage = lazy(() =>
  import('./pages/CommandCenterPage').then((m) => ({ default: m.CommandCenterPage }))
);
const CollaborationHubPage = lazy(() =>
  import('./pages/CollaborationHubPage').then((m) => ({ default: m.CollaborationHubPage }))
);
const AIManagerPage = lazy(() =>
  import('./pages/AIManagerPage').then((m) => ({ default: m.AIManagerPage }))
);
const WorkspacesPage = lazy(() =>
  import('./pages/WorkspacesPage').then((m) => ({ default: m.WorkspacesPage }))
);
const TeamBuilderPage = lazy(() =>
  import('./pages/TeamBuilderPage').then((m) => ({ default: m.TeamBuilderPage }))
);
const AgentsPage = lazy(() => import('./pages/AgentsPage').then((m) => ({ default: m.AgentsPage })));
const AgentDetailsPage = lazy(() =>
  import('./pages/AgentDetailsPage').then((m) => ({ default: m.AgentDetailsPage }))
);
const TaskManagerPage = lazy(() =>
  import('./pages/TaskManagerPage').then((m) => ({ default: m.TaskManagerPage }))
);
const TaskDetailsPage = lazy(() =>
  import('./pages/TaskDetailsPage').then((m) => ({ default: m.TaskDetailsPage }))
);
const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage }))
);
const ProjectDetailsPage = lazy(() =>
  import('./pages/ProjectDetailsPage').then((m) => ({ default: m.ProjectDetailsPage }))
);
const TeamChatPage = lazy(() =>
  import('./pages/TeamChatPage').then((m) => ({ default: m.TeamChatPage }))
);
const ReviewsPage = lazy(() =>
  import('./pages/ReviewsPage').then((m) => ({ default: m.ReviewsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const InvitationsPage = lazy(() =>
  import('./pages/InvitationsPage').then((m) => ({ default: m.InvitationsPage }))
);
const AutomationStudioPage = lazy(() =>
  import('./pages/AutomationStudioPage').then((m) => ({ default: m.AutomationStudioPage }))
);
const WorkflowsDashboardPage = lazy(() =>
  import('./pages/WorkflowsDashboardPage').then((m) => ({ default: m.WorkflowsDashboardPage }))
);
const WorkflowDoctorPage = lazy(() =>
  import('./pages/WorkflowDoctorPage').then((m) => ({ default: m.WorkflowDoctorPage }))
);
const WorkflowHistoryPage = lazy(() =>
  import('./pages/WorkflowHistoryPage').then((m) => ({ default: m.WorkflowHistoryPage }))
);
const ExecutionHistoryPage = lazy(() =>
  import('./pages/ExecutionHistoryPage').then((m) => ({ default: m.ExecutionHistoryPage }))
);
const TeamManagementPage = lazy(() =>
  import('./pages/TeamManagementPage').then((m) => ({ default: m.TeamManagementPage }))
);
const MarketplacePage = lazy(() =>
  import('./pages/MarketplacePage').then((m) => ({ default: m.MarketplacePage }))
);
const UsageCostPage = lazy(() =>
  import('./pages/UsageCostPage').then((m) => ({ default: m.UsageCostPage }))
);
const SecurityCenterPage = lazy(() =>
  import('./pages/SecurityCenterPage').then((m) => ({ default: m.SecurityCenterPage }))
);
const IntegrationsCenterPage = lazy(() =>
  import('./pages/IntegrationsCenterPage').then((m) => ({ default: m.IntegrationsCenterPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const PricingPage = lazy(() =>
  import('./pages/PricingPage').then((m) => ({ default: m.PricingPage }))
);
const VoiceCommandPage = lazy(() =>
  import('./pages/VoiceCommandPage').then((m) => ({ default: m.VoiceCommandPage }))
);
const MeetingRoomPage = lazy(() =>
  import('./pages/MeetingRoomPage').then((m) => ({ default: m.MeetingRoomPage }))
);
const SelfImprovingWorkforcePage = lazy(() =>
  import('./pages/SelfImprovingWorkforcePage').then((m) => ({ default: m.SelfImprovingWorkforcePage }))
);
const SocialCommandCenterPage = lazy(() =>
  import('./pages/SocialCommandCenterPage').then((m) => ({ default: m.SocialCommandCenterPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsPage = lazy(() => import('./pages/TermsPage').then((m) => ({ default: m.TermsPage })));
const HelpSupportPage = lazy(() =>
  import('./pages/HelpSupportPage').then((m) => ({ default: m.HelpSupportPage }))
);
const BrandKitPage = lazy(() =>
  import('./pages/BrandKitPage').then((m) => ({ default: m.BrandKitPage }))
);
import {
  classifyFirestoreError,
  cloudAcceptInvitation,
  cloudAppendActivityLog,
  cloudCreateInvitation,
  cloudCreateProject,
  cloudCreateTask,
  cloudCreateWorkspace,
  cloudMarkAllNotificationsRead,
  cloudMarkMessagesRead,
  cloudMarkNotificationRead,
  cloudRemoveMember,
  cloudSendMessage,
  cloudSubmitReview,
  cloudUpdateInvitationStatus,
  cloudUpdateMember,
  cloudUpdateProject,
  cloudUpdateTaskFields,
  cloudUpdateTaskStatus,
  cloudUpdateWorkspace,
  subscribeToIncomingInvitationsForEmail,
  subscribeToUserWorkspaces,
  subscribeToWorkspaceCollections,
} from './lib/firestoreCloud';
import {
  CloudMigrationDiagnostic,
  MigrationProgress,
  MigrationRecord,
  dismissPreviousMigrationNotice,
  getMigrationRecord,
  inspectCloudMigrationState,
  isLegacyMigrationErrorRecord,
  isMigrationNoticeDismissed,
  resolveApiWorkspaceId,
  runLocalToFirestoreMigration,
  shortUidTag,
} from './lib/firestoreMigrator';
import { trackRouteView } from './lib/monitoring';

const UI_PREFS_KEY = 'taskverse_ui_prefs_v1';
const ONBOARDING_DONE_KEY = 'taskverse_onboarding_v1_done';

const PUBLIC_ROUTES = new Set<PageRoute>(['landing', 'auth', 'pricing', 'help', 'privacy', 'terms', 'brand-kit']);

const VALID_ROUTES: PageRoute[] = [
  'landing',
  'auth',
  'dashboard',
  'command-center',
  'voice-command',
  'meeting-room',
  'ai-manager',
  'workspaces',
  'team-builder',
  'agents',
  'self-improving',
  'social-command-center',
  'agent-details',
  'tasks',
  'task-details',
  'projects',
  'collaboration-hub',
  'project-details',
  'team-chat',
  'reviews',
  'notifications',
  'invitations',
  'workflows',
  'workflow-doctor',
  'automation',
  'history',
  'execution-logs',
  'team',
  'marketplace',
  'usage',
  'security',
  'integrations',
  'settings',
  'pricing',
  'privacy',
  'terms',
  'brand-kit',
  'help',
];

function readInitialRoute(): PageRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').trim() as PageRoute;
  if (VALID_ROUTES.includes(hash)) return hash;
  const pathRoute = window.location.pathname.replace(/^\/+|\/+$/g, '').trim() as PageRoute;
  return VALID_ROUTES.includes(pathRoute) ? pathRoute : 'landing';
}

let uniqueIdCounter = 0;
function makeUniqueId(prefix: string): string {
  uniqueIdCounter += 1;
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${uniqueIdCounter}-${rand}`;
}

function dedupeEntityIds<T extends { id: string }>(items: T[], prefix: string): T[] {
  const seen = new Set<string>();
  let changed = false;
  const next = items.map((item) => {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      return item;
    }
    changed = true;
    const freshId = makeUniqueId(prefix);
    seen.add(freshId);
    return { ...item, id: freshId };
  });
  return changed ? next : items;
}

function loadPersistedState(): AppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const migrated = raw ? migrateToPhase2(JSON.parse(raw) as Partial<AppState>) : createInitialState();
    const base: AppState = {
      ...migrated,
      agents: dedupeEntityIds(migrated.agents, 'ag-custom'),
      auditLogs: dedupeEntityIds(migrated.auditLogs, 'aud'),
      notifications: dedupeEntityIds(migrated.notifications, 'ntf'),
    };
    const prefsRaw = window.localStorage.getItem(UI_PREFS_KEY);
    if (prefsRaw) {
      const prefs = JSON.parse(prefsRaw) as Partial<AppSettings>;
      return {
        ...base,
        settings: {
          ...base.settings,
          ...(prefs.theme === 'dark' || prefs.theme === 'light' ? { theme: prefs.theme } : {}),
          ...(typeof prefs.defaultTimezone === 'string' ? { defaultTimezone: prefs.defaultTimezone } : {}),
          ...(prefs.defaultExecutionMode === 'demo_simulated' || prefs.defaultExecutionMode === 'live'
            ? { defaultExecutionMode: prefs.defaultExecutionMode }
            : {}),
        },
      };
    }
    return base;
  } catch {
    return createInitialState();
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadPersistedState());
  const stateRef = useRef<AppState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const [route, setRoute] = useState<PageRoute>(() => readInitialRoute());
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [activeChatChannelId, setActiveChatChannelId] = useState<string>('workspace');
  const [providerStatus, setProviderStatus] = useState<ProviderHealthInfo | null>(null);
  const [wfEngine, setWfEngine] = useState<WorkflowEngineState | null>(null);
  const [doctorState, setDoctorState] = useState<WorkflowDoctorState | null>(null);
  const [builderWorkflowId, setBuilderWorkflowId] = useState<string | null>(null);
  const [voiceAutoListen, setVoiceAutoListen] = useState(false);
  const [pendingTeamTemplateId, setPendingTeamTemplateId] = useState<string | null>(null);
  const [teamBuilderTab, setTeamBuilderTab] = useState<'builder' | 'templates' | 'teams' | undefined>(undefined);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Bearer token stays strictly in React memory (never stored in localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [pendingRoute, setPendingRoute] = useState<PageRoute | null>(null);
  const [redirectAuthError, setRedirectAuthError] = useState<string | null>(null);
  const [demoModeAccepted, setDemoModeAccepted] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('taskverse_demo_mode_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [openRoastMode, setOpenRoastMode] = useState(false);
  const authListenerAttachedRef = useRef(false);
  const routeRef = useRef<PageRoute>(route);
  const pendingRouteRef = useRef<PageRoute | null>(pendingRoute);
  routeRef.current = route;
  pendingRouteRef.current = pendingRoute;
  const [toast, setToast] = useState<{ type: 'success' | 'warning' | 'info'; message: string } | null>(null);
  const [byokModalOpen, setByokModalOpen] = useState(false);
  const [byokModalProvider, setByokModalProvider] = useState<ByokProvider>('gemini');
  const openByokModal = (provider: ByokProvider = 'gemini') => {
    setByokModalProvider(provider);
    setByokModalOpen(true);
  };

  // Cloud Firestore real-time state (active strictly when signed in with Firebase Auth)
  const [cloudStatus, setCloudStatus] = useState<'idle' | 'loading' | 'connected' | 'error'>('idle');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudErrorDismissedKey, setCloudErrorDismissedKey] = useState<string | null>(null);
  const [cloudRetryTick, setCloudRetryTick] = useState(0);
  const [cloudWorkspaces, setCloudWorkspaces] = useState<Workspace[]>([]);
  const [cloudMembers, setCloudMembers] = useState<HumanMember[]>([]);
  const [cloudProjects, setCloudProjects] = useState<Project[]>([]);
  const [cloudTasks, setCloudTasks] = useState<TaskItem[]>([]);
  const [cloudMessages, setCloudMessages] = useState<ChatMessage[]>([]);
  const [cloudNotifications, setCloudNotifications] = useState<WorkspaceNotification[]>([]);
  const [cloudReviews, setCloudReviews] = useState<ReviewRecord[]>([]);
  const [cloudInvitations, setCloudInvitations] = useState<WorkspaceInvitation[]>([]);
  const [incomingInvitations, setIncomingInvitations] = useState<WorkspaceInvitation[]>([]);
  const [cloudActivityLogs, setCloudActivityLogs] = useState<AuditLogEntry[]>([]);
  const [migrationRecord, setMigrationRecord] = useState<MigrationRecord | null>(null);
  const [migrationProgress, setMigrationProgress] = useState<MigrationProgress | null>(null);
  const [migrationDiagnostic, setMigrationDiagnostic] = useState<CloudMigrationDiagnostic | null>(null);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [migrationDismissed, setMigrationDismissed] = useState(false);
  const [activeCloudWorkspaceId, setActiveCloudWorkspaceId] = useState<string | null>(null);

  const notify = (type: 'success' | 'warning' | 'info', message: string) => {
    setToast({ type, message });
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const planRequestIdRef = useRef<string | null>(null);
  const planAbortRef = useRef<AbortController | null>(null);
  const runningTaskIdsRef = useRef<Set<string>>(new Set());
  const cloudTasksRef = useRef<TaskItem[]>(cloudTasks);
  useEffect(() => {
    cloudTasksRef.current = cloudTasks;
  }, [cloudTasks]);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    try {
      if (auth.currentUser) {
        const freshToken = await auth.currentUser.getIdToken();
        if (freshToken !== authToken) setAuthToken(freshToken);
        return { Authorization: `Bearer ${freshToken}` };
      }
    } catch {
      // fall back to in-memory token if available
    }
    return authToken ? { Authorization: `Bearer ${authToken}` } : {};
  };

  const refreshProviderStatus = () => {
    void getAuthHeaders()
      .then((headers) => fetch('/api/ai/status', { headers }))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        setProviderStatus(data as ProviderHealthInfo);
      })
      .catch((err) => {
        console.error('[AI Status] Failed to refresh /api/ai/status:', err);
        setProviderStatus({
          configured: false,
          provider: 'unconfigured',
          model: 'gemini-3.5-flash-lite',
          message: 'Unable to reach /api/ai/status. Server may be restarting.',
          rateLimitPerHour: 25,
          timeoutSeconds: 35,
        });
      });
  };

  // Fetch honest live AI provider status on boot and when auth session changes
  useEffect(() => {
    let active = true;
    void getAuthHeaders()
      .then((headers) => fetch('/api/ai/status', { headers }))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (active) setProviderStatus(data as ProviderHealthInfo);
      })
      .catch((err) => {
        console.error('[AI Status] Failed to fetch /api/ai/status:', err);
        if (active) {
          setProviderStatus({
            configured: false,
            provider: 'unconfigured',
            model: 'gemini-3.5-flash-lite',
            message: 'Unable to reach /api/ai/status. Server may be restarting.',
            rateLimitPerHour: 25,
            timeoutSeconds: 35,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  // Verify Firestore connectivity once on boot, handle Google redirect return, and persist Firebase Auth state (single listener guard)
  useEffect(() => {
    if (authListenerAttachedRef.current) return;
    authListenerAttachedRef.current = true;
    void testFirestoreConnection().then((res) => {
      if (!res.connected) {
        console.warn('Firestore startup check:', res.status, res.message);
      }
    });

    const resolveSafePostLoginRoute = (rawTarget: string | null | undefined): PageRoute => {
      if (rawTarget && !PUBLIC_ROUTES.has(rawTarget as PageRoute)) {
        return rawTarget as PageRoute;
      }
      return 'dashboard';
    };

    const hydrateFirebaseUser = async (
      fbUser: import('firebase/auth').User,
      options?: { isRedirectReturn?: boolean; targetRoute?: string | null; profileHint?: { role?: WorkspaceRole; displayName?: string } | null }
    ) => {
      const token = await fbUser.getIdToken();
      setAuthToken(token);
      let profileRole: WorkspaceRole = options?.profileHint?.role || 'Member';
      let profileName =
        options?.profileHint?.displayName ||
        fbUser.displayName ||
        fbUser.email?.split('@')[0] ||
        'User';
      if (!options?.profileHint) {
        try {
          const ensured = await ensureUserProfile(fbUser);
          if (ensured?.role) profileRole = ensured.role;
          if (ensured?.displayName) profileName = ensured.displayName;
        } catch (err) {
          if (!isFirestorePermissionDenied(err)) {
            try {
              const existing = (await getUserProfile(fbUser.uid)) as {
                role?: WorkspaceRole;
                displayName?: string;
              } | null;
              if (existing?.role) profileRole = existing.role;
              if (existing?.displayName) profileName = existing.displayName;
            } catch {
              // Keep least-privilege 'Member' role when Firestore profile read fails
            }
          }
          // Skip redundant getUserProfile retry when ensureUserProfile already returned permission-denied
        }
      }
      setUser({
        id: fbUser.uid,
        name: profileName,
        email: fbUser.email || '',
        role: profileRole,
        avatarUrl: fbUser.photoURL || undefined,
        authMode: 'firebase_auth',
      });
      setRedirectAuthError(null);
      setAuthModalOpen(false);
      setAuthModalReason(null);

      const shouldNavigate =
        Boolean(options?.isRedirectReturn) ||
        routeRef.current === 'auth';
      if (shouldNavigate) {
        const dest = resolveSafePostLoginRoute(
          options?.targetRoute || pendingRouteRef.current
        );
        setPendingRoute(null);
        setRoute(dest);
        if (window.location.hash !== `#/${dest}`) {
          window.history.pushState(null, '', `#/${dest}`);
        }
        if (options?.isRedirectReturn) {
          notify('success', `Welcome back, ${profileName}.`);
        }
      }
    };

    void consumeGoogleRedirectResult().then(async (outcome) => {
      if (outcome.error) {
        setRedirectAuthError(outcome.error);
        notify('warning', outcome.error);
        if (routeRef.current !== 'auth') {
          setAuthModalOpen(true);
        }
        return;
      }
      if (outcome.credential?.user) {
        try {
          await hydrateFirebaseUser(outcome.credential.user, {
            isRedirectReturn: true,
            targetRoute: outcome.targetRoute,
            profileHint: outcome.profile,
          });
        } catch {
          // onAuthStateChanged will retry hydration if momentary token error occurs
        } finally {
          setAuthReady(true);
        }
      }
    });

    const unsubscribe = subscribeToFirebaseAuth(async (fbUser) => {
      if (!fbUser) {
        setAuthReady(true);
        return;
      }
      try {
        await hydrateFirebaseUser(fbUser);
      } catch {
        // leave existing state intact if token fetch fails momentarily
      } finally {
        setAuthReady(true);
      }
    });
    return () => {
      authListenerAttachedRef.current = false;
      unsubscribe();
    };
  }, []);

  // Persist UI preferences separately; debounce Demo / pre-cloud entity state writes to avoid blocking main thread
  useEffect(() => {
    try {
      window.localStorage.setItem(
        UI_PREFS_KEY,
        JSON.stringify({
          theme: state.settings.theme,
          defaultTimezone: state.settings.defaultTimezone,
          defaultExecutionMode: state.settings.defaultExecutionMode,
        })
      );
    } catch {
      // ignore quota errors gracefully
    }
    if (user?.authMode === 'firebase_auth') return;

    const persistState = () => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // ignore quota errors gracefully
      }
    };
    const timerId = window.setTimeout(persistState, 350);
    const handleFlush = () => {
      window.clearTimeout(timerId);
      persistState();
    };
    window.addEventListener('pagehide', handleFlush);
    window.addEventListener('beforeunload', handleFlush);
    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('pagehide', handleFlush);
      window.removeEventListener('beforeunload', handleFlush);
    };
  }, [state, user?.authMode]);

  // Subscribe to authorized user workspaces & incoming email invitations when signed in via Firebase Auth
  useEffect(() => {
    if (user?.authMode !== 'firebase_auth' || !user.id) {
      setCloudStatus('idle');
      setCloudError(null);
      setCloudErrorDismissedKey(null);
      setCloudWorkspaces([]);
      setCloudMembers([]);
      setCloudProjects([]);
      setCloudTasks([]);
      setCloudMessages([]);
      setCloudNotifications([]);
      setCloudReviews([]);
      setCloudInvitations([]);
      setIncomingInvitations([]);
      setCloudActivityLogs([]);
      setActiveCloudWorkspaceId(null);
      setMigrationRecord(null);
      setMigrationProgress(null);
      setMigrationDiagnostic(null);
      setDiagnosticLoading(false);
      setMigrationDismissed(false);
      return;
    }

    setCloudStatus('loading');
    setCloudError(null);
    setCloudErrorDismissedKey(null);
    setMigrationDiagnostic(null);
    const savedRec = getMigrationRecord(user.id);
    setMigrationRecord(savedRec);
    setMigrationDismissed(isMigrationNoticeDismissed(savedRec));

    const unsubWorkspaces = subscribeToUserWorkspaces(
      user.id,
      (workspaces) => {
        setCloudWorkspaces(workspaces);
        setCloudStatus('connected');
        setCloudError(null);
        setActiveCloudWorkspaceId((prev) =>
          prev && workspaces.some((w) => w.id === prev) ? prev : workspaces[0]?.id || null
        );
      },
      (err) => {
        console.error('[Firestore] Workspace subscription error:', err);
        setCloudStatus('error');
        setCloudError(err.message);
      }
    );

    const unsubIncoming = subscribeToIncomingInvitationsForEmail(
      user.email,
      (items) => setIncomingInvitations(items),
      () => {
        // Incoming email invites may be blocked if rules are not deployed yet; keep quiet fallback
      }
    );

    return () => {
      unsubWorkspaces();
      unsubIncoming();
    };
  }, [user?.authMode, user?.id, user?.email, cloudRetryTick]);

  const cloudActive = user?.authMode === 'firebase_auth' && cloudStatus === 'connected';
  const effectiveWorkspaces = useMemo(
    () => (cloudActive && cloudWorkspaces.length > 0 ? cloudWorkspaces : state.workspaces),
    [cloudActive, cloudWorkspaces, state.workspaces]
  );

  // Subscribe to all workspace-scoped Firestore collections for the active cloud workspace
  useEffect(() => {
    if (!cloudActive || !activeCloudWorkspaceId) {
      setCloudMembers([]);
      setCloudProjects([]);
      setCloudTasks([]);
      setCloudMessages([]);
      setCloudNotifications([]);
      setCloudReviews([]);
      setCloudInvitations([]);
      setCloudActivityLogs([]);
      return;
    }
    const belongsToUser = cloudWorkspaces.some((w) => w.id === activeCloudWorkspaceId);
    if (!belongsToUser) return;

    setCloudError(null);
    setCloudErrorDismissedKey(null);
    const unsubscribe = subscribeToWorkspaceCollections(activeCloudWorkspaceId, {
      onMembers: setCloudMembers,
      onProjects: setCloudProjects,
      onTasks: setCloudTasks,
      onMessages: setCloudMessages,
      onNotifications: setCloudNotifications,
      onReviews: setCloudReviews,
      onInvitations: setCloudInvitations,
      onActivityLogs: setCloudActivityLogs,
      onError: (col, err) => {
        if (err.kind === 'permission_denied') {
          const uid = user?.id || 'unknown';
          const memId = `${activeCloudWorkspaceId}_${uid}`;
          const msg = `Access denied reading "${col}" for workspace "${activeCloudWorkspaceId}" (UID: ${uid}, expected membership doc: workspace_members/${memId}, code: ${err.code || 'permission-denied'}). ${err.message}`;
          console.error('[Firestore] Subcollection permission denied:', msg);
          setCloudError(msg);
        }
      },
    });
    return unsubscribe;
  }, [cloudActive, activeCloudWorkspaceId, cloudWorkspaces, user?.id]);

  // Sync Tailwind v4 class-based dark theme on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.settings.theme]);

  useEffect(() => {
    const onHash = () => setRoute(readInitialRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    trackRouteView(route);
  }, [route]);

  const enableLocalOwnerDemo = () => {
    setDemoModeAccepted(true);
    try {
      window.sessionStorage.setItem('taskverse_demo_mode_v1', '1');
    } catch {
      // ignore storage errors
    }
  };

  const navigate = (next: PageRoute) => {
    if (!user && !demoModeAccepted && !PUBLIC_ROUTES.has(next)) {
      enableLocalOwnerDemo();
    }
    setRoute(next);
    if (window.location.hash !== `#/${next}`) {
      window.history.pushState(null, '', `#/${next}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleStartRoast = () => {
    if (!user) enableLocalOwnerDemo();
    setOpenRoastMode(true);
    setRoute('meeting-room');
    if (window.location.hash !== '#/meeting-room') {
      window.history.pushState(null, '', '#/meeting-room');
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const activeWorkspace = useMemo(() => {
    if (cloudActive && cloudWorkspaces.length > 0) {
      return cloudWorkspaces.find((w) => w.id === activeCloudWorkspaceId) || cloudWorkspaces[0];
    }
    return state.workspaces.find((w) => w.id === state.activeWorkspaceId) || state.workspaces[0];
  }, [cloudActive, cloudWorkspaces, activeCloudWorkspaceId, state.workspaces, state.activeWorkspaceId]);

  const activeCloudReady =
    cloudActive && Boolean(activeCloudWorkspaceId) && cloudWorkspaces.some((w) => w.id === activeWorkspace.id);

  // Scoped workspace ID for authenticated backend API calls so unmigrated shared seed IDs
  // (e.g. ws-studio-north) never collide across Firebase Auth accounts.
  const effectiveApiWorkspaceId = useMemo(
    () =>
      resolveApiWorkspaceId(
        activeWorkspace.id,
        user?.id ?? null,
        activeCloudReady
      ),
    [activeWorkspace.id, user?.authMode, user?.id, activeCloudReady]
  );

  const effectiveApiWorkspace = useMemo(
    () =>
      effectiveApiWorkspaceId === activeWorkspace.id
        ? activeWorkspace
        : { ...activeWorkspace, id: effectiveApiWorkspaceId },
    [activeWorkspace, effectiveApiWorkspaceId]
  );

  // Load persisted Phase 4 workflow engine state whenever active workspace changes (requires auth)
  useEffect(() => {
    let active = true;
    if (!user && !authToken) {
      setWfEngine(null);
      return;
    }
    void getAuthHeaders()
      .then((headers) => {
        if (!headers.Authorization) {
          if (active) setWfEngine(null);
          return null;
        }
        return fetch(`/api/workflows/state?workspaceId=${encodeURIComponent(effectiveApiWorkspaceId)}`, {
          headers,
        });
      })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setWfEngine(data as WorkflowEngineState);
      })
      .catch(() => {
        // leave previous state untouched if server is momentarily unreachable
      });
    return () => {
      active = false;
    };
  }, [effectiveApiWorkspaceId, user?.id, authToken]);

  // Load persisted Phase 5 Workflow Doctor state whenever active workspace changes (requires auth)
  useEffect(() => {
    let active = true;
    if (!user && !authToken) {
      setDoctorState(null);
      return;
    }
    void getAuthHeaders()
      .then((headers) => {
        if (!headers.Authorization) {
          if (active) setDoctorState(null);
          return null;
        }
        return fetch(`/api/doctor/state?workspaceId=${encodeURIComponent(effectiveApiWorkspaceId)}`, {
          headers,
        });
      })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setDoctorState(data as WorkflowDoctorState);
      })
      .catch(() => {
        // leave previous state untouched if server is momentarily unreachable
      });
    return () => {
      active = false;
    };
  }, [effectiveApiWorkspaceId, user?.id, authToken]);

  const handleDoctorScan = async () => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch('/api/doctor/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Failure scan rejected.');
        return;
      }
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      notify(
        data.newlyDetected?.length ? 'warning' : 'info',
        data.newlyDetected?.length
          ? `Detected ${data.newlyDetected.length} new failure(s) from execution history.`
          : 'Scan complete — no new failures detected.'
      );
    } catch {
      notify('warning', 'Server unreachable during failure scan.');
    }
  };

  const handleDoctorDiagnose = async (failureId: string, useAiAssist: boolean) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/doctor/failures/${encodeURIComponent(failureId)}/diagnose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          useAiAssist,
          actorName,
          actorRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Diagnosis failed.');
        return;
      }
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      notify('success', `Generated ${data.diagnostic?.engine === 'ai_assisted' ? 'AI-assisted' : 'rule-based'} diagnostic report.`);
    } catch {
      notify('warning', 'Server unreachable during diagnosis.');
    }
  };

  const handleDoctorRequestApproval = async (suggestionId: string) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/doctor/repairs/${encodeURIComponent(suggestionId)}/request-approval`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorName, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not request repair approval.');
        return;
      }
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      notify('info', 'Repair proposal submitted for Owner/Admin approval.');
    } catch {
      notify('warning', 'Server unreachable.');
    }
  };

  const handleDoctorDecideApproval = async (
    approvalId: string,
    decision: 'Approved' | 'Rejected',
    comment: string,
    runControlledTest: boolean
  ): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/doctor/approvals/${encodeURIComponent(approvalId)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          decision,
          comment,
          runControlledTest,
          actorName,
          actorRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) return data?.error || 'Repair decision rejected.';
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      if (data.workflowState) setWfEngine(data.workflowState as WorkflowEngineState);
      notify(
        decision === 'Approved' ? 'success' : 'info',
        decision === 'Approved'
          ? 'Approved patch applied with pre-patch snapshot saved for rollback.'
          : 'Repair proposal rejected.'
      );
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const handleDoctorRollback = async (approvalId: string): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/doctor/approvals/${encodeURIComponent(approvalId)}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorName, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) return data?.error || 'Rollback rejected.';
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      if (data.workflowState) setWfEngine(data.workflowState as WorkflowEngineState);
      notify('info', 'Workflow restored to pre-patch snapshot.');
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const handleDoctorRecover = async (
    failureId: string,
    recoveryType: 'safe_auto_retry' | 'manual_retry'
  ): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/doctor/failures/${encodeURIComponent(failureId)}/recover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          recoveryType,
          actorName,
          actorRole,
          availableAgents: getWorkflowAgentPayload(),
        }),
      });
      const data = await res.json();
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      if (data.workflowState) setWfEngine(data.workflowState as WorkflowEngineState);
      if (!res.ok) return data?.error || 'Recovery retry blocked.';
      notify(
        data.attempt?.status === 'Succeeded' ? 'success' : 'warning',
        `Recovery attempt finished: ${data.attempt?.status}.`
      );
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const handleDoctorCancelRecovery = async (attemptId: string) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/doctor/recoveries/${encodeURIComponent(attemptId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorName, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not cancel recovery.');
        return;
      }
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      notify('info', 'Recovery attempt cancelled.');
    } catch {
      notify('warning', 'Server unreachable.');
    }
  };

  const handleDoctorCreateIncident = async (payload: {
    title: string;
    severity: DoctorRiskLevel;
    affectedWorkflowIds: string[];
    affectedWorkflowNames: string[];
    failureId?: string;
    assignedReviewer?: string;
    diagnosis: string;
  }) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch('/api/doctor/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ ...payload, workspaceId: effectiveApiWorkspaceId, actorName, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not create incident.');
        return;
      }
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      notify('success', `Incident "${payload.title}" created.`);
    } catch {
      notify('warning', 'Server unreachable.');
    }
  };

  const handleDoctorUpdateIncident = async (
    incidentId: string,
    patch: { status?: IncidentStatus; assignedReviewer?: string; resolutionNotes?: string; note?: string }
  ) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/doctor/incidents/${encodeURIComponent(incidentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ ...patch, workspaceId: effectiveApiWorkspaceId, actorName, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not update incident.');
        return;
      }
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      notify('info', 'Incident updated.');
    } catch {
      notify('warning', 'Server unreachable.');
    }
  };

  const handleDoctorSaveSettings = async (patch: Partial<MonitoringSettings>): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch('/api/doctor/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, settings: patch, actorName, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) return data?.error || 'Settings save rejected.';
      if (data.state) setDoctorState(data.state as WorkflowDoctorState);
      notify('success', 'Monitoring settings saved.');
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const wsAgents = useMemo(
    () => state.agents.filter((a) => a.workspaceId === activeWorkspace.id),
    [state.agents, activeWorkspace.id]
  );
  const wsTasks = useMemo(
    () => (activeCloudReady ? cloudTasks : state.tasks.filter((t) => t.workspaceId === activeWorkspace.id)),
    [activeCloudReady, cloudTasks, state.tasks, activeWorkspace.id]
  );
  const wsPlans = useMemo(
    () => state.plans.filter((p) => p.workspaceId === activeWorkspace.id),
    [state.plans, activeWorkspace.id]
  );
  const wsOutputs = useMemo(
    () => state.agentOutputs.filter((o) => o.workspaceId === activeWorkspace.id),
    [state.agentOutputs, activeWorkspace.id]
  );
  const wsExecLogs = useMemo(
    () => state.executionLogs.filter((l) => l.workspaceId === activeWorkspace.id),
    [state.executionLogs, activeWorkspace.id]
  );
  const wsUsage = useMemo(
    () => state.usageRecords.filter((u) => u.workspaceId === activeWorkspace.id),
    [state.usageRecords, activeWorkspace.id]
  );
  const wsWorkflows = useMemo(
    () => state.workflows.filter((w) => w.workspaceId === activeWorkspace.id),
    [state.workflows, activeWorkspace.id]
  );
  const wsHistory = useMemo(
    () => state.workflowHistory.filter((h) => h.workspaceId === activeWorkspace.id),
    [state.workflowHistory, activeWorkspace.id]
  );
  const wsMembers = useMemo(
    () => (activeCloudReady ? cloudMembers : state.members.filter((m) => m.workspaceId === activeWorkspace.id)),
    [activeCloudReady, cloudMembers, state.members, activeWorkspace.id]
  );
  const wsAuditLogs = useMemo(
    () => (activeCloudReady ? cloudActivityLogs : state.auditLogs.filter((l) => l.workspaceId === activeWorkspace.id)),
    [activeCloudReady, cloudActivityLogs, state.auditLogs, activeWorkspace.id]
  );
  const wsApprovals = useMemo(
    () => state.approvalRequests.filter((r) => r.workspaceId === activeWorkspace.id),
    [state.approvalRequests, activeWorkspace.id]
  );
  const wsProjects = useMemo(
    () => (activeCloudReady ? cloudProjects : state.projects.filter((p) => p.workspaceId === activeWorkspace.id)),
    [activeCloudReady, cloudProjects, state.projects, activeWorkspace.id]
  );
  const wsInvitations = useMemo(() => {
    if (!activeCloudReady) {
      const localWs = state.invitations.filter((i) => i.workspaceId === activeWorkspace.id);
      if (cloudActive && incomingInvitations.length > 0) {
        const seen = new Set(localWs.map((i) => i.id));
        return [...incomingInvitations.filter((i) => !seen.has(i.id)), ...localWs];
      }
      return localWs;
    }
    const seen = new Set<string>();
    const merged: WorkspaceInvitation[] = [];
    for (const inv of [...incomingInvitations, ...cloudInvitations]) {
      if (!seen.has(inv.id)) {
        seen.add(inv.id);
        merged.push(inv);
      }
    }
    return merged;
  }, [activeCloudReady, cloudActive, cloudInvitations, incomingInvitations, state.invitations, activeWorkspace.id]);
  const wsTaskComments = useMemo(
    () => state.taskComments.filter((c) => c.workspaceId === activeWorkspace.id),
    [state.taskComments, activeWorkspace.id]
  );
  const wsMessages = useMemo(
    () => (activeCloudReady ? cloudMessages : state.messages.filter((m) => m.workspaceId === activeWorkspace.id)),
    [activeCloudReady, cloudMessages, state.messages, activeWorkspace.id]
  );
  const wsNotifications = useMemo(
    () =>
      activeCloudReady
        ? cloudNotifications
        : state.notifications.filter((n) => n.workspaceId === activeWorkspace.id),
    [activeCloudReady, cloudNotifications, state.notifications, activeWorkspace.id]
  );
  const wsReviews = useMemo(
    () => (activeCloudReady ? cloudReviews : state.reviews.filter((r) => r.workspaceId === activeWorkspace.id)),
    [activeCloudReady, cloudReviews, state.reviews, activeWorkspace.id]
  );

  const actorName = user?.name || 'Rohan Mehta';
  const actorId = user?.id || 'mem-1';
  const actorRole: WorkspaceRole = useMemo(() => {
    if (activeCloudReady && user?.id) {
      const mem = cloudMembers.find((m) => m.id === user.id);
      if (mem) {
        return mem.status === 'Active' ? mem.role : 'Member';
      }
      if (activeWorkspace.ownerId && activeWorkspace.ownerId === user.id) {
        return 'Owner';
      }
      return 'Member';
    }
    return user?.role || 'Owner';
  }, [activeCloudReady, cloudMembers, activeWorkspace.ownerId, user?.id, user?.role]);
  const unreadNotifications = wsNotifications.filter((n) => !n.read).length;
  const pendingReviews = wsTasks.filter(
    (t) => t.status === 'In Review' || t.status === 'Changes Requested'
  ).length;

  const appendAudit = (
    prev: AppState,
    entry: Omit<AuditLogEntry, 'id' | 'workspaceId' | 'timestamp'>
  ): AuditLogEntry[] => [
    {
      id: makeUniqueId('aud'),
      workspaceId: prev.activeWorkspaceId,
      timestamp: new Date().toISOString(),
      ...entry,
    },
    ...prev.auditLogs,
  ];

  const appendNotification = (
    prev: AppState,
    entry: Omit<WorkspaceNotification, 'id' | 'workspaceId' | 'read' | 'createdAt'>
  ): WorkspaceNotification[] => [
    {
      id: makeUniqueId('ntf'),
      workspaceId: prev.activeWorkspaceId,
      read: false,
      createdAt: new Date().toISOString(),
      ...entry,
    },
    ...prev.notifications,
  ];

  // Auth handlers
  const handleAuthSuccess = (token: string, account: UserAccount) => {
    setAuthToken(token);
    setUser(account);
    setDemoModeAccepted(false);
    setAuthModalOpen(false);
    setAuthModalReason(null);
    const targetRoute: PageRoute =
      pendingRoute || (PUBLIC_ROUTES.has(route) ? 'dashboard' : route);
    setPendingRoute(null);
    setState((prev) => ({
      ...prev,
      auditLogs: appendAudit(prev, {
        actor: account.name,
        actorRole: account.role,
        action:
          account.authMode === 'firebase_auth'
            ? 'Signed in via Firebase Authentication'
            : 'Signed in via local server session',
        category: 'Auth',
        outcome: 'Allowed',
        detail:
          account.authMode === 'firebase_auth'
            ? `Verified Firebase account ${account.email} (taskverse-ai-118c5).`
            : `Verified account ${account.email} with scrypt password hashing.`,
      }),
    }));
    notify('success', `Welcome back, ${account.name}.`);
    setRoute(targetRoute);
    if (window.location.hash !== `#/${targetRoute}`) {
      window.history.pushState(null, '', `#/${targetRoute}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleContinueDemo = () => {
    enableLocalOwnerDemo();
    setAuthModalOpen(false);
    setAuthModalReason(null);
    const targetRoute: PageRoute =
      pendingRoute || (PUBLIC_ROUTES.has(route) ? 'dashboard' : route);
    setPendingRoute(null);
    notify('info', 'Continuing in Local Owner Demo Mode.');
    setRoute(targetRoute);
    if (window.location.hash !== `#/${targetRoute}`) {
      window.history.pushState(null, '', `#/${targetRoute}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSignOut = async () => {
    if (user?.authMode === 'firebase_auth') {
      try {
        await logoutFirebase();
      } catch {
        // ignore network error during sign out
      }
    } else if (authToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // ignore network error during sign out
      }
    }
    setAuthToken(null);
    setUser(null);
    setDemoModeAccepted(false);
    setPendingRoute(null);
    setAuthModalOpen(false);
    setAuthModalReason(null);
    notify('info', 'Signed out of active session.');
    setRoute('landing');
    if (window.location.hash !== '#/landing') {
      window.history.pushState(null, '', '#/landing');
    }
  };

  const handleToggleTheme = () => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  };

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const handleResetDemoData = () => {
    const fresh = createInitialState();
    setState(fresh);
    setSelectedAgentId(null);
    setSelectedTaskId(null);
    notify('info', 'Local workspace reset to initial Phase 2 seed.');
  };

  const handleCheckCloudMigrationState = async () => {
    if (user?.authMode !== 'firebase_auth') {
      notify('warning', 'Sign in with Firebase Auth to run a read-only Firestore check.');
      return;
    }
    setDiagnosticLoading(true);
    try {
      const diag = await inspectCloudMigrationState(stateRef.current, user.id);
      setMigrationDiagnostic(diag);
    } finally {
      setDiagnosticLoading(false);
    }
  };

  const handleDismissMigrationBanner = () => {
    setMigrationDismissed(true);
    if (user?.authMode === 'firebase_auth' && migrationRecord?.status === 'partial_failed') {
      const updated = dismissPreviousMigrationNotice(user.id);
      if (updated) setMigrationRecord(updated);
    }
  };

  const handleRunCloudMigration = async () => {
    if (user?.authMode !== 'firebase_auth') {
      notify('warning', 'Sign in with Firebase Auth before migrating local data to Firestore.');
      return;
    }
    setMigrationDismissed(false);
    setMigrationDiagnostic(null);
    const rec = await runLocalToFirestoreMigration(stateRef.current, (progress) => {
      setMigrationProgress(progress);
    });
    setMigrationRecord(rec);
    if (rec.status === 'completed') {
      if (rec.workspaceIds[0]) setActiveCloudWorkspaceId(rec.workspaceIds[0]);
      notify('success', `Cloud migration verified (${rec.migrated} written, ${rec.skipped} skipped).`);
    }
  };

  // Workspace actions
  const handleSwitchWorkspace = (id: string) => {
    if (cloudActive && cloudWorkspaces.some((w) => w.id === id)) {
      setActiveCloudWorkspaceId(id);
    } else {
      setState((prev) => ({ ...prev, activeWorkspaceId: id }));
    }
    setSelectedAgentId(null);
    setSelectedTaskId(null);
    setSelectedProjectId(null);
    setActiveChatChannelId('workspace');
    notify('info', 'Switched active workspace context.');
  };

  const handleCreateWorkspace = (data: { name: string; industry: string; description: string }) => {
    const id =
      !cloudActive && user?.authMode === 'firebase_auth' && user.id
        ? `ws-${Date.now()}-${shortUidTag(user.id)}`
        : `ws-${Date.now()}`;
    if (cloudActive) {
      void cloudCreateWorkspace({ id, ...data })
        .then((created) => {
          setActiveCloudWorkspaceId(created.id);
          notify('success', `Workspace "${created.name}" created in Cloud Firestore.`);
        })
        .catch((err) => {
          notify('warning', classifyFirestoreError(err).message);
        });
      return;
    }
    const newWs = {
      id,
      name: data.name,
      industry: data.industry,
      description: data.description,
      ownerEmail: user?.email || 'founder@taskverse.demo',
      plan: 'Free Demo Plan' as const,
      createdAt: new Date().toISOString(),
      agentLimit: 8,
      demoCreditsTotal: 100,
      demoCreditsUsed: 0,
      liveCreditsTotal: 0,
      liveCreditsUsed: 0,
      dailyAiRunLimit: 25,
    };
    const starterOwner: HumanMember = {
      id: `mem-${Date.now()}`,
      workspaceId: id,
      name: actorName,
      email: user?.email || 'founder@taskverse.demo',
      role: 'Owner',
      title: 'Workspace Owner',
      status: 'Active',
      canApproveExternal: true,
      joinedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      activeWorkspaceId: id,
      workspaces: [...prev.workspaces, newWs],
      members: [...prev.members, starterOwner],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          workspaceId: id,
          actor: actorName,
          actorRole: 'Owner',
          action: 'Created workspace',
          category: 'Workspace',
          outcome: 'Allowed',
          detail: `Initialized ${data.name} (${data.industry}).`,
          timestamp: new Date().toISOString(),
        },
        ...prev.auditLogs,
      ],
    }));
    notify('success', `Workspace "${data.name}" created.`);
  };

  const handleUpdateWorkspace = (
    id: string,
    patch: { name: string; industry: string; description: string }
  ) => {
    if (activeCloudReady && cloudWorkspaces.some((w) => w.id === id)) {
      void cloudUpdateWorkspace(id, patch)
        .then(() => {
          notify('success', `Workspace "${patch.name}" updated in Cloud Firestore.`);
          void cloudAppendActivityLog({
            workspaceId: id,
            actor: actorName,
            actorRole,
            action: `Updated workspace profile: ${patch.name}`,
            category: 'Workspace',
            outcome: 'Allowed',
            detail: `Industry: ${patch.industry}`,
          }).catch(() => undefined);
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      workspaces: prev.workspaces.map((w) =>
        w.id === id ? { ...w, ...patch, updatedAt: new Date().toISOString() } : w
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Updated workspace profile: ${patch.name}`,
        category: 'Workspace',
        outcome: 'Allowed',
        detail: `Industry: ${patch.industry}`,
      }),
    }));
    notify('success', `Workspace "${patch.name}" updated.`);
  };

  // Phase 2: AI Manager Plan Generation (Authenticated + Central Queue + Cancellable)
  const handleCancelPlan = () => {
    const reqId = planRequestIdRef.current;
    planAbortRef.current?.abort();
    planAbortRef.current = null;
    planRequestIdRef.current = null;
    if (reqId) {
      void getAuthHeaders().then((headers) => {
        if (!headers.Authorization) return;
        return fetch(`/api/ai/requests/${encodeURIComponent(reqId)}/cancel`, {
          method: 'POST',
          headers,
        });
      }).catch(() => undefined);
    }
    notify('info', 'AI Manager planning request cancelled.');
  };

  const handleGeneratePlan = async (objective: string, mode: ExecutionMode): Promise<WorkPlan | null> => {
    const requestId = `plan-${activeWorkspace.id}-${Date.now()}`;
    const abortCtrl = new AbortController();
    planRequestIdRef.current = requestId;
    planAbortRef.current = abortCtrl;
    let data: {
      objective: string;
      summary: string;
      provider: 'gemini' | 'groq' | 'demo_simulated';
      model: string;
      isSimulated: boolean;
      steps: WorkPlan['draftSteps'];
      estimatedInputTokens?: number;
      estimatedOutputTokens?: number;
      latencyMs?: number;
      retryCount?: number;
      queueWaitMs?: number;
      code?: string;
      error?: string;
      keySource?: 'platform' | 'byok' | 'byok_browser' | 'none';
    } | null = null;

    const buildDemoPlan = () => {
      const firstAgent = wsAgents[0];
      const fallbackAgentId = firstAgent?.id || 'agent-manager';
      const fallbackAgentName = firstAgent?.name || 'AI Team Manager';
      const fallbackRole = firstAgent?.role || 'Manager';
      return {
        objective,
        summary: `[DEMO] Simulated preview plan for "${objective.slice(0, 90)}" — no live AI call or workspace action ran.`,
        provider: 'demo_simulated' as const,
        model: 'instant-demo-mode',
        isSimulated: true,
        steps: [
          {
            stepIndex: 1,
            title: `[DEMO] Scope "${objective.slice(0, 50)}"`,
            description:
              'Simulated preview step. Add a free Gemini or Groq API key (or wait for cooldown and retry live AI) to generate a real AI Manager plan.',
            assignedRole: fallbackRole,
            assignedAgentId: fallbackAgentId,
            assignedAgentName: fallbackAgentName,
            dependsOnStepIndices: [],
            requiresHumanApproval: true,
            estimatedTokens: 0,
          },
        ],
        estimatedInputTokens: 0,
        estimatedOutputTokens: 0,
        latencyMs: 0,
      };
    };

    try {
      let byokHandled = false;
      if (mode === 'live' && resolveProviderPriority() !== 'demo') {
        try {
          const agentList = wsAgents
            .map((a) => `- id: "${a.id}", name: "${a.name}", role: "${a.role}"`)
            .join('\n');
          const byokRes = await tryByokTextChain({
            signal: abortCtrl.signal,
            dedupeKey: `plan-${activeWorkspace.id}-${objective.slice(0, 80)}`,
            jsonMode: true,
            temperature: 0.4,
            maxOutputTokens: 1200,
            systemPrompt:
              'You are TASKVERSE AI Team Manager. Return ONLY valid JSON with shape: { "summary": string, "steps": [{ "title": string, "description": string, "assignedRole": string, "assignedAgentId": string, "assignedAgentName": string, "requiresHumanApproval": boolean }] }. Create 3 to 5 concrete sequential steps using ONLY the listed agents.',
            userPrompt: `Objective: ${objective}\nAvailable agents:\n${agentList || '- id: "agent-manager", name: "AI Team Manager", role: "Manager"'}`,
          });

          if (byokRes) {
            const parsed = extractJsonFromText<{
              summary?: string;
              steps?: Array<Partial<WorkPlan['draftSteps'][number]>>;
            }>(byokRes.text);
            const steps: WorkPlan['draftSteps'] = (Array.isArray(parsed?.steps) ? parsed!.steps : [])
              .filter((s) => s && typeof s.title === 'string' && s.title.trim())
              .slice(0, 6)
              .map((s, idx) => {
                const matched =
                  wsAgents.find((a) => a.id === s.assignedAgentId || a.name === s.assignedAgentName) ||
                  wsAgents[idx % Math.max(1, wsAgents.length)];
                return {
                  stepIndex: idx + 1,
                  title: String(s.title).trim(),
                  description: String(s.description || 'Execute step and submit for human review.').trim(),
                  assignedRole: String(s.assignedRole || matched?.role || 'Specialist').trim(),
                  assignedAgentId: matched?.id || 'agent-manager',
                  assignedAgentName: matched?.name || 'AI Team Manager',
                  dependsOnStepIndices: idx > 0 ? [idx] : [],
                  requiresHumanApproval: Boolean(s.requiresHumanApproval),
                  estimatedTokens: 250,
                };
              });
            if (steps.length > 0) {
              data = {
                objective,
                summary:
                  parsed?.summary?.trim() ||
                  `Execution plan generated directly via ${byokRes.provider.toUpperCase()} (${byokRes.model}).`,
                provider: byokRes.provider,
                model: byokRes.model,
                isSimulated: false,
                steps,
                estimatedInputTokens: byokRes.estimatedInputTokens,
                estimatedOutputTokens: byokRes.estimatedOutputTokens,
                latencyMs: byokRes.latencyMs,
                keySource: 'byok_browser',
              };
              byokHandled = true;
            }
          }
        } catch (err) {
          if (err instanceof ByokError && err.isQuotaError) {
            recordQuotaFallback(`${err.provider === 'gemini' ? 'Google Gemini' : 'Groq'} (BYOK)`, err.retryAfterSec);
            notify('warning', QUOTA_FALLBACK_MESSAGE);
            data = buildDemoPlan();
            byokHandled = true;
          } else {
            throw err;
          }
        }
      }

      if (!byokHandled) {
        if (mode === 'live' && resolveProviderPriority() === 'demo') {
          notify('warning', QUOTA_FALLBACK_MESSAGE);
          data = buildDemoPlan();
        } else {
          const authHdrs = mode === 'live' ? await getAuthHeaders() : {};
          const res = await fetch('/api/manager/plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHdrs },
            signal: abortCtrl.signal,
            body: JSON.stringify({
              workspaceId: activeWorkspace.id,
              requestId,
              idempotencyKey: requestId,
              objective,
              mode,
              availableAgents: wsAgents.map((a) => ({
                id: a.id,
                name: a.name,
                role: a.role,
                description: a.description,
              })),
            }),
          });
          const body = await res.json();
          if (!res.ok) {
            if (mode === 'live' && isQuotaOrRateLimitResponse(res.status, body)) {
              recordQuotaFallback('Default Server AI', parseRetryAfterSec(res, body));
              notify('warning', QUOTA_FALLBACK_MESSAGE);
              data = buildDemoPlan();
            } else {
              const errRec: UsageRecord = {
                id: `use-${Date.now()}`,
                workspaceId: activeWorkspace.id,
                operation: 'manager_plan',
                agentName: 'AI Team Manager',
                provider: mode === 'live' ? 'gemini' : 'demo_simulated',
                model: mode === 'live' ? providerStatus?.model || 'gemini-3.5-flash-lite' : 'demo-planner-v2',
                isSimulated: mode !== 'live',
                estimatedInputTokens: 0,
                estimatedOutputTokens: 0,
                latencyMs: 0,
                retryCount: body?.retryCount || 0,
                queueWaitMs: body?.queueWaitMs || 0,
                errorCode: body?.code,
                outcome: 'error',
                timestamp: new Date().toISOString(),
              };
              setState((prev) => ({
                ...prev,
                usageRecords: [errRec, ...prev.usageRecords],
              }));
              throw new Error(body?.error || 'Could not generate execution plan.');
            }
          } else {
            data = body;
          }
        }
      }
    } finally {
      if (planRequestIdRef.current === requestId) {
        planRequestIdRef.current = null;
        planAbortRef.current = null;
      }
    }
    if (!data) {
      throw new Error('Could not generate execution plan.');
    }

    const plan: WorkPlan = {
      id: `pln-${Date.now()}`,
      workspaceId: activeWorkspace.id,
      objective: data.objective,
      summary: data.summary,
      status: 'Awaiting Approval',
      provider: data.provider,
      model: data.model,
      isSimulated: Boolean(data.isSimulated),
      draftSteps: data.steps,
      taskIds: [],
      createdAt: new Date().toISOString(),
    };

    const usage: UsageRecord = {
      id: `use-${Date.now()}`,
      workspaceId: activeWorkspace.id,
      operation: 'manager_plan',
      provider: data.provider,
      model: data.model,
      isSimulated: Boolean(data.isSimulated),
      estimatedInputTokens: data.estimatedInputTokens || 0,
      estimatedOutputTokens: data.estimatedOutputTokens || 0,
      latencyMs: data.latencyMs || 0,
      outcome: 'success',
      timestamp: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      plans: [plan, ...prev.plans],
      usageRecords: [usage, ...prev.usageRecords],
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: data.isSimulated
          ? 'Generated simulated AI Manager plan'
          : 'Generated live AI Manager plan',
        category: 'Execution',
        outcome: 'Pending Approval',
        detail: `${plan.draftSteps.length} steps planned for "${objective.slice(0, 80)}"`,
      }),
    }));
    const isDemoFallback = data.model === 'instant-demo-mode';
    notify(
      isDemoFallback ? 'warning' : data.isSimulated ? 'info' : 'success',
      isDemoFallback
        ? QUOTA_FALLBACK_MESSAGE
        : data.isSimulated
        ? 'Simulated plan generated. Review and approve before queuing.'
        : 'Live AI Engine plan generated. Review and approve before execution.'
    );
    return plan;
  };

  // Approve Plan -> Create sequential dependent TaskItems
  const handleApprovePlan = (planId: string) => {
    const plan = stateRef.current.plans.find((p) => p.id === planId);
    if (!plan || plan.status !== 'Awaiting Approval') return;

    const now = Date.now();
    const idByStepIndex = new Map<number, string>();
    plan.draftSteps.forEach((s) => {
      idByStepIndex.set(s.stepIndex, `tsk-${now}-${s.stepIndex}`);
    });

    const newTasks: TaskItem[] = plan.draftSteps.map((s) => {
      const matchedAgent =
        wsAgents.find((a) => a.id === s.assignedAgentId) ||
        wsAgents.find((a) => a.role.toLowerCase() === s.assignedRole.toLowerCase()) ||
        wsAgents[0];

      return {
        id: idByStepIndex.get(s.stepIndex)!,
        workspaceId: plan.workspaceId,
        title: s.title,
        description: s.description,
        assigneeType: 'agent',
        assigneeId: matchedAgent?.id || 'unassigned',
        assigneeName: matchedAgent?.name || s.assignedAgentName || s.assignedRole,
        priority: s.stepIndex === 1 ? 'High' : 'Medium',
        status: s.requiresHumanApproval ? 'Blocked' : 'Pending',
        demoCreditsEstimated: Math.max(1, Math.round(s.estimatedTokens / 250)),
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        createdAt: new Date().toISOString(),
        planId: plan.id,
        stepOrder: s.stepIndex,
        dependencies: s.dependsOnStepIndices
          .map((d) => idByStepIndex.get(d))
          .filter((x): x is string => Boolean(x)),
        requiresHumanApproval: s.requiresHumanApproval,
        approvalGranted: !s.requiresHumanApproval,
        attempts: 0,
      };
    });

    setState((prev) => ({
      ...prev,
      tasks: [...newTasks, ...prev.tasks],
      plans: prev.plans.map((p) =>
        p.id === planId
          ? {
              ...p,
              status: 'Approved',
              taskIds: newTasks.map((t) => t.id),
              approvedAt: new Date().toISOString(),
            }
          : p
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `Approved AI Manager plan (${newTasks.length} tasks queued)`,
        category: 'Approval',
        outcome: 'Allowed',
        detail: `Plan "${plan.objective.slice(0, 80)}" ready for sequential execution.`,
      }),
    }));
    notify('success', `Plan approved. ${newTasks.length} sequential tasks added to queue.`);
  };

  const handleGrantApproval = (taskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, approvalGranted: true, status: t.status === 'Blocked' ? 'Pending' : t.status }
          : t
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: 'Granted human approval gate on task',
        category: 'Approval',
        outcome: 'Allowed',
        detail: `Unlocked task ID ${taskId} for execution.`,
      }),
    }));
    notify('success', 'Human approval granted. Task is now unlocked to run.');
  };

  // Phase 2: Real or Simulated Single Task Execution (with strict dependency & approval checks)
  const handleRunTask = async (taskId: string, mode: ExecutionMode): Promise<boolean> => {
    const snap = stateRef.current;
    const findAnyTask = (id: string): TaskItem | undefined =>
      (activeCloudReady ? cloudTasksRef.current.find((t) => t.id === id) : undefined) ||
      snap.tasks.find((t) => t.id === id);

    const task = findAnyTask(taskId);
    if (!task) return false;

    if (runningTaskIdsRef.current.has(taskId)) {
      notify('info', `"${task.title}" is already running. Duplicate request prevented.`);
      return false;
    }

    const deps = (task.dependencies || [])
      .map((id) => findAnyTask(id))
      .filter((t): t is TaskItem => Boolean(t));

    const unmet = deps.filter(
      (d) =>
        d.status !== 'Completed' &&
        d.status !== 'Approved' &&
        !(d.status === 'In Review' && Boolean(d.latestOutputId))
    );
    if (unmet.length > 0) {
      const msg = `Prerequisite task(s) must complete first: ${unmet.map((u) => u.title).join(', ')}.`;
      setState((prev) => ({
        ...prev,
        executionLogs: [
          {
            id: `log-${Date.now()}`,
            workspaceId: task.workspaceId,
            taskId: task.id,
            taskTitle: task.title,
            agentId: task.assigneeId,
            agentName: task.assigneeName,
            planId: task.planId,
            status: 'Blocked',
            provider: 'system',
            model: 'dependency-guard',
            isSimulated: false,
            message: msg,
            timestamp: new Date().toISOString(),
          },
          ...prev.executionLogs,
        ],
      }));
      notify('warning', msg);
      return false;
    }

    if (task.requiresHumanApproval && !task.approvalGranted) {
      notify('warning', 'Human approval is required before executing this task.');
      return false;
    }

    const agent =
      snap.agents.find((a) => a.id === task.assigneeId) ||
      snap.agents.find((a) => a.name === task.assigneeName);

    const depContextMap = new Map<string, { taskTitle: string; agentName: string; output: string }>();
    for (const d of deps) {
      const out = d.latestOutputId
        ? snap.agentOutputs.find((o) => o.id === d.latestOutputId)
        : snap.agentOutputs.find((o) => o.taskId === d.id);
      if (out) {
        depContextMap.set(d.id, {
          taskTitle: d.title,
          agentName: out.agentName || d.assigneeName,
          output: out.content.slice(0, 3000),
        });
      }
    }

    // Share completed peer outputs from the same AI team/project so agents collaborate with context
    if (task.projectId && depContextMap.size < 6) {
      const taskPool = activeCloudReady ? cloudTasksRef.current : snap.tasks;
      const peerTasks = taskPool
        .filter(
          (t) =>
            t.projectId === task.projectId &&
            t.id !== task.id &&
            !depContextMap.has(t.id) &&
            (t.status === 'Completed' || t.status === 'Approved' || (t.status === 'In Review' && Boolean(t.latestOutputId)))
        )
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      for (const peer of peerTasks) {
        if (depContextMap.size >= 6) break;
        const out = peer.latestOutputId
          ? snap.agentOutputs.find((o) => o.id === peer.latestOutputId)
          : snap.agentOutputs.find((o) => o.taskId === peer.id);
        if (out) {
          depContextMap.set(peer.id, {
            taskTitle: peer.title,
            agentName: out.agentName || peer.assigneeName,
            output: out.content.slice(0, 1800),
          });
        }
      }
    }

    const dependencyOutputs = Array.from(depContextMap.values());

    runningTaskIdsRef.current.add(taskId);
    const isRetry = task.status === 'Failed';
    const nextAttempt = (task.attempts || 0) + 1;

    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, status: 'Running', errorMessage: undefined, attempts: nextAttempt, lastRunMode: mode }
          : t
      ),
      plans: task.planId
        ? prev.plans.map((p) => (p.id === task.planId ? { ...p, status: 'Running' } : p))
        : prev.plans,
      executionLogs: [
        {
          id: `log-${Date.now()}-s`,
          workspaceId: task.workspaceId,
          taskId: task.id,
          taskTitle: task.title,
          agentId: agent?.id || task.assigneeId,
          agentName: agent?.name || task.assigneeName,
          planId: task.planId,
          status: isRetry ? 'Retried' : 'Started',
          provider: mode === 'live' ? 'gemini' : 'demo_simulated',
          model: mode === 'live' ? 'gemini-3.5-flash-lite' : 'demo-simulator-v2',
          isSimulated: mode !== 'live',
          message: `Attempt #${nextAttempt} started (${mode === 'live' ? 'Live AI Engine' : 'Simulated Demo'}).`,
          timestamp: new Date().toISOString(),
        },
        ...prev.executionLogs,
      ],
    }));

    try {
      let data: {
        outputText: string;
        provider: 'gemini' | 'groq' | 'demo_simulated';
        model: string;
        isSimulated: boolean;
        latencyMs?: number;
        estimatedInputTokens?: number;
        estimatedOutputTokens?: number;
        queueWaitMs?: number;
        retryCount?: number;
        keySource?: 'platform' | 'byok' | 'byok_browser' | 'none';
      } | null = null;

      if (mode === 'live' && resolveProviderPriority() !== 'demo') {
        try {
          const depText = dependencyOutputs
            .map((d) => `Dependency "${d.taskTitle}":\n${d.output.slice(0, 800)}`)
            .join('\n\n');
          const byokRes = await tryByokTextChain({
            dedupeKey: `task-${task.id}-attempt-${nextAttempt}`,
            temperature: 0.5,
            maxOutputTokens: 1600,
            systemPrompt: `You are ${agent?.name || task.assigneeName}, role: ${agent?.role || 'Specialist Agent'}. ${agent?.instructions || 'Provide clear, accurate, structured deliverables for human review.'}`,
            userPrompt: `Task: ${task.title}\nDescription: ${task.description}${task.revisionInstructions ? `\nRevision instructions: ${task.revisionInstructions}` : ''}${depText ? `\n\n${depText}` : ''}\n\nProduce a clear, structured deliverable for human review.`,
          });
          if (byokRes) {
            data = {
              outputText: byokRes.text,
              provider: byokRes.provider,
              model: byokRes.model,
              isSimulated: false,
              latencyMs: byokRes.latencyMs,
              estimatedInputTokens: byokRes.estimatedInputTokens,
              estimatedOutputTokens: byokRes.estimatedOutputTokens,
              keySource: 'byok_browser',
            };
          }
        } catch (err) {
          if (err instanceof ByokError && err.isQuotaError) {
            recordQuotaFallback(`${err.provider === 'gemini' ? 'Google Gemini' : 'Groq'} (BYOK)`, err.retryAfterSec);
            notify('warning', QUOTA_FALLBACK_MESSAGE);
            const demo = generateInstantDemoReply({
              speakerName: agent?.name || task.assigneeName,
              prompt: task.title,
              kind: 'task',
            });
            data = {
              outputText: demo.text,
              provider: 'demo_simulated',
              model: 'instant-demo-mode',
              isSimulated: true,
              latencyMs: 0,
              estimatedInputTokens: 0,
              estimatedOutputTokens: 0,
              keySource: 'none',
            };
          } else {
            throw err;
          }
        }
      } else if (mode === 'live' && resolveProviderPriority() === 'demo') {
        notify('warning', QUOTA_FALLBACK_MESSAGE);
        const demo = generateInstantDemoReply({
          speakerName: agent?.name || task.assigneeName,
          prompt: task.title,
          kind: 'task',
        });
        data = {
          outputText: demo.text,
          provider: 'demo_simulated',
          model: 'instant-demo-mode',
          isSimulated: true,
          latencyMs: 0,
          estimatedInputTokens: 0,
          estimatedOutputTokens: 0,
          keySource: 'none',
        };
      }

      if (!data) {
        const authHdrs = mode === 'live' ? await getAuthHeaders() : {};
        const res = await fetch('/api/execution/run-task', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHdrs },
          body: JSON.stringify({
            workspaceId: resolveApiWorkspaceId(
              task.workspaceId,
              user?.id ?? null,
              activeCloudReady && task.workspaceId === activeWorkspace.id
            ),
            taskId: task.id,
            requestId: `${task.id}-attempt-${nextAttempt}`,
            idempotencyKey: `${task.id}-attempt-${nextAttempt}`,
            mode,
            taskTitle: task.title,
            taskDescription: task.description,
            requiresHumanApproval: Boolean(task.requiresHumanApproval),
            approvalGranted: Boolean(task.approvalGranted),
            agent: {
              id: agent?.id || task.assigneeId,
              name: agent?.name || task.assigneeName,
              role: agent?.role || 'Specialist Agent',
              instructions:
                agent?.instructions ||
                'Provide clear, accurate, structured deliverables for human review.',
              capabilities: agent?.capabilities || ['Structured analysis'],
            },
            dependencyOutputs,
            revisionInstructions: task.revisionInstructions || undefined,
          }),
        });

        const body = await res.json();
        if (!res.ok) {
          if (mode === 'live' && isQuotaOrRateLimitResponse(res.status, body)) {
            recordQuotaFallback('Default Server AI', parseRetryAfterSec(res, body));
            notify('warning', QUOTA_FALLBACK_MESSAGE);
            const demo = generateInstantDemoReply({
              speakerName: agent?.name || task.assigneeName,
              prompt: task.title,
              kind: 'task',
            });
            data = {
              outputText: demo.text,
              provider: 'demo_simulated',
              model: 'instant-demo-mode',
              isSimulated: true,
              latencyMs: 0,
              estimatedInputTokens: 0,
              estimatedOutputTokens: 0,
              keySource: 'none',
            };
          } else {
            throw new Error(body?.error || 'Execution engine returned an error.');
          }
        } else {
          data = body;
        }
      }

      if (!data) {
        throw new Error('Execution engine returned no output.');
      }

      const outputId = `out-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const newOutput: AgentOutput = {
        id: outputId,
        workspaceId: task.workspaceId,
        taskId: task.id,
        taskTitle: task.title,
        agentId: agent?.id || task.assigneeId,
        agentName: agent?.name || task.assigneeName,
        agentRole: agent?.role || 'Specialist Agent',
        content: data.outputText,
        provider: data.provider,
        model: data.model,
        isSimulated: Boolean(data.isSimulated),
        latencyMs: data.latencyMs || 0,
        estimatedInputTokens: data.estimatedInputTokens || 0,
        estimatedOutputTokens: data.estimatedOutputTokens || 0,
        createdAt: new Date().toISOString(),
      };

      const usageRec: UsageRecord = {
        id: `use-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        workspaceId: task.workspaceId,
        operation: 'agent_execution',
        agentName: agent?.name || task.assigneeName,
        provider: data.provider,
        model: data.model,
        isSimulated: Boolean(data.isSimulated),
        estimatedInputTokens: data.estimatedInputTokens || 0,
        estimatedOutputTokens: data.estimatedOutputTokens || 0,
        latencyMs: data.latencyMs || 0,
        queueWaitMs: data.queueWaitMs || 0,
        retryCount: data.retryCount || 0,
        keySource: data.keySource,
        outcome: 'success',
        timestamp: new Date().toISOString(),
      };

      setState((prev) => {
        const updatedTasks = prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: 'In Review' as const,
                boardStatus: 'In Review' as const,
                latestOutputId: outputId,
                errorMessage: undefined,
                deliverableSummary: data.isSimulated
                  ? '[SIMULATED] Output saved — awaiting human review.'
                  : `Verified output saved via ${data.model} (${data.latencyMs}ms) — awaiting human review.`,
              }
            : t
        );

        const updatedPlans = prev.plans.map((p) => {
          if (p.id !== task.planId) return p;
          const pTasks = updatedTasks.filter((t) => p.taskIds.includes(t.id));
          const allDone =
            pTasks.length > 0 &&
            pTasks.every(
              (t) =>
                t.status === 'Completed' ||
                t.status === 'Approved' ||
                (t.status === 'In Review' && Boolean(t.latestOutputId))
            );
          return allDone ? { ...p, status: 'Completed' as const } : p;
        });

        return {
          ...prev,
          tasks: updatedTasks,
          plans: updatedPlans,
          agentOutputs: [newOutput, ...prev.agentOutputs],
          usageRecords: [usageRec, ...prev.usageRecords],
          notifications: appendNotification(prev, {
            type: 'review_requested',
            title: `Ready for review: ${task.title}`,
            detail: `${newOutput.agentName} finished execution (${data.isSimulated ? 'Simulated' : data.model}). Approve, reject, or request revisions.`,
            targetRoute: 'reviews',
            targetId: task.id,
          }),
          executionLogs: [
            {
              id: `log-${Date.now()}-c`,
              workspaceId: task.workspaceId,
              taskId: task.id,
              taskTitle: task.title,
              agentId: newOutput.agentId,
              agentName: newOutput.agentName,
              planId: task.planId,
              status: 'Completed',
              provider: data.provider,
              model: data.model,
              isSimulated: Boolean(data.isSimulated),
              message: data.isSimulated
                ? 'Simulated output saved and moved to In Review.'
                : `Completed via ${data.model} and moved to In Review.`,
              latencyMs: data.latencyMs,
              estimatedTokens:
                (data.estimatedInputTokens || 0) + (data.estimatedOutputTokens || 0),
              timestamp: new Date().toISOString(),
            },
            ...prev.executionLogs,
          ],
          auditLogs: appendAudit(prev, {
            actor: newOutput.agentName,
            actorRole: 'System',
            action: `Moved to In Review: ${task.title}`,
            category: 'Execution',
            outcome: 'Allowed',
            detail: data.isSimulated
              ? 'Simulated demo execution output stored for review.'
              : `Live AI Engine execution output stored (${data.model}) for review.`,
          }),
        };
      });

      const isDemoFallback = data.model === 'instant-demo-mode';
      if (activeCloudReady) {
        void cloudUpdateTaskFields(taskId, {
          status: 'In Review',
          boardStatus: 'In Review',
          latestOutputId: outputId,
          deliverableSummary: isDemoFallback
            ? '[DEMO] Simulated preview only — no live AI or automation executed.'
            : data.isSimulated
            ? '[SIMULATED] Output saved — awaiting human review.'
            : `Verified output saved via ${data.model} (${data.latencyMs}ms) — awaiting human review.`,
          attempts: nextAttempt,
          lastRunMode: mode,
        }).catch(() => undefined);
      }

      notify(
        isDemoFallback ? 'warning' : data.isSimulated ? 'info' : 'success',
        isDemoFallback
          ? QUOTA_FALLBACK_MESSAGE
          : data.isSimulated
          ? `Simulated output saved for "${task.title}" and queued for review.`
          : `"${task.title}" finished via ${data.model} and moved to In Review.`
      );
      if (!isDemoFallback) {
        void emitWorkflowEvent(
          'agent_task_completed',
          `agent-done-${task.id}-${newOutput.id}`,
          `AI agent completed "${task.title}"`,
          {
            taskId: task.id,
            title: task.title,
            priority: task.priority,
            status: 'In Review',
            agentId: newOutput.agentId,
            agentName: newOutput.agentName,
            isSimulated: Boolean(data.isSimulated),
          }
        );
      }
      return true;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Execution failed.';
      const errUsage: UsageRecord = {
        id: `use-${Date.now()}-err`,
        workspaceId: task.workspaceId,
        operation: 'agent_execution',
        provider: mode === 'live' ? 'gemini' : 'demo_simulated',
        model: mode === 'live' ? 'gemini-3.5-flash-lite' : 'demo-simulator-v2',
        isSimulated: mode !== 'live',
        estimatedInputTokens: 0,
        estimatedOutputTokens: 0,
        latencyMs: 0,
        outcome: 'error',
        timestamp: new Date().toISOString(),
      };

      if (activeCloudReady) {
        void cloudUpdateTaskFields(taskId, {
          status: 'Failed',
          errorMessage: errorMsg.slice(0, 400),
          attempts: nextAttempt,
          lastRunMode: mode,
        }).catch(() => undefined);
      }

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId ? { ...t, status: 'Failed', errorMessage: errorMsg } : t
        ),
        plans: task.planId
          ? prev.plans.map((p) =>
              p.id === task.planId ? { ...p, status: 'Partial Failure' } : p
            )
          : prev.plans,
        usageRecords: [errUsage, ...prev.usageRecords],
        executionLogs: [
          {
            id: `log-${Date.now()}-f`,
            workspaceId: task.workspaceId,
            taskId: task.id,
            taskTitle: task.title,
            agentId: agent?.id || task.assigneeId,
            agentName: agent?.name || task.assigneeName,
            planId: task.planId,
            status: 'Failed',
            provider: mode === 'live' ? 'gemini' : 'demo_simulated',
            model: mode === 'live' ? 'gemini-3.5-flash-lite' : 'demo-simulator-v2',
            isSimulated: mode !== 'live',
            message: 'Execution failed; task is eligible for retry.',
            errorDetail: errorMsg,
            timestamp: new Date().toISOString(),
          },
          ...prev.executionLogs,
        ],
        auditLogs: appendAudit(prev, {
          actor: agent?.name || task.assigneeName,
          actorRole: 'System',
          action: `Task execution failed: ${task.title}`,
          category: 'Execution',
          outcome: 'Blocked',
          detail: errorMsg,
        }),
      }));
      notify('warning', `Task failed: ${errorMsg}`);
      return false;
    } finally {
      runningTaskIdsRef.current.delete(taskId);
    }
  };

  // Strict sequential execution loop across an approved plan
  const handleRunSequence = async (planId: string, mode: ExecutionMode) => {
    const plan = stateRef.current.plans.find((p) => p.id === planId);
    if (!plan) return;
    for (const tid of plan.taskIds) {
      const current =
        (activeCloudReady ? cloudTasksRef.current.find((t) => t.id === tid) : undefined) ||
        stateRef.current.tasks.find((t) => t.id === tid);
      if (!current) continue;
      if (
        current.status === 'Completed' ||
        current.status === 'Approved' ||
        (current.status === 'In Review' && Boolean(current.latestOutputId))
      ) {
        continue;
      }
      if (current.requiresHumanApproval && !current.approvalGranted) {
        notify('warning', `Sequence paused at "${current.title}" awaiting human approval.`);
        break;
      }
      const ok = await handleRunTask(tid, mode);
      if (!ok) {
        notify('warning', `Sequence halted at "${current.title}". Fix the error and retry.`);
        break;
      }
    }
  };

  // AI Team Builder approval
  const handleApproveProposedAgents = (proposed: ProposedAgent[], prompt: string) => {
    const created: AIAgent[] = proposed.map((p, idx) => ({
      id: `ag-${Date.now()}-${idx}`,
      workspaceId: activeWorkspace.id,
      name: p.name,
      role: p.role,
      department: p.department,
      description: p.description,
      instructions: `You are ${p.name}, acting as ${p.role}. ${p.description}`,
      capabilities: p.tools,
      responsibilities: p.responsibilities,
      tools: p.tools,
      permissions: p.permissions,
      dailyTaskLimit: p.dailyTaskLimit,
      monthlyCreditCap: p.monthlyCreditCap,
      requiresApprovalForExternal: p.requiresApprovalForExternal,
      status: 'Ready',
      source: 'team_builder',
      modelPreference: 'gemini-3.5-flash-lite',
      createdAt: new Date().toISOString(),
    }));

    setState((prev) => ({
      ...prev,
      agents: [...created, ...prev.agents],
      workspaces: prev.workspaces.map((w) =>
        w.id === prev.activeWorkspaceId
          ? { ...w, demoCreditsUsed: Math.min(w.demoCreditsTotal, w.demoCreditsUsed + created.length * 2) }
          : w
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `Approved ${created.length} proposed AI agent blueprints`,
        category: 'Agent',
        outcome: 'Allowed',
        detail: `Created via AI Team Builder from prompt: "${prompt.slice(0, 90)}"`,
      }),
    }));
    notify('success', `${created.length} AI agent(s) added to My AI Agents.`);
  };

  // Launch Guided AI Team (reuses existing Firestore `projects` collection + workspace agents)
  const handleCreateAITeam = async (payload: CreateAITeamPayload): Promise<string | null> => {
    const now = new Date().toISOString();
    const teamId = `team-${Date.now()}`;
    const newAgents: AIAgent[] = [];
    const memberMeta = payload.roles.map((r, idx) => {
      const existing = r.existingAgentId
        ? state.agents.find((a) => a.id === r.existingAgentId)
        : undefined;
      const agentId = existing ? existing.id : makeUniqueId(`ag-tm-${idx}`);
      if (!existing) {
        newAgents.push({
          id: agentId,
          workspaceId: activeWorkspace.id,
          name: r.name,
          role: r.assignedRole,
          department: r.department,
          description: r.description,
          instructions: r.instructions,
          capabilities: r.capabilities,
          responsibilities: r.capabilities,
          tools: r.tools,
          permissions: r.permissions,
          dailyTaskLimit: r.dailyTaskLimit,
          monthlyCreditCap: r.monthlyCreditCap,
          requiresApprovalForExternal: true,
          status: 'Ready',
          source: 'team_builder',
          modelPreference: 'gemini-3.5-flash-lite',
          createdAt: now,
        });
      }
      return {
        agentId,
        agentName: existing ? existing.name : r.name,
        assignedRole: r.assignedRole,
        isLeader: r.draftId === payload.leaderDraftId,
      };
    });

    const leader = memberMeta.find((m) => m.isLeader) || memberMeta[0];
    const teamProject: Project = {
      id: teamId,
      workspaceId: activeWorkspace.id,
      name: payload.name.slice(0, 120),
      description: payload.goal.slice(0, 800),
      status: 'Active',
      ownerName: actorName.slice(0, 80),
      memberIds: [],
      agentIds: memberMeta.map((m) => m.agentId),
      sharedNotes: encodeTeamNotes({
        category: payload.category,
        goal: payload.goal,
        templateId: payload.templateId,
        leaderAgentId: leader?.agentId || '',
        leaderName: leader?.agentName || 'AI Team Manager',
        members: memberMeta,
      }),
      targetDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      createdAt: now,
      updatedAt: now,
    };

    if (activeCloudReady) {
      try {
        await cloudCreateProject(teamProject);
        void cloudAppendActivityLog({
          workspaceId: activeWorkspace.id,
          actor: actorName,
          actorRole,
          action: `Launched AI Team: ${teamProject.name}`,
          category: 'Agent',
          outcome: 'Allowed',
          detail: `${memberMeta.length} roles (${payload.category}) led by ${leader?.agentName || 'AI Manager'}.`,
        }).catch(() => undefined);
      } catch (err) {
        notify('warning', classifyFirestoreError(err).message);
        return null;
      }
    }

    setState((prev) => ({
      ...prev,
      agents: newAgents.length > 0 ? [...newAgents, ...prev.agents] : prev.agents,
      projects: activeCloudReady ? prev.projects : [teamProject, ...prev.projects],
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Launched AI Team: ${teamProject.name}`,
        category: 'Agent',
        outcome: 'Allowed',
        detail: `${memberMeta.length} AI agent(s) assigned under leader ${leader?.agentName || 'AI Manager'}.`,
      }),
    }));
    notify(
      'success',
      activeCloudReady
        ? `AI Team "${teamProject.name}" launched and saved to Cloud Firestore.`
        : `AI Team "${teamProject.name}" launched in your workspace.`
    );
    return teamProject.id;
  };

  // Helper to persist updated AI Team metadata inside the existing `projects` collection
  const persistTeamRecord = async (
    teamId: string,
    patch: {
      name?: string;
      goal?: string;
      category?: AITeamCategory;
      leaderAgentId?: string;
      leaderName?: string;
      members?: AITeamMemberMeta[];
      status?: ProjectStatus;
      archived?: boolean;
    },
    auditAction: string,
    auditDetail: string
  ): Promise<boolean> => {
    const project = wsProjects.find((p) => p.id === teamId);
    if (!project) return false;
    const decoded = decodeTeamFromProject(project, activeCloudReady ? 'firestore_cloud' : 'local_workspace');
    if (!decoded) return false;

    const nextName = (patch.name ?? decoded.name).trim().slice(0, 120) || decoded.name;
    const nextGoal = (patch.goal ?? decoded.goal).trim().slice(0, 800) || decoded.goal;
    const nextCategory = patch.category ?? decoded.category;
    const normalized = normalizeTeamMembers(
      patch.members ?? decoded.members,
      patch.leaderAgentId ?? decoded.leaderAgentId
    );
    const nextLeaderName = patch.leaderName ?? normalized.leaderName;
    const nextStatus = patch.status ?? project.status;
    const nextArchived = patch.archived ?? decoded.archived;
    const projectPatch: Partial<Project> = {
      name: nextName,
      description: nextGoal,
      status: nextStatus,
      agentIds: normalized.members.map((m) => m.agentId),
      sharedNotes: encodeTeamNotes({
        category: nextCategory,
        goal: nextGoal,
        templateId: decoded.templateId,
        leaderAgentId: normalized.leaderAgentId,
        leaderName: nextLeaderName,
        members: normalized.members,
        archived: nextArchived,
      }),
    };

    if (activeCloudReady) {
      try {
        await cloudUpdateProject(teamId, projectPatch);
        void cloudAppendActivityLog({
          workspaceId: activeWorkspace.id,
          actor: actorName,
          actorRole,
          action: auditAction,
          category: 'Agent',
          outcome: 'Allowed',
          detail: auditDetail,
        }).catch(() => undefined);
      } catch (err) {
        notify('warning', classifyFirestoreError(err).message);
        return false;
      }
    } else {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === teamId ? { ...p, ...projectPatch, updatedAt: new Date().toISOString() } : p
        ),
        auditLogs: appendAudit(prev, {
          actor: actorName,
          actorRole,
          action: auditAction,
          category: 'Agent',
          outcome: 'Allowed',
          detail: auditDetail,
        }),
      }));
    }
    return true;
  };

  const handleUpdateAITeam = async (
    teamId: string,
    patch: { name: string; goal: string; category: AITeamCategory; leaderAgentId: string }
  ): Promise<boolean> => {
    if (!canManageAITeam(actorRole)) {
      notify('warning', 'Only Workspace Owners, Admins, or Managers can edit AI teams.');
      return false;
    }
    const ok = await persistTeamRecord(
      teamId,
      patch,
      `Updated AI Team: ${patch.name}`,
      `Category: ${patch.category} · Updated goal and leadership settings.`
    );
    if (ok) notify('success', `Saved changes to "${patch.name}".`);
    return ok;
  };

  // Safe archive (never hard-deletes production Firestore records; keeps status valid under published rules)
  const handleArchiveAITeam = async (teamId: string): Promise<boolean> => {
    if (!canManageAITeam(actorRole)) {
      notify('warning', 'Only Workspace Owners, Admins, or Managers can archive AI teams.');
      return false;
    }
    const project = wsProjects.find((p) => p.id === teamId);
    const ok = await persistTeamRecord(
      teamId,
      { status: 'On Hold', archived: true },
      `Archived AI Team: ${project?.name || teamId}`,
      'Team archived safely without deleting historical tasks or AI agents.'
    );
    if (ok) notify('info', `Archived "${project?.name || 'AI Team'}". Existing tasks and agents remain intact.`);
    return ok;
  };

  const handleAddTeamMember = async (
    teamId: string,
    input:
      | { kind: 'existing'; agentId: string; assignedRole?: string; setAsLeader?: boolean }
      | {
          kind: 'new';
          name: string;
          assignedRole: string;
          description: string;
          instructions: string;
          capabilities: string[];
          communicationStyle?: string;
          setAsLeader?: boolean;
        }
  ): Promise<boolean> => {
    if (!canManageAITeam(actorRole)) {
      notify('warning', 'Only Workspace Owners, Admins, or Managers can add AI team members.');
      return false;
    }
    const project = wsProjects.find((p) => p.id === teamId);
    const decoded = project
      ? decodeTeamFromProject(project, activeCloudReady ? 'firestore_cloud' : 'local_workspace')
      : null;
    if (!decoded) return false;
    if (decoded.members.length >= 12) {
      notify('warning', 'This team already has the maximum of 12 AI members.');
      return false;
    }

    const now = new Date().toISOString();
    let memberEntry: AITeamMemberMeta;
    let newAgent: AIAgent | null = null;

    if (input.kind === 'existing') {
      const existing = stateRef.current.agents.find(
        (a) => a.id === input.agentId && a.workspaceId === activeWorkspace.id
      );
      if (!existing) {
        notify('warning', 'Selected workspace agent was not found.');
        return false;
      }
      if (decoded.members.some((m) => m.agentId === existing.id)) {
        notify('info', `${existing.name} is already on this team.`);
        return false;
      }
      memberEntry = {
        agentId: existing.id,
        agentName: existing.name,
        assignedRole: (input.assignedRole || existing.role).trim(),
        isLeader: Boolean(input.setAsLeader),
      };
    } else {
      const agentId = makeUniqueId('ag-tm');
      const caps = input.capabilities.filter((c) => c.trim().length > 0);
      newAgent = {
        id: agentId,
        workspaceId: activeWorkspace.id,
        name: input.name.trim(),
        role: input.assignedRole.trim() || 'Specialist Agent',
        department: decoded.category,
        description: input.description.trim() || `Specialist supporting ${decoded.name}.`,
        instructions:
          input.instructions.trim() ||
          `You are ${input.name.trim()}, acting as ${input.assignedRole.trim() || 'Specialist Agent'}. Team goal: ${decoded.goal}`,
        capabilities: caps.length > 0 ? caps : ['Structured analysis', 'Draft deliverables'],
        responsibilities: caps.length > 0 ? caps : [input.description.trim() || 'Execute assigned team tasks'],
        tools: ['Task Planner', 'Draft Editor'],
        permissions: ['Draft internal deliverables', 'Requires human approval for external actions'],
        dailyTaskLimit: 25,
        monthlyCreditCap: 300,
        requiresApprovalForExternal: true,
        status: 'Ready',
        source: 'team_builder',
        modelPreference: 'gemini-3.5-flash-lite',
        communicationStyle: input.communicationStyle?.trim() || undefined,
        createdAt: now,
      };
      memberEntry = {
        agentId,
        agentName: newAgent.name,
        assignedRole: newAgent.role,
        isLeader: Boolean(input.setAsLeader),
      };
    }

    const ok = await persistTeamRecord(
      teamId,
      {
        members: [...decoded.members, memberEntry],
        leaderAgentId: input.setAsLeader ? memberEntry.agentId : decoded.leaderAgentId,
        leaderName: input.setAsLeader ? memberEntry.agentName : decoded.leaderName,
      },
      `Added AI member to ${decoded.name}: ${memberEntry.agentName}`,
      `Assigned role: ${memberEntry.assignedRole}${input.setAsLeader ? ' (Team Leader)' : ''}.`
    );

    if (ok && newAgent) {
      setState((prev) => ({ ...prev, agents: [newAgent!, ...prev.agents] }));
    }
    if (ok) notify('success', `Added "${memberEntry.agentName}" to ${decoded.name}.`);
    return ok;
  };

  const handleUpdateTeamMember = async (
    teamId: string,
    agentId: string,
    patch: {
      name: string;
      assignedRole: string;
      description: string;
      instructions: string;
      capabilities: string[];
      communicationStyle?: string;
      setAsLeader?: boolean;
    }
  ): Promise<boolean> => {
    if (!canManageAITeam(actorRole)) {
      notify('warning', 'Only Workspace Owners, Admins, or Managers can edit AI team members.');
      return false;
    }
    const project = wsProjects.find((p) => p.id === teamId);
    const decoded = project
      ? decodeTeamFromProject(project, activeCloudReady ? 'firestore_cloud' : 'local_workspace')
      : null;
    if (!decoded) return false;

    const updatedMembers = decoded.members.map((m) =>
      m.agentId === agentId
        ? {
            ...m,
            agentName: patch.name.trim() || m.agentName,
            assignedRole: patch.assignedRole.trim() || m.assignedRole,
            isLeader: patch.setAsLeader ? true : m.isLeader,
          }
        : patch.setAsLeader
        ? { ...m, isLeader: false }
        : m
    );

    const ok = await persistTeamRecord(
      teamId,
      {
        members: updatedMembers,
        leaderAgentId: patch.setAsLeader
          ? agentId
          : decoded.leaderAgentId === agentId
          ? agentId
          : decoded.leaderAgentId,
        leaderName:
          patch.setAsLeader || decoded.leaderAgentId === agentId
            ? patch.name.trim()
            : decoded.leaderName,
      },
      `Updated AI member in ${decoded.name}: ${patch.name.trim()}`,
      `Role: ${patch.assignedRole.trim()}`
    );

    if (ok) {
      const caps = patch.capabilities.filter((c) => c.trim().length > 0);
      setState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === agentId
            ? {
                ...a,
                name: patch.name.trim() || a.name,
                role: patch.assignedRole.trim() || a.role,
                description: patch.description.trim() || a.description,
                instructions: patch.instructions.trim() || a.instructions,
                capabilities: caps.length > 0 ? caps : a.capabilities,
                responsibilities: caps.length > 0 ? caps : a.responsibilities,
                communicationStyle: patch.communicationStyle?.trim() || a.communicationStyle,
              }
            : a
        ),
      }));
      notify('success', `Saved "${patch.name.trim()}".`);
    }
    return ok;
  };

  const handleRemoveTeamMember = async (teamId: string, agentId: string): Promise<boolean> => {
    if (!canManageAITeam(actorRole)) {
      notify('warning', 'Only Workspace Owners, Admins, or Managers can remove AI team members.');
      return false;
    }
    const project = wsProjects.find((p) => p.id === teamId);
    const decoded = project
      ? decodeTeamFromProject(project, activeCloudReady ? 'firestore_cloud' : 'local_workspace')
      : null;
    if (!decoded) return false;

    if (decoded.members.length <= 1) {
      notify('warning', 'A team must keep at least one AI member. Add another member before removing this one.');
      return false;
    }

    const removed = decoded.members.find((m) => m.agentId === agentId);
    const remaining = decoded.members.filter((m) => m.agentId !== agentId);
    const nextLeader =
      decoded.leaderAgentId === agentId
        ? remaining[0]
        : remaining.find((m) => m.agentId === decoded.leaderAgentId) || remaining[0];

    const ok = await persistTeamRecord(
      teamId,
      {
        members: remaining,
        leaderAgentId: nextLeader?.agentId,
        leaderName: nextLeader?.agentName,
      },
      `Removed AI member from ${decoded.name}: ${removed?.agentName || agentId}`,
      decoded.leaderAgentId === agentId && nextLeader
        ? `Leadership automatically reassigned to ${nextLeader.agentName}.`
        : 'Agent remains available in My AI Agents.'
    );
    if (ok) notify('info', `Removed ${removed?.agentName || 'member'} from ${decoded.name}.`);
    return ok;
  };

  // Sequential team sprint runner with live progress callback & safe halt on failure
  const handleRunTeamSprint = async (
    teamId: string,
    mode: ExecutionMode,
    onProgress?: (state: { current: number; total: number; title: string }) => void
  ): Promise<{ succeeded: number; failed: number; haltedTitle?: string }> => {
    const taskPool = activeCloudReady ? cloudTasksRef.current : stateRef.current.tasks;
    const queue = taskPool
      .filter(
        (t) =>
          t.projectId === teamId &&
          (t.status === 'Pending' ||
            t.status === 'To Do' ||
            t.status === 'Backlog' ||
            t.status === 'Failed' ||
            (t.status === 'Blocked' && (!t.requiresHumanApproval || t.approvalGranted)))
      )
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

    if (queue.length === 0) {
      notify('info', 'No queued or failed tasks to run for this team.');
      return { succeeded: 0, failed: 0 };
    }

    let succeeded = 0;
    let failed = 0;
    for (let i = 0; i < queue.length; i += 1) {
      const t = queue[i];
      onProgress?.({ current: i + 1, total: queue.length, title: t.title });
      const ok = await handleRunTask(t.id, mode);
      if (ok) {
        succeeded += 1;
      } else {
        failed += 1;
        return { succeeded, failed, haltedTitle: t.title };
      }
    }
    return { succeeded, failed };
  };

  const handleCreateCustomAgent = (data: {
    name: string;
    role: string;
    department: string;
    description: string;
    instructions: string;
    capabilities: string[];
    dailyTaskLimit: number;
    monthlyCreditCap: number;
    requiresApprovalForExternal: boolean;
  }) => {
    const newAgent: AIAgent = {
      id: makeUniqueId('ag-custom'),
      workspaceId: activeWorkspace.id,
      ...data,
      responsibilities: [data.description],
      tools: data.capabilities.slice(0, 4),
      permissions: data.requiresApprovalForExternal
        ? ['Read workspace state', 'External actions require approval']
        : ['Read workspace state', 'Draft deliverables'],
      status: 'Ready',
      source: 'custom',
      modelPreference: 'gemini-3.5-flash-lite',
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      agents: [newAgent, ...prev.agents],
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `Created custom agent: ${data.name}`,
        category: 'Agent',
        outcome: 'Allowed',
        detail: `Role: ${data.role} · Model: gemini-3.5-flash-lite`,
      }),
    }));
    notify('success', `Custom agent "${data.name}" created.`);
  };

  const handleUpdateAgent = (id: string, patch: Partial<AIAgent>) => {
    setState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: 'Updated agent configuration',
        category: 'Agent',
        outcome: 'Allowed',
        detail: `Saved updated instructions/guardrails for agent ID ${id}.`,
      }),
    }));
    notify('success', 'Agent configuration saved.');
  };

  const handleDeleteAgent = (id: string) => {
    const target = state.agents.find((a) => a.id === id);
    setState((prev) => ({
      ...prev,
      agents: prev.agents.filter((a) => a.id !== id),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `Removed agent ${target?.name || id}`,
        category: 'Agent',
        outcome: 'Recorded',
        detail: 'Agent removed from active workspace.',
      }),
    }));
    setSelectedAgentId(null);
    notify('info', 'Agent removed.');
  };

  const handleInstallTemplate = (tpl: MarketplaceTemplate) => {
    const newAgent: AIAgent = {
      id: makeUniqueId('ag-tpl'),
      workspaceId: activeWorkspace.id,
      name: tpl.name,
      role: tpl.role,
      department: tpl.category,
      description: tpl.description,
      instructions: tpl.instructions,
      capabilities: tpl.capabilities,
      responsibilities: tpl.responsibilities,
      tools: tpl.tools,
      permissions: tpl.permissions,
      dailyTaskLimit: tpl.dailyTaskLimit,
      monthlyCreditCap: tpl.monthlyCreditCap,
      requiresApprovalForExternal: true,
      status: 'Ready',
      source: 'marketplace',
      modelPreference: 'gemini-3.5-flash-lite',
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      agents: [newAgent, ...prev.agents],
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `Installed marketplace blueprint: ${tpl.name}`,
        category: 'Agent',
        outcome: 'Allowed',
        detail: `Added ${tpl.role} with approval guardrails.`,
      }),
    }));
    notify('success', `"${tpl.name}" added to My AI Agents.`);
  };

  const handleAddMarketplaceAgentToTeam = ({
    marketplaceAgent,
    assignedRole,
    teamProjectId,
  }: {
    marketplaceAgent: GlobalMarketplaceAgent;
    assignedRole: string;
    teamProjectId?: string;
  }) => {
    const cleanRole = assignedRole.trim() || marketplaceAgent.role;
    const newAgent: AIAgent = {
      id: makeUniqueId('ag-mkt'),
      workspaceId: activeWorkspace.id,
      name: marketplaceAgent.name,
      role: cleanRole,
      department: marketplaceAgent.category,
      description: marketplaceAgent.description,
      instructions: marketplaceAgent.instructions,
      capabilities: marketplaceAgent.capabilities,
      responsibilities: marketplaceAgent.supportedTasks,
      tools: marketplaceAgent.skillIds.length > 0 ? marketplaceAgent.skillIds : marketplaceAgent.capabilities.slice(0, 4),
      permissions: marketplaceAgent.permissions,
      dailyTaskLimit: marketplaceAgent.dailyTaskLimit,
      monthlyCreditCap: marketplaceAgent.monthlyCreditCap,
      requiresApprovalForExternal: true,
      status: 'Ready',
      source: 'marketplace',
      modelPreference: 'gemini-3.5-flash-lite',
      createdAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      agents: [newAgent, ...prev.agents],
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: actorRole || 'Owner',
        action: `Added marketplace agent: ${marketplaceAgent.name}`,
        category: 'Agent',
        outcome: 'Allowed',
        detail: teamProjectId
          ? `Assigned as ${cleanRole} and attached to AI Team.`
          : `Added to workspace as ${cleanRole}.`,
      }),
    }));

    if (teamProjectId) {
      const targetProject = wsProjects.find((p) => p.id === teamProjectId);
      const decoded = targetProject
        ? decodeTeamFromProject(targetProject, activeCloudReady ? 'firestore_cloud' : 'local_workspace')
        : null;
      if (targetProject && decoded) {
        const nextMembers = [
          ...decoded.members,
          {
            agentId: newAgent.id,
            agentName: newAgent.name,
            assignedRole: cleanRole,
            isLeader: false,
          },
        ].slice(0, 12);
        const updatedNotes = encodeTeamNotes({
          category: decoded.category,
          goal: decoded.goal,
          templateId: decoded.templateId,
          leaderAgentId: decoded.leaderAgentId,
          leaderName: decoded.leaderName,
          members: nextMembers,
        });
        handleUpdateProject(targetProject.id, {
          sharedNotes: updatedNotes,
          agentIds: [...new Set([...(targetProject.agentIds || []), newAgent.id])],
        });
        notify('success', `"${marketplaceAgent.name}" added as ${cleanRole} in team "${decoded.name}".`);
        return;
      }
    }

    notify('success', `"${marketplaceAgent.name}" added to My AI Agents as ${cleanRole}.`);
  };

  // Tasks
  const handleCreateTask = (data: {
    title: string;
    description: string;
    assigneeType: 'agent' | 'human';
    assigneeId: string;
    assigneeName: string;
    priority: TaskPriority;
    dueDate: string;
    demoCreditsEstimated: number;
    requiresHumanApproval: boolean;
  }) => {
    const normalizedTitle = data.title.trim().toLowerCase();
    const existingPool = activeCloudReady ? cloudTasks : stateRef.current.tasks;
    const duplicateOpen = existingPool.some(
      (t) =>
        t.workspaceId === activeWorkspace.id &&
        !t.projectId &&
        t.assigneeId === data.assigneeId &&
        t.title.trim().toLowerCase() === normalizedTitle &&
        t.status !== 'Completed' &&
        t.status !== 'Approved' &&
        t.status !== 'Rejected'
    );
    if (duplicateOpen) {
      notify('warning', `An open task titled "${data.title.trim()}" is already assigned to ${data.assigneeName}. Duplicate prevented.`);
      return;
    }

    const newTask: TaskItem = {
      id: `tsk-${Date.now()}`,
      workspaceId: activeWorkspace.id,
      ...data,
      status: data.requiresHumanApproval ? 'Blocked' : 'Pending',
      approvalGranted: !data.requiresHumanApproval,
      dependencies: [],
      attempts: 0,
      createdAt: new Date().toISOString(),
    };
    if (activeCloudReady) {
      void cloudCreateTask(newTask)
        .then(() => {
          notify('success', `Task assigned to ${data.assigneeName} (saved to Firestore).`);
          void cloudAppendActivityLog({
            workspaceId: activeWorkspace.id,
            actor: actorName,
            actorRole,
            action: `Assigned task: ${data.title}`,
            category: 'Workspace',
            outcome: 'Recorded',
            detail: `Assigned to ${data.assigneeName} (${data.assigneeType}).`,
          }).catch(() => undefined);
          void emitWorkflowEvent(
            'task_created',
            `task-created-${newTask.id}`,
            `New task created: ${newTask.title}`,
            {
              taskId: newTask.id,
              title: newTask.title,
              priority: newTask.priority,
              status: newTask.status,
              assigneeType: newTask.assigneeType,
              assigneeName: newTask.assigneeName,
            }
          );
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
      workspaces: prev.workspaces.map((w) =>
        w.id === prev.activeWorkspaceId
          ? { ...w, demoCreditsUsed: Math.min(w.demoCreditsTotal, w.demoCreditsUsed + data.demoCreditsEstimated) }
          : w
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `Assigned task: ${data.title}`,
        category: 'Workspace',
        outcome: 'Recorded',
        detail: `Assigned to ${data.assigneeName} (${data.assigneeType}).`,
      }),
    }));
    notify('success', `Task assigned to ${data.assigneeName}.`);
    void emitWorkflowEvent(
      'task_created',
      `task-created-${newTask.id}`,
      `New task created: ${newTask.title}`,
      {
        taskId: newTask.id,
        title: newTask.title,
        priority: newTask.priority,
        status: newTask.status,
        assigneeType: newTask.assigneeType,
        assigneeName: newTask.assigneeName,
      }
    );
  };

  const handleReviewTask = (id: string, decision: 'Approved' | 'Rejected', note: string) => {
    const task = wsTasks.find((t) => t.id === id);
    if (activeCloudReady) {
      void cloudUpdateTaskFields(id, {
        status: decision,
        reviewNote: note,
      } as Partial<TaskItem>)
        .then(() => {
          notify(decision === 'Approved' ? 'success' : 'warning', `Deliverable marked ${decision}.`);
          void cloudAppendActivityLog({
            workspaceId: activeWorkspace.id,
            actor: actorName,
            actorRole,
            action: `${decision} deliverable: ${task?.title || id}`,
            category: 'Approval',
            outcome: decision === 'Approved' ? 'Allowed' : 'Blocked',
            detail: note,
          }).catch(() => undefined);
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, status: decision, reviewNote: note } : t)),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `${decision} deliverable: ${task?.title || id}`,
        category: 'Approval',
        outcome: decision === 'Approved' ? 'Allowed' : 'Blocked',
        detail: note,
      }),
    }));
    notify(decision === 'Approved' ? 'success' : 'warning', `Deliverable marked ${decision}.`);
  };

  const handleUpdateTaskStatus = (id: string, status: TaskStatus) => {
    const prevTask = wsTasks.find((t) => t.id === id);
    if (activeCloudReady) {
      void cloudUpdateTaskStatus(id, status)
        .then(() => {
          notify('info', `Task status updated to ${status}.`);
          void emitWorkflowEvent(
            'task_status_changed',
            `task-status-${id}-${status}-${Date.now()}`,
            `Task "${prevTask?.title || id}" moved to ${status}`,
            {
              taskId: id,
              title: prevTask?.title || id,
              previousStatus: prevTask?.status || '',
              status,
              priority: prevTask?.priority || 'Medium',
            }
          );
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, status } : t)),
    }));
    notify('info', `Task status updated to ${status}.`);
    void emitWorkflowEvent(
      'task_status_changed',
      `task-status-${id}-${status}-${Date.now()}`,
      `Task "${prevTask?.title || id}" moved to ${status}`,
      {
        taskId: id,
        title: prevTask?.title || id,
        previousStatus: prevTask?.status || '',
        status,
        priority: prevTask?.priority || 'Medium',
      }
    );
  };

  // Workflows
  const handleSaveWorkflow = (draft: WorkflowDraft) => {
    const scoped: WorkflowDraft = { ...draft, workspaceId: activeWorkspace.id };
    setState((prev) => {
      const exists = prev.workflows.some((w) => w.id === scoped.id);
      return {
        ...prev,
        workflows: exists
          ? prev.workflows.map((w) => (w.id === scoped.id ? scoped : w))
          : [scoped, ...prev.workflows],
        workflowHistory: [
          {
            id: `wh-${Date.now()}`,
            workspaceId: prev.activeWorkspaceId,
            workflowId: scoped.id,
            workflowName: scoped.name,
            eventType: 'Draft Saved',
            result: 'Passed Validation',
            summary: `Saved draft containing ${scoped.nodes.length} nodes and ${scoped.edges.length} connections.`,
            actor: actorName,
            timestamp: new Date().toISOString(),
          },
          ...prev.workflowHistory,
        ],
        auditLogs: appendAudit(prev, {
          actor: actorName,
          actorRole: 'Owner',
          action: `Saved workflow draft: ${scoped.name}`,
          category: 'Workflow',
          outcome: 'Recorded',
          detail: 'Stored locally in workspace drafts.',
        }),
      };
    });
    notify('success', `Saved draft "${scoped.name}".`);
  };

  const handleRecordValidation = (
    draft: WorkflowDraft,
    result: { valid: boolean; message: string; warnings: string[]; issues: string[] }
  ) => {
    const scoped: WorkflowDraft = { ...draft, workspaceId: activeWorkspace.id };
    setState((prev) => {
      const exists = prev.workflows.some((w) => w.id === scoped.id);
      return {
        ...prev,
        workflows: exists
          ? prev.workflows.map((w) => (w.id === scoped.id ? scoped : w))
          : [scoped, ...prev.workflows],
        workflowHistory: [
          {
            id: `wh-${Date.now()}`,
            workspaceId: prev.activeWorkspaceId,
            workflowId: scoped.id,
            workflowName: scoped.name,
            eventType: 'Structure Validated',
            result: result.valid ? 'Backend Disconnected' : 'Warning',
            summary: result.message,
            actor: actorName,
            timestamp: new Date().toISOString(),
          },
          ...prev.workflowHistory,
        ],
        auditLogs: appendAudit(prev, {
          actor: actorName,
          actorRole: 'Owner',
          action: `Dry-run validated workflow: ${scoped.name}`,
          category: 'Workflow',
          outcome: result.valid ? 'Recorded' : 'Blocked',
          detail: result.message,
        }),
      };
    });
    notify(
      result.valid ? 'info' : 'warning',
      result.valid ? 'Dry-run validated structure.' : 'Dry-run found structural issues.'
    );
  };

  // Phase 4: Workflow Engine Helpers & API Handlers
  const applyWorkflowEffects = (effects: WorkflowInternalEffect[] | undefined) => {
    if (!effects || effects.length === 0) return;
    const targetWsId = activeWorkspace.id;
    setState((prev) => {
      let tasks = [...prev.tasks];
      let projects = [...prev.projects];
      let comments = [...prev.taskComments];
      let messages = [...prev.messages];
      let notifications = [...prev.notifications];
      let auditLogs = [...prev.auditLogs];
      const now = new Date().toISOString();

      for (const eff of effects) {
        const d = eff.data || {};
        if (eff.type === 'create_task') {
          const newTask: TaskItem = {
            id: `tsk-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            title: String(d.title || eff.label || 'Workflow Task'),
            description: String(d.description || 'Created by Phase 4 workflow execution.'),
            assigneeType: d.assigneeType === 'agent' ? 'agent' : 'human',
            assigneeId: String(d.assigneeId || 'unassigned'),
            assigneeName: String(d.assigneeName || 'Unassigned'),
            priority: (d.priority as TaskPriority) || 'Medium',
            status: 'To Do',
            boardStatus: 'To Do',
            dueDate: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
            demoCreditsEstimated: d.assigneeType === 'agent' ? 2 : 0,
            requiresHumanApproval: false,
            approvalGranted: true,
            dependencies: [],
            attempts: 0,
            createdAt: now,
          };
          tasks = [newTask, ...tasks];
        } else if (eff.type === 'update_task' && d.taskId) {
          const nextStatus = (d.status as TaskStatus) || 'In Progress';
          tasks = tasks.map((t) =>
            t.id === String(d.taskId)
              ? { ...t, status: nextStatus, description: d.description ? String(d.description) : t.description }
              : t
          );
        } else if ((eff.type === 'assign_task' || eff.type === 'assign_ai_agent') && d.taskId) {
          tasks = tasks.map((t) =>
            t.id === String(d.taskId)
              ? {
                  ...t,
                  assigneeType: eff.type === 'assign_ai_agent' ? 'agent' : 'human',
                  assigneeId: String(d.assigneeId || t.assigneeId),
                  assigneeName: String(d.assigneeName || t.assigneeName),
                }
              : t
          );
        } else if (eff.type === 'add_task_comment' && d.taskId) {
          const c: TaskComment = {
            id: `cmt-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            taskId: String(d.taskId),
            authorId: 'workflow-engine',
            authorName: 'Workflow Engine',
            authorRole: 'AI Agent',
            authorType: 'agent',
            body: String(d.body || d.description || eff.label),
            createdAt: now,
          };
          comments = [...comments, c];
        } else if (eff.type === 'create_project') {
          const prj: Project = {
            id: `prj-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            name: String(d.projectName || d.title || 'Workflow Project'),
            description: String(d.description || 'Created by automation workflow.'),
            status: 'Active',
            ownerName: actorName,
            targetDate: new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
            memberIds: [],
            agentIds: [],
            sharedNotes: '',
            createdAt: now,
            updatedAt: now,
          };
          projects = [prj, ...projects];
        } else if (eff.type === 'update_project' && d.projectId) {
          projects = projects.map((p) =>
            p.id === String(d.projectId)
              ? { ...p, status: (d.status as ProjectStatus) || p.status, updatedAt: now }
              : p
          );
        } else if (eff.type === 'send_internal_message') {
          const msg: ChatMessage = {
            id: `msg-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            channelType: d.projectId ? 'project' : 'workspace',
            projectId: d.projectId ? String(d.projectId) : undefined,
            senderId: 'workflow-engine',
            senderName: 'Workflow Engine',
            senderRole: 'System',
            body: String(d.body || d.description || eff.label),
            readByIds: [],
            createdAt: now,
          };
          messages = [...messages, msg];
        } else if (eff.type === 'create_notification' || eff.type === 'request_human_approval' || eff.type === 'generate_ai_content') {
          const notif: WorkspaceNotification = {
            id: `ntf-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            type: eff.type === 'request_human_approval' ? 'review_requested' : 'project_updated',
            title: String(d.title || eff.label),
            detail: String(d.detail || d.description || 'Triggered by workflow engine.'),
            targetRoute: 'workflows',
            targetId: d.targetId ? String(d.targetId) : undefined,
            read: false,
            createdAt: now,
          };
          notifications = [notif, ...notifications];
        }

        auditLogs = [
          {
            id: `aud-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            actor: 'Workflow Engine',
            actorRole: 'System',
            action: `Executed internal action: ${eff.type}`,
            category: 'Workflow',
            outcome: 'Allowed',
            detail: eff.label,
            timestamp: now,
          },
          ...auditLogs,
        ];
      }

      return { ...prev, tasks, projects, taskComments: comments, messages, notifications, auditLogs };
    });

    if (activeCloudReady) {
      const cloudNow = new Date().toISOString();
      for (const eff of effects) {
        const d = eff.data || {};
        if (eff.type === 'create_task') {
          void cloudCreateTask({
            id: `tsk-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            title: String(d.title || eff.label || 'Workflow Task'),
            description: String(d.description || 'Created by automation workflow.'),
            assigneeType: d.assigneeType === 'agent' ? 'agent' : 'human',
            assigneeId: String(d.assigneeId || 'unassigned'),
            assigneeName: String(d.assigneeName || 'Unassigned'),
            priority: (d.priority as TaskPriority) || 'Medium',
            status: 'To Do',
            boardStatus: 'To Do',
            dueDate: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
            demoCreditsEstimated: d.assigneeType === 'agent' ? 2 : 0,
            requiresHumanApproval: false,
            approvalGranted: true,
            dependencies: [],
            attempts: 0,
            createdAt: cloudNow,
          }).catch(() => undefined);
        } else if (eff.type === 'create_project') {
          void cloudCreateProject({
            id: `prj-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            name: String(d.projectName || d.title || 'Workflow Project'),
            description: String(d.description || 'Created by automation workflow.'),
            status: 'Active',
            ownerName: actorName,
            targetDate: new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10),
            memberIds: [],
            agentIds: [],
            sharedNotes: '',
            createdAt: cloudNow,
            updatedAt: cloudNow,
          }).catch(() => undefined);
        } else if (eff.type === 'send_internal_message') {
          void cloudSendMessage({
            id: `msg-wf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            workspaceId: targetWsId,
            channelType: d.projectId ? 'project' : 'workspace',
            projectId: d.projectId ? String(d.projectId) : undefined,
            senderId: 'workflow-engine',
            senderName: 'Workflow Engine',
            senderRole: 'System',
            body: String(d.body || d.description || eff.label),
            readByIds: [],
            createdAt: cloudNow,
          }).catch(() => undefined);
        }
      }
    }
  };

  const getWorkflowAgentPayload = () =>
    stateRef.current.agents
      .filter((a) => a.workspaceId === activeWorkspace.id)
      .map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        instructions: a.instructions,
        capabilities: a.capabilities,
      }));

  const emitWorkflowEvent = async (
    eventType: TriggerEventType,
    idempotencyKey: string,
    summary: string,
    payload: Record<string, unknown>
  ) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch('/api/workflows/events/emit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          eventType,
          idempotencyKey,
          summary,
          payload,
          actorName,
          actorRole,
          availableAgents: getWorkflowAgentPayload(),
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      if (Array.isArray(data.effects) && data.effects.length > 0) {
        applyWorkflowEffects(data.effects as WorkflowInternalEffect[]);
      }
      if (Array.isArray(data.executions) && data.executions.length > 0) {
        notify('info', `Event "${eventType}" triggered ${data.executions.length} active workflow(s).`);
      }
    } catch {
      // event dispatch is non-blocking for primary UI mutations
    }
  };

  const handleSaveWorkflowP4 = async (draft: WorkflowDraft): Promise<WorkflowDraft | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch('/api/workflows/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          ...draft,
          workspaceId: effectiveApiWorkspaceId,
          actorRole,
          actorName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not save workflow.');
        return null;
      }
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      handleSaveWorkflow(data.workflow as WorkflowDraft);
      return data.workflow as WorkflowDraft;
    } catch {
      notify('warning', 'Server unreachable while saving workflow.');
      return null;
    }
  };

  const handleDuplicateWorkflow = async (id: string): Promise<WorkflowDraft | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/${encodeURIComponent(id)}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorRole, actorName }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not duplicate workflow.');
        return null;
      }
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      notify('success', `Duplicated workflow as "${data.workflow.name}".`);
      return data.workflow as WorkflowDraft;
    } catch {
      notify('warning', 'Server unreachable while duplicating workflow.');
      return null;
    }
  };

  const handleToggleWorkflowActive = async (id: string, active: boolean): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/workflows/${encodeURIComponent(id)}/${active ? 'activate' : 'deactivate'}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHdrs },
          body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorRole }),
        }
      );
      const data = await res.json();
      if (!res.ok) return data?.error || 'Status update rejected.';
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      notify(active ? 'success' : 'info', active ? 'Workflow activated.' : 'Workflow deactivated.');
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const handleDeleteWorkflow = async (id: string): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) return data?.error || 'Delete rejected.';
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      notify('info', 'Workflow removed.');
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const handleExecuteWorkflow = async (
    id: string,
    mode: ExecutionMode,
    payload: Record<string, unknown>
  ): Promise<{ execution?: WorkflowExecutionRecord; steps?: WorkflowExecutionStepRecord[]; error?: string }> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/${encodeURIComponent(id)}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          actorRole,
          actorName,
          mode,
          triggerEvent: 'manual',
          payload,
          idempotencyKey: `manual-${id}-${Date.now()}`,
          availableAgents: getWorkflowAgentPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Workflow execution failed.');
        return { error: data?.error || 'Workflow execution failed.' };
      }
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      const exec = data.execution as WorkflowExecutionRecord;
      if (exec?.internalEffects?.length) {
        applyWorkflowEffects(exec.internalEffects);
      }
      notify(
        exec.status === 'Completed' ? 'success' : exec.status === 'Waiting Approval' ? 'info' : 'warning',
        `Workflow run finished with status: ${exec.status}.`
      );
      return { execution: exec, steps: data.steps as WorkflowExecutionStepRecord[] };
    } catch {
      return { error: 'Server unreachable while executing workflow.' };
    }
  };

  const handleRetryWorkflowExecution = async (execId: string) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/executions/${encodeURIComponent(execId)}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          actorRole,
          availableAgents: getWorkflowAgentPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Retry rejected.');
        return;
      }
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      if (data.execution?.internalEffects?.length) {
        applyWorkflowEffects(data.execution.internalEffects as WorkflowInternalEffect[]);
      }
      notify('info', `Retry finished with status: ${data.execution?.status}.`);
    } catch {
      notify('warning', 'Server unreachable during retry.');
    }
  };

  const handleCancelWorkflowExecution = async (execId: string) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/executions/${encodeURIComponent(execId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Cancel rejected.');
        return;
      }
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      notify('info', 'Execution cancelled.');
    } catch {
      notify('warning', 'Server unreachable.');
    }
  };

  const handlePauseWorkflowExecution = async (execId: string) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/executions/${encodeURIComponent(execId)}/pause`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not pause execution.');
        return;
      }
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      notify('info', 'Execution paused. You can resume it at any time.');
    } catch {
      notify('warning', 'Server unreachable while pausing execution.');
    }
  };

  const handleResumeWorkflowExecution = async (execId: string) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/executions/${encodeURIComponent(execId)}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          actorRole,
          availableAgents: wsAgents.map((a) => ({
            id: a.id,
            name: a.name,
            role: a.role,
            instructions: a.instructions,
            capabilities: a.capabilities,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify('warning', data?.error || 'Could not resume execution.');
        return;
      }
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      if (data.execution?.internalEffects?.length) {
        applyWorkflowEffects(data.execution.internalEffects as WorkflowInternalEffect[]);
      }
      notify('success', `Execution resumed — status: ${data.execution?.status}.`);
    } catch {
      notify('warning', 'Server unreachable while resuming execution.');
    }
  };

  const handleDecideWorkflowApproval = async (
    approvalId: string,
    decision: 'Approved' | 'Rejected' | 'Changes Requested',
    comment: string
  ): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch(`/api/workflows/approvals/${encodeURIComponent(approvalId)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({
          workspaceId: effectiveApiWorkspaceId,
          actorRole,
          actorName,
          decision,
          comment,
          availableAgents: getWorkflowAgentPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) return data?.error || 'Approval decision rejected.';
      if (data.state) setWfEngine(data.state as WorkflowEngineState);
      if (data.execution?.internalEffects?.length) {
        applyWorkflowEffects(data.execution.internalEffects as WorkflowInternalEffect[]);
      }
      notify(decision === 'Approved' ? 'success' : 'warning', `Workflow approval marked ${decision}.`);
      if (decision === 'Approved') {
        void emitWorkflowEvent(
          'human_approval_received',
          `wf-approval-${approvalId}`,
          `Workflow approval granted (${approvalId})`,
          { approvalId, decision, workflowId: data.approval?.workflowId }
        );
      }
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const handleSaveWorkflowSchedule = async (data: {
    workflowId: string;
    workflowName: string;
    frequency: 'once' | 'daily' | 'weekly';
    timeOfDay: string;
    timezone: string;
    status: 'Paused' | 'Manual Only';
  }) => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch('/api/workflows/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ ...data, workspaceId: effectiveApiWorkspaceId, actorRole }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify('warning', json?.error || 'Schedule save rejected.');
        return;
      }
      if (json.state) setWfEngine(json.state as WorkflowEngineState);
      notify('success', `Schedule saved (${data.status}).`);
    } catch {
      notify('warning', 'Server unreachable.');
    }
  };

  const handleRegisterSecretMeta = async (name: string, scope: string): Promise<string | null> => {
    try {
      const authHdrs = await getAuthHeaders();
      const res = await fetch('/api/workflows/secrets-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdrs },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, actorRole, name, scope }),
      });
      const json = await res.json();
      if (!res.ok) return json?.error || 'Secret metadata update rejected.';
      if (json.state) setWfEngine(json.state as WorkflowEngineState);
      notify('success', `Registered metadata reference "${name}".`);
      return null;
    } catch {
      return 'Server unreachable.';
    }
  };

  const handleUseWorkflowTemplate = async (draft: WorkflowDraft) => {
    const saved = await handleSaveWorkflowP4({
      ...draft,
      id: `wf-${Date.now()}`,
      workspaceId: activeWorkspace.id,
      status: 'Draft',
      isTemplate: false,
      templateId: draft.templateId || draft.id,
    });
    if (saved) {
      setBuilderWorkflowId(saved.id);
      navigate('automation');
    }
  };

  // Human team
  const handleInviteMember = (data: {
    name: string;
    email: string;
    role: WorkspaceRole;
    title: string;
  }) => {
    const member: HumanMember = {
      id: `mem-${Date.now()}`,
      workspaceId: activeWorkspace.id,
      name: data.name,
      email: data.email,
      role: data.role,
      title: data.title,
      status: 'Invited',
      canApproveExternal: data.role === 'Admin' || data.role === 'Owner',
      joinedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      members: [...prev.members, member],
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `Invited team member ${data.name}`,
        category: 'Team',
        outcome: 'Recorded',
        detail: `Assigned ${data.role} role (${data.email}).`,
      }),
    }));
    notify('success', `Invite recorded for ${data.name}.`);
  };

  const handleUpdateMemberRole = (id: string, role: WorkspaceRole) => {
    if (activeCloudReady) {
      void cloudUpdateMember(activeWorkspace.id, id, { role })
        .then(() => notify('success', `Role updated to ${role} in Firestore.`))
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === id ? { ...m, role } : m)),
    }));
    notify('success', `Role updated to ${role}.`);
  };

  const handleToggleExternalApproval = (id: string) => {
    if (activeCloudReady) {
      const target = cloudMembers.find((m) => m.id === id);
      if (!target) return;
      void cloudUpdateMember(activeWorkspace.id, id, {
        canApproveExternal: !target.canApproveExternal,
      })
        .then(() => notify('info', 'External approval permission updated in Firestore.'))
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === id ? { ...m, canApproveExternal: !m.canApproveExternal } : m
      ),
    }));
    notify('info', 'External approval permission updated.');
  };

  const handleRemoveMember = (id: string) => {
    if (activeCloudReady) {
      void cloudRemoveMember(activeWorkspace.id, id)
        .then(() => notify('info', 'Team member removed from Firestore workspace.'))
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== id),
    }));
    notify('info', 'Team member removed.');
  };

  const handleDecideApproval = (id: string, decision: 'Approved' | 'Rejected') => {
    const req = state.approvalRequests.find((r) => r.id === id);
    setState((prev) => ({
      ...prev,
      approvalRequests: prev.approvalRequests.map((r) =>
        r.id === id ? { ...r, status: decision, decidedBy: actorName } : r
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole: 'Owner',
        action: `${decision} external action request`,
        category: 'Approval',
        outcome: decision === 'Approved' ? 'Allowed' : 'Blocked',
        detail: `${req?.actionTitle || id} (target connector not wired; no external call sent.)`,
      }),
    }));
    notify(
      decision === 'Approved' ? 'info' : 'warning',
      decision === 'Approved'
        ? 'Approval recorded (external system not connected).'
        : 'External action request rejected.'
    );
  };

  // Phase 3: Projects, Task Board, Comments, Reassignment, Chat, Invitations, Reviews, Notifications
  const handleCreateProject = (data: {
    name: string;
    description: string;
    status: ProjectStatus;
    targetDate: string;
    memberIds: string[];
    agentIds: string[];
  }) => {
    const now = new Date().toISOString();
    const project: Project = {
      id: `prj-${Date.now()}`,
      workspaceId: activeWorkspace.id,
      ownerName: actorName,
      sharedNotes: '',
      createdAt: now,
      updatedAt: now,
      ...data,
    };
    if (activeCloudReady) {
      void cloudCreateProject(project)
        .then(() => {
          notify('success', `Project "${data.name}" saved to Firestore.`);
          void cloudAppendActivityLog({
            workspaceId: activeWorkspace.id,
            actor: actorName,
            actorRole,
            action: `Created project: ${data.name}`,
            category: 'Project',
            outcome: 'Allowed',
            detail: `Status: ${data.status} · Target: ${data.targetDate}`,
          }).catch(() => undefined);
          void emitWorkflowEvent(
            'project_created',
            `project-created-${project.id}`,
            `Project created: ${project.name}`,
            { projectId: project.id, name: project.name, status: project.status }
          );
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      projects: [project, ...prev.projects],
      notifications: appendNotification(prev, {
        type: 'project_updated',
        title: `Project created: ${data.name}`,
        detail: `${data.memberIds.length} human members and ${data.agentIds.length} AI agents assigned.`,
        targetRoute: 'project-details',
        targetId: project.id,
      }),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Created project: ${data.name}`,
        category: 'Project',
        outcome: 'Allowed',
        detail: `Status: ${data.status} · Target: ${data.targetDate}`,
      }),
    }));
    notify('success', `Project "${data.name}" created.`);
    void emitWorkflowEvent(
      'project_created',
      `project-created-${project.id}`,
      `Project created: ${project.name}`,
      { projectId: project.id, name: project.name, status: project.status }
    );
  };

  const handleUpdateProject = (id: string, patch: Partial<Project>) => {
    const proj = wsProjects.find((p) => p.id === id);
    if (activeCloudReady) {
      void cloudUpdateProject(id, patch)
        .then(() => {
          notify('success', 'Project updated in Firestore.');
          void cloudAppendActivityLog({
            workspaceId: activeWorkspace.id,
            actor: actorName,
            actorRole,
            action: `Updated project: ${proj?.name || id}`,
            category: 'Project',
            outcome: 'Allowed',
            detail: 'Saved project notes, status, or team roster changes.',
          }).catch(() => undefined);
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Updated project: ${proj?.name || id}`,
        category: 'Project',
        outcome: 'Allowed',
        detail: 'Saved project notes, status, or team roster changes.',
      }),
    }));
    notify('success', 'Project updated.');
  };

  const handleCreateProjectTask = (data: {
    projectId: string;
    title: string;
    description: string;
    assigneeType: 'agent' | 'human';
    assigneeId: string;
    assigneeName: string;
    priority: TaskPriority;
    dueDate: string;
    boardStatus: BoardColumnStatus;
    requiresHumanApproval: boolean;
    dependencies?: string[];
  }): TaskItem | null => {
    const statusMap: Record<BoardColumnStatus, TaskStatus> = {
      Backlog: 'Backlog',
      'To Do': 'To Do',
      'In Progress': 'In Progress',
      'In Review': 'In Review',
      Completed: 'Completed',
      Blocked: 'Blocked',
    };
    const normalizedTitle = data.title.trim().toLowerCase();
    const existingPool = activeCloudReady ? cloudTasksRef.current : stateRef.current.tasks;
    const duplicateOpen = existingPool.some(
      (t) =>
        t.workspaceId === activeWorkspace.id &&
        t.projectId === data.projectId &&
        t.assigneeId === data.assigneeId &&
        t.title.trim().toLowerCase() === normalizedTitle &&
        t.status !== 'Completed' &&
        t.status !== 'Approved' &&
        t.status !== 'Rejected'
    );
    if (duplicateOpen) {
      notify('warning', `An open task titled "${data.title.trim()}" is already on this board for ${data.assigneeName}. Duplicate prevented.`);
      return null;
    }
    const newTask: TaskItem = {
      id: `tsk-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      workspaceId: activeWorkspace.id,
      projectId: data.projectId,
      title: data.title,
      description: data.description,
      assigneeType: data.assigneeType,
      assigneeId: data.assigneeId,
      assigneeName: data.assigneeName,
      priority: data.priority,
      status: statusMap[data.boardStatus],
      boardStatus: data.boardStatus,
      dueDate: data.dueDate,
      demoCreditsEstimated: data.assigneeType === 'agent' ? 2 : 0,
      requiresHumanApproval: data.requiresHumanApproval,
      approvalGranted: !data.requiresHumanApproval,
      dependencies: data.dependencies || [],
      attempts: 0,
      createdAt: new Date().toISOString(),
    };
    if (activeCloudReady) {
      void cloudCreateTask(newTask)
        .then(() => {
          notify('success', `Added "${data.title}" to cloud board.`);
          void cloudAppendActivityLog({
            workspaceId: activeWorkspace.id,
            actor: actorName,
            actorRole,
            action: `Added board task: ${data.title}`,
            category: 'Project',
            outcome: 'Recorded',
            detail: `Assigned to ${data.assigneeName} (${data.boardStatus}).`,
          }).catch(() => undefined);
          void emitWorkflowEvent(
            'task_created',
            `board-task-${newTask.id}`,
            `New board task created: ${newTask.title}`,
            {
              taskId: newTask.id,
              projectId: newTask.projectId,
              title: newTask.title,
              priority: newTask.priority,
              status: newTask.status,
            }
          );
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return newTask;
    }
    setState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
      notifications: appendNotification(prev, {
        type: 'task_assigned',
        title: `Task added: ${data.title}`,
        detail: `Assigned to ${data.assigneeName} (${data.assigneeType}) in column ${data.boardStatus}.`,
        targetRoute: 'task-details',
        targetId: newTask.id,
      }),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Added board task: ${data.title}`,
        category: 'Project',
        outcome: 'Recorded',
        detail: `Assigned to ${data.assigneeName} (${data.boardStatus}).`,
      }),
    }));
    notify('success', `Added "${data.title}" to board.`);
    void emitWorkflowEvent(
      'task_created',
      `board-task-${newTask.id}`,
      `New board task created: ${newTask.title}`,
      {
        taskId: newTask.id,
        projectId: newTask.projectId,
        title: newTask.title,
        priority: newTask.priority,
        status: newTask.status,
      }
    );
    return newTask;
  };

  const handleMoveTaskBoardStatus = (taskId: string, boardStatus: BoardColumnStatus) => {
    const statusMap: Record<BoardColumnStatus, TaskStatus> = {
      Backlog: 'Backlog',
      'To Do': 'To Do',
      'In Progress': 'In Progress',
      'In Review': 'In Review',
      Completed: 'Completed',
      Blocked: 'Blocked',
    };
    const target = wsTasks.find((t) => t.id === taskId);
    if (activeCloudReady) {
      void cloudUpdateTaskStatus(taskId, statusMap[boardStatus], boardStatus)
        .then(() => {
          notify('info', `Task moved to ${boardStatus} in Firestore.`);
          void emitWorkflowEvent(
            'task_status_changed',
            `board-status-${taskId}-${boardStatus}-${Date.now()}`,
            `Task "${target?.title || taskId}" moved to ${boardStatus}`,
            {
              taskId,
              projectId: target?.projectId,
              title: target?.title || taskId,
              previousStatus: target?.boardStatus || target?.status || '',
              status: boardStatus,
              priority: target?.priority || 'Medium',
            }
          );
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, boardStatus, status: statusMap[boardStatus] } : t
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Moved task "${target?.title || taskId}" to ${boardStatus}`,
        category: 'Project',
        outcome: 'Allowed',
        detail: 'Board status updated across project view.',
      }),
    }));
    notify('info', `Task moved to ${boardStatus}.`);
    void emitWorkflowEvent(
      'task_status_changed',
      `board-status-${taskId}-${boardStatus}-${Date.now()}`,
      `Task "${target?.title || taskId}" moved to ${boardStatus}`,
      {
        taskId,
        projectId: target?.projectId,
        title: target?.title || taskId,
        previousStatus: target?.boardStatus || target?.status || '',
        status: boardStatus,
        priority: target?.priority || 'Medium',
      }
    );
  };

  const handleReassignTask = (
    taskId: string,
    assigneeType: 'agent' | 'human',
    assigneeId: string,
    assigneeName: string
  ) => {
    const target = wsTasks.find((t) => t.id === taskId);
    const prevName = target?.assigneeName || 'Unassigned';
    if (activeCloudReady) {
      void cloudUpdateTaskFields(taskId, {
        assigneeType,
        assigneeId,
        assigneeName,
        reassignedAt: new Date().toISOString(),
      })
        .then(() => {
          notify('success', `Reassigned task to ${assigneeName} in Firestore.`);
          void cloudAppendActivityLog({
            workspaceId: activeWorkspace.id,
            actor: actorName,
            actorRole,
            action: `Reassigned task: ${target?.title || taskId}`,
            category: 'Collaboration',
            outcome: 'Allowed',
            detail: `${prevName} -> ${assigneeName} (${assigneeType}).`,
          }).catch(() => undefined);
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              assigneeType,
              assigneeId,
              assigneeName,
              reassignedAt: new Date().toISOString(),
            }
          : t
      ),
      notifications: appendNotification(prev, {
        type: 'task_reassigned',
        title: `Task reassigned: ${target?.title || taskId}`,
        detail: `Moved from ${prevName} to ${assigneeName} (${assigneeType}).`,
        targetRoute: 'task-details',
        targetId: taskId,
      }),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Reassigned task: ${target?.title || taskId}`,
        category: 'Collaboration',
        outcome: 'Allowed',
        detail: `${prevName} -> ${assigneeName} (${assigneeType}).`,
      }),
    }));
    notify('success', `Reassigned task to ${assigneeName}.`);
  };

  const handleUpdateTaskMeta = (
    taskId: string,
    patch: { projectId?: string; attachmentNote?: string }
  ) => {
    if (activeCloudReady) {
      void cloudUpdateTaskFields(taskId, patch)
        .then(() => notify('success', 'Task details saved to Firestore.'))
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
    }));
    notify('success', 'Task details saved.');
  };

  const handleAddTaskComment = (taskId: string, body: string) => {
    const task = stateRef.current.tasks.find((t) => t.id === taskId);
    const comment: TaskComment = {
      id: `cmt-${Date.now()}`,
      workspaceId: activeWorkspace.id,
      taskId,
      authorId: actorId,
      authorName: actorName,
      authorRole: actorRole,
      authorType: 'human',
      body,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      taskComments: [...prev.taskComments, comment],
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `Commented on task: ${task?.title || taskId}`,
        category: 'Collaboration',
        outcome: 'Recorded',
        detail: body.slice(0, 120),
      }),
    }));
    notify('success', 'Comment posted.');
  };

  const handleCreateInvitation = async (data: {
    name: string;
    email: string;
    role: WorkspaceRole;
  }): Promise<string | null> => {
    if (activeCloudReady) {
      try {
        const inv = await cloudCreateInvitation({
          workspaceId: activeWorkspace.id,
          name: data.name,
          email: data.email,
          role: data.role,
          actorName,
        });
        notify('info', `In-app invitation saved to Firestore for ${inv.name}. No email was sent.`);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : classifyFirestoreError(err).message;
      }
    }
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/collab/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          name: data.name,
          email: data.email,
          role: data.role,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        return json?.error || 'Could not create invitation.';
      }
      const inv: WorkspaceInvitation = {
        id: json.id,
        workspaceId: activeWorkspace.id,
        email: json.email,
        name: json.name,
        role: json.role,
        invitedBy: actorName,
        status: 'Pending In-App',
        deliveryMode: 'in_app_only',
        emailSent: false,
        resendCount: 0,
        createdAt: json.createdAt,
      };
      let emailSent = false;
      let emailDetail = 'Email NOT sent (no outbound provider configured).';
      let notifyTone: 'success' | 'info' | 'warning' = 'info';
      let notifyMsg = `In-app invitation recorded for ${inv.name}. No email was sent.`;
      try {
        const hdrs = await getAuthHeaders();
        const emailRes = await fetch('/api/invitations/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          credentials: 'include',
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            email: inv.email,
            name: inv.name,
            workspaceName: activeWorkspace.name,
            role: inv.role,
          }),
        });
        const emailJson = await emailRes.json().catch(() => ({}));
        if (emailRes.ok && emailJson.sent) {
          emailSent = true;
          emailDetail = `Email sent via ${emailJson.provider}.`;
          notifyTone = 'success';
          notifyMsg = `Invitation created and email sent to ${inv.email}.`;
        } else if (emailJson.code !== 'EMAIL_NOT_CONFIGURED' && emailRes.status !== 503) {
          emailDetail = `Email delivery failed: ${emailJson.error || `HTTP ${emailRes.status}`}`;
          notifyTone = 'warning';
          notifyMsg = `In-app invitation saved for ${inv.name}, but email failed.`;
        }
      } catch {
        emailDetail = 'Email delivery endpoint unreachable; saved in-app only.';
      }
      const finalizedInv: WorkspaceInvitation = {
        ...inv,
        emailSent,
        deliveryMode: emailSent ? 'email_and_in_app' : 'in_app_only',
        status: 'Pending In-App',
      };
      setState((prev) => ({
        ...prev,
        invitations: [finalizedInv, ...prev.invitations],
        auditLogs: appendAudit(prev, {
          actor: actorName,
          actorRole,
          action: emailSent
            ? `Sent invitation email to ${finalizedInv.email}`
            : `Recorded in-app invitation for ${finalizedInv.email}`,
          category: 'Team',
          outcome: emailSent ? 'Allowed' : 'Recorded',
          detail: `Role: ${finalizedInv.role} · ${emailDetail}`,
        }),
      }));
      notify(notifyTone, notifyMsg);
      return null;
    } catch {
      return 'Server unreachable while creating invitation.';
    }
  };

  const handleRespondInvitation = (
    id: string,
    action: 'accept' | 'reject' | 'resend' | 'revoke'
  ) => {
    const inv = wsInvitations.find((i) => i.id === id);
    if (!inv) return;

    const isCloudInvite = activeCloudReady || incomingInvitations.some((i) => i.id === id);
    if (isCloudInvite && user?.authMode === 'firebase_auth') {
      if (action === 'accept') {
        void cloudAcceptInvitation(inv)
          .then(() => {
            setActiveCloudWorkspaceId(inv.workspaceId);
            notify('success', `Accepted invitation and joined workspace as ${inv.role}.`);
          })
          .catch((err) => {
            notify('warning', err instanceof Error ? err.message : classifyFirestoreError(err).message);
          });
        return;
      }
      void cloudUpdateInvitationStatus(inv, action)
        .then(() => {
          notify(
            'info',
            action === 'resend'
              ? `In-app invite refreshed for ${inv.name}. No email sent.`
              : `Invitation ${action === 'reject' ? 'rejected' : 'revoked'}.`
          );
        })
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }

    if (action === 'resend') {
      setState((prev) => ({
        ...prev,
        invitations: prev.invitations.map((i) =>
          i.id === id ? { ...i, resendCount: i.resendCount + 1 } : i
        ),
        auditLogs: appendAudit(prev, {
          actor: actorName,
          actorRole,
          action: `Refreshed in-app invitation for ${inv.email}`,
          category: 'Team',
          outcome: 'Recorded',
          detail: 'Email not sent (in-app ledger only).',
        }),
      }));
      notify('info', `In-app invite refreshed for ${inv.name}. No email sent.`);
      return;
    }

    if (action === 'accept') {
      const member: HumanMember = {
        id: `mem-${Date.now()}`,
        workspaceId: inv.workspaceId,
        name: inv.name,
        email: inv.email,
        role: inv.role,
        title: inv.role,
        status: 'Active',
        canApproveExternal: inv.role === 'Admin' || inv.role === 'Owner',
        joinedAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        invitations: prev.invitations.map((i) =>
          i.id === id ? { ...i, status: 'Accepted', respondedAt: new Date().toISOString() } : i
        ),
        members: [...prev.members, member],
        notifications: appendNotification(prev, {
          type: 'member_joined',
          title: `${inv.name} joined the workspace`,
          detail: `Accepted in-app invitation as ${inv.role}.`,
          targetRoute: 'team',
        }),
        auditLogs: appendAudit(prev, {
          actor: inv.name,
          actorRole: inv.role,
          action: `Accepted workspace invitation`,
          category: 'Team',
          outcome: 'Allowed',
          detail: `${inv.email} added to active directory as ${inv.role}.`,
        }),
      }));
      notify('success', `${inv.name} added to workspace members.`);
      return;
    }

    const nextStatus = action === 'reject' ? 'Rejected' : 'Revoked';
    setState((prev) => ({
      ...prev,
      invitations: prev.invitations.map((i) =>
        i.id === id ? { ...i, status: nextStatus, respondedAt: new Date().toISOString() } : i
      ),
      auditLogs: appendAudit(prev, {
        actor: actorName,
        actorRole,
        action: `${nextStatus} invitation for ${inv.email}`,
        category: 'Team',
        outcome: 'Recorded',
        detail: `Status moved to ${nextStatus}.`,
      }),
    }));
    notify('info', `Invitation ${nextStatus.toLowerCase()}.`);
  };

  const handleSendChatMessage = async (
    channelType: 'workspace' | 'project',
    projectId: string | undefined,
    body: string
  ): Promise<string | null> => {
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/collab/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ workspaceId: effectiveApiWorkspaceId, body }),
      });
      const json = await res.json();
      if (!res.ok) {
        return json?.error || 'Could not post message.';
      }
      const msg: ChatMessage = {
        id: json.id,
        workspaceId: activeWorkspace.id,
        channelType,
        projectId,
        senderId: actorId,
        senderName: actorName,
        senderRole: actorRole,
        body: json.body,
        readByIds: [actorId],
        createdAt: json.timestamp,
      };
      if (activeCloudReady) {
        try {
          await cloudSendMessage(msg);
          return null;
        } catch (err) {
          return classifyFirestoreError(err).message;
        }
      }
      const proj = projectId
        ? stateRef.current.projects.find((p) => p.id === projectId)
        : undefined;
      setState((prev) => ({
        ...prev,
        messages: [...prev.messages, msg],
        notifications: appendNotification(prev, {
          type: 'message_received',
          title: proj ? `Message in #${proj.name}` : 'Message in #workspace-general',
          detail: `${actorName}: ${body.slice(0, 90)}`,
          targetRoute: 'team-chat',
          targetId: projectId || 'workspace',
        }),
      }));
      return null;
    } catch {
      return 'Server unreachable while sending message.';
    }
  };

  const handleMarkChannelRead = (channelId: string) => {
    if (activeCloudReady) {
      const unreadIds = cloudMessages
        .filter((m) => {
          const match =
            channelId === 'workspace'
              ? m.channelType === 'workspace'
              : m.channelType === 'project' && m.projectId === channelId;
          return match && !m.readByIds.includes(actorId);
        })
        .map((m) => m.id);
      if (unreadIds.length > 0) {
        void cloudMarkMessagesRead(unreadIds).catch(() => undefined);
      }
      return;
    }
    setState((prev) => {
      const hasUnread = prev.messages.some((m) => {
        if (m.workspaceId !== prev.activeWorkspaceId) return false;
        const match =
          channelId === 'workspace'
            ? m.channelType === 'workspace'
            : m.channelType === 'project' && m.projectId === channelId;
        return match && !m.readByIds.includes(actorId);
      });
      if (!hasUnread) return prev;
      return {
        ...prev,
        messages: prev.messages.map((m) => {
          if (m.workspaceId !== prev.activeWorkspaceId) return m;
          const match =
            channelId === 'workspace'
              ? m.channelType === 'workspace'
              : m.channelType === 'project' && m.projectId === channelId;
          if (!match || m.readByIds.includes(actorId)) return m;
          return { ...m, readByIds: [...m.readByIds, actorId] };
        }),
      };
    });
  };

  const handleSubmitReview = async (data: {
    taskId: string;
    decision: 'Approved' | 'Rejected' | 'Changes Requested';
    notes: string;
    revisionInstructions?: string;
  }): Promise<string | null> => {
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/collab/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          decision: data.decision,
          notes: data.notes,
          revisionInstructions: data.revisionInstructions,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        return json?.error || 'Review rejected by server validation.';
      }
      const task = wsTasks.find((t) => t.id === data.taskId);
      const output = task?.latestOutputId
        ? stateRef.current.agentOutputs.find((o) => o.id === task.latestOutputId)
        : undefined;
      const rec: ReviewRecord = {
        id: `rev-${Date.now()}`,
        workspaceId: activeWorkspace.id,
        taskId: data.taskId,
        taskTitle: task?.title || data.taskId,
        agentId: task?.assigneeType === 'agent' ? task.assigneeId : undefined,
        agentName: task?.assigneeType === 'agent' ? task.assigneeName : undefined,
        reviewerName: actorName,
        reviewerRole: actorRole,
        decision: data.decision,
        notes: json.notes || `${data.decision} by ${actorName}.`,
        revisionInstructions: json.revisionInstructions,
        outputSnapshot: output?.content.slice(0, 400),
        createdAt: json.timestamp,
      };
      const nextBoardStatus: BoardColumnStatus =
        data.decision === 'Approved'
          ? 'Completed'
          : data.decision === 'Rejected'
          ? 'Blocked'
          : 'In Review';

      // Feed human review decisions into Self-Improving AI Workforce performance memory (non-blocking)
      if (task?.assigneeType === 'agent') {
        void getAuthHeaders()
          .then((hdrs) =>
            fetch('/api/workforce-learning/feedback', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...hdrs },
              body: JSON.stringify({
                workspaceId: activeWorkspace.id,
                taskId: data.taskId,
                taskTitle: task.title,
                agentId: task.assigneeId,
                agentName: task.assigneeName,
                decision: data.decision,
                notes: rec.notes,
                revisionInstructions: rec.revisionInstructions,
                pinToMemory: data.decision !== 'Approved',
              }),
            })
          )
          .catch(() => undefined);
      }

      if (activeCloudReady) {
        try {
          await cloudSubmitReview({
            review: rec,
            nextTaskStatus: data.decision,
            nextBoardStatus,
            notificationTitle: `${data.decision}: ${task?.title || data.taskId}`,
            notificationDetail: `${actorName} (${actorRole}): ${rec.notes}`,
            auditAction: `${data.decision} deliverable: ${task?.title || data.taskId}`,
            auditDetail: rec.revisionInstructions
              ? `${rec.notes} · Revisions: ${rec.revisionInstructions}`
              : rec.notes,
          });
          notify(
            data.decision === 'Approved' ? 'success' : 'warning',
            `Review saved to Firestore: ${data.decision}.`
          );
          if (data.decision === 'Approved') {
            void emitWorkflowEvent(
              'human_approval_received',
              `review-approved-${rec.id}`,
              `Human approval received for "${task?.title || data.taskId}"`,
              { taskId: data.taskId, title: task?.title || data.taskId, reviewer: actorName, decision: 'Approved' }
            );
          }
          return null;
        } catch (err) {
          return classifyFirestoreError(err).message;
        }
      }

      setState((prev) => ({
        ...prev,
        reviews: [rec, ...prev.reviews],
        tasks: prev.tasks.map((t) =>
          t.id === data.taskId
            ? {
                ...t,
                status: data.decision,
                boardStatus: nextBoardStatus,
                reviewNote: rec.notes,
                revisionInstructions: rec.revisionInstructions || t.revisionInstructions,
              }
            : t
        ),
        notifications: appendNotification(prev, {
          type: 'review_decided',
          title: `${data.decision}: ${task?.title || data.taskId}`,
          detail: `${actorName} (${actorRole}): ${rec.notes}`,
          targetRoute: 'task-details',
          targetId: data.taskId,
        }),
        auditLogs: appendAudit(prev, {
          actor: actorName,
          actorRole,
          action: `${data.decision} deliverable: ${task?.title || data.taskId}`,
          category: 'Approval',
          outcome: data.decision === 'Approved' ? 'Allowed' : 'Blocked',
          detail: rec.revisionInstructions
            ? `${rec.notes} · Revisions: ${rec.revisionInstructions}`
            : rec.notes,
        }),
      }));
      notify(
        data.decision === 'Approved' ? 'success' : 'warning',
        `Review saved: ${data.decision}.`
      );
      if (data.decision === 'Approved') {
        void emitWorkflowEvent(
          'human_approval_received',
          `review-approved-${rec.id}`,
          `Human approval received for "${task?.title || data.taskId}"`,
          { taskId: data.taskId, title: task?.title || data.taskId, reviewer: actorName, decision: 'Approved' }
        );
      }
      return null;
    } catch {
      return 'Server unreachable while submitting review.';
    }
  };

  const handleMarkNotificationRead = (id: string) => {
    if (activeCloudReady) {
      void cloudMarkNotificationRead(id).catch((err) =>
        notify('warning', classifyFirestoreError(err).message)
      );
      return;
    }
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  };

  const handleMarkAllNotificationsRead = () => {
    if (activeCloudReady) {
      const unreadIds = cloudNotifications.filter((n) => !n.read).map((n) => n.id);
      if (unreadIds.length === 0) return;
      void cloudMarkAllNotificationsRead(unreadIds)
        .then(() => notify('info', 'All workspace notifications marked read in Firestore.'))
        .catch((err) => notify('warning', classifyFirestoreError(err).message));
      return;
    }
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.workspaceId === prev.activeWorkspaceId ? { ...n, read: true } : n
      ),
    }));
    notify('info', 'All workspace notifications marked read.');
  };

  const handleOpenNotificationTarget = (targetRoute: PageRoute, targetId?: string) => {
    if (targetRoute === 'task-details' && targetId) setSelectedTaskId(targetId);
    if (targetRoute === 'project-details' && targetId) setSelectedProjectId(targetId);
    if (targetRoute === 'team-chat' && targetId) setActiveChatChannelId(targetId);
    navigate(targetRoute);
  };

  const hasPendingLocalMigration = useMemo(() => {
    if (user?.authMode !== 'firebase_auth' || cloudStatus !== 'connected') return false;
    if (migrationRecord?.status === 'completed') return false;
    const cloudIds = new Set(cloudWorkspaces.map((w) => w.id));
    const mapped = migrationRecord?.workspaceIdMap || {};
    return state.workspaces.some((w) => !cloudIds.has(w.id) && !cloudIds.has(mapped[w.id] || ''));
  }, [user?.authMode, cloudStatus, migrationRecord?.status, migrationRecord?.workspaceIdMap, cloudWorkspaces, state.workspaces]);

  const isCloudManagementRoute = route === 'workspaces' || route === 'settings';
  const showActiveCloudError = Boolean(cloudError && cloudError !== cloudErrorDismissedKey);
  const hasVisibleMigrationFailure =
    migrationRecord?.status === 'partial_failed' &&
    !migrationDismissed &&
    isCloudManagementRoute &&
    !isLegacyMigrationErrorRecord(migrationRecord);
  const showMigrationPrompts =
    isCloudManagementRoute &&
    !migrationDismissed &&
    (hasVisibleMigrationFailure || hasPendingLocalMigration);

  const showCloudSyncBanner =
    user?.authMode === 'firebase_auth' &&
    (migrationProgress !== null || showActiveCloudError || showMigrationPrompts);

  const authModalElement = (
    <AuthModal
      open={authModalOpen}
      reason={authModalReason}
      targetRoute={pendingRoute || (PUBLIC_ROUTES.has(route) ? 'dashboard' : route)}
      externalError={redirectAuthError}
      onClearExternalError={() => setRedirectAuthError(null)}
      onClose={() => {
        setAuthModalOpen(false);
        setAuthModalReason(null);
        setRedirectAuthError(null);
        setPendingRoute(null);
      }}
      onAuthSuccess={handleAuthSuccess}
      onContinueDemo={handleContinueDemo}
    />
  );

  const handleCompleteOnboarding = () => {
    try {
      window.localStorage.setItem(ONBOARDING_DONE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setShowOnboarding(false);
  };

  const wsAiTeamsCount = wsProjects.filter((p) =>
    Boolean(decodeTeamFromProject(p, activeCloudReady ? 'firestore_cloud' : 'local_workspace'))
  ).length;

  useEffect(() => {
    if (!authReady || !user || route !== 'dashboard' || wsAiTeamsCount > 0) return;
    try {
      if (window.localStorage.getItem(ONBOARDING_DONE_KEY) === '1') return;
    } catch {
      return;
    }
    setShowOnboarding(true);
  }, [authReady, user, route, wsAiTeamsCount]);

  const routeFallback = (
    <div className="min-h-[40vh] flex items-center justify-center px-4 py-12 text-sm text-slate-500 dark:text-slate-400">
      Loading view…
    </div>
  );

  const onboardingModalElement = showOnboarding ? (
    <Suspense fallback={null}>
      <SmartOnboardingModal
        open={showOnboarding}
        onClose={() => setShowOnboarding(false)}
        onComplete={handleCompleteOnboarding}
        onLaunchTemplate={(templateId) => {
          setPendingTeamTemplateId(templateId);
          setTeamBuilderTab('builder');
          navigate('team-builder');
        }}
        onNavigate={navigate}
      />
    </Suspense>
  ) : null;

  if (route === 'landing') {
    return (
      <>
        <LandingPage
          onNavigate={navigate}
          onStartTeamBuilder={() => {
            setPendingTeamTemplateId(null);
            setTeamBuilderTab('builder');
            navigate('team-builder');
          }}
          onStartRoast={handleStartRoast}
          onUseTeamTemplate={(templateId) => {
            setPendingTeamTemplateId(templateId);
            setTeamBuilderTab('builder');
            navigate('team-builder');
          }}
          onCreateAutomation={() => navigate('automation')}
          onStartOnboarding={() => setShowOnboarding(true)}
          agents={user || demoModeAccepted ? wsAgents : []}
          projects={user || demoModeAccepted ? wsProjects : []}
          workflowExecutions={user || demoModeAccepted ? wfEngine?.workflow_executions || [] : []}
          isAuthenticated={Boolean(user)}
        />
        {onboardingModalElement}
        {authModalElement}
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (route === 'pricing' && !user && !demoModeAccepted) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B16] px-4 py-8">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigate('landing')}
              className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer"
            >
              ← Back to home
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingRoute('dashboard');
                setAuthModalReason('Sign in to activate or manage your workspace plan.');
                setAuthModalOpen(true);
              }}
              className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 cursor-pointer"
            >
              Sign In
            </button>
          </div>
          <Suspense fallback={routeFallback}>
            <PricingPage
              activeWorkspace={activeWorkspace}
              onNavigate={navigate}
              onNotify={notify}
            />
          </Suspense>
        </div>
        {authModalElement}
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </div>
    );
  }

  if (route === 'privacy' && !user) {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <PrivacyPolicyPage onNavigate={navigate} />
        </Suspense>
        {authModalElement}
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (route === 'terms' && !user) {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <TermsPage onNavigate={navigate} />
        </Suspense>
        {authModalElement}
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (route === 'help' && !user) {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <HelpSupportPage onNavigate={navigate} />
        </Suspense>
        {authModalElement}
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (route === 'brand-kit' && !user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#070B16] text-slate-900 dark:text-slate-100">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-8 space-y-6">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="text-sm font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
          >
            ← Back to TASKVERSE AI
          </button>
          <Suspense fallback={routeFallback}>
            <BrandKitPage />
          </Suspense>
        </div>
        {authModalElement}
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#070B16] text-slate-600 dark:text-slate-300">
        <div className="text-sm font-medium">Checking workspace session…</div>
      </div>
    );
  }

  if (route === 'auth') {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <AuthPage
            targetRoute={pendingRoute || 'dashboard'}
            externalError={redirectAuthError}
            onClearExternalError={() => setRedirectAuthError(null)}
            onAuthSuccess={handleAuthSuccess}
            onContinueDemo={handleContinueDemo}
            onNavigate={navigate}
          />
        </Suspense>
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (!user && !demoModeAccepted && !PUBLIC_ROUTES.has(route)) {
    return (
      <>
        <LandingPage
          onNavigate={navigate}
          onStartTeamBuilder={() => {
            setPendingTeamTemplateId(null);
            setTeamBuilderTab('builder');
            navigate('team-builder');
          }}
          onStartRoast={handleStartRoast}
          onUseTeamTemplate={(templateId) => {
            setPendingTeamTemplateId(templateId);
            setTeamBuilderTab('builder');
            navigate('team-builder');
          }}
          onCreateAutomation={() => navigate('automation')}
          onStartOnboarding={() => setShowOnboarding(true)}
          isAuthenticated={Boolean(user)}
        />
        <AuthModal
          open
          reason="Please sign in to open this protected workspace page."
          targetRoute={route}
          externalError={redirectAuthError}
          onClearExternalError={() => setRedirectAuthError(null)}
          onClose={() => {
            setPendingRoute(null);
            setRedirectAuthError(null);
            setRoute('landing');
            if (window.location.hash !== '#/landing') {
              window.history.pushState(null, '', '#/landing');
            }
          }}
          onAuthSuccess={handleAuthSuccess}
          onContinueDemo={handleContinueDemo}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const selectedAgent = wsAgents.find((a) => a.id === selectedAgentId) || wsAgents[0];
  const selectedTask = wsTasks.find((t) => t.id === selectedTaskId) || wsTasks[0];
  const selectedProject = wsProjects.find((p) => p.id === selectedProjectId) || wsProjects[0];

  return (
    <RealtimeRtcProvider
      workspaceId={effectiveApiWorkspaceId}
      isAuthenticated={Boolean(user)}
      userEmail={user?.email}
      userUid={user?.id}
      getAuthHeaders={getAuthHeaders}
      onNotify={notify}
    >
    <AppShell
      activeRoute={route}
      onNavigate={navigate}
      workspaces={effectiveWorkspaces}
      activeWorkspace={activeWorkspace}
      onSwitchWorkspace={handleSwitchWorkspace}
      user={user}
      onSignOut={handleSignOut}
      theme={state.settings.theme}
      onToggleTheme={handleToggleTheme}
      unreadNotifications={unreadNotifications}
      pendingReviews={pendingReviews}
      onOpenByokModal={() => openByokModal('gemini')}
    >
      {showCloudSyncBanner && (
        <CloudSyncBanner
          cloudStatus={cloudStatus}
          cloudError={showActiveCloudError ? cloudError : null}
          hasLocalDataToMigrate={hasPendingLocalMigration}
          migrationRecord={migrationRecord}
          migrationProgress={migrationProgress}
          migrationDiagnostic={migrationDiagnostic}
          diagnosticLoading={diagnosticLoading}
          onStartMigration={() => void handleRunCloudMigration()}
          onCheckCloudState={() => void handleCheckCloudMigrationState()}
          onRetrySync={() => {
            setCloudErrorDismissedKey(null);
            setCloudRetryTick((t) => t + 1);
          }}
          onDismiss={handleDismissMigrationBanner}
          onDismissCloudError={() => setCloudErrorDismissedKey(cloudError)}
          showMigrationPrompts={showMigrationPrompts}
        />
      )}
      <Suspense fallback={routeFallback}>
      {route === 'dashboard' && (
        <DashboardPage
          workspace={activeWorkspace}
          agents={wsAgents}
          members={wsMembers}
          projects={wsProjects}
          tasks={wsTasks}
          executionLogs={wsExecLogs}
          usageRecords={wsUsage}
          providerStatus={providerStatus}
          unreadNotifications={unreadNotifications}
          aiTeamsCount={wsAiTeamsCount}
          workflowExecutions={wfEngine?.workflow_executions || []}
          onNavigate={navigate}
          onSelectAgent={(id) => setSelectedAgentId(id)}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onQuickVoiceCommand={() => {
            setVoiceAutoListen(true);
            navigate('voice-command');
          }}
          onStartRoast={handleStartRoast}
          onStartOnboarding={() => setShowOnboarding(true)}
          workflowStats={{
            total: (wfEngine?.workflows || wsWorkflows).length,
            active: (wfEngine?.workflows || wsWorkflows).filter((w) => w.status === 'Active').length,
            pendingApprovals: (wfEngine?.workflow_approvals || []).filter((a) => a.status === 'Pending').length,
          }}
        />
      )}

      {route === 'command-center' && (
        <CommandCenterPage
          workspaceId={effectiveApiWorkspaceId}
          workspaceName={activeWorkspace.name}
          actorRole={actorRole}
          isAuthenticated={Boolean(user)}
          getAuthHeaders={getAuthHeaders}
          teams={wsProjects
            .map((p) => decodeTeamFromProject(p, activeCloudReady ? 'firestore_cloud' : 'local_workspace'))
            .filter((t): t is AITeamRecord => Boolean(t) && !t!.archived)
            .map((t) => ({
              id: t.id,
              name: t.name,
              workspaceId: activeWorkspace.id,
              agentIds: t.members.map((m) => m.agentId),
            }))}
          agents={wsAgents}
          projects={wsProjects}
          tasks={wsTasks}
          executionLogs={wsExecLogs}
          defaultExecutionMode={state.settings.defaultExecutionMode}
          onRunTask={handleRunTask}
          onUpdateTaskStatus={handleUpdateTaskStatus}
          onSelectAgent={(id) => setSelectedAgentId(id)}
          onSelectProject={(id) => setSelectedProjectId(id)}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onRefreshWorkflows={async () => {
            try {
              const authHdrs = await getAuthHeaders();
              if (!authHdrs.Authorization) return;
              const res = await fetch(
                `/api/workflows/state?workspaceId=${encodeURIComponent(effectiveApiWorkspaceId)}`,
                { headers: authHdrs }
              );
              if (res.ok) {
                const data = await res.json();
                setWfEngine(data as WorkflowEngineState);
              }
            } catch {
              // Non-fatal refresh
            }
          }}
          onNavigate={navigate}
          onNotify={notify}
        />
      )}

      {route === 'collaboration-hub' && (
        <CollaborationHubPage
          workspaceId={effectiveApiWorkspaceId}
          workspaceName={activeWorkspace.name}
          actorName={user?.name || 'Workspace Member'}
          actorRole={actorRole}
          isAuthenticated={Boolean(user)}
          getAuthHeaders={getAuthHeaders}
          agents={wsAgents}
          onNavigate={navigate}
          onNotify={notify}
        />
      )}

      {route === 'voice-command' && (
        <VoiceCommandPage
          workspace={effectiveApiWorkspace}
          user={user}
          getAuthHeaders={getAuthHeaders}
          agents={wsAgents}
          members={wsMembers}
          projects={wsProjects}
          tasks={wsTasks}
          workflows={wfEngine?.workflows || []}
          workflowExecutions={wfEngine?.workflow_executions || []}
          initialAutoListen={voiceAutoListen}
          onClearAutoListen={() => setVoiceAutoListen(false)}
          onCreateProject={handleCreateProject}
          onCreateTask={handleCreateTask}
          onCreateAgent={handleCreateCustomAgent}
          onPauseWorkflow={(id) => handleToggleWorkflowActive(id, false)}
          onResumeWorkflow={(id) => handleToggleWorkflowActive(id, true)}
          onStartWorkflow={async (id) => {
            const res = await handleExecuteWorkflow(id, 'live', { source: 'voice_command' });
            return { error: res.error, status: res.execution?.status };
          }}
          onRetryWorkflowExecution={handleRetryWorkflowExecution}
          onRecordUsage={(rec) =>
            setState((prev) => ({
              ...prev,
              usageRecords: [rec, ...prev.usageRecords],
            }))
          }
          onNavigate={navigate}
          onNotify={notify}
        />
      )}

      {route === 'meeting-room' && (
        <MeetingRoomPage
          workspace={effectiveApiWorkspace}
          user={user}
          actorRole={actorRole}
          getAuthHeaders={getAuthHeaders}
          agents={wsAgents}
          members={wsMembers}
          projects={wsProjects}
          tasks={wsTasks}
          workflows={wfEngine?.workflows || []}
          onCreateTask={handleCreateTask}
          onNavigate={navigate}
          onNotify={notify}
          autoOpenRoast={openRoastMode}
          onConsumeAutoOpenRoast={() => setOpenRoastMode(false)}
        />
      )}

      {route === 'ai-manager' && (
        <AIManagerPage
          workspaceId={effectiveApiWorkspaceId}
          getAuthHeaders={getAuthHeaders}
          agents={wsAgents}
          tasks={wsTasks}
          plans={wsPlans}
          outputs={wsOutputs}
          providerStatus={providerStatus}
          defaultMode={state.settings.defaultExecutionMode}
          onGeneratePlan={handleGeneratePlan}
          onCancelPlan={handleCancelPlan}
          onApprovePlan={handleApprovePlan}
          onRunTask={handleRunTask}
          onRunSequence={handleRunSequence}
          onGrantApproval={handleGrantApproval}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onNavigate={navigate}
        />
      )}

      {route === 'workspaces' && (
        <WorkspacesPage
          workspaces={effectiveWorkspaces}
          activeWorkspaceId={activeWorkspace.id}
          agents={state.agents}
          members={activeCloudReady ? cloudMembers : state.members}
          projects={activeCloudReady ? cloudProjects : state.projects}
          onSwitchWorkspace={handleSwitchWorkspace}
          onCreateWorkspace={handleCreateWorkspace}
          onUpdateWorkspace={handleUpdateWorkspace}
          onNavigate={navigate}
        />
      )}

      {route === 'team-builder' && (
        <TeamBuilderPage
          workspace={activeWorkspace}
          actorRole={actorRole}
          existingAgents={wsAgents}
          aiTeams={wsProjects
            .map((p) =>
              decodeTeamFromProject(p, activeCloudReady ? 'firestore_cloud' : 'local_workspace')
            )
            .filter((t): t is AITeamRecord => Boolean(t) && !t!.archived)}
          tasks={wsTasks}
          outputs={wsOutputs}
          providerStatus={providerStatus}
          defaultMode={state.settings.defaultExecutionMode}
          initialTemplateId={pendingTeamTemplateId}
          initialTab={teamBuilderTab}
          onClearInitialTemplate={() => setPendingTeamTemplateId(null)}
          onCreateTeam={handleCreateAITeam}
          onUpdateTeam={handleUpdateAITeam}
          onArchiveTeam={handleArchiveAITeam}
          onAddTeamMember={handleAddTeamMember}
          onUpdateTeamMember={handleUpdateTeamMember}
          onRemoveTeamMember={handleRemoveTeamMember}
          onCreateTeamTask={(input) =>
            handleCreateProjectTask({
              ...input,
              boardStatus: input.requiresHumanApproval ? 'Blocked' : 'To Do',
            })
          }
          onRunTask={handleRunTask}
          onRunTeamSprint={handleRunTeamSprint}
          onMarkTaskCompleted={(tid) => handleUpdateTaskStatus(tid, 'Completed')}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onSelectAgent={(id) => setSelectedAgentId(id)}
          onNavigate={navigate}
        />
      )}

      {route === 'agents' && (
        <AgentsPage
          agents={wsAgents}
          onSelectAgent={(id) => setSelectedAgentId(id)}
          onCreateCustomAgent={handleCreateCustomAgent}
          onNavigate={navigate}
        />
      )}

      {route === 'agent-details' && (
        <AgentDetailsPage
          key={selectedAgent?.id || 'none'}
          agent={selectedAgent}
          workspaceId={effectiveApiWorkspaceId}
          actorName={actorName}
          actorRole={actorRole}
          getAuthHeaders={getAuthHeaders}
          tasks={wsTasks}
          outputs={wsOutputs}
          onUpdateAgent={handleUpdateAgent}
          onDeleteAgent={handleDeleteAgent}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onNavigate={navigate}
        />
      )}

      {route === 'self-improving' && (
        <SelfImprovingWorkforcePage
          workspaceId={effectiveApiWorkspaceId}
          actorRole={actorRole}
          getAuthHeaders={getAuthHeaders}
          agents={wsAgents}
          tasks={wsTasks}
          outputs={wsOutputs}
          onUpdateAgent={handleUpdateAgent}
          onNavigate={navigate}
          onNotify={notify}
        />
      )}

      {route === 'social-command-center' && (
        <SocialCommandCenterPage
          workspaceId={effectiveApiWorkspaceId}
          actorRole={actorRole}
          isAuthenticated={Boolean(user)}
          getAuthHeaders={getAuthHeaders}
          agents={wsAgents}
          onCreateAgent={handleCreateCustomAgent}
          onNavigate={navigate}
          onNotify={notify}
        />
      )}

      {route === 'tasks' && (
        <TaskManagerPage
          tasks={wsTasks}
          agents={wsAgents}
          members={wsMembers}
          defaultMode={providerStatus?.configured ? state.settings.defaultExecutionMode : 'demo_simulated'}
          onCreateTask={handleCreateTask}
          onReviewTask={handleReviewTask}
          onUpdateStatus={handleUpdateTaskStatus}
          onRunTask={handleRunTask}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onNavigate={navigate}
        />
      )}

      {route === 'task-details' && (
        <TaskDetailsPage
          key={selectedTask?.id || 'none'}
          task={selectedTask}
          allTasks={wsTasks}
          agents={wsAgents}
          members={wsMembers}
          projects={wsProjects}
          comments={wsTaskComments}
          outputs={wsOutputs}
          logs={wsExecLogs}
          providerStatus={providerStatus}
          defaultMode={state.settings.defaultExecutionMode}
          onRunTask={handleRunTask}
          onGrantApproval={handleGrantApproval}
          onSubmitReview={handleSubmitReview}
          onReassignTask={handleReassignTask}
          onUpdateTaskMeta={handleUpdateTaskMeta}
          onAddComment={handleAddTaskComment}
          onNavigate={navigate}
        />
      )}

      {route === 'projects' && (
        <ProjectsPage
          projects={wsProjects}
          tasks={wsTasks}
          members={wsMembers}
          agents={wsAgents}
          onCreateProject={handleCreateProject}
          onSelectProject={(id) => setSelectedProjectId(id)}
          onNavigate={navigate}
        />
      )}

      {route === 'project-details' && (
        <ProjectDetailsPage
          key={selectedProject?.id || 'none'}
          project={selectedProject}
          tasks={wsTasks}
          members={wsMembers}
          agents={wsAgents}
          auditLogs={wsAuditLogs}
          onUpdateProject={handleUpdateProject}
          onMoveTaskBoardStatus={handleMoveTaskBoardStatus}
          onCreateProjectTask={handleCreateProjectTask}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onOpenProjectChat={(projectId) => {
            setActiveChatChannelId(projectId);
            navigate('team-chat');
          }}
          onNavigate={navigate}
        />
      )}

      {route === 'team-chat' && (
        <TeamChatPage
          projects={wsProjects}
          messages={wsMessages}
          activeChannelId={activeChatChannelId}
          actorId={actorId}
          actorName={actorName}
          actorRole={actorRole}
          onSelectChannel={(id) => setActiveChatChannelId(id)}
          onSendMessage={handleSendChatMessage}
          onMarkChannelRead={handleMarkChannelRead}
        />
      )}

      {route === 'reviews' && (
        <ReviewsPage
          tasks={wsTasks}
          outputs={wsOutputs}
          reviews={wsReviews}
          actorRole={actorRole}
          providerStatus={providerStatus}
          defaultMode={state.settings.defaultExecutionMode}
          onSubmitReview={handleSubmitReview}
          onRunTask={handleRunTask}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onNavigate={navigate}
        />
      )}

      {route === 'notifications' && (
        <NotificationsPage
          notifications={wsNotifications}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onOpenTarget={handleOpenNotificationTarget}
        />
      )}

      {route === 'invitations' && (
        <InvitationsPage
          invitations={wsInvitations}
          actorRole={actorRole}
          onCreateInvitation={handleCreateInvitation}
          onRespondInvitation={handleRespondInvitation}
        />
      )}

      {route === 'workflows' && (
        <WorkflowsDashboardPage
          workspaceId={effectiveApiWorkspaceId}
          engineState={wfEngine}
          actorRole={actorRole}
          agents={wsAgents}
          providerStatus={providerStatus}
          getAuthHeaders={getAuthHeaders}
          onSaveWorkflow={handleSaveWorkflowP4}
          onOpenInBuilder={(wfId) => {
            setBuilderWorkflowId(wfId);
            navigate('automation');
          }}
          onUseTemplate={handleUseWorkflowTemplate}
          onToggleActive={handleToggleWorkflowActive}
          onDuplicate={handleDuplicateWorkflow}
          onDelete={handleDeleteWorkflow}
          onRunManual={(id, mode) =>
            handleExecuteWorkflow(id, mode, {
              title: `Manual run from Workflow Dashboard`,
              priority: 'High',
            }).then(() => undefined)
          }
          onRetryExecution={handleRetryWorkflowExecution}
          onPauseExecution={handlePauseWorkflowExecution}
          onResumeExecution={handleResumeWorkflowExecution}
          onCancelExecution={handleCancelWorkflowExecution}
          onDecideApproval={handleDecideWorkflowApproval}
          onSaveSchedule={handleSaveWorkflowSchedule}
          onRegisterSecretMeta={handleRegisterSecretMeta}
          onNavigate={navigate}
        />
      )}

      {route === 'workflow-doctor' && (
        <WorkflowDoctorPage
          doctorState={doctorState}
          workflows={wfEngine?.workflows || wsWorkflows}
          members={wsMembers}
          actorRole={actorRole}
          providerStatus={providerStatus}
          onScan={handleDoctorScan}
          onDiagnose={handleDoctorDiagnose}
          onRequestApproval={handleDoctorRequestApproval}
          onDecideApproval={handleDoctorDecideApproval}
          onRollback={handleDoctorRollback}
          onRecover={handleDoctorRecover}
          onCancelRecovery={handleDoctorCancelRecovery}
          onCreateIncident={handleDoctorCreateIncident}
          onUpdateIncident={handleDoctorUpdateIncident}
          onSaveSettings={handleDoctorSaveSettings}
          onNavigate={navigate}
        />
      )}

      {route === 'automation' && (
        <AutomationStudioPage
          key={`${effectiveApiWorkspaceId}-${builderWorkflowId || 'default'}`}
          workspaceId={effectiveApiWorkspaceId}
          workflows={wfEngine?.workflows || wsWorkflows}
          agents={wsAgents}
          members={wsMembers}
          providerStatus={providerStatus}
          initialWorkflowId={builderWorkflowId}
          onSaveWorkflow={handleSaveWorkflowP4}
          onDuplicateWorkflow={handleDuplicateWorkflow}
          onDeleteWorkflow={handleDeleteWorkflow}
          onToggleActive={handleToggleWorkflowActive}
          onExecuteWorkflow={handleExecuteWorkflow}
          onRecordValidation={handleRecordValidation}
          onNavigate={navigate}
          getAuthHeaders={getAuthHeaders}
        />
      )}

      {route === 'history' && (
        <WorkflowHistoryPage
          history={wsHistory}
          executions={wfEngine?.workflow_executions || []}
          onNavigate={navigate}
        />
      )}

      {route === 'execution-logs' && (
        <ExecutionHistoryPage
          logs={wsExecLogs}
          outputs={wsOutputs}
          onSelectTask={(id) => setSelectedTaskId(id)}
          onNavigate={navigate}
        />
      )}

      {route === 'team' && (
        <TeamManagementPage
          members={wsMembers}
          currentUserEmail={user?.email}
          isAuthenticated={Boolean(user)}
          onInviteMember={handleInviteMember}
          onUpdateMemberRole={handleUpdateMemberRole}
          onToggleExternalApproval={handleToggleExternalApproval}
          onRemoveMember={handleRemoveMember}
        />
      )}

      {route === 'marketplace' && (
        <MarketplacePage
          workspaceId={effectiveApiWorkspaceId}
          agents={wsAgents}
          aiTeams={wsProjects
            .map((p) => decodeTeamFromProject(p, activeCloudReady ? 'firestore_cloud' : 'local_workspace'))
            .filter((t): t is AITeamRecord => Boolean(t) && !t!.archived)
            .map((t) => ({ id: t.id, name: t.name }))}
          providerStatus={providerStatus}
          defaultExecutionMode={state.settings.defaultExecutionMode}
          isAuthenticated={Boolean(user)}
          getAuthHeaders={getAuthHeaders}
          onInstallTemplate={handleInstallTemplate}
          onAddMarketplaceAgentToTeam={handleAddMarketplaceAgentToTeam}
          onUseWorkflowTemplate={handleUseWorkflowTemplate}
          onUpdateAgent={handleUpdateAgent}
          onNotify={notify}
        />
      )}

      {route === 'usage' && (
        <UsageCostPage
          workspace={activeWorkspace}
          agents={wsAgents}
          tasks={wsTasks}
          executionLogs={wsExecLogs}
          workflowExecutions={wfEngine?.workflow_executions || []}
          usageRecords={wsUsage}
          providerStatus={providerStatus}
          user={user}
          getAuthHeaders={getAuthHeaders}
          onNavigate={navigate}
        />
      )}

      {route === 'security' && (
        <SecurityCenterPage
          workspaceId={effectiveApiWorkspaceId}
          workspaceName={activeWorkspace.name}
          actorRole={actorRole}
          isAuthenticated={Boolean(user)}
          getAuthHeaders={getAuthHeaders}
          auditLogs={wsAuditLogs}
          approvalRequests={wsApprovals}
          onDecideApproval={handleDecideApproval}
          onSignOut={handleSignOut}
          onNavigate={navigate}
          onNotify={notify}
        />
      )}

      {route === 'integrations' && (
        <IntegrationsCenterPage
          workspaceId={effectiveApiWorkspaceId}
          actorName={actorName}
          actorRole={actorRole}
          isAuthenticated={Boolean(user)}
          getAuthHeaders={getAuthHeaders}
          onNotify={notify}
          onNavigate={navigate}
        />
      )}

      {route === 'settings' && (
        <div className="space-y-6">
          <SystemStatusPanel
            authReady={authReady}
            isFirebaseAuthed={user?.authMode === 'firebase_auth'}
            cloudStatus={cloudStatus}
            cloudError={cloudError}
            providerStatus={providerStatus}
            schedulerActive={Boolean(wfEngine?.schedulerInfo?.backgroundCronActive)}
          />
          <SettingsPage
            settings={state.settings}
            user={user}
            getAuthHeaders={getAuthHeaders}
            onRefreshProviderStatus={refreshProviderStatus}
            onOpenByokModal={openByokModal}
            onUpdateSettings={handleUpdateSettings}
            onResetDemoData={handleResetDemoData}
            onNotify={notify}
          />
          <IntegrationsPanel
            workspaceId={effectiveApiWorkspaceId}
            actorName={actorName}
            actorRole={actorRole}
            getAuthHeaders={getAuthHeaders}
            onNotify={notify}
          />
        </div>
      )}

      {route === 'pricing' && (
        <PricingPage
          activeWorkspace={activeWorkspace}
          onNavigate={navigate}
          onNotify={notify}
        />
      )}

      {route === 'privacy' && <PrivacyPolicyPage onNavigate={navigate} embedded />}
      {route === 'terms' && <TermsPage onNavigate={navigate} embedded />}
      {route === 'help' && <HelpSupportPage onNavigate={navigate} embedded />}
      {route === 'brand-kit' && <BrandKitPage />}
      </Suspense>

      {onboardingModalElement}
      {authModalElement}
      <ByokModal
        open={byokModalOpen}
        initialProvider={byokModalProvider}
        onClose={() => setByokModalOpen(false)}
        onNotify={notify}
      />
      <GlobalVoiceCallBar />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </AppShell>
    </RealtimeRtcProvider>
  );
}
