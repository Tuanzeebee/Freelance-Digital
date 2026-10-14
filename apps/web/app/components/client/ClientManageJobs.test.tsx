import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import type { Job, JobView, Proposal } from '../../../lib/jobs';
import ClientManageJobs from './ClientManageJobs';

const m = vi.hoisted(() => ({
  items: [] as unknown[],
  proposals: [] as unknown[],
  hasNextPage: false,
  fetchNextPage: vi.fn(),
}));

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useMyJobs: () => ({
      data: { pages: [{ items: m.items }] },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      fetchNextPage: m.fetchNextPage,
      hasNextPage: m.hasNextPage,
      isFetchingNextPage: false,
    }),
    useJobProposals: () => ({ data: m.proposals, isLoading: false, error: null, refetch: vi.fn() }),
  };
});

const job = (over: Partial<Job>): Job => ({
  id: 'j1', client_id: 'c1', status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
  level: 'beginner', skills: ['Figma'], description: '', deliverables: [], target_audience: '', figma_url: '',
  budget_type: 'range', budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10, deadline: '2030-01-31',
  close_reason: '', published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z',
  updated_at: '2026-10-01T03:00:00Z', ...over,
});
const view = (j: Job, applicants_count = 0): JobView => ({ job: j, attachments: [], applicants_count });

const proposal = (over: Partial<Proposal> = {}): Proposal => ({
  id: 'p1', job_id: 'j1', freelancer_id: 'f1234567-aaaa', price_vnd: 1_500_000, days: 7,
  cover_letter: 'Dòng một\nXem https://example.com/portfolio', status: 'submitted',
  created_at: '2026-10-02T03:00:00Z', updated_at: '2026-10-02T03:00:00Z', withdrawn_at: null, ...over,
});

function renderView() {
  const nav = { post: vi.fn(), close: vi.fn(), ai: vi.fn() };
  render(
    <ClientManageJobs lang="VN" theme="light" onNavigateToPostJob={nav.post} onNavigateToCloseJob={nav.close} onNavigateToAISuggest={nav.ai} />,
  );
  return nav;
}

describe('ClientManageJobs', () => {
  beforeEach(() => {
    m.items = [
      view(job({ id: 'j1', title: 'Thiết kế landing page' }), 3),
      view(job({ id: 'j2', status: 'draft', title: 'Bản nháp logo thương hiệu', published_at: null })),
    ];
    m.proposals = [proposal()];
    m.hasNextPage = false;
  });
  afterEach(cleanup);

  it('all tab lists every job and shows the real applicant count', () => {
    renderView();
    expect(screen.getByText('Thiết kế landing page')).toBeTruthy();
    expect(screen.getByText('Bản nháp logo thương hiệu')).toBeTruthy();
    expect(screen.getByRole('button', { name: '3 ứng tuyển' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '0 ứng tuyển' })).toBeTruthy();
    expect(screen.getAllByText(/1\.000\.000.*–.*2\.000\.000/).length).toBeGreaterThan(0);
  });

  it('draft tab shows only drafts; completed tab shows an empty state', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: /Nháp \(1\)/ }));
    expect(screen.queryByText('Thiết kế landing page')).toBeNull();
    expect(screen.getByText('Bản nháp logo thương hiệu')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /hoàn thành/i }));
    expect(screen.getByText('Chưa có job nào hoàn thành')).toBeTruthy();
    expect(screen.queryByText('Bản nháp logo thương hiệu')).toBeNull();
  });

  it('search filters loaded jobs by title', () => {
    renderView();
    fireEvent.change(screen.getByPlaceholderText('Tìm kiếm job...'), { target: { value: 'logo' } });
    expect(screen.queryByText('Thiết kế landing page')).toBeNull();
    expect(screen.getByText('Bản nháp logo thương hiệu')).toBeTruthy();
  });

  it('applicants button opens a dialog with the proposal as plain text, Escape closes it', () => {
    renderView();
    const trigger = screen.getByRole('button', { name: '3 ứng tuyển' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByRole('heading', { name: 'Người ứng tuyển' })).toBeTruthy();
    expect(within(dialog).getAllByRole('article')).toHaveLength(1);
    expect(within(dialog).getByText(/1\.500\.000/)).toBeTruthy();
    expect(within(dialog).getByText('7 ngày')).toBeTruthy();
    expect(within(dialog).getByText(/Xem https:\/\/example\.com\/portfolio/)).toBeTruthy();
    expect(dialog.querySelector('a')).toBeNull();
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('panel shows an empty state when there are no proposals', () => {
    m.proposals = [];
    renderView();
    fireEvent.click(screen.getByRole('button', { name: '3 ứng tuyển' }));
    expect(screen.getByText('Chưa có ai ứng tuyển')).toBeTruthy();
  });

  it('trash button hands the JobView to the close screen; load more fetches the next page', () => {
    m.hasNextPage = true;
    const nav = renderView();
    fireEvent.click(screen.getAllByTitle('Đóng / Xóa Job')[0]);
    expect(nav.close).toHaveBeenCalledWith(m.items[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm' }));
    expect(m.fetchNextPage).toHaveBeenCalled();
  });
});
