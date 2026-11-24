import { describe, expect, it } from 'vitest';

import { paymentLabel, rightsLabel, validateContest, validatePayment } from './payments';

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
