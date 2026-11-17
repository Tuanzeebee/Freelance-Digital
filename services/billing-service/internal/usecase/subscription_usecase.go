package usecase

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Errors of the subscription flow; the handler maps them onto HTTP codes.
var (
	ErrValidation        = errors.New("validation failed")
	ErrKindNotAllowed    = errors.New("checkout kind not allowed in the current plan state")
	ErrRailUnavailable   = errors.New("payment rail unavailable")
	ErrInvoiceNotExpired = errors.New("invoice is still payable")
	ErrProvider          = errors.New("payment provider error")
)

// InvoiceTTL is how long a VietQR invoice (and its payment code) stays open.
const InvoiceTTL = 15 * time.Minute

// QRConfig is the receiving account of VietQR transfers: the same account escrow-service uses,
// because escrow owns the bank webhook (ADR-048 §3).
type QRConfig struct {
	BankBIN, AccountNo, AccountName string
}

// QR is what the checkout screen renders for a VietQR invoice.
type QR struct {
	ImageURL    string `json:"image_url"`
	BankBIN     string `json:"bank_bin"`
	AccountNo   string `json:"account_no"`
	AccountName string `json:"account_name"`
	AmountVND   int64  `json:"amount_vnd"`
	Content     string `json:"content"` // the payment code to put in the transfer content
}

// CheckoutInput is a request to open an invoice. Buyer fields are optional (internal invoice, R2).
type CheckoutInput struct {
	Plan, Kind, Rail, IdempotencyKey      string
	BuyerName, BuyerTaxCode, BuyerAddress string
}

// CheckoutResult is the opened invoice and, for VietQR, its QR.
type CheckoutResult struct {
	Invoice entity.Invoice `json:"invoice"`
	QR      *QR            `json:"qr"`
	// CheckoutURL is the Stripe Checkout page of a new Stripe plan; empty otherwise.
	CheckoutURL string `json:"checkout_url,omitempty"`
}

// SubscriptionUsecase opens invoices and runs the plan lifecycle.
type SubscriptionUsecase struct {
	store *repository.Store
	now   func() time.Time
	qr    QRConfig
	// Stripe is the test-mode Stripe rail, nil when STRIPE_SECRET_KEY is empty (ADR-048 R1).
	Stripe *provider.Stripe
}

// NewSubscriptionUsecase returns a SubscriptionUsecase.
func NewSubscriptionUsecase(store *repository.Store, now func() time.Time, qr QRConfig) *SubscriptionUsecase {
	return &SubscriptionUsecase{store: store, now: now, qr: qr}
}

var taxCodeRe = regexp.MustCompile(`^[0-9]{10}(-[0-9]{3})?$`) // MST: 10 digits, branch suffix -NNN

func (in *CheckoutInput) validate() error {
	in.IdempotencyKey = strings.TrimSpace(in.IdempotencyKey)
	in.BuyerName, in.BuyerTaxCode, in.BuyerAddress = strings.TrimSpace(in.BuyerName),
		strings.TrimSpace(in.BuyerTaxCode), strings.TrimSpace(in.BuyerAddress)
	switch {
	case in.IdempotencyKey == "" || len(in.IdempotencyKey) > 100:
		return fmt.Errorf("%w: idempotency key", ErrValidation)
	case in.Plan != entity.PlanPlus && in.Plan != entity.PlanPro:
		return fmt.Errorf("%w: plan", ErrValidation)
	case in.Kind != entity.InvoiceNew && in.Kind != entity.InvoiceRenewal && in.Kind != entity.InvoiceUpgrade:
		return fmt.Errorf("%w: kind", ErrValidation)
	case in.Rail != entity.RailVietQR && in.Rail != entity.RailStripe:
		return fmt.Errorf("%w: rail", ErrValidation)
	case utf8.RuneCountInString(in.BuyerName) > 200 || utf8.RuneCountInString(in.BuyerAddress) > 300:
		return fmt.Errorf("%w: buyer", ErrValidation)
	case in.BuyerTaxCode != "" && !taxCodeRe.MatchString(in.BuyerTaxCode):
		return fmt.Errorf("%w: buyer_tax_code", ErrValidation)
	}
	return nil
}

// kindAllowed is the checkout rule of ADR-048 §5: new only without a live plan, renewal of the
// live plan, upgrade only plus → pro.
func kindAllowed(kind, plan string, live *entity.Subscription) bool {
	switch kind {
	case entity.InvoiceNew:
		return live == nil
	case entity.InvoiceRenewal:
		return live != nil && live.PlanCode == plan
	case entity.InvoiceUpgrade:
		return live != nil && live.PlanCode == entity.PlanPlus && plan == entity.PlanPro
	}
	return false
}

// railAllowed keeps one payer per plan: Stripe sells new plans and upgrades its own subscription,
// and renews by itself; VietQR cannot pay a plan Stripe is still going to renew.
func railAllowed(kind, rail string, live *entity.Subscription) bool {
	onStripe := live != nil && live.Rail == entity.RailStripe && live.StripeSubscriptionID != ""
	if rail == entity.RailStripe {
		return kind == entity.InvoiceNew || (kind == entity.InvoiceUpgrade && onStripe)
	}
	return !(onStripe && live.Renew)
}

// Checkout opens an invoice for plan/kind, voiding the account's previous open invoice. The same
// idempotency key returns the same invoice. Plus with no intro used yet costs the intro price.
func (u *SubscriptionUsecase) Checkout(ctx context.Context, acct uuid.UUID, in CheckoutInput) (*CheckoutResult, error) {
	if err := in.validate(); err != nil {
		return nil, fmt.Errorf("SubscriptionUsecase.Checkout: %w", err)
	}
	if in.Rail == entity.RailStripe && u.Stripe == nil {
		return nil, fmt.Errorf("SubscriptionUsecase.Checkout: %w", ErrRailUnavailable)
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	var inv entity.Invoice
	var plan entity.Plan
	var live *entity.Subscription
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := ensureAccount(ctx, tx, acct, now); err != nil {
			return err
		}
		a, err := tx.LockAccount(ctx, acct)
		if err != nil {
			return err
		}
		if live, err = tx.LiveSubscription(ctx, acct); err != nil {
			return err
		}
		if plan, err = tx.Plan(ctx, in.Plan); err != nil {
			return err
		}
		if old, err := tx.InvoiceByKey(ctx, acct, in.IdempotencyKey); err == nil {
			inv = *old
			return nil
		} else if !errors.Is(err, repository.ErrNotFound) {
			return err
		}
		if !kindAllowed(in.Kind, in.Plan, live) || !railAllowed(in.Kind, in.Rail, live) {
			return ErrKindNotAllowed
		}
		inv, err = u.newInvoice(ctx, tx, a, plan, in, live, now)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("SubscriptionUsecase.Checkout: %w", err)
	}
	res := u.result(inv)
	if inv.Rail == entity.RailStripe && inv.Status == entity.InvoiceOpen {
		if err := u.stripeCheckout(ctx, res, plan, live); err != nil {
			return nil, fmt.Errorf("SubscriptionUsecase.Checkout: %w", err)
		}
	}
	return res, nil
}

// stripeCheckout starts paying an open Stripe invoice after its row is committed. Both calls are
// idempotent on the invoice id, so a retried checkout repeats them safely: a new plan gets a
// Checkout Session URL; an upgrade charges the card on file and waits for invoice.paid.
func (u *SubscriptionUsecase) stripeCheckout(ctx context.Context, res *CheckoutResult, plan entity.Plan,
	live *entity.Subscription) error {
	inv := res.Invoice
	if inv.Kind == entity.InvoiceNew {
		url, err := u.Stripe.CreateCheckout(ctx, inv, plan)
		if err != nil {
			return fmt.Errorf("%w: %v", ErrProvider, err)
		}
		res.CheckoutURL = url
		return nil
	}
	if inv.StripeInvoiceID != "" || live == nil {
		return nil // already charged
	}
	stripeInv, err := u.Stripe.Upgrade(ctx, live.StripeSubscriptionID, inv, plan)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrProvider, err)
	}
	return u.store.InTx(ctx, func(tx *repository.Tx) error { return tx.SetStripeInvoice(ctx, inv.ID, stripeInv) })
}

func (u *SubscriptionUsecase) newInvoice(ctx context.Context, tx *repository.Tx, a entity.Account, plan entity.Plan,
	in CheckoutInput, live *entity.Subscription, now time.Time) (entity.Invoice, error) {
	inv := entity.Invoice{ID: uuid.New(), AccountID: a.ID, IdempotencyKey: in.IdempotencyKey, Kind: in.Kind,
		PlanCode: plan.Code, Rail: in.Rail, AmountVND: plan.PriceVND, Status: entity.InvoiceOpen,
		ExpiresAt: now.Add(InvoiceTTL), BuyerName: in.BuyerName, BuyerTaxCode: in.BuyerTaxCode,
		BuyerAddress: in.BuyerAddress, CreatedAt: now}
	if live != nil {
		inv.SubscriptionID = &live.ID
	}
	if in.Kind == entity.InvoiceNew && plan.IntroPriceVND != nil && a.IntroUsedAt == nil {
		inv.AmountVND, inv.IsIntro = *plan.IntroPriceVND, true
	}
	var err error
	if inv.Number, err = tx.NextInvoiceNumber(ctx, now); err != nil {
		return inv, err
	}
	if inv.PaymentCode, err = NewPaymentCode(); err != nil {
		return inv, err
	}
	if err := tx.VoidOpenInvoices(ctx, a.ID); err != nil {
		return inv, err
	}
	return inv, tx.InsertInvoice(ctx, inv)
}

// Refresh replaces an expired VietQR invoice with a new open one for the same plan and kind. A
// second refresh of the same invoice returns the replacement it already made.
func (u *SubscriptionUsecase) Refresh(ctx context.Context, acct, id uuid.UUID) (*CheckoutResult, error) {
	now := u.now().UTC().Truncate(time.Microsecond)
	var inv entity.Invoice
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		a, err := tx.LockAccount(ctx, acct)
		if err != nil {
			return err
		}
		old, err := tx.LockInvoice(ctx, acct, id)
		if err != nil {
			return err
		}
		key := "refresh:" + old.ID.String()
		if again, err := tx.InvoiceByKey(ctx, acct, key); err == nil {
			inv = *again
			return nil
		} else if !errors.Is(err, repository.ErrNotFound) {
			return err
		}
		expired := old.Status == entity.InvoiceExpired || (old.Status == entity.InvoiceOpen && !now.Before(old.ExpiresAt))
		if !expired || old.Rail != entity.RailVietQR {
			return ErrInvoiceNotExpired
		}
		live, err := tx.LiveSubscription(ctx, acct)
		if err != nil {
			return err
		}
		if !kindAllowed(old.Kind, old.PlanCode, live) {
			return ErrKindNotAllowed
		}
		if old.Status == entity.InvoiceOpen {
			if err := tx.SetInvoiceStatus(ctx, old.ID, entity.InvoiceExpired); err != nil {
				return err
			}
		}
		plan, err := tx.Plan(ctx, old.PlanCode)
		if err != nil {
			return err
		}
		inv, err = u.newInvoice(ctx, tx, a, plan, CheckoutInput{Plan: old.PlanCode, Kind: old.Kind, Rail: old.Rail,
			IdempotencyKey: key, BuyerName: old.BuyerName, BuyerTaxCode: old.BuyerTaxCode, BuyerAddress: old.BuyerAddress},
			live, now)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("SubscriptionUsecase.Refresh: %w", err)
	}
	return u.result(inv), nil
}

// Invoice reads one of the caller's invoices (another account's is ErrNotFound).
func (u *SubscriptionUsecase) Invoice(ctx context.Context, acct, id uuid.UUID) (*entity.Invoice, error) {
	inv, err := u.store.Invoice(ctx, acct, id)
	if err != nil {
		return nil, fmt.Errorf("SubscriptionUsecase.Invoice: %w", err)
	}
	return inv, nil
}

// InvoicePageSize caps the invoice list (one per month at most is normal use).

// Invoices lists the caller's latest invoices, newest first.
func (u *SubscriptionUsecase) Invoices(ctx context.Context, acct uuid.UUID, q entity.PageQuery) ([]entity.Invoice, int, error) {
	if err := validPage(q); err != nil {
		return nil, 0, fmt.Errorf("SubscriptionUsecase.Invoices: %w", err)
	}
	list, total, err := u.store.Invoices(ctx, acct, q)
	if err != nil {
		return nil, 0, fmt.Errorf("SubscriptionUsecase.Invoices: %w", err)
	}
	return list, total, nil
}

func (u *SubscriptionUsecase) result(inv entity.Invoice) *CheckoutResult {
	res := &CheckoutResult{Invoice: inv}
	if inv.Rail == entity.RailVietQR && inv.Status == entity.InvoiceOpen {
		res.QR = u.qrFor(inv.PaymentCode, inv.AmountVND)
	}
	return res
}

// qrFor builds a VietQR Quick Link image with a fixed amount and the payment code as transfer
// content, exactly as escrow-service's provider.Sandbox.QRFor does for order codes.
func (u *SubscriptionUsecase) qrFor(code string, amount int64) *QR {
	q := url.Values{}
	q.Set("amount", fmt.Sprint(amount))
	q.Set("addInfo", code)
	q.Set("accountName", u.qr.AccountName)
	return &QR{
		ImageURL: fmt.Sprintf("https://img.vietqr.io/image/%s-%s-compact2.png?%s",
			url.PathEscape(u.qr.BankBIN), url.PathEscape(u.qr.AccountNo), q.Encode()),
		BankBIN: u.qr.BankBIN, AccountNo: u.qr.AccountNo, AccountName: u.qr.AccountName, AmountVND: amount, Content: code,
	}
}
