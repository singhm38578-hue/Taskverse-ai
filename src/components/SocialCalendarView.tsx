import { useMemo } from 'react';
import { CalendarDays, Edit3, Send, X } from 'lucide-react';
import {
  SOCIAL_PLATFORM_LABELS,
  formatScheduledInTimezone,
  type SocialPlatformId,
} from '../lib/socialProfileParser';
import type { SocialPostItem, SocialPostStatus } from '../types';
import { EmptyState, cardClass, secondaryButtonClass } from './ui';

const STATUS_BADGE_TEXT: Record<SocialPostStatus, string> = {
  draft: 'text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 bg-slate-500/10',
  pending_approval: 'text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/60 bg-amber-500/10',
  scheduled: 'text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-700/60 bg-blue-500/10',
  paused: 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 bg-slate-500/10',
  publishing: 'text-violet-800 dark:text-violet-300 border-violet-300 dark:border-violet-700/60 bg-violet-500/10',
  published: 'text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/60 bg-emerald-500/10',
  failed: 'text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700/60 bg-rose-500/10',
  cancelled: 'text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700 bg-slate-500/10',
};

function dateGroupKey(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function formatDayHeading(ymd: string, timeZone: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
  } catch {
    return ymd;
  }
}

export function SocialCalendarView({
  posts,
  timeZone,
  canEdit,
  canManage,
  onEdit,
  onPreviewPublish,
  onCancel,
}: {
  posts: SocialPostItem[];
  timeZone: string;
  canEdit: boolean;
  canManage: boolean;
  onEdit: (post: SocialPostItem) => void;
  onPreviewPublish: (post: SocialPostItem) => void;
  onCancel: (post: SocialPostItem) => void;
}) {
  const grouped = useMemo(() => {
    const map = new Map<string, SocialPostItem[]>();
    for (const post of posts) {
      const refIso = post.scheduledAt || post.publishedAt || post.createdAt;
      const key = dateGroupKey(refIso, timeZone);
      const list = map.get(key) || [];
      list.push(post);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [posts, timeZone]);

  if (grouped.length === 0) {
    return (
      <EmptyState
        title="No posts on your calendar yet"
        description="Schedule a post with date, time, and timezone to visualize your publishing calendar here."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
        <CalendarDays className="h-4 w-4 text-violet-600 dark:text-violet-400" />
        <span>Displaying dates and times in <strong>{timeZone}</strong></span>
      </div>

      {grouped.map(([dayKey, items]) => (
        <section key={dayKey} className="space-y-2">
          <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
            {formatDayHeading(dayKey, timeZone)} ({items.length})
          </h4>
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((post) => {
              const label = SOCIAL_PLATFORM_LABELS[post.platform as SocialPlatformId] || post.platform;
              return (
                <article key={post.id} className={`${cardClass()} p-4 flex flex-col justify-between gap-3`}>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{label}</span>
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-medium capitalize ${STATUS_BADGE_TEXT[post.status]}`}>
                        {post.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {post.scheduledAt
                        ? `Scheduled: ${formatScheduledInTimezone(post.scheduledAt, timeZone)}`
                        : post.publishedAt
                        ? `Published: ${formatScheduledInTimezone(post.publishedAt, timeZone)}`
                        : `Draft created: ${formatScheduledInTimezone(post.createdAt, timeZone)}`}
                    </p>
                    {post.title && (
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">{post.title}</p>
                    )}
                    <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">
                      {post.content}
                    </p>
                  </div>

                  {post.status !== 'published' && post.status !== 'cancelled' && (
                    <div className="flex flex-wrap gap-2 border-t border-slate-200 dark:border-[#1E2942] pt-2.5">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onEdit(post)}
                          className={`${secondaryButtonClass()} min-h-[38px] text-xs`}
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit / Reschedule
                        </button>
                      )}
                      {canManage && post.approvalStatus === 'Approved' && post.status !== 'paused' && (
                        <button
                          type="button"
                          onClick={() => onPreviewPublish(post)}
                          className={`${secondaryButtonClass()} min-h-[38px] text-xs`}
                        >
                          <Send className="h-3.5 w-3.5" /> Preview & Publish
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onCancel(post)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A3856] px-2.5 text-xs text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
