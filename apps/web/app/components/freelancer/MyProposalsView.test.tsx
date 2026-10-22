import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { JobRevision, MyProposal, Proposal } from '../../../lib/jobs';
import MyProposalsView from './MyProposalsView';

const m = vi.hoisted(() => ({
  items: [] as unknown[],
  withdraw: vi.fn(),
  reconfirm: vi.fn(),
  refetchProposals: vi.fn(),
  refetchRevisions: vi.fn(),
  revisions: [] as unknown[],
  revisionJobs: [] as string[],
}));
vi.mock('../../../lib/jobs', async (orig) => ({
  ...(await orig<typeof import('../../../lib/jobs')>()),
  useMyProposals: () => ({ data: m.items, isLoading: false, error: null, refetch: m.refetchProposals }),
  useJobRevisions: (jobId: string) => {
    m.revisionJobs.push(jobId);
    return { data: m.revisions, error: null, refetch: m.refetchRevisions };
  },
  useJobMutations: () => ({ withdrawProposal: { mutate: m.withdraw, isPending: false }, reconfirmProposal: { mutateAsync: m.reconfirm, isPending: false } }),
}));

const item = (
  id: string,
  over: {
    status?: Proposal['status']; rejected?: boolean; job_status?: MyProposal['job_status']; reconfirm_revision?: number | null;
    ended_by_termination?: boolean;
  } = {},
): MyProposal => ({
  proposal: {
    id, job_id: `job-${id}`, freelancer_id: 'me', price_vnd: 7_000_000, days: 5, cover_letter: 'Thư', status: over.status ?? 'submitted',
    reconfirm_revision: over.reconfirm_revision ?? null, reconfirmed_at: null,
    created_at: '2026-10-02T03:00:00Z', updated_at: '2026-10-02T03:00:00Z', withdrawn_at: null,
  },
  job_title: `Job ${id}`,
  job_status: over.job_status ?? 'open',
  rejected: over.rejected ?? false,
  ended_by_termination: over.ended_by_termination ?? false,
});

function renderView() {
  const onOpenJob = vi.fn();
  render(<MyProposalsView lang="VN" onOpenJob={onOpenJob} />);
  return onOpenJob;
}
const titles = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('MyProposalsView', () => {
  beforeEach(() => {
    m.items = [];
    m.withdraw.mockReset();
    m.reconfirm.mockReset().mockResolvedValue({});
    m.refetchProposals.mockReset();
    m.refetchRevisions.mockReset();
    m.revisions = [];
    m.revisionJobs = [];
  });
  afterEach(cleanup);

  it('pending, rejected and withdrawn proposals each sit under their own tab, with counts', () => {
    m.items = [item('1'), item('2', { rejected: true }), item('3', { status: 'withdrawn' })];
    renderView();
    expect(titles()).toEqual(['Job 1']);
    expect(screen.getByRole('tab', { name: /^Bị loại/ }).textContent).toContain('1');
    fireEvent.click(screen.getByRole('tab', { name: /^Bị loại/ }));
    expect(titles()).toEqual(['Job 2']);
    expect(screen.getByText('Không được chọn')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rút đề xuất' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Đã rút/ }));
    expect(titles()).toEqual(['Job 3']);
  });

  it('a proposal that ended with a terminated contract is not shown as withdrawn by the freelancer', () => {
    m.items = [item('1', { status: 'withdrawn' }), item('2', { status: 'withdrawn', ended_by_termination: true, job_status: 'closed', rejected: true })];
    renderView();
    expect(screen.getByRole('tab', { name: /^Đã rút/ }).textContent).toContain('1');
    fireEvent.click(screen.getByRole('tab', { name: /^Hợp đồng đã chấm dứt/ }));
    expect(titles()).toEqual(['Job 2']);
    expect(screen.queryByText('Đã rút đề xuất')).toBeNull();
    expect(screen.queryByText('Không được chọn')).toBeNull();
    expect(screen.getAllByText('Hợp đồng đã chấm dứt').length).toBeGreaterThan(1);
    expect(screen.queryByRole('button', { name: 'Rút đề xuất' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Đã rút/ }));
    expect(titles()).toEqual(['Job 1']);
    expect(screen.getByText('Đã rút đề xuất')).toBeTruthy();
  });

  it('a card shows the price, the days and when it was sent', () => {
    m.items = [item('1')];
    renderView();
    expect(screen.getByText(/7\.000\.000/)).toBeTruthy();
    expect(screen.getByText('5 ngày')).toBeTruthy();
  });

  it('Rút đề xuất asks first, then withdraws', () => {
    m.items = [item('1')];
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Rút đề xuất' }));
    expect(m.withdraw).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rút' }));
    expect(m.withdraw).toHaveBeenCalledWith('1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Xem job opens the job; a closed job has neither Xem job nor Rút', () => {
    m.items = [item('1'), item('2', { job_status: 'closed' })];
    const onOpenJob = renderView();
    expect(screen.getAllByRole('button', { name: 'Xem job' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Rút đề xuất' })).toHaveLength(1);
    expect(screen.getByText('Job đã đóng')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem job' }));
    expect(onOpenJob).toHaveBeenCalledWith('job-1');
  });

  // spec 2026-10-20-dot1 D13
  describe('reconfirm after the client edited the job', () => {
    const rev = (revision: number, changed: JobRevision['changed'], at: string): JobRevision => ({ revision, changed, important: true, created_at: at });
    beforeEach(() => {
      m.items = [item('1', { reconfirm_revision: 2 }), item('2')];
      m.revisions = [
        rev(2, { budget_max_vnd: [10_000_000, 8_000_000] }, '2026-10-05T00:00:00Z'),
        rev(1, { title: ['Logo', 'Logo mới'] }, '2026-10-01T00:00:00Z'), // before the proposal was sent
      ];
    });
    const keep = () => fireEvent.click(screen.getByRole('button', { name: 'Vẫn giữ đề xuất' }));
    const dialog = () => screen.getByRole('dialog');

    it('opens on "Cần xác nhận lại" with what changed since the proposal was sent', () => {
      renderView();
      expect(screen.getByRole('tab', { name: /^Cần xác nhận lại/ }).getAttribute('aria-selected')).toBe('true');
      expect(titles()).toEqual(['Job 1']);
      expect(screen.getByText('Job đã đổi sau khi bạn nộp')).toBeTruthy();
      expect(screen.getByText(/^ngân sách: 10\.000\.000\s₫ → 8\.000\.000\s₫$/)).toBeTruthy();
      expect(screen.queryByText(/tiêu đề/)).toBeNull();
      expect(m.revisionJobs).toContain('job-1');
      expect(screen.getByRole('button', { name: 'Rút đề xuất' })).toBeTruthy();
      fireEvent.click(screen.getByRole('tab', { name: /^Đang chờ/ }));
      expect(titles()).toEqual(['Job 2']);
    });

    it('Vẫn giữ đề xuất: price and days filled in, sent with the flagged revision', async () => {
      renderView();
      keep();
      const price = within(dialog()).getByLabelText('Giá đề xuất (VND)') as HTMLInputElement;
      const days = within(dialog()).getByLabelText('Số ngày') as HTMLInputElement;
      expect(price.value).toBe('7.000.000');
      expect(days.value).toBe('5');
      fireEvent.change(days, { target: { value: '6' } });
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Gửi xác nhận' }));
      await waitFor(() => expect(m.reconfirm).toHaveBeenCalledWith({ proposalId: '1', revision: 2, price_vnd: 7_000_000, days: 6 }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('checks price and days like the apply form', () => {
      renderView();
      keep();
      fireEvent.change(within(dialog()).getByLabelText('Số ngày'), { target: { value: '0' } });
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Gửi xác nhận' }));
      expect(within(dialog()).getByRole('alert').textContent).toBe('Thời gian hoàn thành phải từ 1 đến 365 ngày.');
      expect(m.reconfirm).not.toHaveBeenCalled();
    });

    it('JOB_CHANGED: reloads the proposal and the changes, and says the job changed again', async () => {
      m.reconfirm.mockRejectedValue(new ApiError(409, 'JOB_CHANGED', 'job changed'));
      renderView();
      keep();
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Gửi xác nhận' }));
      expect(await screen.findByText('Client vừa sửa job thêm lần nữa, hãy xem lại thay đổi')).toBeTruthy();
      expect(m.refetchProposals).toHaveBeenCalled();
      expect(m.refetchRevisions).toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('nothing sent yet: an empty state', () => {
    renderView();
    expect(screen.getByText('Bạn chưa gửi đề xuất nào.')).toBeTruthy();
  });
});
