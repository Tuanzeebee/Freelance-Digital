'use client';
// Where the freelancer asks to be paid and how the client pays it (ADR-062 G15-G16). Prova moves no money:
// the freelancer states a bank account, a bank QR image, or both; the client sees a VietQR with the
// milestone amount and note filled in, the freelancer's own QR, or the account to type by hand.
import React, { useEffect, useId, useRef, useState } from 'react';
import { ImageUp, Landmark, Loader2 } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import type { ContractView } from '../../../lib/contracts';
import type { DeliveryFile } from '../../../lib/deliveries';
import { fileStatus } from '../../../lib/deliveries';
import { formatDate, formatVND } from '../../../lib/format';
import {
  BANKS,
  MAX_PAYEE_NAME,
  bankName,
  transferNote,
  uploadPaymentFile,
  usePaymentImage,
  useSetPayee,
  validatePayee,
  vietQrUrl,
  type Payee,
  type PayeeInput,
} from '../../../lib/payments';
import { CopyValue } from '../marketplace/ui';
import { DIALOG_BTN, FilterTabs } from '../project-ui';

type Lang = 'VN' | 'EN';

const H3 = 'text-base font-bold tracking-tight text-slate-900 dark:text-white';
const H4 = 'text-xs font-extrabold text-slate-900 dark:text-white';
const LABEL = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5';
const INPUT =
  'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500';
const ERR = 'text-[11px] font-bold text-red-600 dark:text-red-400';
const MUTED = 'text-[11px] text-text-muted';
const CARD = 'p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-left space-y-4';
const QR_BOX = 'w-48 h-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white object-contain';

const tr = (lang: Lang) => (vn: string, en: string) => (lang === 'VN' ? vn : en);

/** An image of a payment file the viewer may read; a missing one says why it is not shown. */
export function PaymentImage({ lang, contractId, fileId, alt, className }: { lang: Lang; contractId: string; fileId: string; alt: string; className: string }) {
  const t = tr(lang);
  const { url, failed } = usePaymentImage(contractId, fileId);
  if (failed) return <p className={MUTED}>{t('Ảnh chưa xem được: có thể đang được kiểm duyệt.', 'The image is not viewable yet: it may still be under review.')}</p>;
  if (!url) return <div className={`${className} animate-pulse bg-slate-100 dark:bg-slate-800`} aria-hidden="true" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 rounded-xl">
      <img src={url} alt={alt} className={className} />
    </a>
  );
}

type Upload = { file?: DeliveryFile; preview: string; error: string; busy: boolean };

/** Picks one image (PNG, JPG, WebP, at most 5 MB) and uploads it as a payment file; reports the file once it is scanned. */
export function PaymentImagePicker({ lang, contractId, kind, seq, label, onReady }: {
  lang: Lang;
  contractId: string;
  kind: 'proof' | 'payee_qr';
  seq: number;
  label: string;
  onReady: (fileId: string | null) => void;
}) {
  const t = tr(lang);
  const id = useId();
  const [up, setUp] = useState<Upload | null>(null);
  const preview = useRef<string | null>(null);
  useEffect(() => () => void (preview.current && URL.revokeObjectURL(preview.current)), []);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(png|jpe?g|webp)$/i.test(file.name) || file.size <= 0 || file.size > 5 << 20) {
      setUp({ preview: '', busy: false, error: t('Chọn ảnh PNG, JPG hoặc WebP, tối đa 5 MB.', 'Choose a PNG, JPG or WebP image, at most 5 MB.') });
      onReady(null);
      return;
    }
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = URL.createObjectURL(file);
    setUp({ preview: preview.current, busy: true, error: '' });
    onReady(null);
    try {
      const done = await uploadPaymentFile(contractId, file, kind, seq, () => {});
      const st = fileStatus(done);
      if (st === 'rejected') {
        setUp((u) => u && { ...u, busy: false, error: t('Ảnh bị từ chối: hãy chọn ảnh khác.', 'The image was rejected: choose another one.') });
        return;
      }
      setUp((u) => u && { ...u, file: done, busy: false });
      onReady(done.id);
    } catch (err) {
      setUp((u) => u && { ...u, busy: false, error: errorMessage(err, lang) });
    }
  };
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="flex flex-wrap items-start gap-3">
        {up?.preview && (
          <img src={up.preview} alt="" className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 object-cover" />
        )}
        <div className="space-y-1.5">
          <label className={`${DIALOG_BTN.cancel} inline-flex items-center gap-1.5 cursor-pointer`}>
            <ImageUp size={14} aria-hidden="true" />
            {up?.preview ? t('Chọn ảnh khác', 'Choose another image') : t('Chọn ảnh', 'Choose an image')}
            <input id={id} type="file" accept=".png,.jpg,.jpeg,.webp" className="sr-only" disabled={up?.busy} onChange={(e) => void pick(e.target.files?.[0])} />
          </label>
          {up?.busy && (
            <p className={`${MUTED} inline-flex items-center gap-1`} role="status">
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              {t('Đang tải lên và quét…', 'Uploading and scanning…')}
            </p>
          )}
          {up?.file && (
            <p className={MUTED} role="status">
              {fileStatus(up.file) === 'moderating'
                ? t('Đã quét. Bên kia thấy ảnh sau khi kiểm duyệt xong.', 'Scanned. The other party sees it once it passes review.')
                : t('Ảnh đã sẵn sàng.', 'The image is ready.')}
            </p>
          )}
          {up?.error && (
            <p role="alert" className={ERR}>
              {up.error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** The freelancer's statement of where to be paid, once per contract, above the milestones. */
export function PayeePanel({ lang, v }: { lang: Lang; v: ContractView }) {
  const t = tr(lang);
  const payee = v.deliveries?.payee ?? null;
  const live = ['signed', 'completed', 'terminated'].includes(v.contract.status);
  const [editing, setEditing] = useState(false);
  if (v.my_role !== 'freelancer' || !live) return null;
  return (
    <section aria-label={t('Thông tin nhận tiền', 'Where to pay you')} className={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={`${H3} mr-auto inline-flex items-center gap-1.5`}>
          <Landmark size={16} aria-hidden="true" />
          {t('Thông tin nhận tiền', 'Where to pay you')}
        </h3>
        {!editing && (
          <button type="button" className={DIALOG_BTN.cancel} onClick={() => setEditing(true)}>
            {payee ? t('Sửa', 'Edit') : t('Thêm thông tin', 'Add details')}
          </button>
        )}
      </div>
      {editing ? (
        <PayeeForm lang={lang} v={v} payee={payee} onDone={() => setEditing(false)} />
      ) : payee ? (
        <PayeeSummary lang={lang} contractId={v.contract.id} payee={payee} />
      ) : (
        <p className={MUTED}>
          {t(
            'Thêm tài khoản ngân hàng hoặc ảnh QR để client quét và chuyển khoản cho đúng milestone, không phải tự gõ.',
            'Add a bank account or a QR image so the client can scan and pay each milestone without typing.',
          )}
        </p>
      )}
    </section>
  );
}

function PayeeSummary({ lang, contractId, payee }: { lang: Lang; contractId: string; payee: Payee }) {
  const t = tr(lang);
  return (
    <div className="flex flex-wrap items-start gap-4">
      {payee.qr_file_id && <PaymentImage lang={lang} contractId={contractId} fileId={payee.qr_file_id} alt={t('Ảnh QR nhận tiền của bạn', 'Your payment QR image')} className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white object-contain" />}
      <dl className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
        {payee.account_no && (
          <>
            <div>
              <dt className="sr-only">{t('Ngân hàng', 'Bank')}</dt>
              <dd className="font-bold text-slate-900 dark:text-white">{bankName(payee.bank_bin)}</dd>
            </div>
            <div>
              <dt className="sr-only">{t('Số tài khoản', 'Account number')}</dt>
              <dd className="font-mono">{payee.account_no}</dd>
            </div>
            <div>
              <dt className="sr-only">{t('Chủ tài khoản', 'Account holder')}</dt>
              <dd>{payee.account_name}</dd>
            </div>
          </>
        )}
        <p className={MUTED}>
          {t(`Cập nhật ngày ${formatDate(payee.at, lang)}. Client thấy thông tin này ở từng milestone.`, `Updated on ${formatDate(payee.at, lang)}. The client sees this on each milestone.`)}
        </p>
      </dl>
    </div>
  );
}

function PayeeForm({ lang, v, payee, onDone }: { lang: Lang; v: ContractView; payee: Payee | null; onDone: () => void }) {
  const t = tr(lang);
  const id = useId();
  const save = useSetPayee(v.contract.id);
  const [mode, setMode] = useState<'bank' | 'qr'>(payee && !payee.account_no && payee.qr_file_id ? 'qr' : 'bank');
  const [input, setInput] = useState<PayeeInput>({
    bank_bin: payee?.bank_bin ?? '',
    account_no: payee?.account_no ?? '',
    account_name: payee?.account_name ?? '',
    qr_file_id: payee?.qr_file_id ?? null,
  });
  const [error, setError] = useState('');
  const set = (patch: Partial<PayeeInput>) => setInput({ ...input, ...patch });
  const errors = validatePayee(input, lang);
  const touched = !!(input.bank_bin || input.account_no || input.account_name);
  const submit = async () => {
    setError('');
    try {
      await save.mutateAsync({ ...input, account_no: input.account_no.replace(/\s/g, ''), account_name: input.account_name.trim() });
      onDone();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <div className="space-y-3">
      <FilterTabs
        ariaLabel={t('Cách nhận tiền', 'How to be paid')}
        active={mode}
        onChange={setMode}
        tabs={[
          { id: 'bank', label: t('Ngân hàng & số tài khoản', 'Bank & account number') },
          { id: 'qr', label: t('Ảnh QR ngân hàng', 'Bank QR image') },
        ]}
      />
      {mode === 'bank' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor={`${id}-bank`} className={LABEL}>
              {t('Ngân hàng', 'Bank')}
            </label>
            <select id={`${id}-bank`} value={input.bank_bin} onChange={(e) => set({ bank_bin: e.target.value })} className={INPUT}>
              <option value="">{t('Chọn ngân hàng', 'Choose a bank')}</option>
              {BANKS.map(([bin, name]) => (
                <option key={bin} value={bin}>
                  {name}
                </option>
              ))}
            </select>
            {touched && errors.bank_bin && <p className={ERR}>{errors.bank_bin}</p>}
          </div>
          <div>
            <label htmlFor={`${id}-no`} className={LABEL}>
              {t('Số tài khoản', 'Account number')}
            </label>
            <input id={`${id}-no`} inputMode="numeric" autoComplete="off" value={input.account_no} maxLength={24} onChange={(e) => set({ account_no: e.target.value })} className={`${INPUT} font-mono`} />
            {touched && errors.account_no && <p className={ERR}>{errors.account_no}</p>}
          </div>
          <div>
            <label htmlFor={`${id}-name`} className={LABEL}>
              {t('Chủ tài khoản', 'Account holder')}
            </label>
            <input id={`${id}-name`} autoComplete="off" value={input.account_name} maxLength={MAX_PAYEE_NAME} onChange={(e) => set({ account_name: e.target.value.toUpperCase() })} className={INPUT} />
            {touched && errors.account_name && <p className={ERR}>{errors.account_name}</p>}
          </div>
          <p className={`${MUTED} sm:col-span-2`}>
            {t('Client sẽ thấy mã VietQR có sẵn số tiền và nội dung chuyển khoản của từng milestone.', 'The client gets a VietQR with each milestone’s amount and transfer note filled in.')}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {input.qr_file_id && input.qr_file_id === payee?.qr_file_id && (
            <PaymentImage lang={lang} contractId={v.contract.id} fileId={input.qr_file_id} alt={t('Ảnh QR hiện tại', 'Current QR image')} className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white object-contain" />
          )}
          <PaymentImagePicker
            lang={lang}
            contractId={v.contract.id}
            kind="payee_qr"
            seq={0}
            label={t('Ảnh QR nhận tiền từ app ngân hàng của bạn', 'The receive-money QR from your banking app')}
            onReady={(fid) => set({ qr_file_id: fid ?? payee?.qr_file_id ?? null })}
          />
          {input.qr_file_id && (
            <button type="button" className="text-[11px] font-bold text-slate-500 hover:text-red-600 underline" onClick={() => set({ qr_file_id: null })}>
              {t('Bỏ ảnh QR', 'Remove the QR image')}
            </button>
          )}
        </div>
      )}
      <p className={MUTED}>{t('Có thể điền cả hai. Mỗi lần lưu được ghi lại kèm thời gian.', 'You can fill in both. Every save is kept with its time.')}</p>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={DIALOG_BTN.primary} disabled={Object.keys(errors).length > 0 || save.isPending} onClick={submit}>
          {t('Lưu thông tin nhận tiền', 'Save payment details')}
        </button>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onDone}>
          {t('Huỷ', 'Cancel')}
        </button>
      </div>
    </div>
  );
}

/** What the client transfers for one milestone: a VietQR with the amount and note, the freelancer's QR, the account. */
export function TransferBox({ lang, v, seq, amountVnd }: { lang: Lang; v: ContractView; seq: number; amountVnd: number }) {
  const t = tr(lang);
  const payee = v.deliveries?.payee ?? null;
  const note = transferNote(v.contract.id, seq);
  const qr = payee ? vietQrUrl(payee, amountVnd, note) : null;
  const tabs = [
    ...(qr ? [{ id: 'vietqr' as const, label: t('Mã VietQR', 'VietQR') }] : []),
    ...(payee?.qr_file_id ? [{ id: 'image' as const, label: t('QR của freelancer', 'Freelancer’s QR') }] : []),
    ...(payee?.account_no ? [{ id: 'account' as const, label: t('Số tài khoản', 'Account number') }] : []),
  ];
  const [tab, setTab] = useState<'vietqr' | 'image' | 'account'>(tabs[0]?.id ?? 'account');
  if (!payee) return <p className={MUTED}>{t('Freelancer chưa thêm thông tin nhận tiền. Hỏi freelancer qua chat, rồi ghi nhận khi đã chuyển.', 'The freelancer has not added payment details yet. Ask them in chat, then record the payment once sent.')}</p>;
  const active = tabs.some((x) => x.id === tab) ? tab : tabs[0].id;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h5 className={`${H4} mr-auto`}>{t('Chuyển khoản cho freelancer', 'Pay the freelancer')}</h5>
        {tabs.length > 1 && <FilterTabs ariaLabel={t('Cách chuyển khoản', 'How to transfer')} active={active} onChange={setTab} tabs={tabs} />}
      </div>
      <div className="flex flex-wrap items-start gap-4">
        {active === 'vietqr' && qr && (
          <img src={qr} alt={t(`Mã VietQR chuyển ${formatVND(amountVnd)} cho milestone ${seq}`, `VietQR paying ${formatVND(amountVnd)} for milestone ${seq}`)} className={QR_BOX} />
        )}
        {active === 'image' && payee.qr_file_id && (
          <PaymentImage lang={lang} contractId={v.contract.id} fileId={payee.qr_file_id} alt={t('Ảnh QR nhận tiền của freelancer', 'The freelancer’s payment QR')} className={QR_BOX} />
        )}
        <dl className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 min-w-0">
          <div>
            <dt className={MUTED}>{t('Số tiền', 'Amount')}</dt>
            <dd className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">{formatVND(amountVnd)}</dd>
          </div>
          {payee.account_no && (
            <>
              <div>
                <dt className={MUTED}>{bankName(payee.bank_bin)}</dt>
                <dd>
                  <CopyValue lang={lang} value={payee.account_no} />
                </dd>
              </div>
              <div>
                <dt className={MUTED}>{t('Chủ tài khoản', 'Account holder')}</dt>
                <dd className="font-bold">{payee.account_name}</dd>
              </div>
            </>
          )}
          <div>
            <dt className={MUTED}>{t('Nội dung chuyển khoản', 'Transfer note')}</dt>
            <dd>
              <CopyValue lang={lang} value={note} />
            </dd>
          </div>
        </dl>
      </div>
      <p className={MUTED}>
        {active === 'image'
          ? t('Ảnh QR do freelancer tải lên: hãy nhập số tiền và nội dung như trên.', 'A QR image the freelancer uploaded: enter the amount and note shown here.')
          : t('Kiểm tra tên chủ tài khoản trong app ngân hàng trước khi chuyển.', 'Check the account holder’s name in your banking app before sending.')}{' '}
        {t('Freelancer cập nhật ngày', 'Updated by the freelancer on')} {formatDate(payee.at, lang)}.
      </p>
    </div>
  );
}
