'use client';
// A paid invoice the buyer can print (UI spec §3). It is Prova's own record, not a VAT e-invoice
// (ADR-048 R2), and says so.
import React from 'react';
import { Printer } from 'lucide-react';

import { planLabel, useInvoice, usePlans } from '@/lib/billing';
import { formatDay, formatDayTime, formatVND } from '@/lib/format';

import { BackLink, Button, ErrorBox, Lang, Shimmer, t } from '../marketplace/ui';
import { kindLabel } from './BillingHistory';

export default function InvoicePrint({ lang, invoiceId, onBack }: { lang: Lang; invoiceId: string; onBack: () => void }) {
  const q = useInvoice(invoiceId);
  const plans = usePlans();
  if (q.isError) return <ErrorBox lang={lang} error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data) return <Shimmer className="h-96 rounded-2xl" />;
  const inv = q.data;
  const days = plans.data?.plans.find((p) => p.code === inv.plan)?.period_days;
  const rows: [string, React.ReactNode][] = [
    [t(lang, 'Số hoá đơn', 'Invoice number'), <span key="n" className="font-mono">{inv.number}</span>],
    [t(lang, 'Ngày lập', 'Issued'), formatDay(inv.created_at)],
    [t(lang, 'Ngày thanh toán', 'Paid on'), inv.paid_at ? formatDayTime(inv.paid_at) : '—'],
    [t(lang, 'Người mua', 'Buyer'), inv.buyer_name || '—'],
    [t(lang, 'Mã số thuế', 'Tax code'), inv.buyer_tax_code ? <span key="tx" className="font-mono">{inv.buyer_tax_code}</span> : '—'],
    [t(lang, 'Địa chỉ', 'Address'), inv.buyer_address || '—'],
    [t(lang, 'Cách thanh toán', 'Paid with'), inv.rail === 'stripe' ? t(lang, 'Thẻ quốc tế (Stripe)', 'Card (Stripe)') : 'VietQR'],
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink onClick={onBack}>{t(lang, 'Lịch sử', 'History')}</BackLink>
        <Button variant="secondary" className="h-11" onClick={() => window.print()}>
          <Printer className="w-4 h-4" strokeWidth={2} aria-hidden />
          {t(lang, 'In hoá đơn', 'Print')}
        </Button>
      </div>
      <article className="max-w-2xl rounded-2xl border border-border-primary bg-bg-card p-8 text-text-primary print:fixed print:inset-0 print:z-[9999] print:max-w-none print:rounded-none print:border-0 print:bg-white print:text-black">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xl font-extrabold">Prova</p>
            <p className="text-sm text-text-muted print:text-slate-600">{t(lang, 'Hoá đơn gói dịch vụ', 'Plan invoice')}</p>
          </div>
          <p className="text-2xl font-extrabold tabular-nums">{formatVND(inv.amount_vnd)}</p>
        </div>
        <dl className="mt-8 divide-y divide-border-primary border-y border-border-primary text-sm print:divide-slate-300 print:border-slate-300">
          {rows.map(([k, v]) => (
            <div key={k} className="py-3 grid grid-cols-[10rem_minmax(0,1fr)] gap-4">
              <dt className="text-text-muted print:text-slate-600">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="text-left text-text-muted print:text-slate-600 border-b border-border-primary print:border-slate-300">
              <th scope="col" className="py-2 font-semibold">{t(lang, 'Nội dung', 'Item')}</th>
              <th scope="col" className="py-2 font-semibold text-right">{t(lang, 'Thành tiền', 'Amount')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="py-3">
                {t(lang, `Gói ${planLabel(lang, inv.plan)}, ${kindLabel(lang, inv.kind)}`, `${planLabel(lang, inv.plan)} plan, ${kindLabel(lang, inv.kind)}`)}
                {days != null && t(lang, `, ${days} ngày`, `, ${days} days`)}
                {inv.is_intro && <span className="text-text-muted print:text-slate-600">{t(lang, ' (giá tháng đầu)', ' (first-month price)')}</span>}
              </td>
              <td className="py-3 text-right tabular-nums">{formatVND(inv.amount_vnd)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-8 text-xs text-text-muted print:text-slate-600 max-w-prose">
          {t(lang,
            'Đây là hoá đơn nội bộ của Prova để bạn lưu, chưa phải hoá đơn điện tử theo quy định thuế.',
            'This is Prova’s own record for you to keep, not a tax e-invoice.')}
        </p>
      </article>
    </div>
  );
}
