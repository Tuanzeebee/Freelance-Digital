import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import type { Job, MatchedFreelancer } from '../../../lib/jobs';
import ClientAIMatchingView from './ClientAIMatchingView';

const m = vi.hoisted(() => ({ match: vi.fn(), api: vi.fn() }));

vi.mock('../../../lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/api')>()), api: m.api }));
vi.mock('../../../lib/jobs', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/jobs')>()), matchFreelancers: m.match }));

const job = {
  id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 0, status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
  level: 'beginner', skills: ['Figma'], description: 'Landing page cho app', deliverables: [], target_audience: '', figma_url: '',
  budget_type: 'range', budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10, deadline: '2030-01-31',
  close_reason: '', published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z',
  updated_at: '2026-10-01T03:00:00Z',
} as Job;

const fl = (over: Partial<MatchedFreelancer>): MatchedFreelancer => ({
  id: 'f1', username: 'minh', display_name: 'Nguyễn Minh', avatar_url: '', title: 'UI/UX Designer', skills: ['Figma', 'Sketch'],
  rating: 4.8, final_score: 0.92, ...over,
});

function renderView(j: Job | null = job) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ClientAIMatchingView lang="VN" theme="light" job={j ?? undefined} onEditJob={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('ClientAIMatchingView', () => {
  beforeEach(() => {
    m.match.mockReset();
    m.api.mockReset();
  });
  afterEach(cleanup);

  it('shows one card per match with the name and the score as a percentage', async () => {
    m.match.mockResolvedValue({ retrieval_method: 'bm25', matches: [fl({}), fl({ id: 'f2', username: 'lan', display_name: 'Trần Lan', final_score: 0.5 })] });
    renderView();
    expect(await screen.findByText('Nguyễn Minh')).toBeTruthy();
    expect(screen.getByText('Trần Lan')).toBeTruthy();
    expect(screen.getByText(/92%/)).toBeTruthy();
    expect(screen.getByText(/50%/)).toBeTruthy();
    expect(m.match).toHaveBeenCalledWith(job, 10);
  });

  it('shows no invented figures on the cards', async () => {
    m.match.mockResolvedValue({ retrieval_method: 'bm25', matches: [fl({})] });
    renderView();
    await screen.findByText('Nguyễn Minh');
    expect(document.body.textContent).not.toMatch(/USDC|128|\$\d/);
  });

  it('shows the empty state when nobody matches', async () => {
    m.match.mockResolvedValue({ retrieval_method: 'bm25', matches: [] });
    renderView();
    expect(await screen.findByText(/Chưa có freelancer phù hợp/)).toBeTruthy();
  });

  it('shows an unavailable message with a retry button when ai-service answers 503', async () => {
    m.match.mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'upstream down'));
    m.match.mockResolvedValueOnce({ retrieval_method: 'bm25', matches: [fl({})] });
    renderView();
    expect(await screen.findByText(/AI Matching tạm thời không khả dụng/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Nguyễn Minh')).toBeTruthy();
  });

  it('shows the generic api message for any other error', async () => {
    m.match.mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'slow down'));
    renderView();
    expect(await screen.findByText(/vượt giới hạn thao tác/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });

  it('does not match anything without a job', () => {
    renderView(null);
    expect(m.match).not.toHaveBeenCalled();
    expect(screen.queryByText('Nguyễn Minh')).toBeNull();
  });

  it('opens the real public profile and leaves out what the profile does not have', async () => {
    m.match.mockResolvedValue({ retrieval_method: 'bm25', matches: [fl({})] });
    m.api.mockResolvedValue({ username: 'minh', display_name: 'Nguyễn Minh', headline: 'UI/UX Designer', bio: 'Mười năm làm giao diện', kyc_verified: false, skills: [{ name: 'Figma' }] });
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem hồ sơ' }));
    expect(await screen.findByText('Mười năm làm giao diện')).toBeTruthy();
    expect(m.api).toHaveBeenCalledWith('/profiles/minh');
    expect(document.body.textContent).not.toMatch(/Nguyễn Minh Anh|minhanh|0x71C8|USDC/);
    // no trust signal or invite flow the data does not back
    expect(document.querySelector('h1 svg')).toBeNull();
    expect(screen.queryByRole('button', { name: /Mời|Invite|Hire/i })).toBeNull();
  });

  it('shows the verified tick and the real rating only when the public profile has them', async () => {
    m.match.mockResolvedValue({ retrieval_method: 'bm25', matches: [fl({ rating: 0 })] });
    m.api.mockResolvedValue({ username: 'minh', display_name: 'Nguyễn Minh', bio: 'Mười năm làm giao diện', kyc_verified: true, rating_avg: '4.80', rating_count: 12, skills: [] });
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem hồ sơ' }));
    await screen.findByText('Mười năm làm giao diện');
    expect(document.querySelector('h1 svg')).toBeTruthy();
    expect(screen.getByText(/4\.80 \(12\)/)).toBeTruthy();
  });

  it('falls back to the username and hides the profile button for an entry without one', async () => {
    m.match.mockResolvedValue({ retrieval_method: 'bm25', matches: [fl({ id: 'f3', username: 'ghost', display_name: '' }), fl({ id: 'f4', username: '', display_name: '' })] });
    renderView();
    expect(await screen.findByText('ghost')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Xem hồ sơ' })).toHaveLength(1);
  });

  it('keeps the list and shows an error toast when the profile cannot load', async () => {
    m.match.mockResolvedValue({ retrieval_method: 'bm25', matches: [fl({})] });
    m.api.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'missing'));
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem hồ sơ' }));
    await waitFor(() => expect(screen.getByText(/Không tìm thấy dữ liệu/)).toBeTruthy());
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Nguyễn Minh')).toBeTruthy();
  });
});
