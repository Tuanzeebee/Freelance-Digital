'use client';
// Refunds waiting for an admin (ADR-004 P8): find the payer, transfer at the bank, record the
// transfer. Recording is final; this screen never moves money.
import React, { useState } from 'react';
import { CheckCircle2, Eye, RefreshCw } from 'lucide-react';

import { useUserNames } from '@/lib/adminQuery';
import { formatDayTime, formatVND, shortAddress } from '@/lib/format';
import {
  REF_MAX, REFUND_LIMIT, refundAmount, totalVND, useMarkRefunded, useRefundDestination, useRefundOrders, useRefunds,
  type Refund, type RefundStatus,
} from '@/lib/refunds';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, CopyValue, ErrorBox, Field, input, Segmented, t, type Lang } from '../marketplace/ui';
import { panel } from './BillingAdminParts';

const REASON: Record<string, [string, string]> = {
  dispute_buyer: ['Người mua thắng khiếu nại', 'The buyer won the dispute'],
  post_release_claim: ['Báo lỗi sau mua được chấp nhận', 'Problem report after completion upheld'],
  clawback: ['Thu hồi sau khi hoàn tất', 'Clawed back after completion'],
  late_payment: ['Trả sau khi đơn hết hạn', 'Paid after the order expired'],
  duplicate_payment: ['Trả trùng', 'Paid twice'],
  amount_mismatch: ['Sai số tiền', 'Wrong amount'],
  wrong_sender: ['Sai ví gửi', 'Sent from the wrong wallet'],
  license_unavailable: ['Giấy phép đã hết suất', 'The license was sold out'],
  unmatched: ['Không khớp đơn nào', 'Matches no order'],
};
const reasonText = (lang: Lang, r: string) => REASON[r]?.[lang === 'VN' ? 0 : 1] ?? r;

export default function RefundQueueView({ lang, onOpenUser }: { lang: Lang; onOpenUser: (id: string) => void }) {
  const [status, setStatus] = useState<RefundStatus>('REQUESTED');
  const list = useRefunds(status);
  const waiting = status === 'REQUESTED';
  // The server answers oldest request first: right for a queue. The history shows the last recorded first.
  const rows = waiting ? list.data ?? [] : [...(list.data ?? [])].sort((a, b) => Date.parse(b.executed_at ?? b.created_at) - Date.parse(a.executed_at ?? a.created_at));
  const orders = useRefundOrders(rows);
  const names = useUserNames(Array.from(orders.values(), (o) => o.buyerId));
  const [open, setOpen] = useState<Refund | null>(null);
  const [done, setDone] = useState('');
  const real = rows.filter((r) => r.currency === 'VND'); // demo tokens are not counted as money
  const cut = list.data?.length === REFUND_LIMIT;

  return (
    <section aria-label={t(lang, 'Hoàn tiền', 'Refunds')} className="flex flex-col gap-4 text-left">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-text-primary">{t(lang, 'Hoàn tiền cho người mua', 'Refunds to buyers')}</h1>
          <p className="text-xs text-text-muted mt-1 max-w-[70ch]">
            {t(lang, 'Chuyển khoản tại ngân hàng trước, rồi ghi lại mã giao dịch ở đây. Trang này không chuyển tiền.',
              'Transfer the money at the bank first, then record the transaction ID here. This page does not move money.')}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => list.refetch()}>
          <RefreshCw className={`w-3.5 h-3.5 ${list.isFetching ? 'motion-safe:animate-spin' : ''}`} aria-hidden />{t(lang, 'Tải lại', 'Reload')}
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented id="refund-status" ariaLabel={t(lang, 'Trạng thái hoàn tiền', 'Refund status')} value={status}
          onChange={(v) => { setStatus(v); setDone(''); }}
          options={[{ value: 'REQUESTED', label: t(lang, 'Chờ hoàn', 'Waiting') }, { value: 'REFUNDED', label: t(lang, 'Đã hoàn', 'Refunded') }]} />
        {real.length > 0 && (
          <p className="text-[13px] text-text-muted tabular-nums">
            {cut ? t(lang, `${real.length} khoản cũ nhất, tổng`, `Oldest ${real.length} refunds, total`) : t(lang, `${real.length} khoản tiền thật, tổng`, `${real.length} real-money refunds, total`)} <span className="font-bold text-text-primary">{formatVND(totalVND(real))}</span>
          </p>
        )}
      </div>
      {done && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{done}</p>}

      <div className={`${panel} overflow-hidden`}>
        {list.isError && <div className="p-5"><ErrorBox lang={lang} error={list.error} onRetry={() => list.refetch()} /></div>}
        {list.isPending && <div className="p-5 space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-10 rounded-xl bg-bg-secondary motion-safe:animate-pulse" />)}</div>}
        {list.data?.length === 0 && (
          <div className="p-8 flex flex-col items-center gap-2 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-600" aria-hidden />
            <p className="text-sm font-bold text-text-primary">{waiting ? t(lang, 'Không có khoản nào chờ hoàn', 'No refunds waiting') : t(lang, 'Chưa hoàn khoản nào', 'Nothing refunded yet')}</p>
            <p className="text-xs text-text-muted">{t(lang, 'Danh sách tự tải lại mỗi phút.', 'The list reloads every minute.')}</p>
          </div>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-text-primary">
              <caption className="sr-only">{waiting ? t(lang, 'Khoản chờ hoàn, cũ nhất trước', 'Refunds waiting, oldest first') : t(lang, 'Khoản đã hoàn, mới nhất trước', 'Refunded, newest first')}</caption>
              <thead>
                <tr className="text-left text-xs text-text-muted">
                  <th scope="col" className="px-5 py-2.5 font-bold">{waiting ? t(lang, 'Chờ từ', 'Waiting since') : t(lang, 'Ghi nhận lúc', 'Recorded')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold text-right">{t(lang, 'Số tiền', 'Amount')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Lý do', 'Why')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Đơn', 'Order')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Người mua', 'Buyer')}</th>
                  <th scope="col" className="px-5 py-2.5 font-bold">{waiting ? <span className="sr-only">{t(lang, 'Thao tác', 'Actions')}</span> : t(lang, 'Mã giao dịch hoàn', 'Refund transaction')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-primary">
                {rows.map((r) => {
                  const o = r.order_id ? orders.get(r.order_id) : undefined;
                  return (
                    <tr key={r.refund_id}>
                      <td className="px-5 py-3 whitespace-nowrap text-text-muted tabular-nums">{formatDayTime(waiting ? r.created_at : r.executed_at ?? r.created_at)}</td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums whitespace-nowrap">{refundAmount(r)}</td>
                      <td className="px-3 py-3 min-w-[12rem]">{reasonText(lang, r.reason)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{r.order_id ? <CopyValue lang={lang} value={o?.code || r.order_id} display={o?.code || r.order_id.slice(0, 8)} /> : <span className="text-text-muted">{t(lang, 'Không có', 'None')}</span>}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {o?.buyerId
                          ? <button type="button" onClick={() => onOpenUser(o.buyerId)} className="font-semibold text-brand-cobalt hover:underline underline-offset-2 cursor-pointer">{names.get(o.buyerId) ?? o.buyerId.slice(0, 8)}</button>
                          : <span className="text-text-muted">{t(lang, 'Không rõ', 'Unknown')}</span>}
                      </td>
                      <td className={`px-5 py-3 ${waiting ? 'text-right' : ''}`}>
                        {waiting
                          ? <Button size="sm" onClick={() => { setDone(''); setOpen(r); }}>{t(lang, 'Xử lý', 'Process')}</Button>
                          : <CopyValue lang={lang} value={r.executed_ref} display={r.executed_ref.startsWith('0x') ? shortAddress(r.executed_ref) : undefined} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {/* ponytail: one page of 200; page on the server once a status outgrows it. */}
        {cut && (
          <p className="px-5 py-3 border-t border-border-primary text-xs text-text-muted">{t(lang, `Chỉ hiện ${REFUND_LIMIT} khoản cũ nhất, có thể còn khoản mới hơn.`, `Only the oldest ${REFUND_LIMIT} are shown; there may be newer ones.`)}</p>
        )}
      </div>

      {open && (
        <RefundDialog lang={lang} refund={open} orderCode={open.order_id ? orders.get(open.order_id)?.code : undefined} onClose={() => setOpen(null)}
          onDone={() => { setOpen(null); setDone(t(lang, `Đã ghi nhận hoàn ${refundAmount(open)}.`, `Recorded a refund of ${refundAmount(open)}.`)); }} />
      )}
    </section>
  );
}

function RefundDialog({ lang, refund: r, orderCode, onClose, onDone }: {
  lang: Lang; refund: Refund; orderCode?: string; onClose: () => void; onDone: () => void;
}) {
  const dest = useRefundDestination();
  const mark = useMarkRefunded();
  const [ref, setRef] = useState('');
  const [sent, setSent] = useState(false);
  const d = dest.data;
  const wallet = r.payment_rail === 'ONCHAIN_WALLET';
  const amount = refundAmount(r);

  return (
    <Dialog title={t(lang, `Hoàn ${amount}`, `Refund ${amount}`)} onClose={onClose} size="wide"
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Đóng', 'Close')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={!sent || !ref.trim() || mark.isPending}
          onClick={() => mark.mutate({ id: r.refund_id, ref: ref.trim() }, { onSuccess: onDone })}>
          {t(lang, 'Ghi nhận đã hoàn', 'Record refund')}
        </button>
      </>}>
      <p className="text-sm text-text-muted">
        {reasonText(lang, r.reason)}{orderCode && <>, {t(lang, 'đơn', 'order')} <span className="font-mono text-text-primary">{orderCode}</span></>}.
        {wallet && ` ${t(lang, 'Token testnet, không phải tiền thật. Đơn qua hợp đồng ProvaEscrow được hệ thống tự hoàn, đừng gửi tay.',
          'Testnet tokens, not real money. Orders on the ProvaEscrow contract are refunded by the system; do not send them by hand.')}`}
      </p>

      <div className="rounded-xl bg-bg-secondary p-4 space-y-3 text-[13px]">
        <h3 className="font-bold text-text-primary">{t(lang, 'Nơi nhận tiền', 'Where to send it')}</h3>
        {!d && (
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" loading={dest.isPending} onClick={() => dest.mutate(r.refund_id)}><Eye className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Xem người đã trả', 'Show the payer')}</Button>
            <span className="text-xs text-text-muted">{t(lang, 'Mỗi lần xem được ghi vào nhật ký.', 'Every view is logged.')}</span>
          </div>
        )}
        {dest.isError && <ErrorBox lang={lang} error={dest.error} />}
        {d && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 items-baseline">
            {wallet ? <Line k={t(lang, 'Ví đã trả', 'Paying wallet')} v={d.payer_wallet} lang={lang} /> : <>
              <Line k={t(lang, 'Số tài khoản', 'Account number')} v={d.payer_account} lang={lang} />
              <Line k={t(lang, 'Chủ tài khoản', 'Account holder')} v={d.payer_name} lang={lang} />
            </>}
            <Line k={t(lang, 'Giao dịch gốc', 'Original transaction')} v={d.source_txn} lang={lang} />
          </dl>
        )}
        {d && !wallet && !d.payer_account && (
          <p className="text-amber-800 dark:text-amber-300">
            {t(lang, 'Cổng thanh toán không gửi số tài khoản người trả. Tìm giao dịch gốc theo mã ở trên trong SePay hoặc sao kê ngân hàng, rồi hoàn về đúng tài khoản đó. Không dùng số tài khoản người mua nhắn cho bạn.',
              'The payment gateway did not send the payer\'s account. Look up the original transaction above in SePay or the bank statement and refund that same account. Do not use an account number the buyer messages you.')}
          </p>
        )}
      </div>

      <Field label={wallet ? t(lang, 'Tx hash hoàn tiền', 'Refund tx hash') : t(lang, 'Mã giao dịch hoàn tiền', 'Refund transaction ID')}
        hint={t(lang, 'Lấy từ biên lai sau khi đã chuyển.', 'From the receipt, after the transfer.')}>
        <input className={`${input} font-mono`} value={ref} maxLength={REF_MAX} autoComplete="off" onChange={(e) => setRef(e.target.value)} />
      </Field>
      <label className="flex items-start gap-2.5 text-[13px] text-text-primary cursor-pointer">
        <input type="checkbox" checked={sent} onChange={(e) => setSent(e.target.checked)} className="mt-0.5 w-4 h-4 accent-brand-cobalt" />
        <span>
          {t(lang, `Tôi đã chuyển đủ ${amount}. Ghi nhận xong không sửa được.`, `I have sent the full ${amount}. This cannot be changed once recorded.`)}
          {r.reason === 'dispute_buyer' && ` ${t(lang, 'Người mua sẽ mất quyền tải tài sản.', 'The buyer loses the right to download the asset.')}`}
        </span>
      </label>
      {mark.isError && <ErrorBox lang={lang} error={mark.error} />}
    </Dialog>
  );
}

function Line({ lang, k, v }: { lang: Lang; k: string; v: string }) {
  return (
    <>
      <dt className="text-text-muted">{k}</dt>
      <dd>{v ? <CopyValue lang={lang} value={v} /> : <span className="font-semibold text-text-primary">{t(lang, 'Không có', 'Not provided')}</span>}</dd>
    </>
  );
}
