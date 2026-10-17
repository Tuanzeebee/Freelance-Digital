import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { privyLogout } from './privy';
import { setPrivyProvider } from './privyWallet';
import { privySync, useSession, type Session } from './session';
import { useEmbeddedWallet } from './useEmbeddedWallet';

const privy = vi.hoisted(() => ({ wallets: [] as unknown[], identityToken: 'id-1' as string | null }));

vi.mock('@privy-io/react-auth', () => ({
  useWallets: () => ({ ready: true, wallets: privy.wallets }),
  useIdentityToken: () => ({ identityToken: privy.identityToken }),
}));
vi.mock('./privy', () => ({ privyLogout: vi.fn() }));
vi.mock('./privyWallet', () => ({ setPrivyProvider: vi.fn() }));
vi.mock('./session', () => ({ privySync: vi.fn(), useSession: vi.fn() }));

// The hook remembers attempted addresses per page load, so each test gets its own wallet.
let n = 0;
let ADDR = '';
const provider = { request: vi.fn() };
const session = (wallets: string[]): Session => ({ accountId: 'acc-1', email: 'a@b.co', displayName: 'Ann', roles: ['CLIENT'], wallets, createdAt: 0 });
const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));

describe('useEmbeddedWallet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ADDR = `0xAbCdEf${String(++n).padStart(34, '0')}`;
    privy.identityToken = 'id-1';
    privy.wallets = [
      { walletClientType: 'metamask', address: '0x0000000000000000000000000000000000000009', getEthereumProvider: vi.fn() },
      { walletClientType: 'privy', address: ADDR, getEthereumProvider: vi.fn().mockResolvedValue(provider) },
    ];
    vi.mocked(useSession).mockReturnValue(session([]));
    vi.mocked(privySync).mockResolvedValue([]);
  });

  it('hands the embedded wallet to wagmi and syncs once across re-renders and instances', async () => {
    const a = renderHook(() => useEmbeddedWallet());
    const b = renderHook(() => useEmbeddedWallet());
    await flush();
    a.rerender();
    b.rerender();
    await flush();

    expect(a.result.current.address).toBe(ADDR);
    expect(setPrivyProvider).toHaveBeenCalledWith(provider);
    expect(privySync).toHaveBeenCalledTimes(1);
    expect(privySync).toHaveBeenCalledWith('id-1');
  });

  it('does not sync when the session already has the address', async () => {
    vi.mocked(useSession).mockReturnValue(session([ADDR.toLowerCase()]));
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(privySync).not.toHaveBeenCalled();
  });

  it('logs out of Privy when the Privy user is not the Prova account', async () => {
    vi.mocked(privySync).mockRejectedValue(new ApiError(403, 'PRIVY_IDENTITY_MISMATCH', 'mismatch'));
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(privyLogout).toHaveBeenCalledTimes(1);
  });

  it('clears the wagmi provider when the embedded wallet is gone', async () => {
    privy.wallets = [];
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(setPrivyProvider).toHaveBeenCalledWith(undefined);
    expect(privySync).not.toHaveBeenCalled();
  });
});
