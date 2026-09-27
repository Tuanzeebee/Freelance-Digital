import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import AssetMarketplaceView from './AssetMarketplaceView';

const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });

const asset = {
  id: 'a1', title: 'Next.js SaaS starter', description: 'Auth + billing', category: 'web', asset_type: 'template_web',
  tags: ['nextjs'], license: 'commercial', price_vnd: 250000, price_avax_wei: '500000000000000000',
  file_count: 12, size_bytes: 2048, seller_id: 's1', seller_wallet: '0x1234567890abcdef1234567890abcdef12345678', version: 1,
};

function renderView(onSelectAsset = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <AssetMarketplaceView lang="VN" onSelectAsset={onSelectAsset} onNavigateToSearch={vi.fn()} onNavigateToUpload={vi.fn()} />
    </QueryClientProvider>,
  );
  return onSelectAsset;
}

describe('AssetMarketplaceView', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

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

  it('shows the empty state and a retryable error', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(url.startsWith('/api/v1/categories') ? ok([]) : new Response('{}', { status: 503 }))));
    renderView();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Thử lại')).toBeTruthy();
  });
});
