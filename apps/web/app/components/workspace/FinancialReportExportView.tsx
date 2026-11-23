"use client";
// Financial report (ADR-061): the dashboard's totals for a range and a CSV of the transactions, in the
// incumbent dashboard look. Rows: client = asset purchases + paid plan invoices, freelancer = asset
// sales + paid plan invoices.
import React from 'react';
import { AlertTriangle, ArrowLeft, Banknote, Download, Gem, RotateCcw, ShoppingBag, TrendingUp, Wallet } from 'lucide-react';

import { formatVND } from '@/lib/format';
import {
  buildCsv, downloadCsv, mergeRecent, rangeBounds, reportFileName, useDashboardStats, useRangeKey, vnd,
} from '@/lib/dashboardStats';
import { isSandbox } from '@/lib/sandboxWallet';
import { useSession } from '@/lib/session';
import { Button, t } from '../marketplace/ui';
import { BlockState } from './DashboardBlocks';
import { MetricCard, PanelTitle, RangeDropdown, TxTable, panel } from './DashboardWidgets';

interface FinancialReportExportViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  userRole?: 'client' | 'freelancer' | 'admin';
  onBack?: () => void;
}

const EXPORT_LIMIT = 500;
const PREVIEW = 20;

export default function FinancialReportExportView({ lang, userRole, onBack }: FinancialReportExportViewProps) {
  const role = userRole === 'freelancer' ? 'freelancer' : 'client';
  const [range, setRange] = useRangeKey();
  const { escrow, billing } = useDashboardStats(range, EXPORT_LIMIT);
  const sandbox = isSandbox(useSession());
  const period = range === 'all' ? 'all' : 'range';

  const ready = !!escrow.data && !!billing.data;
  const rows = ready ? mergeRecent(role === 'client' ? 'buyer' : 'seller', sandbox, escrow.data, billing.data) : [];
  const partial = ready && (escrow.data!.recent_total > escrow.data!.recent.length || billing.data!.recent_total > billing.data!.recent.length);

  const download = () => {
    const { from, to } = rangeBounds(range, new Date());
    downloadCsv(reportFileName(role, from, to, partial), buildCsv(rows));
  };

  const e = escrow.data, b = billing.data;
  const loadE = !e && !escrow.isError, loadB = !b && !billing.isError;
  const common = { lang, period: period as 'range' | 'all' };
  const retryE = { error: escrow.isError, onRetry: () => escrow.refetch() };
  const retryB = { error: billing.isError, onRetry: () => billing.refetch() };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {onBack && (
            <button type="button" onClick={onBack} className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
              <ArrowLeft className="w-3.5 h-3.5" /> {t(lang, 'Quay lại tổng quan', 'Back to overview')}
            </button>
          )}
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
            {t(lang, 'Báo cáo tài chính', 'Financial report')}
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
            {role === 'client'
              ? t(lang, 'Khoản bạn đã trả cho tài sản số và gói dịch vụ, xuất ra CSV', 'What you paid for digital assets and your plan, exported as CSV')
              : t(lang, 'Đơn bạn đã bán và gói dịch vụ đã trả, xuất ra CSV', 'Your asset sales and plan payments, exported as CSV')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RangeDropdown value={range} onChange={setRange} lang={lang} />
          <Button onClick={download} disabled={!ready} loading={!ready && !escrow.isError && !billing.isError}>
            <Download className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Tải CSV', 'Download CSV')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {role === 'client' ? (
          <>
            <MetricCard {...common} icon={Wallet} tone="purple" label={t(lang, 'Tổng đã chi', 'Total spent')}
              value={formatVND(vnd(e?.buyer.VND?.net_spent) + (b?.paid_vnd ?? 0))} sub={t(lang, 'tài sản + gói', 'assets + plan')}
              loading={loadE || loadB} error={escrow.isError || billing.isError}
              onRetry={() => { if (escrow.isError) escrow.refetch(); if (billing.isError) billing.refetch(); }} />
            <MetricCard {...common} icon={ShoppingBag} tone="indigo" label={t(lang, 'Mua tài sản (đã trừ hoàn)', 'Assets, net of refunds')}
              value={formatVND(vnd(e?.buyer.VND?.net_spent))} asOf={e?.as_of} loading={loadE} {...retryE} />
            <MetricCard {...common} icon={RotateCcw} tone="amber" label={t(lang, 'Được hoàn', 'Refunded')}
              value={formatVND(vnd(e?.buyer.VND?.refunded))} asOf={e?.as_of} loading={loadE} {...retryE} />
          </>
        ) : (
          <>
            <MetricCard {...common} icon={TrendingUp} tone="emerald" label={t(lang, 'Doanh thu thực nhận', 'Net sales')}
              value={formatVND(vnd(e?.seller.VND?.sales))} sub={t(lang, 'sau phí nền tảng', 'after platform fee')} asOf={e?.as_of} loading={loadE} {...retryE} />
            <MetricCard {...common} icon={Banknote} tone="indigo" label={t(lang, 'Đã chuyển cho bạn', 'Paid out')}
              value={formatVND(vnd(e?.seller.VND?.paid_out))} asOf={e?.as_of} loading={loadE} {...retryE} />
            <MetricCard {...common} icon={RotateCcw} tone="amber" label={t(lang, 'Đã thu hồi', 'Clawed back')} period="all"
              value={formatVND(vnd(e?.seller.VND?.clawed_back))} asOf={e?.as_of} loading={loadE} {...retryE} />
          </>
        )}
        <MetricCard {...common} icon={Gem} tone="blue" label={t(lang, 'Gói Prova (VietQR)', 'Prova plan (VietQR)')}
          value={formatVND(b?.paid_vnd ?? 0)} sub={t(lang, 'Stripe test không tính', 'Stripe test excluded')} asOf={b?.as_of} loading={loadB} {...retryB} />
      </div>

      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {t(lang,
          'Hóa đơn Stripe là môi trường thử nghiệm: có trong file (ghi "stripe test") nhưng không cộng vào tổng. Giá trị hợp đồng job không có trong báo cáo vì chưa thanh toán qua Prova.',
          'Stripe invoices are test mode: listed in the file (marked "stripe test") but not added to totals. Job contract value is left out: it is not paid through Prova.')}
      </p>

      {partial && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-[13px] font-semibold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={2} />
          <span>
            {t(lang,
              `Chỉ xuất ${rows.length} giao dịch gần nhất; các giao dịch cũ hơn trong kỳ chưa có trong file. Hãy thu hẹp khoảng thời gian để xuất đủ.`,
              `Only the latest ${rows.length} transactions are exported; older ones in this range are not in the file. Narrow the range to export them all.`)}
          </span>
        </div>
      )}

      <div className={`${panel} p-6`}>
        <PanelTitle title={t(lang, 'Giao dịch trong file', 'Rows in the file')}
          sub={ready ? t(lang, `${rows.length} dòng`, `${rows.length} rows`) : undefined} />
        <BlockState lang={lang} q={escrow} rows={4}>
          {() => (
            <>
              <TxTable lang={lang} outflow={role === 'client'} rows={rows.slice(0, PREVIEW)}
                empty={t(lang, 'Không có giao dịch trong kỳ này.', 'No transactions in this range.')}
                filters={role === 'client'
                  ? [{ id: 'all', label: t(lang, 'Tất cả', 'All') }, { id: 'asset_purchase', label: t(lang, 'Mua tài sản', 'Assets') }, { id: 'plan_invoice', label: t(lang, 'Gói Prova', 'Plan') }]
                  : [{ id: 'all', label: t(lang, 'Tất cả', 'All') }, { id: 'asset_sale', label: t(lang, 'Bán tài sản', 'Sales') }, { id: 'plan_invoice', label: t(lang, 'Gói Prova', 'Plan') }]} />
              {rows.length > PREVIEW && (
                <p className="mt-3 text-xs font-semibold text-slate-500">
                  {t(lang, `Đang xem ${PREVIEW} dòng đầu; file CSV có đủ ${rows.length} dòng.`, `Showing the first ${PREVIEW}; the CSV has all ${rows.length}.`)}
                </p>
              )}
            </>
          )}
        </BlockState>
      </div>
    </div>
  );
}
