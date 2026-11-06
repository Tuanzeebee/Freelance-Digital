import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import ArbiterWalletsView from './ArbiterWalletsView';
import { api } from '../../../lib/api';

const w = vi.hoisted(() => ({ sign: vi.fn(), address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' }));
vi.mock('wagmi', () => ({
  useAccount: () => ({ address: w.address, chainId: 43113, isConnected: true }),
  useConnect: () => ({ connectAsync: vi.fn(), connectors: [] }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignTypedData: () => ({ signTypedDataAsync: w.sign }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
  useSwitchAccount: () => ({ switchAccountAsync: vi.fn() }),
  useWaitForTransactionReceipt: () => ({}),
  useWriteContract: () => ({}),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('../../../lib/session', () => ({
  useSession: () => ({ accountId: 'me', roles: ['ADMIN'] }),
  isAdmin: () => true,
  ensureWalletSession: vi.fn(),
}));
vi.mock('../../../lib/api', async (original) => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));

const regTD = {
  domain: { name: 'Prova arbiter-registration', version: '1', chainId: 43113, salt: '0x1b2d0b1e1e1f92535058c26c3a6dd7a699ab7341a7e919be2e81711d0760722a' },
  types: { ArbiterRegistration: [
    { name: 'accountId', type: 'bytes32' }, { name: 'wallet', type: 'address' }, { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' },
  ] },
  primaryType: 'ArbiterRegistration',
  message: { accountId: '0x' + '0'.repeat(64), wallet: w.address },
};
let wallets: object[];

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ArbiterWalletsView lang="EN" />
  </QueryClientProvider>,
);

beforeEach(() => {
  wallets = [];
  w.sign.mockReset();
  w.sign.mockResolvedValue('0x' + 'cd'.repeat(65));
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (p: string, o?: { body?: Record<string, unknown> }) => {
    if (p === '/staff/arbiter-wallets' && !o) return { wallets };
    if (p.startsWith('/staff/arbiter-wallets/typed-data')) return regTD;
    if (p === '/staff/arbiter-wallets') return { id: 'new', account_id: 'me', address: w.address.toLowerCase(), registered_at: '2026-11-05T00:00:00Z', state: 'pending' };
    if (p.endsWith('/approve')) return {};
    if (p === '/orders/payment-methods') return { methods: ['vietqr'] };
    throw new Error('unexpected ' + p);
  }) as never);
});
afterEach(cleanup);

describe('ArbiterWalletsView', () => {
  it('ArbiterWallets_Register_SignsTheRegistrationDomainAndPostsProof', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Sign and register/ }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/staff/arbiter-wallets', expect.objectContaining({ body: expect.anything() })));
    expect(api).toHaveBeenCalledWith(`/staff/arbiter-wallets/typed-data?wallet=${w.address}`);
    const signed = w.sign.mock.calls[0][0];
    expect(signed.domain.name).toBe('Prova arbiter-registration');
    expect(signed.primaryType).toBe('ArbiterRegistration');
    const body = vi.mocked(api).mock.calls.find((c) => c[0] === '/staff/arbiter-wallets' && c[1])![1] as { body: Record<string, unknown> };
    expect(body.body).toMatchObject({ wallet: w.address, signature: '0x' + 'cd'.repeat(65), nonce: signed.message.nonce.toString() });
    expect(body.body).not.toHaveProperty('account_id'); // the account comes from the gateway identity only
  });

  it('ArbiterWallets_PendingOfAnotherStaff_CanBeApprovedButNotOwn', async () => {
    wallets = [
      { id: 'mine', account_id: 'me', address: '0xaaa0000000000000000000000000000000000001', registered_at: '2026-11-05T00:00:00Z', state: 'pending' },
      { id: 'theirs', account_id: 'other', address: '0xbbb0000000000000000000000000000000000002', registered_at: '2026-11-05T00:00:00Z', state: 'pending' },
    ];
    mount();
    expect(await screen.findByText('Waiting for another admin.')).toBeTruthy();
    const approve = screen.getAllByRole('button', { name: /^Approve$/ });
    expect(approve).toHaveLength(1); // only the other staff member's wallet
    fireEvent.click(approve[0]);
    await waitFor(() => expect(api).toHaveBeenCalledWith('/staff/arbiter-wallets/theirs/approve', { method: 'POST' }));
  });
});
