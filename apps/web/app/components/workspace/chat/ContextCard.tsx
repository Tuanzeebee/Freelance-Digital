"use client";
import React from 'react';
import { Briefcase, ExternalLink, FileSignature, Link, Package, Receipt, ShieldCheck } from 'lucide-react';
import type { ChatContext, ChatContextKind } from '@/lib/chat';
import { contextAmount, contextKindLabel, contextRoleLabel, contextStatus, contextTitle, contextToneClass } from '@/lib/chat-context';
import { openContextDetails } from './contextNav';

export const contextIcon: Record<ChatContextKind, typeof Briefcase> = { asset: Package, order: Receipt, job: Briefcase, contract: FileSignature };
const band: Record<ChatContextKind, string> = {
  asset: 'from-[#0052FF]/20 to-cyan-400/10',
  order: 'from-emerald-500/20 to-[#0052FF]/10',
  job: 'from-purple-500/20 to-[#0052FF]/10',
  contract: 'from-amber-500/20 to-[#0052FF]/10',
};

/**
 * The preview card of the old design, built from real platform data: what the following messages
 * are about. It never fetches external pages (no SSRF, no third-party tracking).
 */
export default function ContextCard({ lang, context: c }: { lang: 'VN' | 'EN'; context: ChatContext }) {
  const vn = lang === 'VN';
  const Icon = contextIcon[c.kind];
  const status = contextStatus(lang, c);
  const amount = contextAmount(lang, c);
  return (
    <button
      type="button"
      onClick={() => openContextDetails(c)}
      className="mt-1.5 block w-[250px] sm:w-[280px] max-w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] shadow-sm hover:shadow-md transition-all duration-300 transform hover:-translate-y-0.5 active:scale-[0.98] group cursor-pointer text-left"
    >
      <div className={`relative h-20 sm:h-24 w-full overflow-hidden bg-gradient-to-br ${band[c.kind]} border-b border-slate-100 dark:border-slate-800 flex items-center justify-center`}>
        <Icon className="w-9 h-9 text-[#0052FF] dark:text-blue-300 group-hover:scale-110 transition-transform duration-500" strokeWidth={1.5} />
        <div className="absolute top-1.5 right-1.5 bg-black/60 backdrop-blur-md rounded px-1 py-0.5 text-[7px] font-extrabold text-white flex items-center gap-0.5 uppercase tracking-wider">
          <Link className="w-2 h-2 text-blue-400" />
          <span>{contextKindLabel(lang, c.kind)}</span>
        </div>
      </div>
      <div className="p-2.5">
        <div className="flex items-center gap-1 text-[8px] font-bold text-[#0052FF] dark:text-blue-400 uppercase tracking-wider">
          <ShieldCheck className="w-2.5 h-2.5" />
          <span>{contextRoleLabel(lang, c.role)}</span>
        </div>
        <h4 className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100 mt-1 line-clamp-1 group-hover:text-[#0052FF] dark:group-hover:text-blue-400 transition-colors leading-snug">
          {contextTitle(lang, c)}
        </h4>
        <p className="text-[9.5px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
          {c.redacted
            ? (vn ? 'Job bảo mật (NDA): chỉ hiện tóm tắt công khai cho tới khi bạn ký NDA.' : 'Confidential (NDA) job: only the public summary is shown until you accept the NDA.')
            : <span className={`inline-block px-1.5 py-0.5 rounded-md border ${contextToneClass[status.tone]}`}>{status.text}</span>}
        </p>
        <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-[#2D3748] flex items-center justify-between text-[9px] font-bold">
          <span className="text-slate-400">
            {amount ? <>{c.kind === 'asset' || c.kind === 'order' ? (vn ? 'Giá:' : 'Price:') : (vn ? 'Ngân sách:' : 'Budget:')} <strong className="text-slate-700 dark:text-slate-200">{amount}</strong></> : null}
          </span>
          <span className="text-[#0052FF] dark:text-blue-400 flex items-center gap-0.5 font-extrabold text-[8.5px] uppercase tracking-wider group-hover:underline">
            <span>{vn ? 'Xem chi tiết' : 'View details'}</span>
            <ExternalLink className="w-2 h-2" />
          </span>
        </div>
      </div>
    </button>
  );
}
