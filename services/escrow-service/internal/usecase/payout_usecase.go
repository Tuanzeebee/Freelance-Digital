package usecase

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Routing keys for money leaving escrow.
const (
	TopicPayoutPaid     = "escrow.payout_paid"
	TopicEscrowRefunded = "escrow.refunded"
)

// PayoutUsecase moves money out (spec §6.3–6.4): seller payout accounts,
// admin execution of payouts and refunds, holdback release and clawback.
// v1 execution is manual (ADR-004 P8): the admin transfers by bank or from
// the treasury wallet in MetaMask and records the reference here. No service
// holds a key or calls a bank.
type PayoutUsecase struct {
	store           *repository.Store
	dataKey         []byte
	now             func() time.Time
	providerManaged bool                    // ESCROW_PROVIDER ≠ manual: VND payouts are executed by the executor only
	provider        provider.EscrowProvider // admin Lookup of a stuck command (nil in manual mode)
	lookupTimeout   time.Duration
}

// NewPayoutUsecase returns a PayoutUsecase.
func NewPayoutUsecase(store *repository.Store, dataKey []byte) *PayoutUsecase {
	return &PayoutUsecase{store: store, dataKey: dataKey, now: Clock}
}

// SetProviderManaged makes admin mark-executed of VND payouts answer 409
// PROVIDER_MANAGED (ADR-038 D4). Refunds stay manual until Checkpoint 2B.
func (u *PayoutUsecase) SetProviderManaged(v bool) { u.providerManaged = v }

// clearingOf is the ledger account money leaves through for a currency.
func clearingOf(c entity.Currency) string {
	if c == entity.CurrencyAVAXWei {
		return entity.AccountChainClearing
	}
	return entity.AccountBankClearing
}

// accountKindOf is the payout account a currency is paid to.
func accountKindOf(c entity.Currency) string {
	if c == entity.CurrencyAVAXWei {
		return entity.AccountEVM
	}
	return entity.AccountBank
}

// --- seller payout accounts

// AccountInput is a new payout account as the seller typed it.
type AccountInput struct {
	Kind          string
	BankBIN       string
	AccountNumber string
	AccountName   string
	WalletAddress string
}

var (
	binRe      = regexp.MustCompile(`^[0-9]{6}$`)
	acctNoRe   = regexp.MustCompile(`^[0-9]{6,19}$`)
	acctNameRe = regexp.MustCompile(`^[A-Z0-9 .-]{2,70}$`) // NAPAS account names: uppercase ASCII
)

// SetAccount replaces the seller's payout account of a kind. Changing where
// money goes needs a fresh 2FA login (spec test 23). A sandbox account may
// skip it to receive testnet tokens on the wallet its session already proved
// (ADR-054): nothing of value moves there.
func (u *PayoutUsecase) SetAccount(ctx context.Context, seller Viewer, in AccountInput) (*entity.PayoutAccount, error) {
	ownTestnetWallet := seller.Sandbox && in.Kind == entity.AccountEVM && seller.Wallet != "" &&
		strings.EqualFold(in.WalletAddress, seller.Wallet)
	if !seller.StepUp && !ownTestnetWallet {
		return nil, ErrStepUpRequired
	}
	a := &entity.PayoutAccount{ID: uuid.New(), SellerID: seller.AccountID, Kind: in.Kind, CreatedAt: u.now().UTC()}
	switch in.Kind {
	case entity.AccountBank:
		no := strings.ReplaceAll(in.AccountNumber, " ", "")
		name := strings.ToUpper(strings.TrimSpace(in.AccountName))
		if !binRe.MatchString(in.BankBIN) || !acctNoRe.MatchString(no) || !acctNameRe.MatchString(name) {
			return nil, fmt.Errorf("%w: bank_bin is 6 digits, account_number 6–19 digits, account_name uppercase without accents", ErrValidation)
		}
		enc, err := crypto.Seal(u.dataKey, no)
		if err != nil {
			return nil, fmt.Errorf("PayoutUsecase.SetAccount: %w", err)
		}
		a.BankBIN, a.AccountNumberEnc, a.Last4, a.AccountName = in.BankBIN, enc, no[len(no)-4:], name
	case entity.AccountEVM:
		if !addressRe.MatchString(in.WalletAddress) {
			return nil, fmt.Errorf("%w: wallet_address must be a 0x address", ErrValidation)
		}
		a.WalletAddress = strings.ToLower(in.WalletAddress)
	default:
		return nil, fmt.Errorf("%w: kind must be BANK or EVM", ErrValidation)
	}
	if err := u.store.InTx(ctx, func(tx *repository.Tx) error { return tx.ReplacePayoutAccount(ctx, a) }); err != nil {
		return nil, fmt.Errorf("PayoutUsecase.SetAccount: %w", err)
	}
	return a, nil
}

// Accounts lists the seller's active payout accounts.
func (u *PayoutUsecase) Accounts(ctx context.Context, seller Viewer) ([]entity.PayoutAccount, error) {
	as, err := u.store.PayoutAccounts(ctx, seller.AccountID)
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.Accounts: %w", err)
	}
	return as, nil
}

// DeleteAccount removes one of the seller's accounts (no step-up: removing
// cannot redirect money; payouts then wait for a new account).
func (u *PayoutUsecase) DeleteAccount(ctx context.Context, seller Viewer, id uuid.UUID) error {
	ok, err := u.store.DeletePayoutAccount(ctx, seller.AccountID, id)
	if err != nil {
		return fmt.Errorf("PayoutUsecase.DeleteAccount: %w", err)
	}
	if !ok {
		return ErrNotFound
	}
	return nil
}

// --- admin: payouts

func validRef(ref string) (string, error) {
	ref = strings.TrimSpace(ref)
	if ref == "" || len(ref) > 128 {
		return "", fmt.Errorf("%w: executed_ref (bank transaction id or tx hash) is required, max 128 characters", ErrValidation)
	}
	return ref, nil
}

// Payouts lists payouts by status for the admin queue (default SCHEDULED).
// An item without Account is waiting for the seller to add one.
func (u *PayoutUsecase) Payouts(ctx context.Context, admin Viewer, status string) ([]repository.PayoutItem, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	if status == "" {
		status = "SCHEDULED"
	}
	if status != "SCHEDULED" && status != "PAID" {
		return nil, fmt.Errorf("%w: status must be SCHEDULED or PAID", ErrValidation)
	}
	items, err := u.store.ListPayouts(ctx, status, 200)
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.Payouts: %w", err)
	}
	return items, nil
}

// PayoutInstructions is what an admin needs to pay one payout by hand.
type PayoutInstructions struct {
	Payout        *entity.Payout
	Kind          string // BANK | EVM
	BankBIN       string
	AccountNumber string // decrypted; this read is audited
	AccountName   string
	WalletAddress string
}

// PayoutInstructions decrypts the destination of a scheduled payout and
// records the access (spec §5.2).
func (u *PayoutUsecase) PayoutInstructions(ctx context.Context, admin Viewer, id uuid.UUID) (*PayoutInstructions, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	p, err := u.store.GetPayout(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.PayoutInstructions: %w", err)
	}
	if p.Status != "SCHEDULED" {
		return nil, ErrInvalidState
	}
	a, err := u.store.ActivePayoutAccount(ctx, p.SellerID, accountKindOf(p.Currency))
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrPayoutAccountMissing
	}
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.PayoutInstructions: %w", err)
	}
	out := &PayoutInstructions{Payout: p, Kind: a.Kind, BankBIN: a.BankBIN, AccountName: a.AccountName, WalletAddress: a.WalletAddress}
	if a.Kind == entity.AccountBank {
		if err := u.store.LogPIIAccess(ctx, admin.AccountID, "payout", p.ID); err != nil {
			return nil, fmt.Errorf("PayoutUsecase.PayoutInstructions: %w", err)
		}
		if out.AccountNumber, err = crypto.Open(u.dataKey, a.AccountNumberEnc); err != nil {
			return nil, fmt.Errorf("PayoutUsecase.PayoutInstructions: %w", err)
		}
	}
	return out, nil
}

// MarkPayoutPaid records a payout the admin has executed: the ledger moves
// seller_payable out through the clearing account, once.
func (u *PayoutUsecase) MarkPayoutPaid(ctx context.Context, admin Viewer, id uuid.UUID, ref string) (*entity.Payout, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	ref, err := validRef(ref)
	if err != nil {
		return nil, err
	}
	var out *entity.Payout
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		p, err := tx.LockPayout(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if p.Status != "SCHEDULED" {
			return ErrInvalidState
		}
		// The executor owns VND payouts when a provider is configured (ADR-038 D4);
		// the wallet rail stays manual.
		if u.providerManaged && p.Currency == entity.CurrencyVND {
			return ErrProviderManaged
		}
		// ADR-054: the relayer pays contract orders.
		if managed, err := tx.ChainManaged(ctx, p.OrderID, p.ID); err != nil {
			return err
		} else if managed {
			return ErrChainManaged
		}
		a, err := tx.ActivePayoutAccount(ctx, p.SellerID, accountKindOf(p.Currency))
		if errors.Is(err, repository.ErrNotFound) {
			return ErrPayoutAccountMissing
		}
		if err != nil {
			return err
		}
		if err := payPayout(ctx, tx, p, a.ID, &admin.AccountID, ref, u.now()); err != nil {
			return err
		}
		out = p
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.MarkPayoutPaid: %w", err)
	}
	return out, nil
}

// payPayout records a scheduled payout as paid to accountID, once: the ledger
// moves seller_payable out through the clearing account and
// escrow.payout_paid is queued. by is nil when the provider executor paid it.
// The payout must be locked and SCHEDULED.
func payPayout(ctx context.Context, tx *repository.Tx, p *entity.Payout, accountID uuid.UUID, by *uuid.UUID,
	ref string, at time.Time) error {
	now := at.UTC().Truncate(time.Microsecond)
	entries, err := ledgerTxn(&p.OrderID, p.Currency, debit(entity.AccountSellerPayable, p.Amount), credit(clearingOf(p.Currency), p.Amount))
	if err != nil {
		return err
	}
	if err := tx.PostLedger(ctx, entries); err != nil {
		return err
	}
	if err := tx.MarkPayoutPaid(ctx, p.ID, accountID, by, ref, now); err != nil {
		return err
	}
	p.Status, p.AccountID, p.ExecutedRef, p.ExecutedAt = "PAID", &accountID, ref, &now
	return enqueue(ctx, tx, TopicPayoutPaid, payoutPaid{EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion,
		PayoutID: p.ID.String(), OrderID: p.OrderID.String(), SellerID: p.SellerID.String(), Kind: p.Kind,
		Currency: string(p.Currency), Amount: p.Amount.String(), PaidAt: now})
}

// payoutPaid is escrow.payout_paid (spec §10; consumers: notification).
type payoutPaid struct {
	EventID       string    `json:"event_id"`
	SchemaVersion int       `json:"schema_version"`
	PayoutID      string    `json:"payout_id"`
	OrderID       string    `json:"order_id"`
	SellerID      string    `json:"seller_id"`
	Kind          string    `json:"kind"`
	Currency      string    `json:"currency"`
	Amount        string    `json:"amount"`
	PaidAt        time.Time `json:"paid_at"`
}

// --- holdback

// ReleaseDueHoldbacks turns holdbacks past their release date into a second
// payout (escrow-worker). Order row, then holdback row, are locked and
// re-checked, so concurrent workers release each holdback once.
func (u *PayoutUsecase) ReleaseDueHoldbacks(ctx context.Context) (int, error) {
	now := u.now().UTC().Truncate(time.Microsecond)
	ids, err := u.store.DueHoldbacks(ctx, now, 100)
	if err != nil {
		return 0, fmt.Errorf("PayoutUsecase.ReleaseDueHoldbacks: %w", err)
	}
	n := 0
	for _, orderID := range ids {
		released := false
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			o, err := tx.LockOrder(ctx, orderID)
			if err != nil {
				return err
			}
			h, err := tx.LockHoldback(ctx, orderID)
			if err != nil {
				return err
			}
			if h.Status != "HELD" || h.ReleaseAt.After(now) || h.Amount.Sign() == 0 {
				return nil
			}
			if pinned, err := tx.HoldbackPinned(ctx, orderID); err != nil || pinned {
				return err // an enforced violation holds it until its appeal window ends
			}
			p := &entity.Payout{ID: uuid.New(), OrderID: o.ID, Kind: entity.PayoutHoldback, SellerID: o.SellerID,
				Currency: h.Currency, Amount: h.Amount, CreatedAt: now}
			if err := tx.InsertPayout(ctx, p); err != nil {
				return err
			}
			entries, err := ledgerTxn(&o.ID, h.Currency, debit(entity.AccountHoldbackLiability, h.Amount), credit(entity.AccountSellerPayable, h.Amount))
			if err != nil {
				return err
			}
			if err := tx.PostLedger(ctx, entries); err != nil {
				return err
			}
			h.Status, released = "RELEASED", true
			return tx.SaveHoldback(ctx, h, &p.ID)
		})
		if err != nil {
			return n, fmt.Errorf("PayoutUsecase.ReleaseDueHoldbacks %s: %w", orderID, err)
		}
		if released {
			n++
		}
	}
	return n, nil
}

// ClawbackResult says where a clawback was funded from.
type ClawbackResult struct {
	FromHoldback *big.Int
	FromReserve  *big.Int
}

// Clawback refunds part or all of a COMPLETED order after the fact (late
// claim upheld, bank recall): taken from the held holdback first, the rest
// from the reserve fund (spec §6.4, test 19), and queued as a refund to the
// source payment. The DB caps refunds at what the payment brought in.
func (u *PayoutUsecase) Clawback(ctx context.Context, admin Viewer, orderID uuid.UUID, amount *big.Int) (*ClawbackResult, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	if amount == nil || amount.Sign() <= 0 {
		return nil, fmt.Errorf("%w: amount must be positive", ErrValidation)
	}
	var res *ClawbackResult
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		o, err := tx.LockOrder(ctx, orderID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if isParty(admin, o) {
			return ErrPartyAdmin
		}
		if o.Status != entity.StatusCompleted {
			return ErrInvalidState
		}
		paymentID, err := tx.FundingPayment(ctx, o.ID)
		if err != nil {
			return err
		}
		res, err = clawback(ctx, tx, o, paymentID, amount, "clawback")
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.Clawback: %w", err)
	}
	return res, nil
}

// clawback refunds amount of a locked COMPLETED order: from its held
// holdback first, the reserve fund for the rest. Shared by the admin seam and
// violation enforcement (ADR-006 Phase 6).
func clawback(ctx context.Context, tx *repository.Tx, o *entity.Order, paymentID uuid.UUID, amount *big.Int, reason string) (*ClawbackResult, error) {
	res := &ClawbackResult{FromHoldback: new(big.Int)}
	h, err := tx.LockHoldback(ctx, o.ID)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, err
	}
	// ponytail: a holdback already RELEASED is not reclaimed from its
	// (maybe unpaid) payout; the reserve covers it. Cancel unpaid holdback
	// payouts here if that gets common.
	if h != nil && h.Status == "HELD" {
		res.FromHoldback.Set(amount)
		if res.FromHoldback.Cmp(h.Amount) > 0 {
			res.FromHoldback.Set(h.Amount)
		}
		h.Amount.Sub(h.Amount, res.FromHoldback)
		h.ClawedAmount.Add(h.ClawedAmount, res.FromHoldback)
		if h.Amount.Sign() == 0 {
			h.Status = "CLAWED_BACK"
		}
		if err := tx.SaveHoldback(ctx, h, nil); err != nil {
			return nil, err
		}
	}
	res.FromReserve = new(big.Int).Sub(amount, res.FromHoldback)
	entries, err := ledgerTxn(&o.ID, o.Currency,
		debit(entity.AccountHoldbackLiability, res.FromHoldback),
		debit(entity.AccountReserveFund, res.FromReserve),
		credit(entity.AccountBuyerRefundable, amount))
	if err != nil {
		return nil, err
	}
	if err := tx.PostLedger(ctx, entries); err != nil {
		return nil, err
	}
	err = tx.InsertRefund(ctx, &o.ID, paymentID, o.Currency, amount, reason)
	if errors.Is(err, repository.ErrRefundExceedsPayment) {
		return nil, ErrRefundExceedsPayment
	}
	if err != nil {
		return nil, err
	}
	return res, nil
}

// --- admin: refunds

// Refunds lists refunds by status for the admin queue (default REQUESTED).
func (u *PayoutUsecase) Refunds(ctx context.Context, admin Viewer, status string) ([]entity.Refund, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	if status == "" {
		status = "REQUESTED"
	}
	if status != "REQUESTED" && status != "REFUNDED" && status != "FAILED" {
		return nil, fmt.Errorf("%w: status must be REQUESTED, REFUNDED or FAILED", ErrValidation)
	}
	rs, err := u.store.ListRefunds(ctx, status, 200)
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.Refunds: %w", err)
	}
	return rs, nil
}

// RefundInstructions is where one refund must be sent: always the payer of
// the source payment (spec §6.3) — never an account the buyer types in.
type RefundInstructions struct {
	Refund       *entity.Refund
	PayerAccount string // FIAT_QR, decrypted; this read is audited
	PayerName    string
	PayerWallet  string // ONCHAIN_WALLET: the address that sent the money
	SourceTxn    string // bank txn id | tx hash of the source payment
}

// RefundInstructions decrypts the source payer of a requested refund and
// records the access.
func (u *PayoutUsecase) RefundInstructions(ctx context.Context, admin Viewer, id uuid.UUID) (*RefundInstructions, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	d, err := u.store.GetRefundDestination(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.RefundInstructions: %w", err)
	}
	if d.Refund.Status != "REQUESTED" {
		return nil, ErrInvalidState
	}
	out := &RefundInstructions{Refund: d.Refund, PayerWallet: d.PayerWallet, SourceTxn: d.ProviderTxnID}
	if d.Refund.Rail == entity.RailFiatQR {
		if err := u.store.LogPIIAccess(ctx, admin.AccountID, "refund", d.Refund.ID); err != nil {
			return nil, fmt.Errorf("PayoutUsecase.RefundInstructions: %w", err)
		}
		if out.PayerAccount, err = crypto.Open(u.dataKey, d.PayerAccountEnc); err != nil {
			return nil, fmt.Errorf("PayoutUsecase.RefundInstructions: %w", err)
		}
		if out.PayerName, err = crypto.Open(u.dataKey, d.PayerNameEnc); err != nil {
			return nil, fmt.Errorf("PayoutUsecase.RefundInstructions: %w", err)
		}
	}
	return out, nil
}

// MarkRefundExecuted records a refund the admin has sent back. A dispute
// refund ends its order in REFUNDED; escrow.refunded tells asset-service
// whether the purchase is undone (revoke the download right).
func (u *PayoutUsecase) MarkRefundExecuted(ctx context.Context, admin Viewer, id uuid.UUID, ref string) (*entity.Refund, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	ref, err := validRef(ref)
	if err != nil {
		return nil, err
	}
	var out *entity.Refund
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		r, err := tx.LockRefund(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if r.Status != "REQUESTED" {
			return ErrInvalidState
		}
		if r.OrderID != nil { // ADR-054: the relayer refunds contract orders.
			if managed, err := tx.ChainManaged(ctx, *r.OrderID, r.ID); err != nil {
				return err
			} else if managed {
				return ErrChainManaged
			}
		}
		out = r
		return executeRefund(ctx, tx, r, &admin.AccountID, entity.ActorAdmin, ref, u.now())
	})
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.MarkRefundExecuted: %w", err)
	}
	return out, nil
}

// executeRefund records a locked REQUESTED refund as sent. by is nil when the
// relayer sent it on chain.
func executeRefund(ctx context.Context, tx *repository.Tx, r *entity.Refund, by *uuid.UUID, actor entity.Actor, ref string, at time.Time) error {
	now := at.UTC().Truncate(time.Microsecond)
	entries, err := ledgerTxn(r.OrderID, r.Currency, debit(entity.AccountBuyerRefundable, r.Amount), credit(clearingOf(r.Currency), r.Amount))
	if err != nil {
		return err
	}
	if err := tx.PostLedger(ctx, entries); err != nil {
		return err
	}
	if err := tx.MarkRefundExecuted(ctx, r.ID, by, ref, now); err != nil {
		return err
	}
	r.Status, r.ExecutedRef, r.ExecutedAt = "REFUNDED", ref, &now
	if r.OrderID == nil {
		return nil
	}
	o, err := tx.LockOrder(ctx, *r.OrderID)
	if err != nil {
		return err
	}
	if o.Status == entity.StatusRefundPending && r.Reason == "dispute_buyer" {
		if err := transition(ctx, tx, o, entity.StatusRefunded, actor, nil, now); err != nil {
			return err
		}
	}
	revokes := r.Reason == "dispute_buyer"
	if r.Reason == "clawback" { // undone only once the buyer has everything back
		total, err := tx.RefundedTotal(ctx, r.PaymentID)
		if err != nil {
			return err
		}
		revokes = total.Cmp(o.Amount) >= 0
	}
	return enqueue(ctx, tx, TopicEscrowRefunded, escrowRefunded{EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion,
		RefundID: r.ID.String(), OrderID: o.ID.String(), BuyerID: o.BuyerID.String(), AssetID: o.AssetID.String(),
		Currency: string(r.Currency), Amount: r.Amount.String(), Reason: r.Reason, RevokesPurchase: revokes, RefundedAt: now})
}

// escrowRefunded is escrow.refunded (spec §10; consumers: asset-service
// revokes the entitlement when revokes_purchase, notification).
type escrowRefunded struct {
	EventID         string    `json:"event_id"`
	SchemaVersion   int       `json:"schema_version"`
	RefundID        string    `json:"refund_id"`
	OrderID         string    `json:"order_id"`
	BuyerID         string    `json:"buyer_id"`
	AssetID         string    `json:"asset_id"`
	Currency        string    `json:"currency"`
	Amount          string    `json:"amount"`
	Reason          string    `json:"reason"`
	RevokesPurchase bool      `json:"revokes_purchase"`
	RefundedAt      time.Time `json:"refunded_at"`
}
