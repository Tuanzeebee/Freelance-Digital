import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, previewErrorText, previewKeys, previewOptions, type PreviewOption } from '@/lib/previews';

import type { Asset } from '@/lib/assets';

import { UploadPreviewReview, useStartPreviews } from './UploadPreviewReview';

vi.mock('@/lib/previews', async (orig) => ({
  ...(await orig<typeof import('@/lib/previews')>()),
  previewOptions: vi.fn(), createPreview: vi.fn(), createSitePreview: vi.fn(),
}));
vi.mock('./PreviewManager', () => ({ PreviewManager: ({ asset }: { asset: { id: string } }) => <div data-testid="preview-manager">{asset.id}</div> }));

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
/** assetId null = no asset yet (a default parameter would swallow undefined). */
const start = (status: string | undefined, choices: PreviewChoice[], assetId: string | null = 'a1') =>
  renderHook((p: { status?: string; choices: PreviewChoice[]; assetId?: string }) => useStartPreviews(p.assetId, p.status, p.choices),
    { wrapper, initialProps: { status, choices, assetId: assetId ?? undefined } });

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(previewOptions).mockResolvedValue(OPTIONS);
  vi.mocked(createPreview).mockResolvedValue({} as never);
  vi.mocked(createSitePreview).mockResolvedValue({} as never);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('useStartPreviews', () => {
  it('no asset yet: nothing, and no crash', () => {
    const { result } = start(undefined, [office], null);
    expect(result.current).toBeUndefined();
    expect(previewOptions).not.toHaveBeenCalled();
  });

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
});

describe('UploadPreviewReview', () => {
  const asset = { id: 'a1', status: 'PASSED', sale_status: 'DRAFT' } as unknown as Asset;
  const view = (outcomes: Parameters<typeof UploadPreviewReview>[0]['outcomes'], onLater = vi.fn(), onOpenEdit = vi.fn()) =>
    render(<QueryClientProvider client={qc}><UploadPreviewReview lang="VN" asset={asset} outcomes={outcomes} onLater={onLater} onOpenEdit={onOpenEdit} /></QueryClientProvider>);

  it('lists what happened to each choice above the preview manager', () => {
    view([
      { strategy: 'office', result: 'started' }, { strategy: 'pdf', result: 'exists' },
      { strategy: 'workflow', result: 'unavailable' }, { strategy: 'images', result: 'not_passed' },
      { strategy: 'site', result: 'failed', code: 'PREVIEW_NOT_PREVIEWABLE' },
    ]);
    expect(screen.getByRole('heading', { name: 'Xem lại bản xem trước' })).toBeTruthy();
    for (const text of ['Đã bắt đầu dựng', 'Đã có bản xem trước loại này', 'Loại này chưa dùng được trên Prova', 'Gói chưa qua kiểm định']) {
      expect(screen.getByText(new RegExp(text))).toBeTruthy();
    }
    expect(screen.getByTestId('preview-manager').textContent).toBe('a1');
  });

  it('a failed start shows the API error text', () => {
    view([{ strategy: 'site', result: 'failed', code: 'PREVIEW_NOT_PREVIEWABLE' }]);
    expect(screen.getByText(previewErrorText('VN', 'PREVIEW_NOT_PREVIEWABLE'))).toBeTruthy();
  });

  it('"Để sau" hides it; failed and unavailable rows link to the edit page', () => {
    const onLater = vi.fn();
    const onOpenEdit = vi.fn();
    view([{ strategy: 'office', result: 'started' }, { strategy: 'workflow', result: 'unavailable' }, { strategy: 'pdf', result: 'failed', code: 'X' }], onLater, onOpenEdit);
    const links = screen.getAllByRole('button', { name: /Thử lại ở trang sửa/ });
    expect(links).toHaveLength(2);
    fireEvent.click(links[0]);
    expect(onOpenEdit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(onLater).toHaveBeenCalledTimes(1);
  });

  it('refreshes the preview list and options once previews were started', () => {
    const spy = vi.spyOn(qc, 'invalidateQueries');
    view([{ strategy: 'office', result: 'started' }]);
    expect(spy).toHaveBeenCalledWith({ queryKey: previewKeys.list('a1') });
    expect(spy).toHaveBeenCalledWith({ queryKey: previewKeys.options('a1') });
  });

  it('the hook itself needs no QueryClient (the upload form renders it without one)', async () => {
    const { result } = renderHook(() => useStartPreviews('a9', 'PASSED', [office]));
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'started' }]));
  });

  it('before the bundle passes it waits and offers no publish control of its own', () => {
    view(undefined);
    expect(screen.getByText(/Đang chờ kiểm định xong/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Công khai/ })).toBeNull();
  });
});
