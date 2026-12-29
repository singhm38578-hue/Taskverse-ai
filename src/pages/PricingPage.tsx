import { Check } from 'lucide-react';
import { PageRoute, Workspace } from '../types';
import { PageHeader, NoticeStrip, cardClass, primaryButtonClass, secondaryButtonClass } from '../components/ui';

export function PricingPage({
  activeWorkspace,
  onNavigate,
  onNotify,
}: {
  activeWorkspace: Workspace;
  onNavigate: (route: PageRoute) => void;
  onNotify: (type: 'info' | 'warning' | 'success', message: string) => void;
}) {
  const tiers = [
    {
      name: 'Free Plan',
      audience: 'Active Now · Public Preview',
      price: '$0',
      cadence: 'forever · no card required',
      active: true,
      cta: 'Open Dashboard',
      features: [
        '2 starter AI Agent blueprints + Team Builder',
        'Local workspace mode (browser storage)',
        '100 demo task credits (planning & dry-runs)',
        'Centralized AI Engine queue (25 req/hr per user)',
        'Bring Your Own AI Engine API Key (AES-256-GCM)',
        'Voice Command Center (browser Web Speech API)',
      ],
    },
    {
      name: 'Growth Plan',
      audience: 'Coming Soon · Preview Only',
      price: '$29',
      cadence: 'per month · billing not active',
      active: false,
      cta: 'Coming Soon',
      features: [
        'Up to 15 configured AI Agents',
        '5 cloud-synced workspaces with role templates',
        'Expanded hourly & workspace AI rate limits',
        'External tool approval policies',
        'Slack & email connectors (roadmap)',
        'Extended audit log retention (90 days)',
      ],
    },
    {
      name: 'Enterprise',
      audience: 'Coming Soon · Preview Only',
      price: 'Custom',
      cadence: 'annual billing · not active',
      active: false,
      cta: 'Coming Soon',
      features: [
        'Unlimited agent blueprints & workspaces',
        'Dedicated execution queue & SSO/SAML',
        'Custom LLM provider routing & BYO keys',
        'Granular approval chains per department',
        'Custom retention & security audit exports',
        'Dedicated onboarding engineer',
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing & Plan Limits"
        description="Compare the active Free Plan with upcoming paid tiers. Commercial billing is disabled; paid plans are clearly marked Coming Soon."
      />

      <NoticeStrip
        tone="info"
        title="Demo Credits vs. Live AI Engine Quota"
        message="Demo task credits (100 included) power safe local planning and dry-runs. Live AI requests use the centralized server queue (up to 25 req/hr per user and 60 req/hr per workspace) or your own encrypted AI Engine BYOK key. Do not assume ₹0 provider cost without checking your provider billing console."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {tiers.map((tier) => (
          <div
            key={tier.name}
            className={`${cardClass()} p-6 flex flex-col justify-between ${
              tier.active ? 'ring-1 ring-violet-600/40 dark:ring-violet-500/50' : ''
            }`}
          >
            <div>
              <div className="text-xs font-medium text-violet-700 dark:text-violet-400">
                {tier.audience}
              </div>
              <h2 className="mt-1.5 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {tier.name}
              </h2>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {tier.price}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{tier.cadence}</span>
              </div>

              <ul className="mt-6 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                {tier.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8">
              <button
                type="button"
                onClick={() => {
                  if (tier.active) {
                    onNavigate('dashboard');
                  } else {
                    onNotify(
                      'info',
                      `${tier.name} is coming soon and billing is not activated. No charges were made.`
                    );
                  }
                }}
                className={`${tier.active ? primaryButtonClass() : secondaryButtonClass()} w-full`}
              >
                {tier.cta}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Concrete Comparison Table */}
      <div className={`${cardClass()} overflow-hidden`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Current Workspace Entitlements ({activeWorkspace.name})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-6 py-3">Resource</th>
                <th className="px-6 py-3 text-right">Free Demo</th>
                <th className="px-6 py-3 text-right">Growth (Planned)</th>
                <th className="px-6 py-3 text-right">Enterprise (Planned)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2942] text-slate-700 dark:text-slate-300">
              {[
                { name: 'AI Agents', free: '2 starter demos', growth: '15 agents', ent: 'Unlimited' },
                { name: 'Workspaces', free: 'Local + 1 cloud target', growth: '5 workspaces', ent: 'Unlimited' },
                { name: 'Demo Task Credits', free: '100 credits', growth: '1,000 credits', ent: 'Custom' },
                { name: 'Live AI Rate Limit', free: '25 req/hr · 60/hr WS', growth: 'Expanded limits', ent: 'Custom queue' },
                { name: 'BYOK AI Engine Key', free: 'AES-256-GCM supported', growth: 'Included', ent: 'Included' },
                { name: 'Workflow Execution', free: 'Dry-run + Live Queue', growth: 'Scheduled runners', ent: 'Isolated runners' },
              ].map((row) => (
                <tr key={row.name}>
                  <td className="px-6 py-3 font-medium text-slate-900 dark:text-slate-100">{row.name}</td>
                  <td className="px-6 py-3 text-right tabular-nums">{row.free}</td>
                  <td className="px-6 py-3 text-right tabular-nums text-slate-500 dark:text-slate-400">{row.growth}</td>
                  <td className="px-6 py-3 text-right tabular-nums text-slate-500 dark:text-slate-400">{row.ent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
