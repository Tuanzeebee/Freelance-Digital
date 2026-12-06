'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

import { ApiError } from '@/lib/api';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, listPreviews, previewErrorText, previewOptions, publishPreview, type PreviewOption, type PreviewStrategy } from '@/lib/previews';

import styles from './upload-asset.module.css';
import { previewTypeName } from './UploadPreviewChoice';
import { type Lang, t } from './ui';

export type AutoResult = 'building' | 'published' | 'unavailable' | 'not_passed' | 'failed' | 'still_building';
/** What happened to one choice; `code` is the API error code of a failure. */
export interface AutoOutcome { strategy: PreviewStrategy; result: AutoResult; code?: string }

const PASSED = ['PASSED', 'REGISTERING', 'REGISTERED'];
const BLOCKED = ['HOLD', 'REJECTED', 'UPLOAD_FAILED', 'FAILED', 'ABANDONED'];
const ERR = (e: unknown) => (e instanceof ApiError ? e.code : 'NETWORK');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TIMING = { pollMs: 3000, limitMs: 10 * 60_000 };

/** The choices of an asset still being built, kept in this tab so a reload resumes them. */
const savedKey = (assetId: string) => `prova_upload_previews:${assetId}`;
function readSaved(assetId: string): PreviewChoice[] {
  try { return JSON.parse(sessionStorage.getItem(savedKey(assetId)) ?? '[]'); } catch { return []; }
}

/** Tries for `NOT_YET_TRIES` polls: right after PASSED the server may not have stored the bundle's tree yet (422). */
const NOT_YET_TRIES = 10;

/** Creates each choice; the server's options are the authority. 409 = one of that type exists already. */
async function startAll(assetId: string, choices: PreviewChoice[], pollMs: number, alive: () => boolean): Promise<AutoOutcome[]> {
  let options: PreviewOption[] | undefined;
  let optionsError: string | undefined;
  for (let i = 1; ; i++) {
    try {
      options = await previewOptions(assetId);
      break;
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && i < NOT_YET_TRIES && alive()) { await sleep(pollMs); continue; }
      if (!(e instanceof ApiError && e.status === 404)) optionsError = ERR(e);
      break;
    }
  }
  const out: AutoOutcome[] = [];
  for (const c of choices) { // one at a time: one render job per strategy, no burst
    if (optionsError) { out.push({ strategy: c.strategy, result: 'failed', code: optionsError }); continue; }
    const offered = options?.find((o) => o.strategy === c.strategy && o.source_paths.length > 0);
    if (!offered) { out.push({ strategy: c.strategy, result: 'unavailable' }); continue; }
    const path = offered.source_paths.includes(c.path) ? c.path : offered.source_paths[0];
    try {
      await (c.strategy === 'site' ? createSitePreview(assetId, path) : createPreview(assetId, c.strategy, path));
      out.push({ strategy: c.strategy, result: 'building' });
    } catch (e) {
      out.push(e instanceof ApiError && e.status === 409 ? { strategy: c.strategy, result: 'building' } : { strategy: c.strategy, result: 'failed', code: ERR(e) });
    }
  }
  return out;
}

/** Polls the asset's previews and publishes each one being built as soon as it is READY. */
async function publishWhenReady(assetId: string, out: AutoOutcome[], emit: (o: AutoOutcome[]) => void,
  alive: () => boolean, { pollMs, limitMs }: { pollMs: number; limitMs: number }) {
  const deadline = Date.now() + limitMs;
  for (let first = true; out.some((o) => o.result === 'building'); first = false) {
    if (!first) await sleep(pollMs);
    if (!alive()) return;
    if (Date.now() > deadline) {
      emit(out.map((o) => (o.result === 'building' ? { ...o, result: 'still_building' } : o)));
      return;
    }
    let list;
    try { list = await listPreviews(assetId); } catch { continue; } // a dropped poll is retried
    const next: AutoOutcome[] = [];
    for (const o of out) {
      const p = o.result === 'building' ? list.find((v) => v.strategy === o.strategy) : undefined;
      if (!p) { next.push(o); continue; }
      if (p.published) next.push({ strategy: o.strategy, result: 'published' });
      else if (p.status === 'FAILED' || p.status === 'DISABLED') next.push({ strategy: o.strategy, result: 'failed', code: p.error_code });
      else if (p.status !== 'READY') next.push(o);
      else {
        try {
          await publishPreview(assetId, p.id, p.output_hash ?? '');
          next.push({ strategy: o.strategy, result: 'published' });
        } catch (e) { // rebuilt between list and publish: the next poll sees the new hash
          next.push(e instanceof ApiError && e.code === 'PREVIEW_CHANGED' ? o : { strategy: o.strategy, result: 'failed', code: ERR(e) });
        }
      }
    }
    out = next;
    if (alive()) emit(out);
  }
}

/**
 * The previews chosen in the upload form, which the seller agreed to publish when turning them on:
 * once the bundle passes they are created (once per asset id, whatever the polling does), then each
 * is published as soon as it is built. Only while this page is open (a reload in this tab resumes
 * from sessionStorage); past `limitMs`, or closed, what is left stays a draft for the edit page.
 * `undefined` until the bundle passed or failed.
 */
export function useAutoPreviews(assetId: string | undefined, status: string | undefined, choices: PreviewChoice[],
  timing = TIMING): AutoOutcome[] | undefined {
  const [done, setDone] = useState<{ id: string; outcomes: AutoOutcome[] }>();
  const ran = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { // from upload on: a reload before the end must not lose what the seller agreed to
    if (assetId && choices.length > 0 && ran.current !== assetId) sessionStorage.setItem(savedKey(assetId), JSON.stringify(choices));
  }, [assetId, choices]);

  useEffect(() => { // `ran` makes later runs (new choices, status changes) return at once
    if (!assetId || !status || ran.current === assetId) return;
    const blocked = BLOCKED.includes(status);
    if (!blocked && !PASSED.includes(status)) return;
    ran.current = assetId;
    const picked = choices.length > 0 ? choices : readSaved(assetId);
    const alive = () => mounted.current && ran.current === assetId;
    const emit = (outcomes: AutoOutcome[]) => {
      if (!outcomes.some((o) => o.result === 'building')) sessionStorage.removeItem(savedKey(assetId));
      setDone({ id: assetId, outcomes });
    };
    if (blocked || picked.length === 0) {
      void Promise.resolve().then(() => emit(picked.map((c) => ({ strategy: c.strategy, result: 'not_passed' }))));
      return;
    }
    void startAll(assetId, picked, timing.pollMs, alive).then((started) => {
      if (!alive()) return;
      emit(started);
      return publishWhenReady(assetId, started, emit, alive, timing);
    });
  }, [assetId, status, choices, timing]);

  return done && done.id === assetId ? done.outcomes : undefined;
}

const RESULT: Record<AutoResult, { icon: React.ElementType; text: [string, string] }> = {
  building: { icon: Clock, text: ['Đang dựng…', 'Building…'] },
  published: { icon: CheckCircle2, text: ['Đã công khai', 'Published'] },
  unavailable: { icon: AlertTriangle, text: ['Loại này chưa dùng được trên Prova', 'This type is not available on Prova yet'] },
  not_passed: { icon: AlertTriangle, text: ['Gói chưa qua kiểm định', 'The bundle did not pass its checks'] },
  failed: { icon: XCircle, text: ['Không công khai được', 'Could not be published'] },
  still_building: { icon: AlertTriangle, text: ['Chưa dựng xong, còn là bản nháp', 'Not built yet; still a draft'] },
};
const TO_EDIT: AutoResult[] = ['failed', 'unavailable', 'still_building'];

/**
 * "Tiến độ bản xem trước" under the upload progress: what happened to each preview chosen in
 * the form. No review or publish control of its own: the seller confirmed publishing when turning
 * previews on; the edit page hides, deletes or retries them.
 */
export function UploadPreviewStatus({ lang, outcomes, onOpenEdit }: {
  lang: Lang;
  outcomes: AutoOutcome[] | undefined;
  onOpenEdit: () => void;
}) {
  const id = useId();
  const building = outcomes?.some((o) => o.result === 'building');
  return (
    <section className={styles.section} aria-labelledby={`${id}-h`} data-tour="upload-preview-status">
      <h2 id={`${id}-h`} className="text-base font-bold">{t(lang, 'Tiến độ bản xem trước', 'Preview progress')}</h2>
      <div className={styles.sectionBody}>
        {outcomes === undefined ? (
          <p className={`${styles.previewNote} flex items-center gap-2`}>
            <Clock className="w-4 h-4 shrink-0" aria-hidden />
            {t(lang, 'Đang chờ kiểm định xong để bắt đầu dựng…', 'Waiting for the checks to finish before building…')}
          </p>
        ) : outcomes.length > 0 && (
          <ul className={styles.previewOutcomes} aria-live="polite">
            {outcomes.map((o) => {
              const Icon = RESULT[o.result].icon;
              return (
                <li key={o.strategy} data-result={o.result}>
                  <Icon aria-hidden />
                  <span>
                    <strong className="font-semibold">{previewTypeName(lang, o.strategy)}</strong>{': '}{t(lang, ...RESULT[o.result].text)}
                    {o.result === 'failed' && <small>{previewErrorText(lang, o.code)}</small>}
                    {TO_EDIT.includes(o.result) && <>{' '}<button type="button" className={styles.previewLink} onClick={onOpenEdit}>{t(lang, 'Mở trang sửa', 'Open the edit page')}</button></>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {building && <p className={styles.previewNote}>{t(lang,
          'Giữ trang này mở đến khi dựng xong để bản xem trước tự công khai. Nếu đóng trang, bạn công khai sau ở trang sửa.',
          'Keep this page open until they are built so they publish on their own. If you close it, publish them later from the edit page.')}</p>}
      </div>
    </section>
  );
}
