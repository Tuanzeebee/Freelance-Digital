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
