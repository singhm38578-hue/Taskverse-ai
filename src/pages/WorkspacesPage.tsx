import React, { useState } from 'react';
import { Plus, Check, Pencil } from 'lucide-react';
import { AIAgent, HumanMember, PageRoute, Project, Workspace } from '../types';
import {
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatShortDate,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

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
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('E-Commerce & Retail');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editIndustry, setEditIndustry] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editError, setEditError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Workspace name must be at least 2 characters.');
      return;
    }
    setError('');
    onCreateWorkspace({
      name: name.trim(),
      industry: industry.trim() || 'General Operations',
      description: description.trim() || 'Local collaborative workspace created for Phase 3.',
    });
    setName('');
    setDescription('');
    setShowForm(false);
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
        title="My Workspaces"
        description="Isolate agents, projects, tasks, workflows, human members, chat channels, and audit trails per business unit or client account."
        actions={
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className={primaryButtonClass()}
          >
            <Plus className="h-4 w-4" />
            {showForm ? 'Close Form' : 'New Workspace'}
          </button>
        }
      />

      <NoticeStrip
        tone="info"
        title="Workspace Isolation Active"
        message="Each workspace keeps its own members, AI agents, projects, tasks, messages, invitations, reviews, and activity logs. Signed-in cloud accounts store workspaces in Firestore; demo sessions stay in local browser storage."
      />

      {showForm && (
        <form onSubmit={handleSubmit} className={`${cardClass()} p-6 space-y-4 max-w-2xl`}>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Create Workspace
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ws-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label htmlFor="ws-industry" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Industry
              </label>
              <input
                id="ws-industry"
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className={inputClass()}
              />
            </div>
          </div>
          <div>
            <label htmlFor="ws-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Purpose
            </label>
            <textarea
              id="ws-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Briefly describe the operations managed in this workspace."
              className={inputClass()}
            />
          </div>
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex items-center gap-3">
            <button type="submit" className={primaryButtonClass()}>
              Create Workspace
            </button>
            <button type="button" onClick={() => setShowForm(false)} className={secondaryButtonClass()}>
              Cancel
            </button>
          </div>
        </form>
      )}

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
              className={`${cardClass()} p-6 flex flex-col justify-between ${
                isCurrent ? 'ring-1 ring-violet-600/40 dark:ring-violet-500/50' : ''
              }`}
            >
              {isEditing ? (
                <form onSubmit={(e) => saveEdit(e, ws.id)} className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Edit Workspace Profile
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
                    placeholder="Industry"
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
                    <button type="submit" className={primaryButtonClass()}>
                      Save Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className={secondaryButtonClass()}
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
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 dark:text-violet-400 shrink-0">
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
                        items={[
                          `${wsProjectCount} project${wsProjectCount === 1 ? '' : 's'}`,
                          `${wsAgentCount} AI agent${wsAgentCount === 1 ? '' : 's'}`,
                          `${wsMemberCount} member${wsMemberCount === 1 ? '' : 's'}`,
                          ws.updatedAt
                            ? `Updated ${formatShortDate(ws.updatedAt)}`
                            : `Created ${formatShortDate(ws.createdAt)}`,
                        ]}
                      />
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    {!isCurrent ? (
                      <button
                        type="button"
                        onClick={() => onSwitchWorkspace(ws.id)}
                        className={primaryButtonClass()}
                      >
                        Switch Workspace
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigate('dashboard')}
                        className={primaryButtonClass()}
                      >
                        Open Dashboard
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEdit(ws)}
                      className={secondaryButtonClass()}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSwitchWorkspace(ws.id);
                        onNavigate('projects');
                      }}
                      className={secondaryButtonClass()}
                    >
                      Projects
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
