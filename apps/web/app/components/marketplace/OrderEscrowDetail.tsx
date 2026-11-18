'use client';

// One order's escrow, as the buyer or the seller sees it: where the money is,
// the deadline on the business clock, the hash-chained history and the actions
// the current status allows (P9, 01_DESIGN §3). ADR-053: the one place where a
// buyer reports a problem, before completion (dispute) and after it (claim).
import React, { useEffect, useState } from 'react';
import { CircleDot, ExternalLink, Gavel, LifeBuoy, ShieldCheck } from 'lucide-react';

import { useMyCases, secondsLeft, uploadAfterOpen, type UploadStatus } from '@/lib/cases';
import { formatAVAX, formatDate, formatDayTime, formatVND } from '@/lib/format';
import { formatOffset } from '@/lib/escrowAdmin';
import { requestOpen } from '@/lib/nav';
import { historyStep, moneyLine } from '@/lib/orderHistory';
import { orderStep, useOrder, useOrderMutations, useOrderTimeline, type Order } from '@/lib/orders';
import { Button, ErrorBox, Lang, Shimmer, t } from './ui';
import ConfirmCompletion from './ConfirmCompletion';
import DisputeForm, { type DisputeDraft } from './DisputeForm';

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

const CLAIM_STATE: Record<NonNullable<NonNullable<Order['post_release']>['claim']>['status'], [string, string]> = {
  OPEN: ['Yêu cầu báo lỗi sau mua đang được xử lý.', 'Your post-purchase report is being handled.'],
  UPHELD: ['Được chấp nhận: hoàn {amount}.', 'Upheld: {amount} refunded.'],
  REJECTED: ['Yêu cầu báo lỗi sau mua không được chấp nhận.', 'Your post-purchase report was not upheld.'],
  WITHDRAWN: ['Bạn đã rút yêu cầu báo lỗi sau mua.', 'You withdrew your post-purchase report.'],
};

/** After completion (ADR-053): what the buyer may still claim, the claim's state, or where to go once the period is over. */
function AfterPurchase({ lang, order, fetchedAt, open, onOpen, children }: {
  lang: Lang; order: Order; fetchedAt: number; open: boolean; onOpen: () => void; children: React.ReactNode;
}) {
  const pr = order.post_release!;
  const money = (a: string) => (order.currency === 'VND' ? formatVND(Number(a)) : formatAVAX(a, 6));
  const left = secondsLeft(pr.deadline, order.now, fetchedAt);
  const days = left === null ? 0 : Math.max(0, Math.ceil(left / 86400));
  return (
    <section aria-label={t(lang, 'Quyền lợi sau mua', 'After-purchase protection')} className="p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121824] space-y-2.5">
      <h4 className="flex items-center gap-2 text-[13px] font-bold text-[#0A2540] dark:text-white">
        <LifeBuoy className="w-4 h-4 text-brand-cobalt" aria-hidden />{t(lang, 'Quyền lợi sau mua', 'After-purchase protection')}
      </h4>
      {pr.claim ? (
        <p className="text-[12px] text-slate-600 dark:text-slate-300">
          {(lang === 'VN' ? CLAIM_STATE[pr.claim.status][0] : CLAIM_STATE[pr.claim.status][1]).replace('{amount}', money(pr.claim.approved_amount ?? '0'))}
        </p>
      ) : pr.available ? (
        open ? children : (
          <>
            <p className="text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
              {t(lang,
                `Nếu khi dùng mới phát hiện lỗi, thiếu nội dung hoặc sai mô tả, bạn vẫn báo được tới ${formatDate(pr.deadline, lang)} (còn ${days} ngày), hoàn tối đa ${money(pr.max_amount)}.`,
                `If you find a bug, missing content or a mismatch while using it, you can still report it until ${formatDate(pr.deadline, lang)} (${days} days left), for up to ${money(pr.max_amount)} back.`)}
            </p>
            <Button size="sm" variant="secondary" onClick={onOpen}><Gavel className="w-3.5 h-3.5" />{t(lang, 'Báo lỗi sau mua', 'Report a problem after purchase')}</Button>
          </>
        )
      ) : (
        <>
          <p className="text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
            {pr.blocked === 'RAIL'
              ? t(lang, 'Đơn này không có khoản giữ lại để hoàn nên không báo lỗi sau mua được. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm ở trang tài sản.',
                'This order has no held amount to refund, so a problem cannot be reported after purchase. If the asset contains malware or infringes copyright, use Report a violation on the asset page.')
              : pr.blocked === 'NO_HOLDBACK'
                ? t(lang, 'Đơn này không còn khoản giữ lại nào để hoàn. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm ở trang tài sản.',
                  'Nothing is held back on this order any more. If the asset contains malware or infringes copyright, use Report a violation on the asset page.')
                : t(lang, 'Đã hết thời hạn báo lỗi. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm ở trang tài sản.',
                  'The period to report a problem has ended. If the asset contains malware or infringes copyright, use Report a violation on the asset page.')}
          </p>
          <Button size="sm" variant="ghost" onClick={() => requestOpen({ tab: 'asset-details', assetId: order.asset_id })}>
            {t(lang, 'Mở trang tài sản', 'Open the asset page')}
          </Button>
        </>
      )}
    </section>
  );
}

export default function OrderEscrowDetail({ lang, orderId, role, onOpenCase }: {
  lang: Lang; orderId: string; role: 'buyer' | 'seller'; onOpenCase?: (caseNo: string) => void;
}) {
  const q = useOrder(orderId);
  const tl = useOrderTimeline(orderId);
  const cases = useMyCases(orderId, q.data?.status === 'DISPUTED');
  const { dispute, claim } = useOrderMutations();
  const [disputing, setDisputing] = useState(false);
  const [progress, setProgress] = useState<Record<number, UploadStatus>>({});
  const [uploading, setUploading] = useState(false);
  const [missed, setMissed] = useState(false);

  // After the report is in: wait for its case, upload the evidence, then open the case.
  const afterReport = async (kind: 'order_dispute' | 'post_release', files: File[]) => {
    setUploading(true);
    setMissed(false);
    const res = files.length
      ? await uploadAfterOpen(orderId, kind, files, (i, s) => setProgress((p) => ({ ...p, [i]: s })))
      : await uploadAfterOpen(orderId, kind, [], () => {});
    setUploading(false);
    void cases.refetch();
    if (res.failed > 0 || !res.caseNo) {
      setMissed(files.length > 0);
      if (!files.length && res.caseNo) onOpenCase?.(res.caseNo);
      return;
    }
    setDisputing(false);
    onOpenCase?.(res.caseNo);
  };
  const send = (d: DisputeDraft) => {
    setProgress({});
    const files = d.files;
    if (d.requestedAmount) {
      claim.mutate({ id: orderId, category: d.category, reason: d.reason, requestedAmount: d.requestedAmount },
        { onSuccess: () => void afterReport('post_release', files) });
    } else {
      dispute.mutate({ id: orderId, category: d.category, reason: d.reason }, { onSuccess: () => void afterReport('order_dispute', files) });
    }
  };

  if (q.isPending) return <div className="p-5 space-y-2"><Shimmer className="h-10" /><Shimmer className="h-24" /></div>;
  if (q.error) return <div className="p-5"><ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>;
  const o = q.data;
  const step = orderStep(o.status);
  const done = o.status === 'COMPLETED' || o.status === 'REFUNDED';
  const caseNo = cases.data?.[0]?.case_no;
  const money = (cur: string, amount: string) => (cur === 'VND' ? formatVND(Number(amount)) : `${formatAVAX(amount, 6)} (demo)`);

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
            <>
              <div className="flex flex-wrap gap-2">
                <ConfirmCompletion lang={lang} order={o} size="sm" />
                <Button size="sm" variant="secondary" onClick={() => setDisputing(true)}><Gavel className="w-3.5 h-3.5" />{t(lang, 'Báo vấn đề', 'Report a problem')}</Button>
              </div>
              {!!o.post_release_claim_days && (o.post_release_claims || o.payment_rail === 'FIAT_QR') && (
                <p className="text-[12px] text-slate-500">
                  {t(lang, `Xác nhận hoàn tất sẽ chuyển tiền cho người bán. Nếu sau đó mới phát hiện lỗi, bạn báo được ngay, bất cứ lúc nào trong ${o.post_release_claim_days} ngày.`,
                    `Confirming pays the seller. If you find a problem later, you can report it right away, any time within ${o.post_release_claim_days} days.`)}
                </p>
              )}
            </>
          ) : (
            <DisputeForm lang={lang} size="sm" pending={dispute.isPending || uploading} progress={progress}
              onCancel={() => setDisputing(false)} onSubmit={send} />
          )}
          {dispute.error && <ErrorBox lang={lang} error={dispute.error} />}
        </div>
      )}
      {role === 'buyer' && o.status === 'COMPLETED' && o.post_release && (
        <AfterPurchase lang={lang} order={o} fetchedAt={q.dataUpdatedAt} open={disputing} onOpen={() => setDisputing(true)}>
          <DisputeForm lang={lang} size="sm" pending={claim.isPending || uploading} progress={progress}
            claim={{ maxAmount: o.post_release.max_amount, currency: o.currency }} onCancel={() => setDisputing(false)} onSubmit={send} />
          {claim.error && <ErrorBox lang={lang} error={claim.error} />}
        </AfterPurchase>
      )}
      {missed && (
        <p role="status" className="p-3 rounded-xl border border-amber-500/20 bg-amber-500/10 text-[12px] text-amber-900 dark:text-amber-200">
          {t(lang, 'Khiếu nại đã gửi; một số bằng chứng chưa tải lên được, hãy nộp lại ở mục Bằng chứng của vụ.',
            'Your report was sent; some evidence could not be uploaded. Add it again under Evidence on the case.')}
        </p>
      )}
      {caseNo && (
        <button type="button" onClick={() => onOpenCase?.(caseNo)} className="w-full flex items-center justify-between gap-2 p-3 rounded-xl border border-amber-500/25 bg-amber-500/10 text-[13px] font-semibold text-amber-800 dark:text-amber-300 cursor-pointer hover:brightness-105">
          <span className="inline-flex items-center gap-2"><Gavel className="w-4 h-4" aria-hidden />{t(lang, 'Tranh chấp', 'Dispute')} <span className="font-mono">{caseNo}</span></span>
          <span>{t(lang, 'Mở', 'Open')}</span>
        </button>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label={t(lang, 'Lịch sử đơn', 'Order history')} className="space-y-2">
          <h4 className="text-[12px] font-bold text-slate-500">{t(lang, 'Lịch sử đơn hàng', 'Order history')}</h4>
          {tl.isPending ? <Shimmer className="h-20" /> : tl.error ? <ErrorBox lang={lang} error={tl.error} onRetry={() => tl.refetch()} /> : (
            <ol className="relative border-l border-slate-200 dark:border-white/10 ml-1.5 space-y-2.5">
              {(tl.data?.events ?? []).map((e) => {
                const step = historyStep(lang, e, role);
                return step && (
                  <li key={e.seq} className="pl-4 relative text-[12px]">
                    <CircleDot aria-hidden className="absolute -left-[7px] top-0.5 w-3.5 h-3.5 bg-white dark:bg-[#0F1522] text-slate-300" />
                    <p className="font-semibold text-[#0A2540] dark:text-white">{step}</p>
                    <p className="text-slate-500">{formatDayTime(e.at)}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <section aria-label={t(lang, 'Chi tiết tiền', 'Payment details')} className="space-y-2">
          <h4 className="text-[12px] font-bold text-slate-500">{t(lang, 'Chi tiết tiền', 'Payment details')}</h4>
          {(tl.data?.money ?? []).length === 0 ? <p className="text-[12px] text-slate-500">{t(lang, 'Chưa có khoản nào.', 'Nothing yet.')}</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {tl.data!.money!.map((m, i) => {
                const line = moneyLine(lang, m, role);
                return (
                  <li key={i} className="py-1.5 flex items-baseline justify-between gap-3 text-[12px]">
                    <span className="min-w-0">
                      <span className="block font-semibold text-[#0A2540] dark:text-white">{line.title}</span>
                      <span className="block text-slate-500">{line.state}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-[#0A2540] dark:text-white">{money(m.currency, m.amount)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <a href={`/verify?order=${o.order_id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 pt-1 text-[12px] font-semibold text-brand-cobalt hover:underline">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Xem bằng chứng đơn hàng', 'View order proof')}<ExternalLink className="w-3 h-3" aria-hidden />
          </a>
        </section>
      </div>
    </div>
  );
}
