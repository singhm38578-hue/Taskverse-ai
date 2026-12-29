import { useState } from 'react';
import { Check, X, RotateCcw, Loader2, ExternalLink } from 'lucide-react';
import {
  AgentOutput,
  ExecutionMode,
  PageRoute,
  ProviderHealthInfo,
  ReviewRecord,
  TaskItem,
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

export function ReviewsPage({
  tasks,
  outputs,
  reviews,
  actorRole,
  providerStatus,
  defaultMode,
  onSubmitReview,
  onRunTask,
  onSelectTask,
  onNavigate,
}: {
  tasks: TaskItem[];
  outputs: AgentOutput[];
  reviews: ReviewRecord[];
  actorRole: WorkspaceRole;
  providerStatus: ProviderHealthInfo | null;
  defaultMode: ExecutionMode;
  onSubmitReview: (data: {
    taskId: string;
    decision: 'Approved' | 'Rejected' | 'Changes Requested';
    notes: string;
    revisionInstructions?: string;
  }) => Promise<string | null>;
  onRunTask: (taskId: string, mode: ExecutionMode) => Promise<boolean>;
  onSelectTask: (id: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [notesByTask, setNotesByTask] = useState<Record<string, string>>({});
  const [revByTask, setRevByTask] = useState<Record<string, string>>({});
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [rerunMode, setRerunMode] = useState<ExecutionMode>(
    providerStatus?.configured ? defaultMode : 'demo_simulated'
  );

  const reviewQueue = tasks.filter(
    (t) => t.status === 'In Review' || t.status === 'Changes Requested'
  );

  const handleDecision = async (
    taskId: string,
    decision: 'Approved' | 'Rejected' | 'Changes Requested'
  ) => {
    setBusyTaskId(taskId);
    setError('');
    const err = await onSubmitReview({
      taskId,
      decision,
      notes: notesByTask[taskId] || '',
      revisionInstructions: revByTask[taskId] || '',
    });
    setBusyTaskId(null);
    if (err) {
      setError(err);
    } else {
      setNotesByTask((prev) => ({ ...prev, [taskId]: '' }));
    }
  };

  const handleRerun = async (taskId: string) => {
    setBusyTaskId(taskId);
    setError('');
    try {
      await onRunTask(taskId, rerunMode);
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Human Review Queue"
        description="Inspect AI-generated deliverables before final acceptance, request targeted revisions, or trigger a revised agent run."
        actions={
          <div className="flex items-center gap-2">
            <label htmlFor="rev-mode" className="text-xs text-slate-500 dark:text-slate-400">
              Re-run Mode
            </label>
            <select
              id="rev-mode"
              value={rerunMode}
              onChange={(e) => setRerunMode(e.target.value as ExecutionMode)}
              className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              <option value="live">Live AI Engine</option>
              <option value="demo_simulated">Simulated Demo</option>
            </select>
          </div>
        }
      />

      <NoticeStrip
        tone="info"
        title="Server-Validated Review Workflow"
        message={`Decisions are checked via /api/collab/reviews for your active role (${actorRole}). Rejections and change requests require explicit notes or revision instructions.`}
      />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-sm text-rose-900 dark:text-rose-100"
        >
          {error}
        </div>
      )}

      {/* Pending Review Queue */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Awaiting Decision or Revision ({reviewQueue.length})
        </h2>

        {reviewQueue.length === 0 ? (
          <EmptyState
            title="Review queue is clear"
            description="When an AI agent finishes a task, its deliverable automatically lands here for human approval or revision."
            actionLabel="Open Task Manager"
            onAction={() => onNavigate('tasks')}
          />
        ) : (
          reviewQueue.map((task) => {
            const latestOutput =
              outputs.find((o) => o.id === task.latestOutputId) ||
              outputs.find((o) => o.taskId === task.id);
            const isBusy = busyTaskId === task.id;
            const isRevisionPending = task.status === 'Changes Requested';

            return (
              <article key={task.id} className={`${cardClass()} p-6 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {task.title}
                      </h3>
                      <span
                        className={`text-xs font-semibold ${
                          isRevisionPending
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-violet-700 dark:text-violet-400'
                        }`}
                      >
                        {task.status}
                      </span>
                    </div>
                    <div className="mt-1">
                      <MetaLine
                        items={[
                          task.assigneeName,
                          `Priority: ${task.priority}`,
                          `Attempts: ${task.attempts || 0}`,
                          latestOutput
                            ? latestOutput.isSimulated
                              ? 'SIMULATED OUTPUT'
                              : `Live (${latestOutput.model})`
                            : 'No saved output yet',
                        ]}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTask(task.id);
                      onNavigate('task-details');
                    }}
                    className={secondaryButtonClass()}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Inspect Task
                  </button>
                </div>

                {latestOutput && (
                  <div className="rounded-lg border border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C] p-4">
                    <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 dark:text-slate-300 max-h-48 overflow-y-auto">
                      {latestOutput.content}
                    </pre>
                  </div>
                )}

                {isRevisionPending && task.revisionInstructions && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 text-xs text-amber-950 dark:text-amber-100">
                    <strong className="font-semibold">Saved Revision Instructions: </strong>
                    {task.revisionInstructions}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Review Note
                    </label>
                    <input
                      type="text"
                      value={notesByTask[task.id] || ''}
                      onChange={(e) =>
                        setNotesByTask((prev) => ({ ...prev, [task.id]: e.target.value }))
                      }
                      placeholder="Summary for audit record..."
                      className={inputClass()}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Revision Instructions (for agent re-run)
                    </label>
                    <input
                      type="text"
                      value={revByTask[task.id] ?? task.revisionInstructions ?? ''}
                      onChange={(e) =>
                        setRevByTask((prev) => ({ ...prev, [task.id]: e.target.value }))
                      }
                      placeholder="e.g., Add competitor pricing table and executive risks..."
                      className={inputClass()}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDecision(task.id, 'Approved')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDecision(task.id, 'Changes Requested')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDecision(task.id, 'Rejected')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                  {task.assigneeType === 'agent' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRerun(task.id)}
                      className={primaryButtonClass()}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      {isBusy ? 'Running...' : 'Re-Run Agent with Revisions'}
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Review Decision History */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Review History ({reviews.length})
          </h2>
        </div>

        {reviews.length === 0 ? (
          <div className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
            Completed approvals, rejections, and revision requests will be logged here permanently.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3">Task</th>
                  <th className="px-6 py-3">Decision</th>
                  <th className="px-6 py-3">Reviewer</th>
                  <th className="px-6 py-3">Notes / Revisions</th>
                  <th className="px-6 py-3 text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {reviews.map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-6 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                      {rec.taskTitle}
                    </td>
                    <td
                      className={`px-6 py-3.5 text-xs font-semibold whitespace-nowrap ${
                        rec.decision === 'Approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : rec.decision === 'Rejected'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {rec.decision}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {rec.reviewerName} · {rec.reviewerRole}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-600 dark:text-slate-400 max-w-sm">
                      {rec.notes}
                      {rec.revisionInstructions ? ` — Rev: ${rec.revisionInstructions}` : ''}
                    </td>
                    <td
                      title={formatShortDate(rec.createdAt)}
                      className="px-6 py-3.5 text-right text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap"
                    >
                      {formatTimeAgo(rec.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
