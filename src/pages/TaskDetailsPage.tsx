import React, { useState } from 'react';
import {
  ArrowLeft,
  Play,
  RotateCcw,
  Copy,
  Check,
  ShieldAlert,
  Loader2,
  MessageSquare,
  Paperclip,
} from 'lucide-react';
import {
  AIAgent,
  AgentOutput,
  ExecutionLog,
  ExecutionMode,
  HumanMember,
  PageRoute,
  Project,
  ProviderHealthInfo,
  TaskComment,
  TaskItem,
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
import { CopyPromptButton } from '../components/CopyPromptButton';
import { copyTextToClipboard } from '../lib/clipboard';

export function TaskDetailsPage({
  task,
  allTasks,
  agents,
  members,
  projects,
  comments,
  outputs,
  logs,
  providerStatus,
  defaultMode,
  onRunTask,
  onGrantApproval,
  onSubmitReview,
  onReassignTask,
  onUpdateTaskMeta,
  onAddComment,
  onNavigate,
}: {
  task: TaskItem | undefined;
  allTasks: TaskItem[];
  agents: AIAgent[];
  members: HumanMember[];
  projects: Project[];
  comments: TaskComment[];
  outputs: AgentOutput[];
  logs: ExecutionLog[];
  providerStatus: ProviderHealthInfo | null;
  defaultMode: ExecutionMode;
  onRunTask: (taskId: string, mode: ExecutionMode) => Promise<boolean>;
  onGrantApproval: (taskId: string) => void;
  onSubmitReview: (data: {
    taskId: string;
    decision: 'Approved' | 'Rejected' | 'Changes Requested';
    notes: string;
    revisionInstructions?: string;
  }) => Promise<string | null>;
  onReassignTask: (
    taskId: string,
    assigneeType: 'agent' | 'human',
    assigneeId: string,
    assigneeName: string
  ) => void;
  onUpdateTaskMeta: (taskId: string, patch: { projectId?: string; attachmentNote?: string }) => void;
  onAddComment: (taskId: string, body: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [mode, setMode] = useState<ExecutionMode>(
    providerStatus?.configured ? defaultMode : 'demo_simulated'
  );
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [revisionText, setRevisionText] = useState(task?.revisionInstructions || '');
  const [reviewError, setReviewError] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [attachmentDraft, setAttachmentDraft] = useState(task?.attachmentNote || '');

  if (!task) {
    return (
      <EmptyState
        title="Task not found"
        description="Select a task from the Task Manager or Project Board to inspect its outputs, comments, and execution history."
        actionLabel="Back to Task Manager"
        onAction={() => onNavigate('tasks')}
      />
    );
  }

  const taskOutputs = outputs.filter((o) => o.taskId === task.id);
  const latestOutput = taskOutputs[0];
  const taskLogs = logs.filter((l) => l.taskId === task.id);
  const taskComments = comments
    .filter((c) => c.taskId === task.id)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const depTasks = (task.dependencies || [])
    .map((id) => allTasks.find((t) => t.id === id))
    .filter((t): t is TaskItem => Boolean(t));
  const unmetDeps = depTasks.filter(
    (d) =>
      d.status !== 'Completed' &&
      d.status !== 'Approved' &&
      !(d.status === 'In Review' && Boolean(d.latestOutputId))
  );
  const needsApproval = Boolean(task.requiresHumanApproval) && !task.approvalGranted;

  const handleRun = async () => {
    setRunning(true);
    try {
      await onRunTask(task.id, mode);
    } finally {
      setRunning(false);
    }
  };

  const [copyError, setCopyError] = useState('');

  const handleCopy = async () => {
    if (!latestOutput) return;
    setCopyError('');
    const result = await copyTextToClipboard(latestOutput.content);
    if (result.ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } else {
      setCopyError(result.error || 'Could not copy to clipboard.');
    }
  };

  const handleDecision = async (decision: 'Approved' | 'Rejected' | 'Changes Requested') => {
    setReviewError('');
    const err = await onSubmitReview({
      taskId: task.id,
      decision,
      notes: reviewNote.trim(),
      revisionInstructions: revisionText.trim(),
    });
    if (err) {
      setReviewError(err);
    } else {
      setReviewNote('');
    }
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    onAddComment(task.id, commentBody.trim());
    setCommentBody('');
  };

  const assigneeValue = `${task.assigneeType}:${task.assigneeId}`;

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('tasks')}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Task Manager
      </button>

      <PageHeader
        title={task.title}
        description={task.description}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {task.assigneeType === 'agent' && (
              <>
                <select
                  aria-label="Execution mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as ExecutionMode)}
                  className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
                >
                  <option value="live">Live AI Engine</option>
                  <option value="demo_simulated">Simulated Demo</option>
                </select>
                {needsApproval ? (
                  <button
                    type="button"
                    onClick={() => onGrantApproval(task.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-amber-500 cursor-pointer"
                  >
                    <ShieldAlert className="h-4 w-4" />
                    Approve Gate
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={running || unmetDeps.length > 0}
                    onClick={handleRun}
                    className={primaryButtonClass()}
                  >
                    {running ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : task.status === 'Failed' || task.status === 'Changes Requested' ? (
                      <RotateCcw className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    {running
                      ? 'Executing...'
                      : task.status === 'Changes Requested'
                      ? 'Re-Run with Revisions'
                      : task.status === 'Failed'
                      ? 'Retry Task'
                      : 'Execute Task'}
                  </button>
                )}
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <MetaLine
          items={[
            `Status: ${task.status}`,
            `Assignee: ${task.assigneeName} (${task.assigneeType})`,
            `Priority: ${task.priority}`,
            `Attempts: ${task.attempts || 0}`,
            `Due ${task.dueDate}`,
            task.reassignedAt ? `Reassigned ${formatTimeAgo(task.reassignedAt)}` : null,
          ]}
        />
        <CopyPromptButton
          text={`${task.title}\n\n${task.description || ''}`.trim()}
          label="Copy Prompt"
          size="xs"
        />
      </div>

      {needsApproval && (
        <NoticeStrip
          tone="info"
          title="Human Approval Required"
          message="This task involves external messaging, publishing, spending, or irreversible action. Explicit owner approval is required before execution."
        />
      )}

      {unmetDeps.length > 0 && (
        <NoticeStrip
          tone="info"
          title="Waiting on Prerequisite Tasks"
          message={`Complete these tasks first before executing: ${unmetDeps.map((d) => d.title).join(', ')}.`}
        />
      )}

      {task.errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/35 px-5 py-4 text-sm text-rose-900 dark:text-rose-100"
        >
          <div className="font-semibold">Latest Execution Error</div>
          <p className="mt-1 text-xs leading-relaxed">{task.errorMessage}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Output, Review, Comments */}
        <div className="lg:col-span-8 space-y-6">
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Latest Output
                </h2>
                {latestOutput && (
                  <MetaLine
                    items={[
                      latestOutput.isSimulated ? 'SIMULATED (NOT LIVE AI)' : `Verified (${latestOutput.model})`,
                      `${latestOutput.latencyMs}ms`,
                      `~${latestOutput.estimatedInputTokens + latestOutput.estimatedOutputTokens} est. tokens`,
                    ]}
                  />
                )}
              </div>
              {latestOutput && (
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className={`${secondaryButtonClass()} whitespace-nowrap relative z-10 min-h-[38px]`}
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied successfully' : 'Copy Output'}
                  </button>
                  {copyError && (
                    <span role="alert" className="text-[11px] text-rose-700 dark:text-rose-300">
                      {copyError}
                    </span>
                  )}
                </div>
              )}
            </div>

            {latestOutput ? (
              <div className="p-6">
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {latestOutput.content}
                </pre>
              </div>
            ) : (
              <div className="px-6 py-10 text-sm text-slate-500 dark:text-slate-400">
                No execution output recorded yet. Run this task using Live AI Engine (when configured)
                or Simulated Demo Mode to capture output here.
              </div>
            )}
          </section>

          {/* Human Review Controls */}
          <section className={`${cardClass()} p-6 space-y-4`}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Deliverable Review & Revisions
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Review Note
                </label>
                <input
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Approval or rejection summary..."
                  className={inputClass()}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Revision Instructions (passed on agent re-run)
                </label>
                <input
                  type="text"
                  value={revisionText}
                  onChange={(e) => setRevisionText(e.target.value)}
                  placeholder="Specific changes to address..."
                  className={inputClass()}
                />
              </div>
            </div>
            {reviewError && <p className="text-xs text-rose-600 dark:text-rose-400">{reviewError}</p>}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDecision('Approved')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Approve Deliverable
              </button>
              <button
                type="button"
                onClick={() => handleDecision('Changes Requested')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-500 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Request Changes
              </button>
              <button
                type="button"
                onClick={() => handleDecision('Rejected')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
              >
                Reject Deliverable
              </button>
            </div>
            {task.reviewNote && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Last note: {task.reviewNote}
              </p>
            )}
          </section>

          {/* Task Comments */}
          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Task Comments ({taskComments.length})
              </h2>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
              {taskComments.length === 0 ? (
                <div className="px-6 py-6 text-xs text-slate-500 dark:text-slate-400">
                  No comments yet. Leave feedback or handoff context for collaborators.
                </div>
              ) : (
                taskComments.map((c) => (
                  <div key={c.id} className="px-6 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {c.authorName}
                      </span>
                      <MetaLine items={[c.authorRole, formatTimeAgo(c.createdAt)]} />
                    </div>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {c.body}
                    </p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleCommentSubmit}
              className="px-6 py-4 border-t border-slate-200 dark:border-[#1E2942] flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Add a comment for your team..."
                className={inputClass()}
              />
              <button type="submit" className={primaryButtonClass()}>
                Post Comment
              </button>
            </form>
          </section>
        </div>

        {/* Right Column: Collaboration Metadata, Dependencies, Execution Logs */}
        <div className="lg:col-span-4 space-y-6">
          <section className={`${cardClass()} p-5 space-y-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Assignment & Context
            </h3>

            <div>
              <label
                htmlFor="td-reassign"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Assignee (Human or AI)
              </label>
              <select
                id="td-reassign"
                value={assigneeValue}
                onChange={(e) => {
                  const [type, id] = e.target.value.split(':') as ['agent' | 'human', string];
                  const target =
                    type === 'agent'
                      ? agents.find((a) => a.id === id)
                      : members.find((m) => m.id === id);
                  if (target) {
                    onReassignTask(task.id, type, target.id, target.name);
                  }
                }}
                className={inputClass()}
              >
                <optgroup label="AI Agents">
                  {agents.map((a) => (
                    <option key={a.id} value={`agent:${a.id}`}>
                      {a.name} ({a.role})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Human Members">
                  {members.map((m) => (
                    <option key={m.id} value={`human:${m.id}`}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label
                htmlFor="td-project"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Linked Project
              </label>
              <select
                id="td-project"
                value={task.projectId || ''}
                onChange={(e) =>
                  onUpdateTaskMeta(task.id, { projectId: e.target.value || undefined })
                }
                className={inputClass()}
              >
                <option value="">No project linked</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="td-attach"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                <Paperclip className="h-3.5 w-3.5" />
                Attachment Reference Note
              </label>
              <textarea
                id="td-attach"
                rows={2}
                value={attachmentDraft}
                onChange={(e) => setAttachmentDraft(e.target.value)}
                placeholder="Paste doc URL or file reference note..."
                className={inputClass()}
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Reference note only (no binary upload server).
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTaskMeta(task.id, { attachmentNote: attachmentDraft.trim() })
                  }
                  className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer shrink-0"
                >
                  Save
                </button>
              </div>
            </div>
          </section>

          <section className={`${cardClass()} p-5`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Task Dependencies ({depTasks.length})
            </h3>
            {depTasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No prerequisite tasks required.
              </p>
            ) : (
              <div className="space-y-2.5">
                {depTasks.map((d) => (
                  <div
                    key={d.id}
                    className="pb-2.5 border-b border-slate-200 dark:border-[#1E2942] last:border-b-0 last:pb-0"
                  >
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {d.title}
                    </div>
                    <MetaLine items={[d.assigneeName, d.status]} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`${cardClass()} overflow-hidden`}>
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Execution Logs ({taskLogs.length})
              </h3>
            </div>
            {taskLogs.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
                No execution attempts recorded for this task yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {taskLogs.map((log) => (
                  <div key={log.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          log.status === 'Completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : log.status === 'Failed' || log.status === 'Blocked'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatShortDate(log.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{log.message}</p>
                    {log.errorDetail && (
                      <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-400">
                        {log.errorDetail}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
