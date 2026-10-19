import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from './api';
import { totpConfirm, totpDisable, totpSetup } from './twofa';

vi.mock('./api', () => ({ api: vi.fn() }));

describe('twofa', () => {
  beforeEach(() => vi.clearAllMocks());

  it('totpSetup maps otpauth_url and qr_png_base64', async () => {
    vi.mocked(api).mockResolvedValue({ otpauth_url: 'otpauth://totp/Prova:a?secret=ABC', qr_png_base64: 'iVBOR' });
    expect(await totpSetup()).toEqual({ otpauthUrl: 'otpauth://totp/Prova:a?secret=ABC', qrPngBase64: 'iVBOR' });
    expect(api).toHaveBeenCalledWith('/auth/2fa/setup', { method: 'POST' });
  });

  it('totpConfirm posts code and returns recovery_codes', async () => {
    vi.mocked(api).mockResolvedValue({ enabled: true, recovery_codes: ['r1', 'r2'] });
    expect(await totpConfirm('123456')).toEqual({ recoveryCodes: ['r1', 'r2'] });
    expect(api).toHaveBeenCalledWith('/auth/2fa/confirm', { body: { code: '123456' } });
  });

  it('totpDisable sends the code as the DELETE body', async () => {
    vi.mocked(api).mockResolvedValue(undefined);
    await totpDisable('123456');
    expect(api).toHaveBeenCalledWith('/auth/2fa', { method: 'DELETE', body: { code: '123456' } });
  });
});
