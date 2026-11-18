import { describe, expect, it } from 'vitest';

import { roleChanges } from './adminQuery';
import { isSandbox, TOPUP_PACKS, topupFailure, txUrl, walletFailure } from './sandboxWallet';

describe('sandbox wallet helpers', () => {
  it('isSandbox needs the SANDBOX role', () => {
    expect(isSandbox({ roles: ['CLIENT', 'SANDBOX'] })).toBe(true);
    expect(isSandbox({ roles: ['ADMIN'] })).toBe(false);
    expect(isSandbox({})).toBe(false);
    expect(isSandbox(null)).toBe(false);
  });

  it('an admin can grant and remove SANDBOX', () => {
    expect(roleChanges(['CLIENT'], ['CLIENT', 'SANDBOX'])).toEqual({ add: ['SANDBOX'], remove: [] });
    expect(roleChanges(['CLIENT', 'SANDBOX'], ['CLIENT'])).toEqual({ add: [], remove: ['SANDBOX'] });
  });

  it('offers the packs the server accepts', () => {
    expect(TOPUP_PACKS.map((p) => [p.id, p.wei])).toEqual([['small', '50000000000000000'], ['large', '100000000000000000']]);
  });

  it('links to the explorer of a known testnet only', () => {
    expect(txUrl(43113, '0xabc')).toBe('https://testnet.snowtrace.io/tx/0xabc');
    expect(txUrl(11155111, '0xabc')).toBe('https://sepolia.etherscan.io/tx/0xabc');
    expect(txUrl(31337, '0xabc')).toBeNull();
    expect(txUrl(43113, '')).toBeNull();
  });

  it('finds the reason nested in a wallet error', () => {
    const nested = (cause: unknown) => ({ name: 'ContractFunctionExecutionError', cause: { name: 'Wrapper', cause } });
    expect(walletFailure(nested({ name: 'UserRejectedRequestError' }))).toBe('rejected');
    expect(walletFailure(nested({ code: 4001 }))).toBe('rejected');
    expect(walletFailure(nested({ name: 'InsufficientFundsError' }))).toBe('funds');
    expect(walletFailure(nested({ message: 'insufficient funds for gas * price + value' }))).toBe('funds');
    expect(walletFailure(nested({ data: { errorName: 'QuoteExpired' } }))).toBe('quote_expired');
    expect(walletFailure(nested({ data: { errorName: 'DealExists' } }))).toBe('already_paid');
    expect(walletFailure(nested({ data: { errorName: 'EnforcedPause' } }))).toBe('paused');
    expect(walletFailure(nested({ data: { errorName: 'BadQuote' } }))).toBe('bad_quote');
    expect(walletFailure(new Error('boom'))).toBeNull();
    expect(walletFailure(null)).toBeNull();
  });

  it('never mentions money in a failed top-up', () => {
    for (const r of ['FAUCET_LOW', 'BALANCE_ENOUGH', 'FAUCET_DISABLED', 'OTHER', undefined]) {
      expect(topupFailure('VN', r)).not.toMatch(/VND|₫|đồng/);
    }
  });
});
