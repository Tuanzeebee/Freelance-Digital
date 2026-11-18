import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ensureWalletSession, type Session } from '../../../lib/session';
import { useWalletGate } from './ui';

const EMBEDDED = '0xeeee000000000000000000000000000000000001';
const METAMASK = '0xaaaa000000000000000000000000000000000002';
const injected = { id: 'injected', name: 'Injected' };
const privy = { id: 'privy', name: 'Prova Wallet' };
const CORE = '0xcccc000000000000000000000000000000000003';
// A Core extension this site was already allowed to use (eth_accounts answers without a popup).
const core = { id: 'app.core.extension', name: 'Core', isAuthorized: vi.fn(), getAccounts: vi.fn() };

const s = vi.hoisted(() => ({
  account: {} as { address?: string; chainId?: number; isConnected?: boolean; connector?: { id: string } },
  session: null as Session | null,
  embedded: undefined as string | undefined,
  whenProvider: vi.fn(),
  connectAsync: vi.fn(),
  switchAccountAsync: vi.fn(),
  connectors: [] as { id: string }[],
}));

vi.mock('wagmi', () => ({
  useAccount: () => s.account,
  useConnect: () => ({ connectAsync: s.connectAsync, connectors: s.connectors }),
  useSwitchAccount: () => ({ switchAccountAsync: s.switchAccountAsync }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
  useWaitForTransactionReceipt: () => ({}),
  useWriteContract: () => ({}),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('../../../lib/privyWallet', () => ({ PRIVY_CONNECTOR_ID: 'privy', privyWalletAddress: () => s.embedded, whenPrivyProvider: s.whenProvider }));
vi.mock('../../../lib/session', () => ({ useSession: () => s.session, ensureWalletSession: vi.fn() }));

const session = (wallet: string | undefined, wallets: string[]): Session => ({
  accountId: 'acc-1', email: '', displayName: 'Ann', roles: [], wallet, wallets, createdAt: 0,
});

describe('useWalletGate', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  beforeEach(() => {
    vi.clearAllMocks();
    s.account = {};
    s.embedded = undefined;
    s.connectors = [injected, privy];
    s.whenProvider.mockResolvedValue(true);
    s.connectAsync.mockImplementation(async ({ connector }) => ({ accounts: [connector.id === 'privy' ? EMBEDDED : METAMASK] }));
  });

  it('connects the Prova wallet when it is the primary one (no browser extension needed)', async () => {
    s.embedded = EMBEDDED;
    s.session = session(EMBEDDED, [EMBEDDED]);
    expect(await renderHook(() => useWalletGate()).result.current.ensure()).toBe(EMBEDDED);
    expect(s.connectAsync).toHaveBeenCalledWith(expect.objectContaining({ connector: privy }));
    // The Privy connector is no extension brand; its embedded type is set by the server.
    expect(ensureWalletSession).toHaveBeenCalledWith(EMBEDDED, 43113, expect.any(Function), undefined);
  });

  it('links an extension wallet together with the wallet software it is connected through', async () => {
    s.account = { address: METAMASK, chainId: 43113, isConnected: true, connector: { id: 'io.metamask' } };
    s.session = session(undefined, []);
    await renderHook(() => useWalletGate()).result.current.ensure();
    expect(s.connectAsync).not.toHaveBeenCalled();
    expect(ensureWalletSession).toHaveBeenCalledWith(METAMASK, 43113, expect.any(Function), 'metamask');
  });

  it('a Prova wallet attached after the token was minted is still the one to connect', async () => {
    s.embedded = EMBEDDED;
    s.session = session(undefined, [EMBEDDED]);
    await renderHook(() => useWalletGate()).result.current.ensure();
    expect(s.connectAsync).toHaveBeenCalledWith(expect.objectContaining({ connector: privy }));
  });

  it('connects the browser wallet when the primary is an external wallet', async () => {
    s.embedded = EMBEDDED;
    s.session = session(METAMASK, [METAMASK, EMBEDDED]);
    expect(await renderHook(() => useWalletGate()).result.current.ensure()).toBe(METAMASK);
    expect(s.connectAsync).toHaveBeenCalledWith(expect.objectContaining({ connector: injected }));
  });

  it('switches away from a connected non-primary wallet, re-using an existing connection', async () => {
    s.embedded = EMBEDDED;
    s.session = session(EMBEDDED, [EMBEDDED]);
    s.account = { address: METAMASK, chainId: 43113, isConnected: true };
    s.connectAsync.mockRejectedValue(Object.assign(new Error('already'), { name: 'ConnectorAlreadyConnectedError' }));
    s.switchAccountAsync.mockResolvedValue({ accounts: [EMBEDDED] });
    expect(await renderHook(() => useWalletGate()).result.current.ensure()).toBe(EMBEDDED);
    expect(s.switchAccountAsync).toHaveBeenCalledWith({ connector: privy });
  });

  it('reconnects the primary extension wallet by itself after a reload, through its own brand', async () => {
    s.connectors = [injected, privy, core];
    s.session = { ...session(CORE, [CORE]), walletInfo: { [CORE]: { id: 'w1', type: 'core', primary: true } } };
    core.isAuthorized.mockResolvedValue(true);
    core.getAccounts.mockResolvedValue([CORE]);
    renderHook(() => useWalletGate());
    await waitFor(() => expect(s.connectAsync).toHaveBeenCalledWith({ connector: core, chainId: undefined }));
  });

  it('leaves a locked or untrusted wallet to the button: no popup on load', async () => {
    s.connectors = [injected, privy, core];
    s.session = { ...session(CORE, [CORE]), walletInfo: { [CORE]: { id: 'w1', type: 'core', primary: true } } };
    core.isAuthorized.mockResolvedValue(false);
    renderHook(() => useWalletGate());
    await waitFor(() => expect(core.isAuthorized).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0)); // the first try has settled
    core.isAuthorized.mockResolvedValue(true);
    core.getAccounts.mockResolvedValue([METAMASK]); // trusted, but another account is selected
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(core.getAccounts).toHaveBeenCalled());
    expect(s.connectAsync).not.toHaveBeenCalled();
  });

  it('waits for the Prova wallet to be restored after a reload before connecting it', async () => {
    s.session = { ...session(EMBEDDED, [EMBEDDED]), walletInfo: { [EMBEDDED]: { id: 'w1', type: 'embedded', primary: true } } };
    let restored: (ok: boolean) => void = () => undefined;
    s.whenProvider.mockReturnValue(new Promise<boolean>((r) => { restored = r; }));
    const pending = renderHook(() => useWalletGate()).result.current.ensure();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.connectAsync).not.toHaveBeenCalled();
    restored(true);
    expect(await pending).toBe(EMBEDDED);
  });

  it('says the wallet is missing when the Prova wallet never comes back', async () => {
    s.session = { ...session(EMBEDDED, [EMBEDDED]), walletInfo: { [EMBEDDED]: { id: 'w1', type: 'embedded', primary: true } } };
    s.whenProvider.mockResolvedValue(false);
    await expect(renderHook(() => useWalletGate()).result.current.ensure()).rejects.toMatchObject({ code: 'WALLET_NOT_FOUND' });
    expect(s.connectAsync).not.toHaveBeenCalled();
  });

  it('says the wallet is missing when this browser has no extension for it', async () => {
    s.session = session(METAMASK, [METAMASK]);
    s.connectAsync.mockRejectedValue(Object.assign(new Error('Provider not found.'), { name: 'ProviderNotFoundError' }));
    await expect(renderHook(() => useWalletGate()).result.current.ensure()).rejects.toMatchObject({ code: 'WALLET_NOT_FOUND' });
  });

  it('accountWallet answers from the token without needing the wallet in this browser', async () => {
    s.session = session(METAMASK, [METAMASK]);
    expect(await renderHook(() => useWalletGate()).result.current.accountWallet()).toBe(METAMASK);
    expect(s.connectAsync).not.toHaveBeenCalled();
  });

  it('accountWallet connects a wallet when the token has none yet', async () => {
    s.embedded = EMBEDDED;
    s.session = session(undefined, [EMBEDDED]);
    expect(await renderHook(() => useWalletGate()).result.current.accountWallet()).toBe(EMBEDDED);
    expect(s.connectAsync).toHaveBeenCalledWith(expect.objectContaining({ connector: privy }));
  });

  it('is ready only when the connected wallet is the one the token carries', () => {
    s.session = session(EMBEDDED, [EMBEDDED]);
    s.account = { address: METAMASK, isConnected: true };
    expect(renderHook(() => useWalletGate()).result.current.ready).toBe(false);
    s.account = { address: EMBEDDED, isConnected: true };
    expect(renderHook(() => useWalletGate()).result.current.ready).toBe(true);
  });
});
