import React, { useMemo, useState } from 'react';
import { Plus, Check, X, ArrowRight, Play, RotateCcw } from 'lucide-react';
import {
  AIAgent,
  ExecutionMode,
  HumanMember,
  PageRoute,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../types';
import {
  EmptyState,
  MetaLine,
  PageHeader,
  cardClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const STATUS_TABS: ('All' | TaskStatus)[] = [
  'All',
  'Pending',
  'Running',
  'Completed',
  'Failed',
  'In Review',
  'Blocked',
];

export function TaskManagerPage({
  tasks,
  agents,
  members,
  defaultMode,
  onCreateTask,
  onReviewTask,
  onUpdateStatus,
  onRunTask,
  onSelectTask,
  onNavigate,
}: {
  tasks: TaskItem[];
  agents: AIAgent[];
  members: HumanMember[];
  defaultMode: ExecutionMode;
  onCreateTask: (task: {
    title: string;
    description: string;
    assigneeType: 'agent' | 'human';
    assigneeId: string;
    assigneeName: string;
    priority: TaskPriority;
    dueDate: string;
    demoCreditsEstimated: number;
    requiresHumanApproval: boolean;
  }) => void;
  onReviewTask: (id: string, decision: 'Approved' | 'Rejected', note: string) => void;
  onUpdateStatus: (id: string, status: TaskStatus) => void;
  onRunTask: (taskId: string, mode: ExecutionMode) => Promise<boolean>;
  onSelectTask: (id: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [filter, setFilter] = useState<'All' | TaskStatus>('All');
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeType, setAssigneeType] = useState<'agent' | 'human'>('agent');
  const [assigneeId, setAssigneeId] = useState(agents[0]?.id || members[0]?.id || '');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [dueDate, setDueDate] = useState('2027-01-04');
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [error, setError] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [runningId, setRunningId] = useState<string | null>(null);

  const filtered = useMemo(
    () => (filter === 'All' ? tasks : tasks.filter((t) => t.status === filter)),
    [tasks, filter]
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      setError('Task title must be at least 3 characters.');
      return;
    }
    const pool = assigneeType === 'agent' ? agents : members;
    const match = pool.find((x) => x.id === assigneeId) || pool[0];
    if (!match) {
      setError('Select an agent or human team member.');
      return;
    }
    setError('');
    onCreateTask({
      title: title.trim(),
      description: description.trim() || 'Task created inside TASKVERSE AI Task Manager.',
      assigneeType,
      assigneeId: match.id,
      assigneeName: match.name,
      priority,
      dueDate,
      demoCreditsEstimated: assigneeType === 'agent' ? 3 : 0,
      requiresHumanApproval: requiresApproval,
    });
    setTitle('');
    setDescription('');
    setRequiresApproval(false);
    setShowCreate(false);
  };

  const handleAssigneeTypeChange = (type: 'agent' | 'human') => {
    setAssigneeType(type);
    const pool = type === 'agent' ? agents : members;
    setAssigneeId(pool[0]?.id || '');
  };

  const handleRun = async (id: string) => {
    setRunningId(id);
    try {
      await onRunTask(id, defaultMode);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Task Manager"
        description="Assign work to specialized AI agents or humans, execute eligible tasks, review outputs, and retry failures."
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('ai-manager')}
              className={secondaryButtonClass()}
            >
              AI Manager
            </button>
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className={primaryButtonClass()}
            >
              <Plus className="h-4 w-4" />
              {showCreate ? 'Close Form' : 'New Task'}
            </button>
          </>
        }
      />

      {showCreate && (
        <form onSubmit={handleCreate} className={`${cardClass()} p-6 space-y-4`}>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Create & Assign Task
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="t-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Task Title
              </label>
              <input
                id="t-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Compare pricing across 5 competitors"
                className={inputClass()}
              />
            </div>
            <div>
              <label htmlFor="t-due" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Due Date
              </label>
              <input
                id="t-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClass()}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="t-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Assignee Type
              </label>
              <select
                id="t-type"
                value={assigneeType}
                onChange={(e) => handleAssigneeTypeChange(e.target.value as 'agent' | 'human')}
                className={inputClass()}
              >
                <option value="agent">AI Agent</option>
                <option value="human">Human Member</option>
              </select>
            </div>
            <div>
              <label htmlFor="t-assignee" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Assign To
              </label>
              <select
                id="t-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={inputClass()}
              >
                {(assigneeType === 'agent' ? agents : members).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="t-priority" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Priority
              </label>
              <select
                id="t-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={inputClass()}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="t-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Instructions / Scope
            </label>
            <textarea
              id="t-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline the exact deliverable expected."
              className={inputClass()}
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(e) => setRequiresApproval(e.target.checked)}
              className="h-4 w-4 rounded accent-violet-600"
            />
            Require explicit human approval before executing (external/irreversible action)
          </label>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex items-center gap-3">
            <button type="submit" className={primaryButtonClass()}>
              Assign Task
            </button>
            <button type="button" onClick={() => setShowCreate(false)} className={secondaryButtonClass()}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No tasks match this status"
          description="Create a new task, switch filter tabs, or generate a multi-agent plan in AI Manager."
          actionLabel="Create Task"
          onAction={() => setShowCreate(true)}
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((task) => {
            const isReviewing = reviewingId === task.id;
            return (
              <div key={task.id} className={`${cardClass()} p-5 sm:p-6`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTask(task.id);
                        onNavigate('task-details');
                      }}
                      className="text-left text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer"
                    >
                      {task.title}
                    </button>
                    <div className="mt-1">
                      <MetaLine
                        items={[
                          task.assigneeName,
                          task.assigneeType === 'agent' ? 'AI Agent' : 'Human',
                          `Priority: ${task.priority}`,
                          `Due ${task.dueDate}`,
                          `Attempts: ${task.attempts || 0}`,
                        ]}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-xs font-semibold ${
                        task.status === 'Approved' || task.status === 'Completed'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : task.status === 'Blocked' || task.status === 'Rejected' || task.status === 'Failed'
                          ? 'text-rose-700 dark:text-rose-400'
                          : task.status === 'In Review' || task.status === 'Running'
                          ? 'text-violet-700 dark:text-violet-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {task.status}
                    </span>
                  </div>
                </div>

                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {task.description}
                </p>

                {task.errorMessage && (
                  <p className="mt-2 text-xs text-rose-700 dark:text-rose-400">
                    Error: {task.errorMessage}
                  </p>
                )}

                {task.deliverableSummary && (
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#1E2942] text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Summary:{' '}
                    </span>
                    {task.deliverableSummary}
                  </div>
                )}

                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-[#1E2942] flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTask(task.id);
                      onNavigate('task-details');
                    }}
                    className={secondaryButtonClass()}
                  >
                    View Output & Logs
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>

                  {task.assigneeType === 'agent' && task.status === 'Pending' && (
                    <button
                      type="button"
                      disabled={runningId === task.id}
                      onClick={() => handleRun(task.id)}
                      className={primaryButtonClass()}
                    >
                      <Play className="h-3.5 w-3.5" />
                      {runningId === task.id ? 'Running...' : 'Run Task'}
                    </button>
                  )}

                  {task.assigneeType === 'agent' && task.status === 'Failed' && (
                    <button
                      type="button"
                      disabled={runningId === task.id}
                      onClick={() => handleRun(task.id)}
                      className={secondaryButtonClass()}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}

                  {task.status === 'In Review' && !isReviewing && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewingId(task.id);
                        setReviewNote('');
                      }}
                      className={secondaryButtonClass()}
                    >
                      Review Deliverable
                    </button>
                  )}

                  {task.assigneeType === 'human' && task.status === 'Pending' && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(task.id, 'Completed')}
                      className={secondaryButtonClass()}
                    >
                      Mark Completed
                    </button>
                  )}

                  {isReviewing && (
                    <div className="w-full space-y-3 pt-2">
                      <input
                        type="text"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="Add optional approval or rejection feedback..."
                        className={inputClass()}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onReviewTask(task.id, 'Approved', reviewNote.trim() || 'Approved by workspace reviewer.');
                            setReviewingId(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onReviewTask(task.id, 'Rejected', reviewNote.trim() || 'Revision requested.');
                            setReviewingId(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => setReviewingId(null)}
                          className={secondaryButtonClass()}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
