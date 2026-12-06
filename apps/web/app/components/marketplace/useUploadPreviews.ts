'use client';

import { useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, previewOptions, type PreviewOption, type PreviewStrategy } from '@/lib/previews';

export type StartResult = 'started' | 'exists' | 'unavailable' | 'not_passed' | 'failed';
/** What happened to one choice; `code` is the API error code of a failure. */
export interface StartOutcome { strategy: PreviewStrategy; result: StartResult; code?: string }

const PASSED = ['PASSED', 'REGISTERING', 'REGISTERED'];
const BLOCKED = ['HOLD', 'REJECTED', 'UPLOAD_FAILED', 'FAILED', 'ABANDONED'];
const ERR = (e: unknown) => (e instanceof ApiError ? e.code : 'NETWORK');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Right after PASSED the server may not have stored the bundle's tree yet (422): asked again this often. */
const NOT_YET_TRIES = 10;

/** The choices of an asset not started yet, kept in this tab so a reload resumes them. */
const savedKey = (assetId: string) => `prova_upload_previews:${assetId}`;
function readSaved(assetId: string): PreviewChoice[] {
  try { return JSON.parse(sessionStorage.getItem(savedKey(assetId)) ?? '[]'); } catch { return []; }
}

/** Creates each choice with auto_publish; the server's options are the authority. */
async function startAll(assetId: string, choices: PreviewChoice[], retryMs: number, alive: () => boolean): Promise<StartOutcome[]> {
  let options: PreviewOption[] | undefined;
  let optionsError: string | undefined;
  for (let i = 1; ; i++) {
    try {
      options = await previewOptions(assetId);
      break;
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && i < NOT_YET_TRIES && alive()) { await sleep(retryMs); continue; }
      if (!(e instanceof ApiError && e.status === 404)) optionsError = ERR(e);
      break;
    }
  }
  const out: StartOutcome[] = [];
  for (const c of choices) { // one at a time: one render job per strategy, no burst
    if (optionsError) { out.push({ strategy: c.strategy, result: 'failed', code: optionsError }); continue; }
    const offered = options?.find((o) => o.strategy === c.strategy && o.source_paths.length > 0);
    if (!offered) { out.push({ strategy: c.strategy, result: 'unavailable' }); continue; }
    const path = offered.source_paths.includes(c.path) ? c.path : offered.source_paths[0];
    try {
      await (c.strategy === 'site' ? createSitePreview(assetId, path, true) : createPreview(assetId, c.strategy, path, true));
      out.push({ strategy: c.strategy, result: 'started' });
    } catch (e) {
      out.push(e instanceof ApiError && e.status === 409 ? { strategy: c.strategy, result: 'exists' } : { strategy: c.strategy, result: 'failed', code: ERR(e) });
    }
  }
  return out;
}

/**
 * The previews chosen in the upload form, which the seller agreed to publish when turning them on
 * (spec 2026-12-05 §3.3, as changed 07/12): once the bundle passes they are created with
 * `auto_publish`, once per asset id; the server publishes each one when it is built, so the seller
 * needs to stay on no page. A reload in this tab before that resumes from sessionStorage.
 * `undefined` until the bundle passed or failed; the outcomes are for tests and logs, not shown.
 */
export function useUploadPreviews(assetId: string | undefined, status: string | undefined, choices: PreviewChoice[],
  retryMs = 3000): StartOutcome[] | undefined {
  const [done, setDone] = useState<{ id: string; outcomes: StartOutcome[] }>();
  const ran = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { // from upload on: a reload before the bundle passes must not lose what the seller agreed to
    if (assetId && choices.length > 0 && ran.current !== assetId) sessionStorage.setItem(savedKey(assetId), JSON.stringify(choices));
  }, [assetId, choices]);

  useEffect(() => { // `ran` makes later runs (new choices, status changes) return at once
    if (!assetId || !status || ran.current === assetId) return;
    const blocked = BLOCKED.includes(status);
    if (!blocked && !PASSED.includes(status)) return;
    ran.current = assetId;
    const picked = choices.length > 0 ? choices : readSaved(assetId);
    const alive = () => mounted.current && ran.current === assetId;
    const run = blocked || picked.length === 0
      ? Promise.resolve(picked.map((c): StartOutcome => ({ strategy: c.strategy, result: 'not_passed' })))
      : startAll(assetId, picked, retryMs, alive);
    void run.then((outcomes) => {
      sessionStorage.removeItem(savedKey(assetId));
      if (alive()) setDone({ id: assetId, outcomes });
    });
  }, [assetId, status, choices, retryMs]);

  return done && done.id === assetId ? done.outcomes : undefined;
}
