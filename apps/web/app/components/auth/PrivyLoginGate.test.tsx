import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
});
