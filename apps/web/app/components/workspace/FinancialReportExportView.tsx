"use client";
// Financial report (ADR-061): the dashboard's totals for a range and a CSV of the transactions.
// Rows: client = asset purchases + paid plan invoices, freelancer = asset sales + paid plan invoices.
import React from 'react';
import { AlertTriangle, Download } from 'lucide-react';

import { formatVND } from '@/lib/format';
import {
  buildCsv, downloadCsv, mergeRecent, rangeBounds, reportFileName, useDashboardStats, useRangeKey, vnd,
} from '@/lib/dashboardStats';
import { isSandbox } from '@/lib/sandboxWallet';
import { useSession } from '@/lib/session';
import { BackLink, Button, PageHeader, t } from '../marketplace/ui';
import { BlockState, BlockTitle, Figure, RangePicker, RecentTable, surface } from './DashboardBlocks';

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

  return (
    <div className="space-y-6">
      <PageHeader
        back={onBack && <BackLink onClick={onBack}>{t(lang, 'Quay lại tổng quan', 'Back to overview')}</BackLink>}
        title={t(lang, 'Báo cáo tài chính', 'Financial report')}
        subtitle={role === 'client'
          ? t(lang, 'Khoản bạn đã trả cho tài sản số và gói dịch vụ, xuất ra CSV.', 'What you paid for digital assets and your plan, exported as CSV.')
          : t(lang, 'Đơn bạn đã bán và gói dịch vụ đã trả, xuất ra CSV.', 'Your asset sales and plan payments, exported as CSV.')}
        actions={
          <>
            <RangePicker value={range} onChange={setRange} lang={lang} />
            <Button onClick={download} disabled={!ready} loading={!ready && !escrow.isError && !billing.isError}>
              <Download className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Tải CSV', 'Download CSV')}
            </Button>
          </>
        }
      />

      <section className={`${surface} p-5`}>
        <BlockTitle>{t(lang, 'Tổng trong kỳ', 'Totals')}</BlockTitle>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          <BlockState lang={lang} q={escrow}>
            {(e) => role === 'client'
              ? <Figure lang={lang} label={t(lang, 'Mua tài sản (đã trừ hoàn)', 'Assets, net of refunds')} value={formatVND(vnd(e.buyer.VND?.net_spent))} period={period} asOf={e.as_of} />
              : <Figure lang={lang} label={t(lang, 'Doanh thu thực nhận', 'Net sales')} value={formatVND(vnd(e.seller.VND?.sales))} period={period} asOf={e.as_of} />}
          </BlockState>
          <BlockState lang={lang} q={escrow}>
            {(e) => role === 'client'
              ? <Figure lang={lang} label={t(lang, 'Được hoàn', 'Refunded')} value={formatVND(vnd(e.buyer.VND?.refunded))} period={period} asOf={e.as_of} />
              : <Figure lang={lang} label={t(lang, 'Đã chuyển cho bạn', 'Paid out')} value={formatVND(vnd(e.seller.VND?.paid_out))} period={period} asOf={e.as_of} />}
          </BlockState>
          <BlockState lang={lang} q={billing}>
            {(b) => <Figure lang={lang} label={t(lang, 'Gói Prova (VietQR)', 'Prova plan (VietQR)')} value={formatVND(b.paid_vnd)} period={period} asOf={b.as_of} />}
          </BlockState>
          {role === 'client' && (
            <BlockState lang={lang} q={escrow}>
              {(e) => (
                <BlockState lang={lang} q={billing}>
                  {(b) => <Figure lang={lang} label={t(lang, 'Tổng đã chi', 'Total spent')} value={formatVND(vnd(e.buyer.VND?.net_spent) + b.paid_vnd)} period={period} emphasis />}
                </BlockState>
              )}
            </BlockState>
          )}
        </div>
        <p className="mt-4 text-xs text-text-muted">
          {t(lang,
            'Hóa đơn Stripe là môi trường thử nghiệm: có trong file (ghi "stripe test") nhưng không cộng vào tổng. Giá trị hợp đồng job không có trong báo cáo vì chưa thanh toán qua Prova.',
            'Stripe invoices are test mode: listed in the file (marked "stripe test") but not added to totals. Job contract value is left out: it is not paid through Prova.')}
        </p>
      </section>

      {partial && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-[13px] text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={2} />
          <span>
            {t(lang,
              `Chỉ xuất ${rows.length} giao dịch gần nhất; các giao dịch cũ hơn trong kỳ chưa có trong file. Hãy thu hẹp khoảng thời gian để xuất đủ.`,
              `Only the latest ${rows.length} transactions are exported; older ones in this range are not in the file. Narrow the range to export them all.`)}
          </span>
        </div>
      )}

      <section className={`${surface} p-5`}>
        <BlockTitle aside={ready && <span className="text-xs text-text-muted tabular-nums">{t(lang, `${rows.length} dòng`, `${rows.length} rows`)}</span>}>
          {t(lang, 'Giao dịch trong file', 'Rows in the file')}
        </BlockTitle>
        <BlockState lang={lang} q={escrow} rows={4}>
          {() => (
            <>
              <RecentTable lang={lang} rows={rows.slice(0, PREVIEW)} empty={t(lang, 'Không có giao dịch trong kỳ này.', 'No transactions in this range.')} />
              {rows.length > PREVIEW && (
                <p className="mt-3 text-xs text-text-muted">
                  {t(lang, `Đang xem ${PREVIEW} dòng đầu; file CSV có đủ ${rows.length} dòng.`, `Showing the first ${PREVIEW}; the CSV has all ${rows.length}.`)}
                </p>
              )}
            </>
          )}
        </BlockState>
      </section>
    </div>
  );
}
