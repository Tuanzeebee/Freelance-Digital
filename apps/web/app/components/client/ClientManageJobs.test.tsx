import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import type { Job, JobView } from '../../../lib/jobs';
import ClientManageJobs from './ClientManageJobs';

const m = vi.hoisted(() => ({
  signed: 0,
  items: [] as unknown[],
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  error: null as unknown,
  stats: undefined as unknown,
}));

vi.mock('../../../lib/contracts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/contracts')>()),
  useMyContracts: () => ({
    data: [...Array(m.signed).fill({ contract: { status: 'signed' } }), { contract: { status: 'sent' } }, { contract: { status: 'cancelled' } }],
  }),
}));
vi.mock('../contracts/InProgressView', () => ({
  default: (p: { role: string; onOpen: (id: string) => void }) => (
    <div data-testid="in-progress">
      {p.role}
      <button onClick={() => p.onOpen('k1')}>stub-open-board</button>
    </div>
  ),
}));

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useMyJobs: () => ({
      data: { pages: [{ items: m.items }] },
      isLoading: false,
      error: m.error,
      refetch: vi.fn(),
      fetchNextPage: m.fetchNextPage,
      hasNextPage: m.hasNextPage,
      isFetchingNextPage: false,
    }),
    useMyJobStats: () => ({ data: m.stats }),
  };
});

const job = (over: Partial<Job>): Job => ({
  id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 0, status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
  level: 'beginner', skills: ['Figma'], description: '', deliverables: [], target_audience: '', figma_url: '',
  budget_type: 'range', budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10, deadline: '2030-01-31',
  close_reason: '', published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z',
  updated_at: '2026-10-01T03:00:00Z', ...over,
});
const view = (j: Job, applicants_count = 0): JobView => ({ job: j, attachments: [], applicants_count, access: 'full' });

function renderView() {
  const nav = { post: vi.fn(), close: vi.fn(), ai: vi.fn(), edit: vi.fn(), applicants: vi.fn(), contract: vi.fn(), matching: vi.fn() };
  render(
    <ClientManageJobs lang="VN" theme="light" onNavigateToPostJob={nav.post} onNavigateToCloseJob={nav.close} onNavigateToAISuggest={nav.ai}
      onEditJob={nav.edit} onOpenApplicants={nav.applicants} onOpenContract={nav.contract} onOpenMatching={nav.matching} />,
  );
  return nav;
}

describe('ClientManageJobs AI Matching row (ADR-058)', () => {
  beforeEach(() => {
    m.hasNextPage = false;
    m.error = null;
    m.stats = undefined;
  });
  afterEach(cleanup);
  const withMatch = (j: Job, match?: JobView['match']): JobView => ({ ...view(j), match });

  it('a stored result shows its count and opens the AI Matching page of that job, also when closed', () => {
    const closed = withMatch(job({ id: 'j3', status: 'closed', title: 'Job đã đóng' }), { status: 'ready', count: 7, matched_at: '2026-11-18T07:30:00Z' });
    m.items = [withMatch(job({ id: 'j1' }), { status: 'ready', count: 10, matched_at: '2026-11-20T07:32:00Z' }), closed];
    const nav = renderView();
    fireEvent.click(screen.getByRole('button', { name: /^AI Matching\s*10 freelancer, lưu / }));
    expect(nav.matching).toHaveBeenCalledWith(m.items[0]);
    fireEvent.click(screen.getByRole('button', { name: /^AI Matching\s*7 freelancer, lưu / }));
    expect(nav.matching).toHaveBeenCalledWith(closed);
  });

  it('a running, failed or not yet run open job still links to the page with its state', () => {
    m.items = [
      withMatch(job({ id: 'j1', title: 'A' }), { status: 'pending', count: 0, matched_at: null }),
      withMatch(job({ id: 'j2', title: 'B' }), { status: 'failed', count: 0, matched_at: null }),
      withMatch(job({ id: 'j4', title: 'C' })),
    ];
    const nav = renderView();
    expect(screen.getByRole('button', { name: /^AI Matching\s*Đang tìm freelancer…$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^AI Matching\s*Chưa có kết quả, xem lại$/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^AI Matching\s*Xem freelancer phù hợp$/ }));
    expect(nav.matching).toHaveBeenCalledWith(m.items[2]);
  });

  it('a draft, or a closed job never matched, has no AI Matching button', () => {
    m.items = [withMatch(job({ id: 'j2', status: 'draft', published_at: null })), withMatch(job({ id: 'j5', status: 'closed', title: 'Cũ' }))];
    renderView();
    expect(screen.queryByRole('button', { name: /AI Matching/ })).toBeNull();
  });
});

describe('ClientManageJobs', () => {
  beforeEach(() => {
    m.items = [
      view(job({ id: 'j1', title: 'Thiết kế landing page' }), 3),
      view(job({ id: 'j2', status: 'draft', title: 'Bản nháp logo thương hiệu', published_at: null })),
    ];
    m.hasNextPage = false;
    m.error = null;
    m.stats = { draft: 1, open: 2, closed: 3, new_applicants: 4, pending_invitations: 5, nda_open: 1 };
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
    fireEvent.click(screen.getByRole('tab', { name: /^Nháp/ }));
    expect(screen.queryByText('Thiết kế landing page')).toBeNull();
    expect(screen.getByText('Bản nháp logo thương hiệu')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /hoàn thành/i }));
    expect(screen.getByText('Chưa có job nào hoàn thành')).toBeTruthy();
    expect(screen.queryByText('Bản nháp logo thương hiệu')).toBeNull();
  });

  it('the in-progress tab counts the signed contracts and lists them with their boards', () => {
    m.signed = 2;
    const nav = renderView();
    expect(screen.getByRole('tab', { name: /Đang thực hiện.*2/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Đang thực hiện/ }));
    expect(screen.getByTestId('in-progress').textContent).toContain('client');
    expect(screen.queryByText('Thiết kế landing page')).toBeNull();
    expect(screen.queryByText('Chưa có job nào đang thực hiện')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'stub-open-board' }));
    expect(nav.contract).toHaveBeenCalledWith('k1');
    m.signed = 0;
  });

  it('the AI price button hands the whole job view to the caller', () => {
    const nav = renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Phân tích giá với AI' })[0]);
    expect(nav.ai).toHaveBeenCalledWith(expect.objectContaining({ job: expect.objectContaining({ id: 'j1' }) }));
  });

  it('search filters loaded jobs by title', () => {
    renderView();
    fireEvent.change(screen.getByPlaceholderText('Tìm kiếm job...'), { target: { value: 'logo' } });
    expect(screen.queryByText('Thiết kế landing page')).toBeNull();
    expect(screen.getByText('Bản nháp logo thương hiệu')).toBeTruthy();
  });

  it('search includes skills and category while filters preserve the server counts', () => {
    m.items = [
      view(job({ id: 'a', title: 'Ứng dụng', category: 'programming', skills: ['React'], budget_min_vnd: 8_000_000 })),
      view(job({ id: 'b', title: 'Bộ nhận diện', category: 'design', skills: ['Figma'], deadline: '' })),
    ];
    renderView();
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: ' react ' } });
    expect(screen.getByRole('article', { name: 'Ứng dụng' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Bộ nhận diện' })).toBeNull();
    fireEvent.change(search, { target: { value: 'Thiết kế' } });
    expect(screen.getByRole('article', { name: 'Bộ nhận diện' })).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Danh mục' }), { target: { value: 'programming' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Ngân sách tối thiểu' }), { target: { value: 'mid' } });
    expect(screen.getAllByRole('article')).toHaveLength(1);
    fireEvent.change(screen.getByRole('combobox', { name: 'Hạn chót' }), { target: { value: 'none' } });
    expect(screen.queryByRole('article')).toBeNull();
    expect(screen.getByRole('tab', { name: /^Tất cả/ }).textContent).toContain('6');
  });

  it('sorts loaded jobs by date and deadline without mutating the source or losing edit actions', () => {
    m.items = [
      view(job({ id: 'a', title: 'Job cũ', published_at: '2026-01-01T00:00:00Z', deadline: '2030-01-02' })),
      view(job({ id: 'b', title: 'Job mới', published_at: '2026-02-01T00:00:00Z', deadline: '' })),
    ];
    const nav = renderView();
    expect(screen.getAllByRole('article')[0].getAttribute('aria-label')).toBe('Job mới');
    fireEvent.change(screen.getByRole('combobox', { name: 'Sắp xếp' }), { target: { value: 'oldest' } });
    expect(screen.getAllByRole('article')[0].getAttribute('aria-label')).toBe('Job cũ');
    fireEvent.change(screen.getByRole('combobox', { name: 'Sắp xếp' }), { target: { value: 'deadline' } });
    fireEvent.click(within(screen.getAllByRole('article')[0]).getByRole('button', { name: 'Sửa' }));
    expect(nav.edit).toHaveBeenCalledWith(m.items[0]);
    expect((m.items[0] as JobView).job.id).toBe('a');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng Job mới' }));
    expect(nav.post).toHaveBeenCalledOnce();
  });

  it('the applicants count opens the applicants page of that job', () => {
    const nav = renderView();
    fireEvent.click(screen.getByRole('button', { name: '3 ứng tuyển' }));
    expect(nav.applicants).toHaveBeenCalledWith(m.items[0]);
    expect(screen.queryByRole('dialog')).toBeNull(); // no drawer any more
  });

  it('only nda jobs get a "Ai đã xem / tải" button, and it opens the viewers tab of the applicants page', () => {
    m.items = [view(job({ id: 'j1', visibility: 'nda', title: 'Brief mật' }), 1), view(job({ id: 'j2', title: 'Job công khai' }), 0)];
    const nav = renderView();
    const buttons = screen.getAllByRole('button', { name: 'Ai đã xem / tải' });
    expect(buttons).toHaveLength(1); // the public job has none
    fireEvent.click(buttons[0]);
    expect(nav.applicants).toHaveBeenCalledWith(m.items[0], 'viewers');
  });

  it('trash button hands the JobView to the close screen; next page fetches the next server page', () => {
    m.hasNextPage = true;
    const nav = renderView();
    fireEvent.click(screen.getAllByTitle('Đóng / Xóa Job')[0]);
    expect(nav.close).toHaveBeenCalledWith(m.items[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(m.fetchNextPage).toHaveBeenCalled();
  });

  it('while more pages exist an empty tab says so instead of claiming nothing exists', () => {
    m.hasNextPage = true;
    renderView();
    fireEvent.click(screen.getByRole('tab', { name: /Đã đóng/ }));
    expect(screen.getByText('Chưa thấy job nào trong các trang đã tải')).toBeTruthy();
    expect(screen.queryByText('Không tìm thấy Job nào')).toBeNull();
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeTruthy();
  });

  it('shows 7 jobs a page; another tab goes back to page 1', () => {
    m.items = Array.from({ length: 8 }, (_, i) => view(job({ id: `p${i}`, title: `Job số ${i + 1}`, created_at: `2026-10-${String(20 - i).padStart(2, '0')}T03:00:00Z` })));
    renderView();
    expect(screen.getByText('Job số 7')).toBeTruthy();
    expect(screen.queryByText('Job số 8')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText('Job số 8')).toBeTruthy();
    expect(screen.queryByText('Job số 1')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Nháp/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Tất cả/ }));
    expect(screen.getByText('Job số 1')).toBeTruthy();
  });

  it('no pager on the always-empty In progress / Completed tabs', () => {
    m.hasNextPage = true;
    renderView();
    fireEvent.click(screen.getByRole('tab', { name: /thực hiện/ }));
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /hoàn thành/i }));
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull();
  });

  it('a failed background refetch keeps the loaded list and shows a small error', () => {
    m.error = new Error('boom');
    renderView();
    expect(screen.getByText('Thiết kế landing page')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('the header cards and the tab counts come from the server stats, not the loaded pages', () => {
    renderView();
    const stats = screen.getByRole('region', { name: 'Thống kê job' });
    for (const [label, value] of [['Đang tuyển', '2'], ['Ứng viên mới', '4'], ['Lời mời chờ trả lời', '5'], ['Job NDA đang mở', '1']]) {
      const card = within(stats).getByText(label).closest('div')?.parentElement as HTMLElement;
      expect(within(card).getByText(value)).toBeTruthy();
    }
    expect(screen.getByRole('tab', { name: /^Tất cả/ }).textContent).toContain('6');
    expect(screen.getByRole('tab', { name: /^Đã đóng/ }).textContent).toContain('3');
  });

  it('without stats the tabs show no count and the cards a dash', () => {
    m.stats = undefined;
    renderView();
    expect(screen.getByRole('tab', { name: /^Tất cả/ }).textContent).toBe('Tất cả');
    expect(within(screen.getByRole('region', { name: 'Thống kê job' })).getAllByText('—')).toHaveLength(4);
  });

  it('Sửa is offered on drafts and open jobs, not on closed ones, and hands over the job view', () => {
    m.items = [...m.items, view(job({ id: 'j3', status: 'closed', title: 'Job đã đóng' }))];
    const nav = renderView();
    const edits = screen.getAllByRole('button', { name: 'Sửa' });
    expect(edits).toHaveLength(2);
    fireEvent.click(edits[1]);
    expect(nav.edit).toHaveBeenCalledWith(m.items[1]);
  });

  it('repeated skills do not produce duplicate React keys', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    m.items = [view(job({ skills: ['Figma', 'Figma'] }), 0)];
    renderView();
    expect(screen.getAllByText('Figma')).toHaveLength(1);
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
