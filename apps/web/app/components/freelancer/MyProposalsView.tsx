"use client";

import React, { useState } from 'react';
import { AlertTriangle, Send } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatDate, formatVND } from '../../../lib/format';
import { useJobMutations, useMyProposals, type MyProposal } from '../../../lib/jobs';
import { Dialog, DIALOG_BTN, FilterTabs, ProjectCard } from '../project-ui';

type Tab = 'pending' | 'rejected' | 'withdrawn';

interface MyProposalsViewProps {
  lang: 'VN' | 'EN';
  onOpenJob: (jobId: string) => void;
}

const BADGE = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border';
const TONE: Record<Tab | 'closed', string> = {
  pending: 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/30',
  rejected: 'bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 border-red-200/60 dark:border-red-900/20',
  withdrawn: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60',
  closed: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60',
};

const tabOf = (x: MyProposal): Tab => (x.proposal.status === 'withdrawn' ? 'withdrawn' : x.rejected ? 'rejected' : 'pending');

// The freelancer's own proposals (spec 2026-10-20-dot1 D8). They learn of a rejection only through `rejected`; the
// client's other triage states never reach them (D4).
export default function MyProposalsView({ lang, onOpenJob }: MyProposalsViewProps) {
  const isVN = lang === 'VN';
  const t = (vn: string, en: string) => (isVN ? vn : en);
  const [tab, setTab] = useState<Tab>('pending');
  const [withdrawing, setWithdrawing] = useState<{ x: MyProposal; trigger: HTMLElement } | null>(null);
  const { data, isLoading, error, refetch } = useMyProposals();
  const { withdrawProposal } = useJobMutations();
  const items = data ?? [];
  const shown = items.filter((x) => tabOf(x) === tab);
  const label: Record<Tab, [string, string]> = { pending: ['Đang chờ', 'Pending'], rejected: ['Bị loại', 'Not selected'], withdrawn: ['Đã rút', 'Withdrawn'] };
  const badge: Record<Tab, [string, string]> = {
    pending: ['Đang chờ xét', 'Under review'],
    rejected: ['Không được chọn', 'Not selected'],
    withdrawn: ['Đã rút đề xuất', 'Withdrawn'],
  };

  return (
    <div className="space-y-6 text-left">
      <div className="border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <h1 className="text-2xl md:text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">{t('Đề xuất của tôi', 'My proposals')}</h1>
        <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
          {t('Các đề xuất bạn đã gửi và trạng thái của chúng.', 'The proposals you sent and where they stand.')}
        </p>
      </div>

      <FilterTabs
        ariaLabel={t('Lọc đề xuất', 'Filter proposals')}
        tabs={(Object.keys(label) as Tab[]).map((id) => ({ id, label: isVN ? label[id][0] : label[id][1], count: data ? items.filter((x) => tabOf(x) === id).length : undefined }))}
        active={tab}
        onChange={setTab}
      />

      {withdrawProposal.error && (
        <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
          {errorMessage(withdrawProposal.error, lang)}
        </p>
      )}

      {isLoading ? (
        <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">
          {t('Đang tải...', 'Loading...')}
        </p>
      ) : error ? (
        <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
          <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
            <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-brand-cobalt hover:underline cursor-pointer">
              {t('Thử lại', 'Try again')}
            </button>
          </div>
        </div>
      ) : shown.length === 0 ? (
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
          <Send className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-sm font-extrabold text-slate-900 dark:text-white">
            {items.length ? t('Không có đề xuất nào ở mục này.', 'No proposals here.') : t('Bạn chưa gửi đề xuất nào.', "You haven't sent any proposal yet.")}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {shown.map((x) => {
            const p = x.proposal;
            const open = x.job_status === 'open';
            const state = tabOf(x);
            return (
              <ProjectCard
                key={p.id}
                title={x.job_title}
                badges={
                  <>
                    <span className={`${BADGE} ${TONE[state]}`}>{isVN ? badge[state][0] : badge[state][1]}</span>
                    {x.job_status === 'closed' && <span className={`${BADGE} ${TONE.closed}`}>{t('Job đã đóng', 'Job closed')}</span>}
                  </>
                }
                meta={[
                  { label: t('Giá đề xuất', 'Price'), value: formatVND(p.price_vnd) },
                  { label: t('Thời gian', 'Duration'), value: t(`${p.days} ngày`, `${p.days} days`) },
                  { label: t('Gửi lúc', 'Sent'), value: formatDate(p.created_at, lang) },
                ]}
                actions={
                  <>
                    {open && (
                      <button type="button" onClick={() => onOpenJob(p.job_id)} className="text-[11px] text-brand-cobalt dark:text-blue-400 font-extrabold hover:underline cursor-pointer">
                        {t('Xem job', 'View job')}
                      </button>
                    )}
                    {open && state === 'pending' && (
                      <button
                        type="button"
                        onClick={(e) => setWithdrawing({ x, trigger: e.currentTarget })}
                        disabled={withdrawProposal.isPending}
                        className="px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {t('Rút đề xuất', 'Withdraw')}
                      </button>
                    )}
                  </>
                }
              />
            );
          })}
        </div>
      )}

      {withdrawing && (
        <Dialog
          title={t(`Rút đề xuất cho job “${withdrawing.x.job_title}”?`, `Withdraw your proposal for “${withdrawing.x.job_title}”?`)}
          returnFocusTo={withdrawing.trigger}
          onClose={() => setWithdrawing(null)}
          actions={
            <>
              <button type="button" onClick={() => setWithdrawing(null)} className={DIALOG_BTN.cancel}>
                {t('Huỷ', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  withdrawProposal.mutate(withdrawing.x.proposal.id);
                  setWithdrawing(null);
                }}
                className={DIALOG_BTN.danger}
              >
                {t('Rút', 'Withdraw')}
              </button>
            </>
          }
        >
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('Client sẽ không còn xét đề xuất này.', 'The client will no longer consider it.')}</p>
        </Dialog>
      )}
    </div>
  );
}
