import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { ContractView } from '../../../lib/contracts';
import type { MilestoneDelivery } from '../../../lib/deliveries';
import type { MilestonePayment } from '../../../lib/payments';
import PaymentPanel from './PaymentPanel';

// Milestone payment record (ADR-062 G6-G9).

const m = vi.hoisted(() => ({ declare: vi.fn(), confirm: vi.fn(), contest: vi.fn(), receipt: vi.fn() }));
vi.mock('../../../lib/payments', async (orig) => ({
  ...(await orig<typeof import('../../../lib/payments')>()),
  usePaymentMutations: () => ({
    declare: { mutateAsync: m.declare, isPending: false },
    confirm: { mutateAsync: m.confirm, isPending: false },
    contest: { mutateAsync: m.contest, isPending: false },
    receipt: { mutateAsync: m.receipt, isPending: false },
  }),
}));

const declared = (over: Partial<MilestonePayment> = {}): MilestonePayment => ({
  id: 'p1', milestone_seq: 1, kind: 'declared', account_id: 'c', declaration_id: null, method: 'bank_transfer',
  reference: 'FT26328001', paid_on: '2026-11-24', amount_vnd: 5000000, note: 'VCB', at: '2026-11-24T03:00:00Z', ...over,
});

const md = (over: Partial<MilestoneDelivery> = {}): MilestoneDelivery =>
  ({ seq: 1, title: 'Phác thảo', state: 'accepted', revisions_used: 0, max_revisions: 1, review_due_at: null, review_open: false,
    review_overdue: false, late: false, contract_ended: false, deliveries: [], payment: 'unpaid', payments: [], rights: 'with_freelancer', ...over }) as MilestoneDelivery;

const view = (role: ContractView['my_role'], status: ContractView['contract']['status'] = 'completed') =>
  ({ contract: { id: 'k1', status, signed_at: '2026-11-20T03:00:00Z', rights_kind: 'assignment' } as ContractView['contract'], my_role: role }) as ContractView;

const show = (role: ContractView['my_role'], milestone: MilestoneDelivery, status?: ContractView['contract']['status']) =>
  render(<PaymentPanel lang="VN" v={view(role, status)} md={milestone} />);

describe('PaymentPanel', () => {
  beforeEach(() => Object.values(m).forEach((f) => f.mockReset().mockResolvedValue({})));
  afterEach(cleanup);

  it('says Prova only records and shows payment and rights', () => {
    show('client', md());
    expect(screen.getByText(/Prova chỉ ghi nhận việc thanh toán giữa hai bên/)).toBeTruthy();
    expect(screen.getByText('Chưa thanh toán')).toBeTruthy();
    expect(screen.getByText('Quyền vẫn thuộc Bên B')).toBeTruthy();
  });

  it('the client declares a payment with the reference and date', async () => {
    show('client', md());
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận đã thanh toán' }));
    const send = screen.getByRole('button', { name: 'Gửi ghi nhận' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Mã giao dịch/), { target: { value: 'FT26328001' } });
    fireEvent.change(screen.getByLabelText(/Ngày thanh toán/), { target: { value: '2026-11-21' } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() =>
      expect(m.declare).toHaveBeenCalledWith({ seq: 1, input: { method: 'bank_transfer', reference: 'FT26328001', paid_on: '2026-11-21', note: '' } }),
    );
  });

  it('the client cannot declare again while a declaration waits, and a server error is shown', async () => {
    show('client', md({ payment: 'declared', payments: [declared()] }));
    expect(screen.queryByRole('button', { name: 'Ghi nhận đã thanh toán' })).toBeNull();
    expect(screen.getByText(/Đang chờ freelancer xác nhận/)).toBeTruthy();
    cleanup();
    m.declare.mockRejectedValue(new ApiError(409, 'DECLARATIONS_EXHAUSTED', 'x'));
    show('client', md({ payment: 'contested', payments: [declared(), declared({ id: 'p2', kind: 'contested', declaration_id: 'p1', reason: 'Chưa thấy tiền' })] }));
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận đã thanh toán' }));
    fireEvent.change(screen.getByLabelText(/Mã giao dịch/), { target: { value: 'FT2' } });
    fireEvent.change(screen.getByLabelText(/Ngày thanh toán/), { target: { value: '2026-11-21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi ghi nhận' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/3 lần ghi nhận/);
  });

  it('the freelancer confirms a declaration after a warning that rights pass', async () => {
    show('freelancer', md({ payment: 'declared', payments: [declared()] }));
    fireEvent.click(screen.getByRole('button', { name: 'Đã nhận tiền' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/không hoàn tác/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận đã nhận' }));
    await waitFor(() => expect(m.confirm).toHaveBeenCalledWith({ seq: 1, declarationId: 'p1' }));
  });

  it('the freelancer contests with a reason', async () => {
    show('freelancer', md({ payment: 'declared', payments: [declared()] }));
    fireEvent.click(screen.getByRole('button', { name: 'Chưa nhận được' }));
    const send = screen.getByRole('button', { name: 'Gửi phản hồi' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Chưa thấy tiền về' } });
    fireEvent.click(send);
    await waitFor(() => expect(m.contest).toHaveBeenCalledWith({ seq: 1, declarationId: 'p1', reason: 'Chưa thấy tiền về' }));
  });

  it('a receipt the client never declared needs evidence and an explicit statement, then rights can pass', async () => {
    show('freelancer', md());
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận đã nhận tiền' }));
    const send = screen.getByRole('button', { name: 'Gửi ghi nhận đã nhận' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText(/Mã giao dịch/), { target: { value: 'BN-0042' } });
    fireEvent.change(screen.getByLabelText(/Ngày thanh toán/), { target: { value: '2026-11-21' } });
    expect(send.disabled).toBe(true); // the statement is not ticked yet
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã nhận đủ tiền milestone 1/ }));
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() =>
      expect(m.receipt).toHaveBeenCalledWith({ seq: 1, input: { method: 'bank_transfer', reference: 'BN-0042', paid_on: '2026-11-21', note: '' } }),
    );
    expect(m.confirm).not.toHaveBeenCalled();
  });

  it('with a declaration waiting the freelancer answers it and cannot record a receipt alone', () => {
    show('freelancer', md({ payment: 'declared', payments: [declared()] }));
    expect(screen.queryByRole('button', { name: 'Ghi nhận đã nhận tiền' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Đã nhận tiền' })).toBeTruthy();
  });

  it('once confirmed nobody acts and the history shows the reference', () => {
    show('client', md({ payment: 'confirmed', rights: 'transferred', payments: [declared(), declared({ id: 'p2', kind: 'confirmed', declaration_id: 'p1', method: undefined, reference: undefined, paid_on: undefined, amount_vnd: undefined, note: '' })] }));
    expect(screen.getByText('Đã chuyển quyền cho Bên A')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ghi nhận đã thanh toán' })).toBeNull();
    expect(screen.getByText('FT26328001')).toBeTruthy();
  });

  it('the history shows the evidence of a receipt the freelancer recorded alone', () => {
    show('client', md({ payment: 'confirmed', payments: [declared({ id: 'r1', kind: 'confirmed', method: 'cash', reference: 'BN-0042' })] }));
    expect(screen.getByText('Freelancer ghi nhận đã nhận tiền', { exact: false })).toBeTruthy();
    expect(screen.getByText('BN-0042')).toBeTruthy();
    expect(screen.getByText('Tiền mặt')).toBeTruthy();
  });

  it('a moderator and a draft contract see no actions', () => {
    show('moderator', md({ payment: 'declared', payments: [declared()] }));
    expect(screen.queryByRole('button', { name: 'Đã nhận tiền' })).toBeNull();
    cleanup();
    show('client', md(), 'sent');
    expect(screen.queryByRole('button', { name: 'Ghi nhận đã thanh toán' })).toBeNull();
  });
});
