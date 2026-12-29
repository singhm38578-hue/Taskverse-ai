import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Brain,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileBarChart2,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AIAgent,
  AgentOutput,
  AgentPerformanceSummary,
  FeedbackDecisionType,
  HumanFeedbackEntry,
  ImprovementProposal,
  LearningActivityLog,
  PageRoute,
  TaskItem,
  WeeklyLearningReport,
  WorkQualityEvaluation,
  WorkforceLearningSnapshot,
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

type LearningTab =
  | 'overview'
  | 'evaluate'
  | 'feedback'
  | 'recommendations'
  | 'reports'
  | 'activity';

const TABS: { id: LearningTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: TrendingUp },
  { id: 'evaluate', label: 'Evaluate Work', icon: ClipboardCheck },
  { id: 'feedback', label: 'Feedback & Corrections', icon: MessageSquarePlus },
  { id: 'recommendations', label: 'Recommendations', icon: Lightbulb },
  { id: 'reports', label: 'Weekly Reports', icon: FileBarChart2 },
  { id: 'activity', label: 'Activity Logs', icon: Activity },
];

export function SelfImprovingWorkforcePage({
  workspaceId,
  actorRole,
  getAuthHeaders,
  agents,
  tasks,
  outputs,
  onUpdateAgent,
  onNavigate,
  onNotify,
}: {
  workspaceId: string;
  actorRole: WorkspaceRole;
  getAuthHeaders: () => Promise<Record<string, string>>;
  agents: AIAgent[];
  tasks: TaskItem[];
  outputs: AgentOutput[];
  onUpdateAgent: (id: string, patch: Partial<AIAgent>) => void;
  onNavigate: (route: PageRoute) => void;
  onNotify: (tone: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const canApprove =
    actorRole === 'Owner' ||
    actorRole === 'Admin' ||
    actorRole === 'Manager' ||
    actorRole === 'Member' ||
    actorRole === 'Contributor';
  const canContribute = actorRole !== 'Guest' && actorRole !== 'Viewer';

  const [tab, setTab] = useState<LearningTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState<WorkforceLearningSnapshot | null>(null);

  // Evaluation form state
  const [evalTaskId, setEvalTaskId] = useState('');
  const [evalAgentId, setEvalAgentId] = useState(agents[0]?.id || '');
  const [evalTitle, setEvalTitle] = useState('');
  const [evalReqs, setEvalReqs] = useState('');
  const [evalOutput, setEvalOutput] = useState('');
  const [evalMode, setEvalMode] = useState<'deterministic' | 'ai_assisted'>('deterministic');
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalIsSimulated, setEvalIsSimulated] = useState(false);

  // Feedback / Correction form state
  const [fbTaskId, setFbTaskId] = useState('');
  const [fbTaskTitle, setFbTaskTitle] = useState('');
  const [fbAgentId, setFbAgentId] = useState(agents[0]?.id || '');
  const [fbDecision, setFbDecision] = useState<FeedbackDecisionType>('Correction');
  const [fbNotes, setFbNotes] = useState('');
  const [fbRevision, setFbRevision] = useState('');
  const [fbAiConclusion, setFbAiConclusion] = useState('');
  const [fbCorrected, setFbCorrected] = useState('');
  const [fbPinMemory, setFbPinMemory] = useState(true);
  const [fbBusy, setFbBusy] = useState(false);

  // Proposal & Report busy states
  const [propBusy, setPropBusy] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [reportBusy, setReportBusy] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(
        `/api/workforce-learning/state?workspaceId=${encodeURIComponent(workspaceId)}`,
        { headers: hdrs }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Sign in as a workspace member to access Self-Improving Workforce data.');
        setSnapshot(null);
        return;
      }
      setSnapshot(data as WorkforceLearningSnapshot);
    } catch {
      setError('Unable to reach workspace learning service.');
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, workspaceId]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const evaluableTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.assigneeType === 'agent' &&
          outputs.some((o) => o.taskId === t.id || o.id === t.latestOutputId)
      ),
    [outputs, tasks]
  );

  const handleSelectEvalTask = (taskId: string) => {
    setEvalTaskId(taskId);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const out =
      outputs.find((o) => o.id === task.latestOutputId) ||
      outputs.find((o) => o.taskId === task.id);
    setEvalTitle(task.title);
    setEvalReqs(task.description);
    setEvalAgentId(task.assigneeType === 'agent' ? task.assigneeId : agents[0]?.id || '');
    setEvalOutput(out?.content || '');
    setEvalIsSimulated(Boolean(out?.isSimulated));
  };

  const handleSelectFbTask = (taskId: string) => {
    setFbTaskId(taskId);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    setFbTaskTitle(task.title);
    if (task.assigneeType === 'agent') setFbAgentId(task.assigneeId);
    const out =
      outputs.find((o) => o.id === task.latestOutputId) ||
      outputs.find((o) => o.taskId === task.id);
    if (out && fbDecision === 'Correction') {
      setFbAiConclusion(out.content.slice(0, 260));
    }
  };

  const handleRunEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalTitle.trim() || !evalOutput.trim()) {
      setError('Select a task or provide both a task title and output text to evaluate.');
      return;
    }
    setEvalBusy(true);
    setError('');
    const ag = agents.find((a) => a.id === evalAgentId);
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch('/api/workforce-learning/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          taskId: evalTaskId || undefined,
          taskTitle: evalTitle.trim(),
          agentId: ag?.id || evalAgentId || 'unknown-agent',
          agentName: ag?.name || 'AI Agent',
          agentRole: ag?.role || 'Specialist',
          requirements: evalReqs.trim() || evalTitle.trim(),
          outputText: evalOutput.trim(),
          isSimulatedOutput: evalIsSimulated,
          mode: evalMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Evaluation failed.');
        return;
      }
      onNotify(
        data.evaluation?.status === 'Passed' ? 'success' : 'info',
        `Evaluated "${evalTitle.trim()}" — Score: ${data.evaluation?.score}/100 (${data.evaluation?.status}).`
      );
      await loadState();
    } catch {
      setError('Server unreachable while evaluating work quality.');
    } finally {
      setEvalBusy(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbTaskTitle.trim()) {
      setError('Select a task or enter a task title.');
      return;
    }
    setFbBusy(true);
    setError('');
    const ag = agents.find((a) => a.id === fbAgentId);
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch('/api/workforce-learning/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          taskId: fbTaskId || undefined,
          taskTitle: fbTaskTitle.trim(),
          agentId: ag?.id || fbAgentId || 'unknown-agent',
          agentName: ag?.name || 'AI Agent',
          decision: fbDecision,
          notes: fbNotes.trim(),
          revisionInstructions: fbRevision.trim() || undefined,
          aiConclusion: fbAiConclusion.trim() || undefined,
          correctedConclusion: fbCorrected.trim() || undefined,
          pinToMemory: fbPinMemory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not save feedback.');
        return;
      }
      onNotify(
        'success',
        data.feedback?.pinnedToMemory
          ? 'Feedback saved and pinned to agent memory for future executions.'
          : 'Feedback saved to workspace performance memory.'
      );
      setFbNotes('');
      setFbRevision('');
      setFbAiConclusion('');
      setFbCorrected('');
      await loadState();
    } catch {
      setError('Server unreachable while saving feedback.');
    } finally {
      setFbBusy(false);
    }
  };

  const handleGenerateProposals = async () => {
    setPropBusy(true);
    setError('');
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch('/api/workforce-learning/proposals/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not analyze recurring issues.');
        return;
      }
      const count = Array.isArray(data.created) ? data.created.length : 0;
      onNotify(
        count > 0 ? 'info' : 'success',
        count > 0
          ? `Created ${count} improvement recommendation(s) awaiting Owner/Admin/Manager approval.`
          : 'No new recurring failure thresholds detected from current records.'
      );
      await loadState();
    } catch {
      setError('Server unreachable while generating recommendations.');
    } finally {
      setPropBusy(false);
    }
  };

  const handleDecideProposal = async (proposal: ImprovementProposal, decision: 'approve' | 'reject') => {
    setDecidingId(proposal.id);
    setError('');
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch(`/api/workforce-learning/proposals/${encodeURIComponent(proposal.id)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({
          workspaceId,
          decision,
          decisionNote: decisionNotes[proposal.id] || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not record approval decision.');
        return;
      }
      // If Owner/Admin/Manager approved an instruction update, reflect it on the workspace agent record too
      if (decision === 'approve' && proposal.proposedInstruction) {
        const target = agents.find((a) => a.id === proposal.targetAgentId);
        if (target && !target.instructions.includes(proposal.proposedInstruction)) {
          onUpdateAgent(target.id, {
            instructions: `${target.instructions}\n\n[Approved Learning Rule]: ${proposal.proposedInstruction}`.trim(),
          });
        }
      }
      onNotify(
        decision === 'approve' ? 'success' : 'info',
        decision === 'approve'
          ? 'Approved and applied improvement rule to agent memory and instructions.'
          : 'Recommendation rejected and logged.'
      );
      await loadState();
    } catch {
      setError('Server unreachable while recording decision.');
    } finally {
      setDecidingId(null);
    }
  };

  const handleGenerateWeeklyReport = async () => {
    setReportBusy(true);
    setError('');
    try {
      const hdrs = await getAuthHeaders();
      const res = await fetch('/api/workforce-learning/reports/weekly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs },
        body: JSON.stringify({ workspaceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not generate weekly report.');
        return;
      }
      onNotify('success', 'Weekly AI Team Learning Report generated from real workspace records.');
      await loadState();
    } catch {
      setError('Server unreachable while generating weekly report.');
    } finally {
      setReportBusy(false);
    }
  };

  const evaluations: WorkQualityEvaluation[] = snapshot?.evaluations || [];
  const feedback: HumanFeedbackEntry[] = snapshot?.feedback || [];
  const proposals: ImprovementProposal[] = snapshot?.proposals || [];
  const reports: WeeklyLearningReport[] = snapshot?.weeklyReports || [];
  const activityLogs: LearningActivityLog[] = snapshot?.activityLogs || [];
  const perfList: AgentPerformanceSummary[] = snapshot?.agentPerformance || [];

  const avgScore =
    evaluations.length > 0
      ? Math.round(evaluations.reduce((s, e) => s + e.score, 0) / evaluations.length)
      : null;
  const pendingPropsCount = proposals.filter((p) => p.status === 'Pending Approval').length;
  const approvalDecisions = feedback.filter((f) =>
    f.decision === 'Approved' || f.decision === 'Rejected' || f.decision === 'Changes Requested'
  );
  const approvalRate =
    approvalDecisions.length > 0
      ? Math.round(
          (approvalDecisions.filter((f) => f.decision === 'Approved').length /
            approvalDecisions.length) *
            100
        )
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Self-Improving AI Workforce"
        description="Evaluate completed work against requirements, record human feedback and corrections, track agent performance memory, and approve evidence-based improvements."
        actions={
          <button
            type="button"
            onClick={() => void loadState()}
            className={secondaryButtonClass()}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <NoticeStrip
        tone="info"
        title="Verified, Human-Controlled Learning Loop"
        message="Stored feedback, corrections, and owner-approved rules are injected into future task executions for this workspace. No automatic model retraining, no hidden background jobs, and no autonomous setting changes occur."
      />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-900 dark:text-rose-100"
        >
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className={`${cardClass()} p-4`}>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Work Evaluations
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {evaluations.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Avg Score: {avgScore !== null ? `${avgScore}/100` : 'No data yet'}
          </div>
        </div>
        <div className={`${cardClass()} p-4`}>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Human Feedback &amp; Corrections
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {feedback.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Approval Rate: {approvalRate !== null ? `${approvalRate}%` : 'No data yet'}
          </div>
        </div>
        <div className={`${cardClass()} p-4`}>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pending Recommendations
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {pendingPropsCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Owner/Admin approval required
          </div>
        </div>
        <div className={`${cardClass()} p-4`}>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Weekly Reports
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {reports.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Real 7-day comparisons
          </div>
        </div>
      </div>

      {/* Responsive Scrollable Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-[#1E2942]">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-t-lg px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              tab === id
                ? 'border-violet-600 text-violet-700 dark:text-violet-300 bg-violet-50/70 dark:bg-violet-950/25'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            {id === 'recommendations' && pendingPropsCount > 0 && (
              <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                {pendingPropsCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading && !snapshot ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin inline mr-2" />
          Loading workspace learning records...
        </div>
      ) : null}

      {/* TAB 1: Overview & Agent Performance Cards */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Award className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                Agent Performance Memory ({perfList.length})
              </h2>
              <button
                type="button"
                onClick={() => setTab('evaluate')}
                className={secondaryButtonClass()}
              >
                Evaluate Completed Task
              </button>
            </div>

            {perfList.length === 0 ? (
              <EmptyState
                title="No performance history recorded yet"
                description="Evaluate a completed AI task or record human review feedback to build real, workspace-isolated performance metrics."
                actionLabel="Evaluate First Deliverable"
                onAction={() => setTab('evaluate')}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {perfList.map((ag) => (
                  <article key={ag.agentId} className={`${cardClass()} p-5 space-y-4`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                          {ag.agentName}
                        </h3>
                        <MetaLine
                          items={[
                            `${ag.totalEvaluations} eval(s)`,
                            `${ag.approvalCount} approved`,
                            `${ag.rejectionCount} rejected`,
                            `${ag.correctionCount} correction(s)`,
                          ]}
                        />
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xl font-bold tabular-nums text-violet-700 dark:text-violet-300">
                          {ag.averageQualityScore !== null ? `${ag.averageQualityScore}` : '—'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Avg Score
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 p-3 space-y-1">
                        <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                          Observed Strengths
                        </div>
                        {ag.strengths.length === 0 ? (
                          <div className="text-slate-500 dark:text-slate-400">Not enough data yet</div>
                        ) : (
                          ag.strengths.map((s) => (
                            <div key={s} className="text-slate-700 dark:text-slate-200">• {s}</div>
                          ))
                        )}
                      </div>
                      <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 p-3 space-y-1">
                        <div className="font-semibold text-amber-800 dark:text-amber-300">
                          Areas to Improve
                        </div>
                        {ag.weaknesses.length === 0 ? (
                          <div className="text-slate-500 dark:text-slate-400">None flagged yet</div>
                        ) : (
                          ag.weaknesses.map((w) => (
                            <div key={w} className="text-slate-700 dark:text-slate-200">• {w}</div>
                          ))
                        )}
                      </div>
                    </div>

                    {ag.recurringFailures.length > 0 && (
                      <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>
                          <strong>Recurring issues:</strong> {ag.recurringFailures.join('; ')}
                        </span>
                      </div>
                    )}

                    {ag.recommendedTaskHints.length > 0 && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Strongest recorded topics: <strong className="text-slate-700 dark:text-slate-200">{ag.recommendedTaskHints.join(', ')}</strong>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Recent Evaluations Preview */}
          {evaluations.length > 0 && (
            <section className={`${cardClass()} overflow-hidden`}>
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent Quality Reports
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('evaluate')}
                  className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {evaluations.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {ev.taskTitle}
                      </div>
                      <MetaLine
                        items={[
                          ev.agentName,
                          ev.mode === 'ai_assisted' ? 'AI Engine Audit' : 'Deterministic Check',
                          ev.isSimulatedOutput ? 'Simulated Output' : 'Live Output',
                          formatTimeAgo(ev.createdAt),
                        ]}
                      />
                    </div>
                    <span
                      className={`text-xs font-bold tabular-nums shrink-0 ${
                        ev.status === 'Passed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ev.status === 'Needs Review'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {ev.score}/100 · {ev.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: Evaluate Work */}
      {tab === 'evaluate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleRunEvaluation} className={`lg:col-span-6 ${cardClass()} p-5 space-y-4`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Run Work Quality Evaluation
            </h2>
            {evaluableTasks.length > 0 && (
              <div>
                <label htmlFor="eval-task-pick" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Load from workspace task output (optional)
                </label>
                <select
                  id="eval-task-pick"
                  value={evalTaskId}
                  onChange={(e) => handleSelectEvalTask(e.target.value)}
                  className={inputClass()}
                >
                  <option value="">-- Choose a completed task --</option>
                  {evaluableTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.assigneeName})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="eval-agent" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Agent
                </label>
                <select
                  id="eval-agent"
                  value={evalAgentId}
                  onChange={(e) => setEvalAgentId(e.target.value)}
                  className={inputClass()}
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.role})
                    </option>
                  ))}
                  {agents.length === 0 && <option value="unknown-agent">AI Agent</option>}
                </select>
              </div>
              <div>
                <label htmlFor="eval-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Evaluation Mode
                </label>
                <select
                  id="eval-mode"
                  value={evalMode}
                  onChange={(e) =>
                    setEvalMode(e.target.value === 'ai_assisted' ? 'ai_assisted' : 'deterministic')
                  }
                  className={inputClass()}
                >
                  <option value="deterministic">Deterministic Check (Free &amp; Instant)</option>
                  <option value="ai_assisted">AI Engine Audit (Live API)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="eval-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Task Title
              </label>
              <input
                id="eval-title"
                type="text"
                value={evalTitle}
                onChange={(e) => setEvalTitle(e.target.value)}
                placeholder="e.g., Q1 Competitor Pricing Analysis"
                className={inputClass()}
              />
            </div>

            <div>
              <label htmlFor="eval-reqs" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Requirements (one bullet/line per requirement)
              </label>
              <textarea
                id="eval-reqs"
                rows={3}
                value={evalReqs}
                onChange={(e) => setEvalReqs(e.target.value)}
                placeholder="Include competitor pricing tiers&#10;Flag risks and assumptions&#10;Provide prioritized action items"
                className={inputClass()}
              />
            </div>

            <div>
              <label htmlFor="eval-out" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Completed Output to Evaluate
              </label>
              <textarea
                id="eval-out"
                rows={5}
                value={evalOutput}
                onChange={(e) => setEvalOutput(e.target.value)}
                placeholder="Paste or load the AI deliverable to check against the requirements above..."
                className={inputClass()}
              />
            </div>

            <button
              type="submit"
              disabled={!canContribute || evalBusy}
              className={`${primaryButtonClass()} w-full`}
            >
              {evalBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}
              Evaluate Quality
            </button>
          </form>

          <div className="lg:col-span-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Saved Quality Evaluations ({evaluations.length})
            </h2>
            {evaluations.length === 0 ? (
              <EmptyState
                title="No evaluations yet"
                description="Run a deterministic check or optional AI Engine audit on any completed task to score quality and flag missing requirements."
              />
            ) : (
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                {evaluations.map((ev) => (
                  <article key={ev.id} className={`${cardClass()} p-4 space-y-2.5 text-xs`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {ev.taskTitle}
                        </div>
                        <MetaLine
                          items={[
                            ev.agentName,
                            ev.mode === 'ai_assisted' ? 'AI Engine Audit' : 'Deterministic',
                            formatShortDate(ev.createdAt),
                          ]}
                        />
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${
                          ev.status === 'Passed'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : ev.status === 'Needs Review'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {ev.score}/100 · {ev.status}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{ev.explanation}</p>
                    {ev.missingItems.length > 0 && (
                      <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-2.5 text-amber-900 dark:text-amber-200">
                        <strong>Missing:</strong> {ev.missingItems.join(' · ')}
                      </div>
                    )}
                    {ev.errorsFound.length > 0 && (
                      <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 p-2.5 text-rose-900 dark:text-rose-200">
                        <strong>Errors:</strong> {ev.errorsFound.join(' · ')}
                      </div>
                    )}
                    {ev.incompleteAspects.length > 0 && (
                      <div className="text-slate-500 dark:text-slate-400">
                        <strong>Incomplete:</strong> {ev.incompleteAspects.join(' · ')}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Human Feedback & Corrections */}
      {tab === 'feedback' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSubmitFeedback} className={`lg:col-span-5 ${cardClass()} p-5 space-y-4`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Record Feedback or Correct AI Conclusion
            </h2>
            {tasks.length > 0 && (
              <div>
                <label htmlFor="fb-task" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Link to task (optional)
                </label>
                <select
                  id="fb-task"
                  value={fbTaskId}
                  onChange={(e) => handleSelectFbTask(e.target.value)}
                  className={inputClass()}
                >
                  <option value="">-- Choose a task --</option>
                  {tasks.slice(0, 40).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="fb-decision" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Feedback Type
                </label>
                <select
                  id="fb-decision"
                  value={fbDecision}
                  onChange={(e) => setFbDecision(e.target.value as FeedbackDecisionType)}
                  className={inputClass()}
                >
                  <option value="Correction">Correct AI Conclusion</option>
                  <option value="Approved">Approve Work</option>
                  <option value="Changes Requested">Request Revision</option>
                  <option value="Rejected">Reject Work</option>
                </select>
              </div>
              <div>
                <label htmlFor="fb-agent" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Agent
                </label>
                <select
                  id="fb-agent"
                  value={fbAgentId}
                  onChange={(e) => setFbAgentId(e.target.value)}
                  className={inputClass()}
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                  {agents.length === 0 && <option value="unknown-agent">AI Agent</option>}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="fb-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Task Title
              </label>
              <input
                id="fb-title"
                type="text"
                value={fbTaskTitle}
                onChange={(e) => setFbTaskTitle(e.target.value)}
                placeholder="e.g., Customer Churn Report"
                className={inputClass()}
              />
            </div>

            {fbDecision === 'Correction' ? (
              <>
                <div>
                  <label htmlFor="fb-ai-conc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Incorrect AI Conclusion
                  </label>
                  <textarea
                    id="fb-ai-conc"
                    rows={2}
                    value={fbAiConclusion}
                    onChange={(e) => setFbAiConclusion(e.target.value)}
                    placeholder="What did the AI conclude incorrectly?"
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label htmlFor="fb-corr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Corrected Conclusion (required)
                  </label>
                  <textarea
                    id="fb-corr"
                    rows={3}
                    value={fbCorrected}
                    onChange={(e) => setFbCorrected(e.target.value)}
                    placeholder="What is the verified correct answer or rule for future runs?"
                    className={inputClass()}
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="fb-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Feedback Notes
                  </label>
                  <textarea
                    id="fb-notes"
                    rows={2}
                    value={fbNotes}
                    onChange={(e) => setFbNotes(e.target.value)}
                    placeholder="What worked well or what failed?"
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label htmlFor="fb-rev" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Guidance for Future Tasks (optional)
                  </label>
                  <input
                    id="fb-rev"
                    type="text"
                    value={fbRevision}
                    onChange={(e) => setFbRevision(e.target.value)}
                    placeholder="e.g., Always include INR pricing alongside USD."
                    className={inputClass()}
                  />
                </div>
              </>
            )}

            <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={fbPinMemory}
                onChange={(e) => setFbPinMemory(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-violet-600"
              />
              <span>
                Pin this lesson to the agent&apos;s workspace memory so future task executions and meetings follow it.
              </span>
            </label>

            <button
              type="submit"
              disabled={!canContribute || fbBusy}
              className={`${primaryButtonClass()} w-full`}
            >
              {fbBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4" />}
              Save Feedback
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Feedback &amp; Correction History ({feedback.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('reviews')}
                className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Open Review Queue
              </button>
            </div>
            {feedback.length === 0 ? (
              <EmptyState
                title="No feedback recorded yet"
                description="Decisions submitted here or in Human Reviews are stored per workspace and used in future agent executions."
              />
            ) : (
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                {feedback.map((fb) => (
                  <article key={fb.id} className={`${cardClass()} p-4 space-y-2 text-xs`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {fb.taskTitle}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          fb.decision === 'Approved'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : fb.decision === 'Correction'
                            ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                            : fb.decision === 'Changes Requested'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {fb.decision}
                      </span>
                    </div>
                    <MetaLine
                      items={[
                        fb.agentName,
                        `${fb.reviewerName} (${fb.reviewerRole})`,
                        fb.pinnedToMemory ? 'Pinned to Memory' : 'Feedback Log Only',
                        formatTimeAgo(fb.createdAt),
                      ]}
                    />
                    {fb.correctedConclusion ? (
                      <div className="rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#1E2942] p-2.5 space-y-1">
                        {fb.aiConclusion && (
                          <div className="text-rose-700 dark:text-rose-300">
                            <strong>Incorrect:</strong> {fb.aiConclusion}
                          </div>
                        )}
                        <div className="text-emerald-700 dark:text-emerald-300">
                          <strong>Corrected:</strong> {fb.correctedConclusion}
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-700 dark:text-slate-300">{fb.notes}</p>
                    )}
                    {fb.revisionInstructions && (
                      <div className="text-violet-700 dark:text-violet-300">
                        <strong>Future guidance:</strong> {fb.revisionInstructions}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Continuous Improvement Recommendations */}
      {tab === 'recommendations' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Continuous Improvement Recommendations ({proposals.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every instruction change or reassignment suggestion requires explicit workspace member approval before taking effect.
              </p>
            </div>
            <button
              type="button"
              disabled={!canApprove || propBusy}
              onClick={() => void handleGenerateProposals()}
              className={primaryButtonClass()}
            >
              {propBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Analyze Recurring Issues
            </button>
          </div>

          {!canApprove && (
            <NoticeStrip
              tone="info"
              title="View-Only Approval Controls"
              message={`Your role is ${actorRole}. Guests and Viewers cannot generate or approve agent configuration changes.`}
            />
          )}

          {proposals.length === 0 ? (
            <EmptyState
              title="No improvement recommendations yet"
              description="Once evaluations or feedback identify recurring failures or corrections, click Analyze Recurring Issues to create pending proposals for owner review."
              actionLabel={canApprove ? 'Analyze Recurring Issues' : undefined}
              onAction={canApprove ? () => void handleGenerateProposals() : undefined}
            />
          ) : (
            <div className="space-y-3">
              {proposals.map((prop) => {
                const pending = prop.status === 'Pending Approval';
                return (
                  <article key={prop.id} className={`${cardClass()} p-5 space-y-3`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {prop.title}
                        </h3>
                        <MetaLine
                          items={[
                            prop.kind.replace(/_/g, ' '),
                            `Target: ${prop.targetAgentName}`,
                            `Evidence: ${prop.evidenceCount}`,
                            formatShortDate(prop.createdAt),
                          ]}
                        />
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${
                          prop.status === 'Approved & Applied'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : prop.status === 'Rejected'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {prop.status}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {prop.rationale}
                    </p>

                    {prop.proposedInstruction && (
                      <div className="rounded-lg border border-violet-200 dark:border-violet-900/50 bg-violet-50/70 dark:bg-violet-950/25 p-3 text-xs text-violet-950 dark:text-violet-100">
                        <strong>Proposed Instruction Rule:</strong> {prop.proposedInstruction}
                      </div>
                    )}

                    {pending && canApprove && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={decisionNotes[prop.id] || ''}
                          onChange={(e) =>
                            setDecisionNotes((prev) => ({ ...prev, [prop.id]: e.target.value }))
                          }
                          placeholder="Optional owner decision note..."
                          className={`${inputClass()} flex-1`}
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={decidingId === prop.id}
                            onClick={() => void handleDecideProposal(prop, 'approve')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve &amp; Apply
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === prop.id}
                            onClick={() => void handleDecideProposal(prop, 'reject')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {prop.decidedBy && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Decided by {prop.decidedBy} ({prop.decidedRole}) on {formatShortDate(prop.decidedAt || prop.createdAt)}
                        {prop.decisionNote ? ` · "${prop.decisionNote}"` : ''}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Weekly AI Team Learning Reports */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Weekly AI Team Learning Reports ({reports.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compares actual recorded last-7-days evaluations and feedback against the prior 7 days.
              </p>
            </div>
            <button
              type="button"
              disabled={reportBusy}
              onClick={() => void handleGenerateWeeklyReport()}
              className={primaryButtonClass()}
            >
              {reportBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileBarChart2 className="h-4 w-4" />}
              Generate Weekly Report
            </button>
          </div>

          {reports.length === 0 ? (
            <EmptyState
              title="No weekly reports generated yet"
              description="Generate a report to compare actual quality scores, approvals, recurring problems, and unresolved issues over time."
              actionLabel="Generate Report Now"
              onAction={() => void handleGenerateWeeklyReport()}
            />
          ) : (
            <div className="space-y-4">
              {reports.map((rep) => (
                <article key={rep.id} className={`${cardClass()} p-5 space-y-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Weekly Report · {formatShortDate(rep.weekStart)} – {formatShortDate(rep.weekEnd)}
                      </h3>
                      <MetaLine
                        items={[
                          `Generated by ${rep.generatedBy}`,
                          `${rep.totalEvaluated} eval(s)`,
                          `Avg: ${rep.averageScore !== null ? `${rep.averageScore}/100` : 'N/A'}`,
                          rep.scoreDelta !== null
                            ? `Delta: ${rep.scoreDelta >= 0 ? '+' : ''}${rep.scoreDelta}`
                            : 'No prior-week baseline',
                        ]}
                      />
                    </div>
                    <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                      Actual Data Only
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{rep.summary}</p>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 p-3 space-y-1">
                      <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Improvements
                      </div>
                      {rep.improvements.map((item) => (
                        <div key={item} className="text-slate-700 dark:text-slate-200">• {item}</div>
                      ))}
                    </div>
                    <div className="rounded-lg bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/50 p-3 space-y-1">
                      <div className="font-semibold text-rose-800 dark:text-rose-300">
                        Recurring Problems
                      </div>
                      {rep.recurringProblems.length === 0 ? (
                        <div className="text-slate-500 dark:text-slate-400">None recorded this week</div>
                      ) : (
                        rep.recurringProblems.map((item) => (
                          <div key={item} className="text-slate-700 dark:text-slate-200">• {item}</div>
                        ))
                      )}
                    </div>
                    <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 p-3 space-y-1">
                      <div className="font-semibold text-amber-800 dark:text-amber-300">
                        Unresolved Issues
                      </div>
                      {rep.unresolvedIssues.map((item) => (
                        <div key={item} className="text-slate-700 dark:text-slate-200">• {item}</div>
                      ))}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: Transparent Activity Logs */}
      {tab === 'activity' && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Transparent Learning Activity Log ({activityLogs.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every evaluation, feedback item, correction, recommendation, approval, and report is explicitly logged here.
              </p>
            </div>
          </div>
          {activityLogs.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No activity logged in this workspace yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {activityLogs.map((log) => (
                <div key={log.id} className="px-5 py-3.5 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {log.action}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{log.detail}</div>
                    <MetaLine items={[log.category, `${log.actor} (${log.actorRole})`]} />
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {formatTimeAgo(log.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
