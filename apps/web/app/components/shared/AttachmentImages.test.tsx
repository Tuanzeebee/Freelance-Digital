import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Attachment } from '@/lib/jobs';

import { AttachmentImages } from './AttachmentImages';

const img = (id: string): Attachment => ({
  id, job_id: 'j1', filename: `${id}.png`, size_bytes: 10, mime_type: 'image/png', scan_status: 'clean',
  reject_reason: '', scanned_at: null, created_at: '', purpose: 'brief', moderation: 'approved',
});
const busy = () => new Response(JSON.stringify({ success: false, data: null, error: { code: 'SCAN_UNAVAILABLE', message: 'busy' } }),
  { status: 503, headers: { 'Content-Type': 'application/json' } });
const png = () => new Response(new Blob(['png'], { type: 'image/png' }), { status: 200 });

function withQuery(ui: React.ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

// IntersectionObserver that reports nothing until a test calls show().
let observed: { cb: IntersectionObserverCallback; el: Element }[] = [];
const show = () => act(() => observed.forEach(({ cb, el }) => cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], {} as IntersectionObserver)));

beforeEach(() => {
  observed = [];
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private cb: IntersectionObserverCallback) {}
    observe(el: Element) { observed.push({ cb: this.cb, el }); }
    disconnect() {}
  });
  let n = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:img${++n}`, revokeObjectURL: () => undefined }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AttachmentImages', () => {
  it('does not fetch until the thumbnail is visible', async () => {
    const fetchMock = vi.fn(async () => png());
    vi.stubGlobal('fetch', fetchMock);
    withQuery(<AttachmentImages lang="EN" jobId="j1" items={[img('a1')]} onDownload={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    show();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/v1/jobs/j1/attachments/a1/content', expect.anything()));
    expect((await screen.findByRole('img', { name: 'a1.png' })).getAttribute('src')).toBe('blob:img1');
  });

  it('retries SCAN_UNAVAILABLE and finally shows the image', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(busy()).mockResolvedValueOnce(busy()).mockResolvedValue(png());
    vi.stubGlobal('fetch', fetchMock);
    withQuery(<AttachmentImages lang="EN" jobId="j1" items={[img('a1')]} onDownload={vi.fn()} />);
    show();
    expect(await screen.findByRole('img', { name: 'a1.png' }, { timeout: 4000 })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens the large view and downloads from it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => png()));
    const onDownload = vi.fn();
    withQuery(<AttachmentImages lang="EN" jobId="j1" items={[img('a1'), img('a2')]} onDownload={onDownload} />);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Open a2.png' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('img')?.getAttribute('alt')).toBe('a2.png');
    fireEvent.click(screen.getByRole('button', { name: 'Download a2.png' }));
    expect(onDownload).toHaveBeenCalledWith(expect.objectContaining({ id: 'a2' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('falls back to the file name and a download button when the image cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false, data: null, error: { code: 'NOT_FOUND', message: 'x' } }),
      { status: 404, headers: { 'Content-Type': 'application/json' } })));
    const onDownload = vi.fn();
    withQuery(<AttachmentImages lang="EN" jobId="j1" items={[img('a1')]} onDownload={onDownload} />);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Download a1.png' }));
    expect(onDownload).toHaveBeenCalled();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
