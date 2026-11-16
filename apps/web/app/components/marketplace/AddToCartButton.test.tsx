import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import AddToCartButton from './AddToCartButton';

const h = vi.hoisted(() => ({
  session: null as null | { accountId: string },
  items: [] as { asset_id: string; license?: string }[],
  add: { mutate: vi.fn(), isPending: false, error: null as unknown },
  open: vi.fn(),
}));
vi.mock('@/lib/session', () => ({ useSession: () => h.session }));
vi.mock('@/lib/cart', () => ({
  useCart: () => ({ data: h.items }),
  useCartMutations: () => ({ add: h.add }),
  inCart: (items: { asset_id: string }[] | undefined, id: string) => !!items?.some((i) => i.asset_id === id),
}));
vi.mock('@/lib/nav', () => ({ requestOpen: h.open }));

describe('AddToCartButton', () => {
  beforeEach(() => {
    h.session = { accountId: 'me' };
    h.items = [];
    h.add = { mutate: vi.fn(), isPending: false, error: null };
    h.open.mockReset();
  });
  afterEach(cleanup);

  it('sends guests to sign in', () => {
    h.session = null;
    render(<AddToCartButton lang="VN" assetId="a1" />);
    expect(screen.getByRole('link', { name: /Thêm vào giỏ/ }).getAttribute('href')).toBe('/?v=login');
  });

  it('adds the asset to the cart', () => {
    render(<AddToCartButton lang="VN" assetId="a1" />);
    fireEvent.click(screen.getByRole('button', { name: /Thêm vào giỏ/ }));
    expect(h.add.mutate).toHaveBeenCalledWith({ assetId: 'a1', license: undefined });
  });

  it('opens the cart when the asset is already in it', () => {
    h.items = [{ asset_id: 'a1' }];
    render(<AddToCartButton lang="VN" assetId="a1" />);
    fireEvent.click(screen.getByRole('button', { name: /Đã trong giỏ · Xem giỏ/ }));
    expect(h.add.mutate).not.toHaveBeenCalled();
    expect(h.open).toHaveBeenCalledWith({ tab: 'cart' });
  });

  it('switches the cart line when another license is picked (ADR-050)', () => {
    h.items = [{ asset_id: 'a1', license: 'personal' }];
    render(<AddToCartButton lang="VN" assetId="a1" license="commercial" />);
    fireEvent.click(screen.getByRole('button', { name: /Thêm vào giỏ/ }));
    expect(h.add.mutate).toHaveBeenCalledWith({ assetId: 'a1', license: 'commercial' });
  });

  it('shows why the server refused', () => {
    h.add.error = new ApiError(400, 'ALREADY_OWNED', 'you already own this asset');
    render(<AddToCartButton lang="VN" assetId="a1" />);
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('icon variant has a label and does not open the card behind it', () => {
    const outer = vi.fn();
    render(<div onClick={outer}><AddToCartButton lang="VN" assetId="a1" variant="icon" /></div>);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));
    expect(h.add.mutate).toHaveBeenCalledWith({ assetId: 'a1', license: undefined });
    expect(outer).not.toHaveBeenCalled();
  });
});
