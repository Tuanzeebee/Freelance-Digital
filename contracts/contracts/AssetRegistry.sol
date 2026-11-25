// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title AssetRegistry
/// @notice Minimal ownership registry for verified digital assets (ADR-001 §2.4).
///         Only assets that passed off-chain detection reach `register` — the
///         chain stores 32-byte commitments, never content or scores.
/// @dev Flow (ADR-001 §2.2): Pha 0 `commit` locks a priority timestamp without
///      revealing content; Pha 2 `register` reveals and activates. Registration
///      is authorized either by the REGISTRAR itself or by anyone carrying an
///      EIP-712 attestation signed by a registrar (user keeps custody).
///      v3 (ADR-063 D5): each registered asset is an ERC-721 token,
///      tokenId = uint256(assetId); standard transfers move ownership and are
///      frozen unless the asset is ACTIVE. tokenURI is empty (ponytail: add a
///      baseURI when NFT marketplaces need metadata).
contract AssetRegistry is ERC721, AccessControl, EIP712 {
    bytes32 public constant REGISTRAR_ROLE = keccak256("REGISTRAR_ROLE");

    enum Status {
        NONE,
        COMMITTED, // reserved: commitments are tracked separately until reveal
        ACTIVE,
        DISPUTED,
        REVOKED
    }

    struct Asset {
        address owner;
        bytes32 contentHash;     // SHA-256 of the canonical bundle
        bytes32 fingerprintRoot; // Merkle root of the winnowing fingerprint set
        string cid;              // IPFS pointer to the (encrypted) bundle
        uint64 committedAt;      // priority timestamp (0 if never committed)
        uint64 registeredAt;
        Status status;
    }

    /// @dev typed data for the oracle attestation ("this asset passed detection")
    bytes32 private constant ATTESTATION_TYPEHASH = keccak256(
        "RegisterAttestation(bytes32 assetId,address owner,bytes32 contentHash,bytes32 fingerprintRoot,bytes32 cidHash,uint256 nonce,uint256 deadline)"
    );

    mapping(bytes32 => Asset) private _assets;        // assetId => Asset
    mapping(bytes32 => uint64) private _commitments;  // commitHash => block.timestamp
    mapping(bytes32 => bool) private _contentHashUsed;

    event AssetCommitted(bytes32 indexed commitHash, uint64 at);
    event AssetRegistered(bytes32 indexed assetId, address indexed owner, bytes32 contentHash, string cid);
    event AssetTransferred(bytes32 indexed assetId, address indexed from, address indexed to);
    event AssetStatusChanged(bytes32 indexed assetId, Status status);

    error AssetAlreadyExists();
    error AssetNotFound();
    error InvalidAssetId();
    error InvalidStatus();
    error ZeroAddress();
    error CommitAlreadyExists();
    error AttestationExpired();
    error InvalidAttestation();

    constructor(address admin) ERC721("Prova Asset", "PROVA") EIP712("AssetRegistry", "1") {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(REGISTRAR_ROLE, admin);
    }

    // ---------------------------------------------------------------------
    // Pha 0 — commit: lock a priority timestamp without revealing content.
    // commitHash = keccak256(abi.encodePacked(contentHash, owner, salt)).
    // Callable by anyone, ~1 SSTORE. First commit wins; re-commit reverts so
    // an attacker cannot reset someone's timestamp.
    // ---------------------------------------------------------------------
    function commit(bytes32 commitHash) external {
        if (_commitments[commitHash] != 0) revert CommitAlreadyExists();
        uint64 at = uint64(block.timestamp);
        _commitments[commitHash] = at;
        emit AssetCommitted(commitHash, at);
    }

    // ---------------------------------------------------------------------
    // Pha 2 — register, only after detection PASS. Two authorization paths:
    //   1. msg.sender holds REGISTRAR_ROLE (backend sends the tx), or
    //   2. `attestation` is an EIP-712 signature by a registrar (anyone —
    //      the owner or a relayer — can carry it; nonce+deadline stop replay).
    // If a matching commit exists for `salt`, its timestamp is preserved as
    // committedAt and the commitment is consumed.
    // ---------------------------------------------------------------------
    function register(
        bytes32 assetId,
        address owner,
        bytes32 contentHash,
        bytes32 fingerprintRoot,
        string calldata cid,
        bytes32 salt,
        uint256 nonce,
        uint256 deadline,
        bytes calldata attestation
    ) external {
        if (owner == address(0)) revert ZeroAddress();
        if (assetId != keccak256(abi.encodePacked(contentHash, owner))) revert InvalidAssetId();
        if (_assets[assetId].status != Status.NONE || _contentHashUsed[contentHash]) {
            revert AssetAlreadyExists();
        }

        // Replay is prevented structurally: the digest is bound to assetId,
        // and an assetId can only ever register once (checked above), on this
        // chain (EIP-712 domain includes chainId). deadline bounds how long a
        // leaked attestation stays usable before registration.
        if (!hasRole(REGISTRAR_ROLE, msg.sender)) {
            if (block.timestamp > deadline) revert AttestationExpired();
            bytes32 digest = _hashTypedDataV4(
                keccak256(
                    abi.encode(
                        ATTESTATION_TYPEHASH,
                        assetId,
                        owner,
                        contentHash,
                        fingerprintRoot,
                        keccak256(bytes(cid)),
                        nonce,
                        deadline
                    )
                )
            );
            address signer = ECDSA.recover(digest, attestation);
            if (!hasRole(REGISTRAR_ROLE, signer)) revert InvalidAttestation();
        }

        uint64 committedAt = 0;
        bytes32 commitHash = keccak256(abi.encodePacked(contentHash, owner, salt));
        if (_commitments[commitHash] != 0) {
            committedAt = _commitments[commitHash];
            delete _commitments[commitHash];
        }

        _contentHashUsed[contentHash] = true;
        _assets[assetId] = Asset({
            owner: owner,
            contentHash: contentHash,
            fingerprintRoot: fingerprintRoot,
            cid: cid,
            committedAt: committedAt,
            registeredAt: uint64(block.timestamp),
            status: Status.ACTIVE
        });
        emit AssetRegistered(assetId, owner, contentHash, cid);
        // _mint, not _safeMint: no onERC721Received callback inside register (no reentrancy surface).
        _mint(owner, uint256(assetId));
    }

    // ---------------------------------------------------------------------
    // Ownership operations: standard ERC-721 transfers, routed through _update.
    // ---------------------------------------------------------------------
    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        bytes32 assetId = bytes32(tokenId);
        Asset storage a = _assets[assetId];
        // Mint happens inside register after status is ACTIVE; every later move needs ACTIVE.
        if (_ownerOf(tokenId) != address(0) && a.status != Status.ACTIVE) revert InvalidStatus();
        from = super._update(to, tokenId, auth);
        if (from != address(0)) {
            a.owner = to;
            emit AssetTransferred(assetId, from, to);
        }
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    function flagDispute(bytes32 assetId) external onlyRole(REGISTRAR_ROLE) {
        Asset storage a = _assets[assetId];
        if (a.status == Status.NONE) revert AssetNotFound();
        if (a.status != Status.ACTIVE) revert InvalidStatus();
        a.status = Status.DISPUTED;
        emit AssetStatusChanged(assetId, Status.DISPUTED);
    }

    function resolveDispute(bytes32 assetId, Status outcome) external onlyRole(REGISTRAR_ROLE) {
        Asset storage a = _assets[assetId];
        if (a.status == Status.NONE) revert AssetNotFound();
        if (a.status != Status.DISPUTED) revert InvalidStatus();
        if (outcome != Status.ACTIVE && outcome != Status.REVOKED) revert InvalidStatus();
        a.status = outcome;
        emit AssetStatusChanged(assetId, outcome);
    }

    // ---------------------------------------------------------------------
    // Views — free for third parties
    // ---------------------------------------------------------------------

    /// @notice Prove ownership of exact content. Returns (owner, since) for
    ///         ACTIVE/DISPUTED assets whose contentHash matches; zeroes otherwise.
    ///         `since` is the commit timestamp when one exists (earliest proof).
    function verifyOwnership(bytes32 assetId, bytes32 contentHash)
        external
        view
        returns (address owner, uint64 since)
    {
        Asset storage a = _assets[assetId];
        bool valid = (a.status == Status.ACTIVE || a.status == Status.DISPUTED)
            && a.contentHash == contentHash;
        if (!valid) return (address(0), 0);
        return (a.owner, a.committedAt != 0 ? a.committedAt : a.registeredAt);
    }

    function getAsset(bytes32 assetId) external view returns (Asset memory) {
        return _assets[assetId];
    }

    function commitTimestamp(bytes32 commitHash) external view returns (uint64) {
        return _commitments[commitHash];
    }
}
