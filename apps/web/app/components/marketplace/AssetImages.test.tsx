import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Asset, AssetImage, PublicAsset } from '@/lib/assets';
import { assetImageUrl, uploadAssetImage } from '@/lib/assets';

import { AssetImageGrid, AssetImagesManager } from './AssetImages';
import MarketplaceAssetCard from './MarketplaceAssetCard';
import { AssetCard } from './ui';

const base = {
  id: 'a1', title: 'Kit', category: 'fintech', asset_type: 'template_web', tags: [], license: 'personal',
  price_vnd: 1000, price_avax_wei: '1', file_count: 3, size_bytes: 2048, seller_id: 's1', version: 1,
} as const;
const img = (id: string, status?: AssetImage['status']): AssetImage => ({ id, w: 1600, h: 900, ...(status && { status, requested_at: new Date().toISOString() }) });
const publicAsset = (images?: AssetImage[]) => ({ ...base, images }) as unknown as PublicAsset;
const ownerAsset = (images: AssetImage[]) => ({
  ...base, images, owner_id: 'o1', status: 'REGISTERED', sale_status: 'DRAFT', created_at: '', updated_at: '',
}) as unknown as Asset;

vi.mock('./AddToCartButton', () => ({ default: () => null })); // has its own tests
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown, status = 200) => json(status, { success: true, data, error: null });
const failure = (status: number, code: string) => json(status, { success: false, data: null, error: { code, message: code } });

function withQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('asset card cover', () => {
  it('shows the first image when the asset has images', () => {
    const { container } = render(<AssetCard lang="EN" asset={publicAsset([img('i1'), img('i2')])} onOpen={() => undefined} />);
    const cover = container.querySelector('img');
    expect(cover?.getAttribute('src')).toBe(assetImageUrl('a1', 'i1', 'thumb'));
    expect(screen.getByText(/v1 · 3 files/)).toBeTruthy();
  });

  it('keeps the type icon without images', () => {
    const { container } = render(<AssetCard lang="EN" asset={publicAsset()} onOpen={() => undefined} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('Web template')).toBeTruthy();
  });

  it('the marketplace card shows the approved cover, nothing without one', () => {
    const { container } = render(<MarketplaceAssetCard lang="VN" asset={publicAsset([img('i1'), img('i2')])} onOpen={() => undefined} />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe(assetImageUrl('a1', 'i1', 'thumb'));
    cleanup();
    const none = render(<MarketplaceAssetCard lang="VN" asset={{ ...publicAsset(), seller_wallet: '0x1' } as PublicAsset} onOpen={() => undefined} />);
    expect(none.container.querySelector('img')).toBeNull();
  });

  it('skips pending and rejected images', () => {
    const { container } = render(<AssetCard lang="EN" asset={ownerAsset([img('p', 'pending'), img('r', 'rejected')]) as unknown as PublicAsset} onOpen={() => undefined} />);
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('AssetImageGrid', () => {
  it('opens the dialog on a thumbnail and ArrowRight shows the next image', () => {
    render(<AssetImageGrid lang="EN" asset={publicAsset([img('i1'), img('i2'), img('i3')])} />);
    expect(screen.getAllByRole('button', { name: /^Open image/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Open image 2 of 3' }));
    const dialog = screen.getByRole('dialog');
    const shown = () => dialog.querySelector('img')?.getAttribute('src');
    expect(shown()).toBe(assetImageUrl('a1', 'i2', 'lg'));
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(shown()).toBe(assetImageUrl('a1', 'i3', 'lg'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders nothing without approved images', () => {
    const { container } = render(<AssetImageGrid lang="EN" asset={publicAsset([])} />);
    expect(container.innerHTML).toBe('');
    const pendingOnly = render(<AssetImageGrid lang="EN" asset={ownerAsset([img('p', 'pending')])} />);
    expect(pendingOnly.container.innerHTML).toBe('');
  });
});

describe('AssetImagesManager', () => {
  it('refuses a 6MB file before uploading', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    withQuery(<AssetImagesManager lang="EN" asset={ownerAsset([])} />);
    const big = new File([new Uint8Array(6 << 20)], 'huge.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Add preview images'), { target: { files: [big] } });
    expect(await screen.findByText(/huge\.png is larger than 5 MB/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('disables picking at 8 images', () => {
    const eight = Array.from({ length: 8 }, (_, i) => img(`i${i}`, 'approved'));
    withQuery(<AssetImagesManager lang="EN" asset={ownerAsset(eight)} />);
    expect((screen.getByLabelText('Add preview images') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/8\/8/)).toBeTruthy();
  });

  it("shows 'Đang kiểm duyệt' for pending and only Xoá for rejected", () => {
    withQuery(<AssetImagesManager lang="VN" asset={ownerAsset([img('ok', 'approved'), img('p', 'pending'), img('r', 'rejected')])} />);
    expect(screen.getByText('Ảnh bìa')).toBeTruthy();
    expect(screen.getByText('Đang kiểm duyệt')).toBeTruthy();
    expect(screen.getByText('Ảnh không phù hợp, đã bị từ chối')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Xoá ảnh/ })).toHaveLength(3);
    // Only the approved, non-cover image could become the cover: none here.
    expect(screen.queryAllByRole('button', { name: /^Đặt ảnh .* làm ảnh bìa/ })).toHaveLength(0);
  });

  it('uploads queued files once and shows them while moderation runs', async () => {
    const after = ownerAsset([img('new', 'pending')]);
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/v1/assets/a1/images') return ok({ image_id: 'new', upload_url: 'https://minio/put', expires_at: '' }, 201);
      if (url === 'https://minio/put') return new Response(null, { status: 200 });
      return ok(after);
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:local', revokeObjectURL: () => undefined }));
    const file = new File([new Uint8Array(10)], 'shot.png', { type: 'image/png' });
    const onSaved = vi.fn();
    const { rerender } = withQuery(<AssetImagesManager lang="EN" asset={ownerAsset([])} queued={[file]} onSaved={onSaved} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/v1/assets/a1/images/new/complete', expect.anything()));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    rerender(<QueryClientProvider client={new QueryClient()}><AssetImagesManager lang="EN" asset={after} queued={[file]} /></QueryClientProvider>);
    expect(screen.getByText('Under review')).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/v1/assets/a1/images')).toHaveLength(1);
  });
});

describe('uploadAssetImage', () => {
  it('retries IMAGE_BUSY then succeeds', async () => {
    const done = ownerAsset([img('x', 'pending')]);
    const complete = vi.fn()
      .mockResolvedValueOnce(failure(503, 'IMAGE_BUSY'))
      .mockResolvedValueOnce(failure(503, 'IMAGE_BUSY'))
      .mockResolvedValueOnce(ok(done));
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/v1/assets/a1/images') return ok({ image_id: 'x', upload_url: 'https://minio/put', expires_at: '' }, 201);
      if (url === 'https://minio/put') {
        expect(init?.method).toBe('PUT');
        expect(init?.credentials).toBe('omit');
        return new Response(null, { status: 200 });
      }
      return complete();
    });
    vi.stubGlobal('fetch', fetchMock);
    const sleep = vi.fn(async () => undefined);
    const res = await uploadAssetImage('a1', new File(['x'], 'a.png', { type: 'image/png' }), sleep);
    expect(res).toEqual({ asset: done, imageId: 'x' });
    expect(complete).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((c) => (c as unknown[])[0])).toEqual([1000, 2000]);
  });

  it('gives up on a validation error without retrying', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/v1/assets/a1/images') return ok({ image_id: 'x', upload_url: 'https://minio/put', expires_at: '' }, 201);
      if (url === 'https://minio/put') return new Response(null, { status: 200 });
      return failure(400, 'VALIDATION_ERROR');
    }));
    const sleep = vi.fn(async () => undefined);
    await expect(uploadAssetImage('a1', new File(['x'], 'a.png'), sleep)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(sleep).not.toHaveBeenCalled();
  });
});
