import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { Job, JobView, OpenFilter } from '../../../lib/jobs';
import FreelancerJobListView from './FreelancerJobListView';
vi.mock('./FreelancerRecommendations', () => ({ default: () => <section aria-label="Gợi ý cho bạn" /> }));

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
  access: 'full',
  attachments: [],
  job: {
    id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 0, status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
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

  it('has no USDC anywhere and filters loaded jobs by VND budget overlap', () => {
    const mk = (id: string, min: number, max: number): JobView => ({ ...view, job: { ...view.job, id, title: `Job ${id}`, budget_min_vnd: min, budget_max_vnd: max } });
    m.items = [mk('small', 1_000_000, 3_000_000), mk('mid', 10_000_000, 12_000_000), mk('big', 30_000_000, 50_000_000), mk('wide', 2_000_000, 40_000_000)];
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(document.body.textContent).not.toMatch(/USDC/);
    const titles = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles()).toEqual(['Job small', 'Job mid', 'Job big', 'Job wide']);
    const budget = screen.getByRole('option', { name: 'Dưới 5 triệu' }).closest('select') as HTMLSelectElement;
    fireEvent.change(budget, { target: { value: 'low' } });
    expect(titles()).toEqual(['Job small', 'Job wide']);
    fireEvent.change(budget, { target: { value: 'mid' } });
    expect(titles()).toEqual(['Job mid', 'Job wide']);
    fireEvent.change(budget, { target: { value: 'high' } });
    expect(titles()).toEqual(['Job big', 'Job wide']);
  });

  it('sends the chosen skill to the server', () => {
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(last().skills).toBeUndefined();
    const skill = screen.getByRole('option', { name: 'Figma' }).closest('select') as HTMLSelectElement;
    fireEvent.change(skill, { target: { value: 'Figma' } });
    expect(last().skills).toEqual(['Figma']);
  });

  it('debounces and trims the search sent to the API', async () => {
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm kiếm job' }), { target: { value: '  React  ' } });
    expect(last().q).toBeUndefined();
    await waitFor(() => expect(last().q).toBe('React'));
  });

  it('labels the bookmark button "Lưu job"', () => {
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Lưu job' })).toBeTruthy();
  });

  it('keeps bookmarking separate from applying and exposes advanced filters', () => {
    const select = vi.fn();
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={select} />);
    const bookmark = screen.getByRole('button', { name: 'Lưu job' });
    fireEvent.click(bookmark);
    expect(bookmark.getAttribute('aria-pressed')).toBe('true');
    expect(select).not.toHaveBeenCalled();
    const filters = screen.getByRole('button', { name: 'Bộ lọc nâng cao' });
    fireEvent.click(filters);
    expect(filters.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText('Thời gian tối đa (ngày)'), { target: { value: '5' } });
    expect(screen.queryByRole('heading', { name: view.job.title })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại bộ lọc' }));
    expect(screen.getByRole('heading', { name: view.job.title })).toBeTruthy();
  });

  it('sorts loaded jobs without changing the API filters and leaves missing covers empty', () => {
    m.items = [view, { ...view, job: { ...view.job, id: 'j2', title: 'Job ngân sách cao', budget_max_vnd: 9_000_000 } }];
    render(<FreelancerJobListView lang="EN" theme="dark" onSelectJob={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Sort jobs'), { target: { value: 'budget' } });
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['Job ngân sách cao', view.job.title]);
    expect(last().category).toBeUndefined();
    expect(screen.queryByRole('img')).toBeNull();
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
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(m.fetchNextPage).toHaveBeenCalled();
  });

  it('shows 7 jobs a page; the page numbers switch, a new filter goes back to page 1', () => {
    m.items = Array.from({ length: 9 }, (_, i) => ({ ...view, job: { ...view.job, id: `p${i}`, title: `Dự án ${i + 1}`, published_at: `2026-10-${String(20 - i).padStart(2, '0')}T03:00:00Z` } }));
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(screen.getAllByRole('article')).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Dự án 8', 'Dự án 9']);
    fireEvent.change(screen.getByRole('combobox', { name: 'Sắp xếp job' }), { target: { value: 'budget' } });
    expect(screen.getAllByRole('article')).toHaveLength(7);
    expect(screen.getByRole('button', { name: '1' }).getAttribute('aria-current')).toBe('page');
  });

  it('marks a confidential job "Bảo mật (NDA)" and shows its summary instead of a description; a public job has no mark', () => {
    const nda: JobView = {
      ...view,
      access: 'summary',
      job: { ...view.job, id: 'j2', title: 'Job bảo mật', visibility: 'nda', summary: 'Tóm tắt công khai', description: 'Nội dung chỉ dành cho người đã ký', nda_penalty_vnd: 5_000_000, nda_template: 'nda-v1' },
    };
    m.items = [view, nda];
    render(<FreelancerJobListView lang="VN" theme="light" onSelectJob={vi.fn()} />);
    expect(screen.getAllByText('Bảo mật (NDA)')).toHaveLength(1);
    expect(screen.getByText('Tóm tắt công khai')).toBeTruthy();
    expect(screen.queryByText('Nội dung chỉ dành cho người đã ký')).toBeNull();
    expect(screen.getByText('Mô tả')).toBeTruthy(); // the public job keeps its description
    const mark = screen.getByText('Bảo mật (NDA)').closest('div');
    expect(mark?.textContent).toContain('Job bảo mật');
  });
});
