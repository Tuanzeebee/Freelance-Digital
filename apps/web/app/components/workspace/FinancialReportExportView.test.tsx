import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { BillingStats, EscrowStats } from '@/lib/dashboardStats';
import FinancialReportExportView from './FinancialReportExportView';

const m = vi.hoisted(() => ({ stats: {} as Record<string, unknown>, limit: 0, download: vi.fn() }));
vi.mock('@/lib/dashboardStats', async (orig) => ({
  ...(await orig<typeof import('@/lib/dashboardStats')>()),
  useDashboardStats: (_k: string, limit: number) => { m.limit = limit; return m.stats; },
  useRangeKey: () => ['12m', () => {}],
  downloadCsv: m.download,
}));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'A', roles: ['CLIENT'] }) }));

const ok = <T,>(data: T) => ({ data, isError: false, refetch: vi.fn() });
const loading = () => ({ data: undefined, isError: false, refetch: vi.fn() });
const asOf = '2026-11-23T03:00:00Z';
const escrow = (total = 1): EscrowStats => ({
  as_of: asOf,
  buyer: { VND: { spent: '600000', refunded: '100000', net_spent: '500000', completed: '0', in_escrow: '0', refund_pending: '0' } },
  seller: {},
  monthly: [],
  recent: [{ order_id: '1', order_code: 'ORD1', side: 'buyer', asset_id: 'a', currency: 'VND', amount: '600000', status: 'COMPLETED', at: asOf }],
  recent_total: total,
});
const billing: BillingStats = {
  as_of: asOf, plan_code: 'plus', paid_vnd: 130000, credits_used: 0, monthly: [],
  recent: [{ invoice_id: 'i', number: 'PV-1', plan_code: 'plus', rail: 'vietqr', amount_vnd: 130000, paid_at: asOf }], recent_total: 1,
};
const nb = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ');

afterEach(() => { cleanup(); m.download.mockReset(); });

describe('FinancialReportExportView', () => {
  it('fetches 500 rows, totals match the dashboard, downloads a complete file', () => {
    m.stats = { escrow: ok(escrow()), job: ok(undefined), billing: ok(billing) };
    render(<FinancialReportExportView lang="EN" userRole="client" />);
    expect(m.limit).toBe(500);
    expect(nb((screen.getByText('Total spent').closest('[class*="rounded-2xl"]') as HTMLElement).querySelector('h3')?.textContent)).toBe('630.000 ₫');
    expect(screen.queryByText(/Only the latest/)).toBeNull();
    fireEvent.click(screen.getByText('Download CSV'));
    const [name, csv] = m.download.mock.calls[0];
    expect(name).toMatch(/^prova-report-client-\d{8}-\d{8}\.csv$/);
    expect(csv.split('\r\n')[0]).toBe('date,type,reference,amount,currency,status');
    expect(csv).toContain('asset_purchase,ORD1,600000,VND,COMPLETED');
    expect(csv).toContain('plan_invoice,PV-1,130000,VND,PAID');
  });

  it('cut at 500: says so and the file name ends in -partial', () => {
    m.stats = { escrow: ok(escrow(900)), job: ok(undefined), billing: ok(billing) };
    render(<FinancialReportExportView lang="EN" userRole="client" />);
    expect(screen.getByText(/Only the latest 2 transactions are exported/)).toBeTruthy();
    fireEvent.click(screen.getByText('Download CSV'));
    expect(m.download.mock.calls[0][0]).toMatch(/-partial\.csv$/);
  });

  it('button disabled while loading', () => {
    m.stats = { escrow: loading(), job: loading(), billing: ok(billing) };
    render(<FinancialReportExportView lang="EN" userRole="client" />);
    expect((screen.getByText('Download CSV').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('freelancer exports sales, not purchases', () => {
    const e = escrow();
    e.recent = [...e.recent, { ...e.recent[0], order_id: '2', order_code: 'SOLD', side: 'seller', amount: '138000' }];
    e.seller = { VND: { sales: '138000', paid_out: '0', held: '0', scheduled: '0', clawed_back: '0' } };
    m.stats = { escrow: ok(e), job: ok(undefined), billing: ok(billing) };
    render(<FinancialReportExportView lang="EN" userRole="freelancer" />);
    fireEvent.click(screen.getByText('Download CSV'));
    const [name, csv] = m.download.mock.calls[0];
    expect(name).toMatch(/^prova-report-freelancer-/);
    expect(csv).toContain('asset_sale,SOLD,138000');
    expect(csv).not.toContain('ORD1');
  });
});
