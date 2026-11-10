import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { ContractView, ProgressView } from '../../../lib/contracts';
import ProgressPanel from './ProgressPanel';

// Đợt 3 part C (plan 2026-10-22-dot3-phan-c, Q12, Q13): the progress panel of a signed contract.

const m = vi.hoisted(() => ({ startPlan: vi.fn(), progress: vi.fn() }));
vi.mock('../../../lib/contracts', async (orig) => ({
  ...(await orig<typeof import('../../../lib/contracts')>()),
  useContractMutations: () => ({
    startPlan: { mutateAsync: m.startPlan, isPending: false },
    progress: { mutateAsync: m.progress, isPending: false },
  }),
}));

// Thursday 22 October 2026, 10:00 in Vietnam
const NOW = new Date('2026-10-22T03:00:00Z');

function progress(over: Partial<ProgressView> = {}): ProgressView {
  return { plans: [], updates: [], reminders: [], level: 0, start_min: '2026-10-22', start_max: '2026-10-30', ...over };
}

function view(role: ContractView['my_role'], p: ProgressView, status: 'signed' | 'terminated' = 'signed', due = '2026-10-30'): ContractView {
  return {
    contract: { id: 'k1', job_id: 'j1', status } as ContractView['contract'],
    milestones: [{ id: 'm1', seq: 1, title: 'Phác thảo', amount_vnd: 1_000_000, due_date: due, review_days: 5, max_revisions: 1 }],
    my_role: role,
    progress: p,
  } as ContractView;
}

const show = (v: ContractView) => render(<ProgressPanel lang="VN" v={v} now={NOW} />);
const btn = (name: string) => screen.getByRole('button', { name });

describe('ProgressPanel', () => {
  beforeEach(() => {
    m.startPlan.mockReset().mockResolvedValue({});
    m.progress.mockReset().mockResolvedValue({});
  });
  afterEach(cleanup);

  it('the freelancer confirms the start day: tomorrow by default, chips outside the range off', async () => {
    show(view('freelancer', progress({ start_max: '2026-10-23' })));
    expect(screen.getByText('Freelancer chưa xác nhận ngày bắt đầu.')).toBeTruthy();
    fireEvent.click(btn('Xác nhận kế hoạch bắt đầu'));
    const dialog = screen.getByRole('dialog');
    const date = within(dialog).getByLabelText('Ngày bắt đầu') as HTMLInputElement;
    expect(date.value).toBe('2026-10-23');
    expect(date.min).toBe('2026-10-22');
    expect(date.max).toBe('2026-10-23');
    expect((within(dialog).getByRole('button', { name: 'Thứ Hai tới' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hôm nay' }));
    expect(date.value).toBe('2026-10-22');
    fireEvent.change(within(dialog).getByLabelText('Ghi chú (không bắt buộc)'), { target: { value: 'Bắt đầu từ phác thảo' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(m.startPlan).toHaveBeenCalledWith({ id: 'k1', startDate: '2026-10-22', note: 'Bắt đầu từ phác thảo' }));
  });

  it('changing a plan whose day has passed opens on tomorrow, not on that past day', () => {
    show(view('freelancer', progress({ plans: [{ start_date: '2026-10-20', note: 'cũ', at: '2026-10-19T03:00:00Z' }] })));
    fireEvent.click(btn('Sửa kế hoạch bắt đầu'));
    expect((within(screen.getByRole('dialog')).getByLabelText('Ngày bắt đầu') as HTMLInputElement).value).toBe('2026-10-23');
  });

  it('a note the server would refuse says why', () => {
    show(view('freelancer', progress()));
    fireEvent.click(btn('Cập nhật tiến độ'));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Ghi chú'), { target: { value: 'Xong \u200b trang chủ' } });
    expect(within(dialog).getByText('Chứa ký tự điều khiển hoặc ký tự định dạng ẩn')).toBeTruthy();
  });

  it('shows the plan in force and lets the freelancer change it', () => {
    show(view('freelancer', progress({ plans: [{ start_date: '2026-10-26', note: 'Sau khi nhận tài liệu', at: '2026-10-22T03:00:00Z' }] })));
    expect(screen.getByText(/Bắt đầu ngày 26\/10\/2026/)).toBeTruthy();
    expect(screen.getByText('Sau khi nhận tài liệu')).toBeTruthy();
    expect(btn('Sửa kế hoạch bắt đầu')).toBeTruthy();
  });

  it('a progress chip fills an empty note; only "late" asks for a date, today + 2', async () => {
    show(view('freelancer', progress()));
    fireEvent.click(btn('Cập nhật tiến độ'));
    const dialog = screen.getByRole('dialog');
    const note = within(dialog).getByLabelText('Ghi chú') as HTMLTextAreaElement;
    expect(within(dialog).queryByLabelText('Hạn mới dự kiến')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chậm 1–2 ngày' }));
    expect(note.value).toBe('Công việc chậm khoảng 1–2 ngày so với kế hoạch.');
    expect((within(dialog).getByLabelText('Hạn mới dự kiến') as HTMLInputElement).value).toBe('2026-10-24');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi cập nhật' }));
    await waitFor(() =>
      expect(m.progress).toHaveBeenCalledWith({ id: 'k1', note: 'Công việc chậm khoảng 1–2 ngày so với kế hoạch.', expectedDate: '2026-10-24', links: [] }),
    );
  });

  it('a typed note is kept, and without "late" no date is sent', async () => {
    show(view('freelancer', progress()));
    fireEvent.click(btn('Cập nhật tiến độ'));
    const dialog = screen.getByRole('dialog');
    const send = within(dialog).getByRole('button', { name: 'Gửi cập nhật' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Ghi chú'), { target: { value: 'Xong trang chủ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chậm 1–2 ngày' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đúng tiến độ' }));
    expect((within(dialog).getByLabelText('Ghi chú') as HTMLTextAreaElement).value).toBe('Xong trang chủ');
    expect(within(dialog).queryByLabelText('Hạn mới dự kiến')).toBeNull();
    fireEvent.click(send);
    await waitFor(() => expect(m.progress).toHaveBeenCalledWith({ id: 'k1', note: 'Xong trang chủ', expectedDate: null, links: [] }));
  });

  it('the client only reads: updates, reminders and the Overdue badge at level 2', () => {
    show(
      view(
        'client',
        progress({
          level: 2,
          updates: [{ note: 'Đang chờ ảnh sản phẩm', expected_date: '2026-10-25', at: '2026-10-22T03:00:00Z' }],
          reminders: [{ kind: 'start_overdue', level: 2, milestone_seq: 0, at: '2026-10-22T03:00:00Z' }],
        }),
      ),
    );
    expect(screen.queryByRole('button', { name: 'Cập nhật tiến độ' })).toBeNull();
    expect(screen.queryByRole('button', { name: /kế hoạch bắt đầu/ })).toBeNull();
    expect(screen.getByText('Quá hạn')).toBeTruthy();
    expect(screen.getByText('Đang chờ ảnh sản phẩm')).toBeTruthy();
    expect(screen.getByText(/Hạn mới dự kiến: 25\/10\/2026/)).toBeTruthy();
    expect(screen.getByText(/Quá ngày bắt đầu mà chưa có cập nhật \(cấp 2\)/)).toBeTruthy();
  });

  it('level 3 says what happens next; disputes come later (C6)', () => {
    show(view('client', progress({ level: 3 })));
    expect(screen.getByText(/Nếu hai bên bất đồng, hãy ghi giải trình; chức năng tranh chấp cho hợp đồng job sẽ có sau\./)).toBeTruthy();
    cleanup();
    show(view('freelancer', progress({ level: 3 })));
    expect(screen.getByText(/Hãy cập nhật tiến độ ngay/)).toBeTruthy();
  });

  it('an overdue milestone the server warned about asks the freelancer for the reason in a progress update', () => {
    const warned = progress({ reminders: [{ kind: 'milestone_overdue', level: 2, milestone_seq: 1, at: '2026-10-21T17:05:00Z' }] });
    show(view('freelancer', warned, 'signed', '2026-10-20'));
    expect(screen.getByText(/Milestone 1 đã quá hạn \(20\/10\/2026\)/)).toBeTruthy();
    expect(screen.getByText(/ghi lý do trong một lần cập nhật tiến độ/)).toBeTruthy();
    cleanup();
    // past its date but done on the board: the server sent no warning, so neither does the panel
    show(view('freelancer', progress(), 'signed', '2026-10-20'));
    expect(screen.queryByText(/đã quá hạn/)).toBeNull();
  });

  // delivery Phase 4 (O6): up to three https links, shown with their host
  it('an update takes up to three https links; a bad one blocks sending, an empty one is dropped', async () => {
    show(view('freelancer', progress()));
    fireEvent.click(btn('Cập nhật tiến độ'));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Ghi chú'), { target: { value: 'Xong trang chủ' } });
    const add = () => fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm link' }));
    add();
    add();
    add();
    expect(within(dialog).queryByRole('button', { name: 'Thêm link' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Link 1'), { target: { value: 'http://github.com/a/b' } });
    const send = within(dialog).getByRole('button', { name: 'Gửi cập nhật' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(within(dialog).getByText('Phải là link https có tên miền')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Link 1'), { target: { value: 'https://github.com/a/b/commit/1a2b' } });
    fireEvent.change(within(dialog).getByLabelText('Link 2'), { target: { value: ' https://www.figma.com/file/x ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá link 3' }));
    fireEvent.click(send);
    await waitFor(() =>
      expect(m.progress).toHaveBeenCalledWith({
        id: 'k1', note: 'Xong trang chủ', expectedDate: null, links: ['https://github.com/a/b/commit/1a2b', 'https://www.figma.com/file/x'],
      }),
    );
  });

  it('an update shows its links with the host they point to', () => {
    show(view('client', progress({ updates: [{ note: 'Xong trang chủ', expected_date: null, links: ['https://www.figma.com/file/x'], at: '2026-10-22T03:00:00Z' }] })));
    expect(screen.getByText('www.figma.com')).toBeTruthy();
    expect(screen.getByRole('link', { name: /figma\.com\/file\/x/ }).getAttribute('rel')).toContain('noopener');
  });

  it('a terminated contract keeps its history without any action', () => {
    show(view('freelancer', progress({ plans: [{ start_date: '2026-10-26', note: '', at: '2026-10-22T03:00:00Z' }] }), 'terminated'));
    expect(screen.getByText(/Bắt đầu ngày 26\/10\/2026/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cập nhật tiến độ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sửa kế hoạch bắt đầu' })).toBeNull();
  });
});
