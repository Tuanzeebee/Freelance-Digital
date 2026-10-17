import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ActiveWallet } from '../../../lib/useActiveWallet';
import MyWalletView from './MyWalletView';

const EMBEDDED = '0xeeee000000000000000000000000000000000001';
const METAMASK = '0xaaaa000000000000000000000000000000000002';
const MOCK_ADDR = /0x71C8/i;
const state = vi.hoisted(() => ({ wallet: {} as ActiveWallet }));

vi.mock('@privy-io/react-auth', () => ({ usePrivy: () => ({}), useWallets: () => ({ ready: true, wallets: [] }) }));
vi.mock('wagmi', () => ({ useBalance: () => ({ data: { value: BigInt('1500000000000000000') } }) }));
vi.mock('../../../lib/useActiveWallet', () => ({ useActiveWallet: () => state.wallet }));

/** Clicks the page-header Deposit button and returns the deposit modal's content. */
function openHeaderDeposit(): HTMLElement {
  fireEvent.click(document.getElementById('btn-wallet-deposit')!);
  return screen.getAllByRole('heading', { name: /Deposit Funds/ }).at(-1)!.closest('div.space-y-6') as HTMLElement;
}

describe('MyWalletView deposit modal', () => {
  beforeEach(() => {
    state.wallet = {};
  });
  afterEach(cleanup);

  it('header Deposit shows the active wallet address, never the mock one', () => {
    state.wallet = { address: METAMASK, kind: 'linked' };
    render(<MyWalletView lang="EN" />);
    const modal = openHeaderDeposit();
    expect(within(modal).getByText(METAMASK)).toBeTruthy();
    expect(within(modal).getByText('Your linked wallet')).toBeTruthy();
    expect(modal.textContent).not.toMatch(MOCK_ADDR);
  });

  it('follows a switch from a linked wallet to the Prova demo wallet', () => {
    state.wallet = { address: METAMASK, kind: 'linked' };
    const view = render(<MyWalletView lang="EN" />);
    openHeaderDeposit();
    state.wallet = { address: EMBEDDED, kind: 'embedded' };
    view.rerender(<MyWalletView lang="EN" />);
    const modal = screen.getAllByRole('heading', { name: /Deposit Funds/ }).at(-1)!.closest('div.space-y-6') as HTMLElement;
    expect(within(modal).getByText(EMBEDDED)).toBeTruthy();
    expect(within(modal).getByText('Prova wallet (embedded) · Fuji demo')).toBeTruthy();
    expect(within(modal).queryByText(METAMASK)).toBeNull();
  });

  it('without a wallet says so, shows no address and cannot confirm a crypto deposit', () => {
    render(<MyWalletView lang="EN" />);
    const modal = openHeaderDeposit();
    expect(within(modal).getByText(/has no wallet to receive into yet/)).toBeTruthy();
    expect(modal.textContent).not.toMatch(MOCK_ADDR);
    expect(within(modal).queryByTitle('Copy Address')).toBeNull();
    expect((within(modal).getByText(/^Confirm .* Deposit$/).closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('never offers an EVM address on Solana', () => {
    state.wallet = { address: METAMASK, kind: 'linked' };
    render(<MyWalletView lang="EN" />);
    const modal = openHeaderDeposit();
    fireEvent.change(within(modal).getByDisplayValue(/Arbitrum One/), { target: { value: 'solana' } });
    expect(within(modal).getByText(/cannot receive on Solana/)).toBeTruthy();
    expect(within(modal).queryByText(METAMASK)).toBeNull();
  });
});
