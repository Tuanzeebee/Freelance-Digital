import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import MyOrdersView from './MyOrdersView';
import type { Order, OrderStatus } from '../../../lib/orders';

const h = vi.hoisted(() => ({ items: [] as unknown[], chat: vi.fn() }));
vi.mock('../../../lib/orders', async (original) => ({
  ...(await original<typeof import('../../../lib/orders')>()),
  useMyOrders: () => ({ data: h.items, isLoading: false, error: null }),
}));
vi.mock('../../../lib/assets', async (original) => ({
  ...(await original<typeof import('../../../lib/assets')>()),
  useMyLicenses: () => ({ data: [] }),
}));
vi.mock('../workspace/chat/useOpenChatAbout', () => ({ useOpenChatAbout: () => ({ open: h.chat, opening: false, failed: false }) }));
vi.mock('./OrderEscrowDetail', () => ({ default: () => <div>order detail</div> }));
vi.mock('../shared/SandboxBanner', () => ({ default: () => null }));

const item = (status: OrderStatus) => ({
  asset_title: 'Bộ UI', order: { order_id: 'o1', order_code: 'FDA1', status, payment_rail: 'FIAT_QR', asset_id: 'a1', currency: 'VND', amount_vnd: 1000, created_at: '2026-11-18T04:35:00Z' } as Order,
});
const mount = () => render(<MyOrdersView lang="EN" onOpenAsset={() => {}} />);

describe('MyOrdersView actions (ADR-053)', () => {
  beforeEach(() => { h.chat.mockReset(); });
  afterEach(cleanup);

  it('PaidOrder_ButtonSaysWhereToReportAProblem_AndOpensTheDetail', () => {
    h.items = [item('COMPLETED')];
    mount();
    const open = screen.getByRole('button', { name: 'Details and report a problem' });
    expect(open.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('order detail')).toBeNull();
    fireEvent.click(open);
    expect(screen.getByText('order detail')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide details' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('UnpaidOrder_OnlyOffersTheDetails', () => {
    h.items = [item('AWAITING_PAYMENT')];
    mount();
    expect(screen.getByRole('button', { name: 'View details' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Details and report a problem' })).toBeNull();
  });

  it('MessageButton_HasItsNameOnScreen', () => {
    h.items = [item('COMPLETED')];
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Message the seller' }));
    expect(h.chat).toHaveBeenCalledWith({ kind: 'order', id: 'o1' });
  });

  it('PaymentMethod_IsNamedInPlainWords', () => {
    h.items = [item('COMPLETED')];
    mount();
    expect(screen.getByLabelText('Bank transfer')).toBeTruthy();
    expect(screen.queryByLabelText('FIAT_QR')).toBeNull();
  });
});
