import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { privyLogout } from '../../../lib/privy';
import AuthView from './AuthView';
import { PrivyLoginContext, type PrivyLogin } from './PrivyLoginGate';

vi.mock('@privy-io/react-auth', () => ({}));
vi.mock('wagmi', () => ({
  useAccount: () => ({}),
  useConnect: () => ({ connectAsync: vi.fn(), connectors: [] }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113 } }));
vi.mock('../../../lib/privy', () => ({ privyLogout: vi.fn() }));
vi.mock('../wallet/WalletOnlyView', () => ({ default: () => <div>wallet-only</div> }));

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
