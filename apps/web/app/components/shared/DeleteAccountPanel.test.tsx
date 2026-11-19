import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError, errorMessage } from '@/lib/api';

const h = vi.hoisted(() => ({ request: vi.fn(), logout: vi.fn() }));
vi.mock('@/lib/session', () => ({ requestAccountDeletion: h.request, logout: h.logout }));

import DeleteAccountPanel from './DeleteAccountPanel';

afterEach(() => { cleanup(); h.request.mockReset(); h.logout.mockReset(); });

const button = () => screen.getByRole('button', { name: 'Xoá tài khoản' }) as HTMLButtonElement;
const type = (value: string) =>
  fireEvent.change(screen.getByLabelText('Nhập vy@example.com để xác nhận'), { target: { value } });

describe('DeleteAccountPanel', () => {
  it('states what is deleted, kept and the 30 days', () => {
    render(<DeleteAccountPanel lang="VN" confirmValue="vy@example.com" />);
    expect(screen.getByText('Dữ liệu sẽ bị xoá')).toBeTruthy();
    expect(screen.getByText('Dữ liệu được giữ lại')).toBeTruthy();
    expect(screen.getByText(/sau 30 ngày/)).toBeTruthy();
    expect(screen.getByText(/Đơn hàng, hợp đồng hoặc tranh chấp/)).toBeTruthy();
  });

  it('needs the exact email before the button works', () => {
    render(<DeleteAccountPanel lang="VN" confirmValue="vy@example.com" />);
    expect(button().disabled).toBe(true);
    type('other@example.com');
    expect(button().disabled).toBe(true);
    type(' VY@example.com ');
    expect(button().disabled).toBe(false);
  });

  it('signs out after the request and shows the date', async () => {
    h.request.mockResolvedValue('2026-12-19T00:00:00Z');
    render(<DeleteAccountPanel lang="VN" confirmValue="vy@example.com" />);
    type('vy@example.com');
    fireEvent.click(button());
    await screen.findByText('Đã nhận yêu cầu xoá tài khoản');
    expect(h.request).toHaveBeenCalledWith('vy@example.com');
    expect(h.logout).toHaveBeenCalledOnce();
  });

  it('stays signed in when the request fails', async () => {
    h.request.mockRejectedValue(new ApiError(403, 'STAFF_ACCOUNT', 'no'));
    render(<DeleteAccountPanel lang="VN" confirmValue="vy@example.com" />);
    type('vy@example.com');
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('nhân sự'));
    expect(h.logout).not.toHaveBeenCalled();
  });

  it('tells a pending account how to get help', () => {
    const text = errorMessage(new ApiError(403, 'ACCOUNT_DELETION_PENDING', 'x'));
    expect(text).toContain('đang chờ xoá');
    expect(text).toContain('Liên hệ');
  });
});
