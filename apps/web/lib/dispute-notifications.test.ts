import { describe, expect, it } from 'vitest';

import { notificationTarget, notificationText, type AppNotification } from './notifications';

// Dispute and violation notifications (notification-service build_dispute.go): text and where the bell opens.

const note = (kind: string, data: Record<string, string> = {}): AppNotification => ({
  id: '1',
  kind,
  data: {
    case_no: 'DSP-2026-000042', case_kind: 'order_dispute', role: 'seller', outcome: '', decided_via: '',
    action: '', seller_silent: '', reason: '', frozen_until: '', ...data,
  },
  created_at: '2026-11-15T03:00:00Z',
  read_at: null,
});

const KINDS = [
  'dispute.opened', 'dispute.seller_responded', 'dispute.escalated', 'dispute.decided', 'dispute.appealed',
  'dispute.resolved', 'dispute.withdrawn', 'violation.frozen', 'violation.unfrozen', 'violation.rejected',
  'violation.enforced', 'violation.closed', 'violation.restored',
];

describe('dispute notifications', () => {
  it('every kind names its case in both languages, never the generic fallback', () => {
    for (const kind of KINDS) {
      for (const lang of ['VN', 'EN'] as const) {
        const text = notificationText(note(kind), lang);
        expect(text, `${kind} ${lang}`).toContain('DSP-2026-000042');
        expect(text).not.toMatch(/Bạn có thông báo mới|You have a new notification/);
      }
    }
  });

  it('tell the seller to answer, and the buyer what the seller chose', () => {
    expect(notificationText(note('dispute.opened'), 'VN')).toMatch(/bị khiếu nại \(DSP-2026-000042\)\. Hãy trả lời trước hạn/);
    const answer = (action: string) => notificationText(note('dispute.seller_responded', { role: 'buyer', action }), 'EN');
    expect(answer('accept_refund')).toBe('The seller agreed to refund dispute DSP-2026-000042.');
    expect(answer('offer')).toMatch(/offered a fix/);
    expect(answer('contest')).toMatch(/contested/);
  });

  it('a silent seller reads differently to each side', () => {
    expect(notificationText(note('dispute.escalated', { role: 'buyer', seller_silent: '1' }), 'VN')).toMatch(/^Người bán không trả lời đúng hạn/);
    expect(notificationText(note('dispute.escalated', { role: 'seller', seller_silent: '1' }), 'VN')).toMatch(/^Bạn chưa trả lời/);
  });

  it('a decision is won or lost from the reader\'s side, and the loser is told about the appeal', () => {
    const decided = (role: string, outcome: string) => notificationText(note('dispute.decided', { role, outcome }), 'EN');
    expect(decided('buyer', 'favor_buyer')).toMatch(/in your favour/);
    expect(decided('seller', 'favor_seller')).toMatch(/in your favour/);
    expect(decided('seller', 'favor_buyer')).toMatch(/against you\. You may appeal once/);
    expect(decided('buyer', 'favor_seller')).toMatch(/against you/);
    // R7: the asset was removed, so the refund is not a "win" for anyone
    expect(notificationText(note('dispute.decided', { role: 'buyer', case_kind: 'system_dispute', outcome: 'favor_buyer' }), 'EN'))
      .toMatch(/removed for a violation; the order will be refunded/);
  });

  it('a withdrawal says which kind it was', () => {
    expect(notificationText(note('dispute.withdrawn'), 'EN')).toMatch(/The buyer withdrew/);
    expect(notificationText(note('dispute.withdrawn', { case_kind: 'system_dispute' }), 'EN')).toMatch(/overturned/);
  });

  it('never states a deadline length: those are config', () => {
    for (const kind of KINDS) {
      expect(notificationText(note(kind), 'VN')).not.toMatch(/\d+\s*(giờ|ngày)/);
      expect(notificationText(note(kind), 'EN')).not.toMatch(/\d+\s*(hours?|days?)/);
    }
  });

  it('open the case on the disputes tab, keeping the current role', () => {
    for (const kind of KINDS) {
      expect(notificationTarget(note(kind)), kind).toEqual({ tab: 'disputes', caseNo: 'DSP-2026-000042' });
    }
    expect(notificationTarget(note('violation.frozen', { case_no: '' }))).toEqual({ tab: 'disputes' });
  });
});

describe('post-release claim notifications (ADR-053)', () => {
  const pr = (kind: string, data: Record<string, string> = {}) => note(kind, { case_kind: 'post_release', ...data });
  it('tell the seller the buyer found a problem after completion, and how it ended', () => {
    expect(notificationText(pr('dispute.opened'), 'VN')).toMatch(/báo lỗi sau khi đơn đã hoàn tất \(DSP-2026-000042\)/);
    expect(notificationText(pr('dispute.opened'), 'EN')).toMatch(/after the order completed/);
    expect(notificationText(pr('dispute.resolved', { role: 'buyer', outcome: 'favor_buyer' }), 'VN')).toMatch(/được chấp nhận.*khoản hoàn/);
    expect(notificationText(pr('dispute.resolved', { outcome: 'favor_seller' }), 'EN')).toMatch(/not upheld/);
    expect(notificationText(pr('dispute.withdrawn'), 'VN')).toMatch(/rút yêu cầu báo lỗi sau mua/);
    // the order dispute wording stays as it was
    expect(notificationText(note('dispute.withdrawn'), 'VN')).toMatch(/trở lại thời gian khiếu nại/);
  });
});
