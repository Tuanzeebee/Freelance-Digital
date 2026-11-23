'use client';
// Helpers shared by the role dashboards and the financial report (ADR-061). Each block renders from
// one service's response: loading, error with retry, or the figures, never a mix of accounts.
import React from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertCircle, RefreshCw } from 'lucide-react';

import { formatAVAX, formatVND } from '@/lib/format';
import type { RangeKey, RecentRow } from '@/lib/dashboardStats';
import { Shimmer, t, type Lang } from '../marketplace/ui';

export type Period = 'range' | 'now' | 'all';

export const periodText = (lang: Lang, p: Period) =>
  p === 'range' ? t(lang, 'trong kỳ', 'in range') : p === 'now' ? t(lang, 'hiện tại', 'now') : t(lang, 'toàn thời gian', 'all time');

export const rangeText = (lang: Lang, k: RangeKey) => ({
  '30d': t(lang, '30 ngày', '30 days'),
  '90d': t(lang, '90 ngày', '90 days'),
  '12m': t(lang, '12 tháng', '12 months'),
  all: t(lang, 'Tất cả', 'All time'),
}[k]);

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
