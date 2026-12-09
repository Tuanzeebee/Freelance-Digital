import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CONVERTED_NOTE, PREVIEW_NOTE, type PreviewView } from '@/lib/previews';

import { AssetPages, usePreviewTabs } from './AssetPages';
import { PreviewPanel } from './ui';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown, status = 200) => json(status, { success: true, data, error: null });

function withQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pages: PreviewView = {
  id: 'p1', strategy: 'images', labels: 'names', watermark: true, published_at: '2026-12-02T10:00:00Z',
  pages: [{ n: 1, w: 1600, h: 900 }, { n: 2, w: 1600, h: 900 }],
};
const workflow: PreviewView = {
  id: 'p2', strategy: 'workflow', labels: 'generic', watermark: false, published_at: '2026-12-02T10:00:00Z', pages: [],
  graph: { nodes: [{ id: 'a', name: 'Step 1', type: 't', x: 0, y: 0 }], edges: [] },
};
const doc: PreviewView = {
  id: 'p3', strategy: 'pdf', labels: 'names', watermark: true, published_at: '2026-12-02T10:00:00Z',
  pages: [{ n: 1, w: 1600, h: 2263 }, { n: 2, w: 1600, h: 2263 }],
};
const deck: PreviewView = {
  id: 'p4', strategy: 'office', labels: 'names', watermark: true, published_at: '2026-12-04T10:00:00Z',
  pages: [{ n: 1, w: 1600, h: 900 }, { n: 2, w: 1600, h: 900 }, { n: 3, w: 1600, h: 900 }],
};
const tree = { tree: [{ path: 'a.txt', size: 1 }], languages: {}, readme: null };

/** Session calls answered with t1, t2, …; each valid for 15 minutes from the (possibly fake) now. */
function sessions() {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/preview-sessions')) {
      calls.push(url);
      return ok({ token: `t${calls.length}`, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() }, 201);
    }
    return json(404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '' } });
  }));
  return calls;
}

function Tabs({ list }: { list: PreviewView[] | 'off' }) {
  vi.stubGlobal('fetch', vi.fn(async () => (list === 'off'
    ? json(404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '' } })
    : ok({ previews: list, disclaimer_code: 'WATERMARK_NOT_DRM' }))));
  return null;
}
function Panel() {
  const tabs = usePreviewTabs('EN', 'a1');
  return <PreviewPanel lang="EN" preview={tree as never} assetId="a1" {...tabs} />;
}

describe('buyer preview tabs', () => {
  it('show a Live preview tab for a published site, which asks a guest to sign in', async () => {
    const live: PreviewView = { id: 's1', strategy: 'site', labels: 'names', watermark: false, pages: [], published_at: '2026-12-04T10:00:00Z' };
    render(<Tabs list={[live]} />);
    withQuery(<Panel />);
    fireEvent.click(await screen.findByRole('tab', { name: /Live preview/ }));
    expect(screen.getByRole('link', { name: /sign in to run the live preview/i })).toBeTruthy();
    cleanup();
    render(<Tabs list={[{ ...live, published: false, published_at: undefined }]} />);
    withQuery(<Panel />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByRole('tab', { name: /Live preview/ })).toBeNull();
  });

  it('appear only with a published preview', async () => {
    render(<Tabs list={[pages, workflow]} />);
    withQuery(<Panel />);
    expect(await screen.findByRole('tab', { name: /Pages/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Workflow/ })).toBeTruthy();
    cleanup();

    render(<Tabs list={[{ ...pages, published_at: undefined, published: false, status: 'READY' }]} />);
    withQuery(<Panel />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByRole('tab', { name: /Pages/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Workflow/ })).toBeNull();
    cleanup();

    render(<Tabs list="off" />); // PREVIEW_ENABLED=false: 404, no tabs, no error shown
    withQuery(<Panel />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByRole('tab', { name: /Pages/ })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('buyer document tab (PDF, D18-6)', () => {
  it('shows only for a published PDF preview, with its page count, next to Pages', async () => {
    render(<Tabs list={[pages, doc]} />);
    withQuery(<Panel />);
    const tab = await screen.findByRole('tab', { name: /Document/ });
    expect(tab.textContent).toMatch(/2/);
    expect(screen.getByRole('tab', { name: /Pages/ })).toBeTruthy();
    cleanup();

    render(<Tabs list={[pages]} />);
    withQuery(<Panel />);
    await screen.findByRole('tab', { name: /Pages/ });
    expect(screen.queryByRole('tab', { name: /Document/ })).toBeNull();
  });

  it('opens the watermarked pages viewer with the PDF preview and its note', async () => {
    sessions();
    withQuery(<PreviewPanel lang="EN" preview={tree as never} assetId="a1"
      pdf={{ count: 2, node: <AssetPages lang="EN" assetId="a1" preview={doc} /> }} />);
    fireEvent.click(screen.getByRole('tab', { name: /Document/ }));
    expect(await screen.findByText(PREVIEW_NOTE.EN)).toBeTruthy();
  });
});

describe('buyer document tab (Office, PE-2)', () => {
  it('counts the pages of the PDF and the Office document together', async () => {
    render(<Tabs list={[doc, deck]} />);
    withQuery(<Panel />);
    const tab = await screen.findByRole('tab', { name: /Document/ });
    expect(tab.textContent).toMatch(/5/);
    cleanup();

    render(<Tabs list={[deck]} />);
    withQuery(<Panel />);
    expect((await screen.findByRole('tab', { name: /Document/ })).textContent).toMatch(/3/);
  });

  it('an Office document says it was converted; a PDF does not', async () => {
    sessions();
    withQuery(<AssetPages lang="EN" assetId="a1" preview={deck} />);
    expect(screen.getByText(CONVERTED_NOTE.EN)).toBeTruthy();
    expect(screen.getByText(PREVIEW_NOTE.EN)).toBeTruthy();
    cleanup();
    withQuery(<AssetPages lang="EN" assetId="a1" preview={doc} />);
    expect(screen.queryByText(CONVERTED_NOTE.EN)).toBeNull();
  });

  it('shows both documents, each named, when the seller published both', async () => {
    sessions();
    render(<Tabs list={[doc, deck]} />);
    withQuery(<Panel />);
    fireEvent.click(await screen.findByRole('tab', { name: /Document/ }));
    expect(await screen.findByRole('heading', { name: 'PDF document' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Office document (converted)' })).toBeTruthy();
  });
});

describe('AssetPages', () => {
  it('gets a key on open, shows the pages with it, and always shows the note', async () => {
    const calls = sessions();
    const { container } = withQuery(<AssetPages lang="VN" assetId="a1" preview={pages} />);
    expect(screen.getByText(PREVIEW_NOTE.VN)).toBeTruthy();
    await waitFor(() => expect(container.querySelector('img[src*="s=t1"]')).toBeTruthy());
    expect(calls).toHaveLength(1);
    expect(screen.getByText(PREVIEW_NOTE.VN)).toBeTruthy();
  });

  it('renews the key at 80 % of its life', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
    const calls = sessions();
    const { container } = withQuery(<AssetPages lang="EN" assetId="a1" preview={pages} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(calls).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(12 * 60_000 - 1000); });
    expect(calls).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(calls).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); }); // react-query batches its re-render on timers
    expect(container.querySelector('img[src*="s=t2"]')).toBeTruthy();
  });

  it('a refused page renews once silently, then says the session ended', async () => {
    const calls = sessions();
    const { container } = withQuery(<AssetPages lang="EN" assetId="a1" preview={pages} />);
    await waitFor(() => expect(container.querySelector('img[src*="s=t1"]')).toBeTruthy());
    // every image with the old key fails at once: still one renewal
    container.querySelectorAll('img').forEach((im) => fireEvent.error(im));
    await waitFor(() => expect(container.querySelector('img[src*="s=t2"]')).toBeTruthy());
    expect(calls).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.error(container.querySelector('img[src*="s=t2"]')!);
    expect((await screen.findByRole('alert')).textContent).toMatch(/expired or was revoked/);
    expect(calls).toHaveLength(2);
    expect(screen.getByText(PREVIEW_NOTE.EN)).toBeTruthy();
  });
});
