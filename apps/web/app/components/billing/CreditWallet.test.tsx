import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

import type { CreditTx } from '@/lib/billing';
import CreditWallet from './CreditWallet';
import { catalog, plusMe, renderWithQuery } from './test-utils';

const h = vi.hoisted(() => ({ api: vi.fn(), total: 45 }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));

const tx = (id: number): CreditTx => ({ id, kind: 'adjust', amount: id, generation_id: null, reason: 'test', created_at: '2026-11-14T08:00:00Z' });
const ledgerCalls = () => h.api.mock.calls.map((c) => c[0] as string).filter((p) => p.startsWith('/billing/credits/transactions'));
const lastQuery = () => new URLSearchParams(ledgerCalls().at(-1)!.split('?')[1]);

describe('CreditWallet ledger', () => {
  beforeEach(() => {
    h.total = 45;
    h.api.mockImplementation(async (path: string) => {
      if (path === '/billing/me') return plusMe();
      if (path === '/billing/plans') return catalog;
      if (path.startsWith('/billing/credits/transactions')) {
        const q = new URLSearchParams(path.split('?')[1]);
        const page = Number(q.get('page'));
        const n = Math.max(0, Math.min(7, h.total - (page - 1) * 7));
        return { items: Array.from({ length: n }, (_, i) => tx((page - 1) * 7 + i + 1)), page, size: 7, total: h.total };
      }
      throw new Error(`unexpected ${path}`);
    });
  });
  afterEach(() => { cleanup(); h.api.mockReset(); });

  it('asks for page 1 newest first and pages through the total', async () => {
    renderWithQuery(<CreditWallet lang="VN" />);
    await screen.findByText('1–7 trong 45 giao dịch');
    expect(lastQuery().get('size')).toBe('7');
    expect(lastQuery().get('page')).toBe('1');
    expect(lastQuery().get('order')).toBe('desc');
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    await screen.findByText('15–21 trong 45 giao dịch');
    expect(lastQuery().get('page')).toBe('3');
  });

  it('filters by date range and goes back to page 1', async () => {
    renderWithQuery(<CreditWallet lang="VN" />);
    fireEvent.click(await screen.findByRole('button', { name: '2' }));
    await waitFor(() => expect(lastQuery().get('page')).toBe('2'));
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-11-15' } });
    await waitFor(() => expect(lastQuery().get('to')).toBe('2026-11-15'));
    expect(lastQuery().get('from')).toBe('2026-11-01');
    expect(lastQuery().get('page')).toBe('1');
  });

  it('sorts oldest first on request', async () => {
    renderWithQuery(<CreditWallet lang="VN" />);
    fireEvent.change(await screen.findByLabelText('Sắp xếp'), { target: { value: 'asc' } });
    await waitFor(() => expect(lastQuery().get('order')).toBe('asc'));
  });

  it('refuses an end date before the start date without asking the server', async () => {
    renderWithQuery(<CreditWallet lang="VN" />);
    await screen.findByText('1–7 trong 45 giao dịch');
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-15' } });
    await waitFor(() => expect(lastQuery().get('from')).toBe('2026-11-15'));
    const before = ledgerCalls().length;
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-11-01' } });
    screen.getByText('Ngày kết thúc phải sau ngày bắt đầu');
    expect(ledgerCalls().length).toBe(before);
  });

  it('offers to clear the filter when nothing matches', async () => {
    h.total = 0;
    renderWithQuery(<CreditWallet lang="VN" />);
    await screen.findByText('Chưa dùng Credit nào');
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-01-01' } });
    await screen.findByText('Không có giao dịch trong khoảng này');
    fireEvent.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    await waitFor(() => expect(lastQuery().get('from')).toBeNull());
  });
});
