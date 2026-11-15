'use client';
// Invoices and plan changes (UI spec §3). One date range and order for both lists, each paged on its
// own. The table scrolls inside its own frame, never the page.
import React, { useState } from 'react';
import { ReceiptText } from 'lucide-react';

import { type HistoryItem, type Invoice, type ListFilter, planLabel, type PlanCode, useBillingHistory, useInvoices } from '@/lib/billing';
import { formatDay, formatDayTime, formatVND } from '@/lib/format';

import { EmptyState, ErrorBox, Lang, Shimmer, t } from '../marketplace/ui';
import { badRange, isFiltered, ListFilterBar, ListFooter } from './ListControls';

export default function BillingHistory({ lang, onOpenInvoice }: { lang: Lang; onOpenInvoice: (id: string) => void }) {
  const [f, setF] = useState<ListFilter>({ order: 'desc' });
  const [invPage, setInvPage] = useState(1);
  const [chgPage, setChgPage] = useState(1);
  // A new range or order starts both lists again at page 1.
  const filter = (v: ListFilter) => { setF(v); setInvPage(1); setChgPage(1); };
  return (
    <div className="space-y-10">
      <ListFilterBar lang={lang} value={f} onChange={filter} />
      {!badRange(f) && (
        <>
          <Invoices lang={lang} f={f} page={invPage} onPage={setInvPage} onOpenInvoice={onOpenInvoice} />
          <Changes lang={lang} f={f} page={chgPage} onPage={setChgPage} />
        </>
      )}
    </div>
  );
}

function Invoices({ lang, f, page, onPage, onOpenInvoice }: { lang: Lang; f: ListFilter; page: number; onPage: (p: number) => void; onOpenInvoice: (id: string) => void }) {
  const invoices = useInvoices(page, f);
  const items = invoices.data?.items ?? [];
  return (
      <section>
        <h3 className="font-bold text-text-primary">{t(lang, 'Hoá đơn', 'Invoices')}</h3>
        <div className="mt-4">
          {invoices.isError ? <ErrorBox lang={lang} error={invoices.error} onRetry={() => void invoices.refetch()} />
            : invoices.isPending ? <Shimmer className="h-40 rounded-2xl" />
              : !items.length ? (isFiltered(f)
                ? <p className="py-8 text-center text-sm text-text-muted">{t(lang, 'Không có hoá đơn trong khoảng này', 'No invoices in this range')}</p>
                : <EmptyState icon={ReceiptText} title={t(lang, 'Chưa có hoá đơn', 'No invoices yet')}
                  body={t(lang, 'Hoá đơn hiện ở đây khi bạn mua hoặc gia hạn một gói.', 'Invoices show up here when you buy or renew a plan.')} />
              ) : (
                <div className={invoices.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined} aria-busy={invoices.isPlaceholderData || undefined}>
                <div className="relative overflow-x-auto rounded-2xl border border-border-primary">
                  <table className="w-full min-w-[40rem] text-sm">
                    <thead className="text-left text-text-muted">
                      <tr className="border-b border-border-primary">
                        {[t(lang, 'Số hoá đơn', 'Number'), t(lang, 'Ngày', 'Date'), t(lang, 'Gói', 'Plan'), t(lang, 'Số tiền', 'Amount'), t(lang, 'Trạng thái', 'Status'), ''].map((h, i) => (
                          <th key={i} scope="col" className="px-4 py-3 font-semibold">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-primary text-text-primary">
                      {items.map((inv) => (
                        <tr key={inv.id}>
                          <td className="px-4 py-3 font-mono text-[13px]">{inv.number}</td>
                          <td className="px-4 py-3 tabular-nums">{formatDay(inv.created_at)}</td>
                          <td className="px-4 py-3">{planLabel(lang, inv.plan)}, {kindLabel(lang, inv.kind)}</td>
                          <td className="px-4 py-3 tabular-nums">{formatVND(inv.amount_vnd)}</td>
                          <td className="px-4 py-3"><InvoiceStatus lang={lang} s={inv.status} /></td>
                          <td className="px-4 py-1.5 text-right">
                            {inv.status === 'paid' && (
                              <button type="button" onClick={() => onOpenInvoice(inv.id)} className="min-h-11 px-2 font-semibold text-brand-cobalt cursor-pointer whitespace-nowrap">
                                {t(lang, 'Xem hoá đơn', 'View invoice')}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ListFooter lang={lang} page={invoices.data!.page} size={invoices.data!.size} total={invoices.data!.total} shown={items.length}
                  noun={['hoá đơn', 'invoices']} onPage={onPage} loading={invoices.isFetching} />
                </div>
              )}
        </div>
      </section>
  );
}

function Changes({ lang, f, page, onPage }: { lang: Lang; f: ListFilter; page: number; onPage: (p: number) => void }) {
  const q = useBillingHistory(page, f);
  const items = q.data?.items ?? [];
  return (
    <section>
      <h3 className="font-bold text-text-primary">{t(lang, 'Thay đổi gói', 'Plan changes')}</h3>
      <div className="mt-4">
        {q.isError ? <ErrorBox lang={lang} error={q.error} onRetry={() => void q.refetch()} />
          : q.isPending ? <Shimmer className="h-32 rounded-2xl" />
            : !items.length ? <p className="text-sm text-text-muted">{isFiltered(f)
              ? t(lang, 'Không có thay đổi trong khoảng này.', 'No changes in this range.')
              : t(lang, 'Chưa có thay đổi nào.', 'No changes yet.')}</p>
              : (
                <div className={q.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined} aria-busy={q.isPlaceholderData || undefined}>
                <ul className="divide-y divide-border-primary border-y border-border-primary text-sm">
                  {items.map((x) => (
                    <li key={x.id} className="py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="text-text-primary">{changeLabel(lang, x)}</span>
                      <span className="text-text-muted text-xs tabular-nums">{formatDayTime(x.created_at)}</span>
                    </li>
                  ))}
                </ul>
                <ListFooter lang={lang} page={q.data!.page} size={q.data!.size} total={q.data!.total} shown={items.length}
                  noun={['thay đổi', 'changes']} onPage={onPage} loading={q.isFetching} />
                </div>
              )}
      </div>
    </section>
  );
}

export function kindLabel(lang: Lang, k: Invoice['kind']): string {
  return k === 'renewal' ? t(lang, 'gia hạn', 'renewal') : k === 'upgrade' ? t(lang, 'nâng cấp', 'upgrade') : t(lang, 'mua mới', 'new');
}

function InvoiceStatus({ lang, s }: { lang: Lang; s: Invoice['status'] }) {
  const [text, cls] = {
    paid: [t(lang, 'Đã thanh toán', 'Paid'), 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'],
    open: [t(lang, 'Chờ thanh toán', 'Awaiting payment'), 'bg-amber-500/10 text-amber-800 dark:text-amber-300'],
    expired: [t(lang, 'Hết hạn', 'Expired'), 'bg-slate-500/10 text-text-muted'],
    void: [t(lang, 'Đã thay thế', 'Replaced'), 'bg-slate-500/10 text-text-muted'],
  }[s];
  return <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${cls}`}>{text}</span>;
}

const plan = (lang: Lang, c: string) => (c === 'free' || c === 'plus' || c === 'pro' ? planLabel(lang, c as PlanCode) : c);

function changeLabel(lang: Lang, x: HistoryItem): string {
  const to = plan(lang, x.plan_to);
  const from = plan(lang, x.plan_from);
  const money = x.amount_vnd != null ? ` ${formatVND(x.amount_vnd)}` : '';
  switch (x.kind) {
    case 'payment_received': return t(lang, `Đã nhận thanh toán${money}`, `Payment received${money}`);
    case 'payment_mismatch': return t(lang, `Nhận${money} không khớp hoá đơn, đang đối soát`, `Received${money} not matching the invoice, under review`);
    case 'payment_failed': return t(lang, 'Thanh toán không thành công', 'Payment failed');
    case 'refunded': return t(lang, `Đã hoàn tiền${money}`, `Refunded${money}`);
    case 'activated': return t(lang, `Kích hoạt gói ${to}`, `${to} activated`);
    case 'renewed': return t(lang, `Gia hạn gói ${to}`, `${to} renewed`);
    case 'upgraded': return t(lang, `Nâng cấp từ ${from} lên ${to}`, `Upgraded from ${from} to ${to}`);
    case 'renew_off': return t(lang, 'Tắt gia hạn', 'Renewal turned off');
    case 'renew_on': return t(lang, 'Bật gia hạn', 'Renewal turned on');
    case 'grace_started': return t(lang, `Gói ${from || to} bắt đầu ân hạn`, `${from || to} entered its grace period`);
    case 'expired': return t(lang, `Gói ${from || to} hết hạn, về Free`, `${from || to} ended, back on Free`);
    case 'mismatch_resolved': return t(lang, 'Prova đã xử lý khoản thanh toán lệch', 'Prova resolved a mismatched payment');
    default: return x.kind;
  }
}
