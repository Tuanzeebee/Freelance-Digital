import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { Job, JobView } from '@/lib/jobs';
import PublicJobDetail, { applyHref } from './PublicJobDetail';

const m = vi.hoisted(() => ({ view: null as unknown, session: null as unknown, signIn: vi.fn() }));
vi.mock('@/lib/jobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/jobs')>()),
  useJob: () => ({ data: m.view, isLoading: false, error: null, refetch: vi.fn() }),
}));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  useSession: () => m.session,
}));
vi.mock('@/lib/signIn', () => ({ requestSignIn: m.signIn }));

const job = (over: Partial<Job> = {}): JobView => ({
  applicants_count: 3,
  access: 'full',
  attachments: [],
  job: {
    id: 'j1', visibility: 'public', summary: '', status: 'open', title: 'Thiết kế landing page', category: 'design',
    level: 'beginner', skills: ['Figma'], description: 'Mô tả đầy đủ', deliverables: ['File Figma'], target_audience: '',
    budget_type: 'range', budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10, deadline: '',
    published_at: '2026-10-01T03:00:00Z', ...over,
  } as Job,
});

afterEach(() => { cleanup(); m.session = null; m.signIn.mockClear(); });

describe('PublicJobDetail', () => {
  it('PublicJobDetail_Guest_ShowsJobAndAsksToSignInToApply', () => {
    m.view = job();
    render(<PublicJobDetail lang="VN" jobId="j1" onBack={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Thiết kế landing page' })).toBeTruthy();
    expect(screen.getByText('Mô tả đầy đủ')).toBeTruthy();
    expect(screen.getByText('File Figma')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập để ứng tuyển' }));
    expect(m.signIn).toHaveBeenCalledOnce();
  });

  it('PublicJobDetail_SignedIn_LinksToWorkspaceApply', () => {
    m.view = job();
    m.session = { accountId: 'a1', roles: ['FREELANCER'] };
    render(<PublicJobDetail lang="VN" jobId="j1" onBack={vi.fn()} />);
    expect(screen.getByRole('link', { name: 'Ứng tuyển' }).getAttribute('href')).toBe(applyHref('j1'));
    expect(applyHref('j1')).toContain('tab=apply-job');
  });

  it('PublicJobDetail_NdaSummary_HidesBriefAndExplainsWhy', () => {
    m.view = { ...job({ visibility: 'nda', summary: 'Tóm tắt công khai', description: '', deliverables: [] }), access: 'summary' };
    render(<PublicJobDetail lang="VN" jobId="j1" onBack={vi.fn()} />);
    expect(screen.getByText('Tóm tắt công khai')).toBeTruthy();
    expect(screen.getByText(/ký NDA/)).toBeTruthy();
  });

  it('PublicJobDetail_ClosedJob_OffersNoApply', () => {
    m.view = job({ status: 'closed' });
    render(<PublicJobDetail lang="VN" jobId="j1" onBack={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Đăng nhập để ứng tuyển' })).toBeNull();
    expect(screen.getByText(/đã đóng/)).toBeTruthy();
  });
});
