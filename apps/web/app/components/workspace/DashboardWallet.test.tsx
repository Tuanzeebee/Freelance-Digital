import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import DashboardView from './DashboardView';

// ADR-054: the wallet screen is the testnet wallet of sandbox accounts; nobody else sees an entry to it.
const sess = vi.hoisted(() => {
  const state = { roles: ['BOTH'] as string[], cached: null as null | { roles: string[] } };
  // One object per role set, as the real store returns, so hooks keyed on it stay stable.
  const account = () => {
    if (state.cached?.roles !== state.roles) state.cached = { accountId: 'self', roles: state.roles, wallets: [], email: '', displayName: '', createdAt: 0 } as never;
    return state.cached;
  };
  return Object.assign(state, { account });
});
vi.mock('@/lib/session', async (orig) => ({
  ...(await orig<typeof import('@/lib/session')>()),
  getSession: sess.account,
  useSession: sess.account,
}));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: vi.fn(() => new Promise(() => {})) }));
vi.mock('../wallet/SandboxWalletView', () => ({ default: () => <div data-testid="sandbox-wallet" /> }));
vi.mock('./SpendingDashboardView', () => ({ default: () => <div data-testid="spending" /> }));

const open = (role: 'client' | 'freelancer', tab: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DashboardView lang="VN" theme="light" initialUserRole={role} initialActiveSidebar={tab} />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  sess.roles = ['BOTH'];
});

describe('DashboardView wallet entry', () => {
  it('TestDashboard_NoSandbox_HidesTheWalletEntryInBothRoles', () => {
    const client = open('client', 'spending');
    expect(client.container.querySelector('aside')!.textContent).not.toContain('Ví & Thanh toán');
    cleanup();
    const freelancer = open('freelancer', 'job-list');
    expect(freelancer.container.querySelector('aside')!.textContent).not.toContain('Thu nhập & Ví');
    expect(screen.queryByRole('button', { name: 'Earnings' })).toBeNull(); // mobile tab
  });

  it('TestDashboard_NoSandbox_WalletLinkShowsTheDefaultTab', async () => {
    open('client', 'wallet');
    expect(await screen.findByTestId('spending')).toBeTruthy();
    expect(screen.queryByTestId('sandbox-wallet')).toBeNull();
    expect(screen.queryByText('Nạp tiền (Deposit)')).toBeNull();
  });

  it('TestDashboard_Sandbox_ShowsTheTestnetWallet', async () => {
    sess.roles = ['BOTH', 'SANDBOX'];
    const { container } = open('client', 'wallet');
    expect(container.querySelector('aside')!.textContent).toContain('Ví & Thanh toán');
    expect(await screen.findByTestId('sandbox-wallet')).toBeTruthy();
  });
});
