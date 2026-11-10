import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from './api';
import {
  PROGRESS_CHIPS,
  defaultStartDate,
  progressLevelLabel,
  reminderText,
  startPlanChips,
  useContractMutations,
  validateProgress,
  validateStartPlan,
  withChipText,
} from './contracts';
import { notificationTarget, notificationText, type AppNotification } from './notifications';

// Đợt 3 part C (plan 2026-10-22-dot3-phan-c): start plan and progress forms (Q13), reminders (Q5, Q12)
// and their notifications (Q9).

// 2026-10-22 is a Thursday; 23:30 UTC is already the 23rd (Friday) in Vietnam.
const thursday = new Date('2026-10-22T03:00:00Z');

describe('start plan chips', () => {
  it('offers today, tomorrow and next Monday in Vietnam, off outside the allowed range', () => {
    expect(startPlanChips(thursday, '2026-10-22', '2026-10-30')).toEqual([
      { key: 'today', date: '2026-10-22', disabled: false },
      { key: 'tomorrow', date: '2026-10-23', disabled: false },
      { key: 'next_monday', date: '2026-10-26', disabled: false },
    ]);
    expect(startPlanChips(thursday, '2026-10-22', '2026-10-23').map((c) => c.disabled)).toEqual([false, false, true]);
    expect(startPlanChips(new Date('2026-10-22T23:30:00Z'), '2026-10-23', '2026-11-30').map((c) => c.date)).toEqual([
      '2026-10-23',
      '2026-10-24',
      '2026-10-26',
    ]);
  });

  it('a Monday points to the Monday after', () => {
    expect(startPlanChips(new Date('2026-10-26T03:00:00Z'), '2026-10-26', '2026-12-01')[2].date).toBe('2026-11-02');
  });

  it('on a Sunday tomorrow is the Monday: no second chip for the same day', () => {
    expect(startPlanChips(new Date('2026-10-25T03:00:00Z'), '2026-10-25', '2026-12-01').map((c) => c.key)).toEqual(['today', 'tomorrow']);
  });

  it('starts on tomorrow, else the first day still allowed', () => {
    expect(defaultStartDate(startPlanChips(thursday, '2026-10-22', '2026-10-30'), '2026-10-22')).toBe('2026-10-23');
    expect(defaultStartDate(startPlanChips(thursday, '2026-10-22', '2026-10-22'), '2026-10-22')).toBe('2026-10-22');
  });
});

describe('progress chips', () => {
  it('has the three replies; only "late" asks for a date, two days out', () => {
    expect(PROGRESS_CHIPS.map((c) => c.code)).toEqual(['on_track', 'late', 'needs_client']);
    expect(PROGRESS_CHIPS.map((c) => c.expectedDays ?? null)).toEqual([null, 2, null]);
  });

  it('fills the sentence only into an empty note', () => {
    const late = PROGRESS_CHIPS[1];
    expect(withChipText('', late, 'VN')).toBe(late.text[0]);
    expect(withChipText('  ', late, 'EN')).toBe(late.text[1]);
    expect(withChipText('Đã xong phần đầu', late, 'VN')).toBe('Đã xong phần đầu');
  });
});

describe('validation mirrors the server', () => {
  it('a start date in range and a note of at most 500 characters', () => {
    expect(validateStartPlan('2026-10-23', '', '2026-10-22', '2026-10-30', 'VN')).toEqual({});
    expect(Object.keys(validateStartPlan('2026-10-31', '', '2026-10-22', '2026-10-30', 'VN'))).toEqual(['start_date']);
    expect(Object.keys(validateStartPlan('', '', '2026-10-22', '2026-10-30', 'VN'))).toEqual(['start_date']);
    expect(Object.keys(validateStartPlan('2026-10-23', 'a'.repeat(501), '2026-10-22', '2026-10-30', 'VN'))).toEqual(['note']);
  });

  it('a note of 1 to 500 characters and an expected date from today to a year out', () => {
    expect(validateProgress('Đúng tiến độ', null, '2026-10-22', 'VN')).toEqual({});
    expect(validateProgress('Chậm', '2026-10-24', '2026-10-22', 'VN')).toEqual({});
    expect(Object.keys(validateProgress(' ', null, '2026-10-22', 'VN'))).toEqual(['note']);
    // links (O6): up to three, https with a host
    expect(validateProgress('Xong', null, '2026-10-22', 'VN', ['https://a.com', 'https://b.com', 'https://c.com'])).toEqual({});
    expect(Object.keys(validateProgress('Xong', null, '2026-10-22', 'VN', Array(4).fill('https://a.com')))).toEqual(['links']);
    expect(Object.keys(validateProgress('Xong', null, '2026-10-22', 'VN', ['https://a.com', 'ftp://b.com']))).toEqual(['links[1]']);
    expect(Object.keys(validateProgress('Chậm', '2026-10-21', '2026-10-22', 'VN'))).toEqual(['expected_date']);
    expect(Object.keys(validateProgress('Chậm', '2027-10-23', '2026-10-22', 'VN'))).toEqual(['expected_date']);
  });
});

describe('reminders', () => {
  it('names each reminder and the level badge', () => {
    expect(reminderText({ kind: 'start_overdue', level: 2, milestone_seq: 0 }, 'VN')).toBe('Quá ngày bắt đầu mà chưa có cập nhật (cấp 2)');
    expect(reminderText({ kind: 'milestone_overdue', level: 2, milestone_seq: 3 }, 'EN')).toBe('Milestone 3 is overdue (level 2)');
    expect(progressLevelLabel(0, 'VN')).toBeNull();
    expect(progressLevelLabel(1, 'VN')).toBeNull();
    expect(progressLevelLabel(2, 'VN')).toBe('Quá hạn');
    expect(progressLevelLabel(3, 'EN')).toBe('Overdue');
  });
});

describe('mutations', () => {
  const fetchMock = vi.fn();
  const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta: {} }), { status: 200 });
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('tok');
    fetchMock.mockImplementation(async () => ok({}));
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: new QueryClient() }, children);
  const sent = (i: number) => [fetchMock.mock.calls[i][0], JSON.parse(fetchMock.mock.calls[i][1].body)];

  it('startPlan and progress send only their fields; no expected date is left out', async () => {
    const { result } = renderHook(() => useContractMutations(), { wrapper });
    await result.current.startPlan.mutateAsync({ id: 'c1', startDate: '2026-10-23', note: 'Bắt đầu' });
    await result.current.progress.mutateAsync({ id: 'c1', note: 'Đúng tiến độ', expectedDate: null });
    await result.current.progress.mutateAsync({ id: 'c1', note: 'Chậm', expectedDate: '2026-10-24' });
    expect(sent(0)).toEqual(['/api/v1/contracts/c1/start-plan', { start_date: '2026-10-23', note: 'Bắt đầu' }]);
    expect(sent(1)).toEqual(['/api/v1/contracts/c1/progress', { note: 'Đúng tiến độ' }]);
    expect(sent(2)).toEqual(['/api/v1/contracts/c1/progress', { note: 'Chậm', expected_date: '2026-10-24' }]);
  });
});

describe('notifications', () => {
  const note = (kind: string, data: Record<string, string> = {}): AppNotification => ({
    id: '1',
    kind,
    data: { job_title: 'Logo', contract_id: 'C', ...data },
    created_at: '2026-10-22T03:00:00Z',
    read_at: null,
  });

  it('says what happened, never a date or a note', () => {
    for (const [kind, data, vn, en] of [
      ['job.contract_start_planned', {}, 'Freelancer đã xác nhận ngày bắt đầu cho job “Logo”.', 'The freelancer confirmed the start day for “Logo”.'],
      ['job.contract_progress', {}, 'Freelancer đã cập nhật tiến độ job “Logo”.', 'The freelancer posted a progress update for “Logo”.'],
      [
        'job.contract_reminder',
        { reminder: 'plan_missing', level: '1', milestone_seq: '0' },
        'Hãy xác nhận ngày bắt đầu cho hợp đồng job “Logo”.',
        'Please confirm when you start on “Logo”.',
      ],
      [
        'job.contract_reminder',
        { reminder: 'start_due', level: '1', milestone_seq: '0' },
        'Đã tới ngày bắt đầu bạn hẹn cho job “Logo” mà chưa có cập nhật — hãy cập nhật tiến độ.',
        'Your start day for “Logo” has come with no update yet — please post a progress update.',
      ],
      [
        'job.contract_reminder',
        { reminder: 'milestone_due_soon', level: '1', milestone_seq: '2' },
        'Milestone 2 của job “Logo” sắp đến hạn — hãy cập nhật tiến độ.',
        'Milestone 2 of “Logo” is due soon — please post a progress update.',
      ],
      [
        'job.contract_overdue',
        { reminder: 'start_final', level: '3', milestone_seq: '0' },
        'Job “Logo”: freelancer vẫn chưa phản hồi sau ngày bắt đầu (cấp 3). Client có thể chấm dứt hợp đồng và tìm người khác.',
        '“Logo”: the freelancer still has not responded after the start day (level 3). The client may terminate and hire someone else.',
      ],
    ] as const) {
      expect(notificationText(note(kind, data), 'VN')).toBe(vn);
      expect(notificationText(note(kind, data), 'EN')).toBe(en);
    }
  });

  it('opens the contract on the side that was told', () => {
    expect(notificationTarget(note('job.contract_start_planned'))).toEqual({ role: 'client', tab: 'contracts', contractId: 'C', contractTab: 'board' });
    expect(notificationTarget(note('job.contract_progress'))).toEqual({ role: 'client', tab: 'contracts', contractId: 'C', contractTab: 'board' });
    expect(notificationTarget(note('job.contract_reminder'))).toEqual({ role: 'freelancer', tab: 'contracts', contractId: 'C', contractTab: 'board' });
    expect(notificationTarget(note('job.contract_overdue'))).toEqual({ tab: 'contracts', contractId: 'C', contractTab: 'board' });
  });
});
