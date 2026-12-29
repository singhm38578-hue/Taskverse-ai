import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Loader2, Plug, Plus, Trash2, Webhook } from 'lucide-react';
import { TriggerEventType, WorkspaceRole } from '../types';
import { NoticeStrip, cardClass, formatShortDate, inputClass, primaryButtonClass, secondaryButtonClass } from './ui';
import { copyTextToClipboard } from '../lib/clipboard';

interface IntegrationStatusItem {
  id: string;
  name: string;
  category: string;
  status: 'connected' | 'partial' | 'unconfigured';
  configured: boolean;
  summary: string;
  capabilities: string[];
  setupNote?: string;
}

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

const WEBHOOK_EVENTS: { value: TriggerEventType; label: string }[] = [
  { value: 'workspace_event', label: 'Workspace event' },
  { value: 'task_created', label: 'Task created' },
  { value: 'task_status_changed', label: 'Task status changed' },
  { value: 'project_created', label: 'Project created' },
  { value: 'agent_task_completed', label: 'AI agent task completed' },
  { value: 'human_approval_received', label: 'Human approval received' },
];

export function IntegrationsPanel({
  workspaceId,
  actorName,
  actorRole,
  getAuthHeaders,
  onNotify,
}: {
  workspaceId: string;
  actorName: string;
  actorRole: WorkspaceRole;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onNotify: (type: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const [integrations, setIntegrations] = useState<IntegrationStatusItem[]>([]);
  const [webhooks, setWebhooks] = useState<PublicWebhookView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [newName, setNewName] = useState('');
  const [newEvent, setNewEvent] = useState<TriggerEventType>('workspace_event');
  const [creating, setCreating] = useState(false);
  const [hookError, setHookError] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<{ name: string; secret: string; endpoint: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const authHeaders = getAuthHeaders ? await getAuthHeaders() : {};
      const [statusRes, hooksRes] = await Promise.all([
        fetch('/api/integrations/status', { headers: authHeaders }),
        authHeaders.Authorization
          ? fetch(`/api/integrations/webhooks?workspaceId=${encodeURIComponent(workspaceId)}`, {
              headers: authHeaders,
            })
          : Promise.resolve(null),
      ]);
      if (statusRes.ok) {
        const sData = await statusRes.json();
        setIntegrations(Array.isArray(sData.integrations) ? sData.integrations : []);
      }
      if (hooksRes && hooksRes.ok) {
        const hData = await hooksRes.json();
        setWebhooks(Array.isArray(hData.webhooks) ? hData.webhooks : []);
      } else if (!hooksRes) {
        setWebhooks([]);
      }
    } catch {
      setLoadError('Could not load integration status from server.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, getAuthHeaders]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const copyValue = async (key: string, value: string) => {
    const res = await copyTextToClipboard(value);
    if (res.ok) {
      setCopiedKey(key);
      onNotify('success', 'Copied successfully.');
      setTimeout(() => setCopiedKey(null), 2000);
    } else {
      onNotify('warning', res.error || 'Clipboard copy blocked by browser — select and copy manually.');
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2) {
      setHookError('Enter a webhook name (at least 2 characters).');
      return;
    }
    setCreating(true);
    setHookError('');
    try {
      const authHeaders = getAuthHeaders ? await getAuthHeaders() : {};
      if (!authHeaders.Authorization) {
        setHookError('Sign in to create signed inbound webhooks.');
        return;
      }
      const res = await fetch('/api/integrations/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          workspaceId,
          actorRole,
          createdBy: actorName,
          name: newName.trim(),
          eventType: newEvent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHookError(data?.error || 'Could not create webhook.');
        return;
      }
      setWebhooks(Array.isArray(data.webhooks) ? data.webhooks : []);
      setNewName('');
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setRevealedSecret({
        name: data.webhook.name,
        secret: data.secret,
        endpoint: `${origin}${data.webhook.endpointPath}`,
      });
      onNotify('success', `Inbound webhook "${data.webhook.name}" created. Copy its secret now.`);
    } catch {
      setHookError('Server unreachable while creating webhook.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteWebhook = async (hookId: string) => {
    setHookError('');
    try {
      const authHeaders = getAuthHeaders ? await getAuthHeaders() : {};
      if (!authHeaders.Authorization) {
        setHookError('Sign in to delete webhooks.');
        return;
      }
      const res = await fetch(
        `/api/integrations/webhooks/${encodeURIComponent(hookId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers: authHeaders }
      );
      const data = await res.json();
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

  return (
    <div className="space-y-6 max-w-3xl">
      <section className={`${cardClass()} p-6 space-y-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Plug className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Integrations & Connector Status
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live server-side check of active integrations versus unconfigured external connectors.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void loadData()} className={secondaryButtonClass()}>
            Refresh
          </button>
        </div>

        {loadError && <p className="text-xs text-rose-600 dark:text-rose-400">{loadError}</p>}

        {loading ? (
          <div className="text-xs text-slate-500 dark:text-slate-400 py-2">Checking integrations…</div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942] rounded-xl border border-slate-200 dark:border-[#1E2942] overflow-hidden">
            {integrations.map((item) => (
              <div key={item.id} className="px-4 py-3.5 bg-slate-50/40 dark:bg-[#090E1C] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.name}
                    <span className="ml-2 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {item.category}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      item.status === 'connected'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : item.status === 'partial'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.status === 'connected'
                      ? 'Connected'
                      : item.status === 'partial'
                      ? 'Partial / Setup Needed'
                      : 'Not Configured'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.summary}</p>
                {item.setupNote && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">{item.setupNote}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={`${cardClass()} p-6 space-y-4`}>
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-lg bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Webhook className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Inbound Webhooks (Signed Workflow Triggers)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Create token-verified endpoints that dispatch real events to matching Active workflows in this workspace. Secrets are stored strictly as SHA-256 hashes.
            </p>
          </div>
        </div>

        {revealedSecret && (
          <NoticeStrip
            tone="warning"
            title={`Save Secret for "${revealedSecret.name}" (Shown Once)`}
            message="Copy this endpoint and token now. The plaintext secret is never saved on the server."
          />
        )}

        {revealedSecret && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-slate-800 dark:text-slate-200">{revealedSecret.endpoint}</span>
              <button
                type="button"
                onClick={() => void copyValue('endpoint', revealedSecret.endpoint)}
                className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 shrink-0 cursor-pointer"
              >
                {copiedKey === 'endpoint' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                URL
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-slate-800 dark:text-slate-200">{revealedSecret.secret}</span>
              <button
                type="button"
                onClick={() => void copyValue('secret', revealedSecret.secret)}
                className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 shrink-0 cursor-pointer"
              >
                {copiedKey === 'secret' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Secret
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

        <form onSubmit={handleCreateWebhook} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Webhook name (e.g. CRM New Lead)"
            className={`${inputClass()} sm:col-span-5`}
          />
          <select
            value={newEvent}
            onChange={(e) => setNewEvent(e.target.value as TriggerEventType)}
            className={`${inputClass()} sm:col-span-4`}
            aria-label="Webhook event type"
          >
            {WEBHOOK_EVENTS.map((ev) => (
              <option key={ev.value} value={ev.value}>{ev.label}</option>
            ))}
          </select>
          <button type="submit" disabled={creating} className={`${primaryButtonClass()} sm:col-span-3`}>
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Create
          </button>
        </form>

        {hookError && <p className="text-xs text-rose-600 dark:text-rose-400">{hookError}</p>}

        {webhooks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#23314F] px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
            No inbound webhooks configured for this workspace yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942] rounded-xl border border-slate-200 dark:border-[#1E2942] overflow-hidden">
            {webhooks.map((hook) => (
              <div key={hook.id} className="px-4 py-3 flex items-start justify-between gap-3 bg-slate-50/40 dark:bg-[#090E1C]">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link2 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{hook.name}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{hook.eventType}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    POST {hook.endpointPath} · token {hook.tokenHint}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Triggered {hook.triggerCount}× {hook.lastTriggeredAt ? `· last ${formatShortDate(hook.lastTriggeredAt)}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteWebhook(hook.id)}
                  aria-label={`Delete webhook ${hook.name}`}
                  className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer pt-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
