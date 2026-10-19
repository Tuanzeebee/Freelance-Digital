import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { Job, JobView } from '../../../lib/jobs';
import ClientCloseJob from './ClientCloseJob';

const m = vi.hoisted(() => ({ close: vi.fn(), remove: vi.fn() }));

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useJobMutations: () => ({
      close: { mutateAsync: m.close, isPending: false },
      remove: { mutateAsync: m.remove, isPending: false },
    }),
  };
});

const selected: JobView = {
  applicants_count: 2,
  access: 'full',
  attachments: [],
  job: {
    id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 0, status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
    level: 'beginner', skills: [], description: '', deliverables: [], target_audience: '', figma_url: '', budget_type: 'fixed',
    budget_min_vnd: 1_000_000, budget_max_vnd: 1_000_000, duration_days: 10, deadline: '2030-01-31', close_reason: '',
    published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z', updated_at: '2026-10-01T03:00:00Z',
  } as Job,
};

function renderView() {
  const onConfirmSuccess = vi.fn();
  render(<ClientCloseJob lang="VN" theme="light" selectedJob={selected} onBack={vi.fn()} onConfirmSuccess={onConfirmSuccess} />);
  return onConfirmSuccess;
}

describe('ClientCloseJob', () => {
  beforeEach(() => {
    m.close.mockReset().mockResolvedValue({});
    m.remove.mockReset().mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it('preselects the last reason ("Khác") because the server requires one', async () => {
    renderView();
    expect(screen.queryByText(/tùy chọn/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(m.close).toHaveBeenCalledWith({ id: 'j1', reason: 'Khác' }));
  });

  it('Confirm stays disabled after success so a second delete cannot fire', async () => {
    renderView();
    fireEvent.click(screen.getByRole('radio', { name: /Xóa Job/ }));
    const confirm = screen.getByRole('button', { name: 'Xác nhận' });
    fireEvent.click(confirm);
    await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(true));
    fireEvent.click(confirm);
    expect(m.remove).toHaveBeenCalledTimes(1);
  });

  it('close sends the chosen reason', async () => {
    renderView();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(m.close).toHaveBeenCalledWith({ id: 'j1', reason: 'Đã tuyển đủ freelancer trên Prova' }));
    expect(m.remove).not.toHaveBeenCalled();
  });

  it('delete removes the job by id', async () => {
    renderView();
    fireEvent.click(screen.getByRole('radio', { name: /Xóa Job/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(m.remove).toHaveBeenCalledWith('j1'));
    expect(m.close).not.toHaveBeenCalled();
  });

  it('shows the server error and stays on the screen', async () => {
    m.close.mockRejectedValue(new ApiError(409, 'INVALID_STATE', 'nope'));
    const done = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
  });
});
