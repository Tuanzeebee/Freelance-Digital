import { describe, expect, it } from 'vitest';

import { pickWallets } from './wallets';

describe('pickWallets', () => {
  it('keeps only MetaMask, OKX and Core, matched by EIP-6963 rdns', () => {
    const connectors = [{ id: 'injected' }, { id: 'app.phantom' }, { id: 'app.core.extension' }, { id: 'io.metamask' }];
    const picked = pickWallets(connectors);
    expect(picked.map((p) => p.wallet.id)).toEqual(['metamask', 'okx', 'core']);
    expect(picked.map((p) => p.connector?.id)).toEqual(['io.metamask', undefined, 'app.core.extension']);
  });
});
