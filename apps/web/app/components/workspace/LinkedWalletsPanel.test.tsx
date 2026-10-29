import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import { linkWallet, unlinkWallet, type Session } from '../../../lib/session';
import LinkedWalletsPanel from './LinkedWalletsPanel';

const PRIMARY = '0xaaaa000000000000000000000000000000000001';
const SECOND = '0xbbbb000000000000000000000000000000000002';
const EMBEDDED = '0xeeee000000000000000000000000000000000003';
const NEW = '0xcccc000000000000000000000000000000000004';
const metamask = { id: 'io.metamask', name: 'MetaMask' };

const s = vi.hoisted(() => ({
  session: null as Session | null,
  connectAsync: vi.fn(),
  signMessageAsync: vi.fn(),
  connectors: [] as { id: string; name: string }[],
}));
vi.mock('wagmi', () => ({
  useAccount: () => ({}),
  useConnect: () => ({ connectAsync: s.connectAsync, connectors: s.connectors }),
  useSwitchAccount: () => ({ switchAccountAsync: vi.fn() }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignMessage: () => ({ signMessageAsync: s.signMessageAsync }),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113 } }));
vi.mock('../../../lib/walletDiscovery', () => ({ useWalletDiscovery: () => {}, discoveredWalletProvider: () => undefined }));
vi.mock('../../../lib/session', () => ({ useSession: () => s.session, linkWallet: vi.fn(), unlinkWallet: vi.fn() }));

const session = (): Session => ({
  accountId: 'acc-1', email: '', displayName: 'Ann', roles: [], wallet: PRIMARY, createdAt: 0,
  wallets: [SECOND, EMBEDDED, PRIMARY],
  walletInfo: {
    [PRIMARY]: { id: 'w-primary', type: 'metamask', primary: true, linkedAt: '2026-10-01T00:00:00Z' },
    [SECOND]: { id: 'w-second', type: 'okx', primary: false, linkedAt: '2026-10-02T00:00:00Z' },
    [EMBEDDED]: { id: 'w-embedded', type: 'embedded', primary: false, linkedAt: '2026-10-03T00:00:00Z' },
  },
});
const mount = () => render(<QueryClientProvider client={new QueryClient()}><LinkedWalletsPanel lang="EN" /></QueryClientProvider>);
const rowOf = (address: string) => screen.getByText(address).closest('li') as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  s.session = session();
  s.connectors = [metamask];
  window.history.replaceState(null, '', '/?v=dashboard&tab=profile');
  s.connectAsync.mockResolvedValue({ accounts: [NEW], chainId: 43113 });
});
afterEach(cleanup);

describe('LinkedWalletsPanel', () => {
  it('lists the primary wallet first and never offers to unlink the embedded wallet', () => {
    mount();
    const items = screen.getAllByRole('listitem');
    expect(within(items[0]).getByText(PRIMARY)).toBeTruthy();
    expect(within(items[0]).getByText('Primary')).toBeTruthy();
    expect(within(rowOf(SECOND)).getByText('OKX Wallet')).toBeTruthy();
    expect(within(rowOf(EMBEDDED)).queryByRole('button', { name: /Unlink/ })).toBeNull();
    expect(within(rowOf(SECOND)).getByRole('button', { name: `Unlink wallet ${SECOND}` })).toBeTruthy();
  });

  it('links the address the wallet hands over, with its brand, and reports it', async () => {
    vi.mocked(linkWallet).mockResolvedValue();
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Link a new wallet' }));
    expect(screen.getByRole('link', { name: /OKX Wallet/ }).getAttribute('href')).toContain('chromewebstore');
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    expect((await screen.findByRole('status')).textContent).toContain('Linked wallet 0xcccc');
    expect(linkWallet).toHaveBeenCalledWith(NEW, 43113, expect.any(Function), 'metamask');
    expect(screen.queryByRole('button', { name: /MetaMask/ })).toBeNull();
  });

  it('asks for another address instead of signing when the selected one is already linked here', async () => {
    s.connectAsync.mockResolvedValue({ accounts: [SECOND], chainId: 43113 });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Link a new wallet' }));
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('already linked to your account');
    expect(linkWallet).not.toHaveBeenCalled();
  });

  it('explains a wallet that belongs to another account', async () => {
    vi.mocked(linkWallet).mockRejectedValue(new ApiError(409, 'WALLET_ALREADY_LINKED', 'ví đã được liên kết'));
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Link a new wallet' }));
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('linked to another Prova account');
  });

  it('unlinks only after an in-page confirmation', async () => {
    vi.mocked(unlinkWallet).mockResolvedValue(session());
    mount();
    fireEvent.click(within(rowOf(SECOND)).getByRole('button', { name: `Unlink wallet ${SECOND}` }));
    expect(unlinkWallet).not.toHaveBeenCalled();
    fireEvent.click(within(rowOf(SECOND)).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(rowOf(SECOND)).getByRole('button', { name: `Unlink wallet ${SECOND}` }));
    fireEvent.click(within(rowOf(SECOND)).getByRole('button', { name: 'Unlink' }));
    expect((await screen.findByRole('status')).textContent).toContain('Unlinked wallet 0xbbbb');
    expect(unlinkWallet).toHaveBeenCalledWith('w-second', SECOND);
  });

  it('warns that unlinking the primary wallet promotes another, and shows a refusal', async () => {
    vi.mocked(unlinkWallet).mockRejectedValue(new ApiError(400, 'WALLET_LAST_CREDENTIAL', 'x'));
    mount();
    fireEvent.click(within(rowOf(PRIMARY)).getByRole('button', { name: `Unlink wallet ${PRIMARY}` }));
    expect(within(rowOf(PRIMARY)).getByText(/oldest remaining wallet becomes primary/)).toBeTruthy();
    fireEvent.click(within(rowOf(PRIMARY)).getByRole('button', { name: 'Unlink' }));
    expect((await screen.findByRole('alert')).textContent).toContain('only way to sign in');
  });

  it('waits for a wallet being installed and offers a reload that comes back to the chooser', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Link a new wallet' }));
    const okx = screen.getByRole('link', { name: /OKX Wallet/ });
    fireEvent.click(okx);
    expect(okx.textContent).toContain('Waiting for wallet');
    const waiting = screen.getByRole('status');
    expect(waiting.textContent).toContain('Waiting for OKX Wallet');
    expect(within(waiting).getAllByRole('listitem')).toHaveLength(3);
    const links = within(waiting).getAllByRole('link');
    expect(links).toHaveLength(1); // one way out: the reload, in this tab
    expect(links[0].textContent).toBe('Reload to detect the wallet');
    expect(links[0].getAttribute('target')).toBeNull();
    const target = new URL(links[0].getAttribute('href')!);
    expect(target.searchParams.get('linkWallet')).toBe('okx');
    expect(target.searchParams.get('tab')).toBe('profile');
  });

  it('reopens the chooser after the reload and drops the request from the URL', () => {
    window.history.replaceState(null, '', '/?v=dashboard&tab=profile&linkWallet=core');
    mount();
    expect(screen.getByText('Choose a wallet to link')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Waiting for Core');
    expect(window.location.search).toBe('?v=dashboard&tab=profile');
  });

  it('turns the waiting wallet into a link button once the extension is detected', () => {
    window.history.replaceState(null, '', '/?v=dashboard&tab=profile&linkWallet=core');
    const view = mount();
    s.connectors = [metamask, { id: 'app.core.extension', name: 'Core' }];
    view.rerender(<QueryClientProvider client={new QueryClient()}><LinkedWalletsPanel lang="EN" /></QueryClientProvider>);
    expect(screen.getByRole('button', { name: /Core/ })).toBeTruthy();
    expect(screen.queryByText(/Waiting for Core/)).toBeNull();
  });
});
