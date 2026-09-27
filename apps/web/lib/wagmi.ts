// wagmi v2 config: Avalanche Fuji (43113), injected wallets (MetaMask & co).
// NEXT_PUBLIC_FUJI_RPC may point at a local Anvil started with --chain-id 43113.
import { createConfig, http } from 'wagmi';
import { avalancheFuji } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';

export const CHAIN = avalancheFuji;

export const wagmiConfig = createConfig({
  chains: [avalancheFuji],
  connectors: [injected()],
  transports: {
    [avalancheFuji.id]: http(process.env.NEXT_PUBLIC_FUJI_RPC || undefined),
  },
  ssr: true,
});

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig;
  }
}
