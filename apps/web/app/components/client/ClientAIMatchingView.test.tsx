import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import type { Invitation, Job, JobMatches, MatchedFreelancer } from '../../../lib/jobs';
import ClientAIMatchingView from './ClientAIMatchingView';

const m = vi.hoisted(() => ({ match: vi.fn(), refresh: vi.fn(), api: vi.fn(), profile: vi.fn(), invitations: [] as unknown[], mine: [] as unknown[] }));

vi.mock('../../../lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/api')>()), api: m.api }));
const chat = vi.hoisted(() => vi.fn());
vi.mock('../workspace/chat/useOpenChatAbout', () => ({ useOpenChatAbout: () => ({ open: chat, opening: false, failed: false, hidden: false }) }));
vi.mock('./InviteDialog', () => ({
  default: (p: { freelancerIds: string[]; onClose: () => void }) => (
    <div role="dialog">
      invite:{p.freelancerIds.join(',')}
      <button onClick={p.onClose}>stub-close</button>
    </div>
  ),
}));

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

/** The stored result GET /jobs/j1/matches returns (ADR-058); m.match resolves to one per test. */
const ready = (matches: MatchedFreelancer[], over: Partial<JobMatches> = {}): JobMatches => ({
  status: 'ready', stale: false, retrieval_method: 'bm25', matches, requested_at: new Date().toISOString(),
  matched_at: new Date().toISOString(), ...over,
});

/** Routes the page's api calls: invitations, the stored matches, refresh, the open-job picker, else the profile. */
function routeApi(path: string, opts?: { method?: string }) {
  if (path === '/jobs/j1/invitations') return Promise.resolve({ items: m.invitations });
  if (path === '/jobs/j1/matches') return m.match(path);
  if (path === '/jobs/j1/matches/refresh' && opts?.method === 'POST') return m.refresh(path);
  if (path.startsWith('/me/jobs')) return Promise.resolve({ items: m.mine });
  return m.profile(path);
}

function renderView(j: Job | null = job, onBack = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ClientAIMatchingView lang="VN" theme="light" job={j ?? undefined} onEditJob={vi.fn()} onBack={onBack} />
    </QueryClientProvider>,
  );
  return onBack;
}

describe('ClientAIMatchingView', () => {
  beforeEach(() => {
    m.match.mockReset();
    m.refresh.mockReset();
    m.api.mockReset();
    m.profile.mockReset();
    m.invitations = [];
    m.mine = [];
    m.api.mockImplementation(routeApi);
  });
  afterEach(cleanup);

  it('shows one card per match with the name and the score as a percentage', async () => {
    m.match.mockResolvedValue(ready([fl({}), fl({ id: 'f2', username: 'lan', display_name: 'Trần Lan', final_score: 0.5 })]));
    renderView();
    expect(await screen.findByText('Nguyễn Minh')).toBeTruthy();
    expect(screen.getByText('Trần Lan')).toBeTruthy();
    expect(screen.getByText(/92%/)).toBeTruthy();
    expect(screen.getByText(/50%/)).toBeTruthy();
    expect(m.match).toHaveBeenCalledWith('/jobs/j1/matches');
  });

  it('shows no invented figures on the cards', async () => {
    m.match.mockResolvedValue(ready([fl({})]));
    renderView();
    await screen.findByText('Nguyễn Minh');
    expect(document.body.textContent).not.toMatch(/USDC|128|\$\d/);
  });

  it('shows the empty state when nobody matches', async () => {
    m.match.mockResolvedValue(ready([]));
    renderView();
    expect(await screen.findByText(/Chưa có freelancer phù hợp/)).toBeTruthy();
  });

  it('shows an unavailable message with a retry button when ai-service answers 503', async () => {
    m.match.mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'upstream down'));
    m.match.mockResolvedValueOnce(ready([fl({})]));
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

  it('the message button opens a chat with that freelancer about this job, falling back to a plain chat', async () => {
    chat.mockReset();
    m.match.mockResolvedValue(ready([fl({})]));
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Nhắn tin cho Nguyễn Minh' }));
    expect(chat).toHaveBeenCalledWith({ kind: 'job', id: 'j1' }, { peer: 'f1', fallbackPeer: 'f1' });
    expect(screen.queryByRole('button', { name: /yêu thích/i })).toBeNull();
  });

  it('does not match anything without a job', () => {
    renderView(null);
    expect(m.match).not.toHaveBeenCalled();
    expect(screen.queryByText('Nguyễn Minh')).toBeNull();
  });

  it('opens the real public profile and leaves out what the profile does not have', async () => {
    m.match.mockResolvedValue(ready([fl({})]));
    m.profile.mockResolvedValue({ username: 'minh', display_name: 'Nguyễn Minh', headline: 'UI/UX Designer', bio: 'Mười năm làm giao diện', kyc_verified: false, skills: [{ name: 'Figma' }] });
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem hồ sơ' }));
    expect(await screen.findByText('Mười năm làm giao diện')).toBeTruthy();
    expect(m.api).toHaveBeenCalledWith('/profiles/minh');
    expect(document.body.textContent).not.toMatch(/Nguyễn Minh Anh|minhanh|0x71C8|USDC/);
    // no trust signal or invite flow the data does not back: the profile offers no invite; the only one is the
    // page's own bar, backed by job-service invitations (spec 2026-10-20-dot1 D11)
    expect(document.querySelector('h1 svg')).toBeNull();
    expect(screen.queryAllByRole('button', { name: /Mời|Invite|Hire/i }).map((b) => b.textContent)).toEqual(['Mời 0 người ứng tuyển']);
  });

  it('shows the verified tick and the real rating only when the public profile has them', async () => {
    m.match.mockResolvedValue(ready([fl({ rating: 0 })]));
    m.profile.mockResolvedValue({ username: 'minh', display_name: 'Nguyễn Minh', bio: 'Mười năm làm giao diện', kyc_verified: true, rating_avg: '4.80', rating_count: 12, skills: [] });
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem hồ sơ' }));
    await screen.findByText('Mười năm làm giao diện');
    expect(document.querySelector('h1 svg')).toBeTruthy();
    expect(screen.getByText(/4\.80 \(12\)/)).toBeTruthy();
  });

  it('falls back to the username and hides the profile button for an entry without one', async () => {
    m.match.mockResolvedValue(ready([fl({ id: 'f3', username: 'ghost', display_name: '' }), fl({ id: 'f4', username: '', display_name: '' })]));
    renderView();
    expect(await screen.findByText('ghost')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Xem hồ sơ' })).toHaveLength(1);
  });

  it('keeps the list and shows an error toast when the profile cannot load', async () => {
    m.match.mockResolvedValue(ready([fl({})]));
    m.profile.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'missing'));
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem hồ sơ' }));
    await waitFor(() => expect(screen.getByText(/Không tìm thấy dữ liệu/)).toBeTruthy());
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Nguyễn Minh')).toBeTruthy();
  });
});

describe('ClientAIMatchingView invitations (spec 2026-10-20-dot1 D11)', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => fl({ id: `f${i + 1}`, username: `u${i + 1}`, display_name: `Người ${i + 1}` }));
  beforeEach(() => {
    m.match.mockReset();
    m.refresh.mockReset();
    m.api.mockReset();
    m.profile.mockReset();
    m.invitations = [];
    m.mine = [];
    m.profile.mockResolvedValue({});
    m.api.mockImplementation(routeApi);
  });
  afterEach(cleanup);

  it('picking two cards offers "Mời 2 người ứng tuyển", which opens the invite dialog with both', async () => {
    m.match.mockResolvedValue(ready(many(3)));
    renderView();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn Người 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Người 3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mời 2 người ứng tuyển' }));
    expect(screen.getByRole('dialog').textContent).toContain('invite:f1,f3');
  });

  it('an invited freelancer carries "Đã mời" and cannot be picked', async () => {
    m.invitations = [{ id: 'i1', job_id: 'j1', freelancer_id: 'f2', message: '', status: 'invited', created_at: '', updated_at: '' }] satisfies Invitation[];
    m.match.mockResolvedValue(ready(many(2)));
    renderView();
    const box = (await screen.findByRole('checkbox', { name: 'Chọn Người 2' })) as HTMLInputElement;
    await waitFor(() => expect(box.disabled).toBe(true));
    expect(screen.getByText('Đã mời')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'Chọn Người 1' }) as HTMLInputElement).disabled).toBe(false);
  });

  it('a job that is not open cannot invite yet', async () => {
    m.match.mockResolvedValue(ready(many(2)));
    renderView({ ...job, status: 'draft' });
    await screen.findByText('Người 1');
    expect((screen.getByRole('button', { name: /^Mời \d+ người ứng tuyển$/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Đăng job trước khi mời')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'Chọn Người 1' }) as HTMLInputElement).disabled).toBe(true);
  });

  it('a closed job says it is closed, not "publish first"', async () => {
    m.match.mockResolvedValue(ready(many(2)));
    renderView({ ...job, status: 'closed' });
    await screen.findByText('Người 1');
    expect(screen.getByText('Job đã đóng, không mời thêm được')).toBeTruthy();
    expect(screen.queryByText('Đăng job trước khi mời')).toBeNull();
  });

  it('at most 20 can be picked at once', async () => {
    m.match.mockResolvedValue(ready(many(21)));
    renderView();
    await screen.findByText('Người 21');
    for (let i = 1; i <= 20; i++) fireEvent.click(screen.getByRole('checkbox', { name: `Chọn Người ${i}` }));
    const last = screen.getByRole('checkbox', { name: 'Chọn Người 21' }) as HTMLInputElement;
    expect(last.disabled).toBe(true);
    fireEvent.click(last);
    expect(screen.getByRole('button', { name: 'Mời 20 người ứng tuyển' })).toBeTruthy();
  });
});

describe('ClientAIMatchingView stored results (ADR-058)', () => {
  beforeEach(() => {
    m.match.mockReset();
    m.refresh.mockReset();
    m.api.mockReset();
    m.profile.mockReset();
    m.invitations = [];
    m.mine = [];
    m.api.mockImplementation(routeApi);
  });
  afterEach(cleanup);

  it('a ready result shows the saved list and when it was saved', async () => {
    m.match.mockResolvedValue(ready([fl({})]));
    renderView();
    expect(await screen.findByText('Nguyễn Minh')).toBeTruthy();
    expect(screen.getByText(/Kết quả lưu lúc .+, khớp với bản job hiện tại/)).toBeTruthy();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it('after an edit it keeps the old list and says it is updating', async () => {
    m.match.mockResolvedValue(ready([fl({})], { status: 'pending', stale: true }));
    renderView();
    expect(await screen.findByText('Nguyễn Minh')).toBeTruthy();
    expect(screen.getByText('Đang cập nhật theo bản job mới')).toBeTruthy();
    expect(screen.queryByText(/khớp với bản job hiện tại/)).toBeNull();
  });

  it('a job with no stored result asks for one run, once', async () => {
    m.match.mockResolvedValue(ready([], { status: 'none', requested_at: null, matched_at: null }));
    m.refresh.mockResolvedValue(ready([], { status: 'pending', matched_at: null }));
    renderView();
    await waitFor(() => expect(m.refresh).toHaveBeenCalledTimes(1));
    expect(await screen.findAllByText('Đang tìm freelancer phù hợp…')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it('a draft job with no stored result does not ask for a run', async () => {
    m.match.mockResolvedValue(ready([], { status: 'none', requested_at: null, matched_at: null }));
    renderView({ ...job, status: 'draft' });
    await waitFor(() => expect(m.match).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it('a job that is not open and has no stored result says matching runs for open jobs, not searching', async () => {
    m.match.mockResolvedValue(ready([], { status: 'none', requested_at: null, matched_at: null }));
    renderView({ ...job, status: 'closed' });
    expect(await screen.findByText('AI Matching chỉ chạy cho job đang mở.')).toBeTruthy();
    expect(screen.queryByText('Đang tìm freelancer phù hợp…')).toBeNull();
  });

  it('a failed run offers Thử lại, which runs it again', async () => {
    m.match.mockResolvedValue(ready([], { status: 'failed' }));
    m.refresh.mockResolvedValue(ready([], { status: 'pending' }));
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(m.refresh).toHaveBeenCalledTimes(1));
  });

  it('a run pending for over a minute is shown as failed', async () => {
    m.match.mockResolvedValue(ready([], { status: 'pending', requested_at: new Date(Date.now() - 61_000).toISOString(), matched_at: null }));
    renderView();
    expect(await screen.findByText(/Lần chạy AI Matching gần nhất chưa xong/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });

  it('a ready result offers no way to run again, so it cannot be spammed (owner 20/11)', async () => {
    m.match.mockResolvedValue(ready([fl({})]));
    renderView();
    await screen.findByText('Nguyễn Minh');
    expect(screen.queryByRole('button', { name: /Chạy lại|Thử lại/ })).toBeNull();
  });

  it('Quay lại Quản lý job goes back', async () => {
    m.match.mockResolvedValue(ready([fl({})]));
    const onBack = renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Quay lại Quản lý job' }));
    expect(onBack).toHaveBeenCalled();
  });
});
