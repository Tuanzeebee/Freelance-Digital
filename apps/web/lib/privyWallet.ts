// Bridges Privy's embedded wallet into wagmi: useEmbeddedWallet() hands the
// EIP-1193 provider over, the connector below serves it.
import type { EIP1193Provider } from '@privy-io/react-auth';
import { injected } from 'wagmi/connectors';

let current: EIP1193Provider | undefined;
let currentAddress: string | undefined;

export function setPrivyProvider(p: EIP1193Provider | undefined, address?: string) {
  current = p;
  currentAddress = p ? address?.toLowerCase() : undefined;
}

/** The embedded wallet address once its provider is ready (lowercase); readable outside Privy hooks. */
export function privyWalletAddress(): string | undefined {
  return currentAddress;
}

export const PRIVY_CONNECTOR_ID = 'privy';

export const privyConnector = injected({
  target: () => ({ id: PRIVY_CONNECTOR_ID, name: 'Prova Wallet', provider: () => current as never }),
});
