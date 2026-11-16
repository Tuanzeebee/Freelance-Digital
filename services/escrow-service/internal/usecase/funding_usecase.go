package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// FundingUsecase turns authenticated incoming money — a signed bank webhook
// (FIAT_QR) or a verified chain tx (ONCHAIN_WALLET) — into order state. Both
// rails go through the same Fund (ADR-004 P6).
type FundingUsecase struct {
	store    *repository.Store
	dataKey  []byte
	chainID  int64
	treasury string
	now      func() time.Time
}

// NewFundingUsecase returns a FundingUsecase.
func NewFundingUsecase(store *repository.Store, dataKey []byte, chainID int64, treasury string) *FundingUsecase {
	return &FundingUsecase{store: store, dataKey: dataKey, chainID: chainID, treasury: treasury, now: Clock}
}

// FundResult is what happened to one incoming payment.
type FundResult struct {
	Match     entity.MatchStatus
	OrderID   *uuid.UUID
	Duplicate bool // this exact payment was already processed (redelivery)
}

// decideMatch is the whole matching policy. lateOK is only consulted for an
// EXPIRED order: the offer is still listed at the same price and the buyer
// has no other open or paid order for the asset (P7).
func decideMatch(o *entity.Order, in entity.IncomingPayment, lateOK bool) entity.MatchStatus {
	if o == nil || o.Rail != in.Rail {
		return entity.MatchUnmatched
	}
	switch o.Status {
	case entity.StatusAwaitingPayment, entity.StatusExpired:
		if in.Amount.Cmp(o.Amount) != 0 {
			return entity.MatchAmountMismatch
		}
		if o.Rail == entity.RailOnchainWallet && !strings.EqualFold(in.From, o.PayerWallet) {
			return entity.MatchWrongSender
		}
		if o.Status == entity.StatusAwaitingPayment {
			return entity.MatchMatched
		}
		if lateOK {
			return entity.MatchLateAccepted
		}
		return entity.MatchLateAfterExpiry
	case entity.StatusCancelled:
		return entity.MatchLateAfterExpiry
	default: // already funded or settled: this is a second payment
		return entity.MatchDuplicate
	}
}

// refundReason maps a non-accepted match onto refunds.reason.
var refundReason = map[entity.MatchStatus]string{
	entity.MatchAmountMismatch:  "amount_mismatch",
	entity.MatchWrongSender:     "wrong_sender",
	entity.MatchLateAfterExpiry: "late_payment",
	entity.MatchDuplicate:       "duplicate_payment",
	// ADR-050: the license was sold out or closed by an exclusive sale.
	entity.MatchLicenseUnavailable: "license_unavailable",
}

// Fund records one incoming payment exactly once and applies it:
//   - matched / late_accepted → CLAIM_WINDOW, ledger, payment.completed
//   - unmatched               → held for the admin queue
//   - anything else           → full refund queued back to the source
//
// The order row is locked before the payment row is written, so concurrent
// deliveries of the same payment serialize and the second is a no-op.
func (u *FundingUsecase) Fund(ctx context.Context, in entity.IncomingPayment) (FundResult, error) {
	var res FundResult
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		res = FundResult{}
		o, err := u.locate(ctx, tx, in)
		if err != nil {
			return err
		}
		lateOK := false
		if o != nil && o.Status == entity.StatusExpired {
			if lateOK, err = u.lateAcceptable(ctx, tx, o); err != nil {
				return err
			}
		}
		res.Match = decideMatch(o, in, lateOK)
		if res.Match == entity.MatchMatched || res.Match == entity.MatchLateAccepted {
			ok, err := licenseStillGrantable(ctx, tx, o, u.now().UTC())
			if err != nil {
				return err
			}
			if !ok {
				res.Match = entity.MatchLicenseUnavailable
			}
		}
		billingCode := ""
		if res.Match == entity.MatchUnmatched && in.Rail == entity.RailFiatQR {
			if codes := FindCodes(in.Content, BillingCodePrefix); len(codes) > 0 {
				res.Match, billingCode = entity.MatchBilling, codes[0]
			}
		}

		cur, clearing := entity.CurrencyVND, entity.AccountBankClearing
		if in.Rail == entity.RailOnchainWallet {
			cur, clearing = entity.CurrencyAVAXWei, entity.AccountChainClearing
		}
		p := repository.NewPayment{ID: uuid.New(), Provider: in.Provider, TxnID: in.TxnID, Rail: in.Rail, Currency: cur,
			Amount: in.Amount, Content: in.Content, PayerWallet: strings.ToLower(in.From),
			ReceivedAt: in.ReceivedAt, Match: res.Match, PayloadHash: in.PayloadHash}
		if res.Match != entity.MatchUnmatched && res.Match != entity.MatchBilling {
			p.OrderID, res.OrderID = &o.ID, &o.ID
		}
		if p.PayerAccountEnc, err = crypto.Seal(u.dataKey, in.PayerAccount); err != nil {
			return err
		}
		if p.PayerNameEnc, err = crypto.Seal(u.dataKey, in.PayerName); err != nil {
			return err
		}
		inserted, err := tx.InsertPayment(ctx, p)
		if err != nil {
			return err
		}
		if !inserted {
			res.Duplicate = true
			return nil
		}

		switch res.Match {
		case entity.MatchMatched, entity.MatchLateAccepted:
			return u.fund(ctx, tx, o, p.ID, in, cur, clearing)
		case entity.MatchBilling:
			entries, err := ledgerTxn(nil, cur, debit(clearing, in.Amount), credit(entity.AccountSubscriptionRevenue, in.Amount))
			if err != nil {
				return err
			}
			if err := tx.PostLedger(ctx, entries); err != nil {
				return err
			}
			// Same dedup as every payment: a redelivery hit InsertPayment's UNIQUE above and returned.
			return enqueue(ctx, tx, TopicBillingPaymentReceived, billingPayment{Provider: in.Provider, TxnID: in.TxnID,
				PaymentCode: billingCode, AmountVND: in.Amount.Int64(), ReceivedAt: in.ReceivedAt.UTC()})
		case entity.MatchUnmatched:
			entries, err := ledgerTxn(nil, cur, debit(clearing, in.Amount), credit(entity.AccountUnmatchedFunds, in.Amount))
			if err != nil {
				return err
			}
			return tx.PostLedger(ctx, entries)
		default:
			entries, err := ledgerTxn(&o.ID, cur, debit(clearing, in.Amount), credit(entity.AccountBuyerRefundable, in.Amount))
			if err != nil {
				return err
			}
			if err := tx.PostLedger(ctx, entries); err != nil {
				return err
			}
			return tx.InsertRefund(ctx, &o.ID, p.ID, cur, in.Amount, refundReason[res.Match])
		}
	})
	if err != nil {
		return FundResult{}, fmt.Errorf("FundingUsecase.Fund: %w", err)
	}
	return res, nil
}

// locate finds and locks the order a payment is for (nil when none).
func (u *FundingUsecase) locate(ctx context.Context, tx *repository.Tx, in entity.IncomingPayment) (*entity.Order, error) {
	if in.Rail == entity.RailOnchainWallet {
		o, err := tx.LockOrderByChainRef(ctx, in.ChainRef)
		if errors.Is(err, repository.ErrNotFound) {
			return nil, nil
		}
		return o, err
	}
	// Several candidates can pass the checksum after normalization; the real
	// one is the candidate that is an order.
	for _, code := range FindOrderCodes(in.Content) {
		o, err := tx.LockOrderByCode(ctx, code)
		if errors.Is(err, repository.ErrNotFound) {
			continue
		}
		return o, err
	}
	return nil, nil
}

func (u *FundingUsecase) lateAcceptable(ctx context.Context, tx *repository.Tx, o *entity.Order) (bool, error) {
	offer, err := u.store.GetOffer(ctx, o.AssetID)
	if errors.Is(err, repository.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	price := priceOn(offer, o.LicenseTier, o.Rail)
	if len(offer.Licenses) == 0 && o.LicenseTier != "" {
		price = nil // a licensed order against a pre-ADR-050 projection: never late-accept
	}
	if !offer.Listed || price == nil || price.Cmp(o.Amount) != 0 {
		return false, nil
	}
	other, err := tx.HasOtherActive(ctx, o.BuyerID, o.AssetID, o.ID)
	return !other, err
}

// fund moves the order into its claim window. For an asset the delivery is
// the download right itself, granted by asset-service on payment.completed.
func (u *FundingUsecase) fund(ctx context.Context, tx *repository.Tx, o *entity.Order, paymentID uuid.UUID,
	in entity.IncomingPayment, cur entity.Currency, clearing string) error {
	now := u.now().UTC().Truncate(time.Microsecond)
	ends := now.Add(time.Duration(o.ClaimWindowDays) * 24 * time.Hour)
	o.FundedAt, o.ClaimWindowEndsAt = &now, &ends
	if err := transition(ctx, tx, o, entity.StatusClaimWindow, in.Actor, in.PayloadHash, now); err != nil {
		return err
	}
	entries, err := ledgerTxn(&o.ID, cur, debit(clearing, in.Amount), credit(entity.AccountEscrowLiability, in.Amount))
	if err != nil {
		return err
	}
	if err := tx.PostLedger(ctx, entries); err != nil {
		return err
	}
	if err := enqueue(ctx, tx, TopicPaymentCompleted, newPaymentCompleted(o, paymentID, in, now)); err != nil {
		return err
	}
	if o.Exclusive() {
		if err := cancelOthers(ctx, tx, o, now); err != nil {
			return err
		}
	}
	return enqueue(ctx, tx, TopicEscrowFunded, newOrderEvent(o, now))
}

// chainOutcome is payment.chain_confirmed / payment.chain_rejected
// (blockchain-service payment.Outcome).
type chainOutcome struct {
	EventID   string    `json:"event_id"`
	OrderID   string    `json:"order_id"`
	ChainID   int64     `json:"chain_id"`
	TxHash    string    `json:"tx_hash"`
	From      string    `json:"from"`
	To        string    `json:"to"`
	AmountWei string    `json:"amount_wei"`
	Data      string    `json:"data"`
	Reason    string    `json:"reason"`
	At        time.Time `json:"at"`
}

// ApplyChainConfirmed funds a wallet-rail order from a verified tx. The
// verifier reports facts (value, sender, reference); matching happens here.
func (u *FundingUsecase) ApplyChainConfirmed(ctx context.Context, payload []byte) error {
	var e chainOutcome
	if err := json.Unmarshal(payload, &e); err != nil {
		return fmt.Errorf("FundingUsecase.ApplyChainConfirmed: %w: %v", queue.ErrPermanent, err)
	}
	// Defense in depth: only our chain and our treasury count as received money.
	if e.ChainID != u.chainID || u.treasury == "" || !strings.EqualFold(e.To, u.treasury) || !txHashRe.MatchString(e.TxHash) {
		return fmt.Errorf("FundingUsecase.ApplyChainConfirmed: %w: tx %s is not a payment to our treasury on chain %d",
			queue.ErrPermanent, e.TxHash, u.chainID)
	}
	amount, err := ParseAmount(e.AmountWei)
	if err != nil {
		return fmt.Errorf("FundingUsecase.ApplyChainConfirmed: %w: %v", queue.ErrPermanent, err)
	}
	ref, err := hex.DecodeString(strings.TrimPrefix(e.Data, "0x"))
	if err != nil {
		return fmt.Errorf("FundingUsecase.ApplyChainConfirmed: %w: %v", queue.ErrPermanent, err)
	}
	sum := sha256.Sum256(payload)
	res, err := u.Fund(ctx, entity.IncomingPayment{
		Provider: providerFuji, TxnID: strings.ToLower(e.TxHash), Rail: entity.RailOnchainWallet, Amount: amount,
		ChainRef: ref, From: e.From, ReceivedAt: e.At, PayloadHash: sum[:], Actor: entity.ActorChainVerifier,
	})
	if err != nil {
		return fmt.Errorf("FundingUsecase.ApplyChainConfirmed: %w", err)
	}
	log.Printf("chain tx %s → %s (duplicate=%v)", e.TxHash, res.Match, res.Duplicate)
	return u.store.SetChainSubmissionStatus(ctx, strings.ToLower(e.TxHash), "CONFIRMED", string(res.Match))
}

// ApplyChainRejected records why a reported tx did not count; no money moved.
func (u *FundingUsecase) ApplyChainRejected(ctx context.Context, payload []byte) error {
	var e chainOutcome
	if err := json.Unmarshal(payload, &e); err != nil || !txHashRe.MatchString(e.TxHash) {
		return fmt.Errorf("FundingUsecase.ApplyChainRejected: %w: bad payload", queue.ErrPermanent)
	}
	log.Printf("chain tx %s for order %s rejected: %s", e.TxHash, e.OrderID, e.Reason)
	return u.store.SetChainSubmissionStatus(ctx, strings.ToLower(e.TxHash), "REJECTED", e.Reason)
}

// Unmatched lists payments no order claimed (admin queue).
func (u *FundingUsecase) Unmatched(ctx context.Context) ([]entity.Payment, error) {
	ps, err := u.store.ListUnmatched(ctx, 200)
	if err != nil {
		return nil, fmt.Errorf("FundingUsecase.Unmatched: %w", err)
	}
	return ps, nil
}
