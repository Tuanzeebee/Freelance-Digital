// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AssetRegistry
/// @notice Registers digital freelance assets on-chain with provenance metadata.
/// @dev Deployed on Avalanche network (Fuji testnet: 43113, Mainnet: 43114)
contract AssetRegistry {
    struct Asset {
        address owner;
        string cid;        // IPFS content identifier
        bytes32 fingerprint; // off-chain similarity fingerprint
        uint64 createdAt;
    }

    mapping(bytes32 => Asset) public assets;

    event AssetRegistered(bytes32 indexed id, address indexed owner, string cid);
    event AssetTransferred(bytes32 indexed id, address indexed from, address indexed to);

    error AssetAlreadyExists();
    error AssetNotFound();
    error NotOwner();

    function register(bytes32 id, string calldata cid, bytes32 fingerprint) external {
        if (assets[id].owner != address(0)) revert AssetAlreadyExists();
        assets[id] = Asset({
            owner: msg.sender,
            cid: cid,
            fingerprint: fingerprint,
            createdAt: uint64(block.timestamp)
        });
        emit AssetRegistered(id, msg.sender, cid);
    }

    function transfer(bytes32 id, address to) external {
        Asset storage a = assets[id];
        if (a.owner == address(0)) revert AssetNotFound();
        if (a.owner != msg.sender) revert NotOwner();
        address prev = a.owner;
        a.owner = to;
        emit AssetTransferred(id, prev, to);
    }
}
