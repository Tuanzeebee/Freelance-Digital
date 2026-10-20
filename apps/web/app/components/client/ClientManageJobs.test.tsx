import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import type { Job, JobView, Proposal } from '../../../lib/jobs';
import ClientManageJobs from './ClientManageJobs';

const m = vi.hoisted(() => ({
  items: [] as unknown[],
  proposals: [] as unknown[],
  accessLog: [] as unknown[],
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  error: null as unknown,
  stats: undefined as unknown,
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
    useJobProposals: () => ({ data: m.proposals, isLoading: false, error: null, refetch: vi.fn() }),
    useAccessLog: () => ({ data: { items: m.accessLog }, isLoading: false, error: null, refetch: vi.fn() }),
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

const proposal = (over: Partial<Proposal> = {}): Proposal => ({
  id: 'p1', job_id: 'j1', freelancer_id: 'f1234567-aaaa', price_vnd: 1_500_000, days: 7,
  cover_letter: 'Dòng một\nXem https://example.com/portfolio', status: 'submitted',
  created_at: '2026-10-02T03:00:00Z', updated_at: '2026-10-02T03:00:00Z', withdrawn_at: null, ...over,
});

function renderView() {
  const nav = { post: vi.fn(), close: vi.fn(), ai: vi.fn(), edit: vi.fn() };
  render(
    <ClientManageJobs lang="VN" theme="light" onNavigateToPostJob={nav.post} onNavigateToCloseJob={nav.close} onNavigateToAISuggest={nav.ai}
      onEditJob={nav.edit} />,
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
    m.accessLog = [];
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

  it('applicants button opens a dialog with the proposal as plain text, Escape closes it', () => {
    renderView();
    const trigger = screen.getByRole('button', { name: '3 ứng tuyển' });
    fireEvent.click(trigger); // jsdom, like Safari, does not focus the button on click
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByRole('heading', { name: 'Người ứng tuyển' })).toBeTruthy();
    expect(within(dialog).getAllByRole('article')).toHaveLength(1);
    expect(within(dialog).getByText(/1\.500\.000/)).toBeTruthy();
    expect(within(dialog).getByText('7 ngày')).toBeTruthy();
    expect(within(dialog).getByText(/Xem https:\/\/example\.com\/portfolio/)).toBeTruthy();
    expect(dialog.querySelector('a')).toBeNull();
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('only nda jobs get a "Ai đã xem / tải" button, and it opens the access log dialog', () => {
    m.items = [view(job({ id: 'j1', visibility: 'nda', title: 'Brief mật' }), 1), view(job({ id: 'j2', title: 'Job công khai' }), 0)];
    m.accessLog = [{ id: 'e1', job_id: 'j1', account_id: 'a1b2c3d4-eeee', attachment_id: null, action: 'view_details', at: '2026-10-05T03:04:00Z' }];
    renderView();
    const buttons = screen.getAllByRole('button', { name: 'Ai đã xem / tải' });
    expect(buttons).toHaveLength(1); // the public job has none
    fireEvent.click(buttons[0]);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Ai đã xem / tải' })).toBeTruthy();
    expect(within(dialog).getByText('a1b2c3d4')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(buttons[0]);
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

  it('Escape and Tab still work after focus drops out of the dialog (selecting text)', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: '3 ứng tuyển' }));
    const dialog = screen.getByRole('dialog');
    const closeBtn = within(dialog).getByRole('button', { name: 'Đóng' });
    expect(dialog.getAttribute('tabindex')).toBe('-1');

    // Tab from <body> comes back into the drawer.
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    expect(fireEvent.keyDown(document.body, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from the dialog container wraps to the last control; Tab on the last control wraps to the first.
    dialog.focus();
    expect(fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(closeBtn);
    expect(fireEvent.keyDown(closeBtn, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(closeBtn);

    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('while more pages exist an empty tab says so instead of claiming nothing exists', () => {
    m.hasNextPage = true;
    renderView();
    fireEvent.click(screen.getByRole('tab', { name: /Đã đóng/ }));
    expect(screen.getByText('Chưa thấy job nào trong các trang đã tải')).toBeTruthy();
    expect(screen.queryByText('Không tìm thấy Job nào')).toBeNull();
    expect(screen.getByRole('button', { name: 'Xem thêm' })).toBeTruthy();
  });

  it('no Load more on the always-empty In progress / Completed tabs', () => {
    m.hasNextPage = true;
    renderView();
    fireEvent.click(screen.getByRole('tab', { name: /thực hiện/ }));
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /hoàn thành/i }));
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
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
