import { describe, expect, it } from 'vitest';

import { historyStep, moneyLine } from './orderHistory';

const ev = (from_status: string, to_status: string, actor: string) => ({ seq: 1, from_status, to_status, actor, at: '2026-11-18T04:35:00Z' });
const money = (kind: string, status: string, detail?: string) => ({ kind, status, detail, currency: 'VND', amount: '1000', at: '2026-12-18T04:35:00Z' });

describe('historyStep', () => {
  it('Steps_ReadAsPlainSentences_ForTheBuyer', () => {
    expect(historyStep('VN', ev('', 'AWAITING_PAYMENT', 'buyer'), 'buyer')).toBe('Đơn hàng được tạo');
    expect(historyStep('VN', ev('AWAITING_PAYMENT', 'CLAIM_WINDOW', 'provider_webhook'), 'buyer')).toBe('Đã nhận thanh toán, bắt đầu thời gian kiểm tra');
    expect(historyStep('VN', ev('CLAIM_WINDOW', 'COMPLETED', 'buyer'), 'buyer')).toBe('Bạn đã xác nhận hoàn tất');
    expect(historyStep('VN', ev('CLAIM_WINDOW', 'DISPUTED', 'buyer'), 'buyer')).toBe('Bạn đã báo vấn đề');
  });

  it('SameStep_NamesTheBuyerForTheSeller', () => {
    expect(historyStep('EN', ev('CLAIM_WINDOW', 'COMPLETED', 'buyer'), 'seller')).toBe('The buyer confirmed completion');
  });

  it('WindowEnded_SaysTheOrderCompletedByItself', () => {
    expect(historyStep('EN', ev('CLAIM_WINDOW', 'COMPLETED', 'system'), 'buyer')).toBe('The order completed when the checking period ended');
  });

  it('ClaimNotes_AreShown_InternalNotesAreNot', () => {
    expect(historyStep('EN', ev('COMPLETED', 'COMPLETED', 'buyer'), 'buyer')).toBe('You reported a problem after purchase');
    expect(historyStep('EN', ev('COMPLETED', 'COMPLETED', 'dispute_service'), 'buyer')).toBe('Your report after purchase has a result');
    expect(historyStep('EN', ev('COMPLETED', 'COMPLETED', 'system'), 'buyer')).toBeNull();
    expect(historyStep('EN', ev('COMPLETED', 'COMPLETED', 'admin'), 'seller')).toBeNull();
  });

  it('UnknownStatus_NeverShowsTheRawCode', () => {
    expect(historyStep('EN', ev('CLAIM_WINDOW', 'SOMETHING_NEW', 'system'), 'buyer')).toBe('The order was updated');
  });
});

describe('moneyLine', () => {
  it('Payment_NamesWhoPaid', () => {
    expect(moneyLine('VN', money('payment', 'RECEIVED', 'matched'), 'buyer')).toEqual({ title: 'Bạn đã thanh toán', state: 'Prova đã nhận tiền' });
    expect(moneyLine('EN', money('payment', 'RECEIVED', 'matched'), 'seller').title).toBe('The buyer paid');
  });

  it('PaymentThatDoesNotMatch_SaysWhatIsWrong', () => {
    expect(moneyLine('EN', money('payment', 'RECEIVED', 'amount_mismatch'), 'buyer').title).toBe('The amount sent does not match the order');
  });

  it('Payout_DependsOnWhoReads', () => {
    expect(moneyLine('VN', money('payout_main', 'SCHEDULED'), 'buyer')).toEqual({ title: 'Tiền trả cho người bán', state: 'Đang chờ chuyển' });
    expect(moneyLine('VN', money('payout_main', 'PAID'), 'seller')).toEqual({ title: 'Tiền bạn nhận', state: 'Đã chuyển' });
  });

  it('Holdback_SaysWhyAndUntilWhen', () => {
    const held = moneyLine('VN', money('holdback', 'HELD'), 'buyer');
    expect(held.title).toBe('Prova giữ lại để bảo vệ người mua');
    expect(held.state).toMatch(/^Giữ đến .*18.*2026/);
    expect(moneyLine('EN', money('holdback', 'CLAWED_BACK'), 'buyer').state).toBe('Used for a refund');
  });

  it('Refund_NamesTheReasonAndState', () => {
    expect(moneyLine('EN', money('refund', 'REQUESTED', 'post_release_claim'), 'buyer')).toEqual({ title: 'Refund for your report after purchase', state: 'Being processed' });
    expect(moneyLine('EN', money('refund', 'REFUNDED', 'dispute_buyer'), 'buyer')).toEqual({ title: 'Refund after the dispute', state: 'Refunded' });
  });

  it('UnknownValues_NeverShowTheRawCode', () => {
    const line = moneyLine('EN', money('fee_new', 'WEIRD', 'raw_detail'), 'buyer');
    expect(JSON.stringify(line)).not.toMatch(/fee_new|WEIRD|raw_detail/);
  });
});
