"use client";

import React, { useId, useState } from 'react';
import { AlertTriangle, Send } from 'lucide-react';

import { ApiError, errorMessage } from '../../../lib/api';
import { formatDate, formatVND, parseVND } from '../../../lib/format';
import {
  fieldLabel,
  formatFieldValue,
  proposalTermsError,
  revisionsSince,
  useJobMutations,
  useJobRevisions,
  useMyProposals,
  type MyProposal,
} from '../../../lib/jobs';
import { Dialog, DIALOG_BTN, FilterTabs, ProjectCard } from '../project-ui';
import ChatOpenError from '../workspace/chat/ChatOpenError';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';

type Tab = 'pending' | 'reconfirm' | 'rejected' | 'withdrawn' | 'terminated';
type Lang = 'VN' | 'EN';

interface MyProposalsViewProps {
  lang: Lang;
  onOpenJob: (jobId: string) => void;
}

const BADGE = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border';
const TONE: Record<Tab | 'closed', string> = {
  pending: 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/30',
  reconfirm: 'bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 border-amber-200/60 dark:border-amber-900/30',
  rejected: 'bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 border-red-200/60 dark:border-red-900/20',
  withdrawn: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60',
  terminated: 'bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-400 border-rose-200/60 dark:border-rose-900/30',
  closed: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60',
};

// A terminated contract also withdraws the proposal (ADR-019 Q4); the freelancer did not, so it has its own tab.
const tabOf = (x: MyProposal): Tab =>
  x.ended_by_termination ? 'terminated'
    : x.proposal.status === 'withdrawn' ? 'withdrawn'
    : x.rejected ? 'rejected'
    : x.proposal.reconfirm_revision != null && x.job_status === 'open' ? 'reconfirm'
    : 'pending';

// The freelancer's own proposals (spec 2026-10-20-dot1 D8). They learn of a rejection only through `rejected`; the
// client's other triage states never reach them (D4).
export default function MyProposalsView({ lang, onOpenJob }: MyProposalsViewProps) {
  const isVN = lang === 'VN';
  const t = (vn: string, en: string) => (isVN ? vn : en);
  const [picked, setTab] = useState<Tab | null>(null);
  const [withdrawing, setWithdrawing] = useState<{ x: MyProposal; trigger: HTMLElement } | null>(null);
  const { data, isLoading, error, refetch } = useMyProposals();
  const { withdrawProposal } = useJobMutations();
  const chat = useOpenChatAbout();
  const items = data ?? [];
  // A proposal the client's edit put on hold opens first: it is the one that needs an answer (D13).
  const tab = picked ?? (items.some((x) => tabOf(x) === 'reconfirm') ? 'reconfirm' : 'pending');
  const shown = items.filter((x) => tabOf(x) === tab);
  const label: Record<Tab, [string, string]> = {
    pending: ['Đang chờ', 'Pending'],
    reconfirm: ['Cần xác nhận lại', 'To reconfirm'],
    rejected: ['Bị loại', 'Not selected'],
    withdrawn: ['Đã rút', 'Withdrawn'],
    terminated: ['Hợp đồng đã chấm dứt', 'Contract terminated'],
  };
  const badge: Record<Tab, [string, string]> = {
    pending: ['Đang chờ xét', 'Under review'],
    reconfirm: ['Cần xác nhận lại', 'Reconfirm needed'],
    rejected: ['Không được chọn', 'Not selected'],
    withdrawn: ['Đã rút đề xuất', 'Withdrawn'],
    terminated: ['Hợp đồng đã chấm dứt', 'Contract terminated'],
  };

  return (
    <div className="space-y-6 text-left">
      <ChatOpenError lang={lang} failed={chat.failed} hidden={chat.hidden} />
      <div data-tour="proposals-header" className="border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <h1 className="text-2xl md:text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">{t('Đề xuất của tôi', 'My proposals')}</h1>
        <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
          {t('Các đề xuất bạn đã gửi và trạng thái của chúng.', 'The proposals you sent and where they stand.')}
        </p>
      </div>

      <div data-tour="proposals-status">
        <FilterTabs
          ariaLabel={t('Lọc đề xuất', 'Filter proposals')}
          tabs={(Object.keys(label) as Tab[]).map((id) => ({ id, label: isVN ? label[id][0] : label[id][1], count: data ? items.filter((x) => tabOf(x) === id).length : undefined }))}
          active={tab}
          onChange={setTab}
        />
      </div>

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
                    <button type="button" disabled={chat.opening} onClick={() => chat.open({ kind: 'job', id: p.job_id })} className="text-[11px] text-brand-cobalt dark:text-blue-400 font-extrabold hover:underline cursor-pointer disabled:opacity-60">
                      {t('Nhắn khách hàng', 'Message client')}
                    </button>
                    {open && (state === 'pending' || state === 'reconfirm') && (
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
              >
                {state === 'reconfirm' && <ReconfirmPanel lang={lang} x={x} onJobChanged={() => refetch()} />}
              </ProjectCard>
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

// What changed in the job since the proposal was sent (or last reconfirmed), and "keep it" (spec 2026-10-20-dot1 D13).
function ReconfirmPanel({ lang, x, onJobChanged }: { lang: Lang; x: MyProposal; onJobChanged: () => void }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const p = x.proposal;
  const revisions = useJobRevisions(p.job_id, true);
  const [keeping, setKeeping] = useState<HTMLElement | null>(null);
  const [changedAgain, setChangedAgain] = useState(false);
  const lines = [
    ...new Set(
      revisionsSince(revisions.data ?? [], p.reconfirmed_at ?? p.created_at).flatMap((r) =>
        Object.entries(r.changed).map(([f, [a, b]]) => `${fieldLabel(f, lang)}: ${formatFieldValue(f, a, lang)} → ${formatFieldValue(f, b, lang)}`),
      ),
    ),
  ];
  return (
    <div className="rounded-2xl border border-amber-200/70 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/10 p-4 space-y-2">
      <p className="text-xs font-extrabold text-amber-700 dark:text-amber-400">{t('Job đã đổi sau khi bạn nộp', 'The job changed after you applied')}</p>
      {changedAgain && (
        <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
          {t('Client vừa sửa job thêm lần nữa, hãy xem lại thay đổi', 'The client edited the job again; review the changes')}
        </p>
      )}
      {revisions.error ? (
        <p className="text-xs font-bold text-red-600 dark:text-red-400">{errorMessage(revisions.error, lang)}</p>
      ) : (
        <ul className="space-y-1">
          {lines.map((l) => (
            <li key={l} className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">{l}</li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={(e) => setKeeping(e.currentTarget)}
        className="px-3 py-1.5 rounded-xl bg-brand-cobalt hover:opacity-90 text-white text-xs font-extrabold cursor-pointer"
      >
        {t('Vẫn giữ đề xuất', 'Keep my proposal')}
      </button>
      {keeping && (
        <KeepDialog
          lang={lang}
          x={x}
          returnFocusTo={keeping}
          onClose={() => setKeeping(null)}
          onJobChanged={() => {
            setKeeping(null);
            setChangedAgain(true);
            onJobChanged();
            revisions.refetch();
          }}
        />
      )}
    </div>
  );
}

// The price and days, filled in from the proposal and checked like the apply form, against the revision just read.
function KeepDialog({ lang, x, returnFocusTo, onClose, onJobChanged }: {
  lang: Lang; x: MyProposal; returnFocusTo: HTMLElement; onClose: () => void; onJobChanged: () => void;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const p = x.proposal;
  const { reconfirmProposal } = useJobMutations();
  const [price, setPrice] = useState(p.price_vnd.toLocaleString('vi-VN'));
  const [days, setDays] = useState(String(p.days));
  const [failure, setFailure] = useState<string | null>(null);
  const priceId = useId();
  const daysId = useId();
  const send = async () => {
    const amount = parseVND(price);
    const bad = proposalTermsError(amount, days, lang);
    if (bad || amount === null || p.reconfirm_revision == null) {
      setFailure(bad);
      return;
    }
    setFailure(null);
    try {
      await reconfirmProposal.mutateAsync({ proposalId: p.id, revision: p.reconfirm_revision, price_vnd: amount, days: Number(days.trim()) });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'JOB_CHANGED') onJobChanged();
      else setFailure(errorMessage(err, lang));
    }
  };
  const INPUT = 'w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-cobalt';
  return (
    <Dialog
      title={t(`Giữ đề xuất cho job “${x.job_title}”`, `Keep your proposal for “${x.job_title}”`)}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>{t('Huỷ', 'Cancel')}</button>
          <button type="button" onClick={send} disabled={reconfirmProposal.isPending} className={DIALOG_BTN.primary}>{t('Gửi xác nhận', 'Confirm')}</button>
        </>
      }
    >
      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
        {t('Bạn có thể chỉnh giá và số ngày theo job mới.', 'You can change the price and days to fit the new job.')}
      </p>
      <label htmlFor={priceId} className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">{t('Giá đề xuất (VND)', 'Price (VND)')}</label>
      <input id={priceId} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={INPUT} />
      <label htmlFor={daysId} className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">{t('Số ngày', 'Days')}</label>
      <input id={daysId} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className={INPUT} />
      {failure && <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">{failure}</p>}
    </Dialog>
  );
}
