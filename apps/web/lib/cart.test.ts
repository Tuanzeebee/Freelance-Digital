import { describe, expect, it } from 'vitest';

import { cartTotalVnd, inCart, unavailableLabel, type CartItem } from './cart';

const item = (over: Partial<CartItem>): CartItem => ({
  asset_id: 'a', title: 'Kit', category: 'ui-kit', asset_type: 'template_web', cover_image_id: null,
  seller_id: 's', price_vnd: 100_000, available: true, unavailable_reason: null, added_at: '2026-11-13T00:00:00Z',
  ...over,
});

describe('cartTotalVnd', () => {
  it('adds only items that can be bought and have a price', () => {
    expect(cartTotalVnd([
      item({ asset_id: 'a', price_vnd: 100_000 }),
      item({ asset_id: 'b', price_vnd: 250_000 }),
      item({ asset_id: 'c', price_vnd: 900_000, available: false, unavailable_reason: 'UNLISTED' }),
      item({ asset_id: 'd', price_vnd: null }),
    ])).toBe(350_000);
  });

  it('is 0 for an empty cart', () => {
    expect(cartTotalVnd([])).toBe(0);
  });
});

describe('inCart', () => {
  it('finds an asset by id', () => {
    const items = [item({ asset_id: 'a' })];
    expect(inCart(items, 'a')).toBe(true);
    expect(inCart(items, 'b')).toBe(false);
    expect(inCart(undefined, 'a')).toBe(false);
  });
});

describe('unavailableLabel', () => {
  it('says why an item cannot be bought', () => {
    expect(unavailableLabel('VN', 'UNLISTED')).toBe('Người bán đã gỡ bán');
    expect(unavailableLabel('VN', 'DELETED')).toBe('Dự án đã bị gỡ');
    expect(unavailableLabel('VN', 'OWNED')).toBe('Bạn đã mua');
    expect(unavailableLabel('VN', 'FROZEN')).toBe('Đang tạm khoá do báo cáo vi phạm');
    expect(unavailableLabel('EN', 'OWNED')).toBe('You already own this');
  });
});
