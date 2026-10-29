import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import AssetMarketplaceView from './AssetMarketplaceView';

const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });

const asset = {
  id: 'a1', title: 'Next.js SaaS starter', description: 'Auth + billing', category: 'web', asset_type: 'template_web',
  tags: ['nextjs'], license: 'commercial', price_vnd: 250000, price_avax_wei: '500000000000000000',
  file_count: 12, size_bytes: 2048, seller_id: 's1', seller_wallet: '0x1234567890abcdef1234567890abcdef12345678', version: 1,
};

function renderView(onSelectAsset = vi.fn(), options: { canSell?: boolean; onSearch?: (q: string) => void; onUpload?: () => void } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <AssetMarketplaceView lang="VN" canSell={options.canSell} onSelectAsset={onSelectAsset} onNavigateToSearch={options.onSearch ?? vi.fn()} onNavigateToUpload={options.onUpload ?? vi.fn()} />
    </QueryClientProvider>,
  );
  return onSelectAsset;
}

describe('AssetMarketplaceView', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('keeps trimmed search and seller-only upload navigation', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.startsWith('/api/v1/categories') ? ok([]) : ok({ items: [asset] }))));
    const onSearch = vi.fn();
    const onUpload = vi.fn();
    renderView(vi.fn(), { canSell: true, onSearch, onUpload });
    await screen.findByText(asset.title);
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm kiếm' }), { target: { value: '  Next.js  ' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(onSearch).toHaveBeenCalledWith('Next.js');
    fireEvent.click(screen.getByRole('button', { name: /Bạn có sản phẩm/ }));
    expect(onUpload).toHaveBeenCalledTimes(1);
  });

  it('sends type, category, sorting and pagination to the existing browse API', async () => {
    const fetcher = vi.fn((url: string) => Promise.resolve(url.startsWith('/api/v1/categories')
      ? ok([{ slug: 'web', name_vi: 'Web', name_en: 'Web' }])
      : ok({ items: [{ ...asset, id: url.includes('cursor=next') ? 'a2' : 'a1' }], next_cursor: url.includes('cursor=next') ? undefined : 'next' })));
    vi.stubGlobal('fetch', fetcher);
    renderView();
    await screen.findByText(asset.title);
    fireEvent.click(screen.getByRole('tab', { name: 'Source code' }));
    fireEvent.change(screen.getByLabelText('Danh mục'), { target: { value: 'web' } });
    fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value: 'price_asc' } });
    await waitFor(() => expect(fetcher.mock.calls.some(([u]) => u.includes('asset_type=source_code') && u.includes('category=web') && u.includes('sort=price_asc'))).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: 'Xem thêm tài sản' }));
    await waitFor(() => expect(fetcher.mock.calls.some(([u]) => u.includes('cursor=next'))).toBe(true));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button', { name: /Đăng bán tài sản/ })).toBeNull();
  });

  it('clears an empty type filter without fabricating assets or seller ratings', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.startsWith('/api/v1/categories')
      ? ok([]) : ok({ items: url.includes('asset_type=source_code') ? [] : [asset] }))));
    renderView();
    await screen.findByText(asset.title);
    fireEvent.click(screen.getByRole('tab', { name: 'Source code' }));
    expect(await screen.findByText('Không có tài sản khớp bộ lọc')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    expect(await screen.findByText(asset.title)).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText(/4\.9|Trần Minh/)).toBeNull();
  });

  it('renders listed assets with VND + AVAX prices and opens details', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(url.startsWith('/api/v1/categories') ? ok([]) : ok({ items: [asset] }))));
    const onSelect = renderView();
    const title = await screen.findByText('Next.js SaaS starter');
    expect(screen.getByText('0.5 AVAX')).toBeTruthy();
    expect(screen.getByText(/250\.000/)).toBeTruthy();
    fireEvent.click(title);
    expect(onSelect).toHaveBeenCalledWith('a1');
  });

  it('shows a buy call to action on each card that opens the asset page', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(url.startsWith('/api/v1/categories') ? ok([]) : ok({ items: [asset] }))));
    const onSelect = renderView();
    fireEvent.click(await screen.findByText('Xem & mua'));
    expect(onSelect).toHaveBeenCalledWith('a1');
  });

  it('shows the empty state and a retryable error', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(url.startsWith('/api/v1/categories') ? ok([]) : new Response('{}', { status: 503 }))));
    renderView();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Thử lại')).toBeTruthy();
  });
});
