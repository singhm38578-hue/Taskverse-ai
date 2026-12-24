import React, { useMemo, useState } from 'react';
import { ArrowLeft, MessageSquare, Plus, Save } from 'lucide-react';
import {
  AIAgent,
  AuditLogEntry,
  BoardColumnStatus,
  HumanMember,
  PageRoute,
  Project,
  ProjectStatus,
  TaskItem,
  TaskPriority,
} from '../types';
import {
  EmptyState,
  MetaLine,
  PageHeader,
  cardClass,
  formatShortDate,
  formatTimeAgo,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const BOARD_COLUMNS: BoardColumnStatus[] = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

function inferBoardStatus(task: TaskItem): BoardColumnStatus {
  if (task.boardStatus) return task.boardStatus;
  if (task.status === 'Completed' || task.status === 'Approved') return 'Completed';
  if (task.status === 'In Review' || task.status === 'Changes Requested') return 'In Review';
  if (task.status === 'Running' || task.status === 'In Progress') return 'In Progress';
  if (task.status === 'Blocked' || task.status === 'Failed' || task.status === 'Rejected') {
    return 'Blocked';
  }
  if (task.status === 'Backlog') return 'Backlog';
  return 'To Do';
}

export function ProjectDetailsPage({
  project,
  tasks,
  members,
  agents,
  auditLogs,
  onUpdateProject,
  onMoveTaskBoardStatus,
  onCreateProjectTask,
  onSelectTask,
  onOpenProjectChat,
  onNavigate,
}: {
  project: Project | undefined;
  tasks: TaskItem[];
  members: HumanMember[];
  agents: AIAgent[];
  auditLogs: AuditLogEntry[];
  onUpdateProject: (id: string, patch: Partial<Project>) => void;
  onMoveTaskBoardStatus: (taskId: string, boardStatus: BoardColumnStatus) => void;
  onCreateProjectTask: (data: {
    projectId: string;
    title: string;
    description: string;
    assigneeType: 'agent' | 'human';
    assigneeId: string;
    assigneeName: string;
    priority: TaskPriority;
    dueDate: string;
    boardStatus: BoardColumnStatus;
    requiresHumanApproval: boolean;
  }) => void;
  onSelectTask: (id: string) => void;
  onOpenProjectChat: (projectId: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [notes, setNotes] = useState(project?.sharedNotes || '');
  const [status, setStatus] = useState<ProjectStatus>(project?.status || 'Active');
  const [showAddTask, setShowAddTask] = useState(false);
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tType, setTType] = useState<'agent' | 'human'>('agent');
  const [tAssigneeId, setTAssigneeId] = useState(agents[0]?.id || '');
  const [tPriority, setTPriority] = useState<TaskPriority>('Medium');
  const [tColumn, setTColumn] = useState<BoardColumnStatus>('To Do');
  const [tDueDate, setTDueDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [tError, setTError] = useState('');

  const projectTasks = useMemo(
    () => (project ? tasks.filter((t) => t.projectId === project.id) : []),
    [tasks, project]
  );

  const projectActivity = useMemo(() => {
    if (!project) return [];
    const nameLower = project.name.toLowerCase();
    const taskTitles = new Set(projectTasks.map((t) => t.title.toLowerCase()));
    return auditLogs
      .filter(
        (l) =>
          l.detail.toLowerCase().includes(nameLower) ||
          l.action.toLowerCase().includes(nameLower) ||
          Array.from(taskTitles).some((title) => l.action.toLowerCase().includes(title)) ||
          l.category === 'Project'
      )
      .slice(0, 8);
  }, [auditLogs, project, projectTasks]);

  if (!project) {
    return (
      <EmptyState
        title="Project not found"
        description="Select a project from the Projects directory to view its collaborative task board and shared notes."
        actionLabel="Back to Projects"
        onAction={() => onNavigate('projects')}
      />
    );
  }

  const doneCount = projectTasks.filter((t) => inferBoardStatus(t) === 'Completed').length;
  const pct =
    projectTasks.length > 0 ? Math.round((doneCount / projectTasks.length) * 100) : 0;

  const toggleMember = (id: string) => {
    const next = project.memberIds.includes(id)
      ? project.memberIds.filter((x) => x !== id)
      : [...project.memberIds, id];
    onUpdateProject(project.id, { memberIds: next });
  };

  const toggleAgent = (id: string) => {
    const next = project.agentIds.includes(id)
      ? project.agentIds.filter((x) => x !== id)
      : [...project.agentIds, id];
    onUpdateProject(project.id, { agentIds: next });
  };

  const handleSaveNotes = () => {
    onUpdateProject(project.id, { sharedNotes: notes, status });
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (tTitle.trim().length < 3) {
      setTError('Task title must be at least 3 characters.');
      return;
    }
    const list = tType === 'agent' ? agents : members;
    const chosen = list.find((x) => x.id === tAssigneeId) || list[0];
    if (!chosen) {
      setTError('Add at least one assignee to this workspace.');
      return;
    }
    setTError('');
    onCreateProjectTask({
      projectId: project.id,
      title: tTitle.trim(),
      description: tDesc.trim() || 'Project deliverable created from collaborative board.',
      assigneeType: tType,
      assigneeId: chosen.id,
      assigneeName: chosen.name,
      priority: tPriority,
      dueDate: tDueDate,
      boardStatus: tColumn,
      requiresHumanApproval: tColumn === 'Blocked',
    });
    setTTitle('');
    setTDesc('');
    setShowAddTask(false);
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('projects')}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Projects
      </button>

      <PageHeader
        title={project.name}
        description={project.description}
        actions={
          <>
            <button
              type="button"
              onClick={() => onOpenProjectChat(project.id)}
              className={secondaryButtonClass()}
            >
              <MessageSquare className="h-4 w-4" />
              Open Channel
            </button>
            <button
              type="button"
              onClick={() => setShowAddTask((v) => !v)}
              className={primaryButtonClass()}
            >
              <Plus className="h-4 w-4" />
              {showAddTask ? 'Close Task Form' : 'Add Board Task'}
            </button>
          </>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <MetaLine
          items={[
            `Status: ${project.status}`,
            `Owner: ${project.ownerName}`,
            `${project.memberIds.length} human members`,
            `${project.agentIds.length} AI agents`,
            `Target ${formatShortDate(project.targetDate)}`,
            `${doneCount}/${projectTasks.length} completed (${pct}%)`,
          ]}
        />
        <div className="w-full sm:w-56 h-2 rounded-full bg-slate-200 dark:bg-[#1E2942] overflow-hidden shrink-0">
          <div
            className="h-full rounded-full bg-violet-600 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {showAddTask && (
        <form onSubmit={handleAddTask} className={`${cardClass()} p-5 space-y-4`}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            New Task in {project.name}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="Task title..."
              className={`${inputClass()} md:col-span-2`}
            />
            <select
              value={tColumn}
              onChange={(e) => setTColumn(e.target.value as BoardColumnStatus)}
              className={inputClass()}
            >
              {BOARD_COLUMNS.map((c) => (
                <option key={c} value={c}>
                  Column: {c}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={tDesc}
            onChange={(e) => setTDesc(e.target.value)}
            placeholder="Deliverable details and acceptance criteria..."
            className={inputClass()}
          />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={tType}
              onChange={(e) => {
                const nextType = e.target.value as 'agent' | 'human';
                setTType(nextType);
                setTAssigneeId(
                  nextType === 'agent' ? agents[0]?.id || '' : members[0]?.id || ''
                );
              }}
              className={inputClass()}
            >
              <option value="agent">Assign to AI Agent</option>
              <option value="human">Assign to Human</option>
            </select>
            <select
              value={tAssigneeId}
              onChange={(e) => setTAssigneeId(e.target.value)}
              className={inputClass()}
            >
              {(tType === 'agent' ? agents : members).map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
            <select
              value={tPriority}
              onChange={(e) => setTPriority(e.target.value as TaskPriority)}
              className={inputClass()}
            >
              <option value="Low">Low Priority</option>
              <option value="Medium">Medium Priority</option>
              <option value="High">High Priority</option>
              <option value="Urgent">Urgent</option>
            </select>
            <input
              type="date"
              value={tDueDate}
              onChange={(e) => setTDueDate(e.target.value)}
              className={inputClass()}
            />
          </div>
          {tError && <p className="text-xs text-rose-600 dark:text-rose-400">{tError}</p>}
          <div className="flex items-center gap-2.5">
            <button type="submit" className={primaryButtonClass()}>
              Add to Board
            </button>
            <button
              type="button"
              onClick={() => setShowAddTask(false)}
              className={secondaryButtonClass()}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* 6-Column Collaborative Task Board */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Project Task Board ({projectTasks.length})
        </h2>
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-cols-6 gap-3 min-w-[1080px]">
            {BOARD_COLUMNS.map((col) => {
              const colTasks = projectTasks.filter((t) => inferBoardStatus(t) === col);
              return (
                <div
                  key={col}
                  className="rounded-xl border border-slate-200 dark:border-[#1E2942] bg-slate-50/80 dark:bg-[#0B1120] p-3 flex flex-col gap-2.5 min-h-[260px]"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-[#1E2942]">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {col}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {colTasks.length}
                    </span>
                  </div>

                  {colTasks.length === 0 ? (
                    <div className="py-6 text-center text-[11px] text-slate-400 dark:text-slate-500">
                      No tasks
                    </div>
                  ) : (
                    colTasks.map((task) => (
                      <div
                        key={task.id}
                        className="rounded-lg border border-slate-200 dark:border-[#24324D] bg-white dark:bg-[#0F1629] p-3 space-y-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTask(task.id);
                            onNavigate('task-details');
                          }}
                          className="text-left text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-violet-700 dark:hover:text-violet-400 leading-snug cursor-pointer"
                        >
                          {task.title}
                        </button>
                        <MetaLine
                          items={[
                            task.assigneeName,
                            task.assigneeType === 'agent' ? 'AI' : 'Human',
                            task.priority,
                          ]}
                        />
                        <select
                          aria-label={`Move ${task.title}`}
                          value={col}
                          onChange={(e) =>
                            onMoveTaskBoardStatus(
                              task.id,
                              e.target.value as BoardColumnStatus
                            )
                          }
                          className="w-full rounded-md border border-slate-200 dark:border-[#2A3856] bg-slate-50 dark:bg-[#090E1C] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer"
                        >
                          {BOARD_COLUMNS.map((opt) => (
                            <option key={opt} value={opt}>
                              Move to: {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Shared Notes, Team Roster & Project Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`lg:col-span-6 ${cardClass()} p-5 space-y-4`}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Shared Project Notes & Status
            </h3>
            <select
              aria-label="Project status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              className="rounded-lg border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#090E1C] px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              <option value="Planning">Planning</option>
              <option value="Active">Active</option>
              <option value="On Hold">On Hold</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
          <textarea
            rows={6}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record shared briefs, review criteria, links, or decisions for humans and AI agents..."
            className={inputClass()}
          />
          <button
            type="button"
            onClick={handleSaveNotes}
            className={primaryButtonClass()}
          >
            <Save className="h-3.5 w-3.5" />
            Save Notes & Status
          </button>
        </section>

        <section className={`lg:col-span-6 ${cardClass()} p-5 space-y-5`}>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Project Human Members ({project.memberIds.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {members.map((m) => (
                <label
                  key={m.id}
                  className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={project.memberIds.includes(m.id)}
                    onChange={() => toggleMember(m.id)}
                    className="h-3.5 w-3.5 rounded accent-violet-600"
                  />
                  <span className="truncate">{m.name} ({m.role})</span>
                </label>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-[#1E2942]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Assigned AI Agents ({project.agentIds.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {agents.map((a) => (
                <label
                  key={a.id}
                  className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={project.agentIds.includes(a.id)}
                    onChange={() => toggleAgent(a.id)}
                    className="h-3.5 w-3.5 rounded accent-violet-600"
                  />
                  <span className="truncate">{a.name}</span>
                </label>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Project Activity Timeline */}
      <section className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Project Activity Timeline
          </h3>
        </div>
        {projectActivity.length === 0 ? (
          <div className="px-6 py-8 text-xs text-slate-500 dark:text-slate-400">
            Activity linked to this project will appear here as tasks move and notes update.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {projectActivity.map((entry) => (
              <div key={entry.id} className="px-6 py-3.5">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {entry.action}
                </div>
                <div className="mt-1">
                  <MetaLine
                    items={[
                      entry.actor,
                      entry.category,
                      entry.outcome,
                      formatTimeAgo(entry.timestamp),
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
