package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// SandboxSettings configure the testnet wallet module (ADR-054). escrow-service
// holds no key: blockchain-service signs quotes and sends transactions.
type SandboxSettings struct {
	Enabled  bool
	ChainID  int64
	Contract string
}

// EscrowPayment is what the browser passes to ProvaEscrow.deposit. Signature
// is empty until blockchain-service has signed the quote; the web keeps polling.
type EscrowPayment struct {
	Method    string    `json:"method"`
	ChainID   int64     `json:"chain_id"`
	Contract  string    `json:"contract"`
	OrderRef  string    `json:"order_ref"`
	Buyer     string    `json:"buyer"`
	Seller    string    `json:"seller"`
	AmountWei string    `json:"amount_wei"`
	Deadline  int64     `json:"deadline"` // unix seconds, as signed
	Signature string    `json:"signature"`
	ExpiresAt time.Time `json:"expires_at"`
}

// SandboxUsecase keeps the projection of who has the SANDBOX role.
type SandboxUsecase struct{ store *repository.Store }

// NewSandboxUsecase returns a SandboxUsecase.
func NewSandboxUsecase(store *repository.Store) *SandboxUsecase { return &SandboxUsecase{store: store} }

// Apply handles account.sandbox_changed.
func (u *SandboxUsecase) Apply(ctx context.Context, payload []byte) error {
	var e struct {
		AccountID uuid.UUID `json:"account_id"`
		Sandbox   bool      `json:"sandbox"`
		At        time.Time `json:"at"`
	}
	if err := json.Unmarshal(payload, &e); err != nil || e.AccountID == uuid.Nil || e.At.IsZero() {
		return fmt.Errorf("SandboxUsecase.Apply: %w: bad payload", queue.ErrPermanent)
	}
	if _, err := u.store.SetSandbox(ctx, e.AccountID, e.Sandbox, e.At); err != nil {
		return fmt.Errorf("SandboxUsecase.Apply: %w", err)
	}
	return nil
}

// EscrowAvailable says whether evm_escrow is offered to this viewer, and for
// assetID (when given) whether its seller is a sandbox account too.
func (u *OrderUsecase) EscrowAvailable(ctx context.Context, v Viewer, assetID *uuid.UUID) (bool, error) {
	if !u.cfg.Sandbox.Enabled || !v.Sandbox {
		return false, nil
	}
	if assetID == nil {
		return true, nil
	}
	ok, err := u.DemoListing(ctx, *assetID)
	if err != nil {
		return false, fmt.Errorf("OrderUsecase.EscrowAvailable: %w", err)
	}
	return ok, nil
}

// DemoListing says whether an asset is sold by a sandbox account. Such a
// listing is paid only through the contract, even with the sandbox switched off.
func (u *OrderUsecase) DemoListing(ctx context.Context, assetID uuid.UUID) (bool, error) {
	offer, err := u.store.GetOffer(ctx, assetID)
	if errors.Is(err, repository.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("OrderUsecase.DemoListing: %w", err)
	}
	ok, err := u.store.IsSandbox(ctx, offer.SellerID)
	if err != nil {
		return false, fmt.Errorf("OrderUsecase.DemoListing: %w", err)
	}
	return ok, nil
}

// escrowSeller checks the seller may be paid through the contract and returns
// the account that receives the money.
func (u *OrderUsecase) escrowSeller(ctx context.Context, sellerID uuid.UUID) (*entity.PayoutAccount, error) {
	ok, err := u.store.IsSandbox(ctx, sellerID)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.escrowSeller: %w", err)
	}
	if !ok {
		return nil, ErrSandboxRequired
	}
	a, err := u.store.ActivePayoutAccount(ctx, sellerID, entity.AccountEVM)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrSellerWalletMissing
	}
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.escrowSeller: %w", err)
	}
	return a, nil
}

// sameSettlement returns a buyer's open order only when it settles the way
// they asked for: treasury and contract orders share the wallet rail.
func (u *OrderUsecase) sameSettlement(ctx context.Context, o *entity.Order, method string, created bool) (*entity.Order, bool, error) {
	if o.Rail != entity.RailOnchainWallet {
		return o, created, nil
	}
	_, err := u.store.ContractOrder(ctx, o.ID)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, false, fmt.Errorf("OrderUsecase.sameSettlement: %w", err)
	}
	if (err == nil) != (method == MethodEVMEscrow) {
		return nil, false, &OrderOpenError{OrderID: o.ID}
	}
	return o, created, nil
}

// openContractOrder runs in the creating transaction.
func (u *OrderUsecase) openContractOrder(ctx context.Context, tx *repository.Tx, o *entity.Order, seller *entity.PayoutAccount) error {
	c := &entity.ContractOrder{OrderID: o.ID, ChainID: o.ChainID, Contract: o.Destination,
		SellerWallet: strings.ToLower(seller.WalletAddress), SellerAccountID: seller.ID,
		QuoteDeadline: o.PaymentExpiresAt, CreatedAt: o.CreatedAt}
	if err := tx.InsertContractOrder(ctx, c); err != nil {
		return err
	}
	return enqueue(ctx, tx, TopicQuoteRequested, newQuoteRequest(entity.EscrowLookup{OrderID: o.ID, ChainID: o.ChainID,
		ChainRef: o.ChainRef, Buyer: o.PayerWallet, Seller: c.SellerWallet, Amount: o.Amount, QuoteDeadline: c.QuoteDeadline}, c.Contract))
}

// escrowPayment is nil for a treasury order.
func (u *OrderUsecase) escrowPayment(ctx context.Context, o *entity.Order) (*EscrowPayment, error) {
	c, err := u.store.ContractOrder(ctx, o.ID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &EscrowPayment{Method: MethodEVMEscrow, ChainID: c.ChainID, Contract: c.Contract, OrderRef: refHex(o.ChainRef),
		Buyer: o.PayerWallet, Seller: c.SellerWallet, AmountWei: o.Amount.String(), Deadline: c.QuoteDeadline.Unix(),
		Signature: c.QuoteSignature, ExpiresAt: o.PaymentExpiresAt}, nil
}

// quoteRequest is escrow.quote_requested.
type quoteRequest struct {
	EventID   string `json:"event_id"`
	OrderID   string `json:"order_id"`
	ChainID   int64  `json:"chain_id"`
	Contract  string `json:"contract"`
	OrderRef  string `json:"order_ref"`
	Buyer     string `json:"buyer"`
	Seller    string `json:"seller"`
	AmountWei string `json:"amount_wei"`
	Deadline  int64  `json:"deadline"`
}

func newQuoteRequest(l entity.EscrowLookup, contract string) quoteRequest {
	return quoteRequest{EventID: uuid.NewString(), OrderID: l.OrderID.String(), ChainID: l.ChainID, Contract: contract,
		OrderRef: refHex(l.ChainRef), Buyer: l.Buyer, Seller: l.Seller, AmountWei: l.Amount.String(), Deadline: l.QuoteDeadline.Unix()}
}

// escrowLookup is payment.escrow_lookup.
type escrowLookup struct {
	EventID   string `json:"event_id"`
	OrderID   string `json:"order_id"`
	ChainID   int64  `json:"chain_id"`
	OrderRef  string `json:"order_ref"`
	Buyer     string `json:"buyer"`
	Seller    string `json:"seller"`
	AmountWei string `json:"amount_wei"`
}

func newEscrowLookup(orderID uuid.UUID, chainID int64, ref []byte, buyer, seller string, amount *big.Int) escrowLookup {
	return escrowLookup{EventID: uuid.NewString(), OrderID: orderID.String(), ChainID: chainID, OrderRef: refHex(ref),
		Buyer: buyer, Seller: seller, AmountWei: amount.String()}
}

var signatureRe = regexp.MustCompile(`^0x[0-9a-fA-F]{130}$`)

// QuoteUsecase stores signatures and keeps unpaid contract orders moving.
type QuoteUsecase struct {
	store *repository.Store
	now   func() time.Time
}

// NewQuoteUsecase returns a QuoteUsecase.
func NewQuoteUsecase(store *repository.Store) *QuoteUsecase {
	return &QuoteUsecase{store: store, now: time.Now}
}

// ApplySigned handles escrow.quote_signed. A signature for an order that is no
// longer payable is dropped: the contract would refuse the expired quote anyway.
func (u *QuoteUsecase) ApplySigned(ctx context.Context, payload []byte) error {
	var e struct {
		OrderID   uuid.UUID `json:"order_id"`
		Signature string    `json:"signature"`
	}
	if err := json.Unmarshal(payload, &e); err != nil || e.OrderID == uuid.Nil || !signatureRe.MatchString(e.Signature) {
		return fmt.Errorf("QuoteUsecase.ApplySigned: %w: bad payload", queue.ErrPermanent)
	}
	if _, err := u.store.SetQuoteSignature(ctx, e.OrderID, strings.ToLower(e.Signature), u.now().UTC()); err != nil {
		return fmt.Errorf("QuoteUsecase.ApplySigned: %w", err)
	}
	return nil
}

const (
	escrowSweepBatch = 100
	// lateDepositWindow keeps asking about an expired order: a deposit mined at
	// the end of its quote is still money to account for.
	lateDepositWindow = time.Hour
)

// Sweep is an escrow-worker job: it re-requests missing quotes and asks about
// every unpaid order, so an order funds even if the buyer closed the browser
// right after signing.
func (u *QuoteUsecase) Sweep(ctx context.Context) (int, error) {
	now := u.now().UTC()
	rows, err := u.store.EscrowLookups(ctx, now.Add(-lateDepositWindow), escrowSweepBatch)
	if err != nil {
		return 0, fmt.Errorf("QuoteUsecase.Sweep: %w", err)
	}
	sent := 0
	for _, l := range rows {
		c, err := u.store.ContractOrder(ctx, l.OrderID)
		if err != nil {
			return sent, fmt.Errorf("QuoteUsecase.Sweep: %w", err)
		}
		err = u.store.InTx(ctx, func(tx *repository.Tx) error {
			if !l.QuoteSigned {
				if !l.QuoteDeadline.After(now) {
					return nil // too late to pay: nothing can be on chain either
				}
				return enqueue(ctx, tx, TopicQuoteRequested, newQuoteRequest(l, c.Contract))
			}
			return enqueue(ctx, tx, TopicEscrowLookup, newEscrowLookup(l.OrderID, l.ChainID, l.ChainRef, l.Buyer, l.Seller, l.Amount))
		})
		if err != nil {
			return sent, fmt.Errorf("QuoteUsecase.Sweep: %w", err)
		}
		sent++
	}
	return sent, nil
}

// escrowFunded is payment.escrow_funded: the deal as read from contract state
// at a confirmed block.
type escrowFunded struct {
	OrderID   uuid.UUID `json:"order_id"`
	ChainID   int64     `json:"chain_id"`
	Contract  string    `json:"contract"`
	OrderRef  string    `json:"order_ref"`
	Buyer     string    `json:"buyer"`
	AmountWei string    `json:"amount_wei"`
	At        time.Time `json:"at"`
}

// ApplyEscrowFunded funds a contract order. The order reference stands in for
// the tx hash: one deal exists per reference, so redelivery is a duplicate.
func (u *FundingUsecase) ApplyEscrowFunded(ctx context.Context, payload []byte) error {
	var e escrowFunded
	if err := json.Unmarshal(payload, &e); err != nil || e.OrderID == uuid.Nil {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w: bad payload", queue.ErrPermanent)
	}
	c, err := u.store.ContractOrder(ctx, e.OrderID)
	if errors.Is(err, repository.ErrNotFound) {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w: %s is not a contract order", queue.ErrPermanent, e.OrderID)
	}
	if err != nil {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w", err)
	}
	if e.ChainID != c.ChainID || !strings.EqualFold(e.Contract, c.Contract) {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w: wrong chain or contract", queue.ErrPermanent)
	}
	amount, err := ParseAmount(e.AmountWei)
	if err != nil {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w: %v", queue.ErrPermanent, err)
	}
	ref, err := hex.DecodeString(strings.TrimPrefix(e.OrderRef, "0x"))
	if err != nil || len(ref) != 32 {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w: bad order_ref", queue.ErrPermanent)
	}
	sum := sha256.Sum256(payload)
	res, err := u.Fund(ctx, entity.IncomingPayment{Provider: providerEVMEscrow, TxnID: strings.ToLower(e.OrderRef),
		Rail: entity.RailOnchainWallet, Amount: amount, ChainRef: ref, From: e.Buyer, ReceivedAt: e.At,
		PayloadHash: sum[:], Actor: entity.ActorChainVerifier})
	if err != nil {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w", err)
	}
	log.Printf("escrow deal for order %s → %s (duplicate=%v)", e.OrderID, res.Match, res.Duplicate)
	if err := u.store.ConfirmOrderSubmissions(ctx, e.OrderID, string(res.Match)); err != nil {
		return fmt.Errorf("FundingUsecase.ApplyEscrowFunded: %w", err)
	}
	return nil
}

// ChainCommand is chain.command, executed by the blockchain-service relayer.
type ChainCommand struct {
	EventID         string `json:"event_id"`
	CommandID       string `json:"command_id"`
	Kind            string `json:"kind"` // release | refund | faucet_send
	ChainID         int64  `json:"chain_id"`
	OrderRef        string `json:"order_ref,omitempty"`
	SellerAmountWei string `json:"seller_amount_wei,omitempty"`
	FeeWei          string `json:"fee_wei,omitempty"`
	AmountWei       string `json:"amount_wei,omitempty"`
	To              string `json:"to,omitempty"`
}

// chainCommandResult is chain.command_result.
type chainCommandResult struct {
	CommandID uuid.UUID `json:"command_id"`
	Kind      string    `json:"kind"`
	Status    string    `json:"status"` // SUCCEEDED | FAILED
	TxHash    string    `json:"tx_hash"`
	Reason    string    `json:"reason"`
}

const (
	settleBatch       = 50
	settleMaxAttempts = 4
	// settleResultWait covers the relayer's retries and confirmations.
	settleResultWait = 5 * time.Minute
	// KindFaucetSend is the top-up command kind.
	KindFaucetSend = "faucet_send"
)

// ChainSettleUsecase moves contract orders' payouts and refunds on chain. The
// ledger and order state change only when the relayer reports success.
type ChainSettleUsecase struct {
	store *repository.Store
	now   func() time.Time
	// OnFaucetResult handles results of kind faucet_send (top-ups).
	OnFaucetResult func(ctx context.Context, r chainCommandResult) error
}

// NewChainSettleUsecase returns a ChainSettleUsecase.
func NewChainSettleUsecase(store *repository.Store) *ChainSettleUsecase {
	return &ChainSettleUsecase{store: store, now: time.Now}
}

// Run is one escrow-worker round: dispatch new work, then resend overdue commands.
func (u *ChainSettleUsecase) Run(ctx context.Context) (int, error) {
	now := u.now().UTC().Truncate(time.Microsecond)
	payouts, err := u.store.PayoutsToDispatch(ctx, settleBatch)
	if err != nil {
		return 0, fmt.Errorf("ChainSettleUsecase.Run: %w", err)
	}
	refunds, err := u.store.RefundsToDispatch(ctx, settleBatch)
	if err != nil {
		return 0, fmt.Errorf("ChainSettleUsecase.Run: %w", err)
	}
	n := 0
	for _, id := range payouts {
		if err := u.store.InTx(ctx, func(tx *repository.Tx) error { return u.dispatchPayout(ctx, tx, id, now) }); err != nil {
			return n, fmt.Errorf("ChainSettleUsecase.Run: payout %s: %w", id, err)
		}
		n++
	}
	for _, id := range refunds {
		if err := u.store.InTx(ctx, func(tx *repository.Tx) error { return u.dispatchRefund(ctx, tx, id, now) }); err != nil {
			return n, fmt.Errorf("ChainSettleUsecase.Run: refund %s: %w", id, err)
		}
		n++
	}
	resent := 0
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		due, err := tx.ClaimDueDispatches(ctx, now, settleBatch)
		if err != nil {
			return err
		}
		resent = len(due)
		for _, d := range due {
			if err := u.resend(ctx, tx, d, now); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return n, fmt.Errorf("ChainSettleUsecase.Run: %w", err)
	}
	return n + resent, nil
}

func (u *ChainSettleUsecase) dispatchPayout(ctx context.Context, tx *repository.Tx, id uuid.UUID, now time.Time) error {
	p, err := tx.LockPayout(ctx, id)
	if err != nil {
		return err
	}
	if p.Status != "SCHEDULED" {
		return nil
	}
	o, err := tx.LockOrder(ctx, p.OrderID)
	if err != nil {
		return err
	}
	fee := new(big.Int)
	released, err := tx.HasReleaseDispatch(ctx, o.ID)
	if err != nil {
		return err
	}
	if !released {
		fee.Set(o.PlatformFee) // goes with the first release
	}
	d := newDispatch(p.ID, entity.DispatchRelease, o.ID, now)
	d.PayoutID, d.SellerAmount, d.Fee = &p.ID, p.Amount, fee
	return u.send(ctx, tx, d, o)
}

func (u *ChainSettleUsecase) dispatchRefund(ctx context.Context, tx *repository.Tx, id uuid.UUID, now time.Time) error {
	r, err := tx.LockRefund(ctx, id)
	if err != nil {
		return err
	}
	if r.Status != "REQUESTED" || r.OrderID == nil {
		return nil
	}
	o, err := tx.LockOrder(ctx, *r.OrderID)
	if err != nil {
		return err
	}
	d := newDispatch(r.ID, entity.DispatchRefund, o.ID, now)
	d.RefundID, d.Amount = &r.ID, r.Amount
	return u.send(ctx, tx, d, o)
}

func newDispatch(id uuid.UUID, kind string, orderID uuid.UUID, now time.Time) *entity.ChainDispatch {
	return &entity.ChainDispatch{CommandID: id, Kind: kind, OrderID: orderID, SellerAmount: new(big.Int), Fee: new(big.Int),
		Amount: new(big.Int), Status: entity.DispatchSent, Attempts: 1, NextAttemptAt: now.Add(settleResultWait),
		CreatedAt: now, UpdatedAt: now}
}

func (u *ChainSettleUsecase) send(ctx context.Context, tx *repository.Tx, d *entity.ChainDispatch, o *entity.Order) error {
	ok, err := tx.InsertDispatch(ctx, d)
	if err != nil || !ok {
		return err
	}
	return enqueue(ctx, tx, TopicChainCommand, commandOf(d, o))
}

func commandOf(d *entity.ChainDispatch, o *entity.Order) ChainCommand {
	return ChainCommand{EventID: uuid.NewString(), CommandID: d.CommandID.String(), Kind: d.Kind, ChainID: o.ChainID,
		OrderRef: refHex(o.ChainRef), SellerAmountWei: d.SellerAmount.String(), FeeWei: d.Fee.String(), AmountWei: d.Amount.String()}
}

// resend repeats an unanswered command; the contract makes it safe. After the
// last attempt the dispatch fails and an admin takes over.
func (u *ChainSettleUsecase) resend(ctx context.Context, tx *repository.Tx, d *entity.ChainDispatch, now time.Time) error {
	d.UpdatedAt = now
	if d.Attempts >= settleMaxAttempts {
		d.Status = entity.DispatchFailed
		if d.Reason == "" {
			d.Reason = "no_result"
		}
		return tx.SaveDispatch(ctx, d)
	}
	o, err := tx.LockOrder(ctx, d.OrderID)
	if err != nil {
		return err
	}
	d.Attempts++
	d.NextAttemptAt = now.Add(settleResultWait)
	if err := tx.SaveDispatch(ctx, d); err != nil {
		return err
	}
	return enqueue(ctx, tx, TopicChainCommand, commandOf(d, o))
}

// ApplyResult handles chain.command_result.
func (u *ChainSettleUsecase) ApplyResult(ctx context.Context, payload []byte) error {
	var r chainCommandResult
	if err := json.Unmarshal(payload, &r); err != nil || r.CommandID == uuid.Nil {
		return fmt.Errorf("ChainSettleUsecase.ApplyResult: %w: bad payload", queue.ErrPermanent)
	}
	if r.Kind == KindFaucetSend {
		if u.OnFaucetResult == nil {
			return fmt.Errorf("ChainSettleUsecase.ApplyResult: %w: top-ups are off", queue.ErrPermanent)
		}
		return u.OnFaucetResult(ctx, r)
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		d, err := tx.LockDispatch(ctx, r.CommandID)
		if errors.Is(err, repository.ErrNotFound) {
			return fmt.Errorf("%w: unknown command %s", queue.ErrPermanent, r.CommandID)
		}
		if err != nil {
			return err
		}
		if d.Status == entity.DispatchSucceeded {
			return nil // redelivered
		}
		d.UpdatedAt, d.Reason = now, r.Reason
		if r.Status != entity.DispatchSucceeded {
			if d.Attempts >= settleMaxAttempts {
				d.Status = entity.DispatchFailed
			} else {
				d.NextAttemptAt = now.Add(backoff(d.Attempts))
			}
			return tx.SaveDispatch(ctx, d)
		}
		d.Status, d.TxHash, d.Reason = entity.DispatchSucceeded, strings.ToLower(r.TxHash), ""
		if err := tx.SaveDispatch(ctx, d); err != nil {
			return err
		}
		ref := d.TxHash
		if ref == "" { // the contract had already run this command
			ref = "escrow:" + d.CommandID.String()
		}
		return u.apply(ctx, tx, d, ref, now)
	})
	if err != nil {
		return fmt.Errorf("ChainSettleUsecase.ApplyResult: %w", err)
	}
	return nil
}

func (u *ChainSettleUsecase) apply(ctx context.Context, tx *repository.Tx, d *entity.ChainDispatch, ref string, now time.Time) error {
	if d.Kind == entity.DispatchRelease {
		p, err := tx.LockPayout(ctx, *d.PayoutID)
		if err != nil {
			return err
		}
		if p.Status != "SCHEDULED" {
			return nil
		}
		c, err := tx.ContractOrderTx(ctx, d.OrderID)
		if err != nil {
			return err
		}
		return payPayout(ctx, tx, p, c.SellerAccountID, nil, ref, now)
	}
	r, err := tx.LockRefund(ctx, *d.RefundID)
	if err != nil {
		return err
	}
	if r.Status != "REQUESTED" {
		return nil
	}
	return executeRefund(ctx, tx, r, nil, entity.ActorSystem, ref, now)
}
