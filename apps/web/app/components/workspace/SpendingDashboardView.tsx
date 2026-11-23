"use client";
// Client spending overview (ADR-061). Every figure is one definition from the spec
// "Financial definitions"; job contract value is shown apart and never added (D2).
import React from 'react';
import { Briefcase, ShoppingBag } from 'lucide-react';

import { formatAVAX, formatVND } from '@/lib/format';
import { chartBuckets, mergeRecent, useDashboardStats, useRangeKey, vnd } from '@/lib/dashboardStats';
import { isSandbox } from '@/lib/sandboxWallet';
import { useSession } from '@/lib/session';
import MonthlyBarChart from '../shared/MonthlyBarChart';
import { Button, EmptyState, PageHeader, t } from '../marketplace/ui';
import { BlockState, BlockTitle, Figure, JobContractsBlock, RangePicker, RecentTable, rangeText, surface } from './DashboardBlocks';

interface SpendingDashboardViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToEscrow?: () => void;
  onNavigateToWallet?: () => void;
  onNavigateToMarketplace?: () => void;
  onNavigateToPostJob?: () => void;
  onNavigateToReport?: () => void;
}

export default function SpendingDashboardView({ lang, onNavigateToEscrow, onNavigateToMarketplace, onNavigateToPostJob, onNavigateToReport }: SpendingDashboardViewProps) {
  const [range, setRange] = useRangeKey();
  const { escrow, job, billing } = useDashboardStats(range);
  const sandbox = isSandbox(useSession());
  const buyer = escrow.data?.buyer.VND;
  const avax = sandbox ? escrow.data?.buyer.AVAX_WEI : undefined;
  const period = range === 'all' ? 'all' : 'range';

  const empty = escrow.data && job.data && billing.data && !escrow.data.buyer.VND && !avax &&
    billing.data.recent_total === 0 && job.data.client.contract_value_vnd === 0 &&
    job.data.client.jobs_open + job.data.client.jobs_in_progress + job.data.client.jobs_closed === 0;

  const header = (
    <PageHeader
      title={t(lang, 'Tổng quan chi tiêu', 'Spending overview')}
      subtitle={t(lang, 'Tiền bạn đã trả trên Prova cho tài sản số và gói dịch vụ.', 'What you have paid on Prova for digital assets and your plan.')}
      actions={<RangePicker value={range} onChange={setRange} lang={lang} />}
    />
  );

  if (empty) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={ShoppingBag}
          title={range === 'all'
            ? t(lang, 'Bạn chưa có khoản chi nào', 'Nothing spent yet')
            : t(lang, `Chưa có khoản chi nào trong ${rangeText(lang, range)} qua`, `Nothing spent in the last ${rangeText(lang, range)}`)}
          body={t(lang, 'Khi bạn mua tài sản hoặc ký hợp đồng job, số liệu sẽ hiện ở đây.', 'Asset purchases and signed job contracts show up here.')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {onNavigateToPostJob && <Button onClick={onNavigateToPostJob}>{t(lang, 'Đăng job đầu tiên', 'Post your first job')}</Button>}
              {onNavigateToMarketplace && <Button variant="secondary" onClick={onNavigateToMarketplace}>{t(lang, 'Xem Marketplace', 'Browse marketplace')}</Button>}
            </div>
          }
        />
      </div>
    );
  }

  const assetNet = vnd(buyer?.net_spent);
  const chart = escrow.data && chartBuckets(
    [...escrow.data.monthly.filter((m) => m.currency === 'VND'), ...(billing.data?.monthly ?? [])],
    ['spent', 'refunded', 'paid_vnd'], range, new Date(),
  );

  return (
    <div className="space-y-6">
      {header}

      {/* The ledger line: the total and exactly what it is made of. */}
      <section className={`${surface} p-5 sm:p-6`} aria-labelledby="total-spent">
        <BlockState lang={lang} q={escrow} rows={3}>
          {() => (
            <div className="space-y-5">
              <div className="flex flex-col gap-1">
                <p id="total-spent" className="text-[13px] font-semibold text-text-muted">
                  {t(lang, 'Tổng đã chi', 'Total spent')} · {range === 'all' ? t(lang, 'toàn thời gian', 'all time') : rangeText(lang, range)}
                </p>
                <p className="text-4xl sm:text-[2.75rem] font-extrabold tabular-nums tracking-[-0.03em] text-text-primary" title={t(lang, 'Mua tài sản (đã trừ hoàn tiền) + gói Prova trả bằng VietQR', 'Asset purchases (net of refunds) + Prova plan paid by VietQR')}>
                  {billing.data ? formatVND(assetNet + billing.data.paid_vnd) : formatVND(assetNet)}
                </p>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-text-muted">
                <span>{t(lang, 'Mua tài sản', 'Assets')} <b className="font-bold text-text-primary tabular-nums">{formatVND(assetNet)}</b></span>
                <span className="text-xs">
                  ({t(lang, 'đã trả', 'paid')} {formatVND(vnd(buyer?.spent))}, {t(lang, 'được hoàn', 'refunded')} {formatVND(vnd(buyer?.refunded))})
                </span>
                <span aria-hidden="true" className="text-text-primary">+</span>
                <span>
                  {t(lang, 'Gói Prova', 'Prova plan')}{' '}
                  <BlockState lang={lang} q={billing} rows={1}>
                    {(b) => <b className="font-bold text-text-primary tabular-nums">{formatVND(b.paid_vnd)}</b>}
                  </BlockState>
                </span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-5 border-t border-border-primary">
                <Figure lang={lang} label={t(lang, 'Đã hoàn tất', 'Completed')} value={formatVND(vnd(buyer?.completed))} period={period} asOf={escrow.data?.as_of} />
                <Figure lang={lang} label={t(lang, 'Đang giữ trong escrow', 'Held in escrow')} value={formatVND(vnd(buyer?.in_escrow))} period="now" asOf={escrow.data?.as_of}
                  note={onNavigateToEscrow && vnd(buyer?.in_escrow) > 0 ? <button type="button" onClick={onNavigateToEscrow} className="font-semibold text-brand-cobalt hover:underline cursor-pointer">{t(lang, 'Xem đơn', 'View orders')}</button> : undefined} />
                <Figure lang={lang} label={t(lang, 'Chờ hoàn tiền', 'Refund pending')} value={formatVND(vnd(buyer?.refund_pending))} period="now" asOf={escrow.data?.as_of} />
                <Figure lang={lang} label={t(lang, 'Được hoàn', 'Refunded')} value={formatVND(vnd(buyer?.refunded))} period={period} asOf={escrow.data?.as_of} />
              </div>
              {avax && (
                <p className="text-xs text-text-muted">
                  {t(lang, 'Ví testnet (demo, không quy đổi):', 'Testnet wallet (demo, never converted):')}{' '}
                  <span className="font-semibold text-text-primary tabular-nums">{formatAVAX(avax.spent)}</span> {t(lang, 'đã trả', 'paid')}
                </p>
              )}
            </div>
          )}
        </BlockState>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className={`${surface} p-5 lg:col-span-2`}>
          <BlockTitle>{t(lang, 'Chi tiêu theo tháng', 'Spending by month')}</BlockTitle>
          <BlockState lang={lang} q={escrow} rows={4}>
            {() => chart && chart.buckets.length > 0 ? (
              <MonthlyBarChart
                buckets={chart.buckets} unit={chart.unit} lang={lang} format={formatVND}
                series={[t(lang, 'Mua tài sản', 'Asset purchases'), t(lang, 'Được hoàn', 'Refunds'), t(lang, 'Gói Prova', 'Prova plan')]}
                title={t(lang, 'Biểu đồ cột chi tiêu theo tháng', 'Bar chart of spending by month')}
              />
            ) : <p className="py-10 text-center text-sm text-text-muted">{t(lang, 'Chưa có dữ liệu trong kỳ này.', 'No data in this range.')}</p>}
          </BlockState>
          {billing.isError && <p className="mt-3 text-xs text-rose-700 dark:text-rose-300">{t(lang, 'Chưa tải được tiền gói, cột gói đang để trống.', 'Plan payments did not load; the plan bars are empty.')}</p>}
        </section>

        <div className="space-y-6">
          <JobContractsBlock lang={lang}>
            <BlockState lang={lang} q={job} rows={3}>
              {(j) => (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <Figure lang={lang} label={t(lang, 'Đã ký', 'Signed')} value={formatVND(j.client.contract_value_vnd)} period={period} asOf={j.as_of} />
                    <Figure lang={lang} label={t(lang, 'Đã nghiệm thu', 'Accepted')} value={formatVND(j.client.accepted_value_vnd)} period={period} asOf={j.as_of} />
                  </div>
                  <p className="flex items-center gap-2 text-xs text-text-muted">
                    <Briefcase className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    {t(lang,
                      `Job hiện tại: ${j.client.jobs_open} đang mở · ${j.client.jobs_in_progress} đang làm · ${j.client.jobs_closed} đã đóng`,
                      `Jobs now: ${j.client.jobs_open} open · ${j.client.jobs_in_progress} in progress · ${j.client.jobs_closed} closed`)}
                  </p>
                </div>
              )}
            </BlockState>
          </JobContractsBlock>

          <section className={`${surface} p-5`}>
            <BlockTitle>{t(lang, 'Gói và AI Credit', 'Plan and AI Credits')}</BlockTitle>
            <BlockState lang={lang} q={billing} rows={2}>
              {(b) => (
                <div className="grid grid-cols-2 gap-4">
                  <Figure lang={lang} label={t(lang, 'Gói', 'Plan')} value={<span className="capitalize">{b.plan_code}</span>} period="now" asOf={b.as_of} />
                  <Figure lang={lang} label={t(lang, 'Credit đã dùng', 'Credits used')} value={b.credits_used.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US')} period={period} asOf={b.as_of} />
                </div>
              )}
            </BlockState>
          </section>
        </div>
      </div>

      <section className={`${surface} p-5`}>
        <BlockTitle aside={onNavigateToReport && (
          <button type="button" onClick={onNavigateToReport} className="text-xs font-bold text-brand-cobalt hover:underline cursor-pointer">{t(lang, 'Xuất báo cáo', 'Export report')}</button>
        )}>
          {t(lang, 'Giao dịch gần đây', 'Recent activity')}
        </BlockTitle>
        <BlockState lang={lang} q={escrow} rows={3}>
          {(e) => <RecentTable lang={lang} rows={mergeRecent('buyer', sandbox, e, billing.data).slice(0, 10)} empty={t(lang, 'Chưa có giao dịch trong kỳ này.', 'No activity in this range.')} />}
        </BlockState>
      </section>
    </div>
  );
}
