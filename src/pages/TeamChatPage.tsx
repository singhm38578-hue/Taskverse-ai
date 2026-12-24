import React, { useEffect, useMemo, useState } from 'react';
import { Hash, Send } from 'lucide-react';
import {
  ChatMessage,
  Project,
  WorkspaceRole,
} from '../types';
import {
  MetaLine,
  NoticeStrip,
  PageHeader,
  cardClass,
  formatTimeAgo,
  inputClass,
  primaryButtonClass,
} from '../components/ui';

export function TeamChatPage({
  projects,
  messages,
  activeChannelId,
  actorId,
  actorName,
  actorRole,
  onSelectChannel,
  onSendMessage,
  onMarkChannelRead,
}: {
  projects: Project[];
  messages: ChatMessage[];
  activeChannelId: string; // 'workspace' or project.id
  actorId: string;
  actorName: string;
  actorRole: WorkspaceRole;
  onSelectChannel: (channelId: string) => void;
  onSendMessage: (channelType: 'workspace' | 'project', projectId: string | undefined, body: string) => Promise<string | null>;
  onMarkChannelRead: (channelId: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onMarkChannelRead(activeChannelId);
  }, [activeChannelId]);

  const channels = useMemo(() => {
    const unreadFor = (chId: string) =>
      messages.filter((m) => {
        const match =
          chId === 'workspace'
            ? m.channelType === 'workspace'
            : m.channelType === 'project' && m.projectId === chId;
        return match && !m.readByIds.includes(actorId);
      }).length;

    return [
      {
        id: 'workspace',
        label: 'workspace-general',
        type: 'workspace' as const,
        description: 'Workspace-wide coordination and handoff updates.',
        unread: unreadFor('workspace'),
      },
      ...projects.map((p) => ({
        id: p.id,
        label: p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28),
        fullTitle: p.name,
        type: 'project' as const,
        description: p.description,
        unread: unreadFor(p.id),
      })),
    ];
  }, [projects, messages, actorId]);

  const activeChannel =
    channels.find((c) => c.id === activeChannelId) || channels[0];

  const channelMessages = useMemo(() => {
    return messages
      .filter((m) =>
        activeChannel.type === 'workspace'
          ? m.channelType === 'workspace'
          : m.channelType === 'project' && m.projectId === activeChannel.id
      )
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [messages, activeChannel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) {
      setError('Enter a message before sending.');
      return;
    }
    setSending(true);
    setError('');
    const errMsg = await onSendMessage(
      activeChannel.type,
      activeChannel.type === 'project' ? activeChannel.id : undefined,
      draft.trim()
    );
    setSending(false);
    if (errMsg) {
      setError(errMsg);
    } else {
      setDraft('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Chat"
        description="Coordinate workspace-wide decisions and project-linked discussions in one shared log."
      />

      <NoticeStrip
        tone="info"
        title="Local Persistence Mode"
        message="Messages are validated server-side via /api/collab/messages and saved in local workspace storage. Real-time multi-user sync, typing indicators, and file attachments require connecting Firebase Firestore."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Channel Sidebar */}
        <aside className={`lg:col-span-4 ${cardClass()} overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2942]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Channels ({channels.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-[#1E2942]">
            {channels.map((ch) => {
              const selected = ch.id === activeChannel.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChannel(ch.id)}
                  className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-violet-600/10 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200'
                      : 'hover:bg-slate-50 dark:hover:bg-[#141E36] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Hash className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="text-sm font-medium truncate">{ch.label}</span>
                  </span>
                  {ch.unread > 0 && (
                    <span className="font-mono text-xs tabular-nums font-semibold text-violet-700 dark:text-violet-300">
                      {ch.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Message Feed + Composer */}
        <section className={`lg:col-span-8 ${cardClass()} flex flex-col min-h-[480px]`}>
          <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2942]">
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Hash className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              {activeChannel.label}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {activeChannel.description}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {channelMessages.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                No messages in #{activeChannel.label} yet. Start the discussion below.
              </div>
            ) : (
              channelMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="pb-4 border-b border-slate-100 dark:border-[#1A243B] last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {msg.senderName}
                    </span>
                    <MetaLine items={[msg.senderRole, formatTimeAgo(msg.createdAt)]} />
                  </div>
                  <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {msg.body}
                  </p>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="px-6 py-4 border-t border-slate-200 dark:border-[#1E2942] space-y-2.5"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Posting as <strong className="text-slate-700 dark:text-slate-200">{actorName}</strong> · {actorRole}
              </span>
              <span className="tabular-nums">{draft.length}/1000</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                maxLength={1000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Message #${activeChannel.label}...`}
                className={inputClass()}
              />
              <button
                type="submit"
                disabled={sending}
                className={primaryButtonClass()}
              >
                <Send className="h-4 w-4" />
                {sending ? 'Sending...' : 'Send'}
              </button>
            </div>
            {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          </form>
        </section>
      </div>
    </div>
  );
}
