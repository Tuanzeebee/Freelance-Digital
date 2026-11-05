'use client';

// One order's escrow, as the buyer or the seller sees it: where the money is,
// the deadline on the business clock, the hash-chained history and the actions
// the current status allows (P9, 01_DESIGN §3).
import React, { useEffect, useState } from 'react';
import { Check, CircleDot, ExternalLink, Gavel, ShieldCheck } from 'lucide-react';

import { useMyCases, secondsLeft } from '@/lib/cases';
import { formatAVAX, formatDayTime, formatVND, shortAddress } from '@/lib/format';
import { formatOffset } from '@/lib/escrowAdmin';
import { orderStep, useOrder, useOrderMutations, useOrderTimeline, type Order } from '@/lib/orders';
import { Button, ErrorBox, Lang, Shimmer, t } from './ui';

const STEPS = (lang: Lang) => [t(lang, 'Thanh toán', 'Payment'), t(lang, 'Đang bảo chứng', 'In escrow'), t(lang, 'Kết thúc', 'Settled')];

function useTick(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** The deadline that matters in this status, counted from the server's business clock. */
function Deadline({ lang, order, fetchedAt }: { lang: Lang; order: Order; fetchedAt: number }) {
  const now = useTick();
  const [label, iso] = order.status === 'AWAITING_PAYMENT'
    ? [t(lang, 'Hạn thanh toán', 'Pay before'), order.payment_expires_at]
    : order.status === 'CLAIM_WINDOW'
      ? [t(lang, 'Hết hạn khiếu nại', 'Claim window ends'), order.claim_window_ends_at ?? undefined]
      : [null, undefined];
  const s = secondsLeft(iso ?? undefined, order.now, fetchedAt, now);
  if (!label || s === null) return null;
  return (
    <div className="flex items-baseline justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03]">
      <span className="text-[12px] font-semibold text-slate-500">{label} · {formatDayTime(iso!)}</span>
      <span className={`text-[13px] font-bold tabular-nums ${s <= 0 ? 'text-rose-600' : 'text-[#0A2540] dark:text-white'}`}>
        {s <= 0 ? t(lang, 'đã hết hạn', 'expired') : t(lang, `còn ${formatOffset(lang, s, 2)}`, `${formatOffset(lang, s, 2)} left`)}
      </span>
    </div>
  );
}

export default function OrderEscrowDetail({ lang, orderId, role, onOpenCase }: {
  lang: Lang; orderId: string; role: 'buyer' | 'seller'; onOpenCase?: (caseNo: string) => void;
}) {
  const q = useOrder(orderId);
  const tl = useOrderTimeline(orderId);
  const cases = useMyCases(orderId, q.data?.status === 'DISPUTED');
  const { confirm, dispute } = useOrderMutations();
  const [reason, setReason] = useState('');
  const [disputing, setDisputing] = useState(false);

  if (q.isPending) return <div className="p-5 space-y-2"><Shimmer className="h-10" /><Shimmer className="h-24" /></div>;
  if (q.error) return <div className="p-5"><ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>;
  const o = q.data;
  const step = orderStep(o.status);
  const done = o.status === 'COMPLETED' || o.status === 'REFUNDED';
  const caseNo = cases.data?.[0]?.case_no;
  const money = (cur: string, amount: string) => (cur === 'VND' ? formatVND(Number(amount)) : `${formatAVAX(amount)} AVAX (demo)`);

  return (
    <div className="px-5 pb-5 pt-2 space-y-4 bg-slate-50/40 dark:bg-white/[0.01]">
      <ol aria-label={t(lang, 'Tiến trình đơn', 'Order progress')} className="grid grid-cols-3 gap-2">
        {STEPS(lang).map((label, i) => {
          const reached = i < step || (i === step && (i < 2 || done));
          const current = i === step && !reached;
          return (
            <li key={label} aria-current={current ? 'step' : undefined} className="space-y-1.5">
              <span className={`block h-1 rounded-full ${reached ? 'bg-emerald-500' : current ? 'bg-brand-cobalt' : 'bg-slate-200 dark:bg-white/10'}`} />
              <span className={`text-[11px] font-semibold ${reached || current ? 'text-[#0A2540] dark:text-white' : 'text-slate-400'}`}>{label}</span>
            </li>
          );
        })}
      </ol>
      <Deadline lang={lang} order={o} fetchedAt={q.dataUpdatedAt} />

      {role === 'buyer' && o.status === 'CLAIM_WINDOW' && (
        <div className="space-y-2">
          {!disputing ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" loading={confirm.isPending} onClick={() => confirm.mutate(o.order_id)}><Check className="w-3.5 h-3.5" />{t(lang, 'Xác nhận đã nhận', 'Confirm receipt')}</Button>
              <Button size="sm" variant="secondary" onClick={() => setDisputing(true)}><Gavel className="w-3.5 h-3.5" />{t(lang, 'Khiếu nại', 'Open a dispute')}</Button>
            </div>
          ) : (
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); dispute.mutate({ id: o.order_id, reason: reason.trim() }, { onSuccess: () => setDisputing(false) }); }}>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">{t(lang, 'Vấn đề với gói đã nhận (tối thiểu 10 ký tự)', 'What is wrong with the bundle (at least 10 characters)')}</span>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={2000}
                  className="w-full px-3 py-2 text-sm rounded-xl bg-white dark:bg-[#0B111C] border border-slate-200 dark:border-white/[0.08] focus:outline-none focus:border-brand-cobalt" />
              </label>
              <div className="flex gap-2">
                <Button size="sm" type="submit" variant="danger" disabled={reason.trim().length < 10} loading={dispute.isPending}>{t(lang, 'Gửi khiếu nại', 'Send dispute')}</Button>
                <Button size="sm" type="button" variant="ghost" onClick={() => setDisputing(false)}>{t(lang, 'Huỷ', 'Cancel')}</Button>
              </div>
            </form>
          )}
          {(confirm.error || dispute.error) && <ErrorBox lang={lang} error={confirm.error ?? dispute.error} />}
        </div>
      )}
      {caseNo && (
        <button type="button" onClick={() => onOpenCase?.(caseNo)} className="w-full flex items-center justify-between gap-2 p-3 rounded-xl border border-amber-500/25 bg-amber-500/10 text-[13px] font-semibold text-amber-800 dark:text-amber-300 cursor-pointer hover:brightness-105">
          <span className="inline-flex items-center gap-2"><Gavel className="w-4 h-4" aria-hidden />{t(lang, 'Tranh chấp', 'Dispute')} <span className="font-mono">{caseNo}</span></span>
          <span>{t(lang, 'Mở', 'Open')}</span>
        </button>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label={t(lang, 'Lịch sử đơn', 'Order history')} className="space-y-2">
          <h4 className="text-[12px] font-bold text-slate-500">{t(lang, 'Lịch sử (hash chain)', 'History (hash chain)')}</h4>
          {tl.isPending ? <Shimmer className="h-20" /> : tl.error ? <ErrorBox lang={lang} error={tl.error} onRetry={() => tl.refetch()} /> : (
            <ol className="relative border-l border-slate-200 dark:border-white/10 ml-1.5 space-y-2.5">
              {(tl.data?.events ?? []).map((e) => (
                <li key={e.seq} className="pl-4 relative text-[12px]">
                  <CircleDot aria-hidden className={`absolute -left-[7px] top-0.5 w-3.5 h-3.5 bg-white dark:bg-[#0F1522] ${e.anchor_tx ? 'text-emerald-500' : 'text-slate-300'}`} />
                  <p className="font-semibold text-[#0A2540] dark:text-white">{e.from_status ? `${e.from_status} → ${e.to_status}` : e.to_status}</p>
                  <p className="text-slate-500">{e.actor} · {formatDayTime(e.at)} · {e.anchor_tx ? <span className="font-mono">{t(lang, 'neo', 'anchored')} {shortAddress(e.anchor_tx)}</span> : t(lang, 'chờ neo', 'not anchored yet')}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section aria-label={t(lang, 'Dòng tiền', 'Money')} className="space-y-2">
          <h4 className="text-[12px] font-bold text-slate-500">{t(lang, 'Dòng tiền', 'Money')}</h4>
          {(tl.data?.money ?? []).length === 0 ? <p className="text-[12px] text-slate-500">{t(lang, 'Chưa có khoản nào.', 'Nothing yet.')}</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {tl.data!.money!.map((m, i) => (
                <li key={i} className="py-1.5 flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="text-slate-600 dark:text-slate-300">{m.kind}{m.detail && ` · ${m.detail}`} · <span className="text-slate-400">{m.status}</span></span>
                  <span className="font-semibold tabular-nums text-[#0A2540] dark:text-white">{money(m.currency, m.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <a href={`/verify?order=${o.order_id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 pt-1 text-[12px] font-semibold text-brand-cobalt hover:underline">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Kiểm chứng trên chain', 'Verify on chain')}<ExternalLink className="w-3 h-3" aria-hidden />
          </a>
        </section>
      </div>
    </div>
  );
}
