// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ProvaEscrow
/// @notice Testnet-only escrow for sandbox asset orders (ADR-054). It holds
///         tokens without market value and refuses to deploy on any other chain.
/// @dev Prova cannot send escrowed funds to an arbitrary address: money leaves
///      only to the buyer and seller fixed at deposit, or as a fee to
///      `feeRecipient`. Authorized roles still decide the timing and the split
///      of release/refund within the remaining balance.
contract ProvaEscrow is AccessControl, EIP712, ReentrancyGuard, Pausable {
    enum Status {
        NONE,
        FUNDED,
        CLOSED
    }

    struct Deal {
        address buyer;
        address seller;
        uint128 amount;
        uint128 released; // paid to the seller plus fees
        uint128 refunded; // paid back to the buyer
        uint64 fundedAt;
        Status status;
    }

    bytes32 public constant QUOTE_SIGNER_ROLE = keccak256("QUOTE_SIGNER_ROLE");
    bytes32 public constant ARBITER_ROLE = keccak256("ARBITER_ROLE");
    bytes32 private constant QUOTE_TYPEHASH =
        keccak256("Quote(bytes32 orderRef,address buyer,address seller,uint256 amount,uint256 deadline)");

    uint64 public immutable RECLAIM_DELAY;

    address public feeRecipient;
    mapping(bytes32 orderRef => Deal) public deals;
    mapping(bytes32 commandId => bool) public commandUsed;

    event Deposited(bytes32 indexed orderRef, address indexed buyer, address indexed seller, uint256 amount);
    event Released(bytes32 indexed orderRef, bytes32 commandId, uint256 sellerAmount, uint256 fee);
    event Refunded(bytes32 indexed orderRef, bytes32 commandId, uint256 amount);
    event Reclaimed(bytes32 indexed orderRef, uint256 amount);
    event FeeRecipientChanged(address indexed feeRecipient);

    error UnsupportedChain();
    error ZeroAddress();
    error BadQuote();
    error QuoteExpired();
    error WrongValue();
    error DealExists();
    error DealNotFunded();
    error CommandUsed();
    error ExceedsBalance();
    error ZeroAmount();
    error NotBuyer();
    error TooEarly();
    error AlreadySettled();

    constructor(address admin, address quoteSigner, address arbiter, address feeRecipient_, uint64 reclaimDelay)
        EIP712("ProvaEscrow", "1")
    {
        // Fuji, Sepolia, local Hardhat/Anvil. The testnet boundary lives in the bytecode.
        if (block.chainid != 43113 && block.chainid != 11155111 && block.chainid != 31337) {
            revert UnsupportedChain();
        }
        if (admin == address(0) || quoteSigner == address(0) || arbiter == address(0) || feeRecipient_ == address(0)) {
            revert ZeroAddress();
        }
        RECLAIM_DELAY = reclaimDelay;
        feeRecipient = feeRecipient_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(QUOTE_SIGNER_ROLE, quoteSigner);
        _grantRole(ARBITER_ROLE, arbiter);
    }

    /// @notice Pays an order into escrow against a quote signed by Prova.
    function deposit(bytes32 orderRef, address seller, uint256 amount, uint256 deadline, bytes calldata sig)
        external
        payable
        whenNotPaused
        nonReentrant
    {
        if (block.timestamp > deadline) revert QuoteExpired();
        if (seller == address(0)) revert ZeroAddress();
        if (amount == 0 || amount > type(uint128).max || msg.value != amount) revert WrongValue();
        if (deals[orderRef].status != Status.NONE) revert DealExists();

        bytes32 digest =
            _hashTypedDataV4(keccak256(abi.encode(QUOTE_TYPEHASH, orderRef, msg.sender, seller, amount, deadline)));
        (address signer, ECDSA.RecoverError recoverError, bytes32 errorArg) = ECDSA.tryRecover(digest, sig);
        if (recoverError != ECDSA.RecoverError.NoError || errorArg != bytes32(0)) revert BadQuote();
        if (!hasRole(QUOTE_SIGNER_ROLE, signer)) revert BadQuote();

        deals[orderRef] = Deal({
            buyer: msg.sender,
            seller: seller,
            amount: uint128(amount),
            released: 0,
            refunded: 0,
            fundedAt: uint64(block.timestamp),
            status: Status.FUNDED
        });
        emit Deposited(orderRef, msg.sender, seller, amount);
    }

    /// @notice Pays the seller and the platform fee. Called once for the main
    ///         payout and again for the holdback.
    /// @dev ponytail: after the first release the rest is the arbiter's call; a
    ///      dead relayer strands testnet holdback. No claimHoldback: it would
    ///      break holdback pinning on violations (ADR-006).
    function release(bytes32 orderRef, bytes32 commandId, uint256 sellerAmount, uint256 fee)
        external
        onlyRole(ARBITER_ROLE)
        nonReentrant
    {
        uint256 total = sellerAmount + fee;
        Deal storage deal = _spend(orderRef, commandId, total);
        deal.released += uint128(total);
        _closeIfEmpty(deal);
        emit Released(orderRef, commandId, sellerAmount, fee);

        if (sellerAmount > 0) Address.sendValue(payable(deal.seller), sellerAmount);
        if (fee > 0) Address.sendValue(payable(feeRecipient), fee);
    }

    /// @notice Returns money to the buyer who deposited it.
    function refund(bytes32 orderRef, bytes32 commandId, uint256 amount)
        external
        onlyRole(ARBITER_ROLE)
        nonReentrant
    {
        Deal storage deal = _spend(orderRef, commandId, amount);
        deal.refunded += uint128(amount);
        _closeIfEmpty(deal);
        emit Refunded(orderRef, commandId, amount);

        Address.sendValue(payable(deal.buyer), amount);
    }

    /// @notice Lets the buyer take everything back when Prova never acted.
    function reclaim(bytes32 orderRef) external nonReentrant {
        Deal storage deal = deals[orderRef];
        if (deal.status != Status.FUNDED) revert DealNotFunded();
        if (msg.sender != deal.buyer) revert NotBuyer();
        if (deal.released != 0 || deal.refunded != 0) revert AlreadySettled();
        if (block.timestamp < uint256(deal.fundedAt) + RECLAIM_DELAY) revert TooEarly();

        uint256 amount = deal.amount;
        deal.refunded = deal.amount;
        deal.status = Status.CLOSED;
        emit Reclaimed(orderRef, amount);

        Address.sendValue(payable(deal.buyer), amount);
    }

    function setFeeRecipient(address feeRecipient_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (feeRecipient_ == address(0)) revert ZeroAddress();
        feeRecipient = feeRecipient_;
        emit FeeRecipientChanged(feeRecipient_);
    }

    /// @notice Stops new deposits only. Refund and reclaim always stay open.
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function _spend(bytes32 orderRef, bytes32 commandId, uint256 total) private returns (Deal storage deal) {
        deal = deals[orderRef];
        if (deal.status != Status.FUNDED) revert DealNotFunded();
        if (commandUsed[commandId]) revert CommandUsed();
        if (total == 0) revert ZeroAmount();
        if (total > uint256(deal.amount) - deal.released - deal.refunded) revert ExceedsBalance();
        commandUsed[commandId] = true;
    }

    function _closeIfEmpty(Deal storage deal) private {
        if (uint256(deal.released) + deal.refunded == deal.amount) deal.status = Status.CLOSED;
    }
}
