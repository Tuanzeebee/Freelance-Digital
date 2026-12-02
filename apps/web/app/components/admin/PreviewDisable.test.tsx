import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { PreviewDisable } from './PreviewDisable';

const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, error: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PreviewDisable', () => {
  it('needs a 5–500 character reason and sends it', async () => {
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/disable')) {
        sent.push(JSON.parse(String(init?.body)));
        return ok({ disabled: true });
      }
      return ok({ previews: [
        { id: 'p1', strategy: 'images', status: 'READY', published: true, labels: 'names', watermark: true, pages: [] },
        { id: 'p0', strategy: 'workflow', status: 'DISABLED', labels: 'names', watermark: false, pages: [] },
      ] });
    }));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><PreviewDisable lang="EN" assetId="a1" /></QueryClientProvider>);

    const buttons = await screen.findAllByRole('button', { name: /Disable preview/ });
    expect(buttons).toHaveLength(1); // the disabled one has nothing to stop
    const box = screen.getByRole('textbox', { name: /Reason/ });
    fireEvent.change(box, { target: { value: 'abcd' } });
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: 'x'.repeat(501) } });
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: 'copyright claim' } });
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(sent).toEqual([{ reason: 'copyright claim' }]));
  });
});
