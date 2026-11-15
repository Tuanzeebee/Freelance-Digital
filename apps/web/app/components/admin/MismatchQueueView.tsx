'use client';
// VietQR money billing could not apply (ADR-048 §5): the admin refunds or applies it at the bank,
// then records what they did here. Billing never moves money from this screen.
import React, { useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';

import { useUserNames } from '@/lib/adminQuery';
import { formatDayTime, formatVND } from '@/lib/format';
import { useMismatches, useResolveMismatch, type Mismatch } from '@/lib/billingAdmin';
import { ApiError } from '@/lib/api';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, CopyValue, ErrorBox, t, type Lang } from '../marketplace/ui';
import { ActionError, panel, ReasonField, reasonOk } from './BillingAdminParts';

const WHY: Record<string, [string, string]> = {
  'no invoice for payment code': ['Mã chuyển khoản không khớp hoá đơn nào', 'The transfer code matches no invoice'],
  'amount differs from the invoice': ['Số tiền khác hoá đơn', 'The amount differs from the invoice'],
  'purchase no longer matches the plan': ['Gói đã đổi, hoá đơn không còn áp dụng', 'The plan changed; the invoice no longer applies'],
  'invoice is void': ['Hoá đơn đã bị thay bằng hoá đơn mới', 'The invoice was replaced by a newer one'],
  'invoice is paid': ['Hoá đơn đã được trả trước đó', 'The invoice was already paid'],
};
const why = (lang: Lang, note: string) => WHY[note]?.[lang === 'VN' ? 0 : 1] ?? note;

export default function MismatchQueueView({ lang, onOpenUser }: { lang: Lang; onOpenUser: (id: string) => void }) {
  const list = useMismatches();
  const names = useUserNames((list.data ?? []).flatMap((m) => (m.account_id ? [m.account_id] : [])));
  const [open, setOpen] = useState<Mismatch | null>(null);
  const [done, setDone] = useState('');

  return (
    <section aria-label={t(lang, 'Đối soát', 'Reconciliation')} className="flex flex-col gap-4 text-left">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-text-primary">{t(lang, 'Đối soát tiền gói', 'Plan payment reconciliation')}</h1>
          <p className="text-xs text-text-muted mt-1 max-w-[70ch]">
            {t(lang, 'Tiền VietQR đã vào tài khoản nhưng không kích hoạt được gói. Hoàn tiền hoặc xử lý tại ngân hàng trước, rồi ghi lại cách đã xử lý. Gói của người dùng không đổi.',
              'VietQR money that arrived but could not activate a plan. Refund or settle it at the bank first, then record what you did. The person\'s plan does not change.')}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => list.refetch()}>
          <RefreshCw className={`w-3.5 h-3.5 ${list.isFetching ? 'motion-safe:animate-spin' : ''}`} aria-hidden />{t(lang, 'Tải lại', 'Reload')}
        </Button>
      </div>
      {done && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{done}</p>}

      <div className={`${panel} overflow-hidden`}>
        {list.isError && <div className="p-5"><ErrorBox lang={lang} error={list.error} onRetry={() => list.refetch()} /></div>}
        {list.isPending && <div className="p-5 space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-10 rounded-xl bg-bg-secondary motion-safe:animate-pulse" />)}</div>}
        {list.data?.length === 0 && (
          <div className="p-8 flex flex-col items-center gap-2 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-600" aria-hidden />
            <p className="text-sm font-bold text-text-primary">{t(lang, 'Không có khoản nào chờ đối soát', 'Nothing waiting for reconciliation')}</p>
            <p className="text-xs text-text-muted">{t(lang, 'Danh sách tự tải lại mỗi phút.', 'The list reloads every minute.')}</p>
          </div>
        )}
        {!!list.data?.length && (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-text-primary">
              <caption className="sr-only">{t(lang, 'Khoản tiền chờ đối soát, cũ nhất trước', 'Payments waiting, oldest first')}</caption>
              <thead>
                <tr className="text-left text-xs text-text-muted">
                  <th scope="col" className="px-5 py-2.5 font-bold">{t(lang, 'Nhận lúc', 'Received')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold text-right">{t(lang, 'Số tiền', 'Amount')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Lý do', 'Why')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Người trả', 'Payer')}</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Mã giao dịch', 'Transaction')}</th>
                  <th scope="col" className="px-5 py-2.5"><span className="sr-only">{t(lang, 'Thao tác', 'Actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-primary">
                {list.data.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3 whitespace-nowrap text-text-muted tabular-nums">{formatDayTime(m.created_at)}</td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums whitespace-nowrap">{m.amount_vnd != null ? formatVND(m.amount_vnd) : '—'}</td>
                    <td className="px-3 py-3 min-w-[14rem]">{why(lang, m.note)}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {m.account_id
                        ? <button type="button" onClick={() => onOpenUser(m.account_id!)} className="font-semibold text-brand-cobalt hover:underline underline-offset-2 cursor-pointer">{names.get(m.account_id) ?? m.account_id.slice(0, 8)}</button>
                        : <span className="text-text-muted">{t(lang, 'Không rõ', 'Unknown')}</span>}
                    </td>
                    <td className="px-3 py-3"><CopyValue lang={lang} value={m.provider_txn_id} /></td>
                    <td className="px-5 py-3 text-right"><Button size="sm" onClick={() => setOpen(m)}>{t(lang, 'Đã xử lý', 'Resolve')}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && <ResolveDialog lang={lang} m={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setDone(t(lang, 'Đã ghi nhận khoản đối soát.', 'Payment recorded as resolved.')); }} />}
    </section>
  );
}

function ResolveDialog({ lang, m, onClose, onDone }: { lang: Lang; m: Mismatch; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  const resolve = useResolveMismatch();
  const submit = () => resolve.mutate({ id: m.id, note: note.trim() }, {
    onSuccess: onDone,
    onError: (e) => { if (e instanceof ApiError && e.status === 409) setTimeout(onClose, 2500); },
  });
  return (
    <Dialog title={t(lang, 'Ghi nhận đã xử lý?', 'Record as resolved?')} onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={!reasonOk(note) || resolve.isPending} onClick={submit}>{t(lang, 'Ghi nhận', 'Record')}</button>
      </>}>
      <p className="text-sm text-text-muted">
        {m.amount_vnd != null && <span className="font-bold text-text-primary">{formatVND(m.amount_vnd)}</span>}{' '}
        {t(lang, 'Ghi lại cách đã xử lý tại ngân hàng (vd. đã hoàn về STK người chuyển ngày …). Không thao tác nào ở đây chuyển tiền.',
          'Write down how it was settled at the bank (e.g. refunded to the sender on …). Nothing here moves money.')}
      </p>
      <ReasonField lang={lang} value={note} onChange={setNote} hint={t(lang, 'Ghi vào lịch sử thanh toán.', 'Saved to the payment history.')} />
      <ActionError lang={lang} error={resolve.error} />
    </Dialog>
  );
}
