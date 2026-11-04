"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Briefcase, Check, ChevronDown, Filter, Layers, MessageSquare } from 'lucide-react';
import type { ChatContext, ChatContextRef } from '@/lib/chat';
import { encodeContext, sameContext } from '@/lib/chat';
import { contextAmount, contextKindLabel, contextRoleLabel, contextStatus, contextTitle, contextToneClass } from '@/lib/chat-context';
import { contextIcon } from './ContextCard';

interface Props {
  lang: 'VN' | 'EN';
  peerName: string;
  contexts: ChatContext[];
  loading: boolean;
  selected: ChatContext | null;
  onSelect: (ref: ChatContextRef | null) => void;
  filterOnly: boolean;
  onFilterOnly: (on: boolean) => void;
}

const roleChip = (role: ChatContext['role']) => role === 'client' || role === 'buyer'
  ? 'bg-blue-500/15 text-[#0052FF] dark:text-blue-400'
  : 'bg-purple-500/15 text-purple-600 dark:text-purple-400';

/**
 * "Dự án liên kết": what the next message is about. Everything listed is really shared by the two
 * people (asset, order, job application, contract); "general" sends without a context.
 */
export default function LinkedProjectBar({ lang, peerName, contexts, loading, selected, onSelect, filterOnly, onFilterOnly }: Props) {
  const vn = lang === 'VN';
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const pick = (r: ChatContextRef | null) => { onSelect(r); setOpen(false); };
  const status = selected ? contextStatus(lang, selected) : null;
  const amount = selected ? contextAmount(lang, selected) : null;
  const Icon = selected ? contextIcon[selected.kind] : Briefcase;

  return (
    <div className="relative px-4 py-3 bg-slate-50/80 dark:bg-[#151C2C] border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-left">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-[#0052FF]/10 text-[#0052FF] flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
              {vn ? 'Dự án liên kết' : 'Linked Project'}
            </span>
            {selected && (
              <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-md uppercase tracking-wider ${roleChip(selected.role)}`}>
                {vn ? 'Vai trò' : 'Role'}: {contextRoleLabel(lang, selected.role)}
              </span>
            )}
            {selected && <span className="text-[9px] font-bold text-slate-400">{contextKindLabel(lang, selected.kind)}</span>}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200 truncate max-w-[180px] sm:max-w-xs md:max-w-md">
              {selected ? contextTitle(lang, selected) : (vn ? 'Trò chuyện chung (không gắn dự án)' : 'General chat (no project)')}
            </h4>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2" ref={ref}>
        {selected && amount && (
          <div className="text-right hidden sm:block mr-2">
            <span className="text-[9px] font-bold text-slate-400 block leading-none mb-0.5">{selected.kind === 'asset' || selected.kind === 'order' ? (vn ? 'Giá' : 'Price') : (vn ? 'Ngân sách' : 'Budget')}</span>
            <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">{amount}</span>
          </div>
        )}
        {status && <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${contextToneClass[status.tone]}`}>{status.text}</span>}
        {selected && (
          <button type="button" aria-pressed={filterOnly} onClick={() => onFilterOnly(!filterOnly)}
            title={vn ? 'Chỉ hiện tin nhắn của dự án này' : 'Show only this project’s messages'}
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-bold transition-colors cursor-pointer ${filterOnly ? 'bg-[#0052FF] text-white border-[#0052FF]' : 'bg-white dark:bg-[#1E293B] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#2A374E]'}`}>
            <Filter className="w-3 h-3" />
            <span className="hidden md:inline">{vn ? 'Lọc' : 'Filter'}</span>
          </button>
        )}
        <div className="relative">
          <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#2A374E] transition-colors cursor-pointer">
            <Layers className="w-3 h-3 text-[#0052FF]" />
            <span>{vn ? 'Đổi dự án' : 'Switch Project'}</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div role="listbox" aria-label={vn ? 'Dự án liên kết' : 'Linked project'}
              className="absolute right-0 mt-1 w-72 max-h-96 overflow-y-auto bg-white dark:bg-[#182235] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-20 text-left divide-y divide-slate-100 dark:divide-slate-800 animate-in fade-in slide-in-from-top-1">
              <div className="p-2.5 bg-slate-50 dark:bg-[#1E293B]/50 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider px-3">
                {vn ? `Chọn dự án cùng ${peerName}` : `Select Project with ${peerName}`}
              </div>
              <button type="button" role="option" aria-selected={!selected} onClick={() => pick(null)}
                className={`w-full p-3 flex items-center gap-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#1E293B] ${!selected ? 'bg-[#0052FF]/5 dark:bg-[#0052FF]/10' : ''}`}>
                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex-1">{vn ? 'Trò chuyện chung' : 'General chat'}</span>
                {!selected && <Check className="w-3.5 h-3.5 text-[#0052FF]" />}
              </button>
              {loading && <p className="p-3 text-[11px] text-slate-400">{vn ? 'Đang tải dự án chung...' : 'Loading shared projects...'}</p>}
              {!loading && contexts.length === 0 && (
                <p className="p-3 text-[11px] text-slate-400 leading-relaxed">
                  {vn ? 'Hai bạn chưa có tài sản, đơn mua, job ứng tuyển hay hợp đồng chung nào.' : 'You have no shared asset, order, job application or contract yet.'}
                </p>
              )}
              {contexts.map(c => {
                const s = contextStatus(lang, c);
                const KindIcon = contextIcon[c.kind];
                const active = sameContext(selected, c);
                return (
                  <button key={encodeContext(c)} type="button" role="option" aria-selected={active} onClick={() => pick({ kind: c.kind, id: c.id })}
                    className={`w-full p-3 flex flex-col gap-1 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#1E293B] ${active ? 'bg-[#0052FF]/5 dark:bg-[#0052FF]/10' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <KindIcon className="w-3.5 h-3.5 text-[#0052FF] shrink-0" />
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 line-clamp-1">{contextTitle(lang, c)}</span>
                      </span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${roleChip(c.role)}`}>{contextRoleLabel(lang, c.role)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 gap-2">
                      <span>{contextKindLabel(lang, c.kind)}{contextAmount(lang, c) ? ` · ${contextAmount(lang, c)}` : ''}</span>
                      <span className="font-bold">{s.text}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
