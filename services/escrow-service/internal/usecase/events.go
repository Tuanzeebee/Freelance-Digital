package usecase

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
)

// Routing keys escrow-service publishes (fdasmart.events, via outbox).
const (
	TopicEscrowCreated    = "escrow.created"
	TopicEscrowFunded     = "escrow.funded"
	TopicEscrowCancelled  = "escrow.cancelled"
	TopicEscrowExpired    = "escrow.expired"
	TopicPaymentCompleted = "payment.completed"
	// TopicBillingPaymentReceived hands a plan invoice transfer to billing-service (ADR-048 §3).
	TopicBillingPaymentReceived = "billing.payment.received"
	TopicChainSubmitted         = "payment.chain_submitted"
	// consumed from blockchain-service
	TopicChainConfirmed = "payment.chain_confirmed"
	TopicChainRejected  = "payment.chain_rejected"

	// ADR-054: testnet wallet sandbox.
	TopicSandboxChanged   = "account.sandbox_changed"
	TopicQuoteRequested   = "escrow.quote_requested"
	TopicQuoteSigned      = "escrow.quote_signed"
	TopicEscrowLookup     = "payment.escrow_lookup"
	TopicDealFunded       = "payment.escrow_funded"
	TopicChainCommand     = "chain.command"
	TopicChainCommandDone = "chain.command_result"
)

// Payment methods accepted by POST /orders (Ke_hoach §8.1).
const (
	MethodVietQR       = "vietqr"
	MethodFujiNative   = "avalanche_fuji_native"
	MethodEVMEscrow    = "evm_escrow" // ProvaEscrow, sandbox accounts only (ADR-054)
	providerFuji       = "fuji"
	providerEVMEscrow  = "evm_escrow"
	eventSchemaVersion = 1
)

func methodOf(r entity.Rail) string {
	if r == entity.RailOnchainWallet {
		return MethodFujiNative
	}
	return MethodVietQR
}

func enqueue(ctx context.Context, tx OrderTx, key string, v any) error {
	body, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("usecase.enqueue %s: %w", key, err)
	}
	return tx.Enqueue(ctx, queue.ExchangePlatformEvents, key, body)
}

// orderEvent is the small payload of escrow.created/cancelled/expired/funded.
type orderEvent struct {
	EventID           string     `json:"event_id"`
	SchemaVersion     int        `json:"schema_version"`
	OrderID           string     `json:"order_id"`
	BuyerID           string     `json:"buyer_id"`
	SellerID          string     `json:"seller_id"`
	AssetID           string     `json:"asset_id"`
	PaymentRail       string     `json:"payment_rail"`
	Currency          string     `json:"currency"`
	Amount            string     `json:"amount"`
	ClaimWindowEndsAt *time.Time `json:"claim_window_ends_at,omitempty"`
	OccurredAt        time.Time  `json:"occurred_at"`
}

func newOrderEvent(o *entity.Order, now time.Time) orderEvent {
	return orderEvent{EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion, OrderID: o.ID.String(),
		BuyerID: o.BuyerID.String(), SellerID: o.SellerID.String(), AssetID: o.AssetID.String(),
		PaymentRail: string(o.Rail), Currency: string(o.Currency), Amount: o.Amount.String(),
		ClaimWindowEndsAt: o.ClaimWindowEndsAt, OccurredAt: now.UTC()}
}

// paymentCompleted is the Ke_hoach §10.3 contract asset-service consumes
// (commerce_usecase.go): branch on payment_rail, amounts per rail only.
type paymentCompleted struct {
	EventID               string  `json:"event_id"`
	SchemaVersion         int     `json:"schema_version"`
	OrderID               string  `json:"order_id"`
	PaymentAttemptID      string  `json:"payment_attempt_id"`
	BuyerID               string  `json:"buyer_id"`
	SellerID              string  `json:"seller_id"`
	AssetID               string  `json:"asset_id"`
	AssetVersion          int     `json:"asset_version"`
	PaymentRail           string  `json:"payment_rail"`
	PaymentMethod         string  `json:"payment_method"`
	AmountVND             *int64  `json:"amount_vnd"`
	AmountWei             *string `json:"amount_wei"`
	ChainID               *int64  `json:"chain_id"`
	ProviderTransactionID *string `json:"provider_transaction_id"`
	TxHash                *string `json:"tx_hash"`
	PaidAt                string  `json:"paid_at"`
	// ADR-050: the license this payment buys; omitted for a legacy order.
	LicenseTier     string     `json:"license_tier,omitempty"`
	LicenseSlots    *int       `json:"license_slots,omitempty"`
	ProjectName     string     `json:"project_name,omitempty"`
	TermsVersion    string     `json:"terms_version,omitempty"`
	TermsAcceptedAt *time.Time `json:"terms_accepted_at,omitempty"`
}

func newPaymentCompleted(o *entity.Order, paymentID uuid.UUID, in entity.IncomingPayment, now time.Time) paymentCompleted {
	e := paymentCompleted{EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion, OrderID: o.ID.String(),
		PaymentAttemptID: paymentID.String(), BuyerID: o.BuyerID.String(), SellerID: o.SellerID.String(),
		AssetID: o.AssetID.String(), AssetVersion: o.AssetVersion, PaymentRail: string(o.Rail),
		PaymentMethod: methodOf(o.Rail), PaidAt: now.UTC().Format(time.RFC3339),
		LicenseTier: o.LicenseTier, LicenseSlots: o.LicenseSlots, ProjectName: o.ProjectName,
		TermsVersion: o.TermsVersion, TermsAcceptedAt: o.TermsAcceptedAt}
	txn := in.TxnID
	if o.Rail == entity.RailOnchainWallet {
		wei, chain := o.Amount.String(), o.ChainID
		e.AmountWei, e.ChainID, e.TxHash = &wei, &chain, &txn
	} else {
		vnd := o.Amount.Int64() // VND amounts are far below int64
		e.AmountVND, e.ProviderTransactionID = &vnd, &txn
	}
	return e
}

// chainSubmitted is what blockchain-service verifies (payment.Submitted).
type chainSubmitted struct {
	EventID           string    `json:"event_id"`
	SchemaVersion     int       `json:"schema_version"`
	OrderID           string    `json:"order_id"`
	ChainID           int64     `json:"chain_id"`
	TxHash            string    `json:"tx_hash"`
	ExpectedFrom      string    `json:"expected_from"`
	ExpectedTo        string    `json:"expected_to"`
	ExpectedAmountWei string    `json:"expected_amount_wei"`
	ExpectedData      string    `json:"expected_data"`
	ExpiresAt         time.Time `json:"expires_at"`
}

func refHex(ref []byte) string { return "0x" + hex.EncodeToString(ref) }

// billingPayment is the payload of billing.payment.received: the authenticated bank transfer only,
// never the payer's account or name (they stay sealed in escrow.payments).
type billingPayment struct {
	Provider    string    `json:"provider"`
	TxnID       string    `json:"txn_id"`
	PaymentCode string    `json:"payment_code"`
	AmountVND   int64     `json:"amount_vnd"`
	ReceivedAt  time.Time `json:"received_at"`
}
