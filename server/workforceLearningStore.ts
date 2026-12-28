import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredQualityCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface StoredQualityEvaluation {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId: string;
  agentName: string;
  agentRole: string;
  requirements: string;
  outputSnippet: string;
  mode: 'deterministic' | 'ai_assisted';
  isSimulatedOutput: boolean;
  score: number;
  status: 'Passed' | 'Needs Review' | 'Failed';
  checks: StoredQualityCheck[];
  missingItems: string[];
  errorsFound: string[];
  incompleteAspects: string[];
  explanation: string;
  evaluatedBy: string;
  createdAt: string;
}

export type StoredFeedbackDecision =
  | 'Approved'
  | 'Rejected'
  | 'Changes Requested'
  | 'Correction';

export interface StoredFeedbackEntry {
  id: string;
  workspaceId: string;
  taskId: string;
  taskTitle: string;
  agentId: string;
  agentName: string;
  decision: StoredFeedbackDecision;
  notes: string;
  revisionInstructions?: string;
  aiConclusion?: string;
  correctedConclusion?: string;
  pinnedToMemory: boolean;
  memoryEntryId?: string;
  reviewerName: string;
  reviewerRole: string;
  createdAt: string;
}

export interface StoredImprovementProposal {
  id: string;
  workspaceId: string;
  kind: 'instruction_update' | 'task_reassignment' | 'guardrail_note';
  targetAgentId: string;
  targetAgentName: string;
  suggestedAgentId?: string;
  suggestedAgentName?: string;
  title: string;
  rationale: string;
  evidenceCount: number;
  proposedInstruction?: string;
  status: 'Pending Approval' | 'Approved & Applied' | 'Rejected';
  createdBy: string;
  decidedBy?: string;
  decidedRole?: string;
  decisionNote?: string;
  appliedMemoryId?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface StoredWeeklyReport {
  id: string;
  workspaceId: string;
  weekStart: string;
  weekEnd: string;
  generatedAt: string;
  generatedBy: string;
  mode: 'deterministic';
  summary: string;
  totalEvaluated: number;
  averageScore: number | null;
  previousWeekAverageScore: number | null;
  scoreDelta: number | null;
  totalFeedback: number;
  approvalRate: number | null;
  failureCount: number;
  recurringProblems: string[];
  improvements: string[];
  unresolvedIssues: string[];
  agentHighlights: {
    agentId: string;
    agentName: string;
    evaluations: number;
    avgScore: number | null;
    approvals: number;
    rejections: number;
  }[];
}

export interface StoredActivityLog {
  id: string;
  workspaceId: string;
  actor: string;
  actorRole: string;
  action: string;
  category: 'evaluation' | 'feedback' | 'correction' | 'proposal' | 'approval' | 'report';
  detail: string;
  timestamp: string;
}

export interface ComputedAgentPerformance {
  agentId: string;
  agentName: string;
  totalEvaluations: number;
  averageQualityScore: number | null;
  passedCount: number;
  needsReviewCount: number;
  failedEvalCount: number;
  approvalCount: number;
  rejectionCount: number;
  revisionCount: number;
  correctionCount: number;
  approvalRate: number | null;
  strengths: string[];
  weaknesses: string[];
  recurringFailures: string[];
  recommendedTaskHints: string[];
}

interface WorkforceLearningStoreShape {
  evaluations: StoredQualityEvaluation[];
  feedback: StoredFeedbackEntry[];
  proposals: StoredImprovementProposal[];
  weeklyReports: StoredWeeklyReport[];
  activityLogs: StoredActivityLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'workforce-learning.json');
const MAX_PER_COLLECTION = 500;

let storeCache: WorkforceLearningStoreShape | null = null;

function ensureLoaded(): WorkforceLearningStoreShape {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<WorkforceLearningStoreShape>;
      storeCache = {
        evaluations: Array.isArray(parsed.evaluations) ? parsed.evaluations : [],
        feedback: Array.isArray(parsed.feedback) ? parsed.feedback : [],
        proposals: Array.isArray(parsed.proposals) ? parsed.proposals : [],
        weeklyReports: Array.isArray(parsed.weeklyReports) ? parsed.weeklyReports : [],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
      };
      return storeCache;
    }
  } catch {
    // fallback to clean store if unreadable
  }
  storeCache = {
    evaluations: [],
    feedback: [],
    proposals: [],
    weeklyReports: [],
    activityLogs: [],
  };
  return storeCache;
}

function persistStore(): void {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(storeCache, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal on ephemeral/read-only filesystems
  }
}

function clean(val: unknown, maxLen: number): string {
  return typeof val === 'string'
    ? val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen)
    : '';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function appendLearningActivity(entry: {
  workspaceId: string;
  actor: string;
  actorRole: string;
  action: string;
  category: StoredActivityLog['category'];
  detail: string;
}): StoredActivityLog {
  const store = ensureLoaded();
  const item: StoredActivityLog = {
    id: makeId('lalog'),
    workspaceId: clean(entry.workspaceId, 80),
    actor: clean(entry.actor, 80) || 'Member',
    actorRole: clean(entry.actorRole, 40) || 'Member',
    action: clean(entry.action, 160),
    category: entry.category,
    detail: clean(entry.detail, 400),
    timestamp: new Date().toISOString(),
  };
  store.activityLogs.unshift(item);
  if (store.activityLogs.length > MAX_PER_COLLECTION) {
    store.activityLogs.splice(MAX_PER_COLLECTION);
  }
  persistStore();
  return item;
}

export function saveQualityEvaluation(
  input: Omit<StoredQualityEvaluation, 'id' | 'createdAt'>
): StoredQualityEvaluation {
  const store = ensureLoaded();
  const record: StoredQualityEvaluation = {
    id: makeId('eval'),
    workspaceId: clean(input.workspaceId, 80),
    taskId: clean(input.taskId, 100),
    taskTitle: clean(input.taskTitle, 200),
    agentId: clean(input.agentId, 80),
    agentName: clean(input.agentName, 80) || 'AI Agent',
    agentRole: clean(input.agentRole, 80) || 'Specialist',
    requirements: clean(input.requirements, 2000),
    outputSnippet: clean(input.outputSnippet, 1000),
    mode: input.mode === 'ai_assisted' ? 'ai_assisted' : 'deterministic',
    isSimulatedOutput: Boolean(input.isSimulatedOutput),
    score: Math.max(0, Math.min(100, Math.round(Number(input.score) || 0))),
    status: input.status,
    checks: Array.isArray(input.checks) ? input.checks.slice(0, 12) : [],
    missingItems: Array.isArray(input.missingItems)
      ? input.missingItems.map((x) => clean(x, 220)).filter(Boolean).slice(0, 10)
      : [],
    errorsFound: Array.isArray(input.errorsFound)
      ? input.errorsFound.map((x) => clean(x, 220)).filter(Boolean).slice(0, 10)
      : [],
    incompleteAspects: Array.isArray(input.incompleteAspects)
      ? input.incompleteAspects.map((x) => clean(x, 220)).filter(Boolean).slice(0, 10)
      : [],
    explanation: clean(input.explanation, 800),
    evaluatedBy: clean(input.evaluatedBy, 80) || 'Member',
    createdAt: new Date().toISOString(),
  };
  store.evaluations.unshift(record);
  if (store.evaluations.length > MAX_PER_COLLECTION) {
    store.evaluations.splice(MAX_PER_COLLECTION);
  }
  persistStore();
  return record;
}

export function saveFeedbackEntry(
  input: Omit<StoredFeedbackEntry, 'id' | 'createdAt'>
): StoredFeedbackEntry {
  const store = ensureLoaded();
  const validDecisions = new Set<StoredFeedbackDecision>([
    'Approved',
    'Rejected',
    'Changes Requested',
    'Correction',
  ]);
  const record: StoredFeedbackEntry = {
    id: makeId('fb'),
    workspaceId: clean(input.workspaceId, 80),
    taskId: clean(input.taskId, 100),
    taskTitle: clean(input.taskTitle, 200),
    agentId: clean(input.agentId, 80),
    agentName: clean(input.agentName, 80) || 'AI Agent',
    decision: validDecisions.has(input.decision) ? input.decision : 'Changes Requested',
    notes: clean(input.notes, 1000),
    revisionInstructions: clean(input.revisionInstructions, 1200) || undefined,
    aiConclusion: clean(input.aiConclusion, 800) || undefined,
    correctedConclusion: clean(input.correctedConclusion, 800) || undefined,
    pinnedToMemory: Boolean(input.pinnedToMemory),
    memoryEntryId: clean(input.memoryEntryId, 80) || undefined,
    reviewerName: clean(input.reviewerName, 80) || 'Member',
    reviewerRole: clean(input.reviewerRole, 40) || 'Member',
    createdAt: new Date().toISOString(),
  };
  store.feedback.unshift(record);
  if (store.feedback.length > MAX_PER_COLLECTION) {
    store.feedback.splice(MAX_PER_COLLECTION);
  }
  persistStore();
  return record;
}

export function saveImprovementProposal(
  input: Omit<StoredImprovementProposal, 'id' | 'createdAt' | 'status'>
): StoredImprovementProposal {
  const store = ensureLoaded();
  const record: StoredImprovementProposal = {
    id: makeId('prop'),
    workspaceId: clean(input.workspaceId, 80),
    kind: input.kind,
    targetAgentId: clean(input.targetAgentId, 80),
    targetAgentName: clean(input.targetAgentName, 80) || 'AI Agent',
    suggestedAgentId: clean(input.suggestedAgentId, 80) || undefined,
    suggestedAgentName: clean(input.suggestedAgentName, 80) || undefined,
    title: clean(input.title, 160),
    rationale: clean(input.rationale, 800),
    evidenceCount: Math.max(1, Math.round(Number(input.evidenceCount) || 1)),
    proposedInstruction: clean(input.proposedInstruction, 1000) || undefined,
    status: 'Pending Approval',
    createdBy: clean(input.createdBy, 80) || 'Member',
    createdAt: new Date().toISOString(),
  };
  store.proposals.unshift(record);
  if (store.proposals.length > MAX_PER_COLLECTION) {
    store.proposals.splice(MAX_PER_COLLECTION);
  }
  persistStore();
  return record;
}

export function decideImprovementProposal(input: {
  workspaceId: string;
  proposalId: string;
  decision: 'approve' | 'reject';
  decidedBy: string;
  decidedRole: string;
  decisionNote?: string;
  appliedMemoryId?: string;
}): StoredImprovementProposal | null {
  const store = ensureLoaded();
  const idx = store.proposals.findIndex(
    (p) => p.id === input.proposalId && p.workspaceId === input.workspaceId
  );
  if (idx < 0) return null;
  const existing = store.proposals[idx];
  if (existing.status !== 'Pending Approval') {
    return existing;
  }
  const updated: StoredImprovementProposal = {
    ...existing,
    status: input.decision === 'approve' ? 'Approved & Applied' : 'Rejected',
    decidedBy: clean(input.decidedBy, 80) || 'Owner',
    decidedRole: clean(input.decidedRole, 40) || 'Owner',
    decisionNote: clean(input.decisionNote, 400) || undefined,
    appliedMemoryId: clean(input.appliedMemoryId, 80) || undefined,
    decidedAt: new Date().toISOString(),
  };
  store.proposals[idx] = updated;
  persistStore();
  return updated;
}

export function saveWeeklyReport(
  input: Omit<StoredWeeklyReport, 'id' | 'generatedAt'>
): StoredWeeklyReport {
  const store = ensureLoaded();
  const record: StoredWeeklyReport = {
    ...input,
    id: makeId('wrep'),
    workspaceId: clean(input.workspaceId, 80),
    generatedAt: new Date().toISOString(),
  };
  store.weeklyReports.unshift(record);
  if (store.weeklyReports.length > 100) {
    store.weeklyReports.splice(100);
  }
  persistStore();
  return record;
}

export function listWorkspaceLearningData(workspaceId: string) {
  const ws = clean(workspaceId, 80);
  const store = ensureLoaded();
  const evaluations = store.evaluations.filter((e) => e.workspaceId === ws);
  const feedback = store.feedback.filter((f) => f.workspaceId === ws);
  const proposals = store.proposals.filter((p) => p.workspaceId === ws);
  const weeklyReports = store.weeklyReports.filter((r) => r.workspaceId === ws);
  const activityLogs = store.activityLogs.filter((l) => l.workspaceId === ws);
  return { evaluations, feedback, proposals, weeklyReports, activityLogs };
}

export function computeAgentPerformance(workspaceId: string): ComputedAgentPerformance[] {
  const { evaluations, feedback } = listWorkspaceLearningData(workspaceId);
  const byAgent = new Map<
    string,
    {
      agentId: string;
      agentName: string;
      evals: StoredQualityEvaluation[];
      fbs: StoredFeedbackEntry[];
    }
  >();

  for (const ev of evaluations) {
    const key = ev.agentId || ev.agentName;
    if (!key) continue;
    const entry = byAgent.get(key) || {
      agentId: ev.agentId || key,
      agentName: ev.agentName || key,
      evals: [],
      fbs: [],
    };
    entry.evals.push(ev);
    byAgent.set(key, entry);
  }

  for (const fb of feedback) {
    const key = fb.agentId || fb.agentName;
    if (!key) continue;
    const entry = byAgent.get(key) || {
      agentId: fb.agentId || key,
      agentName: fb.agentName || key,
      evals: [],
      fbs: [],
    };
    entry.fbs.push(fb);
    byAgent.set(key, entry);
  }

  const results: ComputedAgentPerformance[] = [];
  for (const group of byAgent.values()) {
    const totalEvaluations = group.evals.length;
    const averageQualityScore =
      totalEvaluations > 0
        ? Math.round(group.evals.reduce((sum, e) => sum + e.score, 0) / totalEvaluations)
        : null;
    const passedCount = group.evals.filter((e) => e.status === 'Passed').length;
    const needsReviewCount = group.evals.filter((e) => e.status === 'Needs Review').length;
    const failedEvalCount = group.evals.filter((e) => e.status === 'Failed').length;

    const approvalCount = group.fbs.filter((f) => f.decision === 'Approved').length;
    const rejectionCount = group.fbs.filter((f) => f.decision === 'Rejected').length;
    const revisionCount = group.fbs.filter((f) => f.decision === 'Changes Requested').length;
    const correctionCount = group.fbs.filter((f) => f.decision === 'Correction').length;
    const decisionTotal = approvalCount + rejectionCount + revisionCount;
    const approvalRate =
      decisionTotal > 0 ? Math.round((approvalCount / decisionTotal) * 100) : null;

    // Count passed vs failed check labels to derive factual strengths & weaknesses
    const passedLabels = new Map<string, number>();
    const failedLabels = new Map<string, number>();
    const taskHintWords = new Map<string, number>();

    for (const ev of group.evals) {
      for (const ch of ev.checks) {
        if (ch.passed) passedLabels.set(ch.label, (passedLabels.get(ch.label) || 0) + 1);
        else failedLabels.set(ch.label, (failedLabels.get(ch.label) || 0) + 1);
      }
      if (ev.score >= 75) {
        const words = ev.taskTitle
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 4);
        for (const w of new Set(words).values()) {
          taskHintWords.set(w, (taskHintWords.get(w) || 0) + 1);
        }
      }
    }

    const strengths = Array.from(passedLabels.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([label, count]) => `${label} (${count}×)`);
    if (approvalCount > 0) {
      strengths.unshift(`${approvalCount} human-approved deliverable(s)`);
    }

    const weaknesses = Array.from(failedLabels.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([label, count]) => `${label} failed (${count}×)`);
    if (rejectionCount > 0) {
      weaknesses.push(`${rejectionCount} rejected deliverable(s)`);
    }
    if (correctionCount > 0) {
      weaknesses.push(`${correctionCount} corrected conclusion(s)`);
    }

    const recurringFailures = Array.from(failedLabels.entries())
      .filter(([, count]) => count >= 2)
      .map(([label, count]) => `${label} (${count} occurrences)`);

    if (rejectionCount + revisionCount >= 2) {
      recurringFailures.push(
        `Repeated revisions/rejections (${rejectionCount + revisionCount} times)`
      );
    }

    const recommendedTaskHints = Array.from(taskHintWords.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([w]) => w);

    results.push({
      agentId: group.agentId,
      agentName: group.agentName,
      totalEvaluations,
      averageQualityScore,
      passedCount,
      needsReviewCount,
      failedEvalCount,
      approvalCount,
      rejectionCount,
      revisionCount,
      correctionCount,
      approvalRate,
      strengths: strengths.slice(0, 4),
      weaknesses: weaknesses.slice(0, 4),
      recurringFailures,
      recommendedTaskHints,
    });
  }

  return results.sort((a, b) => (b.averageQualityScore ?? -1) - (a.averageQualityScore ?? -1));
}

export function generatePendingProposalsFromEvidence(
  workspaceId: string,
  createdBy: string
): StoredImprovementProposal[] {
  const perf = computeAgentPerformance(workspaceId);
  const { proposals } = listWorkspaceLearningData(workspaceId);
  const existingTitles = new Set(
    proposals
      .filter((p) => p.status === 'Pending Approval')
      .map((p) => `${p.targetAgentId}:${p.title}`)
  );

  const created: StoredImprovementProposal[] = [];
  const bestCandidate = perf.find(
    (p) => p.totalEvaluations >= 1 && (p.averageQualityScore ?? 0) >= 80
  );

  for (const ag of perf) {
    if (ag.recurringFailures.length > 0) {
      const title = `Address recurring quality gaps for ${ag.agentName}`;
      if (!existingTitles.has(`${ag.agentId}:${title}`)) {
        const proposal = saveImprovementProposal({
          workspaceId,
          kind: 'instruction_update',
          targetAgentId: ag.agentId,
          targetAgentName: ag.agentName,
          title,
          rationale: `Detected recurring issues from recorded evaluations/feedback: ${ag.recurringFailures.join('; ')}.`,
          evidenceCount: ag.failedEvalCount + ag.rejectionCount + ag.revisionCount + ag.correctionCount,
          proposedInstruction: `Before finalizing any deliverable, verify every explicit requirement in the prompt, eliminate placeholders, avoid claiming unverified external actions, and address: ${ag.recurringFailures.join(', ')}.`,
          createdBy,
        });
        created.push(proposal);
      }
    } else if (ag.correctionCount >= 1) {
      const title = `Incorporate human corrections for ${ag.agentName}`;
      if (!existingTitles.has(`${ag.agentId}:${title}`)) {
        const proposal = saveImprovementProposal({
          workspaceId,
          kind: 'guardrail_note',
          targetAgentId: ag.agentId,
          targetAgentName: ag.agentName,
          title,
          rationale: `${ag.correctionCount} human correction(s) recorded on AI conclusions for ${ag.agentName}. Review and approve adding a verification guardrail.`,
          evidenceCount: ag.correctionCount,
          proposedInstruction: `Double-check factual conclusions against pinned workspace corrections and explicitly flag assumptions needing human review.`,
          createdBy,
        });
        created.push(proposal);
      }
    }

    if (
      bestCandidate &&
      bestCandidate.agentId !== ag.agentId &&
      ag.averageQualityScore !== null &&
      ag.averageQualityScore < 65 &&
      (bestCandidate.averageQualityScore ?? 0) - ag.averageQualityScore >= 15
    ) {
      const title = `Consider routing critical tasks from ${ag.agentName} to ${bestCandidate.agentName}`;
      if (!existingTitles.has(`${ag.agentId}:${title}`)) {
        const proposal = saveImprovementProposal({
          workspaceId,
          kind: 'task_reassignment',
          targetAgentId: ag.agentId,
          targetAgentName: ag.agentName,
          suggestedAgentId: bestCandidate.agentId,
          suggestedAgentName: bestCandidate.agentName,
          title,
          rationale: `Based on actual recorded evaluations, ${bestCandidate.agentName} averages ${bestCandidate.averageQualityScore}/100 (${bestCandidate.totalEvaluations} eval(s)) vs ${ag.agentName} at ${ag.averageQualityScore}/100 (${ag.totalEvaluations} eval(s)).`,
          evidenceCount: ag.totalEvaluations + bestCandidate.totalEvaluations,
          createdBy,
        });
        created.push(proposal);
      }
    }
  }

  return created;
}

export function buildWeeklyLearningReport(
  workspaceId: string,
  generatedBy: string
): StoredWeeklyReport {
  const { evaluations, feedback, proposals } = listWorkspaceLearningData(workspaceId);
  const now = Date.now();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const weekStartMs = now - weekMs;
  const prevStartMs = now - 2 * weekMs;

  const currEvals = evaluations.filter((e) => new Date(e.createdAt).getTime() >= weekStartMs);
  const prevEvals = evaluations.filter((e) => {
    const t = new Date(e.createdAt).getTime();
    return t >= prevStartMs && t < weekStartMs;
  });
  const currFb = feedback.filter((f) => new Date(f.createdAt).getTime() >= weekStartMs);

  const avg = (list: StoredQualityEvaluation[]) =>
    list.length > 0 ? Math.round(list.reduce((s, e) => s + e.score, 0) / list.length) : null;

  const averageScore = avg(currEvals);
  const previousWeekAverageScore = avg(prevEvals);
  const scoreDelta =
    averageScore !== null && previousWeekAverageScore !== null
      ? averageScore - previousWeekAverageScore
      : null;

  const approvals = currFb.filter((f) => f.decision === 'Approved').length;
  const rejections = currFb.filter((f) => f.decision === 'Rejected').length;
  const revisions = currFb.filter((f) => f.decision === 'Changes Requested').length;
  const totalDecisions = approvals + rejections + revisions;
  const approvalRate = totalDecisions > 0 ? Math.round((approvals / totalDecisions) * 100) : null;

  const failureCount = currEvals.filter((e) => e.status === 'Failed').length + rejections;

  const problemCounts = new Map<string, number>();
  for (const ev of currEvals) {
    for (const ch of ev.checks) {
      if (!ch.passed) problemCounts.set(ch.label, (problemCounts.get(ch.label) || 0) + 1);
    }
  }
  const recurringProblems = Array.from(problemCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, count]) => `${label} (${count}× this week)`);

  const appliedThisWeek = proposals.filter(
    (p) => p.status === 'Approved & Applied' && p.decidedAt && new Date(p.decidedAt).getTime() >= weekStartMs
  );
  const pendingProps = proposals.filter((p) => p.status === 'Pending Approval');

  const improvements: string[] = [];
  if (scoreDelta !== null && scoreDelta > 0) {
    improvements.push(`Average evaluation score rose by +${scoreDelta} points vs prior week.`);
  }
  if (appliedThisWeek.length > 0) {
    improvements.push(`${appliedThisWeek.length} owner-approved improvement(s) applied.`);
  }
  if (approvals > 0) {
    improvements.push(`${approvals} task deliverable(s) received human approval this week.`);
  }
  if (improvements.length === 0) {
    improvements.push('No verified improvements recorded yet in the last 7 days.');
  }

  const unresolvedIssues: string[] = [];
  if (pendingProps.length > 0) {
    unresolvedIssues.push(`${pendingProps.length} improvement recommendation(s) awaiting owner approval.`);
  }
  if (revisions > 0) {
    unresolvedIssues.push(`${revisions} deliverable(s) requested revisions.`);
  }
  if (failureCount > 0) {
    unresolvedIssues.push(`${failureCount} failed evaluation(s) or rejection(s) recorded.`);
  }
  if (unresolvedIssues.length === 0 && currEvals.length > 0) {
    unresolvedIssues.push('No unresolved quality failures recorded this week.');
  } else if (unresolvedIssues.length === 0) {
    unresolvedIssues.push('Not enough evaluation data yet to identify unresolved trends.');
  }

  const agentPerf = computeAgentPerformance(workspaceId);
  const agentHighlights = agentPerf.map((p) => ({
    agentId: p.agentId,
    agentName: p.agentName,
    evaluations: p.totalEvaluations,
    avgScore: p.averageQualityScore,
    approvals: p.approvalCount,
    rejections: p.rejectionCount,
  }));

  const summary =
    currEvals.length === 0 && currFb.length === 0
      ? 'No evaluations or human feedback were recorded in the last 7 days. Evaluate completed tasks or submit reviews to build verified performance data.'
      : `Last 7 days: ${currEvals.length} evaluation(s) (avg score ${
          averageScore !== null ? `${averageScore}/100` : 'N/A'
        }${
          scoreDelta !== null ? `, ${scoreDelta >= 0 ? '+' : ''}${scoreDelta} vs prior week` : ', no prior-week baseline'
        }), ${currFb.length} feedback item(s)${
          approvalRate !== null ? ` (${approvalRate}% approval rate)` : ''
        }, and ${failureCount} failure/rejection event(s).`;

  return saveWeeklyReport({
    workspaceId,
    weekStart: new Date(weekStartMs).toISOString(),
    weekEnd: new Date(now).toISOString(),
    generatedBy,
    mode: 'deterministic',
    summary,
    totalEvaluated: currEvals.length,
    averageScore,
    previousWeekAverageScore,
    scoreDelta,
    totalFeedback: currFb.length,
    approvalRate,
    failureCount,
    recurringProblems,
    improvements,
    unresolvedIssues,
    agentHighlights,
  });
}

/**
 * Formats recent workspace-isolated human feedback & corrections so future task executions
 * genuinely incorporate past lessons and owner corrections (never cross-workspace!).
 */
export function formatWorkforceLearningContext(workspaceId: string, agentId: string): string {
  const ws = clean(workspaceId, 80);
  const ag = clean(agentId, 80);
  if (!ws || !ag) return '';
  const { feedback, proposals } = listWorkspaceLearningData(ws);

  const relevantFeedback = feedback
    .filter(
      (f) =>
        f.agentId === ag &&
        (f.decision === 'Correction' ||
          f.decision === 'Rejected' ||
          f.decision === 'Changes Requested')
    )
    .slice(0, 6);

  const appliedRules = proposals
    .filter(
      (p) =>
        p.targetAgentId === ag &&
        p.status === 'Approved & Applied' &&
        Boolean(p.proposedInstruction)
    )
    .slice(0, 4);

  if (relevantFeedback.length === 0 && appliedRules.length === 0) return '';

  const lines: string[] = [];
  if (appliedRules.length > 0) {
    lines.push('Owner-Approved Workforce Improvements:');
    for (const r of appliedRules) {
      lines.push(`- ${r.proposedInstruction}`);
    }
  }
  if (relevantFeedback.length > 0) {
    lines.push('Recent Human Feedback & Corrections (do not repeat past mistakes):');
    for (const f of relevantFeedback) {
      if (f.decision === 'Correction' && f.correctedConclusion) {
        lines.push(
          `- [CORRECTION on "${f.taskTitle}"] Avoid: "${(f.aiConclusion || 'prior output').slice(0, 140)}" -> Correct: "${f.correctedConclusion.slice(0, 220)}"`
        );
      } else {
        const guidance = f.revisionInstructions || f.notes;
        if (guidance) {
          lines.push(`- [${f.decision.toUpperCase()} on "${f.taskTitle}"] ${guidance.slice(0, 220)}`);
        }
      }
    }
  }
  return lines.join('\n').slice(0, 1800);
}

/**
 * Deletes test/QA records safely when needed (not exposed via public route).
 */
export function purgeWorkspaceLearningDataForTest(workspaceId: string): void {
  const store = ensureLoaded();
  store.evaluations = store.evaluations.filter((e) => e.workspaceId !== workspaceId);
  store.feedback = store.feedback.filter((f) => f.workspaceId !== workspaceId);
  store.proposals = store.proposals.filter((p) => p.workspaceId !== workspaceId);
  store.weeklyReports = store.weeklyReports.filter((r) => r.workspaceId !== workspaceId);
  store.activityLogs = store.activityLogs.filter((l) => l.workspaceId !== workspaceId);
  persistStore();
}
