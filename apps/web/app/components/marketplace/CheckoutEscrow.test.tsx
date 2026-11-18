import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CheckoutPanel } from './CheckoutPanel';
import { provaEscrowAbi } from '../../../lib/provaEscrowAbi';

const BUYER = '0xaaaa000000000000000000000000000000000001';
const h = vi.hoisted(() => ({
  session: { accountId: 'buyer', roles: ['SANDBOX'], wallet: '', wallets: [] as string[] } as Record<string, unknown>,
  api: vi.fn(), open: vi.fn(), write: vi.fn(), switchChain: vi.fn(), balance: undefined as bigint | undefined,
  account: {} as Record<string, unknown>,
}));

vi.mock('wagmi', () => ({
  useAccount: () => h.account,
  useBalance: () => ({ data: h.balance === undefined ? undefined : { value: h.balance } }),
  useConnect: () => ({ connectAsync: vi.fn(), connectors: [] }),
  useSendTransaction: () => ({ sendTransactionAsync: vi.fn() }),
  useSwitchAccount: () => ({ switchAccountAsync: vi.fn() }),
  useSwitchChain: () => ({ switchChainAsync: h.switchChain }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
  useWaitForTransactionReceipt: () => ({}),
  useWriteContract: () => ({ writeContractAsync: h.write }),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('../../../lib/session', () => ({ useSession: () => h.session, ensureWalletSession: vi.fn() }));
vi.mock('../../../lib/api', async (original) => ({ ...(await original<typeof import('../../../lib/api')>()), api: h.api }));
vi.mock('../../../lib/nav', async (original) => ({ ...(await original<typeof import('../../../lib/nav')>()), requestOpen: h.open }));

const SIG = `0x${'ab'.repeat(65)}`;
const PAYMENT = {
  method: 'evm_escrow', chain_id: 43113, contract: '0x9999999999999999999999999999999999999999',
  order_ref: `0x${'11'.repeat(32)}`, buyer: BUYER, seller: '0x1234561111111111111111111111111111111111',
  amount_wei: '10000000000000000', deadline: 1893456000, signature: SIG, expires_at: '2030-01-01T00:00:00Z',
};
const order = (payment: object = PAYMENT, extra: object = {}) => ({
  order_id: 'o1', order_code: 'FDA1', status: 'AWAITING_PAYMENT', payment_rail: 'ONCHAIN_WALLET', asset_id: 'a1', currency: 'AVAX_WEI',
  amount: '10000000000000000', payment_expires_at: '2030-01-01T00:00:00Z', created_at: new Date().toISOString(), payment, ...extra,
});

function serve(o: ReturnType<typeof order> | null, methods: string[] = ['evm_escrow']) {
  h.api.mockImplementation((path: string) => Promise.resolve(
    path.startsWith('/me/orders') ? { items: o ? [{ order: o }] : [] }
      : path.startsWith('/orders/payment-methods') ? { methods }
        : path === '/orders/o1' ? o
          : path === '/orders' ? order() : {}));
}
const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <CheckoutPanel lang="VN" assetId="a1" priceVnd={100000} priceWei="10000000000000000" />
  </QueryClientProvider>,
);
const payButton = () => screen.findByRole('button', { name: /Trả bằng ví \(testnet\)/ });

describe('Checkout through ProvaEscrow (ADR-054)', () => {
  beforeEach(() => {
    h.api.mockReset(); h.open.mockReset(); h.write.mockReset().mockResolvedValue(`0x${'cd'.repeat(32)}`); h.switchChain.mockReset();
    h.balance = BigInt('1000000000000000000');
    h.account = { address: BUYER, chainId: 43113, isConnected: true };
  });
  afterEach(cleanup);

  it('offers the testnet rail only when the server does, asking about this asset', async () => {
    serve(null, ['vietqr']);
    mount();
    await screen.findByRole('button', { name: /Bank QR|Chuyển khoản QR/ });
    expect(h.api).toHaveBeenCalledWith('/orders/payment-methods?asset_id=a1');
    expect(screen.queryByRole('button', { name: /testnet/ })).toBeNull();
  });

  it('a demo listing shows only the testnet rail, with the demo label', async () => {
    serve(null);
    mount();
    const rail = await payButton();
    expect(rail.textContent).toContain('Bản demo');
    expect(rail.textContent).toContain('0.01 AVAX testnet');
    expect(screen.queryByRole('button', { name: /Chuyển khoản QR/ })).toBeNull();
  });

  it('explains a demo listing to an account that cannot buy it', async () => {
    serve(null, []);
    mount();
    expect(await screen.findByText(/chỉ tài khoản sandbox mua được/)).toBeTruthy();
  });

  it('creates the order on the contract rail', async () => {
    serve(null);
    mount();
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(await payButton());
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/orders', { body: { asset_id: 'a1', payment_method: 'evm_escrow' } }));
  });

  it('waits for the signed quote before allowing payment', async () => {
    serve(order({ ...PAYMENT, signature: '' }));
    mount();
    const b = await screen.findByRole('button', { name: /Đang chuẩn bị báo giá/ }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
  });

  it('deposits exactly what the quote says and reports the hash', async () => {
    serve(order());
    mount();
    expect(await screen.findByText('0xaaaa…0001')).toBeTruthy(); // the wallet the order is bound to
    fireEvent.click(await payButton());
    await waitFor(() => expect(h.write).toHaveBeenCalledWith(expect.objectContaining({
      account: BUYER, address: PAYMENT.contract, abi: provaEscrowAbi, functionName: 'deposit', chainId: 43113,
      value: BigInt(PAYMENT.amount_wei),
      args: [PAYMENT.order_ref, PAYMENT.seller, BigInt(PAYMENT.amount_wei), BigInt(PAYMENT.deadline), SIG],
    })));
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/orders/o1/chain-submission', { body: { chain_id: 43113, tx_hash: `0x${'cd'.repeat(32)}` } }));
  });

  it('switches the wallet to the right network first', async () => {
    h.account = { address: BUYER, chainId: 1, isConnected: true };
    serve(order());
    mount();
    fireEvent.click(await payButton());
    await waitFor(() => expect(h.switchChain).toHaveBeenCalledWith({ chainId: 43113 }));
    await waitFor(() => expect(h.write).toHaveBeenCalled());
  });

  it('refuses a wallet other than the one in the quote', async () => {
    h.account = { address: '0xbbbb000000000000000000000000000000000002', chainId: 43113, isConnected: true };
    serve(order());
    mount();
    fireEvent.click(await payButton());
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(h.write).not.toHaveBeenCalled();
  });

  it('says so when the user rejects the signature', async () => {
    h.write.mockRejectedValue({ name: 'ContractFunctionExecutionError', cause: { name: 'UserRejectedRequestError' } });
    serve(order());
    mount();
    fireEvent.click(await payButton());
    expect(await screen.findByText('Bạn đã huỷ ký giao dịch.')).toBeTruthy();
  });

  it('sends a wallet without funds to the top-up screen', async () => {
    h.balance = BigInt(1);
    serve(order());
    mount();
    expect(((await payButton()) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Nạp trong Ví của tôi' }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'wallet' });
  });

  it('offers no simulated payment on a contract order', async () => {
    serve(order());
    mount();
    await payButton();
    expect(screen.queryByRole('button', { name: /Giả lập/ })).toBeNull();
  });
});
