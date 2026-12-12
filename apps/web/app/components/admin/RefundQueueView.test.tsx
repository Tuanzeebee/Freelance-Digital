import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import { totalVND, type Refund } from '@/lib/refunds';
import { renderWithQuery } from '../billing/test-utils';
import RefundQueueView from './RefundQueueView';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
afterEach(() => { cleanup(); h.api.mockReset(); });

const ORDER = '11111111-1111-4111-8111-111111111111';
const BUYER = '22222222-2222-4222-8222-222222222222';
const row: Refund = {
  refund_id: 'r1', order_id: ORDER, payment_id: 'p1', payment_rail: 'FIAT_QR', currency: 'VND', amount: '500000',
  reason: 'dispute_buyer', status: 'REQUESTED', executed_ref: '', executed_at: null, created_at: '2026-12-12T03:00:00Z',
};
const called = (part: string) => h.api.mock.calls.filter((c) => String(c[0]).includes(part));

/** Backend stub: one waiting refund, its order and buyer, and the given payer. */
function serve(payer: { payer_account: string; payer_name: string }, mark?: () => void) {
  let waiting = [row];
  h.api.mockImplementation(async (path: string, opts?: { body?: { queries: { dataset: string }[] } }) => {
    if (path === '/admin/refunds?status=REQUESTED') return { items: waiting };
    if (path === '/admin/refunds?status=REFUNDED') return { items: [] };
    if (path === '/admin/refunds/r1/instructions') return { ...row, destination: { ...payer, payer_wallet: '', source_txn: 'SP-99' } };
    if (path === '/admin/refunds/r1/mark-executed') { mark?.(); waiting = []; return { ...row, status: 'REFUNDED' }; }
    if (path === '/admin/query') {
      return { results: opts!.body!.queries.map((q) => ({ data: { columns: [], truncated: false, rows: q.dataset === 'orders' ? [[ORDER, 'PRV123', BUYER]] : [[BUYER, 'Lan Nguyen', 'lan']] } })) };
    }
    throw new Error(path);
  });
}

describe('RefundQueueView', () => {
  it('TestRefundQueue_Record_NeedsTransactionIdAndConfirmation', async () => {
    serve({ payer_account: '0123456789', payer_name: 'NGUYEN THI LAN' });
    renderWithQuery(<RefundQueueView lang="VN" onOpenUser={vi.fn()} />);
    expect(await screen.findByText('PRV123')).toBeTruthy();
    expect(await screen.findByText('Lan Nguyen')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xử lý' }));
    const dialog = within(screen.getByRole('dialog'));
    const record = dialog.getByRole('button', { name: 'Ghi nhận đã hoàn' }) as HTMLButtonElement;
    expect(dialog.getByText(/mất quyền tải/)).toBeTruthy();
    fireEvent.change(dialog.getByLabelText(/Mã giao dịch hoàn tiền/), { target: { value: ' FT123 ' } });
    expect(record.disabled).toBe(true);
    fireEvent.click(dialog.getByRole('checkbox'));
    expect(record.disabled).toBe(false);
    fireEvent.click(record);
    expect(await screen.findByText(/Đã ghi nhận hoàn/)).toBeTruthy();
    expect(called('mark-executed')[0][1]).toEqual({ method: 'POST', body: { executed_ref: 'FT123' } });
    expect(await screen.findByText('Không có khoản nào chờ hoàn')).toBeTruthy();
  });

  it('TestRefundQueue_Payer_ReadOnlyOnRequest', async () => {
    serve({ payer_account: '0123456789', payer_name: 'NGUYEN THI LAN' });
    renderWithQuery(<RefundQueueView lang="VN" onOpenUser={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xử lý' }));
    expect(called('/instructions')).toHaveLength(0); // each read is an audit entry
    fireEvent.click(screen.getByRole('button', { name: 'Xem người đã trả' }));
    expect(await screen.findByText('0123456789')).toBeTruthy();
    expect(called('/instructions')).toHaveLength(1);
    expect(screen.queryByText(/không gửi số tài khoản người trả/)).toBeNull();
  });

  it('TestRefundQueue_NoPayerAccount_PointsToTheOriginalTransaction', async () => {
    serve({ payer_account: '', payer_name: '' });
    renderWithQuery(<RefundQueueView lang="VN" onOpenUser={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xử lý' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem người đã trả' }));
    expect(await screen.findByText('SP-99')).toBeTruthy();
    expect(screen.getByText(/không gửi số tài khoản người trả/)).toBeTruthy();
  });

  it('TestRefundQueue_AlreadyRecorded_KeepsTheDialogAndExplains', async () => {
    serve({ payer_account: '', payer_name: '' }, () => { throw new ApiError(409, 'INVALID_STATE', 'x'); });
    renderWithQuery(<RefundQueueView lang="VN" onOpenUser={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xử lý' }));
    fireEvent.change(screen.getByLabelText(/Mã giao dịch hoàn tiền/), { target: { value: 'FT1' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận đã hoàn' }));
    expect(await screen.findByText(/chuyển sang trạng thái khác/)).toBeTruthy();
  });

  it('TestRefundQueue_History_LastRecordedFirstAndOnlyRealMoneyCounted', async () => {
    const past = (id: string, executed_at: string, over: Partial<Refund> = {}): Refund => ({ ...row, refund_id: id, order_id: null, status: 'REFUNDED', executed_ref: id, executed_at, ...over });
    h.api.mockImplementation(async (path: string) => (path.endsWith('status=REFUNDED')
      ? { items: [past('FT-NEW', '2026-12-12T09:00:00Z'), past('FT-OLD', '2026-12-01T09:00:00Z'), past('TOKEN', '2026-12-05T09:00:00Z', { currency: 'AVAX_WEI', amount: '1000000000000000' })] }
      : { items: [] }));
    renderWithQuery(<RefundQueueView lang="VN" onOpenUser={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Đã hoàn' }));
    await screen.findByText('FT-NEW');
    expect(screen.getAllByRole('row').slice(1).map((r) => r.textContent!.match(/FT-NEW|FT-OLD|TOKEN/)![0])).toEqual(['FT-NEW', 'TOKEN', 'FT-OLD']);
    expect(screen.getByText(/2 khoản tiền thật/)).toBeTruthy();
  });

  it('TestTotalVND_LeavesDemoTokensOut', () => {
    expect(totalVND([row, { ...row, currency: 'AVAX_WEI', amount: '16560000000000000' }])).toBe(500_000);
  });
});
