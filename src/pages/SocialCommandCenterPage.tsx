import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  History,
  Link2,
  List,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { copyTextToClipboard } from '../lib/clipboard';
import { CopyPromptButton } from '../components/CopyPromptButton';
import { SocialConnectUrlCard } from '../components/SocialConnectUrlCard';
import { SocialCalendarView } from '../components/SocialCalendarView';
import {
  COMMON_TIMEZONES,
  SOCIAL_MANUAL_COMPOSE_URLS,
  formatPostExportText,
  formatScheduledInTimezone,
  getBrowserTimezone,
  zonedDateTimeToIso,
} from '../lib/socialProfileParser';
import type {
  AIAgent,
  PageRoute,
  SocialCommandCenterSnapshot,
  SocialPlatformId,
  SocialPlatformInfo,
  SocialPostItem,
  SocialPostStatus,
  WorkspaceRole,
} from '../types';
import {
  EmptyState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatShortDate,
  formatTimeAgo,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

type SocialTab = 'overview' | 'accounts' | 'studio' | 'calendar' | 'automations' | 'analytics';

interface GeneratedDraftItem {
  platform: SocialPlatformId;
  title: string;
  content: string;
  hashtags: string[];
  suggestedDay?: string;
  creativeBrief?: string;
  sourceAgentRole: string;
  contentType: 'post' | 'caption' | 'thread' | 'video_metadata' | 'pin' | 'adapted';
}

const TABS: { id: SocialTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Command Center', icon: Sparkles },
  { id: 'accounts', label: 'Accounts', icon: Link2 },
  { id: 'studio', label: 'AI Studio', icon: Bot },
  { id: 'calendar', label: 'Calendar & Queue', icon: Calendar },
  { id: 'automations', label: 'Automations', icon: Clock },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

const STATUS_STYLE: Record<SocialPostStatus, string> = {
  draft: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
  pending_approval: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/60',
  scheduled: 'bg-blue-500/10 text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-700/60',
  paused: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700',
  publishing: 'bg-violet-500/10 text-violet-800 dark:text-violet-300 border-violet-300 dark:border-violet-700/60',
  published: 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/60',
  failed: 'bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700/60',
  cancelled: 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700',
};

const PLATFORM_LABEL: Record<SocialPlatformId, string> = {
  instagram: 'Instagram',
  facebook_pages: 'Facebook Pages',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  pinterest: 'Pinterest',
  x: 'X (Twitter)',
};

export function SocialCommandCenterPage({
  workspaceId,
  actorRole,
  isAuthenticated = true,
  getAuthHeaders,
  agents,
  onCreateAgent,
  onNavigate,
  onNotify,
}: {
  workspaceId: string;
  actorRole: WorkspaceRole;
  isAuthenticated?: boolean;
  getAuthHeaders: () => Promise<Record<string, string>>;
  agents: AIAgent[];
  onCreateAgent: (data: {
    name: string;
    role: string;
    department: string;
    description: string;
    instructions: string;
    capabilities: string[];
    dailyTaskLimit: number;
    monthlyCreditCap: number;
    requiresApprovalForExternal: boolean;
  }) => void;
  onNavigate: (route: PageRoute) => void;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}) {
  const notify = useCallback(
    (msg: string, tone: 'success' | 'warning' | 'info' = 'info') => onNotify(tone, msg),
    [onNotify]
  );
  const [tab, setTab] = useState<SocialTab>('overview');
  const [snapshot, setSnapshot] = useState<SocialCommandCenterSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);
  const [connectingPlatform, setConnectingPlatform] = useState<SocialPlatformId | null>(null);
  const [oauthSetupModal, setOauthSetupModal] = useState<SocialPlatformInfo | null>(null);

  const [studioMode, setStudioMode] = useState<'single_post' | 'adapt_post' | 'content_calendar' | 'video_metadata'>('single_post');
  const [studioPlatforms, setStudioPlatforms] = useState<SocialPlatformId[]>(['linkedin', 'x', 'instagram']);
  const [studioRoleId, setStudioRoleId] = useState('social-caption-writer');
  const [studioTopic, setStudioTopic] = useState('');
  const [studioTone, setStudioTone] = useState('Clear, confident, practical');
  const [studioAudience, setStudioAudience] = useState('Founders, teams, and operators');
  const [studioDays, setStudioDays] = useState(7);
  const [generatedDrafts, setGeneratedDrafts] = useState<GeneratedDraftItem[]>([]);
  const [draftMediaUrls, setDraftMediaUrls] = useState<Record<number, string>>({});
  const [draftScheduleTimes, setDraftScheduleTimes] = useState<Record<number, string>>({});

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualPlatforms, setManualPlatforms] = useState<SocialPlatformId[]>(['linkedin']);
  const [manualTitle, setManualTitle] = useState('');
  const [manualContent, setManualContent] = useState('');
  const [manualHashtags, setManualHashtags] = useState('');
  const [manualMediaUrl, setManualMediaUrl] = useState('');
  const [scheduleTimezone, setScheduleTimezone] = useState<string>(() => getBrowserTimezone());
  const [manualScheduleDate, setManualScheduleDate] = useState('');
  const [manualScheduleTime, setManualScheduleTime] = useState('10:00');
  const [manualAccountId, setManualAccountId] = useState('');

  const [calendarView, setCalendarView] = useState<'list' | 'calendar'>('list');
  const [statusFilter, setStatusFilter] = useState<'all' | SocialPostStatus>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatformId>('all');

  const [confirmDisconnect, setConfirmDisconnect] = useState<{ id: string; name: string } | null>(null);
  const [previewPublishPost, setPreviewPublishPost] = useState<SocialPostItem | null>(null);
  const [editingPost, setEditingPost] = useState<SocialPostItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editHashtags, setEditHashtags] = useState('');
  const [editMediaUrl, setEditMediaUrl] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('10:00');
  const [editTimezone, setEditTimezone] = useState<string>(() => getBrowserTimezone());

  const [recName, setRecName] = useState('');
  const [recTopic, setRecTopic] = useState('');
  const [recTemplate, setRecTemplate] = useState('');
  const [recHashtags, setRecHashtags] = useState('');
  const [recFrequency, setRecFrequency] = useState<'daily' | 'weekly' | 'biweekly' | 'monthly'>('weekly');
  const [recTimeUtc, setRecTimeUtc] = useState('09:00');
  const [recPlatforms, setRecPlatforms] = useState<SocialPlatformId[]>(['linkedin']);

  const canManage = actorRole === 'Owner' || actorRole === 'Admin' || actorRole === 'Manager';
  const canEdit = actorRole !== 'Guest' && actorRole !== 'Viewer';

  const stopOAuthPoll = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const loadState = useCallback(async () => {
    if (!isAuthenticated) {
      setSnapshot(null);
      setLoadError('Sign in to access your Social Media Command Center workspace.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/social/state?workspaceId=${encodeURIComponent(workspaceId)}`, {
        headers,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed to load social center (HTTP ${res.status})`);
      setSnapshot(data as SocialCommandCenterSnapshot);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load Social Media Command Center.');
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, isAuthenticated, workspaceId]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'SOCIAL_OAUTH_SUCCESS') {
        stopOAuthPoll();
        popupRef.current = null;
        setConnectingPlatform(null);
        notify(`${PLATFORM_LABEL[event.data.platform as SocialPlatformId] || 'Social account'} connected via official OAuth.`, 'success');
        void loadState();
      } else if (event.data?.type === 'SOCIAL_OAUTH_ERROR') {
        stopOAuthPoll();
        popupRef.current = null;
        setConnectingPlatform(null);
        notify(event.data?.error || 'Social OAuth connection failed.', 'warning');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopOAuthPoll();
    };
  }, [loadState, onNotify, stopOAuthPoll]);

  const handleConnectPlatform = async (platformInfo: SocialPlatformInfo) => {
    if (!canManage) {
      notify('Only Owner, Admin, or Manager can connect social accounts.', 'warning');
      return;
    }
    if (!platformInfo.configured) {
      setOauthSetupModal(platformInfo);
      return;
    }
    setConnectingPlatform(platformInfo.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/social/oauth/url?workspaceId=${encodeURIComponent(workspaceId)}&platform=${encodeURIComponent(platformInfo.id)}`,
        { headers, credentials: 'include' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        setConnectingPlatform(null);
        if (data?.configured === false) {
          setOauthSetupModal(platformInfo);
        }
        notify(data?.error || 'Unable to start OAuth authorization.', 'warning');
        return;
      }
      const popup = window.open(data.url, 'taskverse_social_oauth', 'width=600,height=720');
      if (!popup) {
        setConnectingPlatform(null);
        notify('Popup was blocked. Please allow popups for this site to connect via OAuth.', 'warning');
        return;
      }
      popupRef.current = popup;
      stopOAuthPoll();
      pollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopOAuthPoll();
        popupRef.current = null;
        setConnectingPlatform(null);
        void loadState();
      }, 600);
    } catch (err) {
      setConnectingPlatform(null);
      notify(err instanceof Error ? err.message : 'OAuth error', 'warning');
    }
  };

  const handleDisconnect = async (accountId: string, name: string) => {
    setBusyKey(`disc:${accountId}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/social/accounts/${encodeURIComponent(accountId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers, credentials: 'include' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to disconnect account.');
      notify(`Disconnected "${name}" and removed encrypted tokens.`, 'info');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Disconnect failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRefreshToken = async (accountId: string) => {
    setBusyKey(`ref:${accountId}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/social/accounts/${encodeURIComponent(accountId)}/refresh`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Token refresh failed.');
      notify('OAuth access token refreshed.', 'success');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Token refresh failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    const res = await copyTextToClipboard(text);
    if (res.ok) {
      notify(`Copied successfully (${label}).`, 'success');
    } else {
      notify(res.error || 'Copy failed — please select and copy manually.', 'warning');
    }
  };

  const handleProvisionSocialTeam = () => {
    if (!snapshot) return;
    const existingRoles = new Set(agents.map((a) => a.role.toLowerCase()));
    let added = 0;
    for (const def of snapshot.aiRoles) {
      if (existingRoles.has(def.role.toLowerCase())) continue;
      onCreateAgent({
        name: def.name,
        role: def.role,
        department: def.department,
        description: def.specialty,
        instructions: def.instructions,
        capabilities: def.capabilities,
        dailyTaskLimit: 25,
        monthlyCreditCap: 350,
        requiresApprovalForExternal: true,
      });
      added += 1;
    }
    if (added === 0) {
      notify('All 7 Social Media AI roles already exist in your workspace agents.', 'info');
    } else {
      notify(`Added ${added} Social Media AI role(s) to My AI Agents with approval required for publishing.`, 'success');
    }
  };

  const handleGenerateContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studioTopic.trim() || studioPlatforms.length === 0) {
      notify('Enter a topic or source post and select at least one platform.', 'warning');
      return;
    }
    setBusyKey('ai-gen');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/social/ai/generate', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          mode: studioMode,
          topicOrSource: studioTopic.trim(),
          tone: studioTone.trim(),
          audience: studioAudience.trim(),
          platforms: studioPlatforms,
          daysCount: studioDays,
          selectedRoleId: studioRoleId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'AI generation failed.');
      setGeneratedDrafts(Array.isArray(data?.items) ? data.items : []);
      setDraftMediaUrls({});
      setDraftScheduleTimes({});
      notify(`Generated ${data.items?.length || 0} platform-specific draft(s) via ${data.usedRole}.`, 'success');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'AI generation failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveGeneratedDraft = async (idx: number, draft: GeneratedDraftItem) => {
    setBusyKey(`save-draft:${idx}`);
    try {
      const matchingAccount = snapshot?.accounts.find((a) => a.platform === draft.platform && a.status === 'connected');
      const headers = await getAuthHeaders();
      const res = await fetch('/api/social/posts', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          platform: draft.platform,
          accountId: matchingAccount?.id,
          title: draft.title,
          content: draft.content,
          hashtags: draft.hashtags,
          mediaUrl: draftMediaUrls[idx]?.trim() || undefined,
          sourceAgentRole: draft.sourceAgentRole,
          contentType: draft.contentType,
          requiresApproval: true,
          scheduledAt: draftScheduleTimes[idx] ? new Date(draftScheduleTimes[idx]).toISOString() : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to save draft.');
      notify(`Saved ${PLATFORM_LABEL[draft.platform]} post to approval queue.`, 'success');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save draft failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateManualPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualContent.trim()) {
      notify('Post content is required.', 'warning');
      return;
    }
    if (manualPlatforms.length === 0) {
      notify('Select at least one target platform.', 'warning');
      return;
    }
    let scheduledAtIso: string | undefined;
    if (manualScheduleDate) {
      const converted = zonedDateTimeToIso(manualScheduleDate, manualScheduleTime || '10:00', scheduleTimezone);
      if (!converted) {
        notify('Please pick a valid schedule date and time.', 'warning');
        return;
      }
      scheduledAtIso = converted;
    }
    setBusyKey('manual-post');
    try {
      const headers = await getAuthHeaders();
      const tags = manualHashtags.split(/[\s,]+/).map((h) => h.replace(/^#*/, '')).filter(Boolean);
      const saved: string[] = [];
      const failed: string[] = [];
      for (const pid of manualPlatforms) {
        const accountForPlatform =
          manualPlatforms.length === 1 && manualAccountId
            ? manualAccountId
            : snapshot?.accounts.find((a) => a.platform === pid && a.status === 'connected')?.id;
        const res = await fetch('/api/social/posts', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId,
            platform: pid,
            accountId: accountForPlatform || undefined,
            title: manualTitle.trim() || undefined,
            content: manualContent.trim(),
            hashtags: tags,
            mediaUrl: manualMediaUrl.trim() || undefined,
            scheduledAt: scheduledAtIso,
            requiresApproval: true,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          saved.push(PLATFORM_LABEL[pid]);
        } else {
          failed.push(`${PLATFORM_LABEL[pid]}: ${data?.error || 'Could not save.'}`);
        }
      }
      if (saved.length > 0) {
        setManualTitle('');
        setManualContent('');
        setManualHashtags('');
        setManualMediaUrl('');
        setManualScheduleDate('');
        setShowManualForm(false);
        notify(`Saved draft for approval on: ${saved.join(', ')}.`, 'success');
      }
      if (failed.length > 0) {
        notify(failed.join(' | '), 'warning');
      }
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save post.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const openEditPost = (post: SocialPostItem) => {
    setEditingPost(post);
    setEditTitle(post.title || '');
    setEditContent(post.content);
    setEditHashtags(post.hashtags.join(', '));
    setEditMediaUrl(post.mediaUrl || '');
    setEditTimezone(scheduleTimezone);
    if (post.scheduledAt) {
      const dt = new Date(post.scheduledAt);
      if (!Number.isNaN(dt.getTime())) {
        try {
          setEditDate(
            new Intl.DateTimeFormat('en-CA', { timeZone: scheduleTimezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt)
          );
          const hm = new Intl.DateTimeFormat('en-GB', { timeZone: scheduleTimezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(dt);
          setEditTime(hm.slice(0, 5));
        } catch {
          setEditDate(dt.toISOString().slice(0, 10));
          setEditTime(dt.toISOString().slice(11, 16));
        }
      }
    } else {
      setEditDate('');
      setEditTime('10:00');
    }
  };

  const handleSaveEditedPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost || !editContent.trim()) return;
    let nextScheduledAt = '';
    if (editDate) {
      const iso = zonedDateTimeToIso(editDate, editTime || '10:00', editTimezone);
      if (!iso) {
        notify('Please enter a valid date and time.', 'warning');
        return;
      }
      nextScheduledAt = iso;
    }
    setBusyKey(`edit:${editingPost.id}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/social/posts/${encodeURIComponent(editingPost.id)}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          title: editTitle.trim(),
          content: editContent.trim(),
          hashtags: editHashtags.split(/[\s,]+/).map((h) => h.replace(/^#*/, '')).filter(Boolean),
          mediaUrl: editMediaUrl.trim(),
          scheduledAt: nextScheduledAt,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not update post.');
      setEditingPost(null);
      notify('Post updated. Any content changes require re-approval before publishing.', 'success');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostAction = async (
    post: SocialPostItem,
    action: 'approve' | 'reject' | 'publish' | 'retry' | 'pause' | 'resume' | 'cancel'
  ) => {
    setBusyKey(`${action}:${post.id}`);
    try {
      const headers = await getAuthHeaders();
      let res: Response;
      if (action === 'pause' || action === 'resume' || action === 'cancel') {
        res = await fetch(`/api/social/posts/${encodeURIComponent(post.id)}`, {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ workspaceId, action }),
        });
      } else {
        res = await fetch(`/api/social/posts/${encodeURIComponent(post.id)}/${action}`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ workspaceId }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Action "${action}" failed.`);
      notify(`Post ${action === 'publish' ? 'published via official API' : `${action}d`}.`, action === 'publish' ? 'success' : 'info');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : `Failed to ${action} post.`, 'warning');
      await loadState();
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recName.trim() || !recTemplate.trim() || recPlatforms.length === 0) {
      notify('Provide a workflow name, content template, and at least one platform.', 'warning');
      return;
    }
    setBusyKey('rec-create');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/social/recurring', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          name: recName.trim(),
          topicPillar: recTopic.trim() || recName.trim(),
          contentTemplate: recTemplate.trim(),
          hashtags: recHashtags.split(/[\s,]+/).map((h) => h.replace(/^#*/, '')).filter(Boolean),
          frequency: recFrequency,
          timeOfDayUtc: recTimeUtc,
          platforms: recPlatforms,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not create recurring workflow.');
      setRecName('');
      setRecTopic('');
      setRecTemplate('');
      setRecHashtags('');
      notify('Recurring workflow created (approval required before publishing).', 'success');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Workflow creation failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleRecurring = async (ruleId: string, paused: boolean) => {
    setBusyKey(`rtog:${ruleId}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/social/recurring/${encodeURIComponent(ruleId)}/toggle`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, paused }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Toggle failed.');
      notify(`Workflow ${paused ? 'paused' : 'resumed'}.`, 'info');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to toggle workflow.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteRecurring = async (ruleId: string) => {
    setBusyKey(`rdel:${ruleId}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/social/recurring/${encodeURIComponent(ruleId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: 'DELETE', headers }
      );
      if (!res.ok) throw new Error('Delete failed.');
      notify('Recurring workflow deleted.', 'info');
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunSchedulerNow = async () => {
    setBusyKey('sched-run');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/social/scheduler/run', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Scheduler run failed.');
      notify(
        `Scheduler checked: ${data.processedPosts || 0} post(s) processed, ${data.generatedFromRules || 0} draft(s) generated from recurring rules.`,
        'info'
      );
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scheduler run failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRefreshAnalytics = async () => {
    setBusyKey('anl-ref');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/social/analytics/refresh', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Analytics refresh failed.');
      notify(
        data.message || `Refreshed live analytics from ${data.refreshed || 0} connected account(s).`,
        data.refreshed > 0 ? 'success' : 'info'
      );
      await loadState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Analytics refresh failed.', 'warning');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredPosts = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.posts.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
      return true;
    });
  }, [snapshot, statusFilter, platformFilter]);

  const unconfiguredCount = useMemo(
    () => snapshot?.platforms.filter((p) => !p.configured).length ?? 6,
    [snapshot]
  );

  const toggleMultiPlatform = (
    current: SocialPlatformId[],
    setFn: React.Dispatch<React.SetStateAction<SocialPlatformId[]>>,
    pid: SocialPlatformId
  ) => {
    setFn(current.includes(pid) ? current.filter((x) => x !== pid) : [...current, pid]);
  };

  const btnPrimary = primaryButtonClass();
  const btnSecondary = secondaryButtonClass();
  const clsInput = inputClass();
  const clsCard = cardClass();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Social Media Command Center"
        description="Connect official OAuth accounts, generate platform-specific content with your AI social team, enforce approval before publishing, and monitor live delivery."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void loadState()} disabled={loading} className={btnSecondary}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canManage && (
              <button type="button" onClick={handleProvisionSocialTeam} className={btnPrimary}>
                <Bot className="h-4 w-4" />
                Add 7 AI Social Roles
              </button>
            )}
          </div>
        }
      />

      {/* Mobile-first scrollable tabs */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 dark:border-[#1E2942] pb-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                active
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#17223B] hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
              {t.id === 'calendar' && snapshot && snapshot.summary.pendingApprovals > 0 && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-200">
                  {snapshot.summary.pendingApprovals}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loadError && <NoticeStrip tone="warning" title="Unable to load data" message={loadError} />}

      {snapshot && (
        <NoticeStrip
          tone="info"
          title={
            snapshot.summary.connectedAccounts > 0
              ? `${snapshot.summary.connectedAccounts} official OAuth account(s) connected`
              : `No social accounts connected (${unconfiguredCount}/6 awaiting OAuth credentials)`
          }
          message={`Token vault: ${
            snapshot.tokenVaultMode === 'persistent_encrypted'
              ? 'AES-256-GCM persistent encrypted storage'
              : 'AES-256-GCM in-memory only (cleared on restart until BYOK_ENCRYPTION_KEY is configured)'
          }. Explicit user approval is required before publishing by default; no fake connections or simulated posts are ever recorded.`}
        />
      )}

      {loading && !snapshot ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading Social Media Command Center...
        </div>
      ) : !isAuthenticated && !snapshot ? (
        <div className="space-y-6">
          <SocialConnectUrlCard
            canManage={false}
            isAuthenticated={false}
            connectingPlatform={null}
            onStartOAuth={() => undefined}
            onOpenSetup={() => undefined}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(PLATFORM_LABEL) as SocialPlatformId[]).map((pid) => (
              <div key={pid} className={`${clsCard} p-4 space-y-1.5`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{PLATFORM_LABEL[pid]}</span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Not Connected</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{SOCIAL_MANUAL_COMPOSE_URLS[pid].note}</p>
              </div>
            ))}
          </div>
        </div>
      ) : snapshot ? (
        <>
          {/* ===================== OVERVIEW ===================== */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Connected Accounts', value: snapshot.summary.connectedAccounts, tone: 'text-emerald-700 dark:text-emerald-400' },
                  { label: 'Pending Approvals', value: snapshot.summary.pendingApprovals, tone: 'text-amber-700 dark:text-amber-400' },
                  { label: 'Scheduled Posts', value: snapshot.summary.scheduledPosts, tone: 'text-blue-700 dark:text-blue-400' },
                  { label: 'Published Posts', value: snapshot.summary.publishedPosts, tone: 'text-emerald-700 dark:text-emerald-400' },
                  { label: 'Failed Posts', value: snapshot.summary.failedPosts, tone: 'text-rose-700 dark:text-rose-400' },
                  { label: 'Active Workflows', value: snapshot.summary.activeWorkflows, tone: 'text-slate-900 dark:text-slate-100' },
                ].map((kpi) => (
                  <div key={kpi.label} className={`${clsCard} p-4`}>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
                    <p className={`mt-1 text-2xl font-semibold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
                  </div>
                ))}
              </div>

              {snapshot.alerts.length > 0 && (
                <div className={`${clsCard} border-rose-300 dark:border-rose-800/60 p-4`}>
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
                    <AlertTriangle className="h-4 w-4" />
                    Failed Publishing Alerts ({snapshot.alerts.length})
                  </div>
                  <div className="space-y-2">
                    {snapshot.alerts.slice(0, 5).map((al) => (
                      <div
                        key={al.postId}
                        className="flex flex-col gap-2 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/25 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                            [{PLATFORM_LABEL[al.platform]}] {al.title}
                          </p>
                          <p className="text-[11px] text-rose-700 dark:text-rose-300">{al.error}</p>
                        </div>
                        <button type="button" onClick={() => setTab('calendar')} className={btnSecondary}>
                          Inspect
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <div className={`${clsCard} p-5`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Scheduler Engine Status</h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{snapshot.scheduler.note}</p>
                    </div>
                    <span className="shrink-0 rounded-md border border-blue-300 dark:border-blue-800 bg-blue-500/10 px-2 py-1 text-[10px] font-medium text-blue-700 dark:text-blue-300">
                      {snapshot.scheduler.isRunning ? 'In-Process Active' : 'Idle'}
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Poll Interval</p>
                      <p className="font-medium text-slate-900 dark:text-slate-100">{snapshot.scheduler.intervalSeconds}s</p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Due Posts</p>
                      <p className="font-medium text-slate-900 dark:text-slate-100">{snapshot.scheduler.dueScheduledCount}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Pending Retries</p>
                      <p className="font-medium text-slate-900 dark:text-slate-100">{snapshot.scheduler.pendingRetryCount}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">External Cron</p>
                      <p className="font-medium text-amber-700 dark:text-amber-400">Not Attached</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => void handleRunSchedulerNow()}
                        disabled={busyKey === 'sched-run'}
                        className={btnSecondary}
                      >
                        {busyKey === 'sched-run' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                        Run Due Jobs Now
                      </button>
                    )}
                    <MetaLine
                      items={[
                        `Last tick: ${snapshot.scheduler.lastTickAt ? formatTimeAgo(snapshot.scheduler.lastTickAt) : 'Not run yet'}`,
                      ]}
                    />
                  </div>
                </div>

                <div className={`${clsCard} p-5`}>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI Social Media Team (7 Roles)</h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Live AI Engine generation:{' '}
                    <strong className={snapshot.geminiConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {snapshot.geminiConfigured ? 'Connected' : 'Not Configured'}
                    </strong>
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {snapshot.aiRoles.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] px-3 py-2"
                      >
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100">{r.name}</p>
                        <p className="line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">{r.specialty}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setTab('studio')} className={btnPrimary}>
                      <Sparkles className="h-3.5 w-3.5" />
                      Open AI Studio
                    </button>
                    <button type="button" onClick={() => onNavigate('agents')} className={btnSecondary}>
                      View My AI Agents
                    </button>
                  </div>
                </div>
              </div>

              <div className={`${clsCard} p-5`}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Platform Integrations</h3>
                  <button type="button" onClick={() => setTab('accounts')} className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline cursor-pointer">
                    Manage Connections
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {snapshot.platforms.map((pl) => (
                    <div key={pl.id} className="rounded-lg border border-slate-200 dark:border-[#1E2942] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{pl.name}</span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                            pl.connectedCount > 0
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : pl.configured
                              ? 'border-blue-300 dark:border-blue-800 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                              : 'border-amber-300 dark:border-amber-800 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {pl.connectedCount > 0
                            ? `${pl.connectedCount} Connected`
                            : pl.configured
                            ? 'Ready to Connect'
                            : 'Needs OAuth Setup'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {pl.authStandard} · Max {pl.maxCharacters.toLocaleString()} chars · {pl.rateLimitPerHour}/hr guard
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================== ACCOUNTS ===================== */}
          {tab === 'accounts' && (
            <div className="space-y-6">
              <SocialConnectUrlCard
                platforms={snapshot.platforms}
                canManage={canManage}
                isAuthenticated={isAuthenticated}
                connectingPlatform={connectingPlatform}
                onStartOAuth={(pl) => void handleConnectPlatform(pl)}
                onOpenSetup={(pl) => setOauthSetupModal(pl)}
              />

              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-emerald-950/20 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  TASKVERSE AI uses official OAuth 2.0 authorization popups only. You will never be asked to enter social media passwords, and access tokens are encrypted server-side and never sent to the browser.
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {snapshot.platforms.map((pl) => {
                  const connected = snapshot.accounts.filter((a) => a.platform === pl.id);
                  return (
                    <div key={pl.id} className={`${clsCard} flex flex-col justify-between p-5`}>
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{pl.name}</h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{pl.authStandard}</p>
                          </div>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                              connected.some((a) => a.status === 'connected')
                                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                : pl.configured
                                ? 'border-blue-300 dark:border-blue-800 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                                : 'border-amber-300 dark:border-amber-800 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {connected.some((a) => a.status === 'connected' && !a.isTokenExpired)
                              ? 'Connected'
                              : connected.some((a) => a.isTokenExpired || a.status === 'expired')
                              ? 'Expired'
                              : pl.configured
                              ? 'Authorization Required'
                              : 'Not Connected'}
                          </span>
                        </div>

                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{pl.mediaNote}</p>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{pl.apiTierNote}</p>

                        <div className="mt-3 rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-3 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">Required OAuth Callback URL</span>
                            <button
                              type="button"
                              onClick={() => void handleCopyText(pl.callbackUrl, `${pl.shortName} callback URL`)}
                              className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                            >
                              <Copy className="h-3 w-3" /> Copy
                            </button>
                          </div>
                          <p className="mt-1 break-all font-mono text-[10px] text-slate-600 dark:text-slate-400">{pl.callbackUrl}</p>
                          <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">
                            Scopes: {pl.scopes.join(', ')}
                          </p>
                          {!pl.configured && (
                            <p className="mt-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                              Missing secrets: {pl.missingEnvVars.join(', ')}
                            </p>
                          )}
                        </div>

                        {connected.length > 0 && (
                          <div className="mt-3 space-y-2">
                            {connected.map((acc) => (
                              <div key={acc.id} className="rounded-lg border border-emerald-300 dark:border-emerald-800/60 bg-emerald-500/5 p-3 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-slate-900 dark:text-slate-100">{acc.accountName}</p>
                                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{acc.accountHandle}</p>
                                  </div>
                                  <span className="text-[10px] uppercase text-emerald-700 dark:text-emerald-400">{acc.status}</span>
                                </div>
                                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                                  Expires:{' '}
                                  {acc.tokenExpiresAt ? formatShortDate(acc.tokenExpiresAt) : 'Not provided'} ·{' '}
                                  {acc.hasRefreshToken ? 'Refresh token stored encrypted' : 'No refresh token'}
                                </p>
                                {acc.lastError && <p className="mt-1 text-[10px] text-rose-600 dark:text-rose-400">{acc.lastError}</p>}
                                {canManage && (
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleRefreshToken(acc.id)}
                                      disabled={busyKey === `ref:${acc.id}` || !acc.hasRefreshToken}
                                      className={btnSecondary}
                                    >
                                      <RefreshCw className="h-3 w-3" /> Refresh Token
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDisconnect({ id: acc.id, name: acc.accountName })}
                                      disabled={busyKey === `disc:${acc.id}`}
                                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                    >
                                      <Unlink className="h-3 w-3" /> Disconnect
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 dark:border-[#1E2942] pt-3">
                        <button
                          type="button"
                          onClick={() => void handleConnectPlatform(pl)}
                          disabled={connectingPlatform === pl.id || !canManage}
                          className={pl.configured ? btnPrimary : btnSecondary}
                        >
                          {connectingPlatform === pl.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" />
                          )}
                          {connected.length > 0 ? 'Reconnect Account' : pl.configured ? `Connect ${pl.shortName}` : 'View Setup Requirements'}
                        </button>
                        <a
                          href={pl.developerPortalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          Developer Portal <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===================== AI STUDIO ===================== */}
          {tab === 'studio' && (
            <div className="grid gap-6 lg:grid-cols-5">
              <form onSubmit={handleGenerateContent} className={`${clsCard} space-y-4 p-5 lg:col-span-2`}>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI Content Studio</h3>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'single_post', label: 'Posts & Captions' },
                    { id: 'adapt_post', label: 'Adapt One Post' },
                    { id: 'content_calendar', label: 'Content Calendar' },
                    { id: 'video_metadata', label: 'Video SEO Pack' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setStudioMode(m.id as typeof studioMode)}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
                        studioMode === m.id
                          ? 'border-violet-600 bg-violet-600/15 text-violet-900 dark:text-violet-200'
                          : 'border-slate-300 dark:border-[#2A3856] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#17223B]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-900 dark:text-slate-100">AI Social Role</label>
                  <select value={studioRoleId} onChange={(e) => setStudioRoleId(e.target.value)} className={clsInput}>
                    {snapshot.aiRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} — {r.specialty.slice(0, 44)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-900 dark:text-slate-100">Target Platforms</label>
                  <div className="flex flex-wrap gap-1.5">
                    {snapshot.platforms.map((pl) => {
                      const active = studioPlatforms.includes(pl.id);
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => toggleMultiPlatform(studioPlatforms, setStudioPlatforms, pl.id)}
                          className={`rounded-md border px-2.5 py-1 text-xs cursor-pointer ${
                            active
                              ? 'border-violet-600 bg-violet-600/20 text-violet-900 dark:text-violet-200'
                              : 'border-slate-300 dark:border-[#2A3856] text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {pl.shortName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-900 dark:text-slate-100">
                    {studioMode === 'adapt_post' ? 'Source Post to Adapt' : 'Topic, Product Update, or Video Brief'}
                  </label>
                  <textarea
                    rows={4}
                    value={studioTopic}
                    onChange={(e) => setStudioTopic(e.target.value)}
                    placeholder="Describe your announcement, educational post, or paste a source post to adapt across platforms..."
                    className={clsInput}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-900 dark:text-slate-100">Tone</label>
                    <input value={studioTone} onChange={(e) => setStudioTone(e.target.value)} className={clsInput} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-900 dark:text-slate-100">Audience</label>
                    <input value={studioAudience} onChange={(e) => setStudioAudience(e.target.value)} className={clsInput} />
                  </div>
                </div>

                {studioMode === 'content_calendar' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-900 dark:text-slate-100">Calendar Length (days)</label>
                    <input
                      type="number"
                      min={3}
                      max={14}
                      value={studioDays}
                      onChange={(e) => setStudioDays(Number(e.target.value) || 7)}
                      className={clsInput}
                    />
                  </div>
                )}

                <button type="submit" disabled={!canEdit || busyKey === 'ai-gen'} className={`${btnPrimary} w-full`}>
                  {busyKey === 'ai-gen' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Generate with AI Engine
                </button>
              </form>

              <div className="space-y-4 lg:col-span-3">
                {generatedDrafts.length === 0 ? (
                  <EmptyState
                    title="No drafts generated yet"
                    description="Choose a mode, select platforms, and run your AI Social Media Team to create platform-native previews ready for approval."
                  />
                ) : (
                  generatedDrafts.map((draft, idx) => {
                    const spec = snapshot.platforms.find((p) => p.id === draft.platform);
                    const totalChars =
                      draft.content.length +
                      (draft.hashtags.length ? draft.hashtags.map((h) => ` #${h}`).join('').length + 2 : 0);
                    const overLimit = spec ? totalChars > spec.maxCharacters : false;
                    return (
                      <div key={idx} className={`${clsCard} space-y-3 p-5`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md border border-violet-300 dark:border-violet-700 bg-violet-500/10 px-2 py-0.5 text-[11px] font-medium text-violet-800 dark:text-violet-200">
                              {PLATFORM_LABEL[draft.platform]}
                            </span>
                            {draft.suggestedDay && (
                              <span className="text-xs text-slate-500 dark:text-slate-400">{draft.suggestedDay}</span>
                            )}
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">by {draft.sourceAgentRole}</span>
                          </div>
                          <span className={`text-[11px] ${overLimit ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                            {totalChars}/{spec?.maxCharacters ?? 3000} chars
                          </span>
                        </div>
                        <input
                          value={draft.title}
                          onChange={(e) =>
                            setGeneratedDrafts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                            )
                          }
                          placeholder="Optional post title"
                          className={`${clsInput} text-sm font-semibold`}
                        />
                        <textarea
                          rows={4}
                          value={draft.content}
                          onChange={(e) =>
                            setGeneratedDrafts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, content: e.target.value } : item))
                            )
                          }
                          aria-label={`Edit ${PLATFORM_LABEL[draft.platform]} draft caption`}
                          className={`${clsInput} text-xs`}
                        />
                        <input
                          value={draft.hashtags.map((h) => `#${h.replace(/^#*/, '')}`).join(' ')}
                          onChange={(e) =>
                            setGeneratedDrafts((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      hashtags: e.target.value
                                        .split(/[\s,]+/)
                                        .map((h) => h.replace(/^#*/, ''))
                                        .filter(Boolean),
                                    }
                                  : item
                              )
                            )
                          }
                          placeholder="#hashtags separated by spaces"
                          className={`${clsInput} text-xs text-violet-700 dark:text-violet-300`}
                        />
                        {draft.creativeBrief && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            <strong>Creative Brief:</strong> {draft.creativeBrief}
                          </p>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            type="url"
                            placeholder="Optional public HTTPS media URL"
                            value={draftMediaUrls[idx] || ''}
                            onChange={(e) => setDraftMediaUrls((prev) => ({ ...prev, [idx]: e.target.value }))}
                            className={clsInput}
                          />
                          <input
                            type="datetime-local"
                            value={draftScheduleTimes[idx] || ''}
                            onChange={(e) => setDraftScheduleTimes((prev) => ({ ...prev, [idx]: e.target.value }))}
                            className={clsInput}
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSaveGeneratedDraft(idx, draft)}
                            disabled={!canEdit || busyKey === `save-draft:${idx}`}
                            className={btnPrimary}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Save to Approval Queue
                          </button>
                          <CopyPromptButton
                            text={formatPostExportText({
                              title: draft.title,
                              content: draft.content,
                              hashtags: draft.hashtags,
                              mediaUrl: draftMediaUrls[idx],
                            })}
                            label="Copy Draft"
                            size="xs"
                          />
                          <a
                            href={SOCIAL_MANUAL_COMPOSE_URLS[draft.platform].url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#17223B]"
                          >
                            {SOCIAL_MANUAL_COMPOSE_URLS[draft.platform].label}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ===================== CALENDAR & QUEUE ===================== */}
          {tab === 'calendar' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                    className={`${clsInput} w-auto`}
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending_approval">Pending Approval</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="draft">Draft</option>
                    <option value="paused">Paused</option>
                    <option value="published">Published</option>
                    <option value="failed">Failed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                  <select
                    value={platformFilter}
                    onChange={(e) => setPlatformFilter(e.target.value as typeof platformFilter)}
                    className={`${clsInput} w-auto`}
                  >
                    <option value="all">All Platforms</option>
                    {snapshot.platforms.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={scheduleTimezone}
                    onChange={(e) => setScheduleTimezone(e.target.value)}
                    aria-label="Display timezone"
                    className={`${clsInput} w-auto`}
                  >
                    {(COMMON_TIMEZONES.includes(scheduleTimezone) ? COMMON_TIMEZONES : [scheduleTimezone, ...COMMON_TIMEZONES]).map((tz) => (
                      <option key={tz} value={tz}>{tz}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#1E2942] p-0.5">
                    <button
                      type="button"
                      onClick={() => setCalendarView('list')}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3 text-xs font-medium cursor-pointer ${
                        calendarView === 'list' ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" /> Queue
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalendarView('calendar')}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3 text-xs font-medium cursor-pointer ${
                        calendarView === 'calendar' ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Calendar className="h-3.5 w-3.5" /> Calendar
                    </button>
                  </div>
                  {canEdit && (
                    <button type="button" onClick={() => setShowManualForm((v) => !v)} className={`${btnPrimary} min-h-[42px]`}>
                      <Plus className="h-4 w-4" />
                      New Post / Schedule
                    </button>
                  )}
                </div>
              </div>

              {showManualForm && (
                <form onSubmit={handleCreateManualPost} className={`${clsCard} space-y-4 p-5`}>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Multi-Platform Composer (Requires Approval Before Publishing)
                  </h3>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-900 dark:text-slate-100">
                      Select Target Platforms (1 or more)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {snapshot.platforms.map((pl) => {
                        const active = manualPlatforms.includes(pl.id);
                        return (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => toggleMultiPlatform(manualPlatforms, setManualPlatforms, pl.id)}
                            className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                              active
                                ? 'border-violet-600 bg-violet-600/15 text-violet-900 dark:text-violet-200'
                                : 'border-slate-300 dark:border-[#2A3856] text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {pl.shortName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {manualPlatforms.length === 1 && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-900 dark:text-slate-100">
                        Connected Account (Optional)
                      </label>
                      <select
                        value={manualAccountId}
                        onChange={(e) => setManualAccountId(e.target.value)}
                        className={clsInput}
                      >
                        <option value="">Auto-select connected account (or draft only)</option>
                        {snapshot.accounts
                          .filter((a) => a.platform === manualPlatforms[0])
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.accountName} ({a.accountHandle})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                  <input
                    placeholder="Title (optional — used for YouTube/Pinterest/calendar)"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    className={clsInput}
                  />
                  <textarea
                    rows={4}
                    placeholder="Write your post caption..."
                    value={manualContent}
                    onChange={(e) => setManualContent(e.target.value)}
                    className={clsInput}
                  />
                  {manualPlatforms.length > 0 && (
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {manualPlatforms.map((pid) => {
                        const spec = snapshot.platforms.find((p) => p.id === pid);
                        const over = spec ? manualContent.length > spec.maxCharacters : false;
                        return (
                          <span key={pid} className={over ? 'text-rose-600 dark:text-rose-400 font-medium' : ''}>
                            {PLATFORM_LABEL[pid]}: {manualContent.length}/{spec?.maxCharacters ?? 3000}
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      placeholder="Hashtags (comma or space separated)"
                      value={manualHashtags}
                      onChange={(e) => setManualHashtags(e.target.value)}
                      className={clsInput}
                    />
                    <input
                      type="url"
                      placeholder="Public HTTPS media URL (required for IG/Pinterest)"
                      value={manualMediaUrl}
                      onChange={(e) => setManualMediaUrl(e.target.value)}
                      className={clsInput}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">Schedule Date (optional)</label>
                      <input
                        type="date"
                        value={manualScheduleDate}
                        onChange={(e) => setManualScheduleDate(e.target.value)}
                        className={clsInput}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">Schedule Time</label>
                      <input
                        type="time"
                        value={manualScheduleTime}
                        onChange={(e) => setManualScheduleTime(e.target.value)}
                        className={clsInput}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">Timezone</label>
                      <select
                        value={scheduleTimezone}
                        onChange={(e) => setScheduleTimezone(e.target.value)}
                        className={clsInput}
                      >
                        {(COMMON_TIMEZONES.includes(scheduleTimezone) ? COMMON_TIMEZONES : [scheduleTimezone, ...COMMON_TIMEZONES]).map((tz) => (
                          <option key={tz} value={tz}>{tz}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={busyKey === 'manual-post'} className={`${btnPrimary} min-h-[42px]`}>
                      Save {manualPlatforms.length > 1 ? `${manualPlatforms.length} Drafts` : 'Draft'} for Approval
                    </button>
                    <button type="button" onClick={() => setShowManualForm(false)} className={`${btnSecondary} min-h-[42px]`}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {calendarView === 'calendar' ? (
                <SocialCalendarView
                  posts={filteredPosts}
                  timeZone={scheduleTimezone}
                  canEdit={canEdit}
                  canManage={canManage}
                  onEdit={openEditPost}
                  onPreviewPublish={(post) => setPreviewPublishPost(post)}
                  onCancel={(post) => void handlePostAction(post, 'cancel')}
                />
              ) : filteredPosts.length === 0 ? (
                <EmptyState
                  title="No social posts in queue"
                  description="Use AI Studio or New Post to draft and schedule content. All posts require explicit approval before publishing."
                />
              ) : (
                <div className="space-y-3">
                  {filteredPosts.map((post) => (
                    <div key={post.id} className={`${clsCard} space-y-3 p-4`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {PLATFORM_LABEL[post.platform]}
                          </span>
                          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLE[post.status]}`}>
                            {post.status.replace('_', ' ')}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Approval: {post.approvalStatus}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {post.scheduledAt
                            ? `Scheduled: ${formatScheduledInTimezone(post.scheduledAt, scheduleTimezone)}`
                            : `Created: ${formatTimeAgo(post.createdAt)}`}
                        </span>
                      </div>

                      {post.title && <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{post.title}</p>}
                      <p className="whitespace-pre-wrap text-xs text-slate-800 dark:text-slate-200">{post.content}</p>
                      {post.hashtags.length > 0 && (
                        <p className="text-xs text-violet-600 dark:text-violet-400">
                          {post.hashtags.map((h) => `#${h}`).join(' ')}
                        </p>
                      )}
                      {post.lastError && (
                        <div className="rounded-lg border border-rose-300 dark:border-rose-800/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                          {post.lastError}
                          {post.nextRetryAt && ` · Auto-retry scheduled: ${formatShortDate(post.nextRetryAt)}`}
                        </div>
                      )}
                      {post.externalPostUrl && (
                        <a
                          href={post.externalPostUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          View live post <ExternalLink className="h-3 w-3" />
                        </a>
                      )}

                      <div className="flex flex-wrap gap-2 border-t border-slate-200 dark:border-[#1E2942] pt-3">
                        {canManage && post.approvalStatus !== 'Approved' && post.status !== 'cancelled' && post.status !== 'published' && (
                          <button
                            type="button"
                            onClick={() => void handlePostAction(post, 'approve')}
                            disabled={busyKey === `approve:${post.id}`}
                            className={btnPrimary}
                          >
                            <Check className="h-3.5 w-3.5" /> Approve
                          </button>
                        )}
                        {canManage && post.approvalStatus === 'Pending' && post.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => void handlePostAction(post, 'reject')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" /> Reject
                          </button>
                        )}
                        {canEdit && post.status !== 'published' && post.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => openEditPost(post)}
                            className={`${btnSecondary} min-h-[38px]`}
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit / Reschedule
                          </button>
                        )}
                        {canManage && post.approvalStatus === 'Approved' && post.status !== 'published' && post.status !== 'cancelled' && post.status !== 'paused' && (
                          <button
                            type="button"
                            onClick={() => setPreviewPublishPost(post)}
                            disabled={busyKey === `publish:${post.id}`}
                            className={`${btnSecondary} min-h-[38px]`}
                          >
                            <Send className="h-3.5 w-3.5" /> Preview & Publish
                          </button>
                        )}
                        <a
                          href={SOCIAL_MANUAL_COMPOSE_URLS[post.platform].url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#17223B]"
                        >
                          Manual Link <ExternalLink className="h-3 w-3" />
                        </a>
                        {canManage && post.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => void handlePostAction(post, 'retry')}
                            disabled={busyKey === `retry:${post.id}`}
                            className={btnSecondary}
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Retry
                          </button>
                        )}
                        {canEdit && (post.status === 'scheduled' || post.status === 'pending_approval') && (
                          <button type="button" onClick={() => void handlePostAction(post, 'pause')} className={btnSecondary}>
                            <Pause className="h-3.5 w-3.5" /> Pause
                          </button>
                        )}
                        {canEdit && post.status === 'paused' && (
                          <button type="button" onClick={() => void handlePostAction(post, 'resume')} className={btnSecondary}>
                            <Play className="h-3.5 w-3.5" /> Resume
                          </button>
                        )}
                        {canEdit && post.status !== 'published' && post.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => void handlePostAction(post, 'cancel')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ===================== AUTOMATIONS ===================== */}
          {tab === 'automations' && (
            <div className="space-y-6">
              <section className="grid gap-3 sm:grid-cols-3">
                {[
                  {
                    name: 'Weekly Content Plan',
                    topic: 'Weekly tips & product updates',
                    freq: 'weekly' as const,
                    platforms: ['linkedin', 'x'] as SocialPlatformId[],
                    template: 'Share one practical lesson our team learned this week, plus one question for our audience.',
                    hashtags: 'weeklytip, productivity',
                  },
                  {
                    name: 'Draft → Approval → Schedule',
                    topic: 'New feature spotlight',
                    freq: 'biweekly' as const,
                    platforms: ['facebook_pages', 'instagram'] as SocialPlatformId[],
                    template: 'Highlight one customer-facing feature, explain the problem it solves in 2 sentences, and add a clear next step.',
                    hashtags: 'launch, update',
                  },
                  {
                    name: 'Multi-Platform Repurpose',
                    topic: 'Thought leadership thread',
                    freq: 'weekly' as const,
                    platforms: ['linkedin', 'x', 'pinterest'] as SocialPlatformId[],
                    template: 'Summarize our latest guide into a concise takeaway ready for review before scheduling.',
                    hashtags: 'strategy, growth',
                  },
                ].map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setRecName(preset.name);
                      setRecTopic(preset.topic);
                      setRecFrequency(preset.freq);
                      setRecPlatforms(preset.platforms);
                      setRecTemplate(preset.template);
                      setRecHashtags(preset.hashtags);
                      notify(`Loaded "${preset.name}" preset — review and click Create Recurring Workflow.`, 'info');
                    }}
                    className={`${clsCard} p-4 text-left hover:border-violet-400 dark:hover:border-violet-600 transition cursor-pointer`}
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{preset.name}</p>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      {preset.freq} · {preset.platforms.map((p) => PLATFORM_LABEL[p]).join(', ')} · Approval required
                    </p>
                  </button>
                ))}
              </section>

              {canManage && (
                <form onSubmit={handleCreateRecurring} className={`${clsCard} space-y-4 p-5`}>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Create Recurring Content Workflow (Always Requires Approval)
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input
                      placeholder="Workflow name (e.g. Weekly Founder Tip)"
                      value={recName}
                      onChange={(e) => setRecName(e.target.value)}
                      className={clsInput}
                    />
                    <input
                      placeholder="Topic pillar"
                      value={recTopic}
                      onChange={(e) => setRecTopic(e.target.value)}
                      className={clsInput}
                    />
                    <select
                      value={recFrequency}
                      onChange={(e) => setRecFrequency(e.target.value as typeof recFrequency)}
                      className={clsInput}
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="biweekly">Biweekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                    <input
                      type="time"
                      value={recTimeUtc}
                      onChange={(e) => setRecTimeUtc(e.target.value)}
                      className={clsInput}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {snapshot.platforms.map((pl) => {
                      const active = recPlatforms.includes(pl.id);
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => toggleMultiPlatform(recPlatforms, setRecPlatforms, pl.id)}
                          className={`rounded-md border px-2.5 py-1 text-xs cursor-pointer ${
                            active
                              ? 'border-violet-600 bg-violet-600/20 text-violet-900 dark:text-violet-200'
                              : 'border-slate-300 dark:border-[#2A3856] text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {pl.shortName}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Base content template generated into the approval queue each cycle..."
                    value={recTemplate}
                    onChange={(e) => setRecTemplate(e.target.value)}
                    className={clsInput}
                  />
                  <input
                    placeholder="Default hashtags (comma separated)"
                    value={recHashtags}
                    onChange={(e) => setRecHashtags(e.target.value)}
                    className={clsInput}
                  />
                  <button type="submit" disabled={busyKey === 'rec-create'} className={btnPrimary}>
                    <Plus className="h-4 w-4" /> Create Recurring Workflow
                  </button>
                </form>
              )}

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Active & Paused Workflows</h3>
                {snapshot.recurringRules.length === 0 ? (
                  <EmptyState
                    title="No recurring workflows yet"
                    description="Create a recurring rule to automatically queue drafts for review on a daily, weekly, biweekly, or monthly schedule."
                  />
                ) : (
                  snapshot.recurringRules.map((rule) => (
                    <div key={rule.id} className={`${clsCard} flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between`}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{rule.name}</span>
                          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${rule.paused ? 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400' : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'}`}>
                            {rule.paused ? 'Paused' : 'Active'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                          {rule.frequency} at {rule.timeOfDayUtc} UTC · {rule.platforms.map((p) => PLATFORM_LABEL[p]).join(', ')} · Next run: {formatShortDate(rule.nextRunAt)}
                        </p>
                      </div>
                      {canManage && (
                        <div className="flex gap-2">
                          <button type="button" onClick={() => void handleToggleRecurring(rule.id, !rule.paused)} className={btnSecondary}>
                            {rule.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                            {rule.paused ? 'Resume' : 'Pause'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteRecurring(rule.id)}
                            className="inline-flex items-center rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className={`${clsCard} p-5`}>
                <div className="mb-3 flex items-center gap-2">
                  <History className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Execution History & Audit Logs</h3>
                </div>
                {snapshot.logs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No execution events recorded yet.</p>
                ) : (
                  <div className="max-h-96 space-y-2 overflow-y-auto">
                    {snapshot.logs.slice(0, 60).map((log) => (
                      <div key={log.id} className="rounded-lg border border-slate-200 dark:border-[#1E2942] px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            [{log.category.toUpperCase()}] {log.actor}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">{formatTimeAgo(log.timestamp)}</span>
                        </div>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-400">{log.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== ANALYTICS ===================== */}
          {tab === 'analytics' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Displays only verified metrics returned by official platform APIs. Zero fabricated charts or demo numbers.
                </p>
                <button
                  type="button"
                  onClick={() => void handleRefreshAnalytics()}
                  disabled={busyKey === 'anl-ref'}
                  className={btnSecondary}
                >
                  {busyKey === 'anl-ref' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Refresh Live Analytics
                </button>
              </div>

              {snapshot.analytics.length === 0 ? (
                <EmptyState
                  title="No live platform analytics available"
                  description="Connect an authorized social media account and click Refresh Live Analytics to read real metrics from its official API."
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {snapshot.analytics.map((a) => (
                    <div key={a.id} className={`${clsCard} p-5`}>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{a.accountName}</h3>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{PLATFORM_LABEL[a.platform]}</span>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Followers</p>
                          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                            {a.followers !== null && a.followers !== undefined ? a.followers.toLocaleString() : 'N/A'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Posts / Videos</p>
                          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                            {a.postsCount !== null && a.postsCount !== undefined ? a.postsCount.toLocaleString() : 'N/A'}
                          </p>
                        </div>
                        {a.viewsCount !== null && a.viewsCount !== undefined && (
                          <div>
                            <p className="text-slate-500 dark:text-slate-400">Total Views</p>
                            <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{a.viewsCount.toLocaleString()}</p>
                          </div>
                        )}
                      </div>
                      {a.note && <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{a.note}</p>}
                      <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">Source: official API · {formatTimeAgo(a.fetchedAt)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : null}

      {/* Setup Requirements Modal */}
      {oauthSetupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`${clsCard} max-h-[90vh] w-full max-w-lg overflow-y-auto p-6`}>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {oauthSetupModal.name} — OAuth Setup Required
              </h3>
              <button
                type="button"
                onClick={() => setOauthSetupModal(null)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{oauthSetupModal.requiredReviewNote}</p>
            <div className="mt-4 space-y-3 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-3">
                <p className="font-medium text-slate-900 dark:text-slate-100">Missing Server Secrets (AI Studio Settings &gt; Secrets)</p>
                <ul className="mt-1 list-disc pl-4 font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  {oauthSetupModal.missingEnvVars.map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-3">
                <p className="font-medium text-slate-900 dark:text-slate-100">Add This Callback URL in Developer Portal</p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">{oauthSetupModal.callbackUrl}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-3">
                <p className="font-medium text-slate-900 dark:text-slate-100">Required API Scopes</p>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{oauthSetupModal.scopes.join(', ')}</p>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{oauthSetupModal.apiTierNote}</p>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <a href={oauthSetupModal.developerPortalUrl} target="_blank" rel="noreferrer" className={btnSecondary}>
                Open Developer Portal <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button type="button" onClick={() => setOauthSetupModal(null)} className={btnPrimary}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Disconnect Confirmation Modal */}
      {confirmDisconnect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`${clsCard} w-full max-w-md p-6 space-y-4`}>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Disconnect {confirmDisconnect.name}?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              This removes the connected account from this workspace and deletes its encrypted OAuth tokens from TASKVERSE AI. You can also revoke app permissions inside your social platform settings anytime.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setConfirmDisconnect(null)} className={`${btnSecondary} min-h-[42px]`}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDisconnect;
                  setConfirmDisconnect(null);
                  void handleDisconnect(target.id, target.name);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-700 cursor-pointer"
              >
                <Unlink className="h-3.5 w-3.5" /> Disconnect & Purge Tokens
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Reschedule Modal */}
      {editingPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleSaveEditedPost} className={`${clsCard} max-h-[90vh] w-full max-w-lg overflow-y-auto p-6 space-y-4`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Edit / Reschedule ({PLATFORM_LABEL[editingPost.platform]})
              </h3>
              <button type="button" onClick={() => setEditingPost(null)} className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Title (optional)" className={clsInput} />
            <textarea rows={4} value={editContent} onChange={(e) => setEditContent(e.target.value)} className={clsInput} required />
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={editHashtags} onChange={(e) => setEditHashtags(e.target.value)} placeholder="Hashtags" className={clsInput} />
              <input type="url" value={editMediaUrl} onChange={(e) => setEditMediaUrl(e.target.value)} placeholder="Public HTTPS media URL" className={clsInput} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className={clsInput} />
              <input type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} className={clsInput} />
              <select value={editTimezone} onChange={(e) => setEditTimezone(e.target.value)} className={clsInput}>
                {(COMMON_TIMEZONES.includes(editTimezone) ? COMMON_TIMEZONES : [editTimezone, ...COMMON_TIMEZONES]).map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Note: Changing caption text resets approval back to Pending before publishing.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingPost(null)} className={`${btnSecondary} min-h-[42px]`}>Cancel</button>
              <button type="submit" disabled={busyKey === `edit:${editingPost.id}`} className={`${btnPrimary} min-h-[42px]`}>
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview & Confirm Publish Modal */}
      {previewPublishPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`${clsCard} max-h-[90vh] w-full max-w-lg overflow-y-auto p-6 space-y-4`}>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Confirm Publish to {PLATFORM_LABEL[previewPublishPost.platform]}
              </h3>
              <button type="button" onClick={() => setPreviewPublishPost(null)} className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-3 text-xs space-y-2">
              {previewPublishPost.title && <p className="font-semibold text-slate-900 dark:text-slate-100">{previewPublishPost.title}</p>}
              <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{previewPublishPost.content}</p>
              {previewPublishPost.hashtags.length > 0 && (
                <p className="text-violet-700 dark:text-violet-400">{previewPublishPost.hashtags.map((h) => `#${h}`).join(' ')}</p>
              )}
              {previewPublishPost.mediaUrl && (
                <p className="break-all text-[11px] text-slate-500 dark:text-slate-400">Media: {previewPublishPost.mediaUrl}</p>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {SOCIAL_MANUAL_COMPOSE_URLS[previewPublishPost.platform].note}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <CopyPromptButton
                text={formatPostExportText({
                  title: previewPublishPost.title,
                  content: previewPublishPost.content,
                  hashtags: previewPublishPost.hashtags,
                  mediaUrl: previewPublishPost.mediaUrl,
                })}
                label="Copy Content"
                size="xs"
              />
              <a
                href={SOCIAL_MANUAL_COMPOSE_URLS[previewPublishPost.platform].url}
                target="_blank"
                rel="noreferrer"
                className={`${btnSecondary} min-h-[42px]`}
              >
                {SOCIAL_MANUAL_COMPOSE_URLS[previewPublishPost.platform].label} <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={() => {
                  const target = previewPublishPost;
                  setPreviewPublishPost(null);
                  void handlePostAction(target, 'publish');
                }}
                className={`${btnPrimary} min-h-[42px]`}
              >
                <Send className="h-3.5 w-3.5" /> Publish via Official API
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
