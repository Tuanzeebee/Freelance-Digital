'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, previewKeys, previewOptions, type PreviewOption, type PreviewStrategy } from '@/lib/previews';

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
 */
export function useStartPreviews(assetId: string | undefined, status: string | undefined, choices: PreviewChoice[]): StartOutcome[] | undefined {
  const qc = useQueryClient();
  const [done, setDone] = useState<{ id: string; outcomes: StartOutcome[] }>();
  const ran = useRef<string>();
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
    void startAll(assetId, picked).then((outcomes) => {
      setDone({ id: assetId, outcomes });
      void qc.invalidateQueries({ queryKey: previewKeys.list(assetId) });
      void qc.invalidateQueries({ queryKey: previewKeys.options(assetId) });
    });
  }, [assetId, status, qc]);

  return done?.id === assetId ? done.outcomes : undefined;
}
