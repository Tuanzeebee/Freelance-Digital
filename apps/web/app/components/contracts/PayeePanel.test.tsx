import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ContractView } from '../../../lib/contracts';
import type { Payee } from '../../../lib/payments';
import { PayeePanel } from './PayeePanel';

// Where the freelancer asks to be paid (ADR-062 G16).

const m = vi.hoisted(() => ({ save: vi.fn(), upload: vi.fn() }));
vi.mock('../../../lib/payments', async (orig) => ({
  ...(await orig<typeof import('../../../lib/payments')>()),
  useSetPayee: () => ({ mutateAsync: m.save, isPending: false }),
  uploadPaymentFile: m.upload,
  usePaymentImage: () => ({ url: 'blob:qr', failed: false }),
}));

const view = (role: ContractView['my_role'], payee: Payee | null = null, status = 'signed') =>
  ({ contract: { id: 'k1', status } as ContractView['contract'], my_role: role, deliveries: { payee } }) as unknown as ContractView;

describe('PayeePanel', () => {
  beforeEach(() => {
    Object.values(m).forEach((f) => f.mockReset().mockResolvedValue({}));
    Object.assign(URL, { createObjectURL: () => 'blob:preview', revokeObjectURL: () => {} });
  });
  afterEach(cleanup);

  it('is the freelancer’s alone, on a contract that records payments', () => {
    render(<PayeePanel lang="VN" v={view('client')} />);
    expect(screen.queryByText('Thông tin nhận tiền')).toBeNull();
    cleanup();
    render(<PayeePanel lang="VN" v={view('freelancer', null, 'draft')} />);
    expect(screen.queryByText('Thông tin nhận tiền')).toBeNull();
  });

  it('the freelancer saves a bank account', async () => {
    render(<PayeePanel lang="VN" v={view('freelancer')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thông tin' }));
    const save = screen.getByRole('button', { name: 'Lưu thông tin nhận tiền' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Ngân hàng'), { target: { value: '970436' } });
    fireEvent.change(screen.getByLabelText('Số tài khoản'), { target: { value: '0123 456 789' } });
    fireEvent.change(screen.getByLabelText('Chủ tài khoản'), { target: { value: 'nguyen van a' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() =>
      expect(m.save).toHaveBeenCalledWith({ bank_bin: '970436', account_no: '0123456789', account_name: 'NGUYEN VAN A', qr_file_id: null }),
    );
  });

  it('the freelancer saves a QR image only', async () => {
    m.upload.mockResolvedValue({ id: 'q7', scan_status: 'clean', moderation: 'approved' });
    render(<PayeePanel lang="VN" v={view('freelancer')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thông tin' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Ảnh QR ngân hàng' }));
    const file = new File([new Uint8Array([1])], 'qr.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Ảnh QR nhận tiền từ app ngân hàng/), { target: { files: [file] } });
    const save = screen.getByRole('button', { name: 'Lưu thông tin nhận tiền' }) as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));
    expect(m.upload).toHaveBeenCalledWith('k1', file, 'payee_qr', 0, expect.any(Function));
    fireEvent.click(save);
    await waitFor(() => expect(m.save).toHaveBeenCalledWith({ bank_bin: '', account_no: '', account_name: '', qr_file_id: 'q7' }));
  });

  it('shows the saved details with their time', () => {
    render(<PayeePanel lang="VN" v={view('freelancer', { bank_bin: '970422', account_no: '999', account_name: 'A', qr_file_id: 'q1', at: '2026-11-25T03:00:00Z' })} />);
    expect(screen.getByText('MB Bank')).toBeTruthy();
    expect(screen.getByText(/Cập nhật ngày/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sửa' })).toBeTruthy();
  });
});
