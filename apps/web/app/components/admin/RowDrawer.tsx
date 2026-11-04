'use client';
import React, { useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Lock, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import { columnLabel, datasetLabel, formatCell, type QuerySpec, type ResultColumn, type Row } from '../../../lib/adminQuery';
import { moderationCloseJob } from '../../../lib/jobs';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import { DIALOG_BTN } from '../project-ui/Dialog';
import { CopyValue, ErrorBox, t, type Lang } from '../marketplace/ui';
import { TONE, shownError, toneOf } from './DataTable';

interface RowDrawerProps {
  dataset: string;
  row: Row;
  columns: ResultColumn[];
  spec: QuerySpec;
  lang: Lang;
  onClose: () => void;
  actions?: React.ReactNode;
}

/** Every column of one row, in a panel that slides in from the right. Mount it inside AnimatePresence for the exit. */
export default function RowDrawer({ dataset, row, columns, spec, lang, onClose, actions }: RowDrawerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(ref, onClose);
  const v = (key: string) => row[columns.findIndex((c) => c.key === key)] ?? null;
  const jobId = dataset === 'jobs' && v('status') === 'open' ? v('id') : null;

  return (
    <div data-admin className="fixed inset-0 z-[110] flex justify-end">
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-slate-950/40"
        onMouseDown={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
      />
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ x: '100%' }}
        animate={{ x: 0, transition: { type: 'spring', stiffness: 380, damping: 40 } }}
        exit={{ x: '100%', transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
        className="relative h-full w-full max-w-md overflow-y-auto outline-none bg-adm-surface text-adm-ink border-l border-adm-line shadow-[-24px_0_48px_-24px_rgba(2,8,23,0.35)] p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] text-adm-muted">{datasetLabel(dataset, lang)}</p>
            <h2 id={titleId} className="text-[17px] font-bold tracking-[-0.01em]">{t(lang, 'Chi tiết dòng', 'Row detail')}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={t(lang, 'Đóng', 'Close')} className="p-1.5 rounded-lg text-adm-muted hover:text-adm-ink hover:bg-adm-raised cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent">
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>
        <dl className="divide-y divide-adm-line border-y border-adm-line">
          {columns.map((c, i) => {
            const raw = row[i];
            const text = formatCell(c, raw, { spec, cols: columns, row }, lang);
            const locked = raw === null && dataset === 'jobs' && c.column === 'title';
            return (
              <div key={c.key} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2.5">
                <dt className="text-[12px] text-adm-muted pt-0.5">{columnLabel(dataset, c.column ?? c.key, lang)}</dt>
                <dd className={`text-[13px] break-all ${c.type === 'number' ? 'font-mono' : 'font-semibold'}`}>
                  {c.type === 'id' && raw !== null ? <CopyValue value={raw} lang={lang} />
                    : raw !== null && c.column?.endsWith('status') ? (
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[12px] font-semibold ${TONE[toneOf(raw)].pill}`}>
                        <span aria-hidden className={`w-1.5 h-1.5 rounded-full ${TONE[toneOf(raw)].dot}`} />{text}
                      </span>
                    ) : <>
                    {locked && <Lock className="inline w-3.5 h-3.5 mr-1 text-adm-muted" aria-hidden />}{text}
                  </>}
                </dd>
              </div>
            );
          })}
        </dl>
        {jobId && <CloseJob jobId={jobId} lang={lang} onDone={onClose} />}
        {actions}
      </motion.div>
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
    <section className="space-y-2">
      <label className="block space-y-1">
        <span className="text-[12px] font-semibold text-adm-muted">{t(lang, 'Lý do đóng (bắt buộc)', 'Reason for closing (required)')}</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          rows={2}
          className="w-full rounded-xl border border-adm-line bg-adm-raised p-2.5 text-sm outline-none focus:border-adm-accent focus:ring-4 focus:ring-adm-accent-soft"
        />
      </label>
      {err !== undefined && <ErrorBox lang={lang} error={shownError(err, lang)} />}
      <button type="button" className={DIALOG_BTN.danger} disabled={!trimmed || busy} onClick={submit}>{t(lang, 'Đóng job', 'Close job')}</button>
    </section>
  );
}
