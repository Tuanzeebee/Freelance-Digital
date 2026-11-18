'use client';

// "Confirm completion" pays the seller and cannot be undone, so the button only opens a check:
// the buyer reads what changes, ticks a box and waits three seconds (ADR-053 D10).
// The wait is a pause to read, not a rule: the server still accepts POST /orders/:id/confirm at once.
import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, MessageSquare } from 'lucide-react';

import { useOrderMutations, type Order } from '@/lib/orders';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';
import { Button, ErrorBox, Lang, t } from './ui';

const WAIT_SECONDS = 3;

function CheckDialog({ lang, order, returnFocusTo, onClose }: {
  lang: Lang; order: Order; returnFocusTo: HTMLElement; onClose: () => void;
}) {
  const { confirm } = useOrderMutations();
  const chat = useOpenChatAbout();
  const [left, setLeft] = useState(WAIT_SECONDS);
  const [checked, setChecked] = useState(false);
  const checkId = useId();
  const backRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Dialog focuses its first button, here the chat link at the end of the text, which would scroll
  // the red note away on a small screen. This action pays the seller, so start on the safe button.
  useEffect(() => {
    backRef.current?.focus();
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, []);

  const days = order.post_release_claim_days;
  const within = days ? t(lang, `${days} ngày`, `${days} days`) : t(lang, 'thời hạn quy định', 'the allowed period');
  const close = () => { if (!confirm.isPending) onClose(); };
  const label = t(lang, 'Xác nhận hoàn tất', 'Confirm completion');
  const claims = order.post_release_claims || order.payment_rail === 'FIAT_QR';

  return (
    <Dialog
      title={t(lang, 'Bạn đã kiểm tra sản phẩm chưa?', 'Have you checked the product?')}
      onClose={close}
      returnFocusTo={returnFocusTo}
      actions={<>
        <button ref={backRef} type="button" className={`${DIALOG_BTN.cancel} whitespace-nowrap`} onClick={close}>{t(lang, 'Quay lại', 'Go back')}</button>
        <button type="button" className={`${DIALOG_BTN.primary} whitespace-nowrap tabular-nums`} disabled={left > 0 || !checked || confirm.isPending}
          onClick={() => confirm.mutate(order.order_id, { onSuccess: onClose })}>
          {confirm.isPending ? t(lang, 'Đang xác nhận…', 'Confirming…') : left > 0 ? `${t(lang, 'Xác nhận', 'Confirm')} (${left}s)` : label}
        </button>
      </>}
    >
      <div ref={bodyRef} className="max-h-[55dvh] overflow-y-auto -mx-1 px-1 py-0.5 space-y-3 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
        <p>{t(lang, 'Hãy mở thử tệp tải xuống, mã nguồn, tài liệu và xem lại quyền sử dụng trước khi xác nhận.',
          'Open the downloaded files, source code and documents, and review your usage rights before you confirm.')}</p>
        <div role="note" className="flex items-start gap-2 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 font-medium dark:border-rose-500/20 dark:bg-rose-500/[0.07] dark:text-rose-300">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={2} aria-hidden />
          {!claims ? (
            <p>{t(lang, 'Đơn trả bằng ví không báo lỗi được sau khi xác nhận.', 'With a wallet order, you cannot report a problem after confirming.')}</p>
          ) : lang === 'VN' ? (
            <p>Phát sinh lỗi sau khi xác nhận? Bạn báo được ngay, bất cứ lúc nào trong {within}: vào <strong>Đơn hàng của tôi</strong>, bấm <strong>Chi tiết và báo vấn đề</strong> ở đơn này, rồi bấm <strong>Báo lỗi sau mua</strong>.</p>
          ) : (
            <p>Found a problem after confirming? You can report it right away, any time within {within}: go to <strong>My orders</strong>, press <strong>Details and report a problem</strong> on this order, then press <strong>Report a problem after purchase</strong>.</p>
          )}
        </div>
        <ul className="list-disc pl-4 space-y-1.5">
          <li>{t(lang, 'Tiền sẽ chuyển cho người bán và đơn được đánh dấu hoàn tất.', 'The money goes to the seller and the order is marked complete.')}</li>
          {claims && (
            <li>{t(lang, 'Khi báo lỗi sau xác nhận, số tiền hoàn tối đa chỉ còn phần Prova đang giữ lại của đơn, không phải toàn bộ đơn.',
              'If you report after confirming, the most you can get back is only what Prova still holds from this order, not the full price.')}</li>
          )}
        </ul>
        <p>{t(lang, 'Đang có vấn đề thì đừng xác nhận. Hãy nhắn người bán; nếu họ không trả lời hoặc không xử lý, chụp lại đoạn tin nhắn và đính kèm khi Báo vấn đề.',
          'Have a problem now? Do not confirm. Message the seller; if they do not reply or fix it, take a screenshot of the conversation and attach it when you report the problem.')}</p>
        <button type="button" disabled={chat.opening} onClick={() => void chat.open({ kind: 'order', id: order.order_id })}
          className="-ml-1 inline-flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-[13px] font-semibold text-brand-cobalt cursor-pointer hover:underline underline-offset-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt">
          <MessageSquare className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />{t(lang, 'Nhắn người bán', 'Message the seller')}
        </button>
        {chat.failed && <p role="alert" className="text-[12px] text-rose-600">{t(lang, 'Không mở được cuộc trò chuyện. Vui lòng thử lại.', 'Could not open the chat. Please try again.')}</p>}
      </div>
      <label htmlFor={checkId} className="flex items-start gap-2.5 text-[13px] font-semibold text-slate-900 dark:text-white cursor-pointer">
        <input id={checkId} type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)}
          className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-brand-cobalt)]" />
        {t(lang, 'Tôi đã kiểm tra sản phẩm và đồng ý xác nhận hoàn tất.', 'I have checked the product and agree to confirm completion.')}
      </label>
      {!!confirm.error && <ErrorBox lang={lang} error={confirm.error} />}
    </Dialog>
  );
}

/** The confirm button of a buyer's order, with the check it opens. */
export default function ConfirmCompletion({ lang, order, size, className }: {
  lang: Lang; order: Order; size?: 'sm' | 'md'; className?: string;
}) {
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button size={size} className={className} onClick={(e) => setOpener(e.currentTarget)}>
        <CheckCircle2 className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} strokeWidth={2} aria-hidden />
        {t(lang, 'Xác nhận hoàn tất', 'Confirm completion')}
      </Button>
      {opener && <CheckDialog lang={lang} order={order} returnFocusTo={opener} onClose={() => setOpener(null)} />}
    </>
  );
}
