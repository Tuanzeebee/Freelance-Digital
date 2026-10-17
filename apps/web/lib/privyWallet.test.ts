import { describe, expect, it } from 'vitest';

import { privyConnector, privyWalletAddress, setPrivyProvider } from './privyWallet';

// Only getProvider is exercised, so the wagmi config plumbing is stubbed out.
const connector = () => privyConnector({ emitter: {}, chains: [], storage: null, transports: {} } as never);

describe('privy connector', () => {
  it('has no provider before one is set', async () => {
    expect(await connector().getProvider()).toBeUndefined();
  });

  it('exposes the provider set via setPrivyProvider', async () => {
    const provider = { request: async () => null } as never;
    setPrivyProvider(provider);
    expect(await connector().getProvider()).toBe(provider);
    setPrivyProvider(undefined);
    expect(await connector().getProvider()).toBeUndefined();
  });

  it('remembers the embedded address only while a provider is set', () => {
    setPrivyProvider({ request: async () => null } as never, '0xAbC');
    expect(privyWalletAddress()).toBe('0xabc');
    setPrivyProvider(undefined, '0xAbC');
    expect(privyWalletAddress()).toBeUndefined();
  });
});
