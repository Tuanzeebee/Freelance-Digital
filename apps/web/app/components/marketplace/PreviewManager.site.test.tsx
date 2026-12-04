import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Asset } from '@/lib/assets';
import { SITE_CONSENT, type PreviewOption, type PreviewView } from '@/lib/previews';

const auth = vi.hoisted(() => ({ session: { accountId: '3f2a9c10-7b1e-4c55-9d2a-0f6e8b7a1c44', roles: ['FREELANCER'] } }));
vi.mock('@/lib/session', () => ({ useSession: () => auth.session }));

import { PreviewManager } from './PreviewManager';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown, status = 200) => json(status, { success: true, data, error: null });

const asset = { id: 'a1', version: 1 } as unknown as Asset;
const options: PreviewOption[] = [
  { strategy: 'images', count: 0, source_paths: [], reason: 'none_found' },
  { strategy: 'workflow', count: 0, source_paths: [], reason: 'none_found' },
  { strategy: 'site', count: 2, source_paths: ['dist/', 'dist/docs/'] },
];
const ready: PreviewView = {
  id: 's1', strategy: 'site', status: 'READY', labels: 'names', watermark: false, pages: [], published: false, output_hash: 'h'.repeat(64),
  site_root: 'dist/', skipped: { hidden: 1, source_map: 1 },
  review_graph: {
    root: 'dist/',
    files: [{ path: 'index.html', size: 1200, sha256: 'a'.repeat(64), type: 'text/html; charset=utf-8' }, { path: 'app.js', size: 3400, sha256: 'b'.repeat(64), type: 'text/javascript; charset=utf-8' }],
    dropped: [{ path: '.env', reason: 'hidden' }, { path: 'app.js.map', reason: 'source_map' }],
  },
};

interface Call { url: string; method: string; body?: unknown }
function server(previews: PreviewView[]) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.endsWith('/preview-options')) return ok({ options });
    if (url.endsWith('/previews') && method === 'GET') return ok({ previews, disclaimer_code: 'WATERMARK_NOT_DRM' });
    return ok(previews[0] ?? ready, 202);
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

describe('seller live previews (PE-2 Part B)', () => {
  it('packages a folder only after the seller ticks the exact opt-in', async () => {
    const calls = server([]);
    mount();
    fireEvent.change(await screen.findByLabelText('Site folder'), { target: { value: 'dist/docs/' } });
    fireEvent.click(screen.getByRole('button', { name: /package the live preview/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(SITE_CONSENT.EN)).toBeTruthy();
    const go = within(dialog).getByRole('button', { name: /^package$/i });
    expect((go as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole('checkbox'));
    expect((go as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(go);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url.endsWith('/previews'))?.body)
      .toEqual({ strategy: 'site', site_root: 'dist/docs/', consent_version: 'site-v1' }));
  });

  it('shows what will be shipped and what was left out, and lets the owner try it', async () => {
    server([ready]);
    mount();
    expect(await screen.findByText(/2 files from dist\/ will reach the viewer's browser/i)).toBeTruthy();
    expect(screen.getByText('.env')).toBeTruthy();
    expect(screen.getByText(/1 hidden file or folder, 1 source map/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /open the live preview/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /report a violation/i })).toBeNull();
  });

  it('publishing says only signed-in people can open it', async () => {
    server([ready]);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /publish…/i }));
    expect(within(await screen.findByRole('dialog')).getByText(/signed-in/i)).toBeTruthy();
  });

  it('no longer says HTML bundles cannot be previewed when the site option is offered', async () => {
    server([]);
    mount();
    await screen.findByLabelText('Site folder');
    expect(screen.queryByText(/does not run your code/)).toBeNull();
  });
});
