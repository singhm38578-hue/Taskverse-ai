import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Pencil, Plus } from 'lucide-react';
import { AIAgent, HumanMember, PageRoute, Project, Workspace } from '../types';
import {
  EmptyState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

const FOCUS_AREAS = [
  'Startup & Product Launch',
  'E-Commerce & Retail',
  'Marketing & Content Agency',
  'Customer Support & Operations',
  'Software & Engineering',
  'Personal / General Operations',
];

export function WorkspacesPage({
  workspaces,
  activeWorkspaceId,
  agents,
  members,
  projects,
  onSwitchWorkspace,
  onCreateWorkspace,
  onUpdateWorkspace,
  onNavigate,
}: {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  agents: AIAgent[];
  members: HumanMember[];
  projects: Project[];
  onSwitchWorkspace: (id: string) => void;
  onCreateWorkspace: (data: { name: string; industry: string; description: string }) => void;
  onUpdateWorkspace: (id: string, patch: { name: string; industry: string; description: string }) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [showSetup, setShowSetup] = useState(false);
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState(FOCUS_AREAS[0]);
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editIndustry, setEditIndustry] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editError, setEditError] = useState('');

  const resetSetup = () => {
    setSetupStep(1);
    setName('');
    setIndustry(FOCUS_AREAS[0]);
    setDescription('');
    setError('');
  };

  const handleNextStep = () => {
    if (setupStep === 1 && name.trim().length < 2) {
      setError('Enter a workspace name (at least 2 characters).');
      return;
    }
    setError('');
    setSetupStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : s));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (setupStep < 3) {
      handleNextStep();
      return;
    }
    if (name.trim().length < 2) {
      setError('Workspace name must be at least 2 characters.');
      setSetupStep(1);
      return;
    }
    setError('');
    onCreateWorkspace({
      name: name.trim(),
      industry: industry.trim() || 'General Operations',
      description: description.trim() || `Collaborative workspace for ${name.trim()}.`,
    });
    resetSetup();
    setShowSetup(false);
  };

  const startEdit = (ws: Workspace) => {
    setEditingId(ws.id);
    setEditName(ws.name);
    setEditIndustry(ws.industry);
    setEditDesc(ws.description);
    setEditError('');
  };

  const saveEdit = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (editName.trim().length < 2) {
      setEditError('Workspace name must be at least 2 characters.');
      return;
    }
    onUpdateWorkspace(id, {
      name: editName.trim(),
      industry: editIndustry.trim() || 'General Operations',
      description: editDesc.trim(),
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workspaces"
        description="Keep each business, team, or client completely separate with its own projects, tasks, members, and automations."
        actions={
          <button
            type="button"
            onClick={() => {
              if (showSetup) resetSetup();
              setShowSetup((v) => !v);
            }}
            className={`${primaryButtonClass()} min-h-[44px]`}
          >
            <Plus className="h-4 w-4" />
            {showSetup ? 'Close Setup' : 'New Workspace'}
          </button>
        }
      />

      <NoticeStrip
        tone="info"
        title="Workspace Isolation"
        message="Switching workspaces never mixes data across teams. Projects, tasks, members, chats, and automations stay strictly inside the selected workspace."
      />

      {/* Guided 3-Step Workspace Setup */}
      {showSetup && (
        <form onSubmit={handleSubmit} className={`${cardClass()} overflow-hidden max-w-2xl`}>
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E2942] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Guided Workspace Setup
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Step {setupStep} of 3 · {setupStep === 1 ? 'Name & Purpose' : setupStep === 2 ? 'Focus Area' : 'Review & Create'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 border-b border-slate-200 dark:border-[#1E2942] bg-slate-50 dark:bg-[#090E1C]">
            {([1, 2, 3] as const).map((s) => (
              <div
                key={s}
                className={`py-2.5 text-center text-xs font-medium ${
                  setupStep === s
                    ? 'text-violet-700 dark:text-violet-300 border-b-2 border-violet-600'
                    : s < setupStep
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {s}. {s === 1 ? 'Details' : s === 2 ? 'Focus' : 'Review'}
              </div>
            ))}
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            {setupStep === 1 && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="ws-name" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    Workspace Name
                  </label>
                  <input
                    id="ws-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Meridian Design Lab"
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label htmlFor="ws-desc" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    What will your team do here? (optional)
                  </label>
                  <textarea
                    id="ws-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g., Plan product launches, manage tasks, and review AI drafts."
                    className={inputClass()}
                  />
                </div>
              </div>
            )}

            {setupStep === 2 && (
              <div className="space-y-3">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Pick the main focus for "{name.trim() || 'your workspace'}"
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {FOCUS_AREAS.map((area) => (
                    <button
                      key={area}
                      type="button"
                      onClick={() => setIndustry(area)}
                      className={`text-left rounded-xl border px-3.5 py-3 min-h-[48px] text-sm transition-colors cursor-pointer ${
                        industry === area
                          ? 'border-violet-600 bg-violet-600/8 text-violet-900 dark:bg-violet-500/15 dark:text-violet-100 font-medium'
                          : 'border-slate-200 dark:border-[#1E2942] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#141E36]'
                      }`}
                    >
                      {area}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {setupStep === 3 && (
              <dl className="divide-y divide-slate-200 dark:divide-[#1E2942] border-y border-slate-200 dark:border-[#1E2942]">
                <div className="py-3">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Name</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{name.trim()}</dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Focus area</dt>
                  <dd className="mt-0.5 text-sm text-slate-900 dark:text-slate-100">{industry}</dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Purpose</dt>
                  <dd className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                    {description.trim() || `Collaborative workspace for ${name.trim()}.`}
                  </dd>
                </div>
              </dl>
            )}

            {error && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>

          <div className="px-5 sm:px-6 py-4 border-t border-slate-200 dark:border-[#1E2942] bg-slate-50/70 dark:bg-[#090E1C]/60 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (setupStep === 1) {
                  resetSetup();
                  setShowSetup(false);
                } else {
                  setSetupStep((s) => (s - 1) as 1 | 2 | 3);
                }
              }}
              className={`${secondaryButtonClass()} min-h-[42px]`}
            >
              <ArrowLeft className="h-4 w-4" />
              {setupStep === 1 ? 'Cancel' : 'Back'}
            </button>
            {setupStep < 3 ? (
              <button
                key="ws-step-next"
                type="button"
                onClick={handleNextStep}
                className={`${primaryButtonClass()} min-h-[42px]`}
              >
                Next
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                key="ws-step-submit"
                type="submit"
                className={`${primaryButtonClass()} min-h-[42px]`}
              >
                <Check className="h-4 w-4" />
                Create Workspace
              </button>
            )}
          </div>
        </form>
      )}

      {workspaces.length === 0 ? (
        <EmptyState
          title="No workspaces yet"
          description="Create your first workspace to organize projects, tasks, team members, and automations."
          actionLabel="Start Guided Setup"
          onAction={() => setShowSetup(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {workspaces.map((ws) => {
            const isCurrent = ws.id === activeWorkspaceId;
            const isEditing = editingId === ws.id;
            const wsAgentCount = agents.filter((a) => a.workspaceId === ws.id).length;
            const wsMemberCount = members.filter((m) => m.workspaceId === ws.id).length;
            const wsProjectCount = projects.filter((p) => p.workspaceId === ws.id).length;

            return (
              <div
                key={ws.id}
                className={`${cardClass()} p-5 sm:p-6 flex flex-col justify-between ${
                  isCurrent ? 'ring-1 ring-violet-600/40 dark:ring-violet-500/50' : ''
                }`}
              >
                {isEditing ? (
                  <form onSubmit={(e) => saveEdit(e, ws.id)} className="space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Edit Workspace
                    </h3>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Workspace name"
                      className={inputClass()}
                    />
                    <input
                      type="text"
                      value={editIndustry}
                      onChange={(e) => setEditIndustry(e.target.value)}
                      placeholder="Focus area"
                      className={inputClass()}
                    />
                    <textarea
                      rows={2}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="Description"
                      className={inputClass()}
                    />
                    {editError && <p className="text-xs text-rose-600 dark:text-rose-400">{editError}</p>}
                    <div className="flex items-center gap-2.5 pt-1">
                      <button type="submit" className={`${primaryButtonClass()} min-h-[42px]`}>
                        Save Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className={`${secondaryButtonClass()} min-h-[42px]`}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div>
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {ws.name}
                          </h3>
                          <div className="mt-1">
                            <MetaLine items={[ws.industry, ws.plan]} />
                          </div>
                        </div>
                        {isCurrent && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-violet-400 shrink-0">
                            <Check className="h-3.5 w-3.5" />
                            Active
                          </span>
                        )}
                      </div>
                      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ws.description}
                      </p>
                      <div className="mt-4 pt-4 border-t border-slate-200 dark:border-[#1E2942]">
                        <MetaLine
                          items={
                            isCurrent
                              ? [
                                  `${wsProjectCount} ${wsProjectCount === 1 ? 'project' : 'projects'}`,
                                  `${wsMemberCount} ${wsMemberCount === 1 ? 'member' : 'members'}`,
                                  `${wsAgentCount} AI ${wsAgentCount === 1 ? 'agent' : 'agents'}`,
                                ]
                              : [
                                  `Created ${formatShortDate(ws.createdAt)}`,
                                  'Switch to view workspace contents',
                                ]
                          }
                        />
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      {!isCurrent ? (
                        <button
                          type="button"
                          onClick={() => onSwitchWorkspace(ws.id)}
                          className={`${primaryButtonClass()} min-h-[42px]`}
                        >
                          Switch Workspace
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('dashboard')}
                          className={`${primaryButtonClass()} min-h-[42px]`}
                        >
                          Open Home
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(ws)}
                        className={`${secondaryButtonClass()} min-h-[42px]`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      {isCurrent && (
                        <>
                          <button
                            type="button"
                            onClick={() => onNavigate('projects')}
                            className={`${secondaryButtonClass()} min-h-[42px]`}
                          >
                            Projects
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('invitations')}
                            className={`${secondaryButtonClass()} min-h-[42px]`}
                          >
                            Invite
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
