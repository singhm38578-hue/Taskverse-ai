import { useState } from 'react';
import { Plus } from 'lucide-react';
import { MARKETPLACE_TEMPLATES } from '../data/seed';
import { MarketplaceTemplate } from '../types';
import { MetaLine, NoticeStrip, PageHeader, cardClass, primaryButtonClass } from '../components/ui';

const CATEGORIES: ('All' | MarketplaceTemplate['category'])[] = [
  'All',
  'Operations',
  'Research',
  'Growth',
  'Support',
  'Finance',
  'Product',
];

export function MarketplacePage({
  onInstallTemplate,
}: {
  onInstallTemplate: (template: MarketplaceTemplate) => void;
}) {
  const [category, setCategory] = useState<'All' | MarketplaceTemplate['category']>('All');

  const filtered =
    category === 'All'
      ? MARKETPLACE_TEMPLATES
      : MARKETPLACE_TEMPLATES.filter((t) => t.category === category);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Marketplace"
        description="Install pre-scoped digital workforce role blueprints with clear permissions, tools, and credit guardrails."
      />

      <NoticeStrip
        tone="info"
        title="Blueprint Templates Only"
        message="Installing a template adds a governed draft agent to your active workspace without activating paid API services or external connectors."
      />

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              category === cat
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((tpl) => (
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
    </div>
  );
}
