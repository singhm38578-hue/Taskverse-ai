import { useState } from 'react';
import { Bot, Layers, Plus, Sparkles } from 'lucide-react';
import { MARKETPLACE_TEMPLATES } from '../data/seed';
import { WORKFLOW_TEMPLATES, WorkflowTemplateDef } from '../data/workflowTemplates';
import { AIAgent, MarketplaceTemplate, WorkflowDraft } from '../types';
import { MetaLine, NoticeStrip, PageHeader, cardClass, inputClass, primaryButtonClass } from '../components/ui';

interface ReusableSkillPack {
  id: string;
  category: 'Quality' | 'Operations' | 'Growth' | 'Support' | 'Governance';
  name: string;
  description: string;
  capability: string;
  instructionSnippet: string;
}

const REUSABLE_SKILLS: ReusableSkillPack[] = [
  {
    id: 'skill-exec-brief',
    category: 'Operations',
    name: 'Executive Brief Formatting',
    description: 'Standardizes outputs into Summary, Key Risks, Decisions Needed, and Owner Next Steps.',
    capability: 'Executive briefing format',
    instructionSnippet: 'Structure deliverables with: (1) Executive Summary, (2) Key Findings, (3) Risks & Assumptions, and (4) Concrete Next Actions with owners.',
  },
  {
    id: 'skill-human-verify',
    category: 'Governance',
    name: 'Citation & Verification Guardrail',
    description: 'Explicitly separates confirmed workspace facts from items requiring human verification.',
    capability: 'Fact verification tagging',
    instructionSnippet: 'Label any assumption or external data point as [VERIFY] and never fabricate live URLs, metrics, or sent confirmations.',
  },
  {
    id: 'skill-hindi-english',
    category: 'Support',
    name: 'Bilingual English / Hindi Output',
    description: 'Adds clean dual-language customer communication capability with respectful tone.',
    capability: 'English/Hindi bilingual drafting',
    instructionSnippet: 'When requested or matching user language, provide crisp responses in natural English or Hindi (Devanagari) without losing clarity.',
  },
  {
    id: 'skill-sla-triage',
    category: 'Support',
    name: 'SLA Priority Triage Matrix',
    description: 'Scores incoming issues by urgency, customer impact, and recommended escalation tier.',
    capability: 'SLA priority scoring',
    instructionSnippet: 'Classify incoming items into P0/P1/P2/P3 with customer impact rationale and recommended escalation role.',
  },
  {
    id: 'skill-kpi-memo',
    category: 'Growth',
    name: 'Experiment & KPI Memo',
    description: 'Frames growth proposals with hypothesis, target metric, guardrail metric, and timeline.',
    capability: 'Experiment design & KPIs',
    instructionSnippet: 'Include Hypothesis, Primary KPI, Guardrail Metric, Effort Estimate, and Rollback Criteria for every growth recommendation.',
  },
  {
    id: 'skill-qa-checklist',
    category: 'Quality',
    name: 'Pre-Approval QA Checklist',
    description: 'Appends a concise self-audit checklist before submitting deliverables for human review.',
    capability: 'Pre-submission QA audit',
    instructionSnippet: 'End major deliverables with a 3-point QA checklist verifying completeness, clarity, and safety before human sign-off.',
  },
];

const AGENT_CATEGORIES: ('All' | MarketplaceTemplate['category'])[] = [
  'All',
  'Operations',
  'Research',
  'Growth',
  'Support',
  'Finance',
  'Product',
];

const WORKFLOW_CATEGORIES: ('All' | WorkflowTemplateDef['category'])[] = [
  'All',
  'Customer',
  'Content',
  'Marketing',
  'Support',
  'Projects',
  'Research',
  'Governance',
  'Reporting',
];

export function MarketplacePage({
  workspaceId,
  agents,
  onInstallTemplate,
  onUseWorkflowTemplate,
  onUpdateAgent,
  onNotify,
}: {
  workspaceId: string;
  agents: AIAgent[];
  onInstallTemplate: (template: MarketplaceTemplate) => void;
  onUseWorkflowTemplate?: (draft: WorkflowDraft) => Promise<void> | void;
  onUpdateAgent?: (id: string, patch: Partial<AIAgent>) => void;
  onNotify?: (type: 'success' | 'info' | 'warning', message: string) => void;
}) {
  const [tab, setTab] = useState<'agents' | 'workflows' | 'skills'>('agents');
  const [agentCategory, setAgentCategory] = useState<'All' | MarketplaceTemplate['category']>('All');
  const [wfCategory, setWfCategory] = useState<'All' | WorkflowTemplateDef['category']>('All');
  const [targetAgentId, setTargetAgentId] = useState<string>(agents[0]?.id || '');

  const filteredAgents =
    agentCategory === 'All'
      ? MARKETPLACE_TEMPLATES
      : MARKETPLACE_TEMPLATES.filter((t) => t.category === agentCategory);

  const filteredWorkflows =
    wfCategory === 'All'
      ? WORKFLOW_TEMPLATES
      : WORKFLOW_TEMPLATES.filter((w) => w.category === wfCategory);

  const selectedAgent = agents.find((a) => a.id === targetAgentId) || agents[0];

  const handleInstallSkill = (skill: ReusableSkillPack) => {
    if (!selectedAgent || !onUpdateAgent) {
      onNotify?.('warning', 'Create or select a workspace AI agent first to attach this skill.');
      return;
    }
    const existingCaps = selectedAgent.capabilities || [];
    const nextCaps = existingCaps.includes(skill.capability)
      ? existingCaps
      : [...existingCaps, skill.capability].slice(0, 12);
    const alreadyHasInst = selectedAgent.instructions.includes(skill.instructionSnippet);
    const nextInst = alreadyHasInst
      ? selectedAgent.instructions
      : `${selectedAgent.instructions}\n\n[Skill: ${skill.name}]\n${skill.instructionSnippet}`.slice(0, 2200);

    onUpdateAgent(selectedAgent.id, {
      capabilities: nextCaps,
      instructions: nextInst,
    });
    onNotify?.(
      'success',
      alreadyHasInst
        ? `"${skill.name}" is already attached to ${selectedAgent.name}.`
        : `Attached "${skill.name}" to ${selectedAgent.name}.`
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketplace"
        description="Install governed AI agent blueprints, ready-to-configure automation workflow templates, and reusable agent skill packs."
      />

      <NoticeStrip
        tone="info"
        title="Governed Blueprints Only — Zero Hidden Charges"
        message="Installing agents, workflow templates, or skill packs adds local draft configurations inside your workspace without enabling paid APIs or external connectors."
      />

      {/* Primary Marketplace Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
        <button
          type="button"
          onClick={() => setTab('agents')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'agents'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          AI Agents ({MARKETPLACE_TEMPLATES.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('workflows')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'workflows'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Workflow Templates ({WORKFLOW_TEMPLATES.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('skills')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'skills'
              ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Reusable Skills ({REUSABLE_SKILLS.length})
        </button>
      </div>

      {tab === 'agents' && (
        <>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
            {AGENT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setAgentCategory(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  agentCategory === cat
                    ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAgents.map((tpl) => (
              <div key={tpl.id} className={`${cardClass()} p-6 flex flex-col justify-between`}>
                <div>
                  <div className="text-xs font-medium text-violet-700 dark:text-violet-400">
                    {tpl.category}
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {tpl.name}
                  </h2>
                  <div className="mt-1">
                    <MetaLine
                      items={[
                        tpl.role,
                        `${tpl.dailyTaskLimit} tasks/day`,
                        `${tpl.estimatedDemoCredits} demo credits/run`,
                      ]}
                    />
                  </div>

                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {tpl.description}
                  </p>

                  <div className="mt-4 pt-4 border-t border-slate-200 dark:border-[#1E2942] space-y-2 text-xs text-slate-600 dark:text-slate-400">
                    <div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">Tools: </span>
                      {tpl.tools.join(' · ')}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">Guardrails: </span>
                      {tpl.permissions.join(' · ')}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onInstallTemplate(tpl)}
                  className={`${primaryButtonClass()} w-full mt-6`}
                >
                  <Plus className="h-4 w-4" />
                  Add Blueprint to Workspace
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'workflows' && (
        <>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
            {WORKFLOW_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setWfCategory(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  wfCategory === cat
                    ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredWorkflows.map((tpl) => {
              const preview = tpl.buildDraft(workspaceId);
              return (
                <div key={tpl.id} className={`${cardClass()} p-6 flex flex-col justify-between`}>
                  <div>
                    <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {tpl.category}
                    </div>
                    <h2 className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {tpl.name}
                    </h2>
                    <div className="mt-1">
                      <MetaLine
                        items={[
                          `Trigger: ${tpl.triggerType.replace(/_/g, ' ')}`,
                          `${preview.nodes.length} nodes`,
                        ]}
                      />
                    </div>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onUseWorkflowTemplate?.(tpl.buildDraft(workspaceId))}
                    className={`${primaryButtonClass()} w-full mt-6`}
                  >
                    <Plus className="h-4 w-4" />
                    Install in Automation Studio
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'skills' && (
        <div className="space-y-4">
          <div className={`${cardClass()} p-4 flex flex-col sm:flex-row sm:items-center gap-3`}>
            <label htmlFor="skill-target-agent" className="text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
              Attach skill pack to agent:
            </label>
            <select
              id="skill-target-agent"
              value={selectedAgent?.id || ''}
              onChange={(e) => setTargetAgentId(e.target.value)}
              className={`${inputClass()} sm:max-w-xs`}
            >
              {agents.length === 0 ? (
                <option value="">No agents available</option>
              ) : (
                agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.role})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {REUSABLE_SKILLS.map((skill) => (
              <div key={skill.id} className={`${cardClass()} p-6 flex flex-col justify-between`}>
                <div>
                  <div className="text-xs font-medium text-violet-700 dark:text-violet-400">
                    {skill.category} Skill
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {skill.name}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {skill.description}
                  </p>
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-[#1E2942] text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">Adds guideline: </span>
                    {skill.instructionSnippet}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!selectedAgent}
                  onClick={() => handleInstallSkill(skill)}
                  className={`${primaryButtonClass()} w-full mt-6`}
                >
                  <Plus className="h-4 w-4" />
                  Attach to {selectedAgent ? selectedAgent.name : 'Agent'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
