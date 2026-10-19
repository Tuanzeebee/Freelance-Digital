import { PRIVY_ENABLED } from './privy';
import { useSession } from './session';
import { useEmbeddedWallet } from './useEmbeddedWallet';

export interface ActiveWallet {
  address?: `0x${string}`;
  /** 'embedded' = the Privy wallet (Fuji demo, export works); 'linked' = any other wallet on the account. */
  kind?: 'embedded' | 'linked';
}

// Privy hooks throw without PrivyProvider; PRIVY_ENABLED is fixed at build time,
// so picking the hook once keeps the call order stable.
const useEmbeddedAddress: () => string | undefined = PRIVY_ENABLED ? () => useEmbeddedWallet().address : () => undefined;

/**
 * The wallet the account acts with: the primary wallet the access token carries
 * (what payments and asset ownership use), else the embedded wallet (a token
 * minted before it was attached, or wallet-only mode), else any linked wallet.
 */
export function useActiveWallet(): ActiveWallet {
  const embedded = useEmbeddedAddress()?.toLowerCase();
  const session = useSession();
  const address = session?.wallet?.toLowerCase() ?? embedded ?? session?.wallets[0];
  if (!address) return {};
  return { address: address as `0x${string}`, kind: address === embedded ? 'embedded' : 'linked' };
}
