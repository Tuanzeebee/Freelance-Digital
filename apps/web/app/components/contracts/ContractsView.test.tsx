import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { ContractListItem, PartyRole } from '../../../lib/contracts';
import ContractsView from './ContractsView';

const m = vi.hoisted(() => ({ lists: {} as Record<string, ContractListItem[]> }));

vi.mock('../../../lib/contracts', async (orig) => ({
  ...(await orig<typeof import('../../../lib/contracts')>()),
  useMyContracts: (role: PartyRole) => ({ data: m.lists[role] ?? [] }),
}));
vi.mock('./ContractDetail', () => ({
  default: (p: { id: string; onBack: () => void }) => (
    <div data-testid="detail">
      {p.id}
      <button onClick={p.onBack}>stub-back</button>
    </div>
  ),
}));

const item = (id: string, title: string, status: ContractListItem['contract']['status'], role: PartyRole): ContractListItem =>
  ({ contract: { id, status, version: 1, updated_at: '2026-10-21T00:00:00Z' }, job_title: title, my_role: role }) as unknown as ContractListItem;

describe('ContractsView', () => {
  afterEach(cleanup);

  it('lists my contracts by side and status and opens one', () => {
    m.lists = {
      client: [item('k1', 'Website nông sản', 'sent', 'client'), item('k2', 'Logo', 'cancelled', 'client')],
      freelancer: [item('k3', 'App giao hàng', 'signed', 'freelancer')],
    };
    const onOpen = vi.fn();
    render(<ContractsView lang="VN" role="client" onOpen={onOpen} />);
    expect(screen.getByText('Website nông sản')).toBeTruthy();
    expect(screen.getByText('Chờ ký')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Đã đóng/ }));
    expect(screen.queryByText('Website nông sản')).toBeNull();
    expect(screen.getByText('Logo')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Tôi được thuê/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Tất cả/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở hợp đồng App giao hàng' }));
    expect(onOpen).toHaveBeenCalledWith('k3');
  });

  it('a terminated contract is listed with the closed ones', () => {
    m.lists = { client: [item('k4', 'Bộ nhận diện', 'terminated', 'client'), item('k5', 'Website', 'signed', 'client')] };
    render(<ContractsView lang="VN" role="client" onOpen={vi.fn()} />);
    expect(screen.getByText('Đã chấm dứt')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Đã đóng/ }));
    expect(screen.getByText('Bộ nhận diện')).toBeTruthy();
    expect(screen.queryByText('Website')).toBeNull();
  });

  it('a signed contract at reminder level 3 shows Quá hạn (Đợt 3 C7)', () => {
    m.lists = { client: [{ ...item('k6', 'Website', 'signed', 'client'), progress_level: 3 }, item('k7', 'Logo', 'signed', 'client')] };
    render(<ContractsView lang="VN" role="client" onOpen={vi.fn()} />);
    expect(screen.getAllByText('Quá hạn')).toHaveLength(1);
  });

  it('the freelancer role starts on the contracts they were hired for', () => {
    m.lists = { client: [], freelancer: [item('k3', 'App giao hàng', 'sent', 'freelancer')] };
    render(<ContractsView lang="VN" role="freelancer" onOpen={vi.fn()} />);
    expect(screen.getByText('App giao hàng')).toBeTruthy();
  });

  it('an empty list says so', () => {
    m.lists = {};
    render(<ContractsView lang="VN" role="client" onOpen={vi.fn()} />);
    expect(screen.getByText(/Chưa có hợp đồng/)).toBeTruthy();
  });

  it('presents named contract rows with a version and an in-progress status for signed contracts', () => {
    m.lists = { client: [item('k8', 'Thiết kế landing page', 'signed', 'client')] };
    render(<ContractsView lang="VN" role="client" onOpen={vi.fn()} />);
    const row = screen.getByRole('article', { name: 'Thiết kế landing page' });
    expect(row.textContent).toContain('v1');
    expect(row.textContent).toContain('Đang thực hiện');
    expect(screen.getByText('Vui lòng đọc kỹ các điều khoản trước khi ký.')).toBeTruthy();
    expect(screen.getByText(/Bản demo: Prova/)).toBeTruthy();
  });

  it('with a contract id it shows that contract; back returns to the list', () => {
    const onOpen = vi.fn();
    render(<ContractsView lang="VN" role="client" contractId="k9" onOpen={onOpen} />);
    expect(screen.getByTestId('detail').textContent).toContain('k9');
    fireEvent.click(screen.getByRole('button', { name: 'stub-back' }));
    expect(onOpen).toHaveBeenCalledWith(null);
  });
});
