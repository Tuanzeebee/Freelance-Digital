'use client';
// Plans and revenue at a glance, read through the admin query engine (admin_read.billing_*).
// Fixed queries, not a saved dashboard: the Query tab is where an admin builds their own.
import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { useAdminQueries, type QuerySpec } from '@/lib/adminQuery';
import { useMismatches } from '@/lib/billingAdmin';
import { ErrorBox, Shimmer, t, type Lang } from '../marketplace/ui';
import AdminChart from './AdminChart';
import { panel } from './BillingAdminParts';

const DAY = 86_400_000;
/** A Vietnam calendar day as YYYY-MM-DD (the engine reads bare dates as whole VN days). */
const vnDay = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

const count = (filters: QuerySpec['filters']): QuerySpec => ({ dataset: 'billing_subscriptions', measures: [{ agg: 'count' }], filters });
const eq = (column: string, v: string) => ({ column, op: 'eq' as const, values: [v] });

/** The fixed queries; exported for the test. Indices 0-3 are the status strip. */
export function overviewSpecs(now: number): QuerySpec[] {
  const today = vnDay(now);
  const yearAgo = vnDay(now - 365 * DAY);
  return [
    count([eq('status', 'active'), eq('plan_code', 'plus')]),
    count([eq('status', 'active'), eq('plan_code', 'pro')]),
    count([eq('status', 'grace')]),
    count([eq('status', 'active'), { column: 'current_period_end', op: 'between', values: [today, vnDay(now + 7 * DAY)] }]),
    { dataset: 'billing_subscriptions', dimensions: [{ column: 'plan_code' }, { column: 'rail' }], measures: [{ agg: 'count' }],
      filters: [{ column: 'status', op: 'in', values: ['active', 'grace'] }] },
    { dataset: 'billing_invoices', dimensions: [{ column: 'paid_at', bucket: 'month' }, { column: 'rail' }],
      measures: [{ agg: 'sum', column: 'amount_vnd' }], filters: [eq('status', 'paid'), { column: 'paid_at', op: 'gte', values: [yearAgo] }] },
    { dataset: 'billing_credit_usage', dimensions: [{ column: 'created_at', bucket: 'month' }], measures: [{ agg: 'count' }],
      filters: [eq('kind', 'commit'), { column: 'created_at', op: 'gte', values: [yearAgo] }] },
  ];
}

export default function BillingAdminOverview({ lang, onOpen }: { lang: Lang; onOpen: (tab: string) => void }) {
  // One clock read per mount: the strip's day range does not move while the page is open.
  const [specs] = useState(() => overviewSpecs(Date.now()));
  const { items, isLoading, error, refetch } = useAdminQueries(specs);
  const mismatches = useMismatches();

  const stat = (i: number) => {
    const v = items?.[i]?.data?.rows[0]?.[0];
    return v == null ? '—' : Number(v).toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US');
  };
  const strip: { label: string; i: number }[] = [
    { label: t(lang, 'Plus đang hoạt động', 'Plus active'), i: 0 },
    { label: t(lang, 'Pro đang hoạt động', 'Pro active'), i: 1 },
    { label: t(lang, 'Đang ân hạn', 'In grace'), i: 2 },
    { label: t(lang, 'Hết kỳ trong 7 ngày', 'Period ends within 7 days'), i: 3 },
  ];
  const chart = (i: number, title: string, viz: string, span: string) => {
    const it = items?.[i];
    return (
      <section className={`${panel} ${span} p-4 space-y-3 min-w-0`}>
        <h2 className="text-sm font-extrabold text-text-primary">{title}</h2>
        {it?.error ? <ErrorBox lang={lang} error={new Error(it.error.message)} />
          : it?.data ? <AdminChart viz={viz} result={it.data} spec={specs[i]} lang={lang} />
          : <Shimmer className="h-32" />}
      </section>
    );
  };
  const waiting = mismatches.data?.length ?? 0;

  return (
    <section aria-label={t(lang, 'Gói & doanh thu', 'Plans & revenue')} className="flex flex-col gap-4 text-left">
      <div>
        <h1 className="text-xl font-extrabold text-text-primary">{t(lang, 'Gói & doanh thu', 'Plans & revenue')}</h1>
        <p className="text-xs text-text-muted mt-1 max-w-[70ch]">
          {t(lang, 'Số liệu đọc trực tiếp, giờ Việt Nam. Doanh thu là hoá đơn gói đã trả trong 12 tháng qua (tiền thử nghiệm, chưa phải tiền thật).',
            'Live numbers, Vietnam time. Revenue is plan invoices paid in the last 12 months (test money, not real money yet).')}
        </p>
      </div>
      {error && <ErrorBox lang={lang} error={error} onRetry={() => refetch()} />}

      <dl className={`${panel} grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border-primary`}>
        {strip.map((s) => (
          <div key={s.i} className="p-4 min-w-0">
            <dt className="text-xs font-semibold text-text-muted">{s.label}</dt>
            <dd className="mt-1 text-2xl font-extrabold text-text-primary tabular-nums">
              {isLoading ? <Shimmer className="h-8 w-16" /> : stat(s.i)}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {chart(4, t(lang, 'Thuê bao đang sống theo gói và kênh', 'Live plans by plan and rail'), 'bar', 'lg:col-span-1')}
        {chart(5, t(lang, 'Doanh thu theo tháng (VND)', 'Revenue by month (VND)'), 'line', 'lg:col-span-2')}
        {chart(6, t(lang, 'Lượt AI thành công theo tháng', 'Successful AI runs by month'), 'line', 'lg:col-span-2')}
        <section className={`${panel} p-4 space-y-2`}>
          <h2 className="text-sm font-extrabold text-text-primary">{t(lang, 'Chờ đối soát', 'Waiting for reconciliation')}</h2>
          <p className="text-2xl font-extrabold tabular-nums text-text-primary">{mismatches.isPending ? '—' : waiting}</p>
          <p className="text-xs text-text-muted">
            {waiting > 0
              ? t(lang, 'Khoản VietQR chưa áp được vào gói nào. Hoàn tiền hoặc xử lý rồi ghi lại.', 'VietQR payments not applied to any plan. Refund or settle, then record it.')
              : t(lang, 'Không có khoản nào đang chờ.', 'Nothing is waiting.')}
          </p>
          <button type="button" onClick={() => onOpen('admin-mismatches')} className="inline-flex items-center gap-1 text-xs font-bold text-brand-cobalt hover:underline underline-offset-2 cursor-pointer">
            {t(lang, 'Mở hàng đợi đối soát', 'Open the queue')}<ArrowRight className="w-3.5 h-3.5" aria-hidden />
          </button>
        </section>
      </div>
    </section>
  );
}
