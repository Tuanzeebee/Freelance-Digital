"use client";
// Client spending overview (ADR-061) in the incumbent dashboard look, on real data. Every figure is
// one definition from the spec "Financial definitions"; job contract value is shown apart (D2).
import React from 'react';
import { Briefcase, FileSignature, Gem, ShieldCheck, ShoppingBag, Wallet } from 'lucide-react';

import { formatAVAX, formatVND } from '@/lib/format';
import { chartBuckets, mergeRecent, useDashboardStats, useRangeKey, vnd } from '@/lib/dashboardStats';
import { isSandbox } from '@/lib/sandboxWallet';
import { useSession } from '@/lib/session';
import { Button, EmptyState, t } from '../marketplace/ui';
import { BlockState, rangeText } from './DashboardBlocks';
import { AreaTrend, Donut, FactPanel, MetricCard, PanelTitle, RangeDropdown, TxTable, panel } from './DashboardWidgets';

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
  const plan = billing.data?.paid_vnd ?? 0;

  const empty = escrow.data && job.data && billing.data && !escrow.data.buyer.VND && !avax &&
    billing.data.recent_total === 0 && job.data.client.contract_value_vnd === 0 &&
    job.data.client.jobs_open + job.data.client.jobs_in_progress + job.data.client.jobs_closed === 0;

  const header = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
          {t(lang, 'Tổng quan chi tiêu', 'Spending overview')}
        </h1>
        <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
          {t(lang, 'Tiền bạn đã trả trên Prova cho tài sản số và gói dịch vụ', 'What you have paid on Prova for digital assets and your plan')}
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

  const net = vnd(buyer?.net_spent);
  const gross = vnd(buyer?.spent);
  const refunded = vnd(buyer?.refunded);
  const pending = vnd(buyer?.refund_pending);
  const chart = escrow.data && chartBuckets(
    [...escrow.data.monthly.filter((m) => m.currency === 'VND'), ...(billing.data?.monthly ?? [])], ['spent', 'paid_vnd'], range, new Date());
  const loadingE = !escrow.data && !escrow.isError;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {header}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <MetricCard lang={lang} icon={Wallet} tone="purple" period={period} asOf={escrow.data?.as_of}
          label={t(lang, 'Tổng chi tiêu', 'Total spent')}
          value={<span title={t(lang, 'Mua tài sản (đã trừ hoàn tiền) + gói Prova trả bằng VietQR', 'Asset purchases (net of refunds) + Prova plan paid by VietQR')}>{formatVND(net + plan)}</span>}
          sub={t(lang, `gồm gói ${formatVND(plan)}`, `incl. plan ${formatVND(plan)}`)}
          loading={loadingE || (!billing.data && !billing.isError)} error={escrow.isError || billing.isError}
          onRetry={() => { if (escrow.isError) escrow.refetch(); if (billing.isError) billing.refetch(); }} />
        <MetricCard lang={lang} icon={ShieldCheck} tone="emerald" period="now" asOf={escrow.data?.as_of} onClick={onNavigateToEscrow}
          label={t(lang, 'Đang giữ trong escrow', 'Held in escrow')} value={formatVND(vnd(buyer?.in_escrow))}
          sub={pending > 0 ? t(lang, `chờ hoàn ${formatVND(pending)}`, `${formatVND(pending)} refund pending`) : undefined}
          loading={loadingE} error={escrow.isError} onRetry={() => escrow.refetch()} />
        <MetricCard lang={lang} icon={ShoppingBag} tone="indigo" period={period} asOf={escrow.data?.as_of}
          label={t(lang, 'Đơn hàng hoàn tất', 'Completed purchases')} value={formatVND(vnd(buyer?.completed))}
          sub={refunded > 0 ? t(lang, `được hoàn ${formatVND(refunded)}`, `${formatVND(refunded)} refunded`) : undefined}
          loading={loadingE} error={escrow.isError} onRetry={() => escrow.refetch()} />
        <MetricCard lang={lang} icon={FileSignature} tone="blue" period={period} asOf={job.data?.as_of} dashed
          label={t(lang, 'Hợp đồng job đã ký', 'Job contracts signed')} value={formatVND(job.data?.client.contract_value_vnd ?? 0)}
          sub={t(lang, 'chưa thanh toán qua Prova', 'not paid through Prova')}
          loading={!job.data && !job.isError} error={job.isError} onRetry={() => job.refetch()} />
      </div>

      {avax && (
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {t(lang, 'Ví testnet (demo, không quy đổi):', 'Testnet wallet (demo, never converted):')}{' '}
          <span className="font-bold text-slate-900 dark:text-white tabular-nums">{formatAVAX(avax.spent)}</span> {t(lang, 'đã trả', 'paid')}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 ${panel} p-6 flex flex-col justify-between`}>
          <PanelTitle title={t(lang, 'Chi tiêu theo thời gian', 'Spending over time')}
            sub={t(lang, 'Tiền đã trả mỗi tháng (tài sản + gói), tính bằng VND', 'Paid each month (assets + plan), in VND')}
            aside={<div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-purple-600" /><span className="text-xs font-bold text-slate-500 dark:text-slate-400">VND</span></div>} />
          <BlockState lang={lang} q={escrow} rows={4}>
            {() => <AreaTrend lang={lang} buckets={chart?.buckets ?? []} format={formatVND} seriesLabel={t(lang, 'chi tiêu', 'spending')} />}
          </BlockState>
        </div>

        <div className={`${panel} p-6 flex flex-col justify-between`}>
          <PanelTitle title={t(lang, 'Phân bố chi tiêu', 'Spending breakdown')} sub={t(lang, 'Tiền đã trả trong kỳ chia theo khoản', 'What you paid in this range, by part')} />
          <BlockState lang={lang} q={billing} rows={1}>{() => null}</BlockState>
          <BlockState lang={lang} q={escrow} rows={4}>
            {() => billing.data && (
              <Donut lang={lang} format={formatVND} centerLabel={t(lang, 'Đã trả', 'Paid')} slices={[
                { name: t(lang, 'Tài sản (giữ lại)', 'Assets kept'), value: Math.max(0, gross - refunded), color: '#8B5CF6' },
                { name: t(lang, 'Được hoàn lại', 'Refunded'), value: refunded, color: '#F59E0B' },
                { name: t(lang, 'Gói Prova', 'Prova plan'), value: plan, color: '#3B82F6' },
              ]} />
            )}
          </BlockState>
        </div>
      </div>

      <div className={`${panel} p-6`}>
        <PanelTitle title={t(lang, 'Giao dịch gần đây', 'Recent transactions')} sub={t(lang, 'Mua tài sản và thanh toán gói trong kỳ', 'Asset purchases and plan payments in this range')} />
        <BlockState lang={lang} q={escrow} rows={3}>
          {(e) => (
            <TxTable lang={lang} outflow onViewAll={onNavigateToReport}
              rows={mergeRecent('buyer', sandbox, e, billing.data).slice(0, 10)}
              empty={t(lang, 'Chưa có giao dịch trong kỳ này.', 'No transactions in this range.')}
              filters={[
                { id: 'all', label: t(lang, 'Tất cả', 'All') },
                { id: 'asset_purchase', label: t(lang, 'Mua tài sản', 'Assets') },
                { id: 'plan_invoice', label: t(lang, 'Gói Prova', 'Plan') },
              ]} />
          )}
        </BlockState>
      </div>
      {(billing.data || job.data) && (
        <FactPanel title={t(lang, 'Gói và job', 'Plan and jobs')} facts={[
          ...(billing.data ? [{
            icon: Gem, tone: 'blue' as const, label: t(lang, 'Gói hiện tại', 'Current plan'),
            value: <span className="capitalize">{billing.data.plan_code}</span>,
            note: t(lang, `${billing.data.credits_used} Credit đã dùng trong kỳ`, `${billing.data.credits_used} Credits used in range`),
          }] : []),
          ...(job.data ? [{
            icon: Briefcase, tone: 'indigo' as const, dashed: true, label: t(lang, 'Job hiện tại', 'Jobs now'),
            value: t(lang, `${job.data.client.jobs_open} đang mở · ${job.data.client.jobs_in_progress} đang làm · ${job.data.client.jobs_closed} đã đóng`,
              `${job.data.client.jobs_open} open · ${job.data.client.jobs_in_progress} in progress · ${job.data.client.jobs_closed} closed`),
            note: t(lang, `Nghiệm thu ${formatVND(job.data.client.accepted_value_vnd)} (chưa thanh toán qua Prova)`,
              `Accepted ${formatVND(job.data.client.accepted_value_vnd)} (not paid through Prova)`),
          }] : []),
        ]} />
      )}
    </div>
  );
}
