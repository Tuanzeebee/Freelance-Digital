import { describe, expect, it } from 'vitest';

import { currentOrder, formatCountdown, msLeft, Order, OrderListItem, orderStep, pollInterval } from './orders';

const T0 = Date.parse('2026-09-28T10:00:00Z');
const order = (o: Partial<Order>): Order =>
  ({ order_id: 'o1', status: 'AWAITING_PAYMENT', created_at: new Date(T0).toISOString(), ...o }) as Order;
const item = (o: Partial<Order>): OrderListItem => ({ order: order(o), asset_title: 'x' });

describe('orders', () => {
  it('formats countdowns', () => {
    expect(formatCountdown(754_000)).toBe('12:34');
    expect(formatCountdown(5_000)).toBe('0:05');
    expect(formatCountdown(3_723_000)).toBe('1:02:03');
    expect(formatCountdown(0)).toBe('0:00');
  });

  it('never returns negative time left', () => {
    expect(msLeft('2026-09-28T10:00:30Z', T0)).toBe(30_000);
    expect(msLeft('2026-09-28T09:00:00Z', T0)).toBe(0);
    expect(msLeft(null, T0)).toBe(0);
  });

  it('polls fast while paying, backs off, stops when settled', () => {
    expect(pollInterval(undefined)).toBe(false);
    expect(pollInterval(order({}), T0 + 10_000)).toBe(2_000);
    expect(pollInterval(order({}), T0 + 120_000)).toBe(5_000);
    // a late wallet tx under verification on an EXPIRED order keeps polling
    const cs = { tx_hash: '0x1', status: 'PENDING', created_at: '' } as const;
    expect(pollInterval(order({ status: 'EXPIRED', chain_submission: cs }), T0 + 10_000)).toBe(2_000);
    expect(pollInterval(order({ status: 'CLAIM_WINDOW' }))).toBe(30_000);
    for (const s of ['COMPLETED', 'REFUNDED', 'EXPIRED', 'CANCELLED'] as const) expect(pollInterval(order({ status: s }))).toBe(false);
  });

  it('maps statuses to timeline steps', () => {
    expect(orderStep('AWAITING_PAYMENT')).toBe(0);
    expect(orderStep('CLAIM_WINDOW')).toBe(1);
    expect(orderStep('DISPUTED')).toBe(1);
    expect(orderStep('COMPLETED')).toBe(2);
    expect(orderStep('REFUND_PENDING')).toBe(2);
  });

  it('resumes the newest order unless the buyer can start over', () => {
    expect(currentOrder(undefined)).toBeNull();
    expect(currentOrder([])).toBeNull();
    expect(currentOrder([item({ status: 'AWAITING_PAYMENT' })])?.status).toBe('AWAITING_PAYMENT');
    expect(currentOrder([item({ status: 'COMPLETED' }), item({ status: 'EXPIRED' })])?.status).toBe('COMPLETED');
    expect(currentOrder([item({ status: 'EXPIRED' }), item({ status: 'CANCELLED' })])).toBeNull();
    expect(currentOrder([item({ status: 'REFUNDED' }), item({ status: 'COMPLETED' })])?.status).toBe('COMPLETED');
  });
});
