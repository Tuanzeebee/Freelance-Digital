import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import OrderEscrowDetail from './OrderEscrowDetail';
import { ApiError } from '../../../lib/api';
import type { Order } from '../../../lib/orders';

// ADR-053: one place for problems with an order, before and after completion.

const h = vi.hoisted(() => ({ api: vi.fn(), upload: vi.fn(), open: vi.fn() }));
vi.mock('../../../lib/api', async (original) => ({ ...(await original<typeof import('../../../lib/api')>()), api: h.api }));
vi.mock('../../../lib/cases', async (original) => ({ ...(await original<typeof import('../../../lib/cases')>()), uploadAfterOpen: h.upload }));
vi.mock('../../../lib/nav', async (original) => ({ ...(await original<typeof import('../../../lib/nav')>()), requestOpen: h.open }));

const NOW = '2026-11-18T10:00:00Z';
const base: Order = {
  order_id: 'o1', order_code: 'FDA1', status: 'CLAIM_WINDOW', payment_rail: 'FIAT_QR', asset_id: 'a1', asset_version: 1,
  buyer_id: 'b', seller_id: 's', currency: 'VND', amount: '150000', amount_vnd: 150000, amount_wei: null,
  verification_level: 'none', claim_window_days: 7, payment_expires_at: NOW, funded_at: NOW,
  claim_window_ends_at: '2026-11-20T10:00:00Z', completed_at: null, created_at: NOW, now: NOW, post_release_claim_days: 14,
};
const completed = (pr: Order['post_release']): Order => ({ ...base, status: 'COMPLETED', completed_at: '2026-11-16T10:00:00Z', post_release: pr });
const rights = { available: true, deadline: '2026-11-30T10:00:00Z', claim_days: 14, max_amount: '13800', claim: null };

function mount(order: Order, cases: unknown[] = [], timeline: unknown = { events: [], money: [] }) {
  h.api.mockReset().mockImplementation((path: string, init?: { body?: unknown }) => {
    if (path === '/orders/o1') return Promise.resolve(order);
    if (path === '/orders/o1/timeline') return Promise.resolve(timeline);
    if (path.startsWith('/me/cases')) return Promise.resolve({ cases });
    if (init?.body || path.endsWith('/confirm')) return Promise.resolve(order);
    return Promise.reject(new Error(`unexpected ${path}`));
  });
  const onOpenCase = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <OrderEscrowDetail lang="EN" orderId="o1" role="buyer" onOpenCase={onOpenCase} />
    </QueryClientProvider>,
  );
  return { onOpenCase };
}

const fillForm = () => {
  fireEvent.change(screen.getByLabelText('What kind of problem'), { target: { value: 'not_working' } });
  fireEvent.change(screen.getByLabelText('What is wrong with the bundle'), { target: { value: 'the API returns 500 in my project' } });
  fireEvent.click(screen.getByRole('checkbox'));
};

describe('OrderEscrowDetail problems (ADR-053)', () => {
  afterEach(() => { cleanup(); h.upload.mockReset(); h.open.mockReset(); });

  it('ClaimWindow_ConfirmCompletionOrReportAProblem_WithTheDaysFromTheServer', async () => {
    mount(base);
    expect(await screen.findByRole('button', { name: 'Confirm completion' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Report a problem' })).toBeTruthy();
    expect(screen.getByText(/Confirming pays the seller\. If you find a problem later, you can report it right away, any time within 14 days\./)).toBeTruthy();
  });

  it('ClaimWindow_ConfirmCompletion_AsksFirstAndSendsNothing', async () => {
    mount(base);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm completion' }));
    expect(screen.getByRole('dialog', { name: 'Have you checked the product?' })).toBeTruthy();
    expect(h.api).not.toHaveBeenCalledWith('/orders/o1/confirm', expect.anything());
  });

  it('WalletOrder_DoesNotPromiseAReportAfterConfirming', async () => {
    mount({ ...base, payment_rail: 'ONCHAIN_WALLET' });
    await screen.findByRole('button', { name: 'Confirm completion' });
    expect(screen.queryByText(/within 14 days/)).toBeNull();
  });

  it('ClaimWindow_Report_DisputesThenUploadsThenOpensTheCase', async () => {
    h.upload.mockResolvedValue({ caseNo: 'DSP-2026-000001', failed: 0 });
    const { onOpenCase } = mount(base);
    fireEvent.click(await screen.findByRole('button', { name: 'Report a problem' }));
    fillForm();
    const shot = new File(['x'], 'error.png', { type: 'image/png' });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    fireEvent.change(screen.getByLabelText('Add evidence'), { target: { files: [shot] } });
    fireEvent.click(screen.getByRole('button', { name: 'Send dispute' }));
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/orders/o1/dispute', { body: { reason: 'the API returns 500 in my project', category: 'not_working' } }));
    await waitFor(() => expect(h.upload).toHaveBeenCalledWith('o1', 'order_dispute', [shot], expect.any(Function)));
    await waitFor(() => expect(onOpenCase).toHaveBeenCalledWith('DSP-2026-000001'));
  });

  it('Report_UploadsMissed_SaysTheReportIsInAndWhereToAddThem', async () => {
    h.upload.mockResolvedValue({ caseNo: undefined, failed: 1 });
    const { onOpenCase } = mount(base);
    fireEvent.click(await screen.findByRole('button', { name: 'Report a problem' }));
    fillForm();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    fireEvent.change(screen.getByLabelText('Add evidence'), { target: { files: [new File(['x'], 'a.log')] } });
    fireEvent.click(screen.getByRole('button', { name: 'Send dispute' }));
    expect(await screen.findByText(/Your report was sent; some evidence could not be uploaded/)).toBeTruthy();
    expect(onOpenCase).not.toHaveBeenCalled();
  });

  it('Completed_Available_ShowsRightsAndSendsAClaim', async () => {
    h.upload.mockResolvedValue({ caseNo: 'DSP-2026-000002', failed: 0 });
    const { onOpenCase } = mount(completed(rights));
    expect(await screen.findByText('After-purchase protection')).toBeTruthy();
    expect(screen.getByText(/12 days left/)).toBeTruthy();
    expect(screen.getByText(/up to 13[.,]800/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Report a problem after purchase' }));
    fillForm();
    fireEvent.change(screen.getByLabelText('Amount to get back'), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send problem report' }));
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/orders/o1/claims', { body: {
      category: 'not_working', reason: 'the API returns 500 in my project', requested_amount: '5000' } }));
    await waitFor(() => expect(onOpenCase).toHaveBeenCalledWith('DSP-2026-000002'));
  });

  it('Completed_PeriodOver_PointsToTheViolationReport', async () => {
    mount(completed({ ...rights, available: false }));
    expect(await screen.findByText(/The period to report a problem has ended/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Report a problem after purchase' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open the asset page' }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'asset-details', assetId: 'a1' });
  });

  it('Completed_RailWithoutRefund_DoesNotSayThePeriodEnded', async () => {
    mount(completed({ ...rights, available: false, blocked: 'RAIL' }));
    expect(await screen.findByText(/no held amount to refund/)).toBeTruthy();
    expect(screen.queryByText(/The period to report a problem has ended/)).toBeNull();
  });

  it('Completed_HoldbackGone_DoesNotSayThePeriodEnded', async () => {
    mount(completed({ ...rights, available: false, blocked: 'NO_HOLDBACK', max_amount: '0' }));
    expect(await screen.findByText(/Nothing is held back/)).toBeTruthy();
    expect(screen.queryByText(/The period to report a problem has ended/)).toBeNull();
  });

  it('Completed_ContractWalletOrder_OffersTheReportInAvax', async () => {
    mount({ ...completed({ ...rights, max_amount: '920000000000000' }), payment_rail: 'ONCHAIN_WALLET', currency: 'AVAX_WEI', amount: '10000000000000000' } as Order);
    expect(await screen.findByRole('button', { name: 'Report a problem after purchase' })).toBeTruthy();
    expect(screen.getByText(/0\.00092 AVAX back/)).toBeTruthy();
  });

  it('Completed_WithAClaim_ShowsItsStateAndTheCase_NoSecondReport', async () => {
    const claim = { status: 'UPHELD' as const, requested_amount: '13800', approved_amount: '6900', created_at: NOW };
    mount(completed({ ...rights, available: false, claim }), [{ case_no: 'DSP-2026-000003', kind: 'post_release', status: 'CLOSED' }]);
    expect(await screen.findByText(/Upheld: 6[.,]900/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Report a problem after purchase' })).toBeNull();
    expect(screen.queryByText(/The period to report a problem has ended/)).toBeNull();
    expect(await screen.findByText('DSP-2026-000003')).toBeTruthy();
  });

  it('History_AndMoney_AreInPlainWords_NoTechnicalCodes', async () => {
    mount(completed(rights), [], {
      events: [{ seq: 1, from_status: 'CLAIM_WINDOW', to_status: 'COMPLETED', actor: 'buyer', at: NOW }],
      money: [{ kind: 'payment', detail: 'matched', status: 'RECEIVED', currency: 'VND', amount: '150000', at: NOW }],
    });
    expect(await screen.findByText('You confirmed completion')).toBeTruthy();
    expect(screen.getByText('You paid')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Order history' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /View order proof/ })).toBeTruthy();
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/hash chain|CLAIM_WINDOW|RECEIVED|matched|not anchored|on chain/);
  });

  it('ClaimRefused_ShowsTheServerSentence', async () => {
    mount(completed(rights));
    h.api.mockImplementation((path: string) => {
      if (path === '/orders/o1') return Promise.resolve(completed(rights));
      if (path === '/orders/o1/timeline') return Promise.resolve({ events: [], money: [] });
      if (path.startsWith('/me/cases')) return Promise.resolve({ cases: [] });
      return Promise.reject(new ApiError(409, 'ALREADY_CLAIMED', 'this order already has a post-release claim'));
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Report a problem after purchase' }));
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Send problem report' }));
    expect(await screen.findByText(/already has a post-release claim/)).toBeTruthy();
  });
});
