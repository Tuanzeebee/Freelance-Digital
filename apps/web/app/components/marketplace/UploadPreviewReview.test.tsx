import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, previewKeys, previewOptions, type PreviewOption } from '@/lib/previews';

import { useStartPreviews } from './UploadPreviewReview';

vi.mock('@/lib/previews', async (orig) => ({
  ...(await orig<typeof import('@/lib/previews')>()),
  previewOptions: vi.fn(), createPreview: vi.fn(), createSitePreview: vi.fn(),
}));
vi.mock('./PreviewManager', () => ({ PreviewManager: () => null }));

const DECK = 'prova-smoke-deck/prova-smoke-deck.pptx';
const OPTIONS: PreviewOption[] = [
  { strategy: 'images', count: 0, source_paths: [] },
  { strategy: 'office', count: 1, source_paths: [DECK] },
  { strategy: 'pdf', count: 2, source_paths: ['kit/a.pdf', 'kit/b.pdf'] },
  { strategy: 'site', count: 1, source_paths: ['react-todo-demo/dist/'] },
];
const office: PreviewChoice = { strategy: 'office', path: DECK };
const site: PreviewChoice = { strategy: 'site', path: 'react-todo-demo/dist/' };

let qc: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const start = (status: string | undefined, choices: PreviewChoice[], assetId: string | undefined = 'a1') =>
  renderHook((p: { status?: string; choices: PreviewChoice[]; assetId?: string }) => useStartPreviews(p.assetId, p.status, p.choices),
    { wrapper, initialProps: { status, choices, assetId } });

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(previewOptions).mockResolvedValue(OPTIONS);
  vi.mocked(createPreview).mockResolvedValue({} as never);
  vi.mocked(createSitePreview).mockResolvedValue({} as never);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('useStartPreviews', () => {
  it('waits while the bundle is uploading or scanning', async () => {
    const { result } = start('DETECTING', [office]);
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toBeUndefined();
    expect(previewOptions).not.toHaveBeenCalled();
  });

  it('starts each choice once the bundle passes', async () => {
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'started' }]));
    expect(previewOptions).toHaveBeenCalledWith('a1');
    expect(createPreview).toHaveBeenCalledWith('a1', 'office', DECK);
  });

  it('runs once per asset across re-renders and later states, also when first seen registered', async () => {
    const { result, rerender } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toBeDefined());
    for (const status of ['PASSED', 'PASSED', 'REGISTERING', 'REGISTERED', 'REGISTERED']) rerender({ status, choices: [office], assetId: 'a1' });
    await new Promise((r) => setTimeout(r, 20));
    expect(previewOptions).toHaveBeenCalledTimes(1);
    expect(createPreview).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    const late = start('REGISTERED', [office], 'a2');
    await waitFor(() => expect(late.result.current).toBeDefined());
    expect(createPreview).toHaveBeenCalledTimes(1);
  });

  it('falls back to the server first path when the chosen one is not offered', async () => {
    const { result } = start('PASSED', [{ strategy: 'pdf', path: 'other/c.pdf' }]);
    await waitFor(() => expect(result.current).toBeDefined());
    expect(createPreview).toHaveBeenCalledWith('a1', 'pdf', 'kit/a.pdf');
  });

  it('a strategy the server does not offer, or previews off, is unavailable', async () => {
    const { result } = start('PASSED', [{ strategy: 'workflow', path: 'w.json' }, { strategy: 'images', path: 'a.png' }]);
    await waitFor(() => expect(result.current).toEqual([
      { strategy: 'workflow', result: 'unavailable' }, { strategy: 'images', result: 'unavailable' },
    ]));
    expect(createPreview).not.toHaveBeenCalled();

    vi.mocked(previewOptions).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'off'));
    const off = start('PASSED', [office], 'a3');
    await waitFor(() => expect(off.result.current).toEqual([{ strategy: 'office', result: 'unavailable' }]));
  });

  it('409 means a preview of that type already exists; other errors keep their code', async () => {
    vi.mocked(createPreview).mockRejectedValueOnce(new ApiError(409, 'PREVIEW_EXISTS', 'exists'))
      .mockRejectedValueOnce(new ApiError(422, 'PREVIEW_NOT_PREVIEWABLE', 'no'));
    const { result } = start('PASSED', [office, { strategy: 'pdf', path: 'kit/a.pdf' }]);
    await waitFor(() => expect(result.current).toEqual([
      { strategy: 'office', result: 'exists' },
      { strategy: 'pdf', result: 'failed', code: 'PREVIEW_NOT_PREVIEWABLE' },
    ]));
  });

  it('a site goes to createSitePreview with its root; no site choice never calls it', async () => {
    const { result } = start('PASSED', [office, site]);
    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(createSitePreview).toHaveBeenCalledWith('a1', 'react-todo-demo/dist/');

    vi.clearAllMocks();
    vi.mocked(previewOptions).mockResolvedValue(OPTIONS);
    const only = start('PASSED', [office], 'a4');
    await waitFor(() => expect(only.result.current).toBeDefined());
    expect(createSitePreview).not.toHaveBeenCalled();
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

  it('refreshes the preview list so the review shows what was started', async () => {
    const spy = vi.spyOn(qc, 'invalidateQueries');
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toBeDefined());
    expect(spy).toHaveBeenCalledWith({ queryKey: previewKeys.list('a1') });
  });
});
