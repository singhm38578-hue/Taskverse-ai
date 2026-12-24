import { useState } from 'react';
import { PageRoute, WorkflowExecutionRecord, WorkflowHistoryEntry } from '../types';
import {
  EmptyState,
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatShortDate,
  formatTimeAgo,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/ui';

export function WorkflowHistoryPage({
  history,
  executions = [],
  onNavigate,
}: {
  history: WorkflowHistoryEntry[];
  executions?: WorkflowExecutionRecord[];
  onNavigate: (route: PageRoute) => void;
}) {
  const [filter, setFilter] = useState<'All' | WorkflowHistoryEntry['eventType']>('All');

  const filtered =
    filter === 'All' ? history : history.filter((h) => h.eventType === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflow History"
        description="Chronological audit trail of persistent workflow executions, saved drafts, and graph validations."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onNavigate('workflows')} className={secondaryButtonClass()}>
              Workflow Dashboard
            </button>
            <button type="button" onClick={() => onNavigate('automation')} className={primaryButtonClass()}>
              Open Automation Studio
            </button>
          </div>
        }
      />

      <NoticeStrip
        tone="info"
        title="Persistent Phase 4 Execution Ledger"
        message="Real internal workflow runs, node durations, retries, and approval decisions persist on the server store. External email/Slack/payment connectors remain locked until configured."
      />

      {executions.length > 0 && (
        <section className={`${cardClass()} overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Engine Executions ({executions.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {executions.slice(0, 12).map((exec) => (
              <div key={exec.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {exec.workflowName}
                  </div>
                  <MetaLine
                    items={[
                      `Trigger: ${exec.triggerEvent}`,
                      `Mode: ${exec.executionMode}`,
                      `${exec.durationMs}ms`,
                      `Retries: ${exec.retryCount}/${exec.maxRetries}`,
                      formatTimeAgo(exec.startedAt),
                    ]}
                  />
                </div>
                <span
                  className={`text-xs font-semibold shrink-0 ${
                    exec.status === 'Completed'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : exec.status === 'Waiting Approval'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {exec.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942] w-fit max-w-full">
        {(['All', 'Draft Saved', 'Structure Validated', 'Dry-Run Tested', 'Execution Blocked'] as const).map(
          (tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab
                  ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab}
            </button>
          )
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No draft validation entries yet"
          description="Save or validate a workflow in Automation Studio to populate this draft history log."
          actionLabel="Go to Automation Studio"
          onAction={() => onNavigate('automation')}
        />
      ) : (
        <div className={`${cardClass()} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">Workflow</th>
                  <th className="px-5 py-3">Event</th>
                  <th className="px-5 py-3">Outcome</th>
                  <th className="px-5 py-3">Actor</th>
                  <th className="px-5 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-[#141E36]/60">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {entry.workflowName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-md">
                        {entry.summary}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {entry.eventType}
                    </td>
                    <td
                      className={`px-5 py-3.5 text-xs font-semibold whitespace-nowrap ${
                        entry.result === 'Passed Validation'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {entry.result}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {entry.actor}
                    </td>
                    <td className="px-5 py-3.5 text-right text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatShortDate(entry.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
