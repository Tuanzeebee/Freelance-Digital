import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import SandboxWalletView from './SandboxWalletView';

const WALLET = '0xabcdef0000000000000000000000000000001234';
const h = vi.hoisted(() => ({ api: vi.fn(), open: vi.fn(), ensure: vi.fn(), address: undefined as string | undefined }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/nav', () => ({ requestOpen: h.open }));
vi.mock('@/lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('@/lib/useActiveWallet', () => ({ useActiveWallet: () => ({ address: h.address }) }));
vi.mock('wagmi', () => ({ useBalance: () => ({ data: { value: BigInt('250000000000000000') }, refetch: vi.fn() }) }));
vi.mock('./TopupDialog', () => ({ default: () => <div role="dialog" aria-label="top up" /> }));
vi.mock('../marketplace/ui', () => ({
  t: (lang: string, vn: string, en: string) => (lang === 'VN' ? vn : en),
  useWalletGate: () => ({ accountWallet: h.ensure }),
  Button: ({ loading: _l, variant: _v, size: _s, ...p }: Record<string, unknown>) => <button {...p} />,
  Chip: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  CopyValue: ({ display }: { display: string }) => <span>{display}</span>,
  ErrorBox: () => <p role="alert">error</p>,
  Shimmer: () => null,
}));

const ACTIVITY = [
  { kind: 'release', chain_id: 43113, amount_wei: '10000000000000000', address: WALLET, tx_hash: '0xbeef', status: 'SUCCEEDED', order_id: 'o1', at: '2026-11-18T10:00:00Z' },
  { kind: 'topup', chain_id: 43113, amount_wei: '50000000000000000', address: WALLET, tx_hash: '', status: 'CREATED', order_id: null, at: '2026-11-18T09:00:00Z' },
];

function serve(payout: object[] = []) {
  h.api.mockImplementation((path: string) => Promise.resolve(
    path === '/me/wallet/activity' ? { items: ACTIVITY }
      : path === '/assets/sandbox' ? { items: [{ id: 'a1', title: 'Demo kit', price_avax_wei: '20000000000000000' }] }
        : path === '/me/payout-accounts' ? { items: payout } : {}));
}
const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SandboxWalletView lang="VN" /></QueryClientProvider>,
);

describe('SandboxWalletView', () => {
  beforeEach(() => { h.api.mockReset(); h.open.mockReset(); h.ensure.mockReset().mockResolvedValue(WALLET); h.address = WALLET; });
  afterEach(cleanup);

  it('shows the on-chain balance, the history with explorer links and the catalogue', async () => {
    serve();
    mount();
    expect(screen.getByText('0.25 AVAX')).toBeTruthy();
    expect(screen.getByText(/Avalanche Fuji/)).toBeTruthy();
    expect(await screen.findByText('Giải ngân cho người bán')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Xem giao dịch/ }).getAttribute('href')).toBe('https://testnet.snowtrace.io/tx/0xbeef');
    fireEvent.click(await screen.findByRole('button', { name: /Demo kit/ }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'asset-details', assetId: 'a1' });
  });

  it('carries the demo label, the exact wording on Prova\'s power, and no money', async () => {
    serve();
    const { container } = mount();
    await screen.findByText('Giải ngân cho người bán');
    expect(container.textContent).toContain('Bản demo: token testnet không có giá trị');
    expect(container.textContent).toContain('Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý. Việc phân phối tiền bị giới hạn bởi các địa chỉ và điều kiện đã được xác định trong contract. Tuy nhiên, các role được cấp quyền vẫn có thể quyết định thời điểm và tỷ lệ release/refund trong phạm vi số dư còn lại.');
    expect(container.textContent).not.toMatch(/VND|₫|USD|\$/);
  });

  it('opens the top-up dialog', () => {
    serve();
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Nạp testnet/ }));
    expect(screen.getByRole('dialog', { name: 'top up' })).toBeTruthy();
  });

  it('cannot top up without a wallet', () => {
    h.address = undefined;
    serve();
    mount();
    expect((screen.getByRole('button', { name: /Nạp testnet/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Liên kết ví/ }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'profile' });
  });

  it('sets the primary wallet as the payout wallet', async () => {
    serve();
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Dùng ví chính' }));
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/me/payout-accounts', { body: { kind: 'EVM', wallet_address: WALLET } }));
  });

  it('hides the button when the primary wallet already receives payouts', async () => {
    serve([{ id: 'p1', kind: 'EVM', wallet_address: WALLET }]);
    mount();
    expect(await screen.findByText('0xabcd…1234')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Dùng ví chính' })).toBeNull());
  });
});
