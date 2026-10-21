import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { Invitation, MyInvitation } from '../../../lib/jobs';
import MyInvitationsView from './MyInvitationsView';

const m = vi.hoisted(() => ({ items: [] as unknown[], decline: vi.fn() }));
vi.mock('../../../lib/jobs', async (orig) => ({
  ...(await orig<typeof import('../../../lib/jobs')>()),
  useMyInvitations: () => ({ data: m.items, isLoading: false, error: null, refetch: vi.fn() }),
  useJobMutations: () => ({ declineInvitation: { mutate: m.decline, isPending: false } }),
}));

const inv = (id: string, status: Invitation['status'], over: Partial<Invitation> = {}, jobStatus: MyInvitation['job_status'] = 'open'): MyInvitation => ({
  invitation: { id, job_id: `job-${id}`, freelancer_id: 'me', message: '', status, created_at: '2026-10-02T03:00:00Z', updated_at: '2026-10-02T03:00:00Z', ...over },
  job_title: `Job ${id}`,
  job_status: jobStatus,
});

function renderView() {
  const onOpenJob = vi.fn();
  const { container } = render(<MyInvitationsView lang="VN" onOpenJob={onOpenJob} />);
  return { onOpenJob, container };
}

describe('MyInvitationsView', () => {
  beforeEach(() => {
    m.items = [];
    m.decline.mockReset();
  });
  afterEach(cleanup);

  it("shows the client's message as plain text, line breaks kept", () => {
    m.items = [inv('1', 'invited', { message: '<b>x</b>\ndòng 2' })];
    const { container } = renderView();
    const msg = screen.getByText(/<b>x<\/b>/);
    expect(msg.className).toContain('whitespace-pre-wrap');
    expect(container.querySelector('b')).toBeNull();
  });

  it('Từ chối only on invited or viewed invitations, and it declines', () => {
    m.items = [inv('1', 'invited'), inv('2', 'viewed'), inv('3', 'applied'), inv('4', 'declined')];
    renderView();
    const buttons = screen.getAllByRole('button', { name: 'Từ chối' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    expect(m.decline).toHaveBeenCalledWith('1');
    expect(screen.getByText('Đã ứng tuyển')).toBeTruthy();
    expect(screen.getByText('Đã từ chối')).toBeTruthy();
  });

  it('Xem job & ứng tuyển opens the job; not on a closed job', () => {
    m.items = [inv('1', 'invited'), inv('2', 'invited', {}, 'closed')];
    const { onOpenJob } = renderView();
    const open = screen.getAllByRole('button', { name: 'Xem job & ứng tuyển' });
    expect(open).toHaveLength(1);
    fireEvent.click(open[0]);
    expect(onOpenJob).toHaveBeenCalledWith('job-1');
    expect(screen.getByText('Job đã đóng')).toBeTruthy();
  });

  it('no invitation yet: an empty state', () => {
    renderView();
    expect(screen.getByText('Chưa có lời mời nào.')).toBeTruthy();
  });
});
