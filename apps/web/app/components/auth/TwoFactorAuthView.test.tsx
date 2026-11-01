import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../lib/api';
import { api } from '../../../lib/api';
import { clearPendingTotpSetup } from '../../../lib/twofa';
import TwoFactorAuthView from './TwoFactorAuthView';

vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: vi.fn() }));

const setupBody = { otpauth_url: 'otpauth://totp/Prova:a?secret=JBSWY3DP&issuer=Prova', qr_png_base64: 'iVBOR' };
// Routes the mocked api() by path; setup/confirm results are set per test.
const route = (setup: () => unknown, confirm: () => unknown = () => ({})) =>
  vi.mocked(api).mockImplementation((async (path: string) => (path === '/auth/2fa/setup' ? setup() : confirm())) as never);
const setupCalls = () => vi.mocked(api).mock.calls.filter(([path]) => path === '/auth/2fa/setup').length;

// The code step mounts after the previous step's exit animation
const typeCode = async (code: string) => {
  await waitFor(() => expect(document.getElementById('totp-0')).not.toBeNull());
  code.split('').forEach((d, i) => fireEvent.change(document.getElementById(`totp-${i}`)!, { target: { value: d } }));
};

describe('TwoFactorAuthView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPendingTotpSetup();
  });
  afterEach(cleanup);

  it('shows the QR and secret from the API, then the recovery codes after confirming', async () => {
    route(() => setupBody, () => ({ enabled: true, recovery_codes: ['aaaa-1111', 'bbbb-2222'] }));
    render(<TwoFactorAuthView lang="VN" />);
    const qr = await screen.findByAltText('TOTP QR');
    expect(qr.getAttribute('src')).toBe('data:image/png;base64,iVBOR');
    expect(screen.getByText('JBSWY3DP')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
    await typeCode('123456');
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh & Kích hoạt' }));

    expect(await screen.findByText('aaaa-1111')).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/auth/2fa/confirm', { body: { code: '123456' } });
  });

  it('says any TOTP app works and lists the three apps as suggestions', async () => {
    route(() => setupBody);
    render(<TwoFactorAuthView lang="EN" />);
    expect(await screen.findByText(/any authenticator app that supports TOTP/)).toBeTruthy();
    expect(screen.getByText('Suggested apps')).toBeTruthy();
    ['Google Authenticator', 'Microsoft Authenticator', 'Authy'].forEach((name) => expect(screen.getByText(name)).toBeTruthy());
  });

  it('shows the API error and stays on the code step when the code is wrong', async () => {
    route(() => setupBody, () => Promise.reject(new ApiError(400, 'INVALID_CODE', 'Mã không đúng')));
    render(<TwoFactorAuthView lang="VN" />);
    await screen.findByAltText('TOTP QR');
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
    await typeCode('000000');
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh & Kích hoạt' }));
    await waitFor(() => expect(screen.getByText('Mã không đúng')).toBeTruthy());
    expect(screen.queryByText('Mã khôi phục')).toBeNull();
  });

  it('two mounts (remount, second copy) call setup once and show the same QR', async () => {
    route(() => setupBody);
    const first = render(<TwoFactorAuthView lang="VN" />);
    await screen.findByAltText('TOTP QR');
    first.unmount();
    render(<TwoFactorAuthView lang="VN" />);
    render(<TwoFactorAuthView lang="VN" isEmbedded />);
    expect((await screen.findAllByAltText('TOTP QR')).length).toBe(2);
    expect(setupCalls()).toBe(1);
  });

  it('already enabled shows a neutral message instead of a stuck error', async () => {
    route(() => Promise.reject(new ApiError(409, 'TOTP_ALREADY_ENABLED', '2FA đã được bật')));
    render(<TwoFactorAuthView lang="VN" />);
    expect(await screen.findByText('2FA đã được bật trên tài khoản này.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByAltText('TOTP QR')).toBeNull();
  });

  it('a transient setup failure offers Retry, which fetches again', async () => {
    let n = 0;
    route(() => (n++ === 0 ? Promise.reject(new ApiError(429, 'RATE_LIMITED', 'slow down')) : setupBody));
    render(<TwoFactorAuthView lang="VN" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByAltText('TOTP QR')).toBeTruthy();
    expect(setupCalls()).toBe(2);
  });
});
