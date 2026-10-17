import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../lib/api';
import { privyLogout } from '../../../lib/privy';
import { privySync } from '../../../lib/session';
import PrivyLoginGate from './PrivyLoginGate';

const sdk = vi.hoisted(() => ({
  getIdentityToken: vi.fn(),
  onSuccess: undefined as undefined | (() => void),
}));

vi.mock('@privy-io/react-auth', () => ({
  useLinkAccount: (cb?: { onSuccess?: () => void }) => {
    sdk.onSuccess = cb?.onSuccess;
    return {};
  },
  getIdentityToken: sdk.getIdentityToken,
}));
vi.mock('../../../lib/usePrivyLogin', () => ({ usePrivyLogin: () => ({ status: 'idle' }) }));
vi.mock('../../../lib/useEmbeddedWallet', () => ({ useEmbeddedWallet: vi.fn() }));
vi.mock('../../../lib/privy', () => ({ privyLogout: vi.fn() }));
vi.mock('../../../lib/session', () => ({ privySync: vi.fn() }));

describe('PrivyLoginGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sdk.getIdentityToken.mockResolvedValue('fresh-id');
    vi.mocked(privySync).mockResolvedValue([]);
  });
  afterEach(cleanup);

  it('a successful link syncs the Prova account once with a fresh identity token', async () => {
    render(
      <PrivyLoginGate lang="VN" onSession={vi.fn()} onNeedsModal={vi.fn()}>
        x
      </PrivyLoginGate>,
    );
    sdk.onSuccess?.();
    await vi.waitFor(() => expect(privySync).toHaveBeenCalledWith('fresh-id'));
    expect(privySync).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('prova_privy_login')).toBeNull();
  });

  it('a non-mismatch sync failure warns with the status only and does not log out', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(privySync).mockRejectedValue(new ApiError(503, 'SERVER_ERROR', 'secret-token-text'));
    render(
      <PrivyLoginGate lang="VN" onSession={vi.fn()} onNeedsModal={vi.fn()}>
        x
      </PrivyLoginGate>,
    );
    sdk.onSuccess?.();
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith('Privy link sync failed', '503 SERVER_ERROR'));
    expect(privyLogout).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
