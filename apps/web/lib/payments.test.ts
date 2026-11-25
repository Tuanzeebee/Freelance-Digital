import { describe, expect, it } from 'vitest';

import { bankName, paymentLabel, rightsLabel, transferNote, validateContest, validatePayee, validatePayment, vietQrUrl } from './payments';

// Milestone payment record (ADR-062 G6-G9): Prova only records what the parties say.

describe('payments', () => {
  const now = new Date('2026-11-24T03:00:00Z'); // 24/11 in Vietnam
  const ok = { method: 'bank_transfer' as const, reference: 'FT26328001', paid_on: '2026-11-24', note: '' };

  it('accepts a declaration paid between signing and today (Vietnam)', () => {
    expect(validatePayment(ok, '2026-11-20T03:00:00Z', now, 'VN')).toEqual({});
  });

  it('names each bad field like the server', () => {
    const signed = '2026-11-20T03:00:00Z';
    expect(Object.keys(validatePayment({ ...ok, reference: ' ' }, signed, now, 'VN'))).toEqual(['reference']);
    expect(Object.keys(validatePayment({ ...ok, reference: 'x'.repeat(65) }, signed, now, 'VN'))).toEqual(['reference']);
    expect(validatePayment({ ...ok, paid_on: '2026-11-25' }, signed, now, 'VN').paid_on).toMatch(/tương lai/);
    expect(validatePayment({ ...ok, paid_on: '2026-11-19' }, signed, now, 'EN').paid_on).toMatch(/before the contract was signed/);
    expect(Object.keys(validatePayment({ ...ok, paid_on: '' }, signed, now, 'VN'))).toEqual(['paid_on']);
    expect(Object.keys(validatePayment({ ...ok, note: 'a'.repeat(501) }, signed, now, 'VN'))).toEqual(['note']);
  });

  it('a contest needs a reason of 1 to 500 characters', () => {
    expect(validateContest('', 'VN').reason).toBe('Bắt buộc');
    expect(validateContest('Chưa thấy tiền về', 'VN')).toEqual({});
    expect(Object.keys(validateContest('a'.repeat(501), 'VN'))).toEqual(['reason']);
  });

  it('labels payment states and rights in both languages', () => {
    expect(paymentLabel('confirmed', 'VN')).toBe('Đã xác nhận thanh toán');
    expect(paymentLabel(undefined, 'EN')).toBe('Not paid');
    expect(rightsLabel('transferred', 'VN')).toBe('Đã chuyển quyền cho Bên A');
    expect(rightsLabel('licensed', 'EN')).toBe('Client holds a licence');
    expect(rightsLabel(undefined, 'VN')).toBe('Quyền vẫn thuộc Bên B');
  });
});

describe('payee and VietQR (G15-G16)', () => {
  const ok = { bank_bin: '970436', account_no: '0123456789', account_name: 'NGUYEN VAN A', qr_file_id: null };
  it('validatePayee wants the three account fields together, or a QR image', () => {
    expect(validatePayee(ok, 'VN')).toEqual({});
    expect(validatePayee({ bank_bin: '', account_no: '', account_name: '', qr_file_id: 'q' }, 'VN')).toEqual({});
    expect(Object.keys(validatePayee({ bank_bin: '', account_no: '', account_name: '', qr_file_id: null }, 'VN'))).toEqual(['account_no']);
    expect(Object.keys(validatePayee({ ...ok, bank_bin: '' }, 'VN'))).toEqual(['bank_bin']);
    expect(Object.keys(validatePayee({ ...ok, account_no: '12-3' }, 'VN'))).toEqual(['account_no']);
    expect(Object.keys(validatePayee({ ...ok, account_name: ' ' }, 'VN'))).toEqual(['account_name']);
  });
  it('a proof image stands for the reference', () => {
    const p = { method: 'bank_transfer' as const, reference: '', paid_on: '2026-11-21', note: '' };
    expect(Object.keys(validatePayment(p, null, new Date('2026-11-25T03:00:00Z'), 'VN'))).toEqual(['reference']);
    expect(validatePayment({ ...p, proof_file_id: 'f' }, null, new Date('2026-11-25T03:00:00Z'), 'VN')).toEqual({});
  });
  it('vietQrUrl fills in the amount and the short note; none without an account', () => {
    const u = new URL(vietQrUrl({ ...ok, qr_file_id: undefined, at: '' }, 5000000, transferNote('1a2b3c4d-0000', 2))!);
    expect(u.host + u.pathname).toBe('img.vietqr.io/image/970436-0123456789-compact2.png');
    expect(u.searchParams.get('amount')).toBe('5000000');
    expect(u.searchParams.get('addInfo')).toBe('Prova 1a2b3c4d M2');
    expect(vietQrUrl({ qr_file_id: 'q', at: '' }, 1, 'x')).toBeNull();
    expect(bankName('970422')).toBe('MB Bank');
  });
});
