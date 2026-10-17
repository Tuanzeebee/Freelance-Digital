import { api } from './api';

/** Starts TOTP enrolment: the secret is not active until totpConfirm succeeds. */
export async function totpSetup(): Promise<{ otpauthUrl: string; qrPngBase64: string }> {
  const out = await api<{ otpauth_url: string; qr_png_base64: string }>('/auth/2fa/setup', { method: 'POST' });
  return { otpauthUrl: out.otpauth_url, qrPngBase64: out.qr_png_base64 };
}

/** Recovery codes are returned once; the caller must show them now. */
export async function totpConfirm(code: string): Promise<{ recoveryCodes: string[] }> {
  const out = await api<{ enabled: boolean; recovery_codes: string[] }>('/auth/2fa/confirm', { body: { code } });
  return { recoveryCodes: out.recovery_codes };
}

export async function totpDisable(code: string): Promise<void> {
  await api('/auth/2fa', { method: 'DELETE', body: { code } });
}
