import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { BillingStats, EscrowStats, JobStats } from '@/lib/dashboardStats';
import EarningsDashboardView from './EarningsDashboardView';

const m = vi.hoisted(() => ({ stats: {} as Record<string, unknown> }));
vi.mock('@/lib/dashboardStats', async (orig) => ({
  ...(await orig<typeof import('@/lib/dashboardStats')>()),
  useDashboardStats: () => m.stats,
  useRangeKey: () => ['12m', () => {}],
}));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'F', roles: ['FREELANCER'] }) }));

const ok = <T,>(data: T) => ({ data, isError: false, refetch: vi.fn() });
const asOf = '2026-11-23T03:00:00Z';
const seller = { sales: '414000', paid_out: '262200', held: '22600', scheduled: '124200', clawed_back: '0' };
const escrow = (s = seller): EscrowStats => ({
  as_of: asOf, buyer: {}, seller: { VND: s },
  monthly: [{ month: '2026-11', currency: 'VND', spent: '0', refunded: '0', sales: '414000' }],
  recent: [{ order_id: '1', order_code: 'SOLD1', side: 'seller', asset_id: 'a', currency: 'VND', amount: '138000', status: 'COMPLETED', at: asOf }],
  recent_total: 1,
});
const job = (fl: Partial<JobStats['freelancer']> = {}): JobStats => ({
  as_of: asOf,
  client: { jobs_open: 0, jobs_in_progress: 0, jobs_closed: 0, contract_value_vnd: 0, accepted_value_vnd: 0 },
  freelancer: { proposals_sent: 4, proposals_accepted: 1, contracts_active: 1, accepted_value_vnd: 1000000, open_value_vnd: 2000000, ...fl },
  monthly: [],
});
const billing: BillingStats = { as_of: asOf, plan_code: 'free', paid_vnd: 26000, credits_used: 0, monthly: [], recent: [], recent_total: 0 };
const nb = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ');
const card = (label: string) => screen.getAllByText(label)[0].closest('[class*="rounded-2xl"]') as HTMLElement;
const value = (label: string) => nb(card(label).querySelector('h3')?.textContent);
const period = (label: string) => card(label).querySelector('p > span')?.textContent;

afterEach(cleanup);

describe('EarningsDashboardView', () => {
  it('sales and paid out in range, held now with scheduled beside paid out; clawed back hidden at 0', () => {
    m.stats = { escrow: ok(escrow()), job: ok(job()), billing: ok(billing) };
    render(<EarningsDashboardView lang="EN" />);
    expect(value('Net sales')).toBe('414.000 ₫');
    expect(period('Net sales')).toBe('in range');
    expect(period('Paid out')).toBe('in range');
    expect(nb(card('Paid out').textContent)).toContain('124.200 ₫ scheduled');
    expect(period('Held')).toBe('now');
    expect(screen.queryByText(/Clawed back/)).toBeNull();
    expect(nb(screen.getByText(/Plan cost in range/).parentElement!.textContent)).toContain('26.000 ₫');
  });

  it('clawed back shows when above 0, as all time', () => {
    m.stats = { escrow: ok(escrow({ ...seller, clawed_back: '5000' })), job: ok(job()), billing: ok(billing) };
    render(<EarningsDashboardView lang="EN" />);
    expect(screen.getByText(/Clawed back \(all time\)/)).toBeTruthy();
  });

  it('job work is labelled as not paid; open value is now; hire rate = accepted / sent', () => {
    m.stats = { escrow: ok(escrow()), job: ok(job()), billing: ok(billing) };
    render(<EarningsDashboardView lang="EN" />);
    expect(value('Job work accepted')).toBe('1.000.000 ₫');
    expect(card('Job work accepted').textContent).toContain('not paid through Prova');
    expect(nb(screen.getByText(/not yet accepted \(now\)/).parentElement!.textContent)).toContain('2.000.000 ₫');
    expect(screen.getByText(/Hire rate: 25%/)).toBeTruthy();
  });

  it('no proposals sent: rate is a dash', () => {
    m.stats = { escrow: ok(escrow()), job: ok(job({ proposals_sent: 0, proposals_accepted: 0 })), billing: ok(billing) };
    render(<EarningsDashboardView lang="EN" />);
    expect(screen.getByText(/Hire rate: —/)).toBeTruthy();
  });

  it('nothing at all: empty state with the next actions', () => {
    const none = { ...escrow(), seller: {}, monthly: [], recent: [], recent_total: 0 };
    m.stats = { escrow: ok(none), job: ok(job({ proposals_sent: 0, proposals_accepted: 0, contracts_active: 0, accepted_value_vnd: 0, open_value_vnd: 0 })), billing: ok(billing) };
    const board = vi.fn();
    render(<EarningsDashboardView lang="EN" onNavigateToJobBoard={board} onNavigateToUpload={() => {}} />);
    fireEvent.click(screen.getByText('Open the Job Board'));
    expect(board).toHaveBeenCalled();
    expect(screen.getByText('List an asset')).toBeTruthy();
  });
});
