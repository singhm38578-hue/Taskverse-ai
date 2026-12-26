import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAIMetrics } from './aiEngine.ts';
import { listIntegrationLogs } from './integrationsCenter.ts';
import { getWorkspaceWorkflowState } from './workflowEngine.ts';

export type DateRangePreset = '7d' | '30d' | '90d' | 'all';
export type ExportDatasetKind = 'overview' | 'tasks' | 'workflows' | 'agents' | 'audit';

export interface CommandCenterAuditEntry {
  id: string;
  workspaceId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action:
    | 'pause_execution'
    | 'resume_execution'
    | 'cancel_execution'
    | 'retry_execution'
    | 'export_csv'
    | 'task_control'
    | 'approval_review';
  targetType: 'workflow_execution' | 'task' | 'report' | 'approval';
  targetId: string;
  outcome: 'allowed' | 'blocked' | 'error';
  detail: string;
  timestamp: string;
}

export interface IncomingTeamSummary {
  id: string;
  name: string;
  workspaceId: string;
  agentIds?: string[];
}

export interface IncomingAgentSummary {
  id: string;
  workspaceId: string;
  name: string;
  role: string;
  department: string;
  status: string;
  createdAt?: string;
}

export interface IncomingProjectSummary {
  id: string;
  workspaceId: string;
  name: string;
  status: string;
  agentIds?: string[];
  updatedAt?: string;
}

export interface IncomingTaskSummary {
  id: string;
  workspaceId: string;
  projectId?: string;
  title: string;
  assigneeType: 'agent' | 'human';
  assigneeId: string;
  assigneeName: string;
  priority: string;
  status: string;
  requiresHumanApproval?: boolean;
  approvalGranted?: boolean;
  errorMessage?: string;
  attempts?: number;
  createdAt: string;
  dueDate?: string;
}

export interface IncomingExecutionLogSummary {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId: string;
  agentName: string;
  status: string;
  provider?: string;
  model?: string;
  isSimulated?: boolean;
  message: string;
  errorDetail?: string;
  latencyMs?: number;
  timestamp: string;
}

export interface CommandCenterFilters {
  dateRange?: DateRangePreset;
  startDate?: string;
  endDate?: string;
  teamId?: string;
  projectId?: string;
  agentId?: string;
}

export interface CommandCenterPayload {
  workspaceId: string;
  filters?: CommandCenterFilters;
  teams?: IncomingTeamSummary[];
  agents?: IncomingAgentSummary[];
  projects?: IncomingProjectSummary[];
  tasks?: IncomingTaskSummary[];
  executionLogs?: IncomingExecutionLogSummary[];
}

export interface ActivityFeedItem {
  id: string;
  source: 'workflow' | 'task_log' | 'ai_engine' | 'integration' | 'audit';
  title: string;
  status: string;
  detail: string;
  actor: string;
  timestamp: string;
}

export interface CommandCenterSnapshot {
  workspaceId: string;
  generatedAt: string;
  appliedFilters: {
    dateRange: DateRangePreset;
    startDate: string | null;
    endDate: string | null;
    teamId: string | null;
    projectId: string | null;
    agentId: string | null;
  };
  capabilities: {
    presenceTrackingSupported: false;
    presenceNote: string;
    backgroundSchedulerActive: false;
    schedulerNote: string;
    aiQueueActive: boolean;
    aiQueueWaiting: number;
    serverAuthoritativeSources: string[];
  };
  kpis: {
    totalTeams: number;
    activeAgents: number;
    totalAgents: number;
    runningTasks: number;
    completedTasks: number;
    failedTasks: number;
    pendingApprovals: number;
    activeAutomations: number;
    totalWorkflows: number;
  };
  taskAnalytics: {
    totalTasks: number;
    completedTasks: number;
    failedTasks: number;
    runningTasks: number;
    pendingTasks: number;
    completionRate: number | null;
    failureRate: number | null;
    avgExecutionMs: number | null;
    timedRunsCount: number;
    tasksByProject: {
      projectId: string;
      projectName: string;
      total: number;
      completed: number;
      failed: number;
      running: number;
      pending: number;
    }[];
    tasksByAgent: {
      agentId: string;
      agentName: string;
      total: number;
      completed: number;
      failed: number;
      running: number;
      avgDurationMs: number | null;
    }[];
    dailyActivity: {
      date: string;
      tasksCompleted: number;
      tasksFailed: number;
      workflowRuns: number;
      workflowFailed: number;
    }[];
    weeklyComparison: {
      label: string;
      currentCompleted: number;
      previousCompleted: number;
      completedDelta: number;
      currentFailed: number;
      previousFailed: number;
      currentWorkflowRuns: number;
      previousWorkflowRuns: number;
      workflowRunsDelta: number;
    };
  };
  automationAnalytics: {
    totalWorkflows: number;
    activeWorkflows: number;
    totalRuns: number;
    successfulRuns: number;
    failedRuns: number;
    cancelledRuns: number;
    pausedRuns: number;
    waitingApprovalRuns: number;
    totalRetries: number;
    avgDurationMs: number | null;
    lastExecutionAt: string | null;
    backgroundSchedulerActive: false;
    schedules: {
      id: string;
      workflowId: string;
      workflowName: string;
      frequency: string;
      status: string;
      timezone: string;
      lastRunAt: string | null;
      nextRunAt: string | null;
      calculatedOnly: true;
    }[];
    executions: {
      id: string;
      workflowId: string;
      workflowName: string;
      triggerEvent: string;
      executionMode: string;
      status: string;
      retryCount: number;
      maxRetries: number;
      durationMs: number;
      stepsTotal: number;
      stepsCompleted: number;
      stepsFailed: number;
      errorMessage: string | null;
      actorName: string;
      startedAt: string;
      completedAt: string | null;
      canPause: boolean;
      canResume: boolean;
      canCancel: boolean;
      canRetry: boolean;
    }[];
  };
  agentPerformance: {
    agentId: string;
    name: string;
    role: string;
    department: string;
    configuredStatus: string;
    presenceTrackingSupported: false;
    presenceLabel: string;
    assignedTasks: number;
    queuedTasks: number;
    runningTasks: number;
    completedTasks: number;
    failedTasks: number;
    avgExecutionMs: number | null;
    lastExecutionAt: string | null;
    recentErrors: {
      message: string;
      taskTitle: string;
      timestamp: string;
    }[];
  }[];
  monitoring: {
    currentlyExecutingTasks: {
      id: string;
      title: string;
      assigneeName: string;
      projectId: string | null;
      status: string;
      priority: string;
      startedOrUpdatedAt: string;
    }[];
    queuedTasks: {
      id: string;
      title: string;
      assigneeName: string;
      assigneeId: string;
      projectId: string | null;
      status: string;
      priority: string;
    }[];
    failedExecutions: {
      id: string;
      kind: 'workflow' | 'task';
      title: string;
      actorOrAgent: string;
      errorMessage: string;
      timestamp: string;
      canRetry: boolean;
    }[];
    pendingApprovals: {
      id: string;
      kind: 'workflow' | 'task';
      title: string;
      detail: string;
      requestedAt: string;
      reviewerRole: string;
    }[];
  };
  recentActivity: ActivityFeedItem[];
  auditLogs: CommandCenterAuditEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUDIT_PATH = path.join(DATA_DIR, 'command-center-audit.json');
const MAX_AUDIT_ENTRIES = 500;

let auditCache: CommandCenterAuditEntry[] | null = null;

function ensureAuditLoaded(): CommandCenterAuditEntry[] {
  if (auditCache) return auditCache;
  try {
    if (fs.existsSync(AUDIT_PATH)) {
      const raw = fs.readFileSync(AUDIT_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      auditCache = Array.isArray(parsed) ? (parsed as CommandCenterAuditEntry[]) : [];
      return auditCache;
    }
  } catch {
    // Non-fatal fallback
  }
  auditCache = [];
  return auditCache;
}

function persistAudit(): void {
  if (!auditCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${AUDIT_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(auditCache.slice(0, MAX_AUDIT_ENTRIES), null, 2), {
      mode: 0o600,
      encoding: 'utf8',
    });
    fs.renameSync(tmp, AUDIT_PATH);
  } catch {
    // Non-fatal in ephemeral environments
  }
}

export function recordCommandCenterAudit(
  entry: Omit<CommandCenterAuditEntry, 'id' | 'timestamp'>
): CommandCenterAuditEntry {
  const list = ensureAuditLoaded();
  const full: CommandCenterAuditEntry = {
    ...entry,
    id: `ccaud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    detail: entry.detail.slice(0, 400),
    timestamp: new Date().toISOString(),
  };
  list.unshift(full);
  if (list.length > MAX_AUDIT_ENTRIES) list.splice(MAX_AUDIT_ENTRIES);
  persistAudit();
  return full;
}

export function listCommandCenterAudit(workspaceId: string, limit = 80): CommandCenterAuditEntry[] {
  return ensureAuditLoaded()
    .filter((a) => a.workspaceId === workspaceId)
    .slice(0, Math.min(200, Math.max(1, limit)));
}

function safeStr(v: unknown, maxLen: number): string {
  return typeof v === 'string' ? v.trim().slice(0, maxLen) : '';
}

function parseIsoMs(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function resolveDateBounds(filters?: CommandCenterFilters): {
  preset: DateRangePreset;
  startMs: number | null;
  endMs: number | null;
  startDateIso: string | null;
  endDateIso: string | null;
} {
  const rawPreset = filters?.dateRange;
  const preset: DateRangePreset =
    rawPreset === '7d' || rawPreset === '30d' || rawPreset === '90d' || rawPreset === 'all'
      ? rawPreset
      : '30d';

  const customStart = parseIsoMs(filters?.startDate || null);
  const customEnd = parseIsoMs(filters?.endDate || null);
  if (customStart !== null || customEnd !== null) {
    const endAdjusted = customEnd !== null ? customEnd + 86_399_999 : null;
    return {
      preset,
      startMs: customStart,
      endMs: endAdjusted,
      startDateIso: customStart !== null ? new Date(customStart).toISOString().slice(0, 10) : null,
      endDateIso: customEnd !== null ? new Date(customEnd).toISOString().slice(0, 10) : null,
    };
  }

  if (preset === 'all') {
    return { preset, startMs: null, endMs: null, startDateIso: null, endDateIso: null };
  }
  const days = preset === '7d' ? 7 : preset === '90d' ? 90 : 30;
  const endMs = Date.now();
  const startMs = endMs - days * 86_400_000;
  return {
    preset,
    startMs,
    endMs,
    startDateIso: new Date(startMs).toISOString().slice(0, 10),
    endDateIso: new Date(endMs).toISOString().slice(0, 10),
  };
}

function inRange(iso: string | undefined | null, startMs: number | null, endMs: number | null): boolean {
  if (startMs === null && endMs === null) return true;
  const ms = parseIsoMs(iso);
  if (ms === null) return false;
  if (startMs !== null && ms < startMs) return false;
  if (endMs !== null && ms > endMs) return false;
  return true;
}

function avg(values: number[]): number | null {
  const valid = values.filter((n) => Number.isFinite(n) && n >= 0);
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((acc, v) => acc + v, 0) / valid.length);
}

function isCompletedTaskStatus(status: string): boolean {
  return status === 'Completed' || status === 'Approved';
}

function isFailedTaskStatus(status: string): boolean {
  return status === 'Failed' || status === 'Rejected';
}

function isRunningTaskStatus(status: string): boolean {
  return status === 'Running' || status === 'In Progress';
}

function isQueuedTaskStatus(status: string): boolean {
  return status === 'Backlog' || status === 'To Do' || status === 'Pending' || status === 'Blocked';
}

export function buildCommandCenterSnapshot(
  payload: CommandCenterPayload,
  callerUid?: string
): CommandCenterSnapshot {
  const workspaceId = safeStr(payload.workspaceId, 80) || 'ws-northstar';
  const filters = payload.filters || {};
  const bounds = resolveDateBounds(filters);

  const teamFilter = safeStr(filters.teamId, 80) || null;
  const projectFilter = safeStr(filters.projectId, 80) || null;
  const agentFilter = safeStr(filters.agentId, 80) || null;

  // Strictly enforce workspaceId matching on all client-supplied records
  const teams = (Array.isArray(payload.teams) ? payload.teams : [])
    .filter((t) => t && t.workspaceId === workspaceId)
    .slice(0, 100);

  const selectedTeam = teamFilter ? teams.find((t) => t.id === teamFilter) || null : null;
  const teamAgentSet = selectedTeam && Array.isArray(selectedTeam.agentIds)
    ? new Set(selectedTeam.agentIds)
    : null;

  const rawAgents = (Array.isArray(payload.agents) ? payload.agents : [])
    .filter((a) => a && a.workspaceId === workspaceId)
    .slice(0, 200);

  const rawProjects = (Array.isArray(payload.projects) ? payload.projects : [])
    .filter((p) => p && p.workspaceId === workspaceId)
    .slice(0, 200);

  const rawTasks = (Array.isArray(payload.tasks) ? payload.tasks : [])
    .filter((t) => t && t.workspaceId === workspaceId)
    .slice(0, 600);

  const rawExecLogs = (Array.isArray(payload.executionLogs) ? payload.executionLogs : [])
    .filter((l) => l && l.workspaceId === workspaceId)
    .slice(0, 600);

  // Authoritative server-side sources
  const wfState = getWorkspaceWorkflowState(workspaceId);
  const aiMetrics = getAIMetrics(workspaceId, callerUid);
  const integrationLogs = listIntegrationLogs(workspaceId, 30);
  const auditLogs = listCommandCenterAudit(workspaceId, 60);

  // Filter agents by team/agent filter
  const filteredAgents = rawAgents.filter((a) => {
    if (agentFilter && a.id !== agentFilter) return false;
    if (teamAgentSet && !teamAgentSet.has(a.id)) return false;
    return true;
  });

  const projectNameById = new Map(rawProjects.map((p) => [p.id, p.name]));

  // Filter tasks by date, project, agent, team
  const filteredTasks = rawTasks.filter((t) => {
    if (!inRange(t.createdAt, bounds.startMs, bounds.endMs)) return false;
    if (projectFilter && t.projectId !== projectFilter) return false;
    if (agentFilter && !(t.assigneeType === 'agent' && t.assigneeId === agentFilter)) return false;
    if (teamAgentSet && !(t.assigneeType === 'agent' && teamAgentSet.has(t.assigneeId))) return false;
    return true;
  });

  // Filter execution logs by date, agent, team
  const taskProjectById = new Map(rawTasks.map((t) => [t.id, t.projectId || null]));
  const filteredExecLogs = rawExecLogs.filter((l) => {
    if (!inRange(l.timestamp, bounds.startMs, bounds.endMs)) return false;
    if (projectFilter && taskProjectById.get(l.taskId) !== projectFilter) return false;
    if (agentFilter && l.agentId !== agentFilter) return false;
    if (teamAgentSet && !teamAgentSet.has(l.agentId)) return false;
    return true;
  });

  // Filter workflow executions by date
  const filteredWfExecs = wfState.workflow_executions.filter((e) =>
    inRange(e.startedAt, bounds.startMs, bounds.endMs)
  );
  const stepsByExec = new Map<string, typeof wfState.workflow_execution_steps>();
  for (const step of wfState.workflow_execution_steps) {
    const arr = stepsByExec.get(step.executionId) || [];
    arr.push(step);
    stepsByExec.set(step.executionId, arr);
  }

  // KPI calculations
  const activeAgents = filteredAgents.filter(
    (a) => a.status !== 'Paused' && a.status !== 'Archived'
  ).length;
  const completedTasks = filteredTasks.filter((t) => isCompletedTaskStatus(t.status)).length;
  const failedTasks = filteredTasks.filter((t) => isFailedTaskStatus(t.status)).length;
  const runningTasks = filteredTasks.filter((t) => isRunningTaskStatus(t.status)).length;
  const pendingTasks = filteredTasks.filter((t) => !isCompletedTaskStatus(t.status) && !isFailedTaskStatus(t.status) && !isRunningTaskStatus(t.status)).length;

  const pendingWfApprovals = wfState.workflow_approvals.filter((a) => a.status === 'Pending');
  const pendingTaskApprovals = filteredTasks.filter(
    (t) =>
      t.status === 'In Review' ||
      (t.requiresHumanApproval && !t.approvalGranted && !isCompletedTaskStatus(t.status) && !isFailedTaskStatus(t.status))
  );
  const activeWorkflowsCount = wfState.workflows.filter((w) => w.status === 'Active').length;

  // Task completion & failure rates
  const totalTasks = filteredTasks.length;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 1000) / 10 : null;
  const failureRate = totalTasks > 0 ? Math.round((failedTasks / totalTasks) * 1000) / 10 : null;

  const execDurations: number[] = [
    ...filteredExecLogs.map((l) => l.latencyMs).filter((n): n is number => typeof n === 'number' && n > 0),
    ...filteredWfExecs.map((e) => e.durationMs).filter((n) => typeof n === 'number' && n > 0),
  ];
  const avgExecutionMs = avg(execDurations);

  // Tasks by project
  const byProjMap = new Map<
    string,
    { projectId: string; projectName: string; total: number; completed: number; failed: number; running: number; pending: number }
  >();
  for (const t of filteredTasks) {
    const pid = t.projectId || 'unassigned';
    const pname = pid === 'unassigned' ? 'No Project Assigned' : projectNameById.get(pid) || pid;
    const row = byProjMap.get(pid) || {
      projectId: pid,
      projectName: pname,
      total: 0,
      completed: 0,
      failed: 0,
      running: 0,
      pending: 0,
    };
    row.total++;
    if (isCompletedTaskStatus(t.status)) row.completed++;
    else if (isFailedTaskStatus(t.status)) row.failed++;
    else if (isRunningTaskStatus(t.status)) row.running++;
    else row.pending++;
    byProjMap.set(pid, row);
  }

  // Tasks by agent & Agent performance (NO unsupported scores)
  const taskDurationsByAgent = new Map<string, number[]>();
  const lastLogByAgent = new Map<string, string>();
  const errorsByAgent = new Map<string, { message: string; taskTitle: string; timestamp: string }[]>();

  for (const log of filteredExecLogs) {
    if (typeof log.latencyMs === 'number' && log.latencyMs > 0) {
      const arr = taskDurationsByAgent.get(log.agentId) || [];
      arr.push(log.latencyMs);
      taskDurationsByAgent.set(log.agentId, arr);
    }
    const prevTs = lastLogByAgent.get(log.agentId);
    if (!prevTs || log.timestamp > prevTs) {
      lastLogByAgent.set(log.agentId, log.timestamp);
    }
    if (log.status === 'Failed' || log.status === 'Blocked') {
      const errs = errorsByAgent.get(log.agentId) || [];
      errs.push({
        message: safeStr(log.errorDetail || log.message, 220),
        taskTitle: safeStr(log.taskTitle, 120),
        timestamp: log.timestamp,
      });
      errorsByAgent.set(log.agentId, errs);
    }
  }

  const agentPerformance = filteredAgents.map((agent) => {
    const aTasks = filteredTasks.filter((t) => t.assigneeType === 'agent' && t.assigneeId === agent.id);
    const aCompleted = aTasks.filter((t) => isCompletedTaskStatus(t.status)).length;
    const aFailed = aTasks.filter((t) => isFailedTaskStatus(t.status)).length;
    const aRunning = aTasks.filter((t) => t.status === 'Running').length;
    const aInProgress = aTasks.filter((t) => isRunningTaskStatus(t.status)).length;
    const aQueued = aTasks.filter((t) => isQueuedTaskStatus(t.status)).length;
    const avgDur = avg(taskDurationsByAgent.get(agent.id) || []);
    const recentErrors = (errorsByAgent.get(agent.id) || [])
      .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
      .slice(0, 5);

    return {
      agentId: agent.id,
      name: agent.name,
      role: agent.role,
      department: agent.department,
      configuredStatus: agent.status,
      presenceTrackingSupported: false as const,
      presenceLabel:
        aRunning > 0
          ? `Executing task (${aRunning})`
          : `Configured: ${agent.status} · No live presence`,
      assignedTasks: aTasks.length,
      queuedTasks: aQueued,
      runningTasks: aInProgress,
      completedTasks: aCompleted,
      failedTasks: aFailed,
      avgExecutionMs: avgDur,
      lastExecutionAt: lastLogByAgent.get(agent.id) || null,
      recentErrors,
    };
  });

  const tasksByAgent = agentPerformance.map((ap) => ({
    agentId: ap.agentId,
    agentName: ap.name,
    total: ap.assignedTasks,
    completed: ap.completedTasks,
    failed: ap.failedTasks,
    running: ap.runningTasks,
    avgDurationMs: ap.avgExecutionMs,
  }));

  // Daily activity buckets (last 14 days within selected bounds, strictly from real timestamps)
  const dailyMap = new Map<
    string,
    { date: string; tasksCompleted: number; tasksFailed: number; workflowRuns: number; workflowFailed: number }
  >();
  const dayCount = bounds.preset === '7d' ? 7 : 14;
  for (let i = dayCount - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d, tasksCompleted: 0, tasksFailed: 0, workflowRuns: 0, workflowFailed: 0 });
  }
  for (const t of filteredTasks) {
    const day = (t.createdAt || '').slice(0, 10);
    const bucket = dailyMap.get(day);
    if (!bucket) continue;
    if (isCompletedTaskStatus(t.status)) bucket.tasksCompleted++;
    if (isFailedTaskStatus(t.status)) bucket.tasksFailed++;
  }
  for (const e of filteredWfExecs) {
    const day = (e.startedAt || '').slice(0, 10);
    const bucket = dailyMap.get(day);
    if (!bucket) continue;
    bucket.workflowRuns++;
    if (e.status === 'Failed' || e.status === 'Blocked' || e.status === 'Rejected') {
      bucket.workflowFailed++;
    }
  }

  // Weekly comparison (last 7d vs previous 7d — always computed from real full workspace records)
  const nowMs = Date.now();
  const weekMs = 7 * 86_400_000;
  const curStart = nowMs - weekMs;
  const prevStart = nowMs - 2 * weekMs;

  const currentCompleted = rawTasks.filter((t) => inRange(t.createdAt, curStart, nowMs) && isCompletedTaskStatus(t.status)).length;
  const previousCompleted = rawTasks.filter((t) => inRange(t.createdAt, prevStart, curStart - 1) && isCompletedTaskStatus(t.status)).length;
  const currentFailed = rawTasks.filter((t) => inRange(t.createdAt, curStart, nowMs) && isFailedTaskStatus(t.status)).length;
  const previousFailed = rawTasks.filter((t) => inRange(t.createdAt, prevStart, curStart - 1) && isFailedTaskStatus(t.status)).length;
  const currentWf = wfState.workflow_executions.filter((e) => inRange(e.startedAt, curStart, nowMs)).length;
  const previousWf = wfState.workflow_executions.filter((e) => inRange(e.startedAt, prevStart, curStart - 1)).length;

  // Automation analytics
  const wfSuccessful = filteredWfExecs.filter((e) => e.status === 'Completed').length;
  const wfFailed = filteredWfExecs.filter((e) => e.status === 'Failed' || e.status === 'Blocked' || e.status === 'Rejected').length;
  const wfCancelled = filteredWfExecs.filter((e) => e.status === 'Cancelled').length;
  const wfPaused = filteredWfExecs.filter((e) => e.status === 'Paused').length;
  const wfWaiting = filteredWfExecs.filter((e) => e.status === 'Waiting Approval').length;
  const totalRetries = filteredWfExecs.reduce((sum, e) => sum + (e.retryCount || 0), 0);
  const wfAvgDur = avg(filteredWfExecs.map((e) => e.durationMs));
  const lastWfExec = wfState.workflow_executions[0]?.startedAt || null;

  const executionsView = filteredWfExecs.slice(0, 60).map((e) => {
    const steps = stepsByExec.get(e.id) || [];
    return {
      id: e.id,
      workflowId: e.workflowId,
      workflowName: e.workflowName,
      triggerEvent: e.triggerEvent,
      executionMode: e.executionMode,
      status: e.status,
      retryCount: e.retryCount || 0,
      maxRetries: e.maxRetries || 0,
      durationMs: e.durationMs || 0,
      stepsTotal: steps.length,
      stepsCompleted: steps.filter((s) => s.status === 'Completed').length,
      stepsFailed: steps.filter((s) => s.status === 'Failed' || s.status === 'Blocked').length,
      errorMessage: e.errorMessage || null,
      actorName: e.actorName || 'Workspace User',
      startedAt: e.startedAt,
      completedAt: e.completedAt || null,
      canPause: e.status === 'Running',
      canResume: e.status === 'Paused',
      canCancel: e.status !== 'Completed' && e.status !== 'Cancelled',
      canRetry: e.status === 'Failed' || e.status === 'Blocked',
    };
  });

  // Live monitoring queues (strictly real statuses, zero fake runs)
  const currentlyExecutingTasks = filteredTasks
    .filter((t) => isRunningTaskStatus(t.status))
    .map((t) => ({
      id: t.id,
      title: t.title,
      assigneeName: t.assigneeName,
      projectId: t.projectId || null,
      status: t.status,
      priority: t.priority,
      startedOrUpdatedAt: t.createdAt,
    }));

  const queuedTasks = filteredTasks
    .filter((t) => isQueuedTaskStatus(t.status))
    .slice(0, 40)
    .map((t) => ({
      id: t.id,
      title: t.title,
      assigneeName: t.assigneeName,
      assigneeId: t.assigneeId,
      projectId: t.projectId || null,
      status: t.status,
      priority: t.priority,
    }));

  const failedExecutions: CommandCenterSnapshot['monitoring']['failedExecutions'] = [
    ...filteredWfExecs
      .filter((e) => e.status === 'Failed' || e.status === 'Blocked')
      .slice(0, 20)
      .map((e) => ({
        id: e.id,
        kind: 'workflow' as const,
        title: e.workflowName,
        actorOrAgent: e.actorName || 'Workflow Engine',
        errorMessage: e.errorMessage || `Workflow execution ended with status ${e.status}.`,
        timestamp: e.completedAt || e.startedAt,
        canRetry: true,
      })),
    ...filteredTasks
      .filter((t) => isFailedTaskStatus(t.status))
      .slice(0, 20)
      .map((t) => ({
        id: t.id,
        kind: 'task' as const,
        title: t.title,
        actorOrAgent: t.assigneeName,
        errorMessage: t.errorMessage || `Task status: ${t.status}.`,
        timestamp: t.createdAt,
        canRetry: t.assigneeType === 'agent',
      })),
  ].sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));

  const pendingApprovalsList: CommandCenterSnapshot['monitoring']['pendingApprovals'] = [
    ...pendingWfApprovals.map((a) => ({
      id: a.id,
      kind: 'workflow' as const,
      title: `${a.workflowName} — ${a.nodeLabel}`,
      detail: a.comments || `Awaiting ${a.reviewerRole} review.`,
      requestedAt: a.requestedAt,
      reviewerRole: a.reviewerRole,
    })),
    ...pendingTaskApprovals.map((t) => ({
      id: t.id,
      kind: 'task' as const,
      title: t.title,
      detail: `Assigned to ${t.assigneeName} · Status: ${t.status}`,
      requestedAt: t.createdAt,
      reviewerRole: 'Reviewer',
    })),
  ].sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));

  // Combined recent real activity feed
  const recentActivity: ActivityFeedItem[] = [
    ...wfState.workflow_executions.slice(0, 15).map((e) => ({
      id: `wf-${e.id}`,
      source: 'workflow' as const,
      title: e.workflowName,
      status: e.status,
      detail: `${e.triggerEvent} · ${e.durationMs}ms · retries: ${e.retryCount || 0}`,
      actor: e.actorName || 'Workflow Engine',
      timestamp: e.completedAt || e.startedAt,
    })),
    ...filteredExecLogs.slice(0, 15).map((l) => ({
      id: `tl-${l.id}`,
      source: 'task_log' as const,
      title: l.taskTitle,
      status: l.status,
      detail: l.message,
      actor: l.agentName,
      timestamp: l.timestamp,
    })),
    ...aiMetrics.recentRequests.slice(0, 10).map((r) => ({
      id: `ai-${r.requestId}`,
      source: 'ai_engine' as const,
      title: `${r.operation} (${r.model})`,
      status: r.status,
      detail: `${r.latencyMs}ms · est. tokens: ${r.estimatedInputTokens + r.estimatedOutputTokens}`,
      actor: r.agentName,
      timestamp: r.timestamp,
    })),
    ...integrationLogs.slice(0, 10).map((il) => ({
      id: `il-${il.id}`,
      source: 'integration' as const,
      title: il.integrationName,
      status: il.status,
      detail: il.summary,
      actor: il.actorName,
      timestamp: il.createdAt,
    })),
    ...auditLogs.slice(0, 10).map((al) => ({
      id: `aud-${al.id}`,
      source: 'audit' as const,
      title: al.action.replace(/_/g, ' '),
      status: al.outcome,
      detail: al.detail,
      actor: al.actorName,
      timestamp: al.timestamp,
    })),
  ]
    .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
    .slice(0, 35);

  return {
    workspaceId,
    generatedAt: new Date().toISOString(),
    appliedFilters: {
      dateRange: bounds.preset,
      startDate: bounds.startDateIso,
      endDate: bounds.endDateIso,
      teamId: teamFilter,
      projectId: projectFilter,
      agentId: agentFilter,
    },
    capabilities: {
      presenceTrackingSupported: false,
      presenceNote: 'Real-time agent presence heartbeats are not enabled. Agents show their configured status or active task execution only.',
      backgroundSchedulerActive: false,
      schedulerNote: wfState.schedulerInfo.note,
      aiQueueActive: Boolean(aiMetrics.queueActive),
      aiQueueWaiting: aiMetrics.queueWaiting || 0,
      serverAuthoritativeSources: [
        'Workflow Engine (executions, steps, approvals, schedules)',
        'AI Execution Queue & Metrics',
        'Integrations Center Redacted Logs',
        'Command Center Audit Log',
      ],
    },
    kpis: {
      totalTeams: teams.length,
      activeAgents,
      totalAgents: filteredAgents.length,
      runningTasks,
      completedTasks,
      failedTasks,
      pendingApprovals: pendingApprovalsList.length,
      activeAutomations: activeWorkflowsCount,
      totalWorkflows: wfState.workflows.length,
    },
    taskAnalytics: {
      totalTasks,
      completedTasks,
      failedTasks,
      runningTasks,
      pendingTasks,
      completionRate,
      failureRate,
      avgExecutionMs,
      timedRunsCount: execDurations.length,
      tasksByProject: [...byProjMap.values()].sort((a, b) => b.total - a.total),
      tasksByAgent: [...tasksByAgent].sort((a, b) => b.total - a.total),
      dailyActivity: [...dailyMap.values()],
      weeklyComparison: {
        label: 'Last 7 days vs prior 7 days',
        currentCompleted,
        previousCompleted,
        completedDelta: currentCompleted - previousCompleted,
        currentFailed,
        previousFailed,
        currentWorkflowRuns: currentWf,
        previousWorkflowRuns: previousWf,
        workflowRunsDelta: currentWf - previousWf,
      },
    },
    automationAnalytics: {
      totalWorkflows: wfState.workflows.length,
      activeWorkflows: activeWorkflowsCount,
      totalRuns: filteredWfExecs.length,
      successfulRuns: wfSuccessful,
      failedRuns: wfFailed,
      cancelledRuns: wfCancelled,
      pausedRuns: wfPaused,
      waitingApprovalRuns: wfWaiting,
      totalRetries,
      avgDurationMs: wfAvgDur,
      lastExecutionAt: lastWfExec,
      backgroundSchedulerActive: false,
      schedules: wfState.workflow_schedules.map((s) => ({
        id: s.id,
        workflowId: s.workflowId,
        workflowName: s.workflowName,
        frequency: s.frequency,
        status: s.status,
        timezone: s.timezone,
        lastRunAt: s.lastRunAt || null,
        nextRunAt: s.nextRunAt || null,
        calculatedOnly: true as const,
      })),
      executions: executionsView,
    },
    agentPerformance,
    monitoring: {
      currentlyExecutingTasks,
      queuedTasks,
      failedExecutions,
      pendingApprovals: pendingApprovalsList,
    },
    recentActivity,
    auditLogs,
  };
}

function csvCell(val: unknown): string {
  let s = val === null || val === undefined ? '' : String(val);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export function buildCommandCenterCsv(
  snapshot: CommandCenterSnapshot,
  dataset: ExportDatasetKind,
  rawTasks: IncomingTaskSummary[] = []
): { filename: string; csv: string; rowCount: number } {
  const stamp = new Date().toISOString().slice(0, 10);
  const safeWs = snapshot.workspaceId.replace(/[^a-zA-Z0-9_-]/g, '');

  if (dataset === 'tasks') {
    const header = ['Task ID', 'Title', 'Status', 'Priority', 'Assignee', 'Assignee Type', 'Project ID', 'Attempts', 'Created At', 'Error'];
    const scoped = rawTasks.filter((t) => t.workspaceId === snapshot.workspaceId);
    const rows = scoped.map((t) => [
      t.id,
      t.title,
      t.status,
      t.priority,
      t.assigneeName,
      t.assigneeType,
      t.projectId || '',
      t.attempts ?? 0,
      t.createdAt,
      t.errorMessage || '',
    ]);
    return {
      filename: `taskverse-${safeWs}-tasks-${stamp}.csv`,
      csv: [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'),
      rowCount: rows.length,
    };
  }

  if (dataset === 'workflows') {
    const header = ['Execution ID', 'Workflow', 'Trigger', 'Mode', 'Status', 'Retries', 'Duration (ms)', 'Steps Completed', 'Steps Failed', 'Actor', 'Started At', 'Error'];
    const rows = snapshot.automationAnalytics.executions.map((e) => [
      e.id,
      e.workflowName,
      e.triggerEvent,
      e.executionMode,
      e.status,
      e.retryCount,
      e.durationMs,
      e.stepsCompleted,
      e.stepsFailed,
      e.actorName,
      e.startedAt,
      e.errorMessage || '',
    ]);
    return {
      filename: `taskverse-${safeWs}-workflows-${stamp}.csv`,
      csv: [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'),
      rowCount: rows.length,
    };
  }

  if (dataset === 'agents') {
    const header = ['Agent ID', 'Name', 'Role', 'Department', 'Configured Status', 'Assigned Tasks', 'Queued', 'Running', 'Completed', 'Failed', 'Avg Duration (ms)', 'Last Execution'];
    const rows = snapshot.agentPerformance.map((a) => [
      a.agentId,
      a.name,
      a.role,
      a.department,
      a.configuredStatus,
      a.assignedTasks,
      a.queuedTasks,
      a.runningTasks,
      a.completedTasks,
      a.failedTasks,
      a.avgExecutionMs ?? '',
      a.lastExecutionAt || '',
    ]);
    return {
      filename: `taskverse-${safeWs}-agents-${stamp}.csv`,
      csv: [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'),
      rowCount: rows.length,
    };
  }

  if (dataset === 'audit') {
    const header = ['Timestamp', 'Actor', 'Role', 'Action', 'Target Type', 'Target ID', 'Outcome', 'Detail'];
    const rows = snapshot.auditLogs.map((l) => [
      l.timestamp,
      l.actorName,
      l.actorRole,
      l.action,
      l.targetType,
      l.targetId,
      l.outcome,
      l.detail,
    ]);
    return {
      filename: `taskverse-${safeWs}-audit-${stamp}.csv`,
      csv: [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'),
      rowCount: rows.length,
    };
  }

  const header = ['Metric', 'Value'];
  const rows: [string, string | number][] = [
    ['Workspace ID', snapshot.workspaceId],
    ['Date Range', snapshot.appliedFilters.dateRange],
    ['Generated At', snapshot.generatedAt],
    ['Total AI Teams', snapshot.kpis.totalTeams],
    ['Active Agents', snapshot.kpis.activeAgents],
    ['Total Agents', snapshot.kpis.totalAgents],
    ['Running Tasks', snapshot.kpis.runningTasks],
    ['Completed Tasks', snapshot.kpis.completedTasks],
    ['Failed Tasks', snapshot.kpis.failedTasks],
    ['Pending Approvals', snapshot.kpis.pendingApprovals],
    ['Active Automations', snapshot.kpis.activeAutomations],
    ['Task Completion Rate (%)', snapshot.taskAnalytics.completionRate ?? 'N/A'],
    ['Task Failure Rate (%)', snapshot.taskAnalytics.failureRate ?? 'N/A'],
    ['Avg Execution Duration (ms)', snapshot.taskAnalytics.avgExecutionMs ?? 'N/A'],
    ['Workflow Runs', snapshot.automationAnalytics.totalRuns],
    ['Workflow Successful Runs', snapshot.automationAnalytics.successfulRuns],
    ['Workflow Failed Runs', snapshot.automationAnalytics.failedRuns],
    ['Workflow Total Retries', snapshot.automationAnalytics.totalRetries],
  ];
  return {
    filename: `taskverse-${safeWs}-overview-${stamp}.csv`,
    csv: [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'),
    rowCount: rows.length,
  };
}
