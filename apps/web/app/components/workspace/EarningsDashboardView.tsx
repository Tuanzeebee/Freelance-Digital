"use client";
// Freelancer earnings overview (ADR-061) in the incumbent dashboard look. Sales are seller_net
// (platform fee already out); job contract value is shown apart and never added (D2).
import React from 'react';
import { Banknote, Briefcase, Coins, FileSignature, Gem, RotateCcw, ShieldCheck, TrendingUp } from 'lucide-react';

import { formatAVAX, formatVND } from '@/lib/format';
import { chartBuckets, mergeRecent, useDashboardStats, useRangeKey, vnd } from '@/lib/dashboardStats';
import { isSandbox } from '@/lib/sandboxWallet';
import { useSession } from '@/lib/session';
import { Button, EmptyState, t } from '../marketplace/ui';
import { BlockState, rangeText } from './DashboardBlocks';
import { AreaTrend, Donut, FactPanel, MetricCard, PanelTitle, RangeDropdown, TxTable, panel } from './DashboardWidgets';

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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
          {t(lang, 'Tổng quan thu nhập', 'Earnings overview')}
        </h1>
        <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
          {t(lang, 'Tiền bạn bán được trên Prova, sau phí nền tảng', 'What you have earned on Prova, after the platform fee')}
        </p>
      </div>
      <RangeDropdown value={range} onChange={setRange} lang={lang} />
    </div>
  );

  if (empty) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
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
  const scheduled = vnd(seller?.scheduled);
  const loadingE = !escrow.data && !escrow.isError;
  const sent = fl?.proposals_sent ?? 0, hired = fl?.proposals_accepted ?? 0;
  const count = (n: number) => n.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US');

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {header}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <MetricCard lang={lang} icon={TrendingUp} tone="emerald" period={period} asOf={escrow.data?.as_of}
          label={t(lang, 'Doanh thu thực nhận', 'Net sales')}
          value={<span title={t(lang, 'Giá trị đơn hoàn tất trừ phí nền tảng', 'Completed orders minus the platform fee')}>{formatVND(vnd(seller?.sales))}</span>}
          sub={t(lang, 'sau phí nền tảng', 'after platform fee')}
          loading={loadingE} error={escrow.isError} onRetry={() => escrow.refetch()} />
        <MetricCard lang={lang} icon={Banknote} tone="indigo" period={period} asOf={escrow.data?.as_of}
          label={t(lang, 'Đã chuyển cho bạn', 'Paid out')} value={formatVND(vnd(seller?.paid_out))}
          sub={scheduled > 0 ? t(lang, `chờ chuyển ${formatVND(scheduled)}`, `${formatVND(scheduled)} scheduled`) : undefined}
          loading={loadingE} error={escrow.isError} onRetry={() => escrow.refetch()} />
        <MetricCard lang={lang} icon={ShieldCheck} tone="amber" period="now" asOf={escrow.data?.as_of}
          label={t(lang, 'Đang giữ', 'Held')} value={formatVND(vnd(seller?.held))}
          sub={t(lang, 'thời hạn khiếu nại, tiền giữ lại', 'claim window, holdback')}
          loading={loadingE} error={escrow.isError} onRetry={() => escrow.refetch()} />
        <MetricCard lang={lang} icon={FileSignature} tone="blue" period={period} asOf={job.data?.as_of} dashed
          label={t(lang, 'Job đã nghiệm thu', 'Job work accepted')} value={formatVND(fl?.accepted_value_vnd ?? 0)}
          sub={t(lang, 'chưa thanh toán qua Prova', 'not paid through Prova')}
          loading={!job.data && !job.isError} error={job.isError} onRetry={() => job.refetch()} />
      </div>

      {avax && (
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {t(lang, 'Ví testnet (demo, không quy đổi):', 'Testnet wallet (demo, never converted):')}{' '}
          <span className="font-bold text-slate-900 dark:text-white tabular-nums">{formatAVAX(avax.sales)}</span> {t(lang, 'đã bán', 'sold')}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 ${panel} p-6 flex flex-col justify-between`}>
          <PanelTitle title={t(lang, 'Doanh thu theo thời gian', 'Sales over time')}
            sub={t(lang, 'Doanh thu thực nhận mỗi tháng, tính bằng VND', 'Net sales each month, in VND')}
            aside={<div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /><span className="text-xs font-bold text-slate-500 dark:text-slate-400">VND</span></div>} />
          <BlockState lang={lang} q={escrow} rows={4}>
            {() => <AreaTrend lang={lang} buckets={chart?.buckets ?? []} format={formatVND} color="#10B981" seriesLabel={t(lang, 'doanh thu', 'sales')} />}
          </BlockState>
        </div>

        <div className={`${panel} p-6 flex flex-col justify-between`}>
          <PanelTitle title={t(lang, 'Đề xuất ứng tuyển', 'Job proposals')} sub={t(lang, 'Đề xuất gửi trong kỳ và số được nhận', 'Proposals sent in this range and how many got hired')} />
          <BlockState lang={lang} q={job} rows={4}>
            {() => (
              <>
                <Donut lang={lang} format={count} centerLabel={t(lang, 'Đã gửi', 'Sent')} slices={[
                  { name: t(lang, 'Được nhận', 'Hired'), value: hired, color: '#10B981' },
                  { name: t(lang, 'Chưa được nhận', 'Not hired'), value: Math.max(0, sent - hired), color: '#CBD5E1' },
                ]} />
                <p className="mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t(lang, `Tỉ lệ được nhận: ${sent > 0 ? `${Math.round((hired / sent) * 100)}%` : '—'} · ${fl?.contracts_active ?? 0} hợp đồng đang làm`,
                    `Hire rate: ${sent > 0 ? `${Math.round((hired / sent) * 100)}%` : '—'} · ${fl?.contracts_active ?? 0} active contracts`)}
                </p>
              </>
            )}
          </BlockState>
        </div>
      </div>

      <div className={`${panel} p-6`}>
        <PanelTitle title={t(lang, 'Đơn bán gần đây', 'Recent sales')} sub={t(lang, 'Tài sản bạn bán trong kỳ, số tiền đã trừ phí', 'Assets you sold in this range, after the fee')} />
        <BlockState lang={lang} q={escrow} rows={3}>
          {(e) => (
            <TxTable lang={lang} outflow={false} onViewAll={onNavigateToReport}
              rows={mergeRecent('seller', sandbox, e).slice(0, 10)}
              empty={t(lang, 'Chưa có đơn bán trong kỳ này.', 'No sales in this range.')}
              filters={[{ id: 'all', label: t(lang, 'Tất cả', 'All') }]} />
          )}
        </BlockState>
      </div>
      {(fl || billing.data || clawed > 0) && (
        <FactPanel title={t(lang, 'Job và gói', 'Jobs and plan')} facts={[
          ...(fl ? [{
            icon: Briefcase, tone: 'indigo' as const, dashed: true, label: t(lang, 'Job chưa nghiệm thu (hiện tại)', 'Job work not yet accepted (now)'),
            value: formatVND(fl.open_value_vnd), note: t(lang, 'Chưa thanh toán qua Prova', 'Not paid through Prova'),
          }] : []),
          ...(billing.data ? [{
            icon: Gem, tone: 'blue' as const, label: t(lang, 'Chi phí gói trong kỳ', 'Plan cost in range'),
            value: formatVND(billing.data.paid_vnd), note: <>{t(lang, 'Gói', 'Plan')} <span className="capitalize">{billing.data.plan_code}</span></>,
          }] : []),
          ...(clawed > 0 ? [{
            icon: RotateCcw, tone: 'amber' as const, label: t(lang, 'Đã thu hồi (toàn thời gian)', 'Clawed back (all time)'),
            value: formatVND(clawed), note: t(lang, 'Hoàn lại người mua từ tiền giữ lại', 'Returned to buyers from the holdback'),
          }] : []),
        ]} />
      )}
    </div>
  );
}
