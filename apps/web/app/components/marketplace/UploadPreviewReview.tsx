'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

import { ApiError } from '@/lib/api';
import type { Asset } from '@/lib/assets';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, previewErrorText, previewKeys, previewOptions, type PreviewOption, type PreviewStrategy } from '@/lib/previews';

import { PreviewManager } from './PreviewManager';
import styles from './upload-asset.module.css';
import { previewTypeName } from './UploadPreviewChoice';
import { Button, type Lang, t } from './ui';

export type StartResult = 'started' | 'exists' | 'unavailable' | 'not_passed' | 'failed';
/** What happened to one choice; `code` is the API error code of a failed start. */
export interface StartOutcome { strategy: PreviewStrategy; result: StartResult; code?: string }

const PASSED = ['PASSED', 'REGISTERING', 'REGISTERED'];
const BLOCKED = ['HOLD', 'REJECTED', 'UPLOAD_FAILED', 'FAILED', 'ABANDONED'];

async function startAll(assetId: string, choices: PreviewChoice[]): Promise<StartOutcome[]> {
  let options: PreviewOption[] | undefined;
  let optionsError: string | undefined;
  try {
    options = await previewOptions(assetId);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) optionsError = e instanceof ApiError ? e.code : 'NETWORK';
  }
  const out: StartOutcome[] = [];
  for (const c of choices) { // one at a time: one render job per strategy, no burst
    if (optionsError) { out.push({ strategy: c.strategy, result: 'failed', code: optionsError }); continue; }
    const offered = options?.find((o) => o.strategy === c.strategy && o.source_paths.length > 0);
    if (!offered) { out.push({ strategy: c.strategy, result: 'unavailable' }); continue; }
    const path = offered.source_paths.includes(c.path) ? c.path : offered.source_paths[0];
    try {
      await (c.strategy === 'site' ? createSitePreview(assetId, path) : createPreview(assetId, c.strategy, path));
      out.push({ strategy: c.strategy, result: 'started' });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) out.push({ strategy: c.strategy, result: 'exists' });
      else out.push({ strategy: c.strategy, result: 'failed', code: e instanceof ApiError ? e.code : 'NETWORK' });
    }
  }
  return out;
}

/**
 * Starts the previews chosen in the upload form once the bundle has passed its checks (spec
 * 2026-12-05 §3.2): once per asset id, whatever the polling does, with the server's options as the
 * authority. `undefined` until it has run; a bundle that did not pass gets `not_passed` and no call.
 * Needs no QueryClient: the upload form renders it outside one; UploadPreviewReview refreshes the cache.
 */
export function useStartPreviews(assetId: string | undefined, status: string | undefined, choices: PreviewChoice[]): StartOutcome[] | undefined {
  const [done, setDone] = useState<{ id: string; outcomes: StartOutcome[] }>();
  const ran = useRef<string | undefined>(undefined);
  const latest = useRef(choices);
  latest.current = choices;

  useEffect(() => {
    if (!assetId || !status || ran.current === assetId) return;
    const blocked = BLOCKED.includes(status);
    if (!blocked && !PASSED.includes(status)) return;
    ran.current = assetId;
    const picked = latest.current;
    if (blocked || picked.length === 0) {
      setDone({ id: assetId, outcomes: picked.map((c) => ({ strategy: c.strategy, result: 'not_passed' })) });
      return;
    }
    void startAll(assetId, picked).then((outcomes) => setDone({ id: assetId, outcomes }));
  }, [assetId, status]);

  return done && done.id === assetId ? done.outcomes : undefined;
}

const RESULT: Record<StartResult, { icon: React.ElementType; text: [string, string] }> = {
  started: { icon: CheckCircle2, text: ['Đã bắt đầu dựng', 'Build started'] },
  exists: { icon: CheckCircle2, text: ['Đã có bản xem trước loại này', 'A preview of this type already exists'] },
  unavailable: { icon: AlertTriangle, text: ['Loại này chưa dùng được trên Prova', 'This type is not available on Prova yet'] },
  not_passed: { icon: AlertTriangle, text: ['Gói chưa qua kiểm định', 'The bundle did not pass its checks'] },
  failed: { icon: XCircle, text: ['Không tạo được', 'Could not be started'] },
};

/**
 * "Xem lại bản xem trước" at the end of the upload form (spec 2026-12-05 §3.3): what happened to
 * each choice, then the asset's PreviewManager, which alone builds, reviews and publishes (its
 * Publish dialog is the seller's confirmation). "Để sau" leaves everything unpublished.
 */
export function UploadPreviewReview({ lang, asset, outcomes, onLater, onOpenEdit }: {
  lang: Lang;
  asset: Asset;
  outcomes: StartOutcome[] | undefined;
  onLater: () => void;
  onOpenEdit: () => void;
}) {
  const id = useId();
  const qc = useQueryClient();
  const started = outcomes?.some((o) => o.result === 'started' || o.result === 'exists');
  useEffect(() => { // the manager may hold a list fetched before these previews existed
    if (!started) return;
    void qc.invalidateQueries({ queryKey: previewKeys.list(asset.id) });
    void qc.invalidateQueries({ queryKey: previewKeys.options(asset.id) });
  }, [started, asset.id, qc]);
  return (
    <section className={styles.section} aria-labelledby={`${id}-h`} data-tour="upload-preview-review">
      <h2 id={`${id}-h`} className="text-base font-bold">{t(lang, 'Xem lại bản xem trước', 'Review your previews')}</h2>
      <div className={styles.sectionBody}>
        <p className={styles.sectionIntro}>{t(lang,
          'Xem từng trang hoặc chạy thử, rồi bấm Công khai. Bản xem trước chưa công khai thì người mua không thấy; bạn cũng làm được việc này sau ở trang sửa.',
          'Look through each page or try the site, then press Publish. Buyers see nothing until you publish; you can also do this later from the edit page.')}</p>
        {outcomes === undefined ? (
          <p className={`${styles.previewNote} flex items-center gap-2`}>
            <Clock className="w-4 h-4 shrink-0" aria-hidden />
            {t(lang, 'Đang chờ kiểm định xong để bắt đầu dựng…', 'Waiting for the checks to finish before building…')}
          </p>
        ) : outcomes.length > 0 && (
          <ul className={styles.previewOutcomes}>
            {outcomes.map((o) => {
              const Icon = RESULT[o.result].icon;
              const retry = o.result === 'failed' || o.result === 'unavailable';
              return (
                <li key={o.strategy} data-result={o.result}>
                  <Icon aria-hidden />
                  <span>
                    <strong className="font-semibold">{previewTypeName(lang, o.strategy)}</strong>{': '}{t(lang, ...RESULT[o.result].text)}
                    {o.result === 'failed' && <small>{previewErrorText(lang, o.code)}</small>}
                    {retry && <button type="button" className={styles.previewLink} onClick={onOpenEdit}>{t(lang, 'Thử lại ở trang sửa', 'Try again from the edit page')}</button>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {outcomes !== undefined && <PreviewManager lang={lang} asset={asset} />}
        <div className="flex justify-end">
          <Button variant="secondary" size="sm" onClick={onLater}>{t(lang, 'Để sau', 'Later')}</Button>
        </div>
      </div>
    </section>
  );
}
