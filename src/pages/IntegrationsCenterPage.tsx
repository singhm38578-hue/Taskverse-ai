import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unplug,
  Webhook,
} from 'lucide-react';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  CatalogConnectionStatus,
  CatalogIntegrationItem,
  CustomApiConnectionView,
  IntegrationCenterCategory,
  IntegrationLogEntryView,
  PageRoute,
  TriggerEventType,
  WorkspaceRole,
} from '../types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  StatTile,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

type TabKey = 'catalog' | 'custom-apis' | 'webhooks' | 'logs';
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type AuthType = 'none' | 'bearer' | 'api_key' | 'basic';

interface PublicWebhookView {
  id: string;
  workspaceId: string;
  name: string;
  eventType: TriggerEventType;
  tokenHint: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  lastTriggeredAt?: string;
  triggerCount: number;
  endpointPath: string;
}

interface ExecResultState {
  connectionId: string;
  ok: boolean;
  httpStatus?: number;
  durationMs?: number;
  preview: string;
}

const ALL_CATEGORIES: IntegrationCenterCategory[] = [
  'Email',
  'Calendar',
  'Cloud Storage',
  'Project Management',
  'Communication',
  'Documents',
  'CRM',
  'Social Media',
  'Developer Tools',
  'Webhooks',
  'Custom APIs',
];

const PERMISSION_OPTIONS: { id: string; label: string }[] = [
  { id: 'read_data', label: 'Read data' },
  { id: 'write_data', label: 'Write data' },
  { id: 'trigger_workflows', label: 'Trigger workflows' },
  { id: 'send_notifications', label: 'Send notifications' },
  { id: 'require_human_approval', label: 'Require human approval' },
];

const WEBHOOK_EVENTS: { value: TriggerEventType; label: string }[] = [
  { value: 'workspace_event', label: 'Workspace event' },
  { value: 'task_created', label: 'Task created' },
  { value: 'task_status_changed', label: 'Task status changed' },
  { value: 'project_created', label: 'Project created' },
  { value: 'agent_task_completed', label: 'AI agent task completed' },
  { value: 'human_approval_received', label: 'Human approval received' },
];

function catalogStatusText(status: CatalogConnectionStatus): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'partial':
      return 'Partial setup';
    case 'disconnected':
      return 'Disconnected';
    case 'requires_credentials':
      return 'Needs credentials';
  }
}

function catalogStatusTone(status: CatalogConnectionStatus): string {
  switch (status) {
    case 'connected':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'partial':
      return 'text-amber-700 dark:text-amber-400';
    case 'disconnected':
      return 'text-slate-600 dark:text-slate-400';
    case 'requires_credentials':
      return 'text-slate-500 dark:text-slate-400';
  }
}

function customStatusText(status: CustomApiConnectionView['status']): string {
  switch (status) {
    case 'connected':
      return 'Verified';
    case 'disconnected':
      return 'Disconnected';
    case 'expired':
      return 'Expired / Auth rejected';
    case 'error':
      return 'Error';
  }
}

function customStatusTone(status: CustomApiConnectionView['status']): string {
  switch (status) {
    case 'connected':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'expired':
      return 'text-amber-700 dark:text-amber-400';
    case 'error':
      return 'text-rose-700 dark:text-rose-400';
    case 'disconnected':
      return 'text-slate-500 dark:text-slate-400';
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function IntegrationsCenterPage({
  workspaceId,
  actorName,
  actorRole,
  isAuthenticated,
  getAuthHeaders,
  onNotify,
  onNavigate,
}: {
  workspaceId: string;
  actorName: string;
  actorRole: WorkspaceRole;
  isAuthenticated: boolean;
  getAuthHeaders: () => Promise<Record<string, string>> | Record<string, string>;
  onNotify: (type: 'success' | 'info' | 'warning', message: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('catalog');
  const [categories, setCategories] = useState<IntegrationCenterCategory[]>(ALL_CATEGORIES);
  const [catalog, setCatalog] = useState<CatalogIntegrationItem[]>([]);
  const [customConnections, setCustomConnections] = useState<CustomApiConnectionView[]>([]);
  const [webhooks, setWebhooks] = useState<PublicWebhookView[]>([]);
  const [logs, setLogs] = useState<IntegrationLogEntryView[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState('');

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IntegrationCenterCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CatalogConnectionStatus>('all');

  // Custom API creation form
  const [apiName, setApiName] = useState('');
  const [apiCategory, setApiCategory] = useState<IntegrationCenterCategory>('Custom APIs');
  const [apiDescription, setApiDescription] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [apiMethod, setApiMethod] = useState<HttpMethod>('GET');
  const [apiAuthType, setApiAuthType] = useState<AuthType>('bearer');
  const [apiHeaderName, setApiHeaderName] = useState('X-API-Key');
  const [apiSecret, setApiSecret] = useState('');
  const [apiDefaultParams, setApiDefaultParams] = useState('');
  const [apiPermissions, setApiPermissions] = useState<string[]>(['read_data', 'require_human_approval']);
  const [apiRequiresApproval, setApiRequiresApproval] = useState(true);
  const [creatingApi, setCreatingApi] = useState(false);
  const [apiFormError, setApiFormError] = useState('');

  // Custom API actions state
  const [busyConnId, setBusyConnId] = useState<string | null>(null);
  const [execResult, setExecResult] = useState<ExecResultState | null>(null);
  const [execPanelId, setExecPanelId] = useState<string | null>(null);
  const [execApprovalChecked, setExecApprovalChecked] = useState(false);
  const [execBodyJson, setExecBodyJson] = useState('');
  const [reconnectId, setReconnectId] = useState<string | null>(null);
  const [reconnectSecret, setReconnectSecret] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Webhook form state
  const [hookName, setHookName] = useState('');
  const [hookEvent, setHookEvent] = useState<TriggerEventType>('workspace_event');
  const [creatingHook, setCreatingHook] = useState(false);
  const [hookError, setHookError] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<{
    name: string;
    secret: string;
    endpoint: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const resolveHeaders = useCallback(async (withJson = false): Promise<Record<string, string>> => {
    const auth = await getAuthHeaders();
    return withJson ? { ...auth, 'Content-Type': 'application/json' } : { ...auth };
  }, [getAuthHeaders]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const headers = await resolveHeaders(false);
      const [catRes, hookRes] = await Promise.all([
        fetch(`/api/integrations/catalog?workspaceId=${encodeURIComponent(workspaceId)}`, { headers }),
        headers.Authorization
          ? fetch(`/api/integrations/webhooks?workspaceId=${encodeURIComponent(workspaceId)}`, { headers })
          : Promise.resolve(null),
      ]);
      if (!catRes.ok) {
        const errData = await catRes.json().catch(() => ({}));
        throw new Error(errData?.error || 'Failed to load integrations catalog.');
      }
      const catData = await catRes.json();
      if (Array.isArray(catData.categories) && catData.categories.length > 0) {
        setCategories(catData.categories);
      }
      setCatalog(Array.isArray(catData.catalog) ? catData.catalog : []);
      setCustomConnections(Array.isArray(catData.customConnections) ? catData.customConnections : []);

      if (hookRes && hookRes.ok) {
        const hookData = await hookRes.json();
        setWebhooks(Array.isArray(hookData.webhooks) ? hookData.webhooks : []);
      } else if (!hookRes) {
        setWebhooks([]);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load integrations.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, resolveHeaders]);

  const loadLogs = useCallback(async () => {
    if (!isAuthenticated) {
      setLogs([]);
      setLogsError('');
      return;
    }
    setLogsLoading(true);
    setLogsError('');
    try {
      const headers = await resolveHeaders(false);
      const res = await fetch(`/api/integrations/logs?workspaceId=${encodeURIComponent(workspaceId)}`, {
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not load activity logs.');
      }
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Unable to fetch integration logs.');
    } finally {
      setLogsLoading(false);
    }
  }, [workspaceId, isAuthenticated, resolveHeaders]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'logs') {
      void loadLogs();
    }
  }, [activeTab, loadLogs]);

  const statusCounts = useMemo(() => {
    return {
      connected: catalog.filter((i) => i.status === 'connected').length,
      partial: catalog.filter((i) => i.status === 'partial').length,
      disconnected: catalog.filter((i) => i.status === 'disconnected').length,
      requiresCredentials: catalog.filter((i) => i.status === 'requires_credentials').length,
    };
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.capabilities.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [catalog, searchQuery, categoryFilter, statusFilter]);

  const copyText = async (key: string, value: string) => {
    const res = await copyTextToClipboard(value);
    if (res.ok) {
      setCopiedKey(key);
      onNotify('success', 'Copied successfully.');
      setTimeout(() => setCopiedKey(null), 2000);
    } else {
      onNotify('warning', res.error || 'Clipboard copy was blocked — select and copy manually.');
    }
  };

  const togglePermission = (perm: string) => {
    setApiPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleCreateCustomApi = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiFormError('');

    if (apiName.trim().length < 2) {
      setApiFormError('Enter an integration name (at least 2 characters).');
      return;
    }
    if (!apiBaseUrl.trim().startsWith('https://')) {
      setApiFormError('Enter an absolute HTTPS endpoint URL (https://...).');
      return;
    }

    let parsedParams: Record<string, string> | undefined;
    if (apiDefaultParams.trim()) {
      try {
        const obj = JSON.parse(apiDefaultParams);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
          setApiFormError('Default query parameters must be a JSON object (e.g. {"limit":"10"}).');
          return;
        }
        parsedParams = {};
        for (const [k, v] of Object.entries(obj)) {
          parsedParams[k] = String(v);
        }
      } catch {
        setApiFormError('Default query parameters must be valid JSON.');
        return;
      }
    }

    setCreatingApi(true);
    try {
      const headers = await resolveHeaders(true);
      const res = await fetch('/api/integrations/custom', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          workspaceId,
          name: apiName.trim(),
          category: apiCategory,
          description: apiDescription.trim(),
          baseUrl: apiBaseUrl.trim(),
          method: apiMethod,
          authType: apiAuthType,
          authHeaderName: apiAuthType === 'api_key' ? apiHeaderName.trim() : undefined,
          secretValue: apiAuthType === 'none' ? '' : apiSecret.trim(),
          defaultParams: parsedParams,
          permissions: apiPermissions,
          requiresApproval: apiRequiresApproval,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setApiFormError(data?.error || 'Could not create custom API connection.');
        return;
      }
      setApiName('');
      setApiDescription('');
      setApiBaseUrl('');
      setApiSecret('');
      setApiDefaultParams('');
      onNotify('success', `Saved "${data.connection.name}". Run Verify to check live connectivity.`);
      await loadOverview();
      if (activeTab === 'logs') await loadLogs();
    } catch {
      setApiFormError('Server unreachable while saving custom API connection.');
    } finally {
      setCreatingApi(false);
    }
  };

  const handleVerifyConnection = async (conn: CustomApiConnectionView) => {
    setBusyConnId(conn.id);
    setExecResult(null);
    try {
      const headers = await resolveHeaders(true);
      const res = await fetch(`/api/integrations/custom/${encodeURIComponent(conn.id)}/verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setExecResult({
          connectionId: conn.id,
          ok: false,
          preview: data?.error || 'Verification failed.',
        });
        onNotify('warning', data?.error || `Verification failed for "${conn.name}".`);
      } else {
        setExecResult({
          connectionId: conn.id,
          ok: true,
          httpStatus: data.httpStatus,
          durationMs: data.durationMs,
          preview: data.responsePreview || '',
        });
        onNotify('success', `Verified "${conn.name}" (HTTP ${data.httpStatus}, ${data.durationMs}ms).`);
      }
      await loadOverview();
    } catch {
      onNotify('warning', 'Network error while verifying connection.');
    } finally {
      setBusyConnId(null);
    }
  };

  const handleExecuteConnection = async (conn: CustomApiConnectionView) => {
    let bodyPayload: unknown;
    if (conn.method !== 'GET' && conn.method !== 'DELETE' && execBodyJson.trim()) {
      try {
        bodyPayload = JSON.parse(execBodyJson);
      } catch {
        setExecResult({
          connectionId: conn.id,
          ok: false,
          preview: 'Request JSON body is invalid.',
        });
        return;
      }
    }

    setBusyConnId(conn.id);
    setExecResult(null);
    try {
      const headers = await resolveHeaders(true);
      const res = await fetch(`/api/integrations/custom/${encodeURIComponent(conn.id)}/execute`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          workspaceId,
          approvalGranted: execApprovalChecked,
          bodyPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setExecResult({
          connectionId: conn.id,
          ok: false,
          preview: data?.error || 'Execution blocked or failed.',
        });
        onNotify('warning', data?.error || 'Execution did not succeed.');
      } else {
        setExecResult({
          connectionId: conn.id,
          ok: true,
          httpStatus: data.httpStatus,
          durationMs: data.durationMs,
          preview: data.responsePreview || '',
        });
        onNotify('success', `Executed "${conn.name}" (HTTP ${data.httpStatus}, ${data.durationMs}ms).`);
        setExecPanelId(null);
        setExecApprovalChecked(false);
        setExecBodyJson('');
      }
      await loadOverview();
    } catch {
      onNotify('warning', 'Network error while executing custom API.');
    } finally {
      setBusyConnId(null);
    }
  };

  const handleDisconnectConnection = async (conn: CustomApiConnectionView) => {
    setBusyConnId(conn.id);
    try {
      const headers = await resolveHeaders(true);
      const res = await fetch(`/api/integrations/custom/${encodeURIComponent(conn.id)}/disconnect`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('warning', data?.error || 'Could not disconnect integration.');
        return;
      }
      onNotify('info', `Disconnected "${conn.name}" and wiped stored credentials.`);
      await loadOverview();
    } catch {
      onNotify('warning', 'Server unreachable while disconnecting.');
    } finally {
      setBusyConnId(null);
    }
  };

  const handleReconnectConnection = async (conn: CustomApiConnectionView) => {
    setBusyConnId(conn.id);
    try {
      const headers = await resolveHeaders(true);
      const res = await fetch(`/api/integrations/custom/${encodeURIComponent(conn.id)}/reconnect`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ workspaceId, secretValue: reconnectSecret.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('warning', data?.error || 'Could not reconnect integration.');
        return;
      }
      setReconnectId(null);
      setReconnectSecret('');
      onNotify('success', `Credentials rotated for "${conn.name}". Click Verify to test connectivity.`);
      await loadOverview();
    } catch {
      onNotify('warning', 'Server unreachable while reconnecting.');
    } finally {
      setBusyConnId(null);
    }
  };

  const handleDeleteConnection = async (conn: CustomApiConnectionView) => {
    setBusyConnId(conn.id);
    try {
      const headers = await resolveHeaders(true);
      const res = await fetch(
        `/api/integrations/custom/${encodeURIComponent(conn.id)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onNotify('warning', data?.error || 'Could not delete integration.');
        return;
      }
      setConfirmDeleteId(null);
      onNotify('info', `Deleted "${conn.name}".`);
      await loadOverview();
    } catch {
      onNotify('warning', 'Server unreachable while deleting.');
    } finally {
      setBusyConnId(null);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hookName.trim().length < 2) {
      setHookError('Enter a webhook name (at least 2 characters).');
      return;
    }
    setCreatingHook(true);
    setHookError('');
    try {
      const headers = await resolveHeaders(true);
      if (!headers.Authorization) {
        setHookError('Sign in to create signed inbound webhooks.');
        return;
      }
      const res = await fetch('/api/integrations/webhooks', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          workspaceId,
          actorRole,
          createdBy: actorName,
          name: hookName.trim(),
          eventType: hookEvent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHookError(data?.error || 'Could not create webhook.');
        return;
      }
      setWebhooks(Array.isArray(data.webhooks) ? data.webhooks : []);
      setHookName('');
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setRevealedSecret({
        name: data.webhook.name,
        secret: data.secret,
        endpoint: `${origin}${data.webhook.endpointPath}`,
      });
      onNotify('success', `Webhook "${data.webhook.name}" created. Copy its secret now.`);
    } catch {
      setHookError('Server unreachable while creating webhook.');
    } finally {
      setCreatingHook(false);
    }
  };

  const handleDeleteWebhook = async (hookId: string) => {
    setHookError('');
    try {
      const headers = await resolveHeaders(false);
      if (!headers.Authorization) {
        setHookError('Sign in to delete webhooks.');
        return;
      }
      const res = await fetch(
        `/api/integrations/webhooks/${encodeURIComponent(hookId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHookError(data?.error || 'Could not delete webhook.');
        return;
      }
      setWebhooks(Array.isArray(data.webhooks) ? data.webhooks : []);
      onNotify('info', 'Webhook deleted.');
    } catch {
      setHookError('Server unreachable while deleting webhook.');
    }
  };

  const tabItems: { id: TabKey; label: string }[] = [
    { id: 'catalog', label: 'Overview & Catalog' },
    { id: 'custom-apis', label: 'Custom API Builder' },
    { id: 'webhooks', label: 'Webhooks' },
    { id: 'logs', label: 'Activity & Logs' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations Center"
        description="Connect external HTTPS APIs, manage signed inbound webhooks, review honest provider credential status, and inspect redacted execution activity across your workspace."
        actions={
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              if (activeTab === 'logs') void loadLogs();
            }}
            className={secondaryButtonClass()}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        }
      />

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Integrations Center sections"
        className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full"
      >
        {tabItems.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadError && (
        <ErrorState title="Unable to load integrations" message={loadError} onRetry={() => void loadOverview()} />
      )}

      {/* TAB 1: Overview & Catalog */}
      {activeTab === 'catalog' && !loadError && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Connected"
              value={statusCounts.connected}
              subtext="Live server-verified"
              tone="emerald"
            />
            <StatTile
              label="Partial Setup"
              value={statusCounts.partial}
              subtext="Requires persistence or keys"
              tone="amber"
            />
            <StatTile
              label="Disconnected"
              value={statusCounts.disconnected}
              subtext="Available to configure"
            />
            <StatTile
              label="Needs Credentials"
              value={statusCounts.requiresCredentials}
              subtext="External OAuth or API keys"
            />
          </div>

          <NoticeStrip
            tone="info"
            title="Zero Simulated Connections"
            message="Every status below reflects real server configuration. External OAuth providers requiring third-party developer apps or paid plans remain honestly flagged until authorized."
          />

          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search integrations, categories, or capabilities…"
                aria-label="Search integrations"
                className={`${inputClass()} pl-9 min-h-[42px]`}
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | IntegrationCenterCategory)}
              aria-label="Filter by category"
              className={`${inputClass()} sm:w-52 min-h-[42px]`}
            >
              <option value="all">All 11 categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | CatalogConnectionStatus)}
              aria-label="Filter by status"
              className={`${inputClass()} sm:w-48 min-h-[42px]`}
            >
              <option value="all">All statuses</option>
              <option value="connected">Connected</option>
              <option value="partial">Partial setup</option>
              <option value="disconnected">Disconnected</option>
              <option value="requires_credentials">Needs credentials</option>
            </select>
          </div>

          {loading ? (
            <LoadingState label="Checking live integration statuses…" />
          ) : filteredCatalog.length === 0 ? (
            <EmptyState
              title="No matching integrations"
              description="Try clearing your search or selecting a different category or connection status."
              actionLabel="Reset filters"
              onAction={() => {
                setSearchQuery('');
                setCategoryFilter('all');
                setStatusFilter('all');
              }}
            />
          ) : (
            <div className={`${cardClass()} divide-y divide-slate-200 dark:divide-[#1E2942] overflow-hidden`}>
              {filteredCatalog.map((item) => (
                <div
                  key={item.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-[#131C33]/50 transition-colors"
                >
                  <div className="min-w-0 space-y-2 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </h3>
                      <span className={`text-xs font-semibold ${catalogStatusTone(item.status)}`}>
                        {catalogStatusText(item.status)}
                      </span>
                    </div>
                    <MetaLine
                      items={[
                        item.category,
                        item.authKind.replace('_', ' '),
                        item.externalAccountRequired ? 'External account required' : 'Built-in / Workspace',
                        item.aiToolEnabled ? 'AI Manager ready' : 'Not enabled for AI Manager',
                        item.requiresApprovalForWrite ? 'Approval required for writes' : null,
                      ]}
                    />
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                      {item.summary}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Capabilities: {item.capabilities.join(' · ')}
                    </p>
                    {item.setupNote && (
                      <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
                        Setup: {item.setupNote}
                      </p>
                    )}
                    {item.paidPlanNote && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Plan note: {item.paidPlanNote}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.id === 'webhooks-inbound' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('webhooks')}
                        className={secondaryButtonClass()}
                      >
                        Manage Webhooks
                      </button>
                    )}
                    {(item.id === 'custom-api-builder' ||
                      item.id === 'pm-jira-linear' ||
                      item.id === 'comm-slack-discord' ||
                      item.id === 'dev-github') && (
                      <button
                        type="button"
                        onClick={() => {
                          setApiCategory(item.category);
                          setActiveTab('custom-apis');
                        }}
                        className={secondaryButtonClass()}
                      >
                        Configure Custom API
                      </button>
                    )}
                    {(item.id === 'dev-gemini-ai' || item.id === 'dev-byok-vault') && (
                      <button
                        type="button"
                        onClick={() => onNavigate('settings')}
                        className={secondaryButtonClass()}
                      >
                        Open Settings
                      </button>
                    )}
                    {item.id === 'custom-api-builder' && customConnections.some((c) => c.status === 'connected') && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('logs')}
                        className={secondaryButtonClass()}
                      >
                        View Logs
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Custom API Builder */}
      {activeTab === 'custom-apis' && !loadError && (
        <div className="space-y-6">
          {!isAuthenticated && (
            <NoticeStrip
              tone="info"
              title="Sign in required for Custom API credentials"
              message="Custom HTTPS API connections store encrypted tokens and enforce workspace membership checks. Sign in to create, verify, or execute endpoints."
            />
          )}

          {isAuthenticated && (
            <form onSubmit={handleCreateCustomApi} className={`${cardClass()} p-6 space-y-5`}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200 dark:border-[#1E2942]">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Add Custom HTTPS Endpoint
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Protected by HTTPS-only validation, private-IP/DNS SSRF blocking, rate limiting (20 req/min), and AES-256-GCM secret encryption.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                  <ShieldCheck className="h-4 w-4" />
                  Server-encrypted vault
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5">
                  <label htmlFor="capi-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Connection Name
                  </label>
                  <input
                    id="capi-name"
                    type="text"
                    value={apiName}
                    onChange={(e) => setApiName(e.target.value)}
                    placeholder="e.g. Linear Issues API"
                    className={inputClass()}
                  />
                </div>
                <div className="md:col-span-4">
                  <label htmlFor="capi-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Category
                  </label>
                  <select
                    id="capi-cat"
                    value={apiCategory}
                    onChange={(e) => setApiCategory(e.target.value as IntegrationCenterCategory)}
                    className={inputClass()}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label htmlFor="capi-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    HTTP Method
                  </label>
                  <select
                    id="capi-method"
                    value={apiMethod}
                    onChange={(e) => {
                      const next = e.target.value as HttpMethod;
                      setApiMethod(next);
                      if (next !== 'GET') setApiRequiresApproval(true);
                    }}
                    className={inputClass()}
                  >
                    {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as HttpMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-8">
                  <label htmlFor="capi-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    HTTPS Endpoint URL
                  </label>
                  <input
                    id="capi-url"
                    type="url"
                    value={apiBaseUrl}
                    onChange={(e) => setApiBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1/items"
                    className={`${inputClass()} font-mono`}
                  />
                </div>
                <div className="md:col-span-4">
                  <label htmlFor="capi-auth" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Authentication
                  </label>
                  <select
                    id="capi-auth"
                    value={apiAuthType}
                    onChange={(e) => setApiAuthType(e.target.value as AuthType)}
                    className={inputClass()}
                  >
                    <option value="bearer">Bearer Token</option>
                    <option value="api_key">API Key Header</option>
                    <option value="basic">Basic Auth (user:pass)</option>
                    <option value="none">None (Public HTTPS)</option>
                  </select>
                </div>

                {apiAuthType === 'api_key' && (
                  <div className="md:col-span-4">
                    <label htmlFor="capi-header" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Header Name
                    </label>
                    <input
                      id="capi-header"
                      type="text"
                      value={apiHeaderName}
                      onChange={(e) => setApiHeaderName(e.target.value)}
                      placeholder="X-API-Key"
                      className={`${inputClass()} font-mono`}
                    />
                  </div>
                )}

                {apiAuthType !== 'none' && (
                  <div className={apiAuthType === 'api_key' ? 'md:col-span-8' : 'md:col-span-12'}>
                    <label htmlFor="capi-secret" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Credential / Secret Token (stored encrypted server-side, never returned)
                    </label>
                    <input
                      id="capi-secret"
                      type="password"
                      autoComplete="off"
                      value={apiSecret}
                      onChange={(e) => setApiSecret(e.target.value)}
                      placeholder="Enter token or API key"
                      className={`${inputClass()} font-mono`}
                    />
                  </div>
                )}

                <div className="md:col-span-6">
                  <label htmlFor="capi-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Purpose / Description
                  </label>
                  <input
                    id="capi-desc"
                    type="text"
                    value={apiDescription}
                    onChange={(e) => setApiDescription(e.target.value)}
                    placeholder="Short note on what workflows or agents use this endpoint for"
                    className={inputClass()}
                  />
                </div>
                <div className="md:col-span-6">
                  <label htmlFor="capi-params" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Default Query Params (optional JSON)
                  </label>
                  <input
                    id="capi-params"
                    type="text"
                    value={apiDefaultParams}
                    onChange={(e) => setApiDefaultParams(e.target.value)}
                    placeholder='{"status":"open"}'
                    className={`${inputClass()} font-mono`}
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Granted Permissions (least-privilege)
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {PERMISSION_OPTIONS.map((perm) => (
                    <label
                      key={perm.id}
                      className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={apiPermissions.includes(perm.id)}
                        onChange={() => togglePermission(perm.id)}
                        className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                      />
                      {perm.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-slate-200 dark:border-[#1E2942]">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={apiRequiresApproval}
                    onChange={(e) => setApiRequiresApproval(e.target.checked)}
                    className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  Require explicit human approval before executing this endpoint
                </label>

                <button type="submit" disabled={creatingApi} className={primaryButtonClass()}>
                  {creatingApi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Save Integration
                </button>
              </div>

              {apiFormError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {apiFormError}
                </p>
              )}
            </form>
          )}

          {/* Configured Connections List */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Configured Custom API Connections ({customConnections.length})
            </h3>

            {!isAuthenticated ? (
              <EmptyState
                title="Sign in to view workspace endpoints"
                description="Custom API connections are private to authenticated workspace members."
                actionLabel="Go to Sign In"
                onAction={() => onNavigate('auth')}
              />
            ) : customConnections.length === 0 ? (
              <EmptyState
                title="No custom API endpoints yet"
                description="Add an HTTPS endpoint above to test real connectivity, enforce human approval, and inspect redacted execution logs."
              />
            ) : (
              <div className={`${cardClass()} divide-y divide-slate-200 dark:divide-[#1E2942] overflow-hidden`}>
                {customConnections.map((conn) => {
                  const isBusy = busyConnId === conn.id;
                  const resultForConn = execResult?.connectionId === conn.id ? execResult : null;
                  return (
                    <div key={conn.id} className="p-5 space-y-4">
                      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                        <div className="min-w-0 space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                              {conn.name}
                            </h4>
                            <span className={`text-xs font-semibold ${customStatusTone(conn.status)}`}>
                              {customStatusText(conn.status)}
                            </span>
                          </div>
                          <div className="text-xs font-mono text-slate-600 dark:text-slate-300 break-all">
                            {conn.method} {conn.baseUrl}
                          </div>
                          <MetaLine
                            items={[
                              conn.category,
                              `Auth: ${conn.authType}${conn.secretHint ? ` (${conn.secretHint})` : ''}`,
                              conn.persistenceMode === 'persistent_encrypted'
                                ? 'Encrypted on disk'
                                : 'Encrypted in memory',
                              conn.requiresApproval ? 'Approval required' : 'Direct execute enabled',
                              conn.lastVerifiedAt ? `Verified ${formatTime(conn.lastVerifiedAt)}` : 'Not verified yet',
                            ]}
                          />
                          {conn.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-400">{conn.description}</p>
                          )}
                          {conn.lastError && (
                            <p className="text-xs text-rose-600 dark:text-rose-400">{conn.lastError}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleVerifyConnection(conn)}
                            className={secondaryButtonClass()}
                          >
                            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                            Verify
                          </button>

                          <button
                            type="button"
                            disabled={isBusy || conn.status === 'disconnected'}
                            onClick={() => {
                              setExecPanelId(execPanelId === conn.id ? null : conn.id);
                              setExecApprovalChecked(false);
                              setReconnectId(null);
                            }}
                            className={primaryButtonClass()}
                          >
                            <Play className="h-3.5 w-3.5" />
                            Execute
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setReconnectId(reconnectId === conn.id ? null : conn.id);
                              setReconnectSecret('');
                              setExecPanelId(null);
                            }}
                            className={secondaryButtonClass()}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Reconnect
                          </button>

                          {conn.status !== 'disconnected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDisconnectConnection(conn)}
                              className={secondaryButtonClass()}
                            >
                              <Unplug className="h-3.5 w-3.5" />
                              Disconnect
                            </button>
                          )}

                          {confirmDeleteId === conn.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteConnection(conn)}
                                className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-3 min-h-[40px] text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                              >
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className={secondaryButtonClass()}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Delete ${conn.name}`}
                              onClick={() => setConfirmDeleteId(conn.id)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inline Execute Panel */}
                      {execPanelId === conn.id && (
                        <div className="rounded-lg border border-slate-200 dark:border-[#24324E] bg-slate-50 dark:bg-[#090E1C] p-4 space-y-3">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Execute {conn.method} request
                          </div>
                          {conn.method !== 'GET' && conn.method !== 'DELETE' && (
                            <textarea
                              rows={3}
                              value={execBodyJson}
                              onChange={(e) => setExecBodyJson(e.target.value)}
                              placeholder='{"message":"Optional JSON request body"}'
                              className={`${inputClass()} font-mono text-xs`}
                            />
                          )}
                          {conn.requiresApproval && (
                            <label className="inline-flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={execApprovalChecked}
                                onChange={(e) => setExecApprovalChecked(e.target.checked)}
                                className="rounded border-amber-400 text-violet-600 focus:ring-violet-500"
                              />
                              I explicitly approve sending this request to {new URL(conn.baseUrl).hostname}.
                            </label>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleExecuteConnection(conn)}
                              className={primaryButtonClass()}
                            >
                              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                              Run Request
                            </button>
                            <button
                              type="button"
                              onClick={() => setExecPanelId(null)}
                              className={secondaryButtonClass()}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Inline Reconnect / Rotate Credential Panel */}
                      {reconnectId === conn.id && (
                        <div className="rounded-lg border border-slate-200 dark:border-[#24324E] bg-slate-50 dark:bg-[#090E1C] p-4 space-y-3">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Rotate credentials and reconnect
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2.5">
                            <input
                              type="password"
                              autoComplete="off"
                              value={reconnectSecret}
                              onChange={(e) => setReconnectSecret(e.target.value)}
                              placeholder="Enter new credential token"
                              className={`${inputClass()} font-mono flex-1`}
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReconnectConnection(conn)}
                              className={primaryButtonClass()}
                            >
                              Save New Token
                            </button>
                            <button
                              type="button"
                              onClick={() => setReconnectId(null)}
                              className={secondaryButtonClass()}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Redacted Response Preview */}
                      {resultForConn && (
                        <div
                          className={`rounded-lg border p-3.5 space-y-1.5 text-xs ${
                            resultForConn.ok
                              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-950 dark:text-emerald-200'
                              : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 text-rose-950 dark:text-rose-200'
                          }`}
                        >
                          <div className="font-semibold tabular-nums">
                            {resultForConn.ok
                              ? `Succeeded · HTTP ${resultForConn.httpStatus} · ${resultForConn.durationMs}ms`
                              : 'Request blocked or failed'}
                          </div>
                          {resultForConn.preview && (
                            <pre className="font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all max-h-48">
                              {resultForConn.preview}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Webhooks */}
      {activeTab === 'webhooks' && !loadError && (
        <div className={`${cardClass()} p-6 space-y-5`}>
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-violet-600/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Webhook className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Inbound Webhooks (Signed Workflow Triggers)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Create token-verified endpoints that dispatch real events to matching Active workflows in this workspace. Secrets are stored strictly as SHA-256 hashes and every delivery is logged in Activity & Logs.
              </p>
            </div>
          </div>

          {revealedSecret && (
            <NoticeStrip
              tone="warning"
              title={`Save Secret for "${revealedSecret.name}" (Shown Once)`}
              message="Copy this endpoint and token now. The plaintext token is never saved on the server."
            />
          )}

          {revealedSecret && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 space-y-2.5 text-xs font-mono">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-slate-800 dark:text-slate-200">{revealedSecret.endpoint}</span>
                <button
                  type="button"
                  onClick={() => void copyText('wh-endpoint', revealedSecret.endpoint)}
                  className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 shrink-0 cursor-pointer"
                >
                  {copiedKey === 'wh-endpoint' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy URL
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-slate-800 dark:text-slate-200">{revealedSecret.secret}</span>
                <button
                  type="button"
                  onClick={() => void copyText('wh-secret', revealedSecret.secret)}
                  className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 shrink-0 cursor-pointer"
                >
                  {copiedKey === 'wh-secret' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy Secret
                </button>
              </div>
              <p className="font-sans text-[11px] text-amber-900 dark:text-amber-200">
                Send POST requests with header <code className="font-mono">X-Taskverse-Webhook-Token: &lt;secret&gt;</code> and a JSON body.
              </p>
              <button
                type="button"
                onClick={() => setRevealedSecret(null)}
                className="font-sans text-[11px] font-semibold underline text-amber-800 dark:text-amber-300 cursor-pointer"
              >
                I have saved this secret
              </button>
            </div>
          )}

          <form onSubmit={handleCreateWebhook} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="text"
              value={hookName}
              onChange={(e) => setHookName(e.target.value)}
              placeholder="Webhook name (e.g. CRM New Lead)"
              className={`${inputClass()} sm:col-span-5 min-h-[42px]`}
            />
            <select
              value={hookEvent}
              onChange={(e) => setHookEvent(e.target.value as TriggerEventType)}
              aria-label="Webhook event type"
              className={`${inputClass()} sm:col-span-4 min-h-[42px]`}
            >
              {WEBHOOK_EVENTS.map((ev) => (
                <option key={ev.value} value={ev.value}>
                  {ev.label}
                </option>
              ))}
            </select>
            <button type="submit" disabled={creatingHook} className={`${primaryButtonClass()} sm:col-span-3`}>
              {creatingHook ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Create Webhook
            </button>
          </form>

          {hookError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {hookError}
            </p>
          )}

          {webhooks.length === 0 ? (
            <EmptyState
              title="No inbound webhooks configured"
              description="Create a signed webhook endpoint above to trigger active workspace workflows from external services."
            />
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942] rounded-xl border border-slate-200 dark:border-[#1E2942] overflow-hidden">
              {webhooks.map((hook) => (
                <div
                  key={hook.id}
                  className="px-4 py-4 flex items-start justify-between gap-3 bg-slate-50/40 dark:bg-[#090E1C]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link2 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{hook.name}</span>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{hook.eventType}</span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                      POST {hook.endpointPath} · token {hook.tokenHint}
                    </div>
                    <MetaLine
                      items={[
                        `Triggered ${hook.triggerCount}×`,
                        hook.lastTriggeredAt ? `Last ${formatShortDate(hook.lastTriggeredAt)}` : 'Never triggered',
                        `Created by ${hook.createdBy}`,
                      ]}
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const origin = typeof window !== 'undefined' ? window.location.origin : '';
                        void copyText(hook.id, `${origin}${hook.endpointPath}`);
                      }}
                      className={secondaryButtonClass()}
                    >
                      {copiedKey === hook.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy URL
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteWebhook(hook.id)}
                      aria-label={`Delete webhook ${hook.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Activity & Logs */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          {!isAuthenticated ? (
            <EmptyState
              title="Sign in to view integration activity logs"
              description="Execution and webhook logs are scoped to verified workspace members and automatically redacted for secrets."
              actionLabel="Go to Sign In"
              onAction={() => onNavigate('auth')}
            />
          ) : logsLoading ? (
            <LoadingState label="Loading redacted activity logs…" />
          ) : logsError ? (
            <ErrorState title="Could not load logs" message={logsError} onRetry={() => void loadLogs()} />
          ) : logs.length === 0 ? (
            <EmptyState
              title="No integration activity recorded yet"
              description="Configure a Custom API, verify an endpoint, or trigger a signed inbound webhook to see redacted events here."
              actionLabel="Open Custom API Builder"
              onAction={() => setActiveTab('custom-apis')}
            />
          ) : (
            <div className={`${cardClass()} overflow-x-auto`}>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] text-slate-500 dark:text-slate-400 font-medium">
                    <th className="py-3 px-4">Time</th>
                    <th className="py-3 px-4">Integration</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">HTTP</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                    <th className="py-3 px-4">Summary</th>
                    <th className="py-3 px-4">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/60 dark:hover:bg-[#131C33]/40">
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatTime(entry.createdAt)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {entry.integrationName}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td
                        className={`py-3 px-4 font-semibold whitespace-nowrap ${
                          entry.status === 'success'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : entry.status === 'blocked'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {entry.status === 'success' ? 'Success' : entry.status === 'blocked' ? 'Blocked' : 'Error'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {entry.httpStatus ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {entry.durationMs !== undefined ? `${entry.durationMs}ms` : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-md break-words">
                        {entry.summary}
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {entry.actorName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
