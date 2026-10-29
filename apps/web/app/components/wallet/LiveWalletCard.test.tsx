import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Session } from '../../../lib/session';
import { LiveWalletCard } from './LiveWalletCard';
import MyWalletView from './MyWalletView';

const ADDR = '0xAbCdEf0000000000000000000000000000001234';
const MOCK_ADDR = /0x71C8/;
const state = vi.hoisted(() => ({ session: null as Session | null }));

vi.mock('@privy-io/react-auth', () => ({ usePrivy: () => ({}), useWallets: () => ({ ready: true, wallets: [] }) }));
vi.mock('wagmi', async (orig) => ({ ...(await orig<typeof import('wagmi')>()), useBalance: () => ({ data: { value: BigInt('1500000000000000000') } }) }));
vi.mock('../../../lib/session', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/session')>('../../../lib/session');
  return { ...actual, useSession: () => state.session };
});

const session = (wallets: string[]): Session => ({ accountId: 'acc-1', email: 'a@b.co', displayName: 'Ann', roles: ['CLIENT'], wallets, createdAt: 0 });

describe('LiveWalletCard', () => {
  beforeEach(() => {
    state.session = null;
  });
  afterEach(cleanup);

  // I2: no embedded wallet yet (createOnLogin still running) and no session wallet.
  it('without any wallet says so and shows no mock address or balance', () => {
    state.session = session([]);
    const { container } = render(<LiveWalletCard lang="EN" variant="gradient" />);
    expect(screen.getByText('This account has no wallet yet.')).toBeTruthy();
    expect(container.textContent).not.toMatch(MOCK_ADDR);
    expect(container.textContent).not.toMatch(/\$|USD/);
    expect(screen.queryByTitle(/copy/i)).toBeNull();
  });

  it('with a wallet shows its real address and AVAX balance', () => {
    render(<LiveWalletCard lang="EN" variant="card" address={ADDR} />);
    expect(screen.getByText(/0xAbCd\.\.\.1234/)).toBeTruthy();
    expect(screen.getByText('1.5000')).toBeTruthy();
  });

  it('offers Export key only for the Privy embedded wallet', () => {
    const exportKey = vi.fn();
    const view = render(<LiveWalletCard lang="EN" variant="card" address={ADDR} onExportKey={exportKey} />);
    expect(screen.queryByText('Export key')).toBeNull();
    view.rerender(<LiveWalletCard lang="EN" variant="card" address={ADDR} embedded onExportKey={exportKey} />);
    screen.getByText('Export key').click();
    expect(exportKey).toHaveBeenCalledTimes(1);
  });

  // I3: the mock Deposit modal sends to 0x71C8…, Withdraw/Transfer move mock funds.
  it('on the wallet page the live card offers no mock deposit, withdraw or transfer', () => {
    state.session = session([ADDR.toLowerCase()]);
    render(<MyWalletView lang="EN" />);
    expect(screen.getByText(/Address: 0xabcd\.\.\.1234/)).toBeTruthy();
    for (const label of ['Deposit Now', 'Withdraw', 'Transfer']) {
      expect(screen.getByText(/Address: 0xabcd/).closest('div.rounded-3xl')?.textContent).not.toContain(label);
    }
  });
});
