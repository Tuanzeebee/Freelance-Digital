'use client';
// Pieces shared by the billing admin screens: the required reason box, labels, the error line.
import React, { useId } from 'react';

import { billingAdminError, REASON_MAX } from '@/lib/billingAdmin';
import type { SubRail } from '@/lib/billing';
import { input, t, type Lang } from '../marketplace/ui';

export const panel = 'bg-bg-card border border-border-primary rounded-2xl';

/** Reasons are trimmed and 1–500 characters, as the server checks. */
export const reasonOk = (r: string) => r.trim().length > 0 && r.trim().length <= REASON_MAX;

export function ReasonField({ lang, value, onChange, hint }: { lang: Lang; value: string; onChange: (v: string) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-bold text-text-primary">{t(lang, 'Lý do (bắt buộc)', 'Reason (required)')}</label>
      <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={REASON_MAX} rows={2} className={`${input} resize-y`} />
      <p className="flex justify-between gap-3 text-[11px] text-text-muted">
        <span>{hint ?? t(lang, 'Ghi vào nhật ký admin.', 'Saved to the admin log.')}</span>
        <span className="tabular-nums">{value.trim().length}/{REASON_MAX}</span>
      </p>
    </div>
  );
}

export function ActionError({ lang, error }: { lang: Lang; error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="p-3 rounded-xl bg-rose-500/10 text-[13px] font-semibold text-rose-700 dark:text-rose-300">{billingAdminError(error, lang)}</p>;
}

export function railLabel(lang: Lang, rail: SubRail): string {
  return rail === 'manual' ? t(lang, 'Admin tặng', 'Granted by admin') : rail === 'stripe' ? 'Stripe' : 'VietQR';
}
