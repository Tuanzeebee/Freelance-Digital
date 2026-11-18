import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import ConfirmCompletion from './ConfirmCompletion';
import { ApiError } from '../../../lib/api';
import type { Order } from '../../../lib/orders';

// ADR-053: confirming pays the seller, so it takes a read, a tick and three seconds.

const h = vi.hoisted(() => ({ api: vi.fn(), chat: vi.fn() }));
vi.mock('../../../lib/api', async (original) => ({ ...(await original<typeof import('../../../lib/api')>()), api: h.api }));
vi.mock('../workspace/chat/useOpenChatAbout', () => ({
  useOpenChatAbout: () => ({ open: h.chat, opening: false, failed: false, hidden: false }),
}));

const order = { order_id: 'o1', status: 'CLAIM_WINDOW', payment_rail: 'FIAT_QR', post_release_claim_days: 14 } as Order;

function mount(o: Order = order) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmCompletion lang="EN" order={o} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
  return within(screen.getByRole('dialog', { name: 'Have you checked the product?' }));
}
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const confirmButton = (d: ReturnType<typeof mount>) => d.getByRole('button', { name: /^Confirm( completion| \(\ds\))$/ }) as HTMLButtonElement;

describe('ConfirmCompletion', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    h.api.mockReset().mockResolvedValue(order);
    h.chat.mockReset();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('Open_NothingIsSentUntilTheBuyerConfirms', () => {
    mount();
    expect(h.api).not.toHaveBeenCalled();
  });

  it('Open_FocusIsOnGoBack_SoEnterNeverConfirmsOrLeaves', () => {
    const d = mount();
    expect(document.activeElement).toBe(d.getByRole('button', { name: 'Go back' }));
  });

  it('Countdown_TickedEarly_StaysLockedForThreeSeconds', () => {
    const d = mount();
    fireEvent.click(d.getByRole('checkbox'));
    expect(confirmButton(d).disabled).toBe(true);
    expect(confirmButton(d).textContent).toContain('(3s)');
    wait(2000);
    expect(confirmButton(d).textContent).toContain('(1s)');
    expect(confirmButton(d).disabled).toBe(true);
    wait(1000);
    expect(confirmButton(d).disabled).toBe(false);
    expect(confirmButton(d).textContent).toBe('Confirm completion');
  });

  it('CountdownOver_NotTicked_StaysLocked', () => {
    const d = mount();
    wait(5000);
    expect(confirmButton(d).disabled).toBe(true);
  });

  it('CountdownOverAndTicked_ConfirmsTheOrderOnceAndCloses', async () => {
    const d = mount();
    wait(3000);
    fireEvent.click(d.getByRole('checkbox'));
    fireEvent.click(confirmButton(d));
    await waitFor(() => expect(h.api).toHaveBeenCalledTimes(1));
    expect(h.api.mock.calls[0][0]).toBe('/orders/o1/confirm');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Reopened_StartsTheCheckAgain', () => {
    const d = mount();
    wait(3000);
    fireEvent.click(d.getByRole('checkbox'));
    fireEvent.click(d.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
    const again = within(screen.getByRole('dialog'));
    expect(confirmButton(again).textContent).toContain('(3s)');
    expect((again.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });

  it('BankOrder_SaysAProblemCanBeReportedRightAway_AndTheRefundShrinks', () => {
    const d = mount();
    const note = d.getByRole('note').textContent;
    expect(note).toContain('You can report it right away, any time within 14 days');
    expect(note).toContain('My orders');
    expect(note).toContain('Details and report a problem');
    expect(note).toContain('Report a problem after purchase');
    expect(d.getByText(/only what Prova still holds from this order/)).toBeTruthy();
    expect(d.getByText(/take a screenshot of the conversation/)).toBeTruthy();
  });

  it('WalletOrder_SaysThereIsNoReportAfterConfirming', () => {
    const d = mount({ ...order, payment_rail: 'ONCHAIN_WALLET' } as Order);
    expect(d.getByRole('note').textContent).toContain('cannot report a problem after confirming');
    expect(d.getByRole('note').textContent).not.toContain('My orders');
    expect(d.queryByText(/within 14 days/)).toBeNull();
  });

  it('ContractWalletOrder_PromisesTheReportLikeABankOrder', () => {
    const d = mount({ ...order, payment_rail: 'ONCHAIN_WALLET', post_release_claims: true } as Order);
    expect(d.getByRole('note').textContent).toContain('My orders');
    expect(d.getByRole('note').textContent).not.toContain('cannot report a problem after confirming');
  });

  it('MessageSeller_OpensTheChatAboutThisOrder', () => {
    const d = mount();
    fireEvent.click(d.getByRole('button', { name: 'Message the seller' }));
    expect(h.chat).toHaveBeenCalledWith({ kind: 'order', id: 'o1' });
  });

  it('ServerRefuses_ShowsWhyInsideTheDialog', async () => {
    h.api.mockRejectedValue(new ApiError(409, 'INVALID_STATE', 'the order cannot be confirmed now'));
    const d = mount();
    wait(3000);
    fireEvent.click(d.getByRole('checkbox'));
    fireEvent.click(confirmButton(d));
    expect(await d.findByText(/cannot be confirmed now|not allowed|state/i)).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
