import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('./CheckoutPanel', () => ({ CheckoutPanel: () => null, DownloadButton: () => null }));
vi.mock('./VerifyNFTOwnershipView', () => ({ OwnershipCard: () => null }));

const fixture = vi.hoisted(() => ({
  asset: {
    id: 'asset-ui', title: 'Aster Ledger — Fintech Dashboard Kit', description: 'A production-ready fintech dashboard template.',
    category: 'fintech', asset_type: 'template_web', tags: ['React', 'Next.js', 'TypeScript'], version: 2,
    license: 'commercial', price_vnd: 2400000, price_avax_wei: '22000000000000000000',
    file_count: 128, size_bytes: 245000000, seller_id: 'seller-ui', seller_wallet: '0x1111111111111111111111111111111111111111',
    onchain_asset_id: '0x1287', listed_at: '2026-01-12T00:00:00Z',
    preview: { tree: [{ path: 'src/app.tsx', size: 1024 }], languages: { tsx: 1 }, readme: { path: 'README.md', text: 'Setup instructions' } },
  } as import('@/lib/assets').PublicAsset | import('@/lib/assets').Asset,
  list: vi.fn(), unlist: vi.fn(),
}));
vi.mock('@/lib/assets', async (original) => ({
  ...await original<typeof import('@/lib/assets')>(),
  useAsset: () => ({ data: { asset: fixture.asset }, isLoading: false }),
  useCategories: () => ({ data: [{ slug: 'fintech', name_vi: 'Fintech', name_en: 'Fintech' }] }),
  useAssetMutations: () => ({ list: { mutate: fixture.list }, unlist: { mutate: fixture.unlist } }),
  track: vi.fn(),
}));

import AssetDetailsView, { Description } from './AssetDetailsView';

describe('AssetDetailsView', () => {
  afterEach(cleanup);

  it('keeps the buyer preview, real download policy and back navigation', () => {
    const back = vi.fn();
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={back} />);
    expect(screen.getByRole('heading', { name: fixture.asset.title })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Verification report' })).toBeTruthy();
    expect(screen.getByText('4/4 passed')).toBeTruthy();
    expect(screen.getByText('Private link valid for 5 minutes, decrypted as it streams')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /README/ }));
    expect(screen.getByText('Setup instructions')).toBeTruthy();
    const scroll = vi.fn();
    document.getElementById('asset-preview')!.scrollIntoView = scroll;
    fireEvent.click(screen.getByRole('button', { name: 'Preview files' }));
    expect(scroll).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Marketplace/ }));
    expect(back).toHaveBeenCalledOnce();
  });

  it('preserves owner pause, edit and new-version actions', () => {
    const publicAsset = fixture.asset;
    fixture.asset = { ...publicAsset, owner_id: 'seller-ui', status: 'REGISTERED', sale_status: 'LISTED', created_at: '', updated_at: '' };
    const edit = vi.fn();
    const version = vi.fn();
    try {
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} onEdit={edit} onNewVersion={version} />);
      fireEvent.click(screen.getByRole('button', { name: 'Pause sales' }));
      expect(fixture.unlist).toHaveBeenCalledWith('asset-ui');
      fireEvent.click(screen.getByRole('button', { name: 'Edit details & price' }));
      expect(edit).toHaveBeenCalledWith('asset-ui');
      fireEvent.click(screen.getByRole('button', { name: 'Publish new version' }));
      expect(version).toHaveBeenCalledWith('asset-ui');
    } finally { fixture.asset = publicAsset; }
  });
});

describe('Description', () => {
  afterEach(cleanup);

  it('shows short text in full without a toggle', () => {
    render(<Description lang="VN" text="Mô tả ngắn." />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('clamps long text and expands it on demand', () => {
    render(<Description lang="VN" text={'x'.repeat(400)} />);
    const toggle = screen.getByRole('button', { name: 'Xem thêm' });
    expect(screen.getByText('x'.repeat(400)).className).toContain('line-clamp-3');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toBe('Thu gọn');
    expect(screen.getByText('x'.repeat(400)).className).not.toContain('line-clamp-3');
  });
});
