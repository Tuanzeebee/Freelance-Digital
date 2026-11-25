'use client';
// Payment record of one milestone (ADR-062 G6-G9), inside its card on the deliveries tab. Prova moves no money:
// the client records that it paid the milestone in full, the freelancer confirms it (rights pass once the
// milestone is also accepted) or says it has not arrived; with no declaration the freelancer may record a
// receipt, with the same evidence and an explicit statement.
import React, { useId, useState } from 'react';
import { BadgeCheck, CircleAlert, Wallet } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import type { ContractView } from '../../../lib/contracts';
import type { MilestoneDelivery } from '../../../lib/deliveries';
import { formatDate, formatVND } from '../../../lib/format';
import { vnToday } from '../../../lib/jobs';
import {
  MAX_PAYMENT_REFERENCE,
  MAX_PAYMENT_TEXT,
  PAYMENT_METHODS,
  methodLabel,
  paymentLabel,
  rightsLabel,
  usePaymentMutations,
  validateContest,
  validatePayment,
  type MilestonePayment,
  type PaymentInput,
  type PaymentState,
} from '../../../lib/payments';
import { Dialog, DIALOG_BTN, FilterTabs } from '../project-ui';
import { PaymentImage, PaymentImagePicker, TransferBox } from './PayeePanel';

type Lang = 'VN' | 'EN';

const H4 = 'text-xs font-extrabold text-slate-900 dark:text-white';
const LABEL = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5';
const INPUT =
  'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500';
const ERR = 'text-[11px] font-bold text-red-600 dark:text-red-400';
const MUTED = 'text-[11px] text-text-muted';

const PAY_CHIP: Record<PaymentState, string> = {
  unpaid: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  declared: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  confirmed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  contested: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
};
const RIGHTS_CHIP = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200';

/** The newest declaration nobody answered yet, if any. */
function openDeclaration(ps: MilestonePayment[]): MilestonePayment | null {
  const answered = new Set(ps.filter((p) => p.declaration_id).map((p) => p.declaration_id));
  const last = [...ps].reverse().find((p) => p.kind === 'declared');
  return last && !answered.has(last.id) ? last : null;
}

export default function PaymentPanel({ lang, v, md }: { lang: Lang; v: ContractView; md: MilestoneDelivery }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const payment = md.payment ?? 'unpaid';
  const payments = md.payments ?? [];
  const open = openDeclaration(payments);
  const live = ['signed', 'completed', 'terminated'].includes(v.contract.status) && payment !== 'confirmed';
  const [form, setForm] = useState<'declare' | 'receipt' | 'contest' | null>(null);
  const [confirming, setConfirming] = useState<HTMLElement | null>(null);
  return (
    <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className={`${H4} mr-auto inline-flex items-center gap-1.5`}>
          <Wallet size={14} aria-hidden="true" />
          {t('Thanh toán', 'Payment')}
        </h4>
        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${PAY_CHIP[payment]}`}>{paymentLabel(payment, lang)}</span>
        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${RIGHTS_CHIP}`}>{rightsLabel(md.rights, lang)}</span>
      </div>
      <p className={MUTED}>
        {t(
          'Prova chỉ ghi nhận việc thanh toán giữa hai bên, không nhận hay giữ tiền. Quyền chỉ chuyển khi milestone đã được nghiệm thu và freelancer xác nhận đã nhận tiền.',
          'Prova only records the payment between the two parties; it never receives or holds money. Rights pass once the milestone is accepted and the freelancer confirms receiving the money.',
        )}
      </p>

      {live && v.my_role === 'client' && !open && (
        <TransferBox lang={lang} v={v} seq={md.seq} amountVnd={v.milestones?.find((m) => m.seq === md.seq)?.amount_vnd ?? 0} />
      )}

      {live && v.my_role === 'client' && (open ? (
        <p className={MUTED}>{t('Đang chờ freelancer xác nhận lần ghi nhận gần nhất.', 'Waiting for the freelancer to answer your latest record.')}</p>
      ) : form === 'declare' ? (
        <PaymentForm lang={lang} v={v} md={md} mode="declare" onDone={() => setForm(null)} />
      ) : (
        <button type="button" className={DIALOG_BTN.cancel} onClick={() => setForm('declare')}>
          {t('Ghi nhận đã thanh toán', 'Record a payment')}
        </button>
      ))}

      {live && v.my_role === 'freelancer' && open && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={DIALOG_BTN.primary} onClick={(e) => setConfirming(e.currentTarget)}>
              <BadgeCheck size={14} aria-hidden="true" className="inline mr-1" />
              {t('Đã nhận tiền', 'I received it')}
            </button>
            {form !== 'contest' && (
              <button type="button" className={DIALOG_BTN.cancel} onClick={() => setForm('contest')}>
                {t('Chưa nhận được', 'Not received')}
              </button>
            )}
          </div>
          {form === 'contest' && <ContestForm lang={lang} v={v} seq={md.seq} declarationId={open.id} onDone={() => setForm(null)} />}
        </div>
      )}

      {live && v.my_role === 'freelancer' && !open && (form === 'receipt' ? (
        <PaymentForm lang={lang} v={v} md={md} mode="receipt" onDone={() => setForm(null)} />
      ) : (
        <button type="button" className={DIALOG_BTN.cancel} onClick={() => setForm('receipt')}>
          {t('Ghi nhận đã nhận tiền', 'Record that I was paid')}
        </button>
      ))}

      {confirming && open && <ConfirmDialog lang={lang} v={v} md={md} declarationId={open.id} trigger={confirming} onClose={() => setConfirming(null)} />}

      {payments.length > 0 && (
        <ul className="space-y-2" aria-label={t('Lịch sử thanh toán', 'Payment history')}>
          {[...payments].reverse().map((p) => (
            <PaymentRow key={p.id} lang={lang} contractId={v.contract.id} p={p} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PaymentRow({ lang, contractId, p }: { lang: Lang; contractId: string; p: MilestonePayment }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const what = {
    declared: t('Client ghi nhận đã thanh toán', 'Client recorded a payment'),
    confirmed: p.declaration_id ? t('Freelancer xác nhận đã nhận', 'Freelancer confirmed receipt') : t('Freelancer ghi nhận đã nhận tiền', 'Freelancer recorded being paid'),
    contested: t('Freelancer báo chưa nhận được', 'Freelancer reported not received'),
  }[p.kind];
  return (
    <li className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
      <p className="font-bold text-slate-900 dark:text-white">
        {what} · {formatDate(p.at, lang)}
      </p>
      {(p.reference || p.proof_file_id) && (
        <p className="flex flex-wrap items-center gap-x-2">
          <span>{methodLabel(p.method, lang)}</span>
          {p.reference && <span className="font-mono">{p.reference}</span>}
          {p.paid_on && <span>{t('ngày', 'on')} {p.paid_on.split('-').reverse().join('/')}</span>}
          {p.amount_vnd ? <span className="font-semibold">{formatVND(p.amount_vnd)}</span> : null}
        </p>
      )}
      {p.proof_file_id && (
        <PaymentImage lang={lang} contractId={contractId} fileId={p.proof_file_id} alt={t('Ảnh chuyển khoản', 'Transfer screenshot')} className="w-28 h-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-white object-cover" />
      )}
      {p.note && <p className="whitespace-pre-wrap break-words">{p.note}</p>}
      {p.reason && <p className="whitespace-pre-wrap break-words">{p.reason}</p>}
    </li>
  );
}

/** The client's declaration, or the freelancer's receipt of a payment the client never declared: both carry
 *  the same evidence; the receipt also needs the freelancer to tick that the full amount arrived (rights pass
 *  on it once the milestone is accepted). */
function PaymentForm({ lang, v, md, mode, onDone }: { lang: Lang; v: ContractView; md: MilestoneDelivery; mode: 'declare' | 'receipt'; onDone: () => void }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const id = useId();
  const seq = md.seq;
  const { declare, receipt } = usePaymentMutations(v.contract.id);
  const mutation = mode === 'declare' ? declare : receipt;
  const [input, setInput] = useState<PaymentInput>({ method: 'bank_transfer', reference: '', paid_on: vnToday(new Date()), note: '', proof_file_id: null });
  const [evidence, setEvidence] = useState<'code' | 'image'>('code');
  const [proof, setProof] = useState<string | null>(null);
  const [stated, setStated] = useState(false);
  const [error, setError] = useState('');
  // the active tab decides the evidence: a code, or an uploaded screenshot standing for it
  const sent: PaymentInput = evidence === 'code' ? { ...input, proof_file_id: null } : { ...input, reference: '', proof_file_id: proof };
  const errors = validatePayment(sent, v.contract.signed_at, new Date(), lang);
  const touched = input.reference !== '';
  const set = (patch: Partial<PaymentInput>) => setInput({ ...input, ...patch });
  const accepted = md.state === 'accepted' || md.state === 'auto_accepted';
  const submit = async () => {
    setError('');
    try {
      await mutation.mutateAsync({ seq, input: { ...sent, reference: sent.reference.trim(), note: sent.note.trim() } });
      onDone();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-method`} className={LABEL}>
            {t('Cách thanh toán', 'How you paid')}
          </label>
          <select id={`${id}-method`} value={input.method} onChange={(e) => set({ method: e.target.value as PaymentInput['method'] })} className={INPUT}>
            {PAYMENT_METHODS.map(([k, vn, en]) => (
              <option key={k} value={k}>
                {t(vn, en)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-date`} className={LABEL}>
            {t('Ngày thanh toán', 'Payment date')}
          </label>
          <input id={`${id}-date`} type="date" aria-required value={input.paid_on} max={vnToday(new Date())} onChange={(e) => set({ paid_on: e.target.value })} className={INPUT} />
          {errors.paid_on && <p className={ERR}>{errors.paid_on}</p>}
        </div>
      </div>
      <div className="space-y-2">
        <FilterTabs
          ariaLabel={t('Bằng chứng thanh toán', 'Payment evidence')}
          active={evidence}
          onChange={setEvidence}
          tabs={[
            { id: 'code', label: t('Nhập mã giao dịch', 'Enter the transaction code') },
            { id: 'image', label: t('Gửi ảnh chuyển khoản', 'Send a transfer screenshot') },
          ]}
        />
        {evidence === 'code' ? (
          <div>
            <label htmlFor={`${id}-ref`} className={LABEL}>
              {t('Mã giao dịch hoặc số biên nhận', 'Transaction or receipt number')} <span aria-hidden="true" className="text-red-600">*</span>
            </label>
            <input id={`${id}-ref`} aria-required value={input.reference} maxLength={MAX_PAYMENT_REFERENCE} onChange={(e) => set({ reference: e.target.value })} className={`${INPUT} font-mono`} />
            {touched && errors.reference && <p className={ERR}>{errors.reference}</p>}
          </div>
        ) : (
          <PaymentImagePicker
            lang={lang}
            contractId={v.contract.id}
            kind="proof"
            seq={seq}
            label={t('Ảnh chụp màn hình giao dịch trong app ngân hàng', 'A screenshot of the transfer in your banking app')}
            onReady={setProof}
          />
        )}
      </div>
      <div>
        <label htmlFor={`${id}-note`} className={LABEL}>
          {t('Ghi chú (không bắt buộc)', 'Note (optional)')}
        </label>
        <textarea id={`${id}-note`} value={input.note} maxLength={MAX_PAYMENT_TEXT} rows={2} onChange={(e) => set({ note: e.target.value })} className={INPUT} />
      </div>
      {mode === 'declare' ? (
        <p className={MUTED}>
          {t(
            'Một lần ghi nhận là trả đủ giá trị milestone. Freelancer sẽ xác nhận hoặc báo chưa nhận được; ghi nhận không sửa hay xoá được.',
            'One record means the full milestone amount. The freelancer confirms it or reports it missing; a record cannot be edited or deleted.',
          )}
        </p>
      ) : (
        <label className="flex items-start gap-2 text-[11px] font-bold text-amber-700 dark:text-amber-400">
          <input type="checkbox" checked={stated} onChange={(e) => setStated(e.target.checked)} className="mt-0.5 accent-blue-600" />
          <span>
            {accepted
              ? t(
                  `Tôi đã nhận đủ tiền milestone ${seq}. Ghi nhận không hoàn tác được và quyền với sản phẩm chuyển cho client ngay.`,
                  `I received the full amount for milestone ${seq}. This cannot be undone and the rights pass to the client now.`,
                )
              : t(
                  `Tôi đã nhận đủ tiền milestone ${seq}. Ghi nhận không hoàn tác được; quyền chuyển cho client khi milestone được nghiệm thu.`,
                  `I received the full amount for milestone ${seq}. This cannot be undone; the rights pass to the client once the milestone is accepted.`,
                )}
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={DIALOG_BTN.primary}
          disabled={Object.keys(errors).length > 0 || mutation.isPending || (mode === 'receipt' && !stated)}
          onClick={submit}
        >
          {mode === 'declare' ? t('Gửi ghi nhận', 'Send the record') : t('Gửi ghi nhận đã nhận', 'Record the receipt')}
        </button>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onDone}>
          {t('Huỷ', 'Cancel')}
        </button>
      </div>
    </div>
  );
}

function ContestForm({ lang, v, seq, declarationId, onDone }: { lang: Lang; v: ContractView; seq: number; declarationId: string; onDone: () => void }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const id = useId();
  const { contest } = usePaymentMutations(v.contract.id);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const invalid = Object.keys(validateContest(reason, lang)).length > 0;
  const submit = async () => {
    setError('');
    try {
      await contest.mutateAsync({ seq, declarationId, reason: reason.trim() });
      onDone();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <div className="space-y-2">
      <label htmlFor={`${id}-reason`} className={LABEL}>
        {t('Lý do chưa nhận được', 'Why it has not arrived')}
      </label>
      <textarea id={`${id}-reason`} aria-required value={reason} maxLength={MAX_PAYMENT_TEXT} rows={3} onChange={(e) => setReason(e.target.value)} className={INPUT} />
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={DIALOG_BTN.primary} disabled={invalid || contest.isPending} onClick={submit}>
          {t('Gửi phản hồi', 'Send the answer')}
        </button>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onDone}>
          {t('Huỷ', 'Cancel')}
        </button>
      </div>
    </div>
  );
}

function ConfirmDialog({ lang, v, md, declarationId, trigger, onClose }: {
  lang: Lang;
  v: ContractView;
  md: MilestoneDelivery;
  declarationId: string;
  trigger: HTMLElement;
  onClose: () => void;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { confirm } = usePaymentMutations(v.contract.id);
  const [error, setError] = useState('');
  const accepted = md.state === 'accepted' || md.state === 'auto_accepted';
  const go = async () => {
    setError('');
    try {
      await confirm.mutateAsync({ seq: md.seq, declarationId });
      onClose();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <Dialog
      title={t(`Xác nhận đã nhận tiền milestone ${md.seq}`, `Confirm payment for milestone ${md.seq}`)}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button type="button" disabled={confirm.isPending} onClick={go} className={DIALOG_BTN.primary}>
            {t('Xác nhận đã nhận', 'Confirm receipt')}
          </button>
        </>
      }
    >
      <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 flex gap-1.5">
        <CircleAlert size={14} aria-hidden="true" className="shrink-0 mt-0.5" />
        {accepted
          ? t(
              'Xác nhận không hoàn tác được. Milestone đã được nghiệm thu nên quyền với sản phẩm chuyển cho client ngay khi bạn xác nhận.',
              'This cannot be undone. The milestone is accepted, so the rights pass to the client as soon as you confirm.',
            )
          : t(
              'Xác nhận không hoàn tác được. Quyền với sản phẩm sẽ chuyển cho client khi milestone được nghiệm thu.',
              'This cannot be undone. The rights pass to the client once the milestone is accepted.',
            )}
      </p>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
    </Dialog>
  );
}
