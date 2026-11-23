import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { BillingStats, EscrowStats, JobStats } from '@/lib/dashboardStats';
import SpendingDashboardView from './SpendingDashboardView';

const m = vi.hoisted(() => ({ stats: {} as Record<string, unknown>, roles: ['CLIENT'] as string[] }));
vi.mock('@/lib/dashboardStats', async (orig) => ({
  ...(await orig<typeof import('@/lib/dashboardStats')>()),
  useDashboardStats: () => m.stats,
  useRangeKey: () => ['12m', () => {}],
}));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'A', roles: m.roles }) }));

const ok = <T,>(data: T) => ({ data, isError: false, refetch: vi.fn() });
const failed = () => ({ data: undefined, isError: true, refetch: vi.fn() });

const escrow: EscrowStats = {
  as_of: '2026-11-23T03:00:00Z',
  buyer: {
    VND: { spent: '600000', refunded: '100000', net_spent: '500000', completed: '300000', in_escrow: '150000', refund_pending: '50000' },
    AVAX_WEI: { spent: '10000000000000000', refunded: '0', net_spent: '10000000000000000', completed: '0', in_escrow: '0', refund_pending: '0' },
  },
  seller: {},
  monthly: [{ month: '2026-11', currency: 'VND', spent: '600000', refunded: '100000', sales: '0' }],
  recent: [{ order_id: '1', order_code: 'ORD1', side: 'buyer', asset_id: 'a', currency: 'VND', amount: '600000', status: 'COMPLETED', at: '2026-11-20T03:00:00Z' }],
  recent_total: 1,
};
const job: JobStats = {
  as_of: escrow.as_of,
  client: { jobs_open: 1, jobs_in_progress: 2, jobs_closed: 0, contract_value_vnd: 9000000, accepted_value_vnd: 4000000 },
  freelancer: { proposals_sent: 0, proposals_accepted: 0, contracts_active: 0, accepted_value_vnd: 0, open_value_vnd: 0 },
  monthly: [],
};
const billing: BillingStats = {
  as_of: escrow.as_of, plan_code: 'plus', paid_vnd: 130000, credits_used: 45, monthly: [{ month: '2026-11', paid_vnd: 130000 }],
  recent: [{ invoice_id: 'i', number: 'PV-STRIPE', plan_code: 'pro', rail: 'stripe', amount_vnd: 520000, paid_at: '2026-11-21T03:00:00Z' }],
  recent_total: 1,
};
const nb = (s: string | null) => (s ?? '').replace(/\s/g, ' ');

afterEach(() => { cleanup(); m.roles = ['CLIENT']; });

describe('SpendingDashboardView', () => {
  it('total spent = asset net + plan (vietqr); job value and Stripe stay out of it', () => {
    m.stats = { escrow: ok(escrow), job: ok(job), billing: ok(billing) };
    render(<SpendingDashboardView lang="EN" theme="light" />);
    expect(nb(screen.getByTitle(/Asset purchases \(net of refunds\)/).textContent)).toBe('630.000 ₫');
    expect(screen.getByText('Contract value, not paid through Prova')).toBeTruthy();
    expect(nb(screen.getByText('Signed').closest('div')!.parentElement!.textContent)).toContain('9.000.000 ₫');
    expect(screen.getByText('Stripe test')).toBeTruthy();
  });

  it('snapshots say "now", flows say "in range"', () => {
    m.stats = { escrow: ok(escrow), job: ok(job), billing: ok(billing) };
    render(<SpendingDashboardView lang="EN" theme="light" />);
    const tag = (label: string) => screen.getAllByText(label)[0].nextElementSibling?.textContent;
    expect(tag('Held in escrow')).toBe('now');
    expect(tag('Refund pending')).toBe('now');
    expect(tag('Completed')).toBe('in range');
    expect(tag('Refunded')).toBe('in range');
  });

  it('billing failing: its block offers Retry, escrow figures still render', () => {
    const b = failed();
    m.stats = { escrow: ok(escrow), job: ok(job), billing: b };
    render(<SpendingDashboardView lang="EN" theme="light" />);
    expect(screen.getByText('Held in escrow')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Retry')[0]);
    expect(b.refetch).toHaveBeenCalled();
  });

  it('AVAX demo line only for SANDBOX', () => {
    m.stats = { escrow: ok(escrow), job: ok(job), billing: ok(billing) };
    render(<SpendingDashboardView lang="EN" theme="light" />);
    expect(screen.queryByText(/Testnet wallet/)).toBeNull();
    cleanup();
    m.roles = ['CLIENT', 'SANDBOX'];
    render(<SpendingDashboardView lang="EN" theme="light" />);
    expect(screen.getByText(/Testnet wallet/)).toBeTruthy();
  });

  it('nothing at all: empty state with the next actions', () => {
    const none = { ...escrow, buyer: {}, monthly: [], recent: [], recent_total: 0 };
    const noJobs = { ...job, client: { jobs_open: 0, jobs_in_progress: 0, jobs_closed: 0, contract_value_vnd: 0, accepted_value_vnd: 0 } };
    m.stats = { escrow: ok(none), job: ok(noJobs), billing: ok({ ...billing, paid_vnd: 0, recent: [], recent_total: 0 }) };
    const post = vi.fn();
    render(<SpendingDashboardView lang="EN" theme="light" onNavigateToPostJob={post} onNavigateToMarketplace={() => {}} />);
    fireEvent.click(screen.getByText('Post your first job'));
    expect(post).toHaveBeenCalled();
    expect(screen.getByText('Browse marketplace')).toBeTruthy();
  });
});
