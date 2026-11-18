// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ProvaEscrow} from "../ProvaEscrow.sol";

/// @notice Test-only attacker: re-enters the escrow when it receives money.
contract ReentrantSeller {
    ProvaEscrow public immutable escrow;
    bytes32 public orderRef;
    bytes32 public commandId;
    bool public attackReclaim;

    constructor(ProvaEscrow escrow_) {
        escrow = escrow_;
    }

    function arm(bytes32 orderRef_, bytes32 commandId_, bool attackReclaim_) external {
        orderRef = orderRef_;
        commandId = commandId_;
        attackReclaim = attackReclaim_;
    }

    /// @notice Lets this contract act as a buyer in reclaim tests.
    function depositAsBuyer(bytes32 ref, address seller, uint256 amount, uint256 deadline, bytes calldata sig)
        external
        payable
    {
        escrow.deposit{value: msg.value}(ref, seller, amount, deadline, sig);
    }

    function reclaimAsBuyer(bytes32 ref) external {
        escrow.reclaim(ref);
    }

    receive() external payable {
        if (attackReclaim) {
            escrow.reclaim(orderRef);
        } else {
            escrow.release(orderRef, commandId, 1, 0);
        }
    }
}
