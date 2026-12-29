import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AgentOutput, ExecutionLog, PageRoute } from '../types';
import {
  EmptyState,
  MetaLine,
  PageHeader,
  cardClass,
  formatShortDate,
  primaryButtonClass,
} from '../components/ui';

export function ExecutionHistoryPage({
  logs,
  outputs,
  onSelectTask,
  onNavigate,
}: {
  logs: ExecutionLog[];
  outputs: AgentOutput[];
  onSelectTask: (taskId: string) => void;
  onNavigate: (route: PageRoute) => void;
}) {
  const [tab, setTab] = useState<'logs' | 'outputs'>('logs');
  const [statusFilter, setStatusFilter] = useState<'All' | ExecutionLog['status']>('All');

  const filteredLogs =
    statusFilter === 'All' ? logs : logs.filter((l) => l.status === statusFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Execution History"
        description="Inspect every agent execution attempt, recorded output, error message, latency, and estimated token usage."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('ai-manager')}
            className={primaryButtonClass()}
          >
            Open AI Manager
          </button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942]">
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              tab === 'logs'
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Execution Logs ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('outputs')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              tab === 'outputs'
                ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Saved Outputs ({outputs.length})
          </button>
        </div>

        {tab === 'logs' && (
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1629] border border-slate-200 dark:border-[#1E2942]">
            {(['All', 'Completed', 'Failed', 'Blocked', 'Started', 'Retried'] as const).map(
              (f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    statusFilter === f
                      ? 'bg-white dark:bg-[#1E2942] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f}
                </button>
              )
            )}
          </div>
        )}
      </div>

      {tab === 'logs' ? (
        filteredLogs.length === 0 ? (
          <EmptyState
            title="No execution logs recorded"
            description="Run an approved AI Manager plan or individual agent task to populate execution logs here."
            actionLabel="Go to AI Manager"
            onAction={() => onNavigate('ai-manager')}
          />
        ) : (
          <div className={`${cardClass()} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Task & Agent</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Mode / Model</th>
                    <th className="px-5 py-3 text-right">Latency</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942]">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-[#141E36]/60">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {log.taskTitle}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {log.agentName} · {log.message}
                        </div>
                        {log.errorDetail && (
                          <div className="text-xs text-rose-700 dark:text-rose-400 mt-0.5">
                            {log.errorDetail}
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-5 py-3.5 text-xs font-semibold whitespace-nowrap ${
                          log.status === 'Completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : log.status === 'Failed' || log.status === 'Blocked'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {log.status}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {log.isSimulated ? 'Simulated' : log.provider} · {log.model}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {log.latencyMs ? `${log.latencyMs}ms` : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTask(log.taskId);
                            onNavigate('task-details');
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                        >
                          Open
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : outputs.length === 0 ? (
        <EmptyState
          title="No saved agent outputs yet"
          description="Outputs generated by live AI Engine execution or Simulated Demo Mode are archived here."
          actionLabel="Open AI Manager"
          onAction={() => onNavigate('ai-manager')}
        />
      ) : (
        <div className="space-y-4">
          {outputs.map((out) => (
            <section key={out.id} className={`${cardClass()} p-6`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#1E2942]">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {out.taskTitle}
                  </h2>
                  <MetaLine
                    items={[
                      `${out.agentName} (${out.agentRole})`,
                      out.isSimulated ? 'SIMULATED OUTPUT' : `Verified (${out.model})`,
                      `${out.latencyMs}ms`,
                      formatShortDate(out.createdAt),
                    ]}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTask(out.taskId);
                    onNavigate('task-details');
                  }}
                  className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline cursor-pointer shrink-0"
                >
                  Open Task
                </button>
              </div>
              <pre className="mt-4 whitespace-pre-wrap font-sans text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-200 max-h-64 overflow-y-auto">
                {out.content}
              </pre>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
