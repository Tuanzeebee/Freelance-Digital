package usecase

import (
	"errors"
	"strings"

	"github.com/google/uuid"
)

// Errors the HTTP handler maps onto status codes.
var (
	ErrValidation       = errors.New("validation failed")
	ErrOfferUnavailable = errors.New("asset is not listed for sale")
	ErrSelfPurchase     = errors.New("buyer cannot purchase their own asset")
	ErrRailUnavailable  = errors.New("this payment method is not available for the asset")
	ErrWalletRequired   = errors.New("a linked, verified wallet is required for wallet payment")
	ErrAlreadyPurchased = errors.New("buyer already purchased this asset")
	ErrNotFound         = errors.New("order not found")
	ErrForbidden        = errors.New("not allowed for this order")
	ErrPartyAdmin       = errors.New("an admin who is the buyer or seller cannot settle this order")
	ErrInvalidState     = errors.New("order is not in a state that allows this operation")
	ErrTxAlreadyUsed    = errors.New("transaction hash already reported for another order")
	// Phase 5 — money out
	ErrStepUpRequired       = errors.New("sign in again with your 2FA code to change payout accounts")
	ErrPayoutAccountMissing = errors.New("the seller has no payout account for this currency yet")
	ErrRefundExceedsPayment = errors.New("refunds would exceed what the buyer paid")
	// ADR-038 — provider executor
	ErrProviderManaged = errors.New("payouts are executed by the escrow provider, not marked by hand")
	ErrSameActor       = errors.New("this admin may not take this step (caused the command, or proposed the resolution)")
	// ADR-053 — post-release claims
	ErrClaimWindowOver     = errors.New("the post-release claim period has ended")
	ErrNoHoldback          = errors.New("nothing is held back on this order any more")
	ErrAlreadyClaimed      = errors.New("this order already has a post-release claim")
	ErrUsePostReleaseClaim = errors.New("the order is completed: report the problem as a post-release claim")
	// ADR-054 — testnet wallet sandbox
	ErrSandboxRequired     = errors.New("this payment method is only open to sandbox accounts")
	ErrSellerWalletMissing = errors.New("the seller has no wallet to receive testnet payments yet")
	ErrChainManaged        = errors.New("this payment is executed on chain by the relayer, not marked by hand")
	ErrTopupQuota          = errors.New("the daily testnet top-up limit is reached")
	ErrTopupInvalid        = errors.New("this top-up link is not valid")
)

func trimmed(s string) string { return strings.TrimSpace(s) }

// OrderOpenError: the buyer has an open order for the asset on another rail.
// They cancel it or pay it; a rail is never switched on an existing order.
type OrderOpenError struct {
	OrderID uuid.UUID
}

func (e *OrderOpenError) Error() string { return "an open order on another payment method exists" }
