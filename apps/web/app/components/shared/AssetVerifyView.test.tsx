import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const fx = vi.hoisted(() => ({
  ownership: {
    registered: true, chain_id: 43113,
    contract: '0x73a343aC31362fA33F752879f1DD7E69D795f8B5',
    onchain_asset_id: `0x${'11'.repeat(32)}`, content_hash: `0x${'22'.repeat(32)}`,
    owner_wallet: '0x1111111111111111111111111111111111111111',
    registered_at: '2026-11-18T11:56:16Z',
  } as Record<string, unknown>,
  chain: ['0x1111111111111111111111111111111111111111', BigInt(1763466976)] as readonly [string, bigint],
  api: vi.fn(),
  read: vi.fn(),
}));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: fx.api }));
vi.mock('@/lib/registry', async (original) => ({ ...(await original<typeof import('@/lib/registry')>()), readOwnership: fx.read }));

import AssetVerifyView from './AssetVerifyView';
import { OwnershipCard } from '../marketplace/VerifyNFTOwnershipView';

const ID = '2930e79a-c925-4db9-9e44-d8e7951bf181';

function open(query: string) {
  window.history.replaceState(null, '', `/verify${query}`);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><AssetVerifyView /></QueryClientProvider>);
}

beforeEach(() => {
  localStorage.setItem('lang', 'VN');
  fx.api.mockImplementation(async (path: string) => (path.endsWith('/ownership') ? fx.ownership : path.endsWith('receipt-keys') ? { keys: [] } : { receipts: [] }));
  fx.read.mockImplementation(async () => fx.chain);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('AssetVerifyView', () => {
  it('rejects an asset id that is not a UUID without calling the API', async () => {
    open('?asset=not-a-uuid');
    expect(await screen.findByText('Mã tài sản phải là UUID hợp lệ.')).toBeTruthy();
    expect(fx.api).not.toHaveBeenCalled();
  });

  it('reads the chain, says the records match and what that does not prove', async () => {
    open(`?asset=${ID}`);
    expect(await screen.findByText('Bản ghi trên chuỗi khớp với Prova')).toBeTruthy();
    expect(screen.getByText(/không kiểm tệp bạn đã tải, không nói ai là tác giả/)).toBeTruthy();
    expect(screen.getByText(/so được gói bạn đã tải về/)).toBeTruthy();
    expect(await screen.findByText('Chưa có biên nhận ký số cho tài sản này.')).toBeTruthy();
    expect(fx.api).toHaveBeenCalledWith(`/assets/${ID}/ownership`);
    expect(fx.read).toHaveBeenCalledWith(fx.ownership.contract, fx.ownership.onchain_asset_id, fx.ownership.content_hash);
    expect(screen.getByText('Avalanche Fuji · Testnet')).toBeTruthy();
  });

  it('trusts the chain when its owner differs from the platform record', async () => {
    fx.read.mockImplementation(async () => ['0x2222222222222222222222222222222222222222', BigInt(1)] as const);
    open(`?asset=${ID}`);
    expect(await screen.findByText('Blockchain KHÔNG khớp')).toBeTruthy();
  });

  it('OwnershipCard elsewhere links to the public verify page', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><OwnershipCard lang="VN" assetId={ID} /></QueryClientProvider>);
    const link = await screen.findByRole('link', { name: /Trang kiểm chứng công khai/ });
    expect(link.getAttribute('href')).toBe(`/verify?asset=${ID}`);
  });

  it('does not link to itself', async () => {
    open(`?asset=${ID}`);
    await screen.findByText('Bản ghi trên chuỗi khớp với Prova');
    expect(screen.queryByRole('link', { name: /Trang kiểm chứng công khai/ })).toBeNull();
  });
});
