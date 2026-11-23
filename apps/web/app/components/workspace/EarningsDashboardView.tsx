"use client";
// Freelancer earnings overview (ADR-061). Sales are seller_net (platform fee already out); job
// contract value is shown apart and never added (D2).
import React from 'react';
import { Coins } from 'lucide-react';

import { formatAVAX, formatVND } from '@/lib/format';
import { chartBuckets, mergeRecent, useDashboardStats, useRangeKey, vnd } from '@/lib/dashboardStats';
import { isSandbox } from '@/lib/sandboxWallet';
import { useSession } from '@/lib/session';
import MonthlyBarChart from '../shared/MonthlyBarChart';
import { Button, EmptyState, PageHeader, t } from '../marketplace/ui';
import { BlockState, BlockTitle, Figure, JobContractsBlock, RangePicker, RecentTable, rangeText, surface } from './DashboardBlocks';

interface EarningsDashboardViewProps {
  lang: 'VN' | 'EN';
  onNavigateToJobBoard?: () => void;
  onNavigateToUpload?: () => void;
  onNavigateToReport?: () => void;
}

export default function EarningsDashboardView({ lang, onNavigateToJobBoard, onNavigateToUpload, onNavigateToReport }: EarningsDashboardViewProps) {
  const [range, setRange] = useRangeKey();
  const { escrow, job, billing } = useDashboardStats(range);
  const sandbox = isSandbox(useSession());
  const seller = escrow.data?.seller.VND;
  const avax = sandbox ? escrow.data?.seller.AVAX_WEI : undefined;
  const period = range === 'all' ? 'all' : 'range';
  const fl = job.data?.freelancer;

  const empty = escrow.data && job.data && !escrow.data.seller.VND && !avax &&
    fl!.proposals_sent === 0 && fl!.contracts_active === 0 && fl!.accepted_value_vnd === 0 && fl!.open_value_vnd === 0;

  const header = (
    <PageHeader
      title={t(lang, 'Tổng quan thu nhập', 'Earnings overview')}
      subtitle={t(lang, 'Tiền bạn bán được trên Prova, sau phí nền tảng.', 'What you have earned on Prova, after the platform fee.')}
      actions={<RangePicker value={range} onChange={setRange} lang={lang} />}
    />
  );

  if (empty) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={Coins}
          title={range === 'all'
            ? t(lang, 'Bạn chưa có thu nhập nào', 'No earnings yet')
            : t(lang, `Chưa có thu nhập trong ${rangeText(lang, range)} qua`, `No earnings in the last ${rangeText(lang, range)}`)}
          body={t(lang, 'Ứng tuyển job hoặc đăng bán tài sản, thu nhập sẽ hiện ở đây.', 'Apply to jobs or list an asset; your earnings show up here.')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {onNavigateToJobBoard && <Button onClick={onNavigateToJobBoard}>{t(lang, 'Mở Job Board', 'Open the Job Board')}</Button>}
              {onNavigateToUpload && <Button variant="secondary" onClick={onNavigateToUpload}>{t(lang, 'Đăng tài sản', 'List an asset')}</Button>}
            </div>
          }
        />
      </div>
    );
  }

  const chart = escrow.data && chartBuckets(escrow.data.monthly.filter((m) => m.currency === 'VND'), ['sales'], range, new Date());
  const clawed = vnd(seller?.clawed_back);
  const rate = fl && fl.proposals_sent > 0 ? `${Math.round((fl.proposals_accepted / fl.proposals_sent) * 100)}%` : '—';

  return (
    <div className="space-y-6">
      {header}

      <section className={`${surface} p-5 sm:p-6`} aria-labelledby="total-earned">
        <BlockState lang={lang} q={escrow} rows={3}>
          {() => (
            <div className="space-y-5">
              <div className="flex flex-col gap-1">
                <p id="total-earned" className="text-[13px] font-semibold text-text-muted">
                  {t(lang, 'Doanh thu thực nhận', 'Net sales')} · {range === 'all' ? t(lang, 'toàn thời gian', 'all time') : rangeText(lang, range)}
                </p>
                <p className="text-4xl sm:text-[2.75rem] font-extrabold tabular-nums tracking-[-0.03em] text-text-primary" title={t(lang, 'Giá trị đơn hoàn tất trừ phí nền tảng', 'Completed orders minus the platform fee')}>
                  {formatVND(vnd(seller?.sales))}
                </p>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-5 border-t border-border-primary">
                <Figure lang={lang} label={t(lang, 'Đã chuyển cho bạn', 'Paid out')} value={formatVND(vnd(seller?.paid_out))} period={period} asOf={escrow.data?.as_of} />
                <Figure lang={lang} label={t(lang, 'Đang giữ', 'Held')} value={formatVND(vnd(seller?.held))} period="now" asOf={escrow.data?.as_of}
                  note={t(lang, 'Trong thời hạn khiếu nại và tiền giữ lại', 'In the claim window or held back')} />
                <Figure lang={lang} label={t(lang, 'Chờ chuyển', 'Payout scheduled')} value={formatVND(vnd(seller?.scheduled))} period="now" asOf={escrow.data?.as_of} />
                {clawed > 0 && (
                  <Figure lang={lang} label={t(lang, 'Đã thu hồi', 'Clawed back')} value={formatVND(clawed)} period="all" asOf={escrow.data?.as_of}
                    note={t(lang, 'Hoàn lại người mua từ tiền giữ lại', 'Returned to buyers from the holdback')} />
                )}
              </div>
              {avax && (
                <p className="text-xs text-text-muted">
                  {t(lang, 'Ví testnet (demo, không quy đổi):', 'Testnet wallet (demo, never converted):')}{' '}
                  <span className="font-semibold text-text-primary tabular-nums">{formatAVAX(avax.sales)}</span> {t(lang, 'đã bán', 'sold')}
                </p>
              )}
            </div>
          )}
        </BlockState>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className={`${surface} p-5 lg:col-span-2`}>
          <BlockTitle>{t(lang, 'Doanh thu theo tháng', 'Sales by month')}</BlockTitle>
          <BlockState lang={lang} q={escrow} rows={4}>
            {() => chart && chart.buckets.length > 0 ? (
              <MonthlyBarChart
                buckets={chart.buckets} unit={chart.unit} lang={lang} format={formatVND}
                series={[t(lang, 'Doanh thu thực nhận', 'Net sales')]}
                title={t(lang, 'Biểu đồ cột doanh thu theo tháng', 'Bar chart of sales by month')}
              />
            ) : <p className="py-10 text-center text-sm text-text-muted">{t(lang, 'Chưa có dữ liệu trong kỳ này.', 'No data in this range.')}</p>}
          </BlockState>
        </section>

        <div className="space-y-6">
          <JobContractsBlock lang={lang}>
            <BlockState lang={lang} q={job} rows={3}>
              {(j) => (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <Figure lang={lang} label={t(lang, 'Đã nghiệm thu', 'Accepted')} value={formatVND(j.freelancer.accepted_value_vnd)} period={period} asOf={j.as_of} />
                    <Figure lang={lang} label={t(lang, 'Chưa nghiệm thu', 'Not yet accepted')} value={formatVND(j.freelancer.open_value_vnd)} period="now" asOf={j.as_of} />
                  </div>
                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border-primary/70">
                    <Figure lang={lang} label={t(lang, 'Đề xuất', 'Proposals')} value={j.freelancer.proposals_sent} period={period} />
                    <Figure lang={lang} label={t(lang, 'Được nhận', 'Hired')} value={j.freelancer.proposals_accepted} period={period}
                      note={t(lang, `Tỉ lệ ${rate}`, `Rate ${rate}`)} />
                    <Figure lang={lang} label={t(lang, 'Đang làm', 'Active')} value={j.freelancer.contracts_active} period="now" />
                  </div>
                </div>
              )}
            </BlockState>
          </JobContractsBlock>

          <section className={`${surface} p-5`}>
            <BlockTitle>{t(lang, 'Chi phí gói', 'Plan cost')}</BlockTitle>
            <BlockState lang={lang} q={billing} rows={2}>
              {(b) => (
                <div className="grid grid-cols-2 gap-4">
                  <Figure lang={lang} label={t(lang, 'Đã trả', 'Paid')} value={formatVND(b.paid_vnd)} period={period} asOf={b.as_of} />
                  <Figure lang={lang} label={t(lang, 'Gói', 'Plan')} value={<span className="capitalize">{b.plan_code}</span>} period="now" asOf={b.as_of} />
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
          {t(lang, 'Đơn bán gần đây', 'Recent sales')}
        </BlockTitle>
        <BlockState lang={lang} q={escrow} rows={3}>
          {(e) => <RecentTable lang={lang} rows={mergeRecent('seller', sandbox, e).slice(0, 10)} empty={t(lang, 'Chưa có đơn bán trong kỳ này.', 'No sales in this range.')} />}
        </BlockState>
      </section>
    </div>
  );
}
