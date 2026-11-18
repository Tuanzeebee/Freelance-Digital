'use client';

// Reporting a problem with an order (ADR-006 Q2: escrow takes it, dispute-service opens the case).
// Before sending, the buyer sees what a dispute is for and what it is not for (B4.1, after Envato's
// refund rules): a dispute is about the bundle, not a change of mind. ADR-053: the same form takes
// evidence files (uploaded once the case is open) and, after completion, the amount to get back.
import React, { useEffect, useId, useMemo, useState } from 'react';
import { FileText, Info, Paperclip, X } from 'lucide-react';

import { checkEvidenceFiles, EVIDENCE_ACCEPT, EVIDENCE_MAX_FILES, type UploadStatus } from '@/lib/cases';
import { formatEther } from 'viem';

import { formatAVAX, formatVND, parseAVAX } from '@/lib/format';
import { DISPUTE_CATEGORIES, DISPUTE_REASON_MAX, DISPUTE_REASON_MIN, type DisputeCategory } from '@/lib/orders';
import { Button, input, t, type Lang } from './ui';

const CATEGORY_LABEL: Record<DisputeCategory, [string, string]> = {
  not_as_described: ['Không đúng mô tả', 'Not as described'],
  not_working: ['Không chạy được', 'Does not work'],
  missing_files: ['Thiếu file', 'Files missing'],
  corrupted_file: ['File hỏng, không mở được', 'Corrupted, cannot be opened'],
  malware: ['Chứa mã độc', 'Contains malware'],
  license_issue: ['Sai giấy phép sử dụng', 'Wrong license'],
  other: ['Lý do khác về gói đã nhận', 'Another problem with the bundle'],
};

const STATUS_LABEL: Record<UploadStatus, [string, string]> = {
  waiting: ['Đang chờ', 'Waiting'],
  uploading: ['Đang tải lên', 'Uploading'],
  done: ['Đã tải lên', 'Uploaded'],
  failed: ['Chưa tải lên được', 'Not uploaded'],
};

export interface DisputeDraft { category: DisputeCategory; reason: string; files: File[]; requestedAmount?: string }

/** Runes after trimming, as escrow counts them. */
export const reasonLength = (s: string) => [...s.trim()].length;

const sizeOf = (b: number) => (b < 1 << 20 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / (1 << 20)).toFixed(1)} MB`);

export default function DisputeForm({ lang, size = 'md', pending, onSubmit, onCancel, claim, progress }: {
  lang: Lang;
  size?: 'sm' | 'md';
  pending: boolean;
  onSubmit: (d: DisputeDraft) => void;
  onCancel: () => void;
  /** After completion (ADR-053): ask how much to get back, at most the holdback still held. */
  claim?: { maxAmount: string; currency: string };
  /** Upload state of each picked file once the report is sent. */
  progress?: Record<number, UploadStatus>;
}) {
  const [category, setCategory] = useState<DisputeCategory | ''>('');
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  // Testnet amounts are typed in AVAX and sent in wei.
  const inAvax = !!claim && claim.currency !== 'VND';
  const [amount, setAmount] = useState(claim ? (inAvax ? formatEther(BigInt(claim.maxAmount)) : claim.maxAmount) : '');
  const rawAmount = inAvax ? parseAVAX(amount) ?? '' : amount;
  const ids = { category: useId(), reason: useId(), rules: useId(), files: useId(), amount: useId() };
  const n = reasonLength(reason);
  const amountOk = !claim || (/^[1-9]\d*$/.test(rawAmount) && BigInt(rawAmount) <= BigInt(claim.maxAmount));
  const ready = category !== '' && n >= DISPUTE_REASON_MIN && n <= DISPUTE_REASON_MAX && understood && amountOk;
  const fieldLabel = 'text-[12px] font-semibold text-slate-600 dark:text-slate-300';
  const maxText = claim ? (inAvax ? formatAVAX(claim.maxAmount, 18) : formatVND(Number(claim.maxAmount))) : '';

  // Object URLs for image thumbnails, released when the list changes or the form closes.
  const thumbs = useMemo(() => files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => thumbs.forEach((u) => u && URL.revokeObjectURL(u)), [thumbs]);

  const add = (picked: File[]) => {
    const next = [...files, ...picked];
    const err = checkEvidenceFiles(next);
    if (err) {
      setFileError({
        too_many: t(lang, `Tối đa ${EVIDENCE_MAX_FILES} tệp cho mỗi lần gửi.`, `At most ${EVIDENCE_MAX_FILES} files per report.`),
        too_big: t(lang, 'Mỗi tệp tối đa 50 MB.', 'Each file can be at most 50 MB.'),
        type: t(lang, 'Chỉ nhận PNG, JPG, GIF, WEBP, MP4, WEBM, MOV, PDF, TXT, LOG, ZIP.', 'Only PNG, JPG, GIF, WEBP, MP4, WEBM, MOV, PDF, TXT, LOG, ZIP are accepted.'),
      }[err]);
      return;
    }
    setFileError(null);
    setFiles(next);
  };

  return (
    <form
      className="space-y-3"
      aria-describedby={ids.rules}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && category) onSubmit({ category, reason: reason.trim(), files, ...(claim && { requestedAmount: rawAmount }) });
      }}
    >
      <div id={ids.rules} className="p-3 rounded-xl border border-amber-500/20 bg-amber-500/10 text-[12px] leading-relaxed text-amber-900 dark:text-amber-200 space-y-1.5">
        <p className="flex items-center gap-1.5 font-bold"><Info className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Khiếu nại dùng khi nào', 'When to open a dispute')}</p>
        <p>
          {t(lang,
            'Được khiếu nại: gói không đúng mô tả hoặc bản xem trước, không chạy được, thiếu file, file hỏng, chứa mã độc, sai giấy phép.',
            'You can dispute: the bundle differs from its description or preview, does not work, misses files, is corrupted, contains malware or has the wrong license.')}
        </p>
        <p>
          {t(lang,
            'Không phải lý do khiếu nại: đổi ý, không hợp sở thích, đã dùng xong không cần nữa. Khiếu nại không có căn cứ có thể bị ghi lỗi.',
            'Not a reason to dispute: a change of mind, not to your taste, or no longer needed after use. Disputes without grounds may be recorded against you.')}
        </p>
        {claim && (
          <p>
            {t(lang,
              'Đơn đã hoàn tất nên tiền đã chuyển cho người bán. Prova chỉ hoàn được từ phần còn giữ lại của người bán; người bán cũng có thể đề nghị sửa lỗi.',
              'The order is completed, so the seller has been paid. Prova can only refund from what is still held back from the seller; the seller may also offer a fix.')}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.category} className={fieldLabel}>{t(lang, 'Vấn đề thuộc loại nào', 'What kind of problem')}</label>
        <select id={ids.category} className={input} value={category} onChange={(e) => setCategory(e.target.value as DisputeCategory)}>
          <option value="" disabled>{t(lang, 'Chọn một loại…', 'Pick one…')}</option>
          {DISPUTE_CATEGORIES.map((c) => <option key={c} value={c}>{lang === 'VN' ? CATEGORY_LABEL[c][0] : CATEGORY_LABEL[c][1]}</option>)}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.reason} className={fieldLabel}>{t(lang, 'Mô tả vấn đề với gói đã nhận', 'What is wrong with the bundle')}</label>
        <textarea id={ids.reason} rows={3} maxLength={DISPUTE_REASON_MAX + 100} className={`${input} min-h-24`} value={reason}
          aria-describedby={`${ids.reason}-count`} onChange={(e) => setReason(e.target.value)}
          placeholder={claim
            ? t(lang, 'Lỗi gì, các bước để gặp lại lỗi, và bạn mong đợi kết quả nào.', 'What fails, the steps to make it happen again, and what you expected.')
            : t(lang, 'Ví dụ: file nào lỗi, bước nào không chạy, khác mô tả ở điểm nào.', 'For example: which file fails, which step does not run, how it differs from the description.')} />
        <span id={`${ids.reason}-count`} className="text-xs text-slate-500">
          {n < DISPUTE_REASON_MIN
            ? t(lang, `Tối thiểu ${DISPUTE_REASON_MIN} ký tự (hiện ${n}).`, `At least ${DISPUTE_REASON_MIN} characters (now ${n}).`)
            : `${n}/${DISPUTE_REASON_MAX}`}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={fieldLabel}>{t(lang, 'Bằng chứng (không bắt buộc)', 'Evidence (optional)')}</span>
        <span className="text-[11px] text-slate-500">
          {t(lang, 'Ảnh lỗi, video, log, hoặc ảnh chụp đoạn tin nhắn nếu người bán không trả lời hay không xử lý.',
            'Screenshots, video, logs, or a screenshot of your messages if the seller did not reply or fix it.')}
        </span>
        <div
          className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-3 space-y-2"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={ids.files}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-slate-200 dark:border-white/10 text-[12px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer hover:border-brand-cobalt hover:text-brand-cobalt focus-within:ring-2 focus-within:ring-brand-cobalt">
              <Paperclip className="w-3.5 h-3.5" aria-hidden />
              {t(lang, 'Thêm bằng chứng', 'Add evidence')}
              <input id={ids.files} type="file" multiple accept={EVIDENCE_ACCEPT} className="sr-only"
                aria-label={t(lang, 'Thêm bằng chứng', 'Add evidence')}
                onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
            </label>
            <span className="text-[12px] text-slate-500">
              {t(lang, 'Ảnh chụp lỗi, video thao tác, log hoặc tệp tái hiện lỗi. Kéo thả vào đây cũng được.', 'Screenshots, a screen recording, logs or a file that reproduces it. You can drop files here too.')}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            {t(lang, `PNG, JPG, MP4, PDF, TXT, LOG, ZIP · tối đa ${EVIDENCE_MAX_FILES} tệp, mỗi tệp 50 MB · được quét virus trước khi ai mở được.`,
              `PNG, JPG, MP4, PDF, TXT, LOG, ZIP · up to ${EVIDENCE_MAX_FILES} files, 50 MB each · scanned for viruses before anyone can open them.`)}
          </p>
          {fileError && <p role="alert" className="text-[12px] font-semibold text-rose-600 dark:text-rose-400">{fileError}</p>}
          {files.length > 0 && (
            <ul className="space-y-1.5">
              {files.map((f, i) => {
                const st = progress?.[i];
                return (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2.5 p-1.5 rounded-xl bg-slate-50 dark:bg-white/[0.04]">
                    {thumbs[i]
                      ? <img src={thumbs[i]!} alt={f.name} className="w-9 h-9 rounded-lg object-cover shrink-0" />
                      : <span className="w-9 h-9 rounded-lg grid place-items-center bg-white dark:bg-white/[0.06] shrink-0"><FileText className="w-4 h-4 text-slate-400" aria-hidden /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-slate-700 dark:text-slate-200">{f.name}</span>
                      <span className="block text-[11px] text-slate-500">{sizeOf(f.size)}</span>
                    </span>
                    {st ? (
                      <span className={`text-[11px] font-semibold ${st === 'done' ? 'text-emerald-600 dark:text-emerald-400' : st === 'failed' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                        {lang === 'VN' ? STATUS_LABEL[st][0] : STATUS_LABEL[st][1]}
                      </span>
                    ) : (
                      <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))}
                        aria-label={t(lang, `Bỏ ${f.name}`, `Remove ${f.name}`)}
                        className="w-7 h-7 grid place-items-center rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt">
                        <X className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {claim && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.amount} className={fieldLabel}>{t(lang, 'Số tiền muốn được hoàn', 'Amount to get back')}</label>
          <div className="relative">
            <input id={ids.amount} inputMode={inAvax ? 'decimal' : 'numeric'} autoComplete="off" className={`${input} ${inAvax ? 'pr-14' : 'pr-10'} tabular-nums`} value={amount}
              aria-describedby={`${ids.amount}-hint`} aria-invalid={!amountOk}
              onChange={(e) => setAmount(inAvax ? e.target.value.replace(',', '.').replace(/[^\d.]/g, '') : e.target.value.replace(/[\s.,]/g, ''))} />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-slate-500" aria-hidden>{inAvax ? 'AVAX' : 'đ'}</span>
          </div>
          <span id={`${ids.amount}-hint`} className={`text-xs ${amountOk ? 'text-slate-500' : 'text-rose-600 dark:text-rose-400'}`}>
            {t(lang, `Tối đa ${maxText}. Kiểm duyệt viên quyết số tiền cuối cùng.`, `You can ask for at most ${maxText}. A moderator decides the final amount.`)}
          </span>
        </div>
      )}

      <label className="flex items-start gap-2.5 text-[12px] text-slate-700 dark:text-slate-300 cursor-pointer">
        <input type="checkbox" className="mt-0.5 accent-brand-cobalt" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
        <span>{t(lang, 'Tôi hiểu khiếu nại chỉ dành cho vấn đề với gói đã nhận.', 'I understand a dispute is only for a problem with the bundle.')}</span>
      </label>

      <div className="flex gap-2">
        <Button size={size} type="submit" variant="danger" className={size === 'md' ? 'flex-1' : ''} disabled={!ready} loading={pending}>
          {claim ? t(lang, 'Gửi báo lỗi', 'Send problem report') : t(lang, 'Gửi khiếu nại', 'Send dispute')}
        </Button>
        <Button size={size} type="button" variant="ghost" onClick={onCancel}>{t(lang, 'Huỷ', 'Cancel')}</Button>
      </div>
    </form>
  );
}
