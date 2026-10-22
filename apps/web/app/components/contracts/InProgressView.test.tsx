import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import type { ContractListItem, PartyRole } from '../../../lib/contracts';
import InProgressView from './InProgressView';

const m = vi.hoisted(() => ({ lists: {} as Record<string, ContractListItem[]> }));
vi.mock('../../../lib/contracts', async (orig) => ({
  ...(await orig<typeof import('../../../lib/contracts')>()),
  useMyContracts: (role: PartyRole) => ({ data: m.lists[role] ?? [] }),
}));

const item = (id: string, title: string, status: ContractListItem['contract']['status'], board: ContractListItem['board']): ContractListItem =>
  ({ contract: { id, status, version: 3, updated_at: '2026-10-21T00:00:00Z' }, job_title: title, my_role: 'client', board }) as unknown as ContractListItem;

describe('InProgressView', () => {
  afterEach(cleanup);

  it('lists only the signed contracts with their progress and overdue cards, and opens the board', () => {
    m.lists = {
      client: [
        item('k1', 'Website nông sản', 'signed', { percent: 40, overdue: 2 }),
        item('k2', 'Logo', 'signed', null),
        item('k3', 'App giao hàng', 'sent', null),
        item('k4', 'Banner', 'cancelled', { percent: 90, overdue: 0 }),
      ],
    };
    const onOpen = vi.fn();
    render(<InProgressView lang="VN" role="client" onOpen={onOpen} />);
    expect(screen.queryByText('App giao hàng')).toBeNull();
    expect(screen.queryByText('Banner')).toBeNull();
    const first = screen.getByText('Website nông sản').closest('div[class*="rounded-3xl"]') as HTMLElement;
    expect(within(first).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    expect(within(first).getByText(/40%/)).toBeTruthy();
    expect(within(first).getByText(/2 thẻ quá hạn/)).toBeTruthy();
    const second = screen.getByText('Logo').closest('div[class*="rounded-3xl"]') as HTMLElement;
    expect(within(second).getByText('Chưa có bảng')).toBeTruthy();
    fireEvent.click(within(first).getByRole('button', { name: /Mở bảng task/ }));
    expect(onOpen).toHaveBeenCalledWith('k1');
  });

  it('marks a contract at reminder level 2 or 3 as overdue (Đợt 3 C7)', () => {
    const at = (id: string, title: string, level: number) => ({ ...item(id, title, 'signed', null), progress_level: level });
    m.lists = { freelancer: [at('k1', 'Website', 2), at('k2', 'Logo', 1)] };
    render(<InProgressView lang="VN" role="freelancer" onOpen={vi.fn()} />);
    const first = screen.getByText('Website').closest('div[class*="rounded-3xl"]') as HTMLElement;
    expect(within(first).getByText('Quá hạn')).toBeTruthy();
    const second = screen.getByText('Logo').closest('div[class*="rounded-3xl"]') as HTMLElement;
    expect(within(second).queryByText('Quá hạn')).toBeNull();
  });

  it('says so when nothing is in progress', () => {
    m.lists = { freelancer: [] };
    render(<InProgressView lang="VN" role="freelancer" onOpen={vi.fn()} />);
    expect(screen.getByText(/Chưa có hợp đồng nào đang thực hiện/)).toBeTruthy();
  });
});
