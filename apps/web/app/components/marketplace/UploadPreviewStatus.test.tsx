import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import type { PreviewChoice } from '@/lib/previewDetect';
import { createPreview, createSitePreview, listPreviews, previewErrorText, previewOptions, publishPreview, type PreviewOption, type PreviewView } from '@/lib/previews';

import { UploadPreviewStatus, useAutoPreviews } from './UploadPreviewStatus';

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
const view = (strategy: PreviewView['strategy'], status: PreviewView['status'], extra: Partial<PreviewView> = {}): PreviewView =>
  ({ id: `p-${strategy}`, strategy, status, pages: [], labels: 'names', watermark: true, output_hash: `h-${strategy}`, ...extra });

const FAST = { pollMs: 5, limitMs: 2000 };
/** assetId null = no asset yet (a default parameter would swallow undefined). */
const start = (status: string | undefined, choices: PreviewChoice[], assetId: string | null = 'a1', opts = FAST) =>
  renderHook((p: { status?: string; choices: PreviewChoice[]; assetId?: string }) => useAutoPreviews(p.assetId, p.status, p.choices, opts),
    { initialProps: { status, choices, assetId: assetId ?? undefined } });

beforeEach(() => {
  vi.mocked(previewOptions).mockResolvedValue(OPTIONS);
  vi.mocked(createPreview).mockResolvedValue({} as never);
  vi.mocked(createSitePreview).mockResolvedValue({} as never);
  vi.mocked(listPreviews).mockResolvedValue([view('office', 'READY'), view('site', 'READY'), view('pdf', 'READY')]);
  vi.mocked(publishPreview).mockImplementation(async (_a, pid) => ({ id: pid, published: true }) as never);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); sessionStorage.clear(); });

describe('useAutoPreviews', () => {
  it('no asset yet, or still scanning: nothing', async () => {
    expect(start(undefined, [office], null).result.current).toBeUndefined();
    const { result } = start('DETECTING', [office]);
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toBeUndefined();
    expect(previewOptions).not.toHaveBeenCalled();
  });

  it('starts each choice once the bundle passes, then publishes it with its output hash when ready', async () => {
    vi.mocked(listPreviews).mockResolvedValueOnce([view('office', 'RENDERING')]);
    const { result } = start('PASSED', [office], 'a1', { pollMs: 300, limitMs: 5000 }); // long enough to see it building
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'building' }]));
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'published' }]));
    expect(createPreview).toHaveBeenCalledWith('a1', 'office', DECK);
    expect(publishPreview).toHaveBeenCalledTimes(1);
    expect(publishPreview).toHaveBeenCalledWith('a1', 'p-office', 'h-office');
  });

  it('runs once per asset across re-renders and later states, and keeps polling through them', async () => {
    vi.mocked(listPreviews).mockResolvedValueOnce([view('office', 'RENDERING')]).mockResolvedValueOnce([view('office', 'RENDERING')]);
    const { result, rerender } = start('PASSED', [office]);
    for (const status of ['PASSED', 'REGISTERING', 'REGISTERED']) rerender({ status, choices: [office], assetId: 'a1' });
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'published' }]));
    expect(previewOptions).toHaveBeenCalledTimes(1);
    expect(createPreview).toHaveBeenCalledTimes(1);
    expect(publishPreview).toHaveBeenCalledTimes(1);
  });

  it('an already published preview is left alone; one that already existed is published too', async () => {
    vi.mocked(createPreview).mockRejectedValueOnce(new ApiError(409, 'PREVIEW_EXISTS', 'exists'));
    vi.mocked(listPreviews).mockResolvedValue([view('office', 'READY'), view('pdf', 'READY', { published: true })]);
    const { result } = start('PASSED', [office, { strategy: 'pdf', path: 'kit/a.pdf' }]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'published' }, { strategy: 'pdf', result: 'published' }]));
    expect(publishPreview).toHaveBeenCalledTimes(1);
    expect(publishPreview).toHaveBeenCalledWith('a1', 'p-office', 'h-office');
  });

  it('a site goes to createSitePreview with its root and is published the same way', async () => {
    const { result } = start('PASSED', [site]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'site', result: 'published' }]));
    expect(createSitePreview).toHaveBeenCalledWith('a1', 'react-todo-demo/dist/');
    expect(publishPreview).toHaveBeenCalledWith('a1', 'p-site', 'h-site');
  });

  it('falls back to the server first path when the chosen one is not offered', async () => {
    const { result } = start('PASSED', [{ strategy: 'pdf', path: 'other/c.pdf' }]);
    await waitFor(() => expect(result.current?.[0].result).toBe('published'));
    expect(createPreview).toHaveBeenCalledWith('a1', 'pdf', 'kit/a.pdf');
  });

  it('right after PASSED the server may not list the bundle yet (422): asks again, then starts', async () => {
    vi.mocked(previewOptions).mockRejectedValueOnce(new ApiError(422, 'NOT_PREVIEWABLE', 'not yet'))
      .mockRejectedValueOnce(new ApiError(422, 'NOT_PREVIEWABLE', 'not yet'));
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'published' }]));
    expect(previewOptions).toHaveBeenCalledTimes(3);
    expect(createPreview).toHaveBeenCalledWith('a1', 'office', DECK);
  });

  it('a bundle that stays not previewable fails with that code after a few tries', async () => {
    vi.mocked(previewOptions).mockRejectedValue(new ApiError(422, 'NOT_PREVIEWABLE', 'no'));
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'failed', code: 'NOT_PREVIEWABLE' }]));
    expect(vi.mocked(previewOptions).mock.calls.length).toBeGreaterThan(1);
    expect(createPreview).not.toHaveBeenCalled();
  });

  it('a strategy the server does not offer, or previews off, is unavailable and never polled', async () => {
    const { result } = start('PASSED', [{ strategy: 'workflow', path: 'w.json' }]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'workflow', result: 'unavailable' }]));
    vi.mocked(previewOptions).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'off'));
    const off = start('PASSED', [office], 'a3');
    await waitFor(() => expect(off.result.current).toEqual([{ strategy: 'office', result: 'unavailable' }]));
    expect(listPreviews).not.toHaveBeenCalled();
    expect(publishPreview).not.toHaveBeenCalled();
  });

  it('a failed start or a failed build keeps its error code and is not published', async () => {
    vi.mocked(createPreview).mockRejectedValueOnce(new ApiError(422, 'PREVIEW_NOT_PREVIEWABLE', 'no'));
    vi.mocked(listPreviews).mockResolvedValue([view('pdf', 'FAILED', { error_code: 'PDF_LIMIT' })]);
    const { result } = start('PASSED', [office, { strategy: 'pdf', path: 'kit/a.pdf' }]);
    await waitFor(() => expect(result.current).toEqual([
      { strategy: 'office', result: 'failed', code: 'PREVIEW_NOT_PREVIEWABLE' },
      { strategy: 'pdf', result: 'failed', code: 'PDF_LIMIT' },
    ]));
    expect(publishPreview).not.toHaveBeenCalled();
  });

  it('a refused publish keeps its code; a changed output is retried on the next poll', async () => {
    vi.mocked(publishPreview).mockRejectedValueOnce(new ApiError(409, 'PREVIEW_CHANGED', 'changed'))
      .mockRejectedValueOnce(new ApiError(422, 'PREVIEW_INVALID_STATE', 'no'));
    const { result } = start('PASSED', [office]);
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'failed', code: 'PREVIEW_INVALID_STATE' }]));
    expect(publishPreview).toHaveBeenCalledTimes(2);
  });

  it('still building when the time limit runs out: says so and stops polling', async () => {
    vi.mocked(listPreviews).mockResolvedValue([view('office', 'RENDERING')]);
    const { result } = start('PASSED', [office], 'a1', { pollMs: 5, limitMs: 30 });
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'still_building' }]));
    const calls = vi.mocked(listPreviews).mock.calls.length;
    await new Promise((r) => setTimeout(r, 40));
    expect(vi.mocked(listPreviews).mock.calls.length).toBe(calls);
  });

  it('stops polling once unmounted', async () => {
    vi.mocked(listPreviews).mockResolvedValue([view('office', 'RENDERING')]);
    const { result, unmount } = start('PASSED', [office], 'a1', { pollMs: 300, limitMs: 5000 });
    await waitFor(() => expect(result.current).toEqual([{ strategy: 'office', result: 'building' }]));
    unmount();
    const calls = vi.mocked(listPreviews).mock.calls.length;
    await new Promise((r) => setTimeout(r, 40));
    expect(vi.mocked(listPreviews).mock.calls.length).toBeLessThanOrEqual(calls + 1);
  });

  it('survives a reload: the choices are kept for the asset in this tab and resumed without the form', async () => {
    const before = start('DETECTING', [office], 'a7');
    await new Promise((r) => setTimeout(r, 10));
    before.unmount(); // the page reloads while the bundle is checked: the form comes back with the switch off
    const after = start('PASSED', [], 'a7');
    await waitFor(() => expect(after.result.current).toEqual([{ strategy: 'office', result: 'published' }]));
    expect(createPreview).toHaveBeenCalledWith('a7', 'office', DECK);
    expect(sessionStorage.getItem('prova_upload_previews:a7')).toBeNull(); // done: nothing left to resume
    expect(start('PASSED', [], 'a8').result.current).toBeUndefined();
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

describe('UploadPreviewStatus', () => {
  const show = (outcomes: Parameters<typeof UploadPreviewStatus>[0]['outcomes'], onOpenEdit = vi.fn()) =>
    render(<UploadPreviewStatus lang="VN" outcomes={outcomes} onOpenEdit={onOpenEdit} />);

  it('says what happened to each choice, with no review or publish step of its own', () => {
    show([
      { strategy: 'office', result: 'published' }, { strategy: 'pdf', result: 'building' },
      { strategy: 'workflow', result: 'unavailable' }, { strategy: 'site', result: 'not_passed' },
    ]);
    expect(screen.getByRole('region', { name: 'Tiến độ bản xem trước' })).toBeTruthy();
    for (const text of ['Đã công khai', 'Đang dựng', 'Loại này chưa dùng được trên Prova', 'Gói chưa qua kiểm định']) {
      expect(screen.getByText(new RegExp(text))).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: /Công khai|Để sau/ })).toBeNull();
  });

  it('while one is building, asks to keep the page open', () => {
    show([{ strategy: 'office', result: 'building' }]);
    expect(screen.getByText(/Giữ trang này mở/)).toBeTruthy();
    cleanup();
    show([{ strategy: 'office', result: 'published' }]);
    expect(screen.queryByText(/Giữ trang này mở/)).toBeNull();
  });

  it('a failure shows the API error text; failed, unavailable and unfinished rows link to the edit page', () => {
    const onOpenEdit = vi.fn();
    show([
      { strategy: 'office', result: 'published' }, { strategy: 'workflow', result: 'unavailable' },
      { strategy: 'pdf', result: 'failed', code: 'PREVIEW_NOT_PREVIEWABLE' }, { strategy: 'site', result: 'still_building' },
    ], onOpenEdit);
    expect(screen.getByText(previewErrorText('VN', 'PREVIEW_NOT_PREVIEWABLE'))).toBeTruthy();
    const links = screen.getAllByRole('button', { name: /trang sửa/ });
    expect(links).toHaveLength(3);
    fireEvent.click(links[0]);
    expect(onOpenEdit).toHaveBeenCalledTimes(1);
  });

  it('before the bundle passes it waits', () => {
    show(undefined);
    expect(screen.getByText(/Đang chờ kiểm định xong/)).toBeTruthy();
  });
});
