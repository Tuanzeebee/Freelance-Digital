import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
vi.mock('../../../lib/session', () => ({ useSession: () => null, ensureWalletSession: vi.fn() }));

describe('CheckoutPanel', () => {
  afterEach(cleanup);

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
