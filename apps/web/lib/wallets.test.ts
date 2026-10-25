import { describe, expect, it } from 'vitest';

import { legacyWalletProvider, pickWallets } from './wallets';

describe('pickWallets', () => {
  it('prefers a discovered OKX provider and falls back only to its installed dedicated connector', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'okxwallet');
    Object.defineProperty(window, 'okxwallet', { configurable: true, value: { request: () => Promise.resolve([]) } });
    try {
      const fallback = { id: 'prova-okx' };
      const discovered = { id: 'com.okex.wallet' };
      expect(pickWallets([fallback])[1].connector).toBe(fallback);
      expect(pickWallets([fallback, discovered])[1].connector).toBe(discovered);
    } finally {
      if (descriptor) Object.defineProperty(window, 'okxwallet', descriptor);
      else Reflect.deleteProperty(window, 'okxwallet');
    }
    expect(pickWallets([{ id: 'prova-okx' }])[1].connector).toBeUndefined();
  });
  it('targets OKX and Core separately when they expose dedicated legacy providers', () => {
    const okx = { request: () => Promise.resolve([]) };
    const core = { request: () => Promise.resolve([]) };
    expect(legacyWalletProvider('okx', { okxwallet: okx, ethereum: core })).toBe(okx);
    expect(legacyWalletProvider('core', { avalanche: core, ethereum: okx })).toBe(core);
    expect(legacyWalletProvider('okx', { ethereum: core })).toBeUndefined();
    expect(legacyWalletProvider('core', { ethereum: okx })).toBeUndefined();
  });
  it('does not mistake another wallet for MetaMask just because it has isMetaMask', () => {
    expect(legacyWalletProvider('metamask', { ethereum: { request: () => {}, isMetaMask: true, isOkxWallet: true } })).toBeUndefined();
  });
  it('keeps only MetaMask, OKX and Core, matched by EIP-6963 rdns', () => {
    const connectors = [{ id: 'injected' }, { id: 'app.phantom' }, { id: 'app.core.extension' }, { id: 'io.metamask' }];
    const picked = pickWallets(connectors);
    expect(picked.map((p) => p.wallet.id)).toEqual(['metamask', 'okx', 'core']);
    expect(picked.map((p) => p.connector?.id)).toEqual(['io.metamask', undefined, 'app.core.extension']);
  });
});
