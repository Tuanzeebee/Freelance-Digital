import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CheckoutPanel } from './CheckoutPanel';

vi.mock('wagmi', () => ({
  useAccount: () => ({}),
  useConnect: () => ({ connectAsync: vi.fn(), connectors: [] }),
  useSendTransaction: () => ({ sendTransactionAsync: vi.fn() }),
  useSwitchAccount: () => ({ switchAccountAsync: vi.fn() }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
  useWaitForTransactionReceipt: () => ({}),
  useWriteContract: () => ({}),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('../../../lib/rate', () => ({ useAvaxVndRate: () => ({}) }));
const h = vi.hoisted(() => ({ session: null as null | { accountId: string }, api: vi.fn() }));
vi.mock('../../../lib/session', () => ({ useSession: () => h.session, ensureWalletSession: vi.fn() }));
vi.mock('../../../lib/api', async (original) => ({ ...(await original<typeof import('../../../lib/api')>()), api: h.api }));

describe('CheckoutPanel', () => {
  afterEach(() => { cleanup(); h.session = null; });

  it('asks for the project name and the terms before a Commercial order (ADR-050)', async () => {
    h.session = { accountId: 'buyer' };
    h.api.mockReset().mockImplementation((path: string) => Promise.resolve(
      path.startsWith('/me/orders') ? { items: [] } : path === '/orders/payment-methods' ? { methods: ['vietqr'] } : { order_id: 'o1', status: 'AWAITING_PAYMENT' }));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CheckoutPanel lang="EN" assetId="a1" priceVnd={100000} priceWei={null} license={{ tier: 'commercial', price_vnd: 250000, price_avax_wei: '' }} />
      </QueryClientProvider>,
    );
    const qr = await screen.findByRole('button', { name: /Bank QR/ });
    expect(qr.textContent).toContain('250.000');
    expect(screen.getByText(/shown publicly on the license verification page/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Commercial license terms/ }));
    expect(qr.matches(':disabled')).toBe(true); // Commercial names one end product
    fireEvent.change(screen.getByLabelText(/Product \/ project/), { target: { value: ' Shop A ' } });
    expect(qr.matches(':disabled')).toBe(false);
    fireEvent.click(qr);
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/orders', { body: {
      asset_id: 'a1', payment_method: 'vietqr', license: 'commercial', project_name: 'Shop A', accept_terms: true } }));
  });

  it('offers a sign-in link to guests instead of a dead end', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CheckoutPanel lang="VN" assetId="a1" priceVnd={250000} priceWei={null} />
      </QueryClientProvider>,
    );
    const link = screen.getByRole('link', { name: 'Đăng nhập để mua' });
    expect(link.getAttribute('href')).toBe('/?v=login');
  });
});
