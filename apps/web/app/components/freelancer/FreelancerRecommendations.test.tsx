import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Job, JobView, OpenFilter } from '../../../lib/jobs';
import FreelancerRecommendations from './FreelancerRecommendations';

const m = vi.hoisted(() => ({
  api: vi.fn(),
  calls: [] as { f: OpenFilter; enabled?: boolean }[],
  items: [] as unknown[],
}));

// useMyProfile only loads for a signed-in account.
vi.mock('../../../lib/session', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/session')>()), useSession: () => ({ accountId: 'self' }) }));
vi.mock('../../../lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/api')>()), api: m.api }));
vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useOpenJobs: (f: OpenFilter, opts?: { enabled?: boolean }) => {
      m.calls.push({ f, enabled: opts?.enabled });
      return {
        data: opts?.enabled === false ? undefined : { pages: [{ items: m.items }] },
        isLoading: false,
        error: null,
        refetch: vi.fn(),
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetchingNextPage: false,
      };
    },
  };
});

const view: JobView = {
  applicants_count: 0,
  access: 'full',
  attachments: [],
  job: {
    id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 0, status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
    level: 'beginner', skills: ['Figma', 'Illustrator'], description: '', deliverables: [], target_audience: '', figma_url: '',
    budget_type: 'range', budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10, deadline: '2030-01-31',
    close_reason: '', published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z',
    updated_at: '2026-10-01T03:00:00Z',
  } as Job,
};

function renderView(onSelectJob = vi.fn(), compact = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <FreelancerRecommendations lang="VN" theme="light" onSelectJob={onSelectJob} onViewAllJobs={vi.fn()} compact={compact} />
    </QueryClientProvider>,
  );
  return onSelectJob;
}

describe('FreelancerRecommendations', () => {
  beforeEach(() => {
    m.calls = [];
    m.items = [view];
    m.api.mockReset();
  });
  afterEach(cleanup);

  it('reuses skill matching for the compact sidebar and opens one of at most three real jobs', async () => {
    m.api.mockResolvedValue({ skills: [{ name: 'Figma' }] });
    m.items = Array.from({ length: 4 }, (_, i) => ({ ...view, job: { ...view.job, id: `j${i}`, title: `Dự án ${i}` } }));
    const select = renderView(vi.fn(), true);
    fireEvent.click(await screen.findByRole('button', { name: 'Dự án 0' }));
    expect(select).toHaveBeenCalledWith(m.items[0]);
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.queryByRole('img')).toBeNull();
    expect(m.calls.at(-1)).toEqual({ f: { skills: ['Figma'] }, enabled: true });
  });

  it('keeps the compact sidebar empty without invented suggestions when skills are missing', async () => {
    m.api.mockResolvedValue({ skills: [] });
    renderView(vi.fn(), true);
    expect(await screen.findByText('Thêm kỹ năng vào hồ sơ để nhận gợi ý job phù hợp.')).toBeTruthy();
    expect(screen.queryByText(view.job.title)).toBeNull();
    expect(m.calls.every(c => c.enabled === false)).toBe(true);
  });

  it('asks for open jobs matching the skills of my profile and opens the chosen one', async () => {
    m.api.mockResolvedValue({ skills: [{ name: 'Figma' }, { name: 'Sketch' }] });
    const onSelectJob = renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết' }));
    expect(m.api).toHaveBeenCalledWith('/profiles/me');
    expect(m.calls[m.calls.length - 1]).toEqual({ f: { skills: ['Figma', 'Sketch'] }, enabled: true });
    expect(onSelectJob).toHaveBeenCalledWith(view);
    expect(screen.getByText(/1\/2 kỹ năng khớp/)).toBeTruthy();
  });

  it('sends at most 15 distinct skills (job-service rejects more) for a 20-skill profile', async () => {
    const names = Array.from({ length: 20 }, (_, i) => `Skill${i}`);
    m.api.mockResolvedValue({ skills: [...names, 'skill0', ' SKILL1 '].map((name) => ({ name })) });
    renderView();
    await screen.findByRole('button', { name: 'Xem chi tiết' });
    const sent = m.calls[m.calls.length - 1].f.skills ?? [];
    expect(sent).toHaveLength(15);
    expect(sent).toEqual(names.slice(0, 15));
  });

  it('shows the job level on the card', async () => {
    m.api.mockResolvedValue({ skills: [{ name: 'Figma' }] });
    renderView();
    await screen.findByRole('button', { name: 'Xem chi tiết' });
    expect(screen.getByText('Nhập môn (Junior: 1 - 2 năm)')).toBeTruthy();
  });

  it('shows an empty state and does not query jobs when the profile has no skills', async () => {
    m.api.mockResolvedValue({ skills: [] });
    renderView();
    expect(await screen.findByText(/chưa có kỹ năng/i)).toBeTruthy();
    expect(m.calls.every((c) => c.enabled === false)).toBe(true);
  });

  it('shows an error with retry when the profile cannot be loaded', async () => {
    m.api.mockRejectedValue(new Error('Mất kết nối'));
    renderView();
    expect((await screen.findByRole('alert')).textContent).toContain('Mất kết nối');
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });
});
