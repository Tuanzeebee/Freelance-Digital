import React, { useId } from 'react';
import { ArrowRight, CalendarDays, FileCheck2, FileText } from 'lucide-react';

import { contractStatusLabel, type ContractListItem, type ContractStatus } from '../../../lib/contracts';
import { formatDate } from '../../../lib/format';
import { OverdueBadge } from './ProgressPanel';

const TONES: Record<ContractStatus, string> = {
  draft: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  sent: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  signed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  declined: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  cancelled: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  terminated: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  completed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
};

/** List and work-in-progress views share the same contract identity and open action. */
export default function ContractListCard({ item, lang, onOpen, board = false, children }: {
  item: ContractListItem;
  lang: 'VN' | 'EN';
  onOpen: (id: string) => void;
  board?: boolean;
  children?: React.ReactNode;
}) {
  const titleId = useId();
  const t = (vn: string, en: string) => lang === 'VN' ? vn : en;
  const c = item.contract;
  const signed = c.status === 'signed';
  const Icon = signed ? FileCheck2 : FileText;
  return (
    <article aria-labelledby={titleId} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition-colors hover:border-blue-200 sm:p-5 xl:grid-cols-[auto_minmax(0,1fr)_auto_auto] xl:items-center xl:gap-x-7 dark:border-slate-800 dark:bg-[#121824] dark:hover:border-blue-800">
      <div aria-hidden="true" className={`flex size-12 shrink-0 items-center justify-center rounded-xl sm:size-16 ${TONES[c.status]}`}>
        <Icon className="size-6 sm:size-8" strokeWidth={1.6} />
      </div>
      <div className="min-w-0">
        <h3 id={titleId} className="break-words text-base font-bold leading-snug tracking-tight text-slate-950 sm:text-lg dark:text-white">{item.job_title}</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{item.my_role === 'client' ? t('Tôi thuê', 'I hired') : t('Tôi được thuê', 'I was hired')}</p>
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <div className="flex items-center gap-2.5">
            <FileText aria-hidden="true" className="size-[18px] text-slate-500" />
            <div><dt className="text-xs text-slate-500 dark:text-slate-400">{t('Phiên bản', 'Version')}</dt><dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">v{c.version}</dd></div>
          </div>
          <div className="flex min-w-0 items-center gap-2.5">
            <CalendarDays aria-hidden="true" className="size-[18px] shrink-0 text-slate-500" />
            <div><dt className="text-xs text-slate-500 dark:text-slate-400">{board ? t('Ký ngày', 'Signed') : t('Cập nhật', 'Updated')}</dt><dd className="tabular-nums text-slate-700 dark:text-slate-300">{formatDate(board ? c.signed_at : c.updated_at, lang)}</dd></div>
          </div>
        </dl>
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-2 xl:col-span-1 xl:max-w-60">
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${TONES[c.status]}`}>{contractStatusLabel(c.status, lang)}</span>
        {signed && <><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">{t('Đang thực hiện', 'In progress')}</span><OverdueBadge level={item.progress_level} lang={lang} /></>}
      </div>
      <button type="button" onClick={() => onOpen(c.id)} aria-label={board ? t(`Mở bảng task của ${item.job_title}`, `Open the task board of ${item.job_title}`) : t(`Mở hợp đồng ${item.job_title}`, `Open the contract ${item.job_title}`)}
        className="col-span-2 flex min-h-11 items-center justify-center gap-5 rounded-xl bg-brand-cobalt px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-500 xl:col-span-1">
        {board ? t('Mở bảng task', 'Open task board') : t('Mở hợp đồng', 'Open contract')}<ArrowRight aria-hidden="true" className="size-4" />
      </button>
      {children && <div className="col-span-2 min-w-0 border-t border-slate-100 pt-4 xl:col-span-3 xl:col-start-2 dark:border-slate-800">{children}</div>}
    </article>
  );
}
