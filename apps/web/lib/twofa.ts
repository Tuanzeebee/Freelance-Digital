import { api } from './api';

/** Starts TOTP enrolment: the secret is not active until totpConfirm succeeds. */
export async function totpSetup(): Promise<{ otpauthUrl: string; qrPngBase64: string }> {
  const out = await api<{ otpauth_url: string; qr_png_base64: string }>('/auth/2fa/setup', { method: 'POST' });
  return { otpauthUrl: out.otpauth_url, qrPngBase64: out.qr_png_base64 };
}

// The backend replaces the unconfirmed secret on every setup call, so every view
// asking for one (remounts, two copies, StrictMode) must share the same request.
// Keyed by account so a different sign-in never sees another account's QR.
let pending: { key: string; req: ReturnType<typeof totpSetup> } | null = null;

export function pendingTotpSetup(key: string) {
  if (pending?.key !== key) {
    const req = totpSetup();
    pending = { key, req };
    req.catch(() => {
      if (pending?.req === req) pending = null; // a failed setup is retried, not cached
    });
  }
  return pending.req;
}

/** Call once 2FA is confirmed: the pending secret is spent. */
export function clearPendingTotpSetup() {
  pending = null;
}

/** Recovery codes are returned once; the caller must show them now. */
export async function totpConfirm(code: string): Promise<{ recoveryCodes: string[] }> {
  const out = await api<{ enabled: boolean; recovery_codes: string[] }>('/auth/2fa/confirm', { body: { code } });
  clearPendingTotpSetup();
  return { recoveryCodes: out.recovery_codes };
}

export async function totpDisable(code: string): Promise<void> {
  await api('/auth/2fa', { method: 'DELETE', body: { code } });
}
