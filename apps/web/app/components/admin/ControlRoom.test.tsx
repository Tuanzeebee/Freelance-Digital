import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { AdminQueues } from '../../../lib/adminQuery';
import ControlRoom, { summarize } from './ControlRoom';

vi.mock('./ChainScene', async (orig) => {
  const real = await orig<typeof import('./ChainScene')>();
  return { ...real, default: (p: { pending: number; label: string }) => <real.ChainFallback pending={p.pending} label={p.label} /> };
});

afterEach(cleanup);

const Q: AdminQueues = { kyc: 7, oldestKyc: '2026-11-01 08:30:00', disputes: 3, violations: 0, overdue: 2, overdueDisputes: 2, overdueViolations: 0, disputedOrders: 1 };

function renderRoom(over: Partial<React.ComponentProps<typeof ControlRoom>> = {}) {
  const onOpen = vi.fn();
  const onFind = vi.fn();
  const onRefresh = vi.fn();
  render(
    <ControlRoom lang="VN" dark name="Khuê" queues={Q} loading={false} fetching={false} updatedAt={Date.UTC(2026, 10, 4, 3, 5)}
      error={null} onRefresh={onRefresh} canKyc onOpen={onOpen} onFind={onFind} {...over} />,
  );
  return { onOpen, onFind, onRefresh };
}

describe('ControlRoom', () => {
  it('TestSummarize_OnlyWaitingCountsAndOverdue', () => {
    expect(summarize(Q, 'VN')).toBe('Đang chờ xử lý: 7 hồ sơ KYC, 3 tranh chấp và 1 đơn đang tranh chấp. 2 case đã quá hạn SLA.');
    expect(summarize({ ...Q, kyc: 0, disputes: 0, disputedOrders: 0, overdue: 0 }, 'EN')).toBe('Nothing is waiting for review.');
  });

  it('TestControlRoom_LanesOpenTheirQueues', () => {
    const { onOpen } = renderRoom();
    fireEvent.click(screen.getByRole('button', { name: 'Hồ sơ KYC chờ duyệt: 7' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tranh chấp đang mở: 3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đơn đang tranh chấp: 1' }));
    expect(onOpen.mock.calls.map((c) => c[0])).toEqual(['kyc-review', 'admin-cases', 'admin-orders']);
    expect(screen.getByText('2 quá hạn SLA')).toBeTruthy();
    expect(screen.getByText('Cũ nhất nộp lúc 01/11/2026 08:30')).toBeTruthy();
    expect(screen.getByText('Không có việc chờ')).toBeTruthy();
  });

  it('TestControlRoom_KycLaneLockedWithoutPermission', () => {
    const { onOpen } = renderRoom({ canKyc: false });
    const lane = screen.getByRole('button', { name: 'Hồ sơ KYC chờ duyệt: 7' }) as HTMLButtonElement;
    expect(lane.disabled).toBe(true);
    expect(screen.getByText('Cần quyền duyệt KYC')).toBeTruthy();
    fireEvent.click(lane);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('TestControlRoom_FailedCountShowsADashNotZero', () => {
    renderRoom({ queues: { ...Q, disputedOrders: null } });
    expect(screen.getByRole('button', { name: 'Đơn đang tranh chấp: chưa rõ' })).toBeTruthy();
    expect(screen.getByText('Không tải được số này')).toBeTruthy();
  });

  it('TestControlRoom_FindAndRefresh', () => {
    const { onFind, onRefresh } = renderRoom();
    fireEvent.click(screen.getByRole('button', { name: /Tìm user theo email/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    expect(onFind).toHaveBeenCalledTimes(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Số liệu lúc 10:05/)).toBeTruthy();
  });

  it('TestControlRoom_SceneLegendCountsEveryWaitingItem', async () => {
    renderRoom();
    expect(screen.getByText(/Mỗi khối amber là một việc đang chờ: 11/)).toBeTruthy();
    // The scene loads lazily (next/dynamic).
    expect((await screen.findByRole('img')).querySelectorAll('rect.fill-amber-500')).toHaveLength(11);
  });
});

