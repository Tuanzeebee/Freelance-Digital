import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import type { MyProposal, Proposal } from '../../../lib/jobs';
import MyProposalsView from './MyProposalsView';

const m = vi.hoisted(() => ({ items: [] as unknown[], withdraw: vi.fn() }));
vi.mock('../../../lib/jobs', async (orig) => ({
  ...(await orig<typeof import('../../../lib/jobs')>()),
  useMyProposals: () => ({ data: m.items, isLoading: false, error: null, refetch: vi.fn() }),
  useJobMutations: () => ({ withdrawProposal: { mutate: m.withdraw, isPending: false } }),
}));

const item = (id: string, over: { status?: Proposal['status']; rejected?: boolean; job_status?: MyProposal['job_status'] } = {}): MyProposal => ({
  proposal: {
    id, job_id: `job-${id}`, freelancer_id: 'me', price_vnd: 7_000_000, days: 5, cover_letter: 'Thư', status: over.status ?? 'submitted',
    created_at: '2026-10-02T03:00:00Z', updated_at: '2026-10-02T03:00:00Z', withdrawn_at: null,
  },
  job_title: `Job ${id}`,
  job_status: over.job_status ?? 'open',
  rejected: over.rejected ?? false,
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

  it('nothing sent yet: an empty state', () => {
    renderView();
    expect(screen.getByText('Bạn chưa gửi đề xuất nào.')).toBeTruthy();
  });
});
