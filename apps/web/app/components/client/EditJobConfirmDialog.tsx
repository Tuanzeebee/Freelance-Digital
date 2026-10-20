"use client";

import React from 'react';

import { IMPORTANT_FIELDS, fieldLabel, formatFieldValue, type FieldChange } from '../../../lib/jobs';
import { DIALOG_BTN, Dialog } from '../project-ui';

const T = {
  VN: {
    title: (n: number) => `${n} freelancer đã ứng tuyển sẽ được thông báo về thay đổi này`,
    reconfirm: (labels: string) => `Họ sẽ cần xác nhận lại đề xuất vì bạn đổi: ${labels}`,
    cancel: 'Huỷ',
    confirm: 'Xác nhận',
  },
  EN: {
    title: (n: number) => `${n} freelancers who applied will be told about this change`,
    reconfirm: (labels: string) => `They will need to reconfirm because you changed: ${labels}`,
    cancel: 'Cancel',
    confirm: 'Confirm',
  },
};

// Saving an edit of a job people applied to (spec 2026-10-20-dot1 D14): every field old → new, and which ones ask
// the applicants to reconfirm.
export default function EditJobConfirmDialog({ lang, changes, applicants, saving = false, onConfirm, onCancel }: {
  lang: 'VN' | 'EN';
  changes: FieldChange[];
  applicants: number;
  saving?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = T[lang];
  // A fixed budget changes min and max alike: one line, not two of the same.
  const lines = [...new Set(changes.map((c) => `${fieldLabel(c.field, lang)}: ${formatFieldValue(c.field, c.old, lang)} → ${formatFieldValue(c.field, c.next, lang)}`))];
  const important = [...new Set(changes.filter((c) => IMPORTANT_FIELDS.has(c.field)).map((c) => fieldLabel(c.field, lang)))];
  return (
    <Dialog
      title={t.title(applicants)}
      onClose={onCancel}
      actions={
        <>
          <button type="button" onClick={onCancel} className={DIALOG_BTN.cancel}>{t.cancel}</button>
          <button type="button" onClick={onConfirm} disabled={saving} className={DIALOG_BTN.primary}>{t.confirm}</button>
        </>
      }
    >
      <ul className="space-y-1.5 max-h-72 overflow-y-auto">
        {lines.map((l) => (
          <li key={l} className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">{l}</li>
        ))}
      </ul>
      {important.length > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{t.reconfirm(important.join(', '))}</p>}
    </Dialog>
  );
}
