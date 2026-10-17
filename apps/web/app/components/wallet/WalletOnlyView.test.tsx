import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import WalletOnlyView from './WalletOnlyView';

const ADDR = '0xAbCdEf0000000000000000000000000000001234';
const privy = vi.hoisted(() => ({ exportWallet: vi.fn(), logout: vi.fn(), address: undefined as string | undefined }));

vi.mock('@privy-io/react-auth', () => ({ usePrivy: () => ({ exportWallet: privy.exportWallet, logout: privy.logout }) }));
vi.mock('../../../lib/useEmbeddedWallet', () => ({ useEmbeddedWallet: () => ({ address: privy.address, ready: true }) }));
vi.mock('wagmi', () => ({ useBalance: () => ({ data: { value: BigInt('1500000000000000000') } }) }));

describe('WalletOnlyView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    privy.address = ADDR;
    privy.logout.mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it('shows address, AVAX balance and Export key', () => {
    render(<WalletOnlyView lang="VN" onLogout={vi.fn()} />);
    expect(screen.getByText(/Tài khoản đang bị hạn chế\. Bạn vẫn xem được ví/)).toBeTruthy();
    expect(screen.getByText(/0xAbCd\.\.\.1234/)).toBeTruthy();
    expect(screen.getByText('1.5000')).toBeTruthy();
    expect(screen.getByText('Fuji · demo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xuất khóa' }));
    expect(privy.exportWallet).toHaveBeenCalledTimes(1);
  });

  it('never calls the Prova API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    render(<WalletOnlyView lang="VN" onLogout={vi.fn()} />);
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes('/api/v1'))).toEqual([]);
    fetchSpy.mockRestore();
  });

  it('logout signs out of Privy, then calls onLogout', async () => {
    const onLogout = vi.fn();
    render(<WalletOnlyView lang="EN" onLogout={onLogout} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
    expect(privy.logout).toHaveBeenCalledTimes(1);
    expect(privy.logout.mock.invocationCallOrder[0]).toBeLessThan(onLogout.mock.invocationCallOrder[0]);
  });

  it('without an embedded wallet shows a note and no Export key', () => {
    privy.address = undefined;
    render(<WalletOnlyView lang="VN" onLogout={vi.fn()} />);
    expect(screen.getByText(/chưa có ví nhúng/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xuất khóa' })).toBeNull();
  });
});
