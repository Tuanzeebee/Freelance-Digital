import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, listPreviews, previewOptions, publishPreview, type PreviewOption } from '@/lib/previews';

import { useUploadPreviews } from './useUploadPreviews';

vi.mock('@/lib/previews', async (orig) => ({
  ...(await orig<typeof import('@/lib/previews')>()),
  previewOptions: vi.fn(), createPreview: vi.fn(), createSitePreview: vi.fn(), listPreviews: vi.fn(), publishPreview: vi.fn(),
}));

const DECK = 'prova-smoke-deck/prova-smoke-deck.pptx';
const OPTIONS: PreviewOption[] = [
  { strategy: 'images', count: 0, source_paths: [] },
  { strategy: 'office', count: 1, source_paths: [DECK] },
  { strategy: 'pdf', count: 2, source_paths: ['kit/a.pdf', 'kit/b.pdf'] },
  { strategy: 'site', count: 1, source_paths: ['react-todo-demo/dist/'] },
];
const office: PreviewChoice = { strategy: 'office', path: DECK };
const site: PreviewChoice = { strategy: 'site', path: 'react-todo-demo/dist/' };

/** assetId null = no asset yet (a default parameter would swallow undefined). */
const start = (status: string | undefined, choices: PreviewChoice[], assetId: string | null = 'a1') =>
  renderHook((p: { status?: string; choices: PreviewChoice[]; assetId?: string }) => useUploadPreviews(p.assetId, p.status, p.choices, 5),
    { initialProps: { status, choices, assetId: assetId ?? undefined } });

beforeEach(() => {
  vi.mocked(previewOptions).mockResolvedValue(OPTIONS);
  vi.mocked(createPreview).mockResolvedValue({} as never);
  vi.mocked(createSitePreview).mockResolvedValue({} as never);
});
afterEach(() => {
  cleanup();
  expect(listPreviews).not.toHaveBeenCalled(); // the server publishes: the page never polls or publishes
  expect(publishPreview).not.toHaveBeenCalled();
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe('useUploadPreviews', () => {
  it('no asset yet, or still scanning: nothing', async () => {
    expect(start(undefined, [office], null).result.current).toBeUndefined();
    const { result } = start('DETECTING', [office]);
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toBeUndefined();
    expect(previewOptions).not.toHaveBeenCalled();
  });

  it('once the bundle passes, creates each choice for the server to publish when built', async () => {
    const { result } = start('PASSED', [office, site]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'started' }, { strategy: 'site', result: 'started' }]));
    expect(createPreview).toHaveBeenCalledWith('a1', 'office', DECK, true);
    expect(createSitePreview).toHaveBeenCalledWith('a1', 'react-todo-demo/dist/', true);
  });

  it('runs once per asset across re-renders and later states', async () => {
    const { result, rerender } = start('PASSED', [office]);
    for (const status of ['PASSED', 'REGISTERING', 'REGISTERED']) rerender({ status, choices: [office], assetId: 'a1' });
    await waitFor(() => expect(result.current).toBeDefined());
    await new Promise((r) => setTimeout(r, 20));
    expect(previewOptions).toHaveBeenCalledTimes(1);
    expect(createPreview).toHaveBeenCalledTimes(1);
  });

  it('409: one of that type exists already', async () => {
    vi.mocked(createPreview).mockRejectedValueOnce(new ApiError(409, 'PREVIEW_EXISTS', 'exists'));
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'exists' }]));
  });

  it('falls back to the server first path when the chosen one is not offered', async () => {
    const { result } = start('PASSED', [{ strategy: 'pdf', path: 'other/c.pdf' }]);
    await waitFor(() => expect(result.current).toBeDefined());
    expect(createPreview).toHaveBeenCalledWith('a1', 'pdf', 'kit/a.pdf', true);
  });

  it('a strategy the server does not offer, or previews off, is unavailable', async () => {
    const { result } = start('PASSED', [{ strategy: 'workflow', path: 'w.json' }]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'workflow', result: 'unavailable' }]));
    vi.mocked(previewOptions).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'off'));
    const off = start('PASSED', [office], 'a3');
    await waitFor(() => expect(off.result.current).toEqual([{ strategy: 'office', result: 'unavailable' }]));
    expect(createPreview).not.toHaveBeenCalled();
  });

  it('right after PASSED the server may not list the bundle yet (422): asks again, then starts', async () => {
    vi.mocked(previewOptions).mockRejectedValueOnce(new ApiError(422, 'NOT_PREVIEWABLE', 'not yet'))
      .mockRejectedValueOnce(new ApiError(422, 'NOT_PREVIEWABLE', 'not yet'));
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'started' }]));
    expect(previewOptions).toHaveBeenCalledTimes(3);
  });

  it('a bundle that stays not previewable fails with that code after a few tries', async () => {
    vi.mocked(previewOptions).mockRejectedValue(new ApiError(422, 'NOT_PREVIEWABLE', 'no'));
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'failed', code: 'NOT_PREVIEWABLE' }]));
    expect(createPreview).not.toHaveBeenCalled();
  });

  it('a refused create keeps its code', async () => {
    vi.mocked(createPreview).mockRejectedValueOnce(new ApiError(429, 'PREVIEW_QUOTA', 'quota'));
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'failed', code: 'PREVIEW_QUOTA' }]));
  });

  it('survives a reload: the choices are kept for the asset in this tab and resumed without the form', async () => {
    const before = start('DETECTING', [office], 'a7');
    await new Promise((r) => setTimeout(r, 10));
    before.unmount(); // the page reloads while the bundle is checked: the form comes back with the switch off
    const after = start('PASSED', [], 'a7');
    await waitFor(() => expect(after.result.current).toEqual([{ strategy: 'office', result: 'started' }]));
    expect(createPreview).toHaveBeenCalledWith('a7', 'office', DECK, true);
    expect(sessionStorage.getItem('prova_upload_previews:a7')).toBeNull(); // done: nothing left to resume
  });

  it('a bundle that did not pass: no call, every choice says so', async () => {
    for (const status of ['HOLD', 'FAILED', 'REJECTED']) {
      const { result } = start(status, [office, site], `x-${status}`);
      await waitFor(() => expect(result.current).toEqual([
        { strategy: 'office', result: 'not_passed' }, { strategy: 'site', result: 'not_passed' },
      ]));
    }
    expect(previewOptions).not.toHaveBeenCalled();
  });

  it('no choice: nothing to do', async () => {
    const { result } = start('PASSED', []);
    await waitFor(() => expect(result.current).toEqual([]));
    expect(previewOptions).not.toHaveBeenCalled();
  });
});
