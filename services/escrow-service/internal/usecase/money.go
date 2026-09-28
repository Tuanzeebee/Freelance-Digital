package usecase

import (
	"errors"
	"fmt"
	"math/big"
	"regexp"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// Split is how one order amount is divided. Fee + Holdback + Payout == Amount
// always holds; every share is rounded down and the remainder stays with the
// seller's payout.
type Split struct {
	Fee       *big.Int // platform_fee
	SellerNet *big.Int // amount - fee
	Holdback  *big.Int // kept holdback_days before release (P11)
	Payout    *big.Int // seller_net - holdback, paid on completion
}

const bpsDenominator = 10000

var errBadBps = errors.New("basis points must be within [0, 10000]")

// SplitAmount divides amount (VND or wei, any size) by basis points.
func SplitAmount(amount *big.Int, feeBps, holdbackBps int64) (Split, error) {
	if amount == nil || amount.Sign() <= 0 {
		return Split{}, fmt.Errorf("usecase.SplitAmount: amount must be positive")
	}
	if feeBps < 0 || feeBps > bpsDenominator || holdbackBps < 0 || holdbackBps > bpsDenominator {
		return Split{}, fmt.Errorf("usecase.SplitAmount: %w", errBadBps)
	}
	fee := bpsOf(amount, feeBps)
	net := new(big.Int).Sub(amount, fee)
	hold := bpsOf(net, holdbackBps)
	return Split{Fee: fee, SellerNet: net, Holdback: hold, Payout: new(big.Int).Sub(net, hold)}, nil
}

// bpsOf returns floor(x * bps / 10000) for x >= 0.
func bpsOf(x *big.Int, bps int64) *big.Int {
	r := new(big.Int).Mul(x, big.NewInt(bps))
	return r.Quo(r, big.NewInt(bpsDenominator))
}

var decimalRe = regexp.MustCompile(`^[0-9]{1,78}$`)

// ParseAmount parses a positive base-10 integer of at most 78 digits (fits
// NUMERIC(78,0)). Used for wei strings from events and DB text casts.
func ParseAmount(s string) (*big.Int, error) {
	if !decimalRe.MatchString(s) {
		return nil, fmt.Errorf("usecase.ParseAmount: %q is not a decimal integer", s)
	}
	v, _ := new(big.Int).SetString(s, 10) // regexp guarantees success
	if v.Sign() <= 0 {
		return nil, fmt.Errorf("usecase.ParseAmount: %q is not positive", s)
	}
	return v, nil
}

// posting is one (account, signed amount) leg of a ledger transaction.
type posting struct {
	account string
	amount  *big.Int
}

// debit/credit build postings; zero legs are dropped by ledgerTxn.
func debit(account string, v *big.Int) posting  { return posting{account, new(big.Int).Set(v)} }
func credit(account string, v *big.Int) posting { return posting{account, new(big.Int).Neg(v)} }

// ledgerTxn groups postings into one balanced transaction. The DB constraint
// trigger re-checks the balance at COMMIT; this catches bugs before the round trip.
func ledgerTxn(orderID *uuid.UUID, cur entity.Currency, legs ...posting) ([]entity.LedgerEntry, error) {
	group, sum := uuid.New(), new(big.Int)
	out := make([]entity.LedgerEntry, 0, len(legs))
	for _, l := range legs {
		if l.amount.Sign() == 0 {
			continue
		}
		sum.Add(sum, l.amount)
		out = append(out, entity.LedgerEntry{TxnGroup: group, OrderID: orderID, Account: l.account,
			Currency: cur, Amount: l.amount})
	}
	if sum.Sign() != 0 {
		return nil, fmt.Errorf("usecase.ledgerTxn: unbalanced by %s", sum)
	}
	return out, nil
}
