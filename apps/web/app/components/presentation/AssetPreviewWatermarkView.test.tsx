import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import AssetPreviewWatermarkView from './AssetPreviewWatermarkView';

const m = vi.hoisted(() => ({ images: [] as unknown[] }));

vi.mock('@/lib/assets', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/assets')>();
  return {
    ...real,
    useAsset: () => ({
      isLoading: false, error: null, refetch: vi.fn(),
      data: {
        asset: {
          id: 'a1', title: 'Kit', category: 'fintech', asset_type: 'template_web', tags: [], license: 'personal', price_vnd: 1000,
          price_avax_wei: '1', file_count: 1, size_bytes: 10, version: 1, owner_id: 'o1', status: 'PASSED', sale_status: 'LISTED',
          created_at: '', updated_at: '', images: m.images,
          preview: { tree: [{ path: 'src/a.ts', size: 1 }], languages: { ts: 1 }, readme: null },
        },
      },
    }),
  };
});
vi.mock('../marketplace/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../marketplace/ui')>()),
  MyAssetPicker: () => null,
}));

const renderView = () => render(
  <QueryClientProvider client={new QueryClient()}><AssetPreviewWatermarkView lang="EN" assetId="a1" onBack={vi.fn()} /></QueryClientProvider>,
);

afterEach(cleanup);

describe('AssetPreviewWatermarkView', () => {
  it('shows the buyer the Preview tab with approved images only', () => {
    m.images = [{ id: 'ok', w: 10, h: 10, status: 'approved' }, { id: 'wait', w: 10, h: 10, status: 'pending' }];
    renderView();
    fireEvent.click(screen.getByRole('tab', { name: /Preview/ }));
    expect(screen.getAllByRole('button', { name: /^Open image/ })).toHaveLength(1);
  });

  it('has no Preview tab without an approved image', () => {
    m.images = [{ id: 'wait', w: 10, h: 10, status: 'pending' }];
    renderView();
    expect(screen.queryByRole('tab', { name: /^Preview/ })).toBeNull();
  });
});
