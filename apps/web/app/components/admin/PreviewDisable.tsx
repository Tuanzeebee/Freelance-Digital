'use client';
// Moderator stop for an asset's watermarked previews (D-17 C-5): reason required (5–500 characters),
// who, when and why are recorded by asset-service, every viewing key is revoked at once.
import React, { useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { disablePreview, listPreviews, previewKeys } from '../../../lib/previews';
import { DIALOG_BTN } from '../project-ui/Dialog';
import { ErrorBox, t, type Lang } from '../marketplace/ui';
import { shownError } from './DataTable';

const MIN = 5;
const MAX = 500;

export function PreviewDisable({ assetId, lang }: { assetId: string; lang: Lang }) {
  const qc = useQueryClient();
  const reasonId = useId();
  // 404 while previews are off: nothing to show.
  const q = useQuery({ queryKey: previewKeys.list(assetId), queryFn: () => listPreviews(assetId), retry: false });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>();
  const live = (q.data ?? []).filter((p) => p.status !== 'FAILED' && p.status !== 'DISABLED');
  if (!live.length) return null;
  const n = [...reason.trim()].length;
  const valid = n >= MIN && n <= MAX;

  const stop = async (pid: string) => {
    setBusy(pid);
    setErr(undefined);
    try {
      await disablePreview(assetId, pid, reason.trim());
      setReason('');
      await qc.invalidateQueries({ queryKey: previewKeys.list(assetId) });
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-2 pt-4 border-t border-slate-200/70 dark:border-slate-800">
      <h3 className="text-xs font-bold">{t(lang, 'Bản xem trước', 'Previews')}</h3>
      <label htmlFor={reasonId} className="block text-xs font-bold">{t(lang, 'Lý do tắt (5–500 ký tự)', 'Reason (5–500 characters)')}</label>
      <textarea id={reasonId} value={reason} onChange={(e) => setReason(e.target.value)} rows={2}
        aria-describedby={`${reasonId}-count`}
        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent p-2 text-sm outline-none focus:border-brand-cobalt" />
      <p id={`${reasonId}-count`} className={`text-[11px] tabular-nums ${n > MAX ? 'text-rose-600' : 'text-slate-500'}`}>{n} / {MAX}</p>
      <ul className="space-y-2">
        {live.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
            <span>
              <span className="font-semibold">{p.strategy === 'images' ? t(lang, 'Trang ảnh', 'Image pages') : 'Workflow'}</span>
              <span className="text-slate-500"> · {p.status}{p.published ? t(lang, ' · đang công khai', ' · public') : ''}</span>
            </span>
            <button type="button" className={DIALOG_BTN.danger} disabled={!valid || busy !== null} onClick={() => stop(p.id)}>
              {t(lang, 'Tắt bản xem trước', 'Disable preview')}
            </button>
          </li>
        ))}
      </ul>
      {err !== undefined && <ErrorBox lang={lang} error={shownError(err, lang)} />}
    </section>
  );
}
