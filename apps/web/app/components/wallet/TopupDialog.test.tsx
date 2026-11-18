import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';
import TopupDialog from './TopupDialog';

const h = vi.hoisted(() => ({ api: vi.fn(), ensure: vi.fn() }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('../marketplace/ui', () => ({
  t: (lang: string, vn: string, en: string) => (lang === 'VN' ? vn : en),
  useWalletGate: () => ({ accountWallet: h.ensure }),
  ErrorBox: ({ error }: { error: Error }) => <p role="alert">{error.message}</p>,
}));

const TOPUP = { id: 't1', status: 'CREATED', chain_id: 43113, amount_wei: '50000000000000000', address: '0xabcdef0000000000000000000000000000001234', expires_at: new Date(Date.now() + 600_000).toISOString() };
const URL = 'https://prova.test/sandbox/topup/t1#secret';

const mount = (onSent = vi.fn()) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <TopupDialog lang="VN" onClose={vi.fn()} onSent={onSent} />
  </QueryClientProvider>,
);

function serve(status: string, extra: object = {}) {
  h.api.mockImplementation((path: string, init?: { body?: unknown }) => Promise.resolve(
    path === '/wallet/topups' && init?.body ? { topup: TOPUP, url: URL } : { ...TOPUP, status, ...extra }));
}

describe('TopupDialog', () => {
  beforeEach(() => { h.api.mockReset(); h.ensure.mockReset().mockResolvedValue('0xabc'); });
  afterEach(cleanup);

  it('offers the packs in testnet tokens and no money', () => {
    const { baseElement } = mount();
    expect(screen.getByRole('button', { name: '0.05 AVAX testnet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '0.1 AVAX testnet' })).toBeTruthy();
    expect(baseElement.textContent).not.toMatch(/VND|₫|đồng/);
    expect(h.api).not.toHaveBeenCalled(); // opening the dialog spends no quota
  });

  it('draws the QR and links the confirm page', async () => {
    serve('CREATED');
    mount();
    fireEvent.click(screen.getByRole('button', { name: '0.05 AVAX testnet' }));
    const qr = await screen.findByRole('img', { name: /Sandbox Bank/ });
    expect(qr.tagName.toLowerCase()).toBe('svg');
    expect(qr.querySelector('path')?.getAttribute('d')).toMatch(/^M\d+ \d+h1v1h-1z/);
    expect(h.ensure).toHaveBeenCalled();
    expect(h.api).toHaveBeenCalledWith('/wallet/topups', { body: { chain_id: 43113, pack: 'small' } });
    expect(screen.getByRole('link', { name: /Xác nhận trên máy này/ }).getAttribute('href')).toBe(URL);
    expect(screen.getByText(/Đây không phải VietQR/)).toBeTruthy();
  });

  it('follows the top-up until it is sent', async () => {
    serve('SENT', { tx_hash: '0xfeed' });
    const onSent = vi.fn();
    mount(onSent);
    fireEvent.click(screen.getByRole('button', { name: '0.1 AVAX testnet' }));
    const link = await screen.findByRole('link', { name: /Xem giao dịch/ });
    expect(link.getAttribute('href')).toBe('https://testnet.snowtrace.io/tx/0xfeed');
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
  });

  it('explains a failure and offers a new code', async () => {
    serve('FAILED', { reason: 'FAUCET_LOW' });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '0.05 AVAX testnet' }));
    expect(await screen.findByText(/Nguồn token testnet đang cạn/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mã mới' }));
    expect(screen.getByRole('button', { name: '0.05 AVAX testnet' })).toBeTruthy();
  });

  it('reports the daily limit', async () => {
    h.api.mockRejectedValue(new ApiError(429, 'TOPUP_QUOTA', 'limit reached'));
    mount();
    fireEvent.click(screen.getByRole('button', { name: '0.05 AVAX testnet' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
