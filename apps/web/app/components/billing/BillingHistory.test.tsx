import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

import type { HistoryItem, Invoice } from '@/lib/billing';
import BillingHistory from './BillingHistory';
import { renderWithQuery } from './test-utils';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));

const invoice = (n: number): Invoice => ({
  id: `inv${n}`, number: `PRV-2026-${String(n).padStart(6, '0')}`, subscription_id: null, kind: 'new', plan: 'plus', rail: 'vietqr',
  amount_vnd: 26_000, is_intro: true, payment_code: undefined, status: 'paid', expires_at: '2026-11-14T08:15:00Z', paid_at: '2026-11-14T08:01:00Z',
  created_at: '2026-11-14T08:00:00Z',
});
const change = (n: number): HistoryItem => ({ id: n, invoice_id: null, kind: 'activated', amount_vnd: null, plan_from: 'free', plan_to: 'plus', created_at: '2026-11-14T08:00:00Z' } as HistoryItem);

// 10 invoices and 9 plan changes, 7 a page.
function page<T>(path: string, total: number, make: (n: number) => T) {
  const q = new URLSearchParams(path.split('?')[1]);
  const p = Number(q.get('page'));
  const size = Number(q.get('size'));
  const n = Math.max(0, Math.min(size, total - (p - 1) * size));
  return { items: Array.from({ length: n }, (_, i) => make((p - 1) * size + i + 1)), page: p, size, total };
}
const calls = (prefix: string) => h.api.mock.calls.map((c) => c[0] as string).filter((p) => p.startsWith(prefix));
const last = (prefix: string) => new URLSearchParams(calls(prefix).at(-1)!.split('?')[1]);
const section = (name: string) => screen.getByRole('heading', { name }).closest('section') as HTMLElement;

describe('BillingHistory', () => {
  beforeEach(() => {
    h.api.mockImplementation(async (path: string) => {
      if (path.startsWith('/billing/invoices?')) return page(path, 10, invoice);
      if (path.startsWith('/billing/history?')) return page(path, 9, change);
      throw new Error(`unexpected ${path}`);
    });
  });
  afterEach(() => { cleanup(); h.api.mockReset(); });

  it('shows 7 of each list a page, newest first, and pages each list on its own', async () => {
    renderWithQuery(<BillingHistory lang="VN" onOpenInvoice={vi.fn()} />);
    await screen.findByText('1–7 trong 10 hoá đơn');
    await screen.findByText('1–7 trong 9 thay đổi');
    expect(last('/billing/invoices').get('size')).toBe('7');
    expect(last('/billing/invoices').get('order')).toBe('desc');
    expect(last('/billing/history').get('size')).toBe('7');

    fireEvent.click(within(section('Hoá đơn')).getByRole('button', { name: '2' }));
    await screen.findByText('8–10 trong 10 hoá đơn');
    expect(last('/billing/invoices').get('page')).toBe('2');
    expect(last('/billing/history').get('page')).toBe('1');
  });

  it('filters both lists by date and starts both again at page 1', async () => {
    renderWithQuery(<BillingHistory lang="VN" onOpenInvoice={vi.fn()} />);
    await screen.findByText('1–7 trong 9 thay đổi');
    fireEvent.click(within(section('Thay đổi gói')).getByRole('button', { name: '2' }));
    await waitFor(() => expect(last('/billing/history').get('page')).toBe('2'));
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-01' } });
    await waitFor(() => expect(last('/billing/history').get('from')).toBe('2026-11-01'));
    expect(last('/billing/history').get('page')).toBe('1');
    expect(last('/billing/invoices').get('from')).toBe('2026-11-01');
  });

  it('sorts both lists oldest first', async () => {
    renderWithQuery(<BillingHistory lang="VN" onOpenInvoice={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Sắp xếp'), { target: { value: 'asc' } });
    await waitFor(() => expect(last('/billing/invoices').get('order')).toBe('asc'));
    expect(last('/billing/history').get('order')).toBe('asc');
  });
});
