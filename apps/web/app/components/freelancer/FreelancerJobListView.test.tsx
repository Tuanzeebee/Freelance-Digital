import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { Job, JobView, OpenFilter } from '../../../lib/jobs';
import FreelancerJobListView from './FreelancerJobListView';

const m = vi.hoisted(() => ({
  calls: [] as unknown[],
  items: [] as unknown[],
  error: null as unknown,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
}));

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useOpenJobs: (f: OpenFilter) => {
      m.calls.push(f);
      return {
        data: m.error && m.items.length === 0 ? undefined : { pages: [{ items: m.items }] },
        isLoading: false,
        error: m.error,
        refetch: vi.fn(),
        fetchNextPage: m.fetchNextPage,
        hasNextPage: m.hasNextPage,
        isFetchingNextPage: false,
      };
    },
  };
});

const view: JobView = {
  applicants_count: 2,
  attachments: [],
  job: {
    id: 'j1', client_id: 'c1', status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
    level: 'beginner', skills: ['Figma'], description: 'Mô tả', deliverables: [], target_audience: '', figma_url: '',
    budget_type: 'range', budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10, deadline: '2030-01-31',
    close_reason: '', published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z',
    updated_at: '2026-10-01T03:00:00Z',
  } as Job,
};

const last = () => m.calls[m.calls.length - 1] as OpenFilter;

describe('FreelancerJobListView', () => {
  beforeEach(() => {
    m.calls = [];
    m.items = [view];
    m.error = null;
    m.hasNextPage = false;
    m.fetchNextPage.mockReset();
  });
  afterEach(cleanup);

  it('shows real jobs with the VND budget and opens the apply screen with the whole JobView', () => {
    const onSelectJob = vi.fn();
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={onSelectJob} />);
    expect(screen.getByText('Thiết kế landing page')).toBeTruthy();
    expect(screen.getByText(/1\.000\.000\s₫ – 2\.000\.000\s₫/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ứng tuyển ngay' }));
    expect(onSelectJob).toHaveBeenCalledWith(view);
  });

  it('has Programming and Blockchain tabs that filter by the taxonomy category', () => {
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(last().category).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Blockchain' }));
    expect(last().category).toBe('blockchain');
    fireEvent.click(screen.getByRole('button', { name: 'Lập trình & CNTT' }));
    expect(last().category).toBe('programming');
    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }));
    expect(last().category).toBeUndefined();
  });

  it('shows the empty state, the error with retry, and load-more', () => {
    m.items = [];
    const { rerender } = render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(screen.getByText('Không tìm thấy công việc nào phù hợp.')).toBeTruthy();

    m.error = new Error('Mất kết nối');
    m.items = [];
    rerender(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toContain('Mất kết nối');

    m.error = null;
    m.items = [view];
    m.hasNextPage = true;
    rerender(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm' }));
    expect(m.fetchNextPage).toHaveBeenCalled();
  });
});
