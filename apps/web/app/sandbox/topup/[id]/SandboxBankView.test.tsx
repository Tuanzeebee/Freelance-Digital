import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import SandboxBankView from './SandboxBankView';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: h.api }));

const ID = '11111111-1111-1111-1111-111111111111';
const TOPUP = { id: ID, status: 'CREATED', chain_id: 43113, amount_wei: '50000000000000000', address: '0xabcd…1234', expires_at: '2026-11-18T10:10:00Z' };
const invalid = () => new ApiError(400, 'TOPUP_INVALID', 'invalid');

describe('SandboxBankView', () => {
  beforeEach(() => { h.api.mockReset(); window.location.hash = '#secret-token'; });
  afterEach(() => { cleanup(); window.location.hash = ''; });

  it('reads the token from the fragment and confirms once', async () => {
    h.api.mockResolvedValue(TOPUP);
    render(<SandboxBankView id={ID} />);
    expect(await screen.findByText('0.05 AVAX')).toBeTruthy();
    expect(h.api).toHaveBeenCalledWith(`/sandbox/topups/${ID}/preview`, { body: { token: 'secret-token' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận nhận token' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(h.api).toHaveBeenCalledWith(`/sandbox/topups/${ID}/confirm`, { body: { token: 'secret-token' } });
    expect(screen.queryByRole('button', { name: 'Xác nhận nhận token' })).toBeNull();
  });

  it('says it is a demo and shows no money', async () => {
    h.api.mockResolvedValue(TOPUP);
    const { container } = render(<SandboxBankView id={ID} />);
    await screen.findByText('0.05 AVAX');
    expect(container.textContent).toContain('không có tiền thật');
    expect(container.textContent).not.toMatch(/VND|₫|VietQR/);
  });

  it('shows one message for a bad link', async () => {
    h.api.mockRejectedValue(invalid());
    render(<SandboxBankView id={ID} />);
    expect(await screen.findByText('Mã nạp không hợp lệ hoặc đã hết hạn')).toBeTruthy();
  });

  it('treats a missing token as a bad link without calling the server', async () => {
    window.location.hash = '';
    render(<SandboxBankView id={ID} />);
    expect(await screen.findByText('Mã nạp không hợp lệ hoặc đã hết hạn')).toBeTruthy();
    expect(h.api).not.toHaveBeenCalled();
  });

  it('a link spent meanwhile ends on the same message', async () => {
    h.api.mockResolvedValueOnce(TOPUP).mockRejectedValueOnce(invalid());
    render(<SandboxBankView id={ID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận nhận token' }));
    expect(await screen.findByText('Mã nạp không hợp lệ hoặc đã hết hạn')).toBeTruthy();
  });

  it('keeps the button after a temporary failure', async () => {
    h.api.mockResolvedValueOnce(TOPUP).mockRejectedValueOnce(new ApiError(429, 'RATE_LIMITED', 'slow down'));
    render(<SandboxBankView id={ID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận nhận token' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Xác nhận nhận token' }) as HTMLButtonElement).disabled).toBe(false));
  });
});
