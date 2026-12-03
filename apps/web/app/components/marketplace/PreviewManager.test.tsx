import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Asset } from '@/lib/assets';
import type { PreviewOption, PreviewView } from '@/lib/previews';

import { PreviewManager } from './PreviewManager';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown, status = 200) => json(status, { success: true, data, error: null });
const notFound = () => json(404, { success: false, data: null, error: { code: 'NOT_FOUND', message: '' } });

const asset = { id: 'a1', version: 2 } as unknown as Asset;
const options: PreviewOption[] = [
  { strategy: 'images', count: 13, source_paths: Array.from({ length: 13 }, (_, i) => `shots/${i}.png`) },
  { strategy: 'workflow', count: 1, source_paths: ['flow.json'] },
];

interface Call { url: string; method: string; body?: unknown }

function server(previews: PreviewView[] | 'off', opts: PreviewOption[] = options) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (previews === 'off') return notFound();
    if (url.endsWith('/preview-options')) return ok({ options: opts });
    if (url.endsWith('/previews') && method === 'GET') return ok({ previews, disclaimer_code: 'WATERMARK_NOT_DRM' });
    if (url.endsWith('/preview-sessions')) return ok({ token: 'k1', expires_at: new Date(Date.now() + 900_000).toISOString() }, 201);
    return ok(previews[0] ?? {});
  }));
  return calls;
}

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><PreviewManager lang="EN" asset={asset} /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const selecting: PreviewView = {
  id: 'p1', strategy: 'images', status: 'SELECTING', labels: 'names', watermark: true, pages: [], published: false,
  candidates: Array.from({ length: 13 }, (_, k) => ({ k, source_path: `shots/${k}.png`, w: 480, h: 270 })),
};
const readyFlow: PreviewView = {
  id: 'p2', strategy: 'workflow', status: 'READY', labels: 'names', watermark: false, pages: [], published: false, output_hash: 'oh-1',
  review_graph: {
    nodes: [{ id: 'a', name: 'Fetch orders', type: 't', x: 0, y: 0 }, { id: 'b', name: 'Email boss', type: 't', x: 240, y: 0 }],
    edges: [{ from: 'a', to: 'b' }],
  },
};

describe('PreviewManager', () => {
  it('shows nothing while previews are switched off', async () => {
    const calls = server('off');
    const { container } = mount();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(container.textContent).toBe('');
  });

  it('candidates start unticked, a 13th tick is refused, and confirm sends exactly the ticked paths', async () => {
    const calls = server([selecting]);
    mount();
    const boxes = await screen.findAllByRole('checkbox');
    expect(boxes).toHaveLength(13);
    boxes.forEach((b) => expect((b as HTMLInputElement).checked).toBe(false));
    expect(screen.getByText('0 / 12')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Render/ }) as HTMLButtonElement).disabled).toBe(true);

    for (let i = 0; i < 12; i++) fireEvent.click(boxes[i]);
    expect(screen.getByText('12 / 12')).toBeTruthy();
    fireEvent.click(boxes[12]);
    expect((boxes[12] as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole('status').textContent).toMatch(/at most 12/);

    fireEvent.click(boxes[3]); // untick one
    fireEvent.click(screen.getByRole('button', { name: /Render 11/ }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/selection'))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith('/selection'))!.body as { source_paths: string[] };
    expect(sent.source_paths).toEqual([0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => `shots/${k}.png`));
  });

  it('publish goes through a dialog naming what becomes public and sends the reviewed hash and labels', async () => {
    const calls = server([readyFlow]);
    mount();
    expect(await screen.findAllByText('Fetch orders')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('tab', { name: /Generic/ }));
    expect(screen.queryAllByText('Fetch orders')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /^Publish/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/2 steps and 1 connection/);
    expect(dialog.textContent).toMatch(/Step 1/);
    expect(calls.some((c) => c.url.endsWith('/publish'))).toBe(false);

    fireEvent.click(within(dialog).getByRole('button', { name: /Publish/ }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/publish'))).toBe(true));
    expect(calls.find((c) => c.url.endsWith('/publish'))!.body).toEqual({ output_hash: 'oh-1', labels: 'generic' });
  });

  it('a superseded preview says so with its version, and a published one can be hidden', async () => {
    server([
      { ...readyFlow, id: 'old', status: 'FAILED', error_code: 'SUPERSEDED', bundle_version: 1, review_graph: undefined },
      { ...selecting, id: 'live', strategy: 'images', status: 'READY', published: true, published_at: '2026-12-02T10:00:00Z', candidates: undefined,
        output_hash: 'x', pages: [{ n: 1, w: 1, h: 1, status: 'approved' }] },
    ]);
    mount();
    expect(await screen.findByText(/A newer version of this asset was sealed/)).toBeTruthy();
    expect(screen.getByText(/v1/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Hide from buyers/ })).toBeTruthy();
  });

  it('deleting asks first, says a published preview goes away for buyers, and Cancel deletes nothing', async () => {
    const calls = server([{ ...readyFlow, published: true, labels: 'generic' }]);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Take down and delete/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/buyers/i);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Take down and delete/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/previews/p2'))).toBe(true));
  });

  it('offers PDF pages only when the server offers them, and creates one from the chosen PDF', async () => {
    server([]);
    mount();
    await screen.findByText('n8n workflow diagram');
    expect(screen.queryByText('PDF pages')).toBeNull(); // PREVIEW_PDF_ENABLED off: no pdf option
    expect(screen.getByText(/watermarked image pages, or an n8n workflow diagram/)).toBeTruthy();
    cleanup();

    const calls = server([], [...options, { strategy: 'pdf', count: 2, source_paths: ['docs/guide.pdf', 'docs/spec.pdf'] }]);
    mount();
    expect(await screen.findByText('PDF pages')).toBeTruthy();
    expect(screen.getByText(/watermarked image pages, pages of a PDF, or an n8n workflow diagram/)).toBeTruthy();
    expect(screen.getByText(/first 20 % of the pages/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('PDF file'), { target: { value: 'docs/spec.pdf' } });
    fireEvent.click(screen.getByRole('button', { name: 'Render pages' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url.endsWith('/previews'))?.body)
      .toEqual({ strategy: 'pdf', source_path: 'docs/spec.pdf' }));
  });

  it('offers Office documents only when the server offers them, says what conversion does, and creates one', async () => {
    server([]);
    mount();
    await screen.findByText('n8n workflow diagram');
    expect(screen.queryByText('Office document pages')).toBeNull(); // PREVIEW_OFFICE_ENABLED off
    cleanup();

    const calls = server([], [...options, { strategy: 'office', count: 2, source_paths: ['slides/deck.pptx', 'docs/spec.docx'] }]);
    mount();
    expect(await screen.findByText('Office document pages')).toBeTruthy();
    expect(screen.getByText(/pages of an Office document/)).toBeTruthy();
    expect(screen.getByText(/converts the document to PDF with LibreOffice/)).toBeTruthy();
    expect(screen.getByText(/macros never run/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Document file'), { target: { value: 'docs/spec.docx' } });
    fireEvent.click(screen.getByRole('button', { name: 'Render pages' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url.endsWith('/previews'))?.body)
      .toEqual({ strategy: 'office', source_path: 'docs/spec.docx' }));
  });

  it('a bundle without a usable Office document names the formats', async () => {
    server([], [...options, { strategy: 'office', count: 0, source_paths: [], reason: 'none_found' }]);
    mount();
    expect(await screen.findByText(/no usable PPTX, DOCX, XLSX, ODP, ODT, PPT or DOC/)).toBeTruthy();
  });

  it('a bundle without a usable PDF says why', async () => {
    server([], [...options, { strategy: 'pdf', count: 0, source_paths: [], skipped: { too_large: 1 }, reason: 'none_found' }]);
    mount();
    expect(await screen.findByText(/The bundle has no usable PDF/)).toBeTruthy();
  });

  it('explains raw HTML bundles (D-2)', async () => {
    server([]);
    mount();
    expect(await screen.findByText(/does not run your code/)).toBeTruthy();
  });
});
