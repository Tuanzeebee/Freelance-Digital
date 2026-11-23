'use client';
// Blocks shared by the role dashboards and the financial report (ADR-061). Each block renders from
// one service's response: loading, error with retry, or the figures, never a mix of accounts.
import React from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertCircle, FileSignature, RefreshCw } from 'lucide-react';

import { formatAVAX, formatVND } from '@/lib/format';
import { RANGE_KEYS, type RangeKey, type RecentRow } from '@/lib/dashboardStats';
import { Segmented, Shimmer, t, type Lang } from '../marketplace/ui';

export const surface = 'rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm';

export type Period = 'range' | 'now' | 'all';

export const periodText = (lang: Lang, p: Period) =>
  p === 'range' ? t(lang, 'trong kỳ', 'in range') : p === 'now' ? t(lang, 'hiện tại', 'now') : t(lang, 'toàn thời gian', 'all time');

export const rangeText = (lang: Lang, k: RangeKey) => ({
  '30d': t(lang, '30 ngày', '30 days'),
  '90d': t(lang, '90 ngày', '90 days'),
  '12m': t(lang, '12 tháng', '12 months'),
  all: t(lang, 'Tất cả', 'All time'),
}[k]);

export function RangePicker({ value, onChange, lang }: { value: RangeKey; onChange: (k: RangeKey) => void; lang: Lang }) {
  return (
    <Segmented
      id="dashboard-range"
      ariaLabel={t(lang, 'Khoảng thời gian', 'Time range')}
      options={RANGE_KEYS.map((k) => ({ value: k, label: rangeText(lang, k) }))}
      value={value}
      onChange={onChange}
    />
  );
}

const asOfText = (lang: Lang, asOf?: string) =>
  asOf ? t(lang, `Số liệu lúc ${new Date(asOf).toLocaleString('vi-VN')}`, `Figures as of ${new Date(asOf).toLocaleString('en-US')}`) : undefined;

/** One figure with the period it covers. A snapshot says "now"; a flow says "in range". */
export function Figure({ lang, label, value, period, asOf, note, emphasis }: {
  lang: Lang; label: string; value: React.ReactNode; period: Period; asOf?: string; note?: React.ReactNode; emphasis?: boolean;
}) {
  return (
    <div className="min-w-0" title={asOfText(lang, asOf)}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-text-muted">
        <span className="font-semibold">{label}</span>
        <span className={`text-[11px] ${period === 'now' ? 'text-amber-700 dark:text-amber-400' : 'text-text-muted/80'}`}>{periodText(lang, period)}</span>
      </p>
      <p className={`mt-1 font-extrabold tabular-nums tracking-[-0.02em] text-text-primary ${emphasis ? 'text-2xl' : 'text-xl'}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-text-muted">{note}</p>}
    </div>
  );
}

/** Loading → shimmer, error → "could not load · retry" for this call only, else the children. */
export function BlockState<T>({ lang, q, rows = 2, children }: {
  lang: Lang; q: UseQueryResult<T>; rows?: number; children: (data: T) => React.ReactNode;
}) {
  if (q.isError) {
    return (
      <div role="alert" className="flex items-center gap-2 text-[13px] font-medium text-rose-700 dark:text-rose-300">
        <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={2} />
        <span>{t(lang, 'Không tải được', 'Could not load')}</span>
        <button type="button" onClick={() => q.refetch()} className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-brand-cobalt">
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Thử lại', 'Retry')}
        </button>
      </div>
    );
  }
  if (!q.data) {
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: rows }, (_, i) => <Shimmer key={i} className={i === 0 ? 'h-4 w-1/3' : 'h-6 w-2/3'} />)}
      </div>
    );
  }
  return <>{children(q.data)}</>;
}

/** Job milestone value: contract value only, nothing here is money that moved (spec D2). */
export function JobContractsBlock({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <section aria-labelledby="job-contracts-title" className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.02] p-5">
      <div className="flex items-start gap-3 mb-4">
        <FileSignature className="w-4 h-4 mt-0.5 text-text-muted shrink-0" strokeWidth={2} aria-hidden="true" />
        <div>
          <h2 id="job-contracts-title" className="text-sm font-bold text-text-primary">{t(lang, 'Hợp đồng job', 'Job contracts')}</h2>
          <p className="text-xs text-text-muted">{t(lang, 'Giá trị hợp đồng, chưa thanh toán qua Prova', 'Contract value, not paid through Prova')}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export const money = (amount: string, currency: string) =>
  currency === 'AVAX_WEI' ? `${formatAVAX(amount)} demo` : formatVND(Number(amount));

const TYPE = {
  asset_purchase: ['Mua tài sản', 'Asset purchase'],
  asset_sale: ['Bán tài sản', 'Asset sale'],
  plan_invoice: ['Gói Prova', 'Prova plan'],
} as const;

const STATUS: Record<string, [string, string]> = {
  CLAIM_WINDOW: ['Đang giữ', 'Held'],
  DISPUTED: ['Tranh chấp', 'Disputed'],
  COMPLETED: ['Hoàn tất', 'Completed'],
  REFUND_PENDING: ['Chờ hoàn tiền', 'Refund pending'],
  REFUNDED: ['Đã hoàn tiền', 'Refunded'],
  PAID: ['Đã thanh toán', 'Paid'],
};

export const typeText = (lang: Lang, r: RecentRow) => t(lang, TYPE[r.type][0], TYPE[r.type][1]);
export const statusText = (lang: Lang, s: string) => (STATUS[s] ? t(lang, STATUS[s][0], STATUS[s][1]) : s);

export function RecentTable({ lang, rows, empty }: { lang: Lang; rows: RecentRow[]; empty: string }) {
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto -mx-5 px-5">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-text-muted">
            <th className="py-2 pr-4 font-semibold">{t(lang, 'Thời gian', 'Date')}</th>
            <th className="py-2 pr-4 font-semibold">{t(lang, 'Loại', 'Type')}</th>
            <th className="hidden sm:table-cell py-2 pr-4 font-semibold">{t(lang, 'Mã', 'Reference')}</th>
            <th className="py-2 pr-4 font-semibold">{t(lang, 'Trạng thái', 'Status')}</th>
            <th className="py-2 font-semibold text-right">{t(lang, 'Số tiền', 'Amount')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.type}-${r.reference}`} className="border-t border-border-primary">
              <td className="py-2.5 pr-4 whitespace-nowrap text-text-muted tabular-nums">{new Date(r.at).toLocaleDateString(lang === 'VN' ? 'vi-VN' : 'en-US')}</td>
              <td className="py-2.5 pr-4 whitespace-nowrap text-text-primary">
                {typeText(lang, r)}
                {r.stripeTest && <span className="ml-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">Stripe test</span>}
              </td>
              <td className="hidden sm:table-cell py-2.5 pr-4 font-mono text-xs whitespace-nowrap text-text-muted">{r.reference}</td>
              <td className="py-2.5 pr-4 whitespace-nowrap text-text-muted">{statusText(lang, r.status)}</td>
              <td className={`py-2.5 text-right whitespace-nowrap font-semibold tabular-nums ${r.stripeTest ? 'text-text-muted' : 'text-text-primary'}`}>
                {money(r.amount, r.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Section heading inside a dashboard surface. */
export function BlockTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
      <h2 className="text-sm font-bold text-text-primary">{children}</h2>
      {aside}
    </div>
  );
}
