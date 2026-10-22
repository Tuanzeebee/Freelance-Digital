import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, errorMessage, setAccessToken } from './api';
import { defaultCopySeqs } from './boards';
import {
  contractStatusLabel,
  reasonsFor,
  terminationReasonLabel,
  useContractMutations,
  validateTermination,
  validateTerminationReply,
  withSample,
} from './contracts';
import { reopenDeadline, useJobMutations, type Job } from './jobs';

// Đợt 3 part B (plan 2026-10-22-dot3-phan-b): termination reasons (Q5, Q17), reopening (Q9),
// replacement drafts (Q13, Q14) and the new error codes.

describe('termination reasons', () => {
  it('lists each party its own reasons: the client also has late and quality', () => {
    expect(reasonsFor('freelancer').map((r) => r.code)).toEqual(['personal', 'out_of_scope', 'unreachable', 'other']);
    expect(reasonsFor('client').map((r) => r.code)).toEqual(['personal', 'out_of_scope', 'unreachable', 'late', 'quality', 'other']);
  });

  it('labels a reason in both languages, an unknown code as itself', () => {
    expect(terminationReasonLabel('late', 'VN')).toBe('Freelancer không bắt đầu hoặc trễ hạn');
    expect(terminationReasonLabel('late', 'EN')).toBe('The freelancer did not start or is late');
    expect(terminationReasonLabel('weird', 'VN')).toBe('weird');
    expect(contractStatusLabel('terminated', 'VN')).toBe('Đã chấm dứt');
    expect(contractStatusLabel('terminated', 'EN')).toBe('Terminated');
  });

  it('fills the sample sentence only into an empty explanation', () => {
    const sample = withSample('', 'personal', 'VN');
    expect(sample.length).toBeGreaterThan(10);
    expect(withSample('   ', 'quality', 'EN')).toBe(withSample('', 'quality', 'EN'));
    expect(withSample('Tôi đã viết', 'quality', 'VN')).toBe('Tôi đã viết');
    expect(withSample('', '', 'VN')).toBe('');
    // every reason has a sample in both languages that passes the server's rules
    for (const role of ['client', 'freelancer'] as const) {
      for (const r of reasonsFor(role)) {
        for (const lang of ['VN', 'EN'] as const) {
          expect(validateTermination(role, r.code, withSample('', r.code, lang), lang)).toEqual({});
        }
      }
    }
  });

  it('mirrors the server: a reason of the role, an explanation of 1 to 500 characters', () => {
    expect(validateTermination('freelancer', 'late', 'x', 'VN')).toHaveProperty('reason_code');
    expect(validateTermination('client', '', 'x', 'EN')).toHaveProperty('reason_code');
    expect(validateTermination('client', 'late', '  ', 'VN')).toEqual({ explanation: 'Bắt buộc' });
    expect(validateTermination('client', 'late', 'a'.repeat(501), 'EN')).toEqual({ explanation: 'At most 500 characters' });
    expect(validateTermination('client', 'late', 'ok' + String.fromCodePoint(0x200b), 'EN')).toHaveProperty('explanation');
    expect(validateTermination('client', 'late', 'a'.repeat(500), 'EN')).toEqual({});
    expect(validateTerminationReply(' ', 'VN')).toEqual({ text: 'Bắt buộc' });
    expect(validateTerminationReply('a'.repeat(501), 'EN')).toEqual({ text: 'At most 500 characters' });
    expect(validateTerminationReply('Đã gửi bản nháp', 'VN')).toEqual({});
  });
});

describe('reopenDeadline', () => {
  const job = (deadline: string, duration_days = 14) => ({ deadline, duration_days }) as Job;
  it('keeps the old deadline while it is still after today and within 365 days', () => {
    expect(reopenDeadline(job('2026-11-30'), '2026-10-22')).toBe('2026-11-30');
  });
  it('otherwise today + the duration, at most 365 days, at least one', () => {
    expect(reopenDeadline(job('2026-10-22'), '2026-10-22')).toBe('2026-11-05');
    expect(reopenDeadline(job('2026-10-01', 30), '2026-10-22')).toBe('2026-11-21');
    expect(reopenDeadline(job('', 900), '2026-10-22')).toBe('2027-10-22');
    expect(reopenDeadline(job('nope', 0), '2026-10-22')).toBe('2026-10-23');
  });
});

describe('defaultCopySeqs', () => {
  it('ticks the milestones that are not done, and those without cards', () => {
    expect(
      defaultCopySeqs([
        { seq: 1, percent: 100, units_total: 4 },
        { seq: 2, percent: 40, units_total: 5 },
        { seq: 3, percent: 0, units_total: 0 },
      ]),
    ).toEqual([2, 3]);
    expect(defaultCopySeqs([])).toEqual([]);
  });
});

describe('error codes', () => {
  it('says what a former contractor and a second reply ran into, and that the board is closed', () => {
    expect(errorMessage(new ApiError(409, 'TERMINATED_ON_JOB', 'x'), 'VN')).toBe(
      'Hợp đồng của bạn ở job này đã bị chấm dứt nên bạn không thể ứng tuyển lại.',
    );
    expect(errorMessage(new ApiError(409, 'ALREADY_RESPONDED', 'x'), 'VN')).toBe('Bạn đã gửi giải trình cho lần chấm dứt này rồi.');
    expect(errorMessage(new ApiError(409, 'BOARD_LOCKED', 'x'), 'VN')).toBe('Hợp đồng đã kết thúc, bảng chỉ còn để xem.');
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

  it('terminate and respond send only their fields', async () => {
    const { result } = renderHook(() => useContractMutations(), { wrapper });
    await result.current.terminate.mutateAsync({ id: 'c1', reasonCode: 'late', explanation: 'Trễ hai tuần' });
    await result.current.respond.mutateAsync({ id: 'c1', text: 'Tôi đã gửi bản nháp' });
    expect(sent(0)).toEqual(['/api/v1/contracts/c1/terminate', { reason_code: 'late', explanation: 'Trễ hai tuần' }]);
    expect(sent(1)).toEqual(['/api/v1/contracts/c1/termination-response', { text: 'Tôi đã gửi bản nháp' }]);
  });

  it('create sends copy_from only when asked', async () => {
    const { result } = renderHook(() => useContractMutations(), { wrapper });
    await result.current.create.mutateAsync({ jobId: 'j1', proposalId: 'p1' });
    await result.current.create.mutateAsync({ jobId: 'j1', proposalId: 'p2', copyFrom: { contractId: 'c0', milestoneSeqs: [2, 3] } });
    expect(sent(0)).toEqual(['/api/v1/jobs/j1/contracts', { proposal_id: 'p1' }]);
    expect(sent(1)).toEqual(['/api/v1/jobs/j1/contracts', { proposal_id: 'p2', copy_from: { contract_id: 'c0', milestone_seqs: [2, 3] } }]);
  });

  it('reopen sends the deadline', async () => {
    const { result } = renderHook(() => useJobMutations(), { wrapper });
    await result.current.reopen.mutateAsync({ jobId: 'j1', deadline: '2026-12-01' });
    expect(sent(0)).toEqual(['/api/v1/jobs/j1/reopen', { deadline: '2026-12-01' }]);
  });
});
