// Bridges Privy's embedded wallet into wagmi: useEmbeddedWallet() hands the
// EIP-1193 provider over, the connector below serves it.
import type { EIP1193Provider } from '@privy-io/react-auth';
import { injected } from 'wagmi/connectors';

let current: EIP1193Provider | undefined;
let currentAddress: string | undefined;
let waiting: Array<() => void> = [];

export function setPrivyProvider(p: EIP1193Provider | undefined, address?: string) {
  current = p;
  currentAddress = p ? address?.toLowerCase() : undefined;
  if (p) waiting.splice(0).forEach((done) => done());
}

/** Privy restores the embedded wallet a moment after a page load. false: it did not arrive in time. */
export function whenPrivyProvider(timeoutMs = 15_000): Promise<boolean> {
  if (current) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); resolve(true); };
    const timer = setTimeout(() => {
      waiting = waiting.filter((w) => w !== done);
      resolve(false);
    }, timeoutMs);
    waiting.push(done);
  });
}

/** The embedded wallet address once its provider is ready (lowercase); readable outside Privy hooks. */
export function privyWalletAddress(): string | undefined {
  return currentAddress;
}

export const PRIVY_CONNECTOR_ID = 'privy';

export const privyConnector = injected({
  target: () => ({ id: PRIVY_CONNECTOR_ID, name: 'Prova Wallet', provider: () => current as never }),
});
