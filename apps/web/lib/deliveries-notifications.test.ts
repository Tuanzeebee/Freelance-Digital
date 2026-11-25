import { describe, expect, it } from 'vitest';

import { reminderText } from './contracts';
import { notificationTarget, notificationText, type AppNotification } from './notifications';

// Delivery notifications (docs/planning/delivery-milestone 05 §5): text and where the bell opens.

const note = (kind: string, data: Record<string, string> = {}): AppNotification => ({
  id: '1',
  kind,
  data: { job_title: 'Logo', contract_id: 'C', milestone_seq: '2', delivery_version: '1', ...data },
  created_at: '2026-11-09T03:00:00Z',
  read_at: null,
});

describe('delivery notifications', () => {
  it('name the milestone and the version, and say who accepted', () => {
    expect(notificationText(note('job.delivery_submitted'), 'VN')).toBe('Freelancer đã nộp milestone 2 (lần 1) của job “Logo”. Hãy xem và nghiệm thu.');
    expect(notificationText(note('job.delivery_revision_requested'), 'EN')).toBe('The client asked for a revision of milestone 2 (version 1) of “Logo”.');
    expect(notificationText(note('job.delivery_accepted', { auto: '' }), 'VN')).toBe('Client đã nghiệm thu milestone 2 của job “Logo”.');
    expect(notificationText(note('job.delivery_accepted', { auto: '1' }), 'VN')).toMatch(/tự nghiệm thu khi hết hạn/);
    expect(notificationText(note('job.contract_completed'), 'VN')).toBe('Hợp đồng của job “Logo” đã hoàn tất: mọi milestone đã được nghiệm thu.');
    expect(notificationText(note('job.contract_reminder', { reminder: 'review_due_soon', level: '1' }), 'VN')).toMatch(/sắp hết hạn nghiệm thu/);
    expect(notificationText(note('job.contract_overdue', { reminder: 'review_overdue', level: '2' }), 'VN')).toMatch(/vẫn có thể nghiệm thu/);
  });

  it('open the contract on its deliveries tab, in the role that has to act', () => {
    const open = (role?: 'client' | 'freelancer') => ({ ...(role && { role }), tab: 'contracts', contractId: 'C', contractTab: 'deliveries' });
    expect(notificationTarget(note('job.delivery_submitted'))).toEqual(open('client'));
    expect(notificationTarget(note('job.delivery_revision_requested'))).toEqual(open('freelancer'));
    expect(notificationTarget(note('job.delivery_accepted', { auto: '' }))).toEqual(open('freelancer'));
    expect(notificationTarget(note('job.delivery_accepted', { auto: '1' }))).toEqual(open());
    expect(notificationTarget(note('job.contract_completed'))).toEqual(open());
    expect(notificationTarget(note('job.contract_reminder', { reminder: 'review_due_soon' }))).toEqual(open('client'));
    expect(notificationTarget(note('job.contract_overdue', { reminder: 'review_overdue' }))).toEqual(open());
    // other reminders keep opening the document
    expect(notificationTarget(note('job.contract_reminder', { reminder: 'plan_missing' }))).toEqual({ role: 'freelancer', tab: 'contracts', contractId: 'C', contractTab: 'board' });
  });

  it('payment reminders (contract-v2, ADR-062 G13) say who pays and open the deliveries tab', () => {
    const open = (role?: 'client') => ({ ...(role && { role }), tab: 'contracts', contractId: 'C', contractTab: 'deliveries' });
    expect(notificationText(note('job.contract_reminder', { reminder: 'payment_due_soon', level: '1' }), 'VN')).toMatch(/sắp đến hạn thanh toán/);
    expect(notificationText(note('job.contract_overdue', { reminder: 'payment_overdue', level: '2' }), 'EN')).toMatch(/of “Logo” is overdue/);
    expect(notificationTarget(note('job.contract_reminder', { reminder: 'payment_due_soon' }))).toEqual(open('client'));
    expect(notificationTarget(note('job.contract_overdue', { reminder: 'payment_overdue' }))).toEqual(open());
    expect(reminderText({ kind: 'payment_overdue', level: 3, milestone_seq: 2 }, 'VN')).toBe('Milestone 2 quá hạn thanh toán (cấp 3)');
  });

  it('payment records (ADR-062) name the milestone only and open the deliveries tab of the party that acts', () => {
    expect(notificationText(note('job.payment_declared'), 'VN')).toBe('Client ghi nhận đã thanh toán milestone 2 của job “Logo”. Hãy xác nhận khi bạn đã nhận tiền.');
    expect(notificationText(note('job.payment_confirmed'), 'EN')).toBe('The freelancer confirmed payment for milestone 2 of “Logo”.');
    expect(notificationText(note('job.payment_contested'), 'VN')).toBe('Freelancer báo chưa nhận được tiền milestone 2 của job “Logo”.');
    const open = (role: 'client' | 'freelancer') => ({ role, tab: 'contracts', contractId: 'C', contractTab: 'deliveries' });
    expect(notificationTarget(note('job.payment_declared'))).toEqual(open('freelancer'));
    expect(notificationTarget(note('job.payment_confirmed'))).toEqual(open('client'));
    expect(notificationTarget(note('job.payment_contested'))).toEqual(open('client'));
  });
});
