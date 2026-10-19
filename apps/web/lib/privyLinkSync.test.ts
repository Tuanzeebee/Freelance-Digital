import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { privyLogout } from './privy';
import { syncLinkedMethods } from './privyLinkSync';
import { privySync } from './session';

const sdk = vi.hoisted(() => ({ getIdentityToken: vi.fn() }));
vi.mock('@privy-io/react-auth', () => ({ getIdentityToken: sdk.getIdentityToken }));
vi.mock('./privy', () => ({ privyLogout: vi.fn() }));
vi.mock('./session', () => ({ privySync: vi.fn() }));

describe('syncLinkedMethods', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sdk.getIdentityToken.mockResolvedValue('fresh-id');
    vi.mocked(privySync).mockResolvedValue([]);
  });

  it('syncs with the fresh identity token', async () => {
    await syncLinkedMethods();
    expect(privySync).toHaveBeenCalledWith('fresh-id');
  });

  it('warns and skips the sync when there is no identity token', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    sdk.getIdentityToken.mockResolvedValue(null);
    await syncLinkedMethods();
    expect(privySync).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('logs out of Privy on an identity mismatch and rethrows', async () => {
    vi.mocked(privySync).mockRejectedValue(new ApiError(403, 'PRIVY_IDENTITY_MISMATCH', 'x'));
    await expect(syncLinkedMethods()).rejects.toThrow();
    expect(privyLogout).toHaveBeenCalledTimes(1);
  });

  it('rethrows other failures without logging out', async () => {
    vi.mocked(privySync).mockRejectedValue(new ApiError(503, 'SERVER_ERROR', 'x'));
    await expect(syncLinkedMethods()).rejects.toThrow();
    expect(privyLogout).not.toHaveBeenCalled();
  });
});
