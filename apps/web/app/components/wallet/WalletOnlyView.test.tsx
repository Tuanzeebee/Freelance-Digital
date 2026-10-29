import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import WalletOnlyView from './WalletOnlyView';

const ADDR = '0xAbCdEf0000000000000000000000000000001234';
const privy = vi.hoisted(() => ({
  exportWallet: vi.fn(),
  logout: vi.fn(),
  address: undefined as string | undefined,
  real: false, // true: run the real useEmbeddedWallet against a Privy embedded wallet
  wallets: [] as unknown[],
}));

vi.mock('@privy-io/react-auth', () => ({
  usePrivy: () => ({ exportWallet: privy.exportWallet, logout: privy.logout }),
  useWallets: () => ({ ready: true, wallets: privy.wallets }),
  useCreateWallet: () => ({ createWallet: vi.fn() }),
  getIdentityToken: async () => 'id-1',
}));
vi.mock('../../../lib/privyWallet', async (orig) => ({ ...(await orig<typeof import('../../../lib/privyWallet')>()), setPrivyProvider: vi.fn() }));
vi.mock('../../../lib/useEmbeddedWallet', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/useEmbeddedWallet')>('../../../lib/useEmbeddedWallet');
  return { useEmbeddedWallet: () => (privy.real ? actual.useEmbeddedWallet() : { address: privy.address, ready: true }) };
});
vi.mock('wagmi', async (orig) => ({ ...(await orig<typeof import('wagmi')>()), useBalance: () => ({ data: { value: BigInt('1500000000000000000') } }) }));

describe('WalletOnlyView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    privy.address = ADDR;
    privy.real = false;
    privy.logout.mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it('shows address, AVAX balance and Export key', () => {
    render(<WalletOnlyView lang="VN" onLogout={vi.fn()} />);
    expect(screen.getByText(/Tài khoản đang bị hạn chế\. Bạn vẫn xem được ví/)).toBeTruthy();
    expect(screen.getByText(/0xAbCd\.\.\.1234/)).toBeTruthy();
    expect(screen.getByText('1.5000')).toBeTruthy();
    expect(screen.getByText('Fuji · demo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xuất khóa' }));
    expect(privy.exportWallet).toHaveBeenCalledTimes(1);
  });

  it('never calls the Prova API', async () => {
    // Real useEmbeddedWallet with an embedded wallet, an identity token and no Prova session:
    // its !session guard is what keeps privySync (POST /api/v1/auth/privy/sync) from running.
    privy.real = true;
    privy.wallets = [{ walletClientType: 'privy', address: ADDR, getEthereumProvider: vi.fn().mockResolvedValue({}) }];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    render(<WalletOnlyView lang="VN" onLogout={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Xuất khóa' })).toBeTruthy();
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes('/api/v1'))).toEqual([]);
    fetchSpy.mockRestore();
  });

  it('logout signs out of Privy, then calls onLogout', async () => {
    const onLogout = vi.fn();
    render(<WalletOnlyView lang="EN" onLogout={onLogout} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
    expect(privy.logout).toHaveBeenCalledTimes(1);
    expect(privy.logout.mock.invocationCallOrder[0]).toBeLessThan(onLogout.mock.invocationCallOrder[0]);
  });

  it('without an embedded wallet shows a note and no Export key', () => {
    privy.address = undefined;
    render(<WalletOnlyView lang="VN" onLogout={vi.fn()} />);
    expect(screen.getByText(/chưa có ví/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xuất khóa' })).toBeNull();
  });
});
