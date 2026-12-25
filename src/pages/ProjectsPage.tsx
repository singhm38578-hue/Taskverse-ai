import React, { useMemo, useState } from 'react';
import { Plus, ArrowRight, FolderKanban, Search } from 'lucide-react';
import {
  AIAgent,
  HumanMember,
  PageRoute,
  Project,
  ProjectStatus,
  TaskItem,
} from '../types';
import {
  EmptyState,
  MetaLine,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const STATUS_FILTERS: ('All' | ProjectStatus)[] = [
  'All',
  'Planning',
  'Active',
  'On Hold',
  'Completed',
];

export function ProjectsPage({
  projects,
  tasks,
  members,
  agents,
  onCreateProject,
  onSelectProject,
  onNavigate,
}: {
  projects: Project[];
  tasks: TaskItem[];
  members: HumanMember[];
  agents: AIAgent[];
  onCreateProject: (data: {
    name: string;
    description: string;
    status: ProjectStatus;
    targetDate: string;
    memberIds: string[];
    agentIds: string[];
  }) => void;
  onSelectProject: (id: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [filter, setFilter] = useState<'All' | ProjectStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Active');
  const [targetDate, setTargetDate] = useState(
    new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10)
  );
  const [selectedMembers, setSelectedMembers] = useState<string[]>(() =>
    members.slice(0, 2).map((m) => m.id)
  );
  const [selectedAgents, setSelectedAgents] = useState<string[]>(() =>
    agents.slice(0, 2).map((a) => a.id)
  );
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (filter !== 'All' && p.status !== filter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.ownerName.toLowerCase().includes(q)
      );
    });
  }, [projects, filter, searchQuery]);

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Project name must be at least 2 characters.');
      return;
    }
    setError('');
    onCreateProject({
      name: name.trim(),
      description: description.trim() || 'Collaborative workspace project for humans and AI agents.',
      status,
      targetDate,
      memberIds: selectedMembers,
      agentIds: selectedAgents,
    });
    setName('');
    setDescription('');
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collaborative Projects"
        description="Coordinate human teammates and specialized AI agents on shared deliverables, boards, notes, and discussions."
        actions={
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className={primaryButtonClass()}
          >
            <Plus className="h-4 w-4" />
            {showForm ? 'Close Form' : 'New Project'}
          </button>
        }
      />

      {showForm && (
        <form onSubmit={handleSubmit} className={`${cardClass()} p-6 space-y-5`}>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Create Project
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label
                htmlFor="proj-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Project Name
              </label>
              <input
                id="proj-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Q1 Product Launch Campaign"
                className={inputClass()}
              />
            </div>
            <div>
              <label
                htmlFor="proj-status"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Initial Status
              </label>
              <select
                id="proj-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className={inputClass()}
              >
                <option value="Planning">Planning</option>
                <option value="Active">Active</option>
                <option value="On Hold">On Hold</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label
                htmlFor="proj-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Description
              </label>
              <textarea
                id="proj-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Define the project goal and expected human + AI deliverables."
                className={inputClass()}
              />
            </div>
            <div>
              <label
                htmlFor="proj-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Target Date
              </label>
              <input
                id="proj-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className={inputClass()}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-200 dark:border-[#1E2942]">
            <div>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Assign Human Members ({selectedMembers.length})
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {members.map((m) => (
                  <label
                    key={m.id}
                    className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedMembers.includes(m.id)}
                      onChange={() => toggleId(selectedMembers, m.id, setSelectedMembers)}
                      className="h-3.5 w-3.5 rounded accent-violet-600"
                    />
                    <span className="font-medium">{m.name}</span>
                    <span className="text-slate-500 dark:text-slate-400">· {m.role}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Assign AI Agents ({selectedAgents.length})
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {agents.map((a) => (
                  <label
                    key={a.id}
                    className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedAgents.includes(a.id)}
                      onChange={() => toggleId(selectedAgents, a.id, setSelectedAgents)}
                      className="h-3.5 w-3.5 rounded accent-violet-600"
                    />
                    <span className="font-medium">{a.name}</span>
                    <span className="text-slate-500 dark:text-slate-400">· {a.role}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center gap-3">
            <button type="submit" className={primaryButtonClass()}>
              Create Project
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className={secondaryButtonClass()}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090E1C] w-fit">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                filter === s
                  ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects..."
            aria-label="Search projects"
            className={`${inputClass()} pl-9 text-xs`}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No projects match this filter"
          description="Create a collaborative project to group human teammates, AI agents, task boards, and shared notes."
          actionLabel="Create First Project"
          onAction={() => setShowForm(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((project) => {
            const pTasks = tasks.filter((t) => t.projectId === project.id);
            const doneCount = pTasks.filter(
              (t) =>
                t.status === 'Completed' ||
                t.status === 'Approved' ||
                t.boardStatus === 'Completed'
            ).length;
            const reviewCount = pTasks.filter(
              (t) => t.status === 'In Review' || t.boardStatus === 'In Review'
            ).length;
            const pct = pTasks.length > 0 ? Math.round((doneCount / pTasks.length) * 100) : 0;

            return (
              <article
                key={project.id}
                className={`${cardClass()} p-6 flex flex-col justify-between gap-5`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <FolderKanban className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {project.name}
                      </h3>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        project.status === 'Completed'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : project.status === 'Active'
                          ? 'text-violet-700 dark:text-violet-400'
                          : project.status === 'On Hold'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {project.status}
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                    {project.description}
                  </p>

                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-500 dark:text-slate-400">Progress</span>
                      <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                        {doneCount}/{pTasks.length} tasks · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1E2942] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-violet-600 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-[#1E2942] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <MetaLine
                    items={[
                      `${project.memberIds.length} human${project.memberIds.length === 1 ? '' : 's'}`,
                      `${project.agentIds.length} AI agent${project.agentIds.length === 1 ? '' : 's'}`,
                      reviewCount > 0 ? `${reviewCount} in review` : null,
                      `Due ${formatShortDate(project.targetDate)}`,
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProject(project.id);
                      onNavigate('project-details');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline shrink-0 cursor-pointer"
                  >
                    Open Board
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
