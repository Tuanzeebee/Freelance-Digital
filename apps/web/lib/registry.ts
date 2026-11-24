import { createPublicClient, http } from 'viem';
import { avalancheFuji } from 'viem/chains';

// The two AssetRegistry.sol functions the web app calls (contracts/contracts/AssetRegistry.sol).
export const assetRegistryAbi = [
  {
    type: 'function',
    name: 'register',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'assetId', type: 'bytes32' },
      { name: 'owner', type: 'address' },
      { name: 'contentHash', type: 'bytes32' },
      { name: 'fingerprintRoot', type: 'bytes32' },
      { name: 'cid', type: 'string' },
      { name: 'salt', type: 'bytes32' },
      { name: 'nonce', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
      { name: 'attestation', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'verifyOwnership',
    stateMutability: 'view',
    inputs: [
      { name: 'assetId', type: 'bytes32' },
      { name: 'contentHash', type: 'bytes32' },
    ],
    outputs: [
      { name: 'owner', type: 'address' },
      { name: 'since', type: 'uint64' },
    ],
  },
] as const;

// Plain viem client: public pages have no WagmiProvider (ADR-056 keeps the wallet stack lazy).
const fuji = createPublicClient({ chain: avalancheFuji, transport: http(process.env.NEXT_PUBLIC_FUJI_RPC || undefined) });

/** AssetRegistry.verifyOwnership read straight from the chain: [owner, since]. */
export function readOwnership(contract: `0x${string}`, assetId: `0x${string}`, contentHash: `0x${string}`) {
  return fuji.readContract({ address: contract, abi: assetRegistryAbi, functionName: 'verifyOwnership', args: [assetId, contentHash] });
}
