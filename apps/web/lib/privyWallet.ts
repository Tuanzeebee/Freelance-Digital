// Bridges Privy's embedded wallet into wagmi: useEmbeddedWallet() hands the
// EIP-1193 provider over, the connector below serves it.
import type { EIP1193Provider } from '@privy-io/react-auth';
import { injected } from 'wagmi/connectors';

let current: EIP1193Provider | undefined;

export function setPrivyProvider(p: EIP1193Provider | undefined) {
  current = p;
}

export const privyConnector = injected({
  target: () => ({ id: 'privy', name: 'Prova Wallet', provider: () => current as never }),
});
