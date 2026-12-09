import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { SITE_LIMITS_NOTE, type PreviewView } from '@/lib/previews';

const auth = vi.hoisted(() => ({ session: null as null | { accountId: string; roles: string[] } }));
vi.mock('@/lib/session', () => ({ useSession: () => auth.session }));

import { SitePreview } from './SitePreview';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown, status = 200) => json(status, { success: true, data, error: null });
const site: PreviewView = { id: 's1', strategy: 'site', labels: 'names', watermark: false, pages: [], published_at: '2026-12-04T10:00:00Z' };
const LABEL = 'a'.repeat(58);

function server(answer: () => Response) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    return answer();
  }));
  return calls;
}

function mount(props: Partial<React.ComponentProps<typeof SitePreview>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><SitePreview lang="EN" assetId="a1" preview={site} {...props} /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  auth.session = null;
});

describe('SitePreview', () => {
  it('asks a guest to sign in and opens nothing', () => {
    const calls = server(() => ok({}));
    mount();
    expect(screen.getByRole('link', { name: /sign in to run the live preview/i })).toBeTruthy();
    expect(screen.queryByTitle(/live preview/i)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('opens the session in a sandboxed frame with the viewer overlay, the limits note and a timer', async () => {
    auth.session = { accountId: '3f2a9c10-7b1e-4c55-9d2a-0f6e8b7a1c44', roles: ['CLIENT'] };
    const calls = server(() => ok({ url: `http://${LABEL}.preview.localhost:28096/`, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() }, 201));
    mount();
    expect(screen.getByText(SITE_LIMITS_NOTE.EN)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /open the live preview/i }));
    const frame = await screen.findByTitle(/live preview/i);
    expect(calls).toEqual(['/api/v1/assets/a1/previews/s1/site-session']);
    expect(frame.getAttribute('src')).toBe(`http://${LABEL}.preview.localhost:28096/`);
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(frame.getAttribute('allow')).toBe('');
    const overlay = document.querySelector('[data-overlay]') as HTMLElement;
    expect(overlay.textContent).toMatch(/supplied by the seller/i);
    expect(overlay.className).toContain('pointer-events-none');
    expect(overlay.textContent).toContain('3F2A9C10');
    expect(overlay.textContent).toMatch(/do not type a password/i);
    expect(screen.getByText(/1[45]:\d\d/)).toBeTruthy();
  });

  it('ends at expiry and opens a new session only when asked', async () => {
    auth.session = { accountId: '3f2a9c10-7b1e-4c55-9d2a-0f6e8b7a1c44', roles: ['CLIENT'] };
    const calls = server(() => ok({ url: `http://${LABEL}.preview.localhost:28096/`, expires_at: new Date(Date.now() + 1200).toISOString() }, 201));
    mount();
    fireEvent.click(screen.getByRole('button', { name: /open the live preview/i }));
    await screen.findByTitle(/live preview/i);
    await waitFor(() => expect(screen.getByText(/session ended/i)).toBeTruthy(), { timeout: 4000 });
    expect(screen.queryByTitle(/live preview/i)).toBeNull();
    expect(calls).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /open again/i }));
    await screen.findByTitle(/live preview/i);
    expect(calls).toHaveLength(2);
  });

  it('says so when the daily session quota is reached', async () => {
    auth.session = { accountId: '3f2a9c10-7b1e-4c55-9d2a-0f6e8b7a1c44', roles: ['CLIENT'] };
    server(() => json(429, { success: false, data: null, error: { code: 'SITE_SESSION_QUOTA', message: '' } }));
    mount();
    fireEvent.click(screen.getByRole('button', { name: /open the live preview/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/30 live preview sessions/);
  });

  it('offers a report link to buyers but not in the owner review', () => {
    auth.session = { accountId: '3f2a9c10-7b1e-4c55-9d2a-0f6e8b7a1c44', roles: ['CLIENT'] };
    server(() => ok({}));
    mount({ canReport: true });
    expect(screen.getByRole('button', { name: /report a violation/i })).toBeTruthy();
    cleanup();
    mount({ canReport: false });
    expect(screen.queryByRole('button', { name: /report a violation/i })).toBeNull();
  });
});
