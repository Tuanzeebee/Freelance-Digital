import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../lib/api';
import { totpConfirm, totpSetup } from '../../../lib/twofa';
import TwoFactorAuthView from './TwoFactorAuthView';

vi.mock('../../../lib/twofa', () => ({ totpSetup: vi.fn(), totpConfirm: vi.fn() }));

// The code step mounts after the previous step's exit animation
const typeCode = async (code: string) => {
  await waitFor(() => expect(document.getElementById('totp-0')).not.toBeNull());
  code.split('').forEach((d, i) => fireEvent.change(document.getElementById(`totp-${i}`)!, { target: { value: d } }));
};

describe('TwoFactorAuthView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(totpSetup).mockResolvedValue({ otpauthUrl: 'otpauth://totp/Prova:a?secret=JBSWY3DP&issuer=Prova', qrPngBase64: 'iVBOR' });
  });
  afterEach(cleanup);

  it('shows the QR and secret from the API, then the recovery codes after confirming', async () => {
    vi.mocked(totpConfirm).mockResolvedValue({ recoveryCodes: ['aaaa-1111', 'bbbb-2222'] });
    render(<TwoFactorAuthView lang="VN" />);
    const qr = await screen.findByAltText('TOTP QR');
    expect(qr.getAttribute('src')).toBe('data:image/png;base64,iVBOR');
    expect(screen.getByText('JBSWY3DP')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
    await typeCode('123456');
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh & Kích hoạt' }));

    expect(await screen.findByText('aaaa-1111')).toBeTruthy();
    expect(totpConfirm).toHaveBeenCalledWith('123456');
  });

  it('shows the API error and stays on the code step when the code is wrong', async () => {
    vi.mocked(totpConfirm).mockRejectedValue(new ApiError(400, 'INVALID_CODE', 'Mã không đúng'));
    render(<TwoFactorAuthView lang="VN" />);
    await screen.findByAltText('TOTP QR');
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
    await typeCode('000000');
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh & Kích hoạt' }));
    await waitFor(() => expect(screen.getByText('Mã không đúng')).toBeTruthy());
    expect(screen.queryByText('Mã khôi phục')).toBeNull();
  });
});
