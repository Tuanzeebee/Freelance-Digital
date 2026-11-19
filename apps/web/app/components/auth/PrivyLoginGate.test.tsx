import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../lib/api';
import { privyLogout } from '../../../lib/privy';
import { privySync, type Session } from '../../../lib/session';
import PrivyLoginGate from './PrivyLoginGate';

const sdk = vi.hoisted(() => ({
  getIdentityToken: vi.fn(),
  onSuccess: undefined as undefined | (() => void),
  status: 'idle',
  session: null as Session | null,
}));

vi.mock('@privy-io/react-auth', () => ({
  useLinkAccount: (cb?: { onSuccess?: () => void }) => {
    sdk.onSuccess = cb?.onSuccess;
    return {};
  },
  getIdentityToken: sdk.getIdentityToken,
}));
vi.mock('../../../lib/usePrivyLogin', () => ({ usePrivyLogin: () => ({ status: sdk.status }) }));
vi.mock('../../../lib/useEmbeddedWallet', () => ({ useEmbeddedWallet: vi.fn() }));
vi.mock('../../../lib/privy', async (orig) => ({ ...(await orig<typeof import('../../../lib/privy')>()), privyLogout: vi.fn() }));
vi.mock('../../../lib/session', () => ({ privySync: vi.fn(), useSession: () => sdk.session }));

const session = (accountId: string): Session => ({ accountId, email: '', displayName: '', roles: [], wallets: [], createdAt: 0 });
// Renders the gate through a list of Prova sessions, one render each.
const renderSessions = (...sessions: (Session | null)[]) => {
  const gate = () => (
    <PrivyLoginGate lang="VN" onSession={vi.fn()} onNeedsModal={vi.fn()}>
      x
    </PrivyLoginGate>
  );
  sdk.session = sessions[0];
  const view = render(gate());
  for (const s of sessions.slice(1)) {
    sdk.session = s;
    view.rerender(gate());
  }
};

describe('PrivyLoginGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sdk.getIdentityToken.mockResolvedValue('fresh-id');
    sdk.status = 'idle';
    sdk.session = null;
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

  // M3: logout-all elsewhere, a revoked refresh or a ban ends the Prova session mid-page.
  it('the Prova session ending mid-page ends the Privy session', () => {
    renderSessions(session('a'), null);
    expect(privyLogout).toHaveBeenCalledTimes(1);
  });

  it('restoring a session or switching accounts keeps the Privy session', () => {
    renderSessions(null, session('a'), session('b'));
    expect(privyLogout).not.toHaveBeenCalled();
  });

  it('restricted (wallet-only mode) keeps the Privy session when the Prova one ends', () => {
    sdk.status = 'restricted';
    renderSessions(session('a'), null);
    expect(privyLogout).not.toHaveBeenCalled();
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
