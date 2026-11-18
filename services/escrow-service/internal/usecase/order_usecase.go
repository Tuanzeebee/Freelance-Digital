package usecase

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// OrderSettings are the money/rail parameters from config.
type OrderSettings struct {
	FeeBps    int64
	QRTTL     time.Duration
	WalletTTL time.Duration
	ChainID   int64
	Treasury  string // empty disables the wallet rail
	// RiskHoldbackBps is the holdback kept on a seller with an enforced
	// violation (seller_risk tier > 0, M05 D5b) when the policy keeps less.
	RiskHoldbackBps int64
	// Sandbox is the testnet wallet module (ADR-054).
	Sandbox SandboxSettings
	// ClaimDays is POST_RELEASE_CLAIM_DAYS (ADR-053); 0 means the default 14.
	ClaimDays int
}

// OrderUsecase creates orders on either rail and serves the buyer's side of
// the payment step (ADR-004).
type OrderUsecase struct {
	store *repository.Store
	qr    *provider.Sandbox
	cfg   OrderSettings
	now   func() time.Time
}

// NewOrderUsecase returns an OrderUsecase.
func NewOrderUsecase(store *repository.Store, qr *provider.Sandbox, cfg OrderSettings) *OrderUsecase {
	if cfg.ClaimDays <= 0 {
		cfg.ClaimDays = DefaultClaimDays
	}
	return &OrderUsecase{store: store, qr: qr, cfg: cfg, now: Clock}
}

// Viewer is the authenticated caller (from gateway-signed identity headers).
type Viewer struct {
	AccountID uuid.UUID
	Wallet    string // primary wallet from the access token; "" when none
	Admin     bool
	// StepUp: the access token came from a password + TOTP login in the last
	// access-token TTL (amr contains "otp"; a refresh drops it).
	StepUp bool
	// Sandbox: the token carries the SANDBOX role (ADR-054).
	Sandbox bool
}

var (
	addressRe = regexp.MustCompile(`^0x[0-9a-fA-F]{40}$`)
	txHashRe  = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)
)

// Create opens an order for one asset's cheapest license (the API before
// ADR-050). See CreateOrder.
func (u *OrderUsecase) Create(ctx context.Context, buyer Viewer, assetID uuid.UUID, method string) (*entity.Order, bool, error) {
	return u.CreateOrder(ctx, buyer, OrderInput{AssetID: assetID, Method: method})
}

// CreateOrder opens an order for one license of an asset on the chosen rail.
// The amount, seller and destination come only from the server-side offer
// snapshot. Returns created=false when the buyer's identical open order is
// returned instead.
func (u *OrderUsecase) CreateOrder(ctx context.Context, buyer Viewer, in OrderInput) (*entity.Order, bool, error) {
	assetID := in.AssetID
	rail, err := u.railFor(in.Method, buyer)
	if err != nil {
		return nil, false, err
	}
	offer, err := u.store.GetOffer(ctx, assetID)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && !offer.Listed) {
		return nil, false, ErrOfferUnavailable
	}
	if err != nil {
		return nil, false, fmt.Errorf("OrderUsecase.Create: %w", err)
	}
	if offer.SellerID == buyer.AccountID {
		return nil, false, ErrSelfPurchase
	}
	// A sandbox seller's listing is a demo: no real-money rail may sell it (ADR-054).
	if in.Method != MethodEVMEscrow {
		demo, err := u.store.IsSandbox(ctx, offer.SellerID)
		if err != nil {
			return nil, false, fmt.Errorf("OrderUsecase.Create: %w", err)
		}
		if demo {
			return nil, false, ErrRailUnavailable
		}
	}
	lic, err := pickLicense(offer, in, u.now().UTC().Truncate(time.Microsecond))
	if err != nil {
		return nil, false, err
	}
	amount := priceOn(offer, lic.Tier, rail)
	if amount == nil {
		return nil, false, ErrRailUnavailable
	}
	var seller *entity.PayoutAccount
	if in.Method == MethodEVMEscrow {
		if seller, err = u.escrowSeller(ctx, offer.SellerID); err != nil {
			return nil, false, err
		}
	}

	for attempt := 0; ; attempt++ {
		if o, created, err := u.existing(ctx, buyer.AccountID, assetID, rail, lic.Tier); err != nil || o != nil {
			if err != nil {
				return o, created, err
			}
			return u.sameSettlement(ctx, o, in.Method, created)
		}
		o, err := u.newOrder(ctx, buyer, offer, rail, amount)
		if err != nil {
			return nil, false, err
		}
		o.LicenseTier, o.LicenseSlots, o.ProjectName = lic.Tier, lic.Slots, lic.ProjectName
		o.TermsVersion, o.TermsAcceptedAt = lic.TermsVersion, lic.TermsAcceptedAt
		if seller != nil {
			o.ChainID, o.Destination = u.cfg.Sandbox.ChainID, strings.ToLower(u.cfg.Sandbox.Contract)
		}
		err = u.store.InTx(ctx, func(tx *repository.Tx) error {
			if err := u.checkLicenseFree(ctx, tx, o, o.CreatedAt); err != nil {
				return err
			}
			if err := tx.InsertOrderChecked(ctx, o); err != nil {
				return err
			}
			if err := appendEvent(ctx, tx, o.ID, "", entity.StatusAwaitingPayment, entity.ActorBuyer, nil, o.CreatedAt); err != nil {
				return err
			}
			if seller != nil {
				if err := u.openContractOrder(ctx, tx, o, seller); err != nil {
					return err
				}
			}
			return enqueue(ctx, tx, TopicEscrowCreated, newOrderEvent(o, o.CreatedAt))
		})
		switch {
		case err == nil:
			return o, true, nil
		case attempt < 3 && (errors.Is(err, repository.ErrOpenOrderExists) || errors.Is(err, repository.ErrOrderCodeTaken)):
			continue // lost a race to a concurrent create, or a code collision: re-check and retry
		default:
			return nil, false, fmt.Errorf("OrderUsecase.Create: %w", err)
		}
	}
}

func (u *OrderUsecase) railFor(method string, buyer Viewer) (entity.Rail, error) {
	switch method {
	case MethodVietQR:
		return entity.RailFiatQR, nil
	case MethodFujiNative:
		if u.cfg.Treasury == "" {
			return "", ErrRailUnavailable
		}
		if !addressRe.MatchString(buyer.Wallet) {
			return "", ErrWalletRequired
		}
		return entity.RailOnchainWallet, nil
	case MethodEVMEscrow:
		if !u.cfg.Sandbox.Enabled {
			return "", ErrRailUnavailable
		}
		if !buyer.Sandbox {
			return "", ErrSandboxRequired
		}
		if !addressRe.MatchString(buyer.Wallet) {
			return "", ErrWalletRequired
		}
		return entity.RailOnchainWallet, nil
	default:
		return "", fmt.Errorf("%w: payment_method must be %q or %q", ErrValidation, MethodVietQR, MethodFujiNative)
	}
}

// existing returns the buyer's open order when it is on the same rail and
// license, and refuses a rail or license switch (ADR-004 P9) or buying a
// license again that adds nothing: Commercial may be bought once per end
// product (ADR-050 D1).
func (u *OrderUsecase) existing(ctx context.Context, buyerID, assetID uuid.UUID, rail entity.Rail, tier string) (*entity.Order, bool, error) {
	open, err := u.store.OpenOrder(ctx, buyerID, assetID)
	switch {
	case err == nil && open.Rail == rail && open.LicenseTier == tier:
		return open, false, nil
	case err == nil:
		return nil, false, &OrderOpenError{OrderID: open.ID}
	case !errors.Is(err, repository.ErrNotFound):
		return nil, false, fmt.Errorf("OrderUsecase.existing: %w", err)
	}
	if tier == entity.LicenseCommercial {
		return nil, false, nil
	}
	bought, err := u.store.HasPurchase(ctx, buyerID, assetID, tier)
	if err != nil {
		return nil, false, fmt.Errorf("OrderUsecase.existing: %w", err)
	}
	if bought {
		return nil, false, ErrAlreadyPurchased
	}
	return nil, false, nil
}

func (u *OrderUsecase) newOrder(ctx context.Context, buyer Viewer, offer *entity.Offer, rail entity.Rail, amount *big.Int) (*entity.Order, error) {
	policy, err := u.store.Policy(ctx, offer.VerificationLevel)
	if errors.Is(err, repository.ErrNotFound) {
		policy, err = u.store.Policy(ctx, "none")
	}
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.newOrder: %w", err)
	}
	tier, err := u.store.SellerRiskTier(ctx, offer.SellerID)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.newOrder: %w", err)
	}
	if tier > 0 && policy.HoldbackBps < u.cfg.RiskHoldbackBps {
		policy.HoldbackBps = u.cfg.RiskHoldbackBps
	}
	split, err := SplitAmount(amount, u.cfg.FeeBps, policy.HoldbackBps)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.newOrder: %w", err)
	}
	code, err := NewOrderCode()
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.newOrder: %w", err)
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	o := &entity.Order{
		ID: uuid.New(), OrderCode: code, BuyerID: buyer.AccountID, SellerID: offer.SellerID,
		AssetID: offer.AssetID, AssetVersion: offer.AssetVersion, Rail: rail, Currency: entity.CurrencyVND,
		Amount: new(big.Int).Set(amount), PlatformFee: split.Fee, HoldbackAmount: split.Holdback, SellerNet: split.SellerNet,
		VerificationLevel: policy.VerificationLevel, ClaimWindowDays: policy.ClaimWindowDays, HoldbackDays: policy.HoldbackDays,
		Status: entity.StatusAwaitingPayment, PaymentExpiresAt: now.Add(u.cfg.QRTTL), CreatedAt: now, UpdatedAt: now,
	}
	if rail == entity.RailOnchainWallet {
		o.Currency, o.PaymentExpiresAt = entity.CurrencyAVAXWei, now.Add(u.cfg.WalletTTL)
		o.PayerWallet, o.ChainID, o.Destination = strings.ToLower(buyer.Wallet), u.cfg.ChainID, strings.ToLower(u.cfg.Treasury)
		o.ChainRef = make([]byte, 32)
		if _, err := rand.Read(o.ChainRef); err != nil {
			return nil, fmt.Errorf("OrderUsecase.newOrder: %w", err)
		}
	}
	return o, nil
}

// OrderView is an order plus what its viewer needs to pay or follow it.
type OrderView struct {
	Order           *entity.Order
	QR              *provider.QR            // FIAT_QR, while payable
	Wallet          *WalletPayment          // ONCHAIN_WALLET, while payable
	Escrow          *EscrowPayment          // contract-held order, while payable (ADR-054)
	ChainSubmission *entity.ChainSubmission // latest reported tx
	// Now is the business clock (demo clock in development/test): the
	// deadlines above are on it, so the web counts down from here.
	Now time.Time
	// PostRelease: the buyer of a COMPLETED order (ADR-053); nil otherwise.
	PostRelease *PostRelease
	// ClaimDays is POST_RELEASE_CLAIM_DAYS, on every order: the web tells the
	// buyer before they confirm how long a problem can still be reported.
	ClaimDays int
	// ClaimsAfterRelease: a problem can still be reported after completion on
	// this order's rail.
	ClaimsAfterRelease bool
}

// PostRelease is what the buyer may still claim after completion.
type PostRelease struct {
	Available bool // inside ClaimDays, refundable rail, holdback held and free, no claim yet
	Deadline  time.Time
	ClaimDays int
	MaxAmount *big.Int // holdback still held
	Claim     *entity.PostReleaseClaim
	// Blocked says why a claim cannot be opened (ClaimBlocked*); empty when one
	// can, or when one already exists.
	Blocked string
}

// WalletPayment is exactly what the browser passes to sendTransaction.
type WalletPayment struct {
	Method    string    `json:"method"`
	ChainID   int64     `json:"chain_id"`
	From      string    `json:"from"`
	To        string    `json:"to"`
	AmountWei string    `json:"amount_wei"`
	Data      string    `json:"data"`
	ExpiresAt time.Time `json:"expires_at"`
}

// Get returns an order to its buyer, seller or an admin. Anyone else gets
// ErrNotFound so order ids cannot be probed.
func (u *OrderUsecase) Get(ctx context.Context, viewer Viewer, id uuid.UUID) (*OrderView, error) {
	o, err := u.store.GetOrder(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Get: %w", err)
	}
	if viewer.AccountID != o.BuyerID && viewer.AccountID != o.SellerID && !viewer.Admin {
		return nil, ErrNotFound
	}
	return u.View(ctx, viewer, o)
}

// View builds what a viewer sees of an order: payment instructions only for
// its buyer while it is payable.
func (u *OrderUsecase) View(ctx context.Context, viewer Viewer, o *entity.Order) (*OrderView, error) {
	v := &OrderView{Order: o, Now: u.now().UTC(), ClaimDays: u.cfg.ClaimDays}
	claims, err := u.refundableAfterRelease(ctx, o)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.view: %w", err)
	}
	v.ClaimsAfterRelease = claims
	if viewer.AccountID == o.BuyerID && o.Status == entity.StatusAwaitingPayment {
		if o.Rail == entity.RailFiatQR {
			qr := u.qr.QRFor(o.OrderCode, o.Amount.Int64())
			v.QR = &qr
		} else {
			escrow, err := u.escrowPayment(ctx, o)
			if err != nil {
				return nil, fmt.Errorf("OrderUsecase.view: %w", err)
			}
			if v.Escrow = escrow; escrow == nil {
				v.Wallet = &WalletPayment{Method: MethodFujiNative, ChainID: o.ChainID, From: o.PayerWallet, To: o.Destination,
					AmountWei: o.Amount.String(), Data: refHex(o.ChainRef), ExpiresAt: o.PaymentExpiresAt}
			}
		}
	}
	if o.Rail == entity.RailOnchainWallet {
		cs, err := u.store.LatestChainSubmission(ctx, o.ID)
		if err != nil {
			return nil, fmt.Errorf("OrderUsecase.view: %w", err)
		}
		v.ChainSubmission = cs
	}
	if viewer.AccountID == o.BuyerID && o.Status == entity.StatusCompleted && o.CompletedAt != nil {
		pr, err := u.postRelease(ctx, o, v.Now)
		if err != nil {
			return nil, fmt.Errorf("OrderUsecase.view: %w", err)
		}
		v.PostRelease = pr
	}
	return v, nil
}

func (u *OrderUsecase) postRelease(ctx context.Context, o *entity.Order, now time.Time) (*PostRelease, error) {
	held, pinned, err := u.store.HoldbackFree(ctx, o.ID)
	if err != nil {
		return nil, err
	}
	c, err := u.store.Claim(ctx, o.ID)
	if errors.Is(err, repository.ErrNotFound) {
		c, err = nil, nil
	}
	if err != nil {
		return nil, err
	}
	refundable, err := u.refundableAfterRelease(ctx, o)
	if err != nil {
		return nil, err
	}
	deadline := o.CompletedAt.AddDate(0, 0, u.cfg.ClaimDays)
	pr := &PostRelease{Deadline: deadline, ClaimDays: u.cfg.ClaimDays, MaxAmount: held, Claim: c}
	switch {
	case c != nil: // the claim's own status says it all
	case !refundable:
		pr.Blocked = ClaimBlockedRail
	case !now.Before(deadline):
		pr.Blocked = ClaimBlockedExpired
	case pinned || held.Sign() == 0:
		pr.Blocked = ClaimBlockedNoHoldback
	default:
		pr.Available = true
	}
	return pr, nil
}

// refundableAfterRelease: the holdback of a bank order is paid back by Prova, the
// one of a contract order still sits in ProvaEscrow (ADR-054). A treasury wallet
// order has neither.
func (u *OrderUsecase) refundableAfterRelease(ctx context.Context, o *entity.Order) (bool, error) {
	if o.Rail == entity.RailFiatQR {
		return true, nil
	}
	_, err := u.store.ContractOrder(ctx, o.ID)
	if errors.Is(err, repository.ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}

// Cancel lets the buyer abandon an unpaid order (spec §9).
func (u *OrderUsecase) Cancel(ctx context.Context, buyer Viewer, id uuid.UUID) (*entity.Order, error) {
	var out *entity.Order
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		o, err := u.lockOwn(ctx, tx, buyer, id)
		if err != nil {
			return err
		}
		if o.Status != entity.StatusAwaitingPayment {
			return ErrInvalidState
		}
		now := u.now()
		if err := transition(ctx, tx, o, entity.StatusCancelled, entity.ActorBuyer, nil, now); err != nil {
			return err
		}
		out = o
		return enqueue(ctx, tx, TopicEscrowCancelled, newOrderEvent(o, now))
	})
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Cancel: %w", err)
	}
	return out, nil
}

// SubmitChainTx records the buyer's tx hash as an untrusted hint and asks
// blockchain-service to verify it. It never marks the order paid.
func (u *OrderUsecase) SubmitChainTx(ctx context.Context, buyer Viewer, id uuid.UUID, txHash string) (*entity.ChainSubmission, error) {
	if !txHashRe.MatchString(txHash) {
		return nil, fmt.Errorf("%w: tx_hash must be 0x + 64 hex characters", ErrValidation)
	}
	txHash = strings.ToLower(txHash)
	var out *entity.ChainSubmission
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		o, err := u.lockOwn(ctx, tx, buyer, id)
		if err != nil {
			return err
		}
		// EXPIRED stays accepted: a tx sent just before expiry is still money
		// on the way, handled as a late payment (P7).
		if o.Rail != entity.RailOnchainWallet ||
			(o.Status != entity.StatusAwaitingPayment && o.Status != entity.StatusExpired) {
			return ErrInvalidState
		}
		cs := entity.ChainSubmission{TxHash: txHash, OrderID: o.ID, EventID: uuid.New(), Status: "PENDING", CreatedAt: u.now()}
		owner, inserted, err := tx.InsertChainSubmission(ctx, cs)
		if err != nil {
			return err
		}
		if owner != o.ID {
			return ErrTxAlreadyUsed
		}
		out = &cs
		if !inserted {
			return nil // same hash reported again: already being verified
		}
		// A contract order is funded from the deal itself; the hash only says "look now".
		if c, err := tx.ContractOrderTx(ctx, o.ID); err == nil {
			return enqueue(ctx, tx, TopicEscrowLookup, newEscrowLookup(o.ID, c.ChainID, o.ChainRef, o.PayerWallet, c.SellerWallet, o.Amount))
		} else if !errors.Is(err, repository.ErrNotFound) {
			return err
		}
		return enqueue(ctx, tx, TopicChainSubmitted, chainSubmitted{
			EventID: cs.EventID.String(), SchemaVersion: eventSchemaVersion, OrderID: o.ID.String(), ChainID: o.ChainID,
			TxHash: txHash, ExpectedFrom: o.PayerWallet, ExpectedTo: o.Destination, ExpectedAmountWei: o.Amount.String(),
			ExpectedData: refHex(o.ChainRef), ExpiresAt: o.PaymentExpiresAt})
	})
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.SubmitChainTx: %w", err)
	}
	return out, nil
}

// lockOwn locks an order the caller bought; other callers get ErrNotFound.
func (u *OrderUsecase) lockOwn(ctx context.Context, tx *repository.Tx, buyer Viewer, id uuid.UUID) (*entity.Order, error) {
	o, err := tx.LockOrder(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if o.BuyerID != buyer.AccountID {
		return nil, ErrNotFound
	}
	return o, nil
}

// ExpireDue moves unpaid orders past their payment window to EXPIRED
// (escrow-worker). A payment racing the expiry is serialized by the row
// lock: whichever commits first wins, and a late payment follows P7.
func (u *OrderUsecase) ExpireDue(ctx context.Context) (int, error) {
	now := u.now()
	ids, err := u.store.DueAwaiting(ctx, now, 100)
	if err != nil {
		return 0, fmt.Errorf("OrderUsecase.ExpireDue: %w", err)
	}
	n := 0
	for _, id := range ids {
		expired := false
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			o, err := tx.LockOrder(ctx, id)
			if err != nil {
				return err
			}
			if o.Status != entity.StatusAwaitingPayment || !o.PaymentExpiresAt.Before(now) {
				return nil // paid or cancelled meanwhile
			}
			if err := transition(ctx, tx, o, entity.StatusExpired, entity.ActorSystem, nil, now); err != nil {
				return err
			}
			expired = true
			return enqueue(ctx, tx, TopicEscrowExpired, newOrderEvent(o, now))
		})
		if err != nil {
			return n, fmt.Errorf("OrderUsecase.ExpireDue %s: %w", id, err)
		}
		if expired {
			n++
		}
	}
	return n, nil
}

// Mine lists the caller's newest orders as buyer (or seller), optionally for
// one asset — the checkout panel uses it to resume an order after a reload.
func (u *OrderUsecase) Mine(ctx context.Context, viewer Viewer, asSeller bool, assetID *uuid.UUID, status entity.Status) ([]repository.OrderListItem, error) {
	if status != "" && !knownStatus[status] {
		return nil, fmt.Errorf("%w: unknown status %q", ErrValidation, status)
	}
	// ponytail: newest 50, no cursor; add keyset paging (created_at, id) when a user has more.
	items, err := u.store.ListOrders(ctx, viewer.AccountID, asSeller, assetID, string(status), 50)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Mine: %w", err)
	}
	return items, nil
}
