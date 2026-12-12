'use client';
import React, { useId, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import { columnLabel, formatCell, type QuerySpec, type ResultColumn, type Row } from '../../../lib/adminQuery';
import { moderationCloseJob } from '../../../lib/jobs';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import { DIALOG_BTN } from '../project-ui/Dialog';
import { ErrorBox, t, type Lang } from '../marketplace/ui';
import { shownError } from './DataTable';
import { PreviewDisable } from './PreviewDisable';

interface RowDrawerProps {
  dataset: string;
  row: Row;
  columns: ResultColumn[];
  spec: QuerySpec;
  lang: Lang;
  onClose: () => void;
  actions?: React.ReactNode;
}

/** Every column of one row, in a panel on the right. */
export default function RowDrawer({ dataset, row, columns, spec, lang, onClose, actions }: RowDrawerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(ref, onClose);
  const v = (key: string) => row[columns.findIndex((c) => c.key === key)] ?? null;
  const jobId = dataset === 'jobs' && v('status') === 'open' && !v('deleted_at') ? v('id') : null;
  const assetId = dataset === 'assets' ? v('id') : null;

  return (
    <div className="fixed inset-0 z-[110] flex justify-end bg-slate-950/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="h-full w-full max-w-md overflow-y-auto outline-none bg-white dark:bg-[#121824] border-l border-slate-200/60 dark:border-slate-800 shadow-xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-extrabold font-heading">{t(lang, 'Chi tiết dòng', 'Row detail')}</h2>
          <button type="button" onClick={onClose} aria-label={t(lang, 'Đóng', 'Close')} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>
        <dl className="space-y-3">
          {columns.map((c, i) => {
            const raw = row[i];
            const text = c.type === 'id' && raw !== null ? raw : formatCell(c, raw, { spec, cols: columns, row }, lang);
            const locked = raw === null && dataset === 'jobs' && c.column === 'title';
            return (
              <div key={c.key}>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 font-bold">{columnLabel(dataset, c.column ?? c.key, lang)}</dt>
                <dd className={`text-sm break-all ${c.type === 'id' ? 'font-mono text-[12px]' : 'font-semibold'}`}>
                  {locked && <Lock className="inline w-3.5 h-3.5 mr-1 text-slate-500" aria-hidden />}{text}
                </dd>
              </div>
            );
          })}
        </dl>
        {jobId && <CloseJob jobId={jobId} lang={lang} onDone={onClose} />}
        {assetId && <PreviewDisable assetId={String(assetId)} lang={lang} />}
        {actions}
      </div>
    </div>
  );
}

function CloseJob({ jobId, lang, onDone }: { jobId: string; lang: Lang; onDone: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>();
  const trimmed = reason.trim();

  const submit = async () => {
    setBusy(true);
    setErr(undefined);
    try {
      await moderationCloseJob(jobId, trimmed);
      await qc.invalidateQueries({ queryKey: ['admin-query'] });
      onDone();
    } catch (e) {
      setErr(e);
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2 pt-4 border-t border-slate-200/70 dark:border-slate-800">
      <label className="block space-y-1">
        <span className="text-xs font-bold">{t(lang, 'Lý do đóng (bắt buộc)', 'Reason for closing (required)')}</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          rows={2}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent p-2 text-sm outline-none focus:border-brand-cobalt"
        />
      </label>
      {err !== undefined && <ErrorBox lang={lang} error={shownError(err, lang)} />}
      <button type="button" className={DIALOG_BTN.danger} disabled={!trimmed || busy} onClick={submit}>{t(lang, 'Đóng job', 'Close job')}</button>
    </section>
  );
}
