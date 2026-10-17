import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { privyLogout } from '../../../lib/privy';
import { siweLogin, verifyMfa, type Session } from '../../../lib/session';
import AuthView from './AuthView';
import { PrivyLoginContext, type PrivyLogin } from './PrivyLoginGate';

const w = vi.hoisted(() => ({ connectors: [] as { id: string; name: string }[], connectAsync: vi.fn() }));

vi.mock('@privy-io/react-auth', () => ({}));
vi.mock('wagmi', () => ({
  useAccount: () => ({}),
  useConnect: () => ({ connectAsync: w.connectAsync, connectors: w.connectors }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113 } }));
vi.mock('../../../lib/privy', () => ({ privyLogout: vi.fn() }));
vi.mock('../wallet/WalletOnlyView', () => ({ default: () => <div>wallet-only</div> }));
vi.mock('../../../lib/session', async () => ({
  ...(await vi.importActual<typeof import('../../../lib/session')>('../../../lib/session')),
  siweLogin: vi.fn(),
  verifyMfa: vi.fn(),
}));

const renderWith = (status: PrivyLogin['status'], onBack = vi.fn()) => {
  const login = { status } as PrivyLogin;
  const view = render(
    <PrivyLoginContext.Provider value={login}>
      <AuthView lang="EN" onBack={onBack} />
    </PrivyLoginContext.Provider>,
  );
  return { onBack, backdrop: view.container.firstElementChild as HTMLElement };
};

describe('AuthView closing', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  // M2: on a shared computer the next person could reopen the modal and land in
  // WalletOnlyView with Export key, so closing it ends the Privy session.
  it.each([
    ['Esc', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['X', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['backdrop', (b: HTMLElement) => fireEvent.click(b)],
  ])('restricted: %s logs out of Privy, then goes back', (_, close) => {
    const { onBack, backdrop } = renderWith('restricted');
    close(backdrop);
    expect(privyLogout).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('idle: closing keeps the Privy session', () => {
    const { onBack } = renderWith('idle');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(privyLogout).not.toHaveBeenCalled();
  });
});

describe('AuthView wallet sign-in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    w.connectors.splice(0, w.connectors.length, { id: 'io.metamask', name: 'MetaMask' });
    w.connectAsync.mockResolvedValue({ accounts: ['0xabc0000000000000000000000000000000000001'], chainId: 43113 });
  });
  afterEach(() => {
    cleanup();
    w.connectors.splice(0, w.connectors.length);
  });

  it('asks a TOTP-enabled account for its code and verifies with the wallet MFA token', async () => {
    const session = { accountId: 'acc-1', email: '', displayName: 'Ann', roles: ['CLIENT'], wallets: [], createdAt: 0 } as Session;
    vi.mocked(siweLogin).mockResolvedValue({ mfaToken: 'mfa-wallet' });
    vi.mocked(verifyMfa).mockResolvedValue(session);
    const onAuthSuccess = vi.fn();
    render(
      <PrivyLoginContext.Provider value={{ status: 'idle' } as PrivyLogin}>
        <AuthView lang="EN" onBack={vi.fn()} onAuthSuccess={onAuthSuccess} />
      </PrivyLoginContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    const input = await screen.findByLabelText('Verification code');
    expect(onAuthSuccess).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(verifyMfa).toHaveBeenCalledWith('mfa-wallet', '123456'));
    await waitFor(() => expect(onAuthSuccess).toHaveBeenCalledTimes(1));
  });

  it('signs in directly when the account has no TOTP', async () => {
    const session = { accountId: 'acc-1', email: '', displayName: 'Ann', roles: ['CLIENT'], wallets: [], createdAt: 0 } as Session;
    vi.mocked(siweLogin).mockResolvedValue({ session });
    const onAuthSuccess = vi.fn();
    render(
      <PrivyLoginContext.Provider value={{ status: 'idle' } as PrivyLogin}>
        <AuthView lang="EN" onBack={vi.fn()} onAuthSuccess={onAuthSuccess} />
      </PrivyLoginContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    await waitFor(() => expect(onAuthSuccess).toHaveBeenCalledTimes(1));
    expect(screen.queryByLabelText('Verification code')).toBeNull();
    expect(verifyMfa).not.toHaveBeenCalled();
  });
});
