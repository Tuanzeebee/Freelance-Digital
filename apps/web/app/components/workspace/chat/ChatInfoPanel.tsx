"use client";
import React from 'react';
import { Archive, ArchiveRestore, ExternalLink, X } from 'lucide-react';
import type { ChatContext, Conversation } from '@/lib/chat';
import { chatPresenceLabel, encodeContext } from '@/lib/chat';
import { contextAmount, contextKindLabel, contextRoleLabel, contextStatus, contextTitle } from '@/lib/chat-context';
import ChatAvatar from './ChatAvatar';
import { contextIcon } from './ContextCard';
import { openContextDetails } from './contextNav';

/** The (i) panel: who the peer is, everything the two share, and archiving. */
export default function ChatInfoPanel({ lang, conversation: c, contexts, now, archiving, onArchive, onClose }: {
  lang: 'VN' | 'EN'; conversation: Conversation; contexts: ChatContext[]; now: number;
  archiving: boolean; onArchive: (archived: boolean) => void; onClose: () => void;
}) {
  const vn = lang === 'VN';
  return (
    <aside aria-label={vn ? 'Thông tin hội thoại' : 'Conversation info'}
      className="absolute inset-y-0 right-0 z-20 w-full sm:w-80 bg-white dark:bg-[#121824] border-l border-slate-200 dark:border-slate-800 shadow-xl flex flex-col text-left">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">{vn ? 'Thông tin' : 'Info'}</span>
        <button type="button" onClick={onClose} aria-label={vn ? 'Đóng' : 'Close'} className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
      <div className="p-5 flex flex-col items-center gap-2 border-b border-slate-100 dark:border-slate-800">
        <ChatAvatar id={c.peer.id} name={c.peer.name} url={c.peer.avatar_url} online={c.peer.online} />
        <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{c.peer.name}</h3>
        {c.peer.username && <span className="text-[11px] text-slate-500">@{c.peer.username}</span>}
        <span className={`text-[10px] font-bold ${c.peer.online === true ? 'text-emerald-500' : 'text-slate-400'}`}>{chatPresenceLabel(c.peer, lang, now)}</span>
      </div>
      <div className="flex-1 overflow-y-auto">
        <p className="px-4 pt-4 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {vn ? `Dự án chung (${contexts.length})` : `Shared projects (${contexts.length})`}
        </p>
        {contexts.length === 0 && <p className="px-4 text-[11px] text-slate-400">{vn ? 'Chưa có dự án chung.' : 'No shared projects yet.'}</p>}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {contexts.map(x => {
            const Icon = contextIcon[x.kind];
            return (
              <li key={encodeContext(x)}>
                <button type="button" onClick={() => openContextDetails(x)} className="w-full px-4 py-3 flex items-start gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-[#161D2E] cursor-pointer">
                  <Icon className="w-4 h-4 text-[#0052FF] mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">{contextTitle(lang, x)}</span>
                    <span className="block text-[10px] text-slate-400 mt-0.5">
                      {contextKindLabel(lang, x.kind)} · {contextRoleLabel(lang, x.role)} · {contextStatus(lang, x).text}{contextAmount(lang, x) ? ` · ${contextAmount(lang, x)}` : ''}
                    </span>
                  </span>
                  <ExternalLink className="w-3 h-3 text-slate-300 mt-1 shrink-0" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="p-4 border-t border-slate-200 dark:border-slate-800">
        <button type="button" disabled={archiving} onClick={() => onArchive(!c.archived)}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer">
          {c.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
          {c.archived ? (vn ? 'Đưa về hộp thư' : 'Move to inbox') : (vn ? 'Lưu trữ hội thoại' : 'Archive conversation')}
        </button>
      </div>
    </aside>
  );
}
