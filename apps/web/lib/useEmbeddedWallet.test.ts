import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { privyLogout } from './privy';
import { setPrivyProvider } from './privyWallet';
import { privySync, useSession, type Session } from './session';
import { useEmbeddedWallet } from './useEmbeddedWallet';

// identityToken: the hook's cached token, which lags behind a wallet created after login.
const privy = vi.hoisted(() => ({
  wallets: [] as unknown[],
  user: null as { id: string; linkedAccounts: unknown[] } | null,
  createWallet: vi.fn(),
  identityToken: 'stale-id' as string | null,
  getIdentityToken: vi.fn(),
}));

vi.mock('@privy-io/react-auth', () => ({
  useWallets: () => ({ ready: true, wallets: privy.wallets }),
  usePrivy: () => ({ user: privy.user }),
  useCreateWallet: () => ({ createWallet: privy.createWallet }),
  useIdentityToken: () => ({ identityToken: privy.identityToken }),
  getIdentityToken: privy.getIdentityToken,
}));
const wagmi = vi.hoisted(() => ({ current: undefined as string | undefined, connect: vi.fn(), switchAccount: vi.fn() }));
vi.mock('wagmi/actions', () => ({
  getAccount: () => ({ address: wagmi.current }),
  connect: wagmi.connect,
  switchAccount: wagmi.switchAccount,
}));
vi.mock('./wagmi', () => ({ CHAIN: { id: 43113 }, wagmiConfig: { connectors: [{ id: 'injected' }, { id: 'privy' }] } }));
vi.mock('./privy', () => ({ privyLogout: vi.fn() }));
vi.mock('./privyWallet', () => ({ PRIVY_CONNECTOR_ID: 'privy', setPrivyProvider: vi.fn() }));
vi.mock('./session', () => ({ privySync: vi.fn(), useSession: vi.fn() }));

// The hook remembers attempted addresses per page load, so each test gets its own wallet.
let n = 0;
let ADDR = '';
const provider = { request: vi.fn() };
const session = (wallets: string[], wallet?: string): Session => ({ accountId: 'acc-1', email: 'a@b.co', displayName: 'Ann', roles: ['CLIENT'], wallets, wallet, createdAt: 0 });
const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));

describe('useEmbeddedWallet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ADDR = `0xAbCdEf${String(++n).padStart(34, '0')}`;
    privy.identityToken = 'stale-id';
    privy.getIdentityToken.mockResolvedValue('fresh-id');
    privy.wallets = [
      { walletClientType: 'metamask', address: '0x0000000000000000000000000000000000000009', getEthereumProvider: vi.fn() },
      { walletClientType: 'privy', address: ADDR, getEthereumProvider: vi.fn().mockResolvedValue(provider) },
    ];
    privy.user = { id: `did:privy:${n}`, linkedAccounts: [{ type: 'wallet', chainType: 'ethereum', walletClientType: 'privy', address: ADDR }] };
    privy.createWallet.mockResolvedValue({});
    wagmi.current = '0x0000000000000000000000000000000000000009';
    wagmi.connect.mockResolvedValue({ accounts: [ADDR] });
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
    expect(setPrivyProvider).toHaveBeenCalledWith(provider, ADDR);
    expect(privySync).toHaveBeenCalledTimes(1);
    expect(privySync).toHaveBeenCalledWith('fresh-id');
  });

  // M4: the cached token predates the wallet, so it must not be what gets synced.
  it('syncs with a freshly fetched identity token, even before the cached one exists', async () => {
    privy.identityToken = null;
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(privy.getIdentityToken).toHaveBeenCalledTimes(1);
    expect(privySync).toHaveBeenCalledWith('fresh-id');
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

  // A reload reconnects wagmi to the extension used last, not to the session's embedded wallet.
  it('makes the embedded wallet current in wagmi when the session acts with it', async () => {
    vi.mocked(useSession).mockReturnValue(session([ADDR.toLowerCase()], ADDR.toLowerCase()));
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(wagmi.connect).toHaveBeenCalledWith(expect.anything(), { connector: { id: 'privy' }, chainId: 43113 });
  });

  it('switches to the embedded wallet when wagmi already holds its connection', async () => {
    vi.mocked(useSession).mockReturnValue(session([ADDR.toLowerCase()], ADDR.toLowerCase()));
    wagmi.connect.mockRejectedValue(Object.assign(new Error('x'), { name: 'ConnectorAlreadyConnectedError' }));
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(wagmi.switchAccount).toHaveBeenCalledWith(expect.anything(), { connector: { id: 'privy' } });
  });

  it('leaves wagmi alone when the session acts with an external wallet or it is already current', async () => {
    vi.mocked(useSession).mockReturnValue(session([], '0x0000000000000000000000000000000000000009'));
    const h = renderHook(() => useEmbeddedWallet());
    await flush();
    h.unmount();
    vi.mocked(useSession).mockReturnValue(session([ADDR.toLowerCase()], ADDR.toLowerCase()));
    wagmi.current = ADDR;
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(wagmi.connect).not.toHaveBeenCalled();
  });

  // Headless Google/GitHub/email login never runs Privy's createOnLogin.
  it('creates the embedded wallet once for a signed-in user without one', async () => {
    privy.wallets = [];
    privy.user!.linkedAccounts = [{ type: 'google_oauth' }, { type: 'wallet', chainType: 'ethereum', walletClientType: 'metamask' }];
    const a = renderHook(() => useEmbeddedWallet());
    renderHook(() => useEmbeddedWallet());
    await flush();
    a.rerender();
    await flush();
    expect(privy.createWallet).toHaveBeenCalledTimes(1);
  });

  it('does not create a wallet when the user already has one', async () => {
    privy.user!.linkedAccounts = [{ type: 'wallet', chainType: 'ethereum', walletClientType: 'privy-v2' }];
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(privy.createWallet).not.toHaveBeenCalled();
  });

  it('does not create a wallet without a Prova session (TOTP pending, failed or restricted login)', async () => {
    privy.user!.linkedAccounts = [];
    vi.mocked(useSession).mockReturnValue(null);
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(privy.createWallet).not.toHaveBeenCalled();
  });

  it('survives a failed wallet creation', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    privy.user!.linkedAccounts = [];
    privy.createWallet.mockRejectedValue(new Error('boom'));
    renderHook(() => useEmbeddedWallet());
    await flush();
    expect(warn).toHaveBeenCalledWith('Privy wallet creation failed', 'Error');
    warn.mockRestore();
  });
});
