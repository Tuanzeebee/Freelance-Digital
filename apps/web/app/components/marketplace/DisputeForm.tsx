'use client';

// Opening a dispute on an order in its claim window (ADR-006 Q2: escrow takes it, dispute-service
// opens the case). Before sending, the buyer sees what a dispute is for and what it is not for
// (B4.1, after Envato's refund rules): a dispute is about the bundle, not a change of mind.
import React, { useId, useState } from 'react';
import { Info } from 'lucide-react';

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

export interface DisputeDraft { category: DisputeCategory; reason: string }

/** Runes after trimming, as escrow counts them. */
export const reasonLength = (s: string) => [...s.trim()].length;

export default function DisputeForm({ lang, size = 'md', pending, onSubmit, onCancel }: {
  lang: Lang;
  size?: 'sm' | 'md';
  pending: boolean;
  onSubmit: (d: DisputeDraft) => void;
  onCancel: () => void;
}) {
  const [category, setCategory] = useState<DisputeCategory | ''>('');
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const ids = { category: useId(), reason: useId(), rules: useId() };
  const n = reasonLength(reason);
  const ready = category !== '' && n >= DISPUTE_REASON_MIN && n <= DISPUTE_REASON_MAX && understood;
  const fieldLabel = 'text-[12px] font-semibold text-slate-600 dark:text-slate-300';

  return (
    <form
      className="space-y-3"
      aria-describedby={ids.rules}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && category) onSubmit({ category, reason: reason.trim() });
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
          placeholder={t(lang, 'Ví dụ: file nào lỗi, bước nào không chạy, khác mô tả ở điểm nào.', 'For example: which file fails, which step does not run, how it differs from the description.')} />
        <span id={`${ids.reason}-count`} className="text-xs text-slate-500">
          {n < DISPUTE_REASON_MIN
            ? t(lang, `Tối thiểu ${DISPUTE_REASON_MIN} ký tự (hiện ${n}).`, `At least ${DISPUTE_REASON_MIN} characters (now ${n}).`)
            : `${n}/${DISPUTE_REASON_MAX}`}
        </span>
      </div>

      <label className="flex items-start gap-2.5 text-[12px] text-slate-700 dark:text-slate-300 cursor-pointer">
        <input type="checkbox" className="mt-0.5 accent-brand-cobalt" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
        <span>{t(lang, 'Tôi hiểu khiếu nại chỉ dành cho vấn đề với gói đã nhận.', 'I understand a dispute is only for a problem with the bundle.')}</span>
      </label>

      <div className="flex gap-2">
        <Button size={size} type="submit" variant="danger" className={size === 'md' ? 'flex-1' : ''} disabled={!ready} loading={pending}>
          {t(lang, 'Gửi khiếu nại', 'Send dispute')}
        </Button>
        <Button size={size} type="button" variant="ghost" onClick={onCancel}>{t(lang, 'Huỷ', 'Cancel')}</Button>
      </div>
    </form>
  );
}
