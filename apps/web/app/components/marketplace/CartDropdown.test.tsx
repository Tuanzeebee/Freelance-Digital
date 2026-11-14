import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { CartItem } from '@/lib/cart';
import CartDropdown from './CartDropdown';

const h = vi.hoisted(() => ({
  session: { accountId: 'me' } as null | { accountId: string },
  items: [] as CartItem[],
  remove: vi.fn(),
  clear: vi.fn(),
  open: vi.fn(),
}));
vi.mock('@/lib/session', () => ({ useSession: () => h.session }));
vi.mock('@/lib/cart', async (original) => ({
  ...(await original<typeof import('@/lib/cart')>()),
  useCart: () => ({ data: h.items }),
  useCartMutations: () => ({ remove: { mutate: h.remove }, clear: { mutate: h.clear } }),
}));
vi.mock('@/lib/nav', () => ({ requestOpen: h.open }));

const item = (id: string, over: Partial<CartItem> = {}): CartItem => ({
  asset_id: id, title: `Kit ${id}`, category: 'ui-kit', asset_type: 'template_web', cover_image_id: null,
  seller_id: 's', price_vnd: 100_000, available: true, unavailable_reason: null, added_at: '2026-11-13T00:00:00Z', ...over,
});

const openCart = () => {
  render(<CartDropdown lang="VN" />);
  fireEvent.click(screen.getByRole('button', { name: 'Giỏ hàng' }));
};

describe('CartDropdown', () => {
  beforeEach(() => {
    h.session = { accountId: 'me' };
    h.items = [];
    h.remove.mockReset();
    h.clear.mockReset();
    h.open.mockReset();
  });
  afterEach(cleanup);

  it('renders nothing for guests', () => {
    h.session = null;
    const { container } = render(<CartDropdown lang="VN" />);
    expect(container.innerHTML).toBe('');
  });

  it('shows an empty state that leads to the marketplace', () => {
    openCart();
    expect(screen.queryByTestId('cart-badge')).toBeNull();
    screen.getByText('Giỏ hàng của bạn đang trống');
    fireEvent.click(screen.getByRole('button', { name: /Khám phá Marketplace/ }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'asset-marketplace' });
  });

  it('counts items, totals only what can be bought, in VND', () => {
    h.items = [item('a'), item('b', { price_vnd: 250_000 }), item('c', { available: false, unavailable_reason: 'UNLISTED', price_vnd: 900_000 })];
    openCart();
    expect(screen.getByTestId('cart-badge').textContent).toBe('3');
    expect(screen.getByTestId('cart-total').textContent?.replace(/\s/g, ' ')).toMatch(/350\.000/);
    screen.getByText('Người bán đã gỡ bán');
    expect(document.querySelector('[data-unavailable]')?.textContent).toContain('Kit c');
    expect(document.body.textContent).not.toMatch(/ETH|USD/);
  });

  it('asks before removing one item', () => {
    h.items = [item('a')];
    openCart();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa Kit a khỏi giỏ' }));
    expect(h.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận xóa/ }));
    expect(h.remove).toHaveBeenCalledWith('a', expect.anything());
  });

  it('clears the cart after confirmation', () => {
    h.items = [item('a')];
    openCart();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa tất cả' }));
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận xóa/ }));
    expect(h.clear).toHaveBeenCalled();
  });

  it('opens the cart tab, preselecting one item from its Buy button', () => {
    h.items = [item('a'), item('b', { available: false, unavailable_reason: 'OWNED' })];
    openCart();
    expect(screen.getAllByRole('button', { name: 'Mua' })).toHaveLength(1); // none for the owned one
    fireEvent.click(screen.getByRole('button', { name: 'Mua' }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'cart', assetId: 'a' });
    fireEvent.click(screen.getByRole('button', { name: 'Giỏ hàng' }));
    fireEvent.click(screen.getByRole('button', { name: /Xem giỏ & thanh toán/ }));
    expect(h.open).toHaveBeenLastCalledWith({ tab: 'cart' });
  });
});
