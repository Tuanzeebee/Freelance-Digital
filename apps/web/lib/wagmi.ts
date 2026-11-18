// wagmi v2 config: Avalanche Fuji (43113), injected wallets (MetaMask & co).
// NEXT_PUBLIC_FUJI_RPC may point at a local Anvil started with --chain-id 43113.
import { createConfig, http } from 'wagmi';
import { avalancheFuji } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';

import { privyConnector } from './privyWallet';
import { walletProvider, SUPPORTED_WALLETS } from './wallets';

export const CHAIN = avalancheFuji;

export const wagmiConfig = createConfig({
  chains: [avalancheFuji],
  connectors: [injected(), ...SUPPORTED_WALLETS.map(wallet => injected({
    target: () => ({ id: `prova-${wallet.id}`, name: wallet.name, provider: () => walletProvider(wallet.id) as never }),
  })), privyConnector],
  transports: {
    [avalancheFuji.id]: http(process.env.NEXT_PUBLIC_FUJI_RPC || undefined),
  },
  ssr: true,
  // Reads go straight to the node: a local Anvil has no Multicall3 to batch through.
  batch: { multicall: false },
});

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig;
  }
}
