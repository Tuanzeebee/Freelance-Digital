import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import type { CartItem } from '@/lib/cart';
import CartView from './CartView';

const h = vi.hoisted(() => ({
  items: [] as CartItem[],
  loading: false,
  orders: {} as Record<string, string>, // assetId → order status
  open: vi.fn(),
}));
vi.mock('@/lib/cart', async (original) => ({
  ...(await original<typeof import('@/lib/cart')>()),
  useCart: () => ({ data: h.loading ? undefined : h.items, isLoading: h.loading, error: null, refetch: vi.fn() }),
}));
vi.mock('@/lib/orders', async (original) => ({
  ...(await original<typeof import('@/lib/orders')>()),
  useMyOrders: (_role: string, assetId: string) => ({
    data: h.orders[assetId] ? [{ order: { order_id: `o-${assetId}`, status: h.orders[assetId] }, asset_title: '' }] : [],
  }),
  useOrder: () => ({ data: undefined }),
}));
vi.mock('@/lib/nav', () => ({ requestOpen: h.open }));
vi.mock('./CheckoutPanel', () => ({
  CheckoutPanel: ({ assetId }: { assetId: string }) => <div data-testid="checkout">{assetId}</div>,
}));

const item = (id: string, over: Partial<CartItem> = {}): CartItem => ({
  asset_id: id, title: `Kit ${id}`, category: 'ui-kit', asset_type: 'template_web', cover_image_id: null,
  seller_id: 's', price_vnd: 100_000, available: true, unavailable_reason: null, added_at: '2026-11-13T00:00:00Z', ...over,
});

const box = (title: string) => screen.getByRole('checkbox', { name: title }) as HTMLInputElement;
const payButton = () => screen.getByRole('button', { name: /^Thanh toán \(/ });
const row = (title: string) => screen.getByTestId(`queue-${title}`);

describe('CartView', () => {
  beforeEach(() => {
    h.items = [item('a'), item('b', { price_vnd: 250_000 }), item('c', { available: false, unavailable_reason: 'OWNED' })];
    h.loading = false;
    h.orders = {};
    h.open.mockReset();
  });
  afterEach(cleanup);

  it('selects every item that can be bought by default', () => {
    render(<CartView lang="VN" />);
    expect(box('Kit a').checked).toBe(true);
    expect(box('Kit b').checked).toBe(true);
    expect(box('Kit c').checked).toBe(false);
    expect(box('Kit c').disabled).toBe(true);
    screen.getByText('Bạn đã mua');
    screen.getByText(/Đã chọn 2 món/);
    expect(screen.getByTestId('selected-total').textContent).toMatch(/350\.000/);
    expect(payButton().textContent).toContain('Thanh toán (2)');
    screen.getByText('Mỗi dự án là một đơn ký quỹ riêng, bạn sẽ chuyển khoản lần lượt từng đơn.');
  });

  it('selects only the item it was opened for', () => {
    render(<CartView lang="VN" preselect="b" />);
    expect(box('Kit a').checked).toBe(false);
    expect(box('Kit b').checked).toBe(true);
    expect(payButton().textContent).toContain('Thanh toán (1)');
  });

  it('select all toggles only items that can be bought; none selected disables pay', () => {
    render(<CartView lang="VN" />);
    const all = screen.getByRole('checkbox', { name: 'Chọn tất cả' });
    fireEvent.click(all);
    expect(box('Kit a').checked).toBe(false);
    expect(box('Kit b').checked).toBe(false);
    expect((payButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(all);
    expect(box('Kit a').checked).toBe(true);
    expect(box('Kit c').checked).toBe(false);
  });

  it('pays the selected items one by one', () => {
    const { rerender } = render(<CartView lang="VN" />);
    fireEvent.click(payButton());
    expect(screen.getByTestId('checkout').textContent).toBe('a');
    within(row('Kit a')).getByText('Đang thanh toán');
    within(row('Kit b')).getByText('Chưa thanh toán');

    h.orders.a = 'CLAIM_WINDOW'; // escrow-service saw the transfer
    h.items = h.items.filter((i) => i.asset_id !== 'a'); // and the server dropped it from the cart
    rerender(<CartView lang="VN" />);
    within(row('Kit a')).getByText('Đã thanh toán');
    expect(screen.getByTestId('checkout').textContent).toBe('b');
  });

  it('skips an item and ends with a summary that links to my orders', () => {
    const { rerender } = render(<CartView lang="VN" />);
    fireEvent.click(payButton());
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua món này' }));
    within(row('Kit a')).getByText('Bỏ qua');
    h.orders.b = 'CLAIM_WINDOW';
    rerender(<CartView lang="VN" />);
    expect(screen.queryByTestId('checkout')).toBeNull();
    screen.getByText('Đã thanh toán 1/2 món');
    fireEvent.click(screen.getByRole('button', { name: 'Xem đơn của tôi' }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'asset-orders' });
  });

  it('goes back to choosing with the selection kept', () => {
    render(<CartView lang="VN" preselect="b" />);
    fireEvent.click(payButton());
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại chọn' }));
    expect(box('Kit a').checked).toBe(false);
    expect(box('Kit b').checked).toBe(true);
  });

  it('shows an empty cart that leads to the marketplace', () => {
    h.items = [];
    render(<CartView lang="VN" />);
    screen.getByText('Giỏ hàng của bạn đang trống');
    fireEvent.click(screen.getByRole('button', { name: /Khám phá Marketplace/ }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'asset-marketplace' });
  });
});
