import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Bot,
  Check,
  CheckCircle2,
  Download,
  FileText,
  FolderPlus,
  Globe2,
  Languages,
  Loader2,
  MailPlus,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AIAgent, PageRoute, WorkspaceRole } from '../types';
import {
  COUNTRY_PHONE_OPTIONS,
  CURRENCY_OPTIONS,
  HUB_COPY,
  LANGUAGE_OPTIONS,
  TIMEZONE_OPTIONS,
  formatCurrencyAmount,
  formatZonedDateTime,
  type AppCurrency,
  type AppLanguage,
} from '../lib/locale';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoticeStrip,
  PageHeader,
  StatTile,
  cardClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

type HubRole = 'Owner' | 'Admin' | 'Manager' | 'Member' | 'Guest';
type HubTab = 'overview' | 'discussions' | 'team' | 'files' | 'activity';

interface HubWorkspace {
  id: string;
  name: string;
  industry: string;
  description: string;
  country: string;
  timezone: string;
  language: AppLanguage;
  currency: AppCurrency;
  createdAt: string;
}

interface HubMember {
  id: string;
  workspaceId: string;
  userId?: string;
  name: string;
  email: string;
  role: HubRole;
  country: string;
  phoneCountryCode: string;
  timezone: string;
  status: 'Active' | 'Removed';
  joinedAt: string;
}

interface HubInvitation {
  id: string;
  workspaceId: string;
  email: string;
  name: string;
  role: HubRole;
  country: string;
  phoneCountryCode: string;
  timezone: string;
  invitedByName: string;
  status: 'Pending In-App' | 'Accepted' | 'Rejected' | 'Revoked';
  deliveryMode: 'in_app_only';
  emailSent: false;
  createdAt: string;
}

interface HubProject {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  status: 'Planning' | 'Active' | 'On Hold' | 'Completed';
  ownerName: string;
  memberIds: string[];
  agentIds: string[];
  createdAt: string;
}

interface HubTask {
  id: string;
  workspaceId: string;
  projectId?: string;
  title: string;
  description: string;
  assigneeType: 'human' | 'agent';
  assigneeId: string;
  assigneeName: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'To Do' | 'In Progress' | 'In Review' | 'Completed' | 'Changes Requested' | 'Rejected';
  requiresApproval: boolean;
  approvedBy?: string;
  outputSummary?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface HubMessage {
  id: string;
  channelType: 'workspace' | 'project';
  projectId?: string;
  senderName: string;
  senderRole: string;
  senderType: 'human' | 'agent';
  body: string;
  mentions: string[];
  createdAt: string;
}

interface HubTaskComment {
  id: string;
  taskId: string;
  authorName: string;
  authorRole: string;
  authorType: 'human' | 'agent';
  body: string;
  mentions: string[];
  createdAt: string;
}

interface HubSharedFile {
  id: string;
  projectId?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName: string;
  createdAt: string;
}

interface HubNotification {
  id: string;
  type: string;
  title: string;
  detail: string;
  read: boolean;
  createdAt: string;
}

interface HubActivityEntry {
  id: string;
  actorName: string;
  actorRole: string;
  category: string;
  action: string;
  detail: string;
  timestamp: string;
}

interface HubState {
  workspaceId: string;
  effectiveRole?: HubRole;
  preferences: {
    workspaceId: string;
    language: AppLanguage;
    timezone: string;
    currency: AppCurrency;
    country: string;
    updatedAt: string;
  };
  workspaces: HubWorkspace[];
  members: HubMember[];
  invitations: HubInvitation[];
  projects: HubProject[];
  tasks: HubTask[];
  messages: HubMessage[];
  comments: HubTaskComment[];
  files: HubSharedFile[];
  notifications: HubNotification[];
  activity: HubActivityEntry[];
}

const HUB_ROLES: HubRole[] = ['Owner', 'Admin', 'Manager', 'Member', 'Guest'];
const TASK_STATUSES: HubTask['status'][] = [
  'To Do',
  'In Progress',
  'In Review',
  'Completed',
  'Changes Requested',
  'Rejected',
];
const ALLOWED_UPLOAD_TYPES = new Set<string>([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const ROLE_MATRIX: {
  role: HubRole;
  projects: string;
  tasks: string;
  chatFiles: string;
  members: string;
  settings: string;
}[] = [
  { role: 'Owner', projects: 'Create & manage', tasks: 'Assign & approve', chatFiles: 'Post, upload, delete', members: 'Invite, roles, remove', settings: 'Full control' },
  { role: 'Admin', projects: 'Create & manage', tasks: 'Assign & approve', chatFiles: 'Post, upload, delete', members: 'Invite & manage (non-Owner)', settings: 'Locale & prefs' },
  { role: 'Manager', projects: 'Create & manage', tasks: 'Assign & review', chatFiles: 'Post, upload, delete', members: 'View only', settings: 'View only' },
  { role: 'Member', projects: 'Collaborate', tasks: 'Update assigned', chatFiles: 'Post & upload', members: 'View only', settings: 'View only' },
  { role: 'Guest', projects: 'Read only', tasks: 'Read only', chatFiles: 'Download only', members: 'View only', settings: 'Read only' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Unable to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function statusTextTone(status: HubTask['status']): string {
  if (status === 'Completed') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'In Review' || status === 'Changes Requested') return 'text-amber-700 dark:text-amber-400';
  if (status === 'Rejected') return 'text-rose-700 dark:text-rose-400';
  if (status === 'In Progress') return 'text-violet-700 dark:text-violet-400';
  return 'text-slate-600 dark:text-slate-400';
}

export function CollaborationHubPage({
  workspaceId,
  workspaceName,
  actorName,
  actorRole,
  isAuthenticated,
  getAuthHeaders,
  agents,
  onNavigate,
  onNotify,
}: {
  workspaceId: string;
  workspaceName: string;
  actorName: string;
  actorRole: WorkspaceRole;
  isAuthenticated: boolean;
  getAuthHeaders: () => Promise<Record<string, string>>;
  agents: AIAgent[];
  onNavigate: (route: PageRoute) => void;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}) {
  const [activeHubWsId, setActiveHubWsId] = useState(workspaceId);
  const [hubState, setHubState] = useState<HubState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [tab, setTab] = useState<HubTab>('overview');

  // Locale preview / persisted settings
  const [language, setLanguage] = useState<AppLanguage>('en-IN');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currency, setCurrency] = useState<AppCurrency>('INR');
  const [country, setCountry] = useState('India');

  // Create Hub Workspace form
  const [showNewWs, setShowNewWs] = useState(false);
  const [wsFormName, setWsFormName] = useState('');
  const [wsFormIndustry, setWsFormIndustry] = useState('Technology');
  const [wsFormDesc, setWsFormDesc] = useState('');
  const [wsFormCountry, setWsFormCountry] = useState('India');

  // Create Project form
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projMemberIds, setProjMemberIds] = useState<string[]>([]);
  const [projAgentIds, setProjAgentIds] = useState<string[]>([]);

  // Assign Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskProjectId, setTaskProjectId] = useState('');
  const [taskAssigneeType, setTaskAssigneeType] = useState<'human' | 'agent'>('agent');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskPriority, setTaskPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [taskRequiresApproval, setTaskRequiresApproval] = useState(true);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  // Discussions
  const [activeChannel, setActiveChannel] = useState<'workspace' | string>('workspace');
  const [messageBody, setMessageBody] = useState('');

  // Invite Member form
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<HubRole>('Member');
  const [invCountry, setInvCountry] = useState('India');
  const [invDialCode, setInvDialCode] = useState('+91');
  const [invTimezone, setInvTimezone] = useState('Asia/Kolkata');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  // File upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileProjectId, setFileProjectId] = useState('');

  useEffect(() => {
    setActiveHubWsId(workspaceId);
  }, [workspaceId]);

  const copy = HUB_COPY[language];

  const loadState = useCallback(
    async (targetWsId: string) => {
      if (!isAuthenticated) {
        setLoading(false);
        setError(null);
        setHubState(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/hub/state?workspaceId=${encodeURIComponent(targetWsId)}`, {
          headers,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not load collaboration hub.');
        }
        const next = data as HubState;
        setHubState(next);
        if (next.preferences) {
          setLanguage(next.preferences.language || 'en-IN');
          setTimezone(next.preferences.timezone || 'Asia/Kolkata');
          setCurrency(next.preferences.currency || 'INR');
          setCountry(next.preferences.country || 'India');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load collaboration hub.');
      } finally {
        setLoading(false);
      }
    },
    [getAuthHeaders, isAuthenticated]
  );

  useEffect(() => {
    loadState(activeHubWsId);
  }, [activeHubWsId, loadState]);

  const effectiveRole: HubRole = useMemo(() => {
    if (hubState?.effectiveRole) return hubState.effectiveRole;
    if (
      actorRole === 'Owner' ||
      actorRole === 'Admin' ||
      actorRole === 'Manager' ||
      actorRole === 'Member' ||
      actorRole === 'Guest'
    ) {
      return actorRole;
    }
    return actorRole === 'Viewer' ? 'Guest' : 'Member';
  }, [actorRole, hubState?.effectiveRole]);

  const isGuest = effectiveRole === 'Guest';
  const canManageLocale = effectiveRole === 'Owner' || effectiveRole === 'Admin';
  const canInvite = effectiveRole === 'Owner' || effectiveRole === 'Admin';
  const canManageProjects =
    effectiveRole === 'Owner' ||
    effectiveRole === 'Admin' ||
    effectiveRole === 'Manager' ||
    effectiveRole === 'Member';
  const canReviewWork = canManageProjects;

  const authedJson = useCallback(
    async (url: string, init: RequestInit) => {
      const headers = await getAuthHeaders();
      const res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...headers,
          ...(init.headers || {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status}).`);
      }
      return data;
    },
    [getAuthHeaders]
  );

  const handleSavePreferences = async () => {
    if (!canManageLocale) {
      onNotify('info', 'Display updated locally for this session. Only Owner/Admin can persist workspace locale.');
      return;
    }
    setBusyAction('prefs');
    try {
      const data = await authedJson('/api/hub/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          language,
          timezone,
          currency,
          country,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      onNotify('success', 'Workspace language, timezone, and currency saved.');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Failed to save locale preferences.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wsFormName.trim().length < 2) {
      onNotify('warning', 'Enter a workspace name (at least 2 characters).');
      return;
    }
    setBusyAction('create-ws');
    try {
      const countryMeta = COUNTRY_PHONE_OPTIONS.find((c) => c.country === wsFormCountry);
      const data = await authedJson('/api/hub/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          name: wsFormName.trim(),
          industry: wsFormIndustry,
          description: wsFormDesc.trim(),
          country: wsFormCountry,
          timezone: countryMeta?.timezone || timezone,
          language,
          currency,
        }),
      });
      const createdId = data.workspace?.id as string | undefined;
      if (createdId) {
        setActiveHubWsId(createdId);
      }
      if (data.state) setHubState({ ...data.state, effectiveRole: 'Owner' });
      setWsFormName('');
      setWsFormDesc('');
      setShowNewWs(false);
      onNotify('success', `Workspace "${data.workspace?.name || wsFormName}" created.`);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not create workspace.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (projName.trim().length < 2) {
      onNotify('warning', 'Enter a project name (at least 2 characters).');
      return;
    }
    setBusyAction('create-proj');
    try {
      const data = await authedJson('/api/hub/projects', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          name: projName.trim(),
          description: projDesc.trim(),
          memberIds: projMemberIds,
          agentIds: projAgentIds,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      setProjName('');
      setProjDesc('');
      setProjMemberIds([]);
      setProjAgentIds([]);
      onNotify('success', 'Project created with team and AI assignments.');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not create project.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taskTitle.trim().length < 2) {
      onNotify('warning', 'Enter a task title (at least 2 characters).');
      return;
    }
    let resolvedId = taskAssigneeId;
    let resolvedName = actorName;
    if (taskAssigneeType === 'agent') {
      const picked = agents.find((a) => a.id === taskAssigneeId) || agents[0];
      if (!picked) {
        onNotify('warning', 'Add an AI agent first or assign this task to a human teammate.');
        return;
      }
      resolvedId = picked.id;
      resolvedName = picked.name;
    } else {
      const pickedMember =
        hubState?.members.find((m) => m.id === taskAssigneeId) || hubState?.members[0];
      if (pickedMember) {
        resolvedId = pickedMember.id;
        resolvedName = pickedMember.name;
      } else {
        resolvedId = 'self';
        resolvedName = actorName;
      }
    }

    setBusyAction('assign-task');
    try {
      const data = await authedJson('/api/hub/tasks', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          projectId: taskProjectId || undefined,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          assigneeType: taskAssigneeType,
          assigneeId: resolvedId,
          assigneeName: resolvedName,
          priority: taskPriority,
          requiresApproval: taskRequiresApproval,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      setTaskTitle('');
      setTaskDesc('');
      onNotify('success', `Task assigned to ${resolvedName}.`);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not assign task.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateTaskStatus = async (taskId: string, status: HubTask['status']) => {
    setBusyAction(`task-${taskId}`);
    try {
      const data = await authedJson(`/api/hub/tasks/${encodeURIComponent(taskId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          status,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      onNotify('success', `Task updated to ${status}.`);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not update task status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddComment = async (taskId: string) => {
    const body = (commentDrafts[taskId] || '').trim();
    if (!body) return;
    setBusyAction(`comment-${taskId}`);
    try {
      const data = await authedJson(`/api/hub/tasks/${encodeURIComponent(taskId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          body,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      setCommentDrafts((prev) => ({ ...prev, [taskId]: '' }));
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not post comment.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = messageBody.trim();
    if (!body) return;
    setBusyAction('send-msg');
    try {
      const data = await authedJson('/api/hub/messages', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          channelType: activeChannel === 'workspace' ? 'workspace' : 'project',
          projectId: activeChannel === 'workspace' ? undefined : activeChannel,
          body,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      setMessageBody('');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invName.trim().length < 2 || !invEmail.includes('@')) {
      onNotify('warning', 'Enter a valid full name and email address.');
      return;
    }
    setBusyAction('invite');
    try {
      const data = await authedJson('/api/hub/invitations', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          name: invName.trim(),
          email: invEmail.trim(),
          role: invRole,
          country: invCountry,
          phoneCountryCode: invDialCode,
          timezone: invTimezone,
        }),
      });
      const savedName = invName.trim();
      const savedEmail = invEmail.trim();
      const savedRole = invRole;
      if (data.state) setHubState({ ...data.state, effectiveRole });
      setInvName('');
      setInvEmail('');
      // Attempt transactional email delivery when RESEND_API_KEY/SENDGRID_API_KEY is configured
      try {
        const hdrs = await getAuthHeaders();
        const emailRes = await fetch('/api/invitations/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs },
          credentials: 'include',
          body: JSON.stringify({
            workspaceId: activeHubWsId,
            email: savedEmail,
            name: savedName,
            workspaceName: data.state?.workspace?.name || workspaceName || 'Workspace',
            role: savedRole,
          }),
        });
        const emailJson = await emailRes.json().catch(() => ({}));
        if (emailRes.ok && emailJson.sent) {
          onNotify('success', `Invitation created and email sent to ${savedEmail} via ${emailJson.provider}.`);
        } else if (emailJson.code === 'EMAIL_NOT_CONFIGURED' || emailRes.status === 503) {
          onNotify('info', 'In-app invitation saved. Email not sent (RESEND_API_KEY or SENDGRID_API_KEY not configured).');
        } else {
          onNotify('warning', `In-app invitation saved, but email delivery failed: ${emailJson.error || `HTTP ${emailRes.status}`}`);
        }
      } catch {
        onNotify('info', 'In-app invitation saved. Email delivery could not be reached.');
      }
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not create invitation.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRespondInvitation = async (id: string, action: 'accept' | 'reject' | 'revoke') => {
    setBusyAction(`inv-${id}`);
    try {
      const data = await authedJson(`/api/hub/invitations/${encodeURIComponent(id)}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          action,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      onNotify('success', `Invitation ${action === 'accept' ? 'accepted' : action === 'reject' ? 'declined' : 'revoked'}.`);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not update invitation.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateMemberRole = async (memberId: string, role: HubRole) => {
    setBusyAction(`role-${memberId}`);
    try {
      const data = await authedJson(`/api/hub/members/${encodeURIComponent(memberId)}/role`, {
        method: 'PATCH',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          role,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      onNotify('success', `Member role updated to ${role}.`);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not update member role.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setBusyAction(`rm-${memberId}`);
    try {
      const data = await authedJson(
        `/api/hub/members/${encodeURIComponent(memberId)}?workspaceId=${encodeURIComponent(activeHubWsId)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({
            workspaceId: activeHubWsId,
            actorRole: effectiveRole,
          }),
        }
      );
      if (data.state) setHubState({ ...data.state, effectiveRole });
      setConfirmRemoveId(null);
      onNotify('success', 'Member removed from workspace.');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not remove member.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_048_576) {
      onNotify('warning', 'File exceeds the 1 MB local storage limit.');
      return;
    }
    const inferredMime =
      file.type ||
      (file.name.endsWith('.md')
        ? 'text/markdown'
        : file.name.endsWith('.csv')
        ? 'text/csv'
        : file.name.endsWith('.txt')
        ? 'text/plain'
        : '');
    if (!ALLOWED_UPLOAD_TYPES.has(inferredMime)) {
      onNotify('warning', 'Unsupported file type. Allowed: PDF, TXT, MD, CSV, JSON, PNG, JPG, WebP.');
      return;
    }
    setBusyAction('upload-file');
    try {
      const contentBase64 = await fileToBase64(file);
      const data = await authedJson('/api/hub/files', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeHubWsId,
          actorRole: effectiveRole,
          projectId: fileProjectId || undefined,
          originalName: file.name,
          mimeType: inferredMime,
          contentBase64,
        }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
      onNotify('success', `Shared "${file.name}".`);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadFile = async (file: HubSharedFile) => {
    setBusyAction(`dl-${file.id}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hub/files/${encodeURIComponent(file.id)}/download?workspaceId=${encodeURIComponent(activeHubWsId)}`,
        { headers }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Download failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Unable to download file.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    setBusyAction(`del-file-${fileId}`);
    try {
      const data = await authedJson(
        `/api/hub/files/${encodeURIComponent(fileId)}?workspaceId=${encodeURIComponent(activeHubWsId)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({
            workspaceId: activeHubWsId,
            actorRole: effectiveRole,
          }),
        }
      );
      if (data.state) setHubState({ ...data.state, effectiveRole });
      onNotify('success', 'Shared file deleted.');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not delete file.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkAllRead = async () => {
    setBusyAction('mark-read');
    try {
      const data = await authedJson('/api/hub/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ workspaceId: activeHubWsId }),
      });
      if (data.state) setHubState({ ...data.state, effectiveRole });
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not update notifications.');
    } finally {
      setBusyAction(null);
    }
  };

  const channelMessages = useMemo(() => {
    if (!hubState) return [];
    if (activeChannel === 'workspace') {
      return hubState.messages.filter((m) => m.channelType === 'workspace');
    }
    return hubState.messages.filter(
      (m) => m.channelType === 'project' && m.projectId === activeChannel
    );
  }, [activeChannel, hubState]);

  const mentionSuggestions = useMemo(() => {
    const names = new Set<string>();
    hubState?.members.forEach((m) => names.add(m.name.split(/\s+/)[0].replace(/[^A-Za-z0-9._-]/g, '')));
    agents.slice(0, 6).forEach((a) => names.add(a.name.split(/\s+/)[0].replace(/[^A-Za-z0-9._-]/g, '')));
    return [...names].filter((n) => n.length >= 2).slice(0, 8);
  }, [agents, hubState?.members]);

  const unreadCount = useMemo(
    () => (hubState?.notifications || []).filter((n) => !n.read).length,
    [hubState?.notifications]
  );

  const tabs: { id: HubTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }[] = [
    { id: 'overview', label: copy.tabOverview, icon: FolderPlus, count: hubState?.tasks.length },
    { id: 'discussions', label: copy.tabDiscussions, icon: MessageSquare, count: hubState?.messages.length },
    { id: 'team', label: copy.tabTeam, icon: Users, count: hubState?.members.length },
    { id: 'files', label: copy.tabFiles, icon: FileText, count: hubState?.files.length },
    { id: 'activity', label: copy.tabActivity, icon: Bell, count: unreadCount },
  ];

  const handleCountrySelect = (selectedCountry: string) => {
    setInvCountry(selectedCountry);
    const meta = COUNTRY_PHONE_OPTIONS.find((c) => c.country === selectedCountry);
    if (meta) {
      setInvDialCode(meta.dialCode);
      setInvTimezone(meta.timezone);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="space-y-6">
        <PageHeader title={copy.pageTitle} description={copy.pageSubtitle} />
        <EmptyState
          title="Sign in to access your Collaboration Hub"
          description="Global workspaces, role-based permissions, team discussions, and shared files are isolated per authenticated account."
          actionLabel="Sign in or register"
          onAction={() => onNavigate('auth')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.pageTitle}
        description={copy.pageSubtitle}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowNewWs((v) => !v)}
              className={secondaryButtonClass()}
            >
              <Plus className="h-4 w-4" />
              New Workspace
            </button>
            <button
              type="button"
              onClick={() => loadState(activeHubWsId)}
              className={secondaryButtonClass()}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai-manager')}
              className={primaryButtonClass()}
            >
              <Bot className="h-4 w-4" />
              Open AI Manager
            </button>
          </>
        }
      />

      {/* Locale & Workspace Selector Bar */}
      <div className={`${cardClass()} p-4 space-y-4`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label htmlFor="hub-ws-select" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Collaboration Workspace
            </label>
            <select
              id="hub-ws-select"
              value={activeHubWsId}
              onChange={(e) => setActiveHubWsId(e.target.value)}
              className={`${inputClass()} min-h-[40px]`}
            >
              <option value={workspaceId}>{workspaceName} (Active)</option>
              {(hubState?.workspaces || [])
                .filter((w) => w.id !== workspaceId)
                .map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.country})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="hub-lang-select" className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              <Languages className="h-3.5 w-3.5" />
              Language
            </label>
            <select
              id="hub-lang-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as AppLanguage)}
              className={`${inputClass()} min-h-[40px]`}
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel} · {l.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hub-tz-select" className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              <Globe2 className="h-3.5 w-3.5" />
              Timezone
            </label>
            <select
              id="hub-tz-select"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className={`${inputClass()} min-h-[40px]`}
            >
              {TIMEZONE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hub-currency-select" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Currency ({copy.sampleBudgetLabel}: {formatCurrencyAmount(125000, currency, language)})
            </label>
            <select
              id="hub-currency-select"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as AppCurrency)}
              className={`${inputClass()} min-h-[40px]`}
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyAction === 'prefs'}
              onClick={handleSavePreferences}
              className={`${primaryButtonClass()} w-full`}
            >
              {busyAction === 'prefs' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Save Locale
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1E2942] text-xs text-slate-500 dark:text-slate-400">
          <span>
            Your server-verified role:{' '}
            <strong className="text-slate-900 dark:text-slate-100">{effectiveRole}</strong> · Country: {country}
          </span>
          <span className="tabular-nums">
            Local time preview: {formatZonedDateTime(new Date().toISOString(), language, timezone)}
          </span>
        </div>
      </div>

      {/* Create Workspace Panel */}
      {showNewWs && (
        <form onSubmit={handleCreateWorkspace} className={`${cardClass()} p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Create Collaboration Workspace
            </h2>
            <button
              type="button"
              onClick={() => setShowNewWs(false)}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#17223B] cursor-pointer"
              aria-label="Close create workspace form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Workspace name (e.g. Bharat Growth Team)"
              value={wsFormName}
              onChange={(e) => setWsFormName(e.target.value)}
              className={`${inputClass()} min-h-[40px]`}
            />
            <input
              type="text"
              placeholder="Industry (e.g. SaaS, Retail, Healthcare)"
              value={wsFormIndustry}
              onChange={(e) => setWsFormIndustry(e.target.value)}
              className={`${inputClass()} min-h-[40px]`}
            />
            <select
              value={wsFormCountry}
              onChange={(e) => setWsFormCountry(e.target.value)}
              className={`${inputClass()} min-h-[40px]`}
            >
              {COUNTRY_PHONE_OPTIONS.map((c) => (
                <option key={c.country} value={c.country}>
                  {c.country} ({c.dialCode})
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            placeholder="Brief description of what your human + AI team is working on"
            value={wsFormDesc}
            onChange={(e) => setWsFormDesc(e.target.value)}
            className={`${inputClass()} min-h-[40px]`}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNewWs(false)} className={secondaryButtonClass()}>
              Cancel
            </button>
            <button type="submit" disabled={busyAction === 'create-ws'} className={primaryButtonClass()}>
              {busyAction === 'create-ws' && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Workspace
            </button>
          </div>
        </form>
      )}

      {loading && !hubState ? (
        <LoadingState label="Loading collaboration workspace…" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadState(activeHubWsId)} />
      ) : hubState ? (
        <>
          {/* Section Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200 dark:border-[#1E2942]">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 min-h-[42px] text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-violet-600/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#141E36] dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-mono text-xs tabular-nums opacity-80">{item.count}</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: PROJECTS & TASKS */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <StatTile label="Members" value={hubState.members.length} subtext="Active human seats" />
                <StatTile label="Projects" value={hubState.projects.length} subtext="Shared workspaces" tone="violet" />
                <StatTile label="Tasks" value={hubState.tasks.length} subtext="Human & AI assigned" />
                <StatTile label="Unread Alerts" value={unreadCount} subtext="In-app notifications" tone={unreadCount > 0 ? 'amber' : 'default'} />
                <StatTile label="Shared Files" value={hubState.files.length} subtext="1 MB max local store" tone="emerald" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Create Project Form */}
                <form onSubmit={handleCreateProject} className={`${cardClass()} p-5 space-y-4`}>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {copy.createProject}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Attach human teammates and AI agents to collaborate inside a dedicated channel.
                    </p>
                  </div>
                  <input
                    type="text"
                    required
                    disabled={!canManageProjects}
                    placeholder="Project title"
                    value={projName}
                    onChange={(e) => setProjName(e.target.value)}
                    className={`${inputClass()} min-h-[40px] disabled:opacity-60`}
                  />
                  <textarea
                    rows={2}
                    disabled={!canManageProjects}
                    placeholder="Project goal and deliverables"
                    value={projDesc}
                    onChange={(e) => setProjDesc(e.target.value)}
                    className={`${inputClass()} disabled:opacity-60`}
                  />
                  {agents.length > 0 && (
                    <div>
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                        Add AI Agents
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {agents.slice(0, 8).map((agent) => {
                          const checked = projAgentIds.includes(agent.id);
                          return (
                            <label
                              key={agent.id}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2A3856] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                disabled={!canManageProjects}
                                checked={checked}
                                onChange={() =>
                                  setProjAgentIds((prev) =>
                                    checked ? prev.filter((id) => id !== agent.id) : [...prev, agent.id]
                                  )
                                }
                              />
                              {agent.name}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {hubState.members.length > 0 && (
                    <div>
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                        Assign Human Members
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {hubState.members.map((member) => {
                          const checked = projMemberIds.includes(member.id);
                          return (
                            <label
                              key={member.id}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2A3856] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                disabled={!canManageProjects}
                                checked={checked}
                                onChange={() =>
                                  setProjMemberIds((prev) =>
                                    checked ? prev.filter((id) => id !== member.id) : [...prev, member.id]
                                  )
                                }
                              />
                              {member.name}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    {!canManageProjects && (
                      <span className="text-xs text-amber-700 dark:text-amber-400">
                        Workspace member role required
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={!canManageProjects || busyAction === 'create-proj'}
                      className={`${primaryButtonClass()} ml-auto`}
                    >
                      {busyAction === 'create-proj' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderPlus className="h-4 w-4" />}
                      {copy.createProject}
                    </button>
                  </div>
                </form>

                {/* Assign Task Form */}
                <form onSubmit={handleAssignTask} className={`${cardClass()} p-5 space-y-4`}>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {copy.assignTask}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Delegate to a human teammate or an AI agent with optional human approval gate.
                    </p>
                  </div>
                  <input
                    type="text"
                    required
                    disabled={!canManageProjects}
                    placeholder="Task title"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    className={`${inputClass()} min-h-[40px] disabled:opacity-60`}
                  />
                  <textarea
                    rows={2}
                    disabled={!canManageProjects}
                    placeholder="Task instructions and expected output"
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    className={`${inputClass()} disabled:opacity-60`}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      disabled={!canManageProjects}
                      value={taskProjectId}
                      onChange={(e) => setTaskProjectId(e.target.value)}
                      className={`${inputClass()} min-h-[40px]`}
                    >
                      <option value="">General workspace</option>
                      {hubState.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      disabled={!canManageProjects}
                      value={taskAssigneeType}
                      onChange={(e) => {
                        setTaskAssigneeType(e.target.value as 'human' | 'agent');
                        setTaskAssigneeId('');
                      }}
                      className={`${inputClass()} min-h-[40px]`}
                    >
                      <option value="agent">AI Agent</option>
                      <option value="human">Human Member</option>
                    </select>
                    <select
                      disabled={!canManageProjects}
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value as 'Low' | 'Medium' | 'High' | 'Urgent')}
                      className={`${inputClass()} min-h-[40px]`}
                    >
                      <option value="Low">Low priority</option>
                      <option value="Medium">Medium priority</option>
                      <option value="High">High priority</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <select
                      disabled={!canManageProjects}
                      value={taskAssigneeId}
                      onChange={(e) => setTaskAssigneeId(e.target.value)}
                      className={`${inputClass()} min-h-[40px]`}
                    >
                      {taskAssigneeType === 'agent'
                        ? agents.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.role})
                            </option>
                          ))
                        : hubState.members.length > 0
                        ? hubState.members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.role})
                            </option>
                          ))
                        : <option value="self">{actorName} (You)</option>}
                    </select>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManageProjects}
                        checked={taskRequiresApproval}
                        onChange={(e) => setTaskRequiresApproval(e.target.checked)}
                      />
                      Require human approval before completion
                    </label>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!canManageProjects || busyAction === 'assign-task'}
                      className={primaryButtonClass()}
                    >
                      {busyAction === 'assign-task' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                      {copy.assignTask}
                    </button>
                  </div>
                </form>
              </div>

              {/* Project List */}
              {hubState.projects.length > 0 && (
                <div className={`${cardClass()} p-5 space-y-3`}>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Active Projects ({hubState.projects.length})
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {hubState.projects.map((proj) => {
                      const taskCount = hubState.tasks.filter((t) => t.projectId === proj.id).length;
                      const doneCount = hubState.tasks.filter(
                        (t) => t.projectId === proj.id && t.status === 'Completed'
                      ).length;
                      return (
                        <div
                          key={proj.id}
                          className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C] p-4 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {proj.name}
                            </h3>
                            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              {proj.status}
                            </span>
                          </div>
                          {proj.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                              {proj.description}
                            </p>
                          )}
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-1">
                            {proj.memberIds.length} human · {proj.agentIds.length} AI · {doneCount}/{taskCount} done
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveChannel(proj.id);
                              setTab('discussions');
                            }}
                            className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                          >
                            Open project discussion
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Task List with Inline Comments */}
              <div className={`${cardClass()} p-5 space-y-4`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Shared Tasks ({hubState.tasks.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('ai-manager')}
                    className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    Run AI delegation in AI Manager
                  </button>
                </div>
                {hubState.tasks.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                    No shared collaboration tasks yet. Assign a task to a human teammate or AI agent above.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                    {hubState.tasks.map((task) => {
                      const taskComments = hubState.comments.filter((c) => c.taskId === task.id);
                      const isExpanded = expandedTaskId === task.id;
                      const projName = hubState.projects.find((p) => p.id === task.projectId)?.name;
                      return (
                        <div key={task.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {task.title}
                                </span>
                                <span className={`text-xs font-medium ${statusTextTone(task.status)}`}>
                                  {task.status}
                                </span>
                                {task.requiresApproval && (
                                  <span className="text-xs text-amber-700 dark:text-amber-400">
                                    Approval gate
                                  </span>
                                )}
                              </div>
                              {task.description && (
                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                  {task.description}
                                </p>
                              )}
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {task.assigneeType === 'agent' ? 'AI Agent' : 'Human'}: {task.assigneeName} ·{' '}
                                {task.priority} priority
                                {projName ? ` · ${projName}` : ''} ·{' '}
                                {formatZonedDateTime(task.updatedAt, language, timezone)}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <select
                                aria-label={`Update status for ${task.title}`}
                                disabled={isGuest || busyAction === `task-${task.id}`}
                                value={task.status}
                                onChange={(e) =>
                                  handleUpdateTaskStatus(task.id, e.target.value as HubTask['status'])
                                }
                                className={`${inputClass()} w-auto min-h-[40px] text-xs disabled:opacity-60`}
                              >
                                {TASK_STATUSES.filter(
                                  (s) => canReviewWork || (s !== 'Rejected' && s !== 'Changes Requested')
                                ).map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                                className={`${secondaryButtonClass()} text-xs px-3`}
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                                {taskComments.length}
                              </button>
                            </div>
                          </div>
                          {isExpanded && (
                            <div className="rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] p-3 space-y-2.5">
                              {taskComments.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  No comments yet. Use @Name to mention teammates or agents.
                                </p>
                              ) : (
                                taskComments.map((c) => (
                                  <div key={c.id} className="text-xs space-y-0.5">
                                    <div className="font-medium text-slate-900 dark:text-slate-100">
                                      {c.authorName}{' '}
                                      <span className="font-normal text-slate-500 dark:text-slate-400">
                                        ({c.authorRole}) · {formatZonedDateTime(c.createdAt, language, timezone)}
                                      </span>
                                    </div>
                                    <p className="text-slate-700 dark:text-slate-300">{c.body}</p>
                                  </div>
                                ))
                              )}
                              {!isGuest && (
                                <div className="flex gap-2 pt-1">
                                  <input
                                    type="text"
                                    placeholder="Add a comment (supports @mentions)…"
                                    value={commentDrafts[task.id] || ''}
                                    onChange={(e) =>
                                      setCommentDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                                    }
                                    className={`${inputClass()} min-h-[40px] text-xs`}
                                  />
                                  <button
                                    type="button"
                                    disabled={busyAction === `comment-${task.id}`}
                                    onClick={() => handleAddComment(task.id)}
                                    className={`${primaryButtonClass()} text-xs px-3`}
                                  >
                                    Post
                                  </button>
                                </div>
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

          {/* TAB 2: DISCUSSIONS */}
          {tab === 'discussions' && (
            <div className="space-y-4">
              <NoticeStrip
                tone="info"
                title="Real persisted discussions"
                message="Messages are stored per workspace and channel with real timestamps and @mention notifications. Live WebSocket presence and push notifications are not enabled on this deployment."
              />
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
                <div className={`${cardClass()} p-4 space-y-2 lg:col-span-1`}>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 px-1">
                    Channels
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveChannel('workspace')}
                    className={`w-full text-left rounded-lg px-3 py-2.5 min-h-[40px] text-sm font-medium cursor-pointer ${
                      activeChannel === 'workspace'
                        ? 'bg-violet-600/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#141E36]'
                    }`}
                  >
                    # Workspace General
                  </button>
                  {hubState.projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActiveChannel(p.id)}
                      className={`w-full text-left rounded-lg px-3 py-2.5 min-h-[40px] text-sm font-medium truncate cursor-pointer ${
                        activeChannel === p.id
                          ? 'bg-violet-600/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#141E36]'
                      }`}
                    >
                      # {p.name}
                    </button>
                  ))}
                </div>

                <div className={`${cardClass()} p-5 flex flex-col justify-between gap-4 lg:col-span-3 min-h-[420px]`}>
                  <div className="space-y-4 overflow-y-auto max-h-[460px]">
                    {channelMessages.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                        {copy.noMessages}
                      </p>
                    ) : (
                      channelMessages.map((msg) => (
                        <div key={msg.id} className="space-y-1 border-b border-slate-100 dark:border-[#1E2942] pb-3 last:border-b-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {msg.senderName}{' '}
                              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                                ({msg.senderType === 'agent' ? 'AI Agent' : msg.senderRole})
                              </span>
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatZonedDateTime(msg.createdAt, language, timezone)}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                            {msg.body}
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleSendMessage} className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-[#1E2942]">
                    {!isGuest && mentionSuggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>Quick mention:</span>
                        {mentionSuggestions.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              setMessageBody((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${m} `)
                            }
                            className="rounded px-2 py-1 border border-slate-200 dark:border-[#2A3856] hover:bg-slate-100 dark:hover:bg-[#141E36] text-slate-700 dark:text-slate-300 cursor-pointer"
                          >
                            @{m}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        disabled={isGuest}
                        placeholder={
                          isGuest
                            ? 'Guest role is read-only and cannot post messages'
                            : 'Write a message (use @Name to trigger a mention notification)…'
                        }
                        value={messageBody}
                        onChange={(e) => setMessageBody(e.target.value)}
                        className={`${inputClass()} min-h-[42px] disabled:opacity-60`}
                      />
                      <button
                        type="submit"
                        disabled={isGuest || busyAction === 'send-msg' || !messageBody.trim()}
                        className={primaryButtonClass()}
                      >
                        {busyAction === 'send-msg' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {copy.sendMessage}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: TEAM & ROLES */}
          {tab === 'team' && (
            <div className="space-y-6">
              <NoticeStrip tone="info" title="Email delivery notice" message={copy.inAppOnlyNote} />

              {/* Invite Member Form */}
              <form onSubmit={handleInviteMember} className={`${cardClass()} p-5 space-y-4`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <MailPlus className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                      {copy.inviteMember}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Invite teammates from India or worldwide with country code, timezone, and strict role permissions.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    disabled={!canInvite}
                    placeholder="Full name"
                    value={invName}
                    onChange={(e) => setInvName(e.target.value)}
                    className={`${inputClass()} min-h-[40px] disabled:opacity-60`}
                  />
                  <input
                    type="email"
                    required
                    disabled={!canInvite}
                    placeholder="Email address"
                    value={invEmail}
                    onChange={(e) => setInvEmail(e.target.value)}
                    className={`${inputClass()} min-h-[40px] disabled:opacity-60`}
                  />
                  <select
                    disabled={!canInvite}
                    value={invRole}
                    onChange={(e) => setInvRole(e.target.value as HubRole)}
                    className={`${inputClass()} min-h-[40px]`}
                  >
                    {HUB_ROLES.filter((r) => r !== 'Owner' || effectiveRole === 'Owner').map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={!canInvite}
                    value={invCountry}
                    onChange={(e) => handleCountrySelect(e.target.value)}
                    className={`${inputClass()} min-h-[40px]`}
                  >
                    {COUNTRY_PHONE_OPTIONS.map((c) => (
                      <option key={c.country} value={c.country}>
                        {c.country} ({c.dialCode})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    disabled={!canInvite}
                    value={invDialCode}
                    onChange={(e) => setInvDialCode(e.target.value)}
                    aria-label="Phone country dial code"
                    className={`${inputClass()} min-h-[40px]`}
                  />
                  <select
                    disabled={!canInvite}
                    value={invTimezone}
                    onChange={(e) => setInvTimezone(e.target.value)}
                    className={`${inputClass()} min-h-[40px]`}
                  >
                    {TIMEZONE_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  {!canInvite && (
                    <span className="text-xs text-amber-700 dark:text-amber-400">
                      Only Owner or Admin can invite members
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={!canInvite || busyAction === 'invite'}
                    className={`${primaryButtonClass()} ml-auto`}
                  >
                    {busyAction === 'invite' ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                    Queue In-App Invitation
                  </button>
                </div>
              </form>

              {/* Active Members */}
              <div className={`${cardClass()} p-5 space-y-4`}>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Active Workspace Members ({hubState.members.length})
                </h2>
                {hubState.members.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No hub member records yet. Create a collaboration workspace or accept an invitation to populate the roster.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 dark:border-[#1E2942] text-xs text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 pr-4 font-medium">Member</th>
                          <th className="py-2.5 pr-4 font-medium">Region / TZ</th>
                          <th className="py-2.5 pr-4 font-medium">Role</th>
                          <th className="py-2.5 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1E2942]">
                        {hubState.members.map((m) => {
                          const canEditThis =
                            canInvite && (effectiveRole === 'Owner' || m.role !== 'Owner');
                          return (
                            <tr key={m.id}>
                              <td className="py-3 pr-4">
                                <div className="font-medium text-slate-900 dark:text-slate-100">{m.name}</div>
                                <div className="text-xs text-slate-500 dark:text-slate-400">{m.email}</div>
                              </td>
                              <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400">
                                {m.country} ({m.phoneCountryCode}) · {m.timezone}
                              </td>
                              <td className="py-3 pr-4">
                                {canEditThis ? (
                                  <select
                                    aria-label={`Change role for ${m.name}`}
                                    disabled={busyAction === `role-${m.id}`}
                                    value={m.role}
                                    onChange={(e) => handleUpdateMemberRole(m.id, e.target.value as HubRole)}
                                    className={`${inputClass()} w-auto min-h-[38px] text-xs`}
                                  >
                                    {HUB_ROLES.filter((r) => r !== 'Owner' || effectiveRole === 'Owner').map((r) => (
                                      <option key={r} value={r}>
                                        {r}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                    {m.role}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 text-right">
                                {canEditThis && confirmRemoveId !== m.id && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveId(m.id)}
                                    className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                                {canEditThis && confirmRemoveId === m.id && (
                                  <span className="inline-flex items-center gap-2 text-xs">
                                    <button
                                      type="button"
                                      disabled={busyAction === `rm-${m.id}`}
                                      onClick={() => handleRemoveMember(m.id)}
                                      className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRemoveId(null)}
                                      className="text-slate-500 hover:underline cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Invitations List */}
              {hubState.invitations.length > 0 && (
                <div className={`${cardClass()} p-5 space-y-3`}>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Invitations ({hubState.invitations.length})
                  </h2>
                  <div className="divide-y divide-slate-100 dark:divide-[#1E2942]">
                    {hubState.invitations.map((inv) => (
                      <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="text-xs space-y-0.5">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {inv.name} · {inv.role}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {inv.email} · {inv.country} ({inv.phoneCountryCode}) · {inv.timezone} · Status: {inv.status}
                          </div>
                        </div>
                        {inv.status === 'Pending In-App' && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busyAction === `inv-${inv.id}`}
                              onClick={() => handleRespondInvitation(inv.id, 'accept')}
                              className={`${primaryButtonClass()} text-xs px-3 min-h-[38px]`}
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              disabled={busyAction === `inv-${inv.id}`}
                              onClick={() => handleRespondInvitation(inv.id, 'reject')}
                              className={`${secondaryButtonClass()} text-xs px-3 min-h-[38px]`}
                            >
                              Reject
                            </button>
                            {canInvite && (
                              <button
                                type="button"
                                disabled={busyAction === `inv-${inv.id}`}
                                onClick={() => handleRespondInvitation(inv.id, 'revoke')}
                                className={`${secondaryButtonClass()} text-xs px-3 min-h-[38px] text-rose-600 dark:text-rose-400`}
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 5-Role Permission Matrix */}
              <div className={`${cardClass()} p-5 space-y-3`}>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Server-Enforced Role Permissions
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-[#1E2942] text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Role</th>
                        <th className="py-2 pr-4 font-medium">Projects</th>
                        <th className="py-2 pr-4 font-medium">Tasks</th>
                        <th className="py-2 pr-4 font-medium">Chat & Files</th>
                        <th className="py-2 pr-4 font-medium">Members</th>
                        <th className="py-2 font-medium">Settings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
                      {ROLE_MATRIX.map((row) => (
                        <tr key={row.role}>
                          <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                            {row.role}
                          </td>
                          <td className="py-2.5 pr-4">{row.projects}</td>
                          <td className="py-2.5 pr-4">{row.tasks}</td>
                          <td className="py-2.5 pr-4">{row.chatFiles}</td>
                          <td className="py-2.5 pr-4">{row.members}</td>
                          <td className="py-2.5">{row.settings}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SHARED FILES */}
          {tab === 'files' && (
            <div className="space-y-5">
              <div className={`${cardClass()} p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4`}>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Secure Shared Files
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Stored privately per workspace with opaque IDs, MIME allowlist, 1 MB cap, and forced attachment downloads.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    disabled={isGuest}
                    value={fileProjectId}
                    onChange={(e) => setFileProjectId(e.target.value)}
                    className={`${inputClass()} w-auto min-h-[40px] text-xs`}
                  >
                    <option value="">General workspace</option>
                    {hubState.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.csv,.json,.pdf,.png,.jpg,.jpeg,.webp"
                    onChange={handleUploadFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isGuest || busyAction === 'upload-file'}
                    onClick={() => fileInputRef.current?.click()}
                    className={primaryButtonClass()}
                  >
                    {busyAction === 'upload-file' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {copy.uploadFile}
                  </button>
                </div>
              </div>

              {hubState.files.length === 0 ? (
                <EmptyState title="No shared files yet" description={copy.noFiles} />
              ) : (
                <div className={`${cardClass()} divide-y divide-slate-100 dark:divide-[#1E2942]`}>
                  {hubState.files.map((file) => (
                    <div key={file.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {file.originalName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {file.mimeType} · {formatBytes(file.sizeBytes)} · Uploaded by {file.uploadedByName} ·{' '}
                          {formatZonedDateTime(file.createdAt, language, timezone)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyAction === `dl-${file.id}`}
                          onClick={() => handleDownloadFile(file)}
                          className={`${secondaryButtonClass()} text-xs px-3`}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                        {canManageProjects && (
                          <button
                            type="button"
                            disabled={busyAction === `del-file-${file.id}`}
                            onClick={() => handleDeleteFile(file.id)}
                            aria-label={`Delete ${file.originalName}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-[#2A3856] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: NOTIFICATIONS & ACTIVITY */}
          {tab === 'activity' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className={`${cardClass()} p-5 space-y-4`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Notifications ({unreadCount} unread)
                  </h2>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={busyAction === 'mark-read'}
                      onClick={handleMarkAllRead}
                      className={`${secondaryButtonClass()} text-xs px-3 min-h-[38px]`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {copy.markAllRead}
                    </button>
                  )}
                </div>
                {hubState.notifications.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{copy.noNotifications}</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-[#1E2942]">
                    {hubState.notifications.map((n) => (
                      <div key={n.id} className={`py-3 text-xs space-y-0.5 ${n.read ? 'opacity-70' : ''}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {n.title}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {formatZonedDateTime(n.createdAt, language, timezone)}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400">{n.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={`${cardClass()} p-5 space-y-4`}>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Activity & Membership Audit History
                </h2>
                {hubState.activity.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No recorded collaboration events yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-[#1E2942] max-h-[520px] overflow-y-auto">
                    {hubState.activity.map((entry) => (
                      <div key={entry.id} className="py-3 text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {entry.actorName} ({entry.actorRole}) · {entry.action}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {formatZonedDateTime(entry.timestamp, language, timezone)}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400">{entry.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
