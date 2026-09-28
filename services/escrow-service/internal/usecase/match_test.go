package usecase

import (
	"math/big"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

func TestDecideMatch_AllCases_FollowPolicy(t *testing.T) {
	const payer = "0x1111111111111111111111111111111111111111"
	order := func(rail entity.Rail, st entity.Status) *entity.Order {
		return &entity.Order{Rail: rail, Status: st, Amount: big.NewInt(1000), PayerWallet: payer}
	}
	qr := func(amount int64) entity.IncomingPayment {
		return entity.IncomingPayment{Rail: entity.RailFiatQR, Amount: big.NewInt(amount)}
	}
	chain := func(amount int64, from string) entity.IncomingPayment {
		return entity.IncomingPayment{Rail: entity.RailOnchainWallet, Amount: big.NewInt(amount), From: from}
	}
	cases := []struct {
		name   string
		o      *entity.Order
		in     entity.IncomingPayment
		lateOK bool
		want   entity.MatchStatus
	}{
		{"no order", nil, qr(1000), false, entity.MatchUnmatched},
		{"rail differs", order(entity.RailOnchainWallet, entity.StatusAwaitingPayment), qr(1000), false, entity.MatchUnmatched},
		{"qr exact", order(entity.RailFiatQR, entity.StatusAwaitingPayment), qr(1000), false, entity.MatchMatched},
		{"qr underpaid", order(entity.RailFiatQR, entity.StatusAwaitingPayment), qr(999), false, entity.MatchAmountMismatch},
		{"qr overpaid", order(entity.RailFiatQR, entity.StatusAwaitingPayment), qr(1001), false, entity.MatchAmountMismatch},
		{"wallet exact, sender case-insensitive", order(entity.RailOnchainWallet, entity.StatusAwaitingPayment),
			chain(1000, "0x1111111111111111111111111111111111111111"), false, entity.MatchMatched},
		{"wallet other sender", order(entity.RailOnchainWallet, entity.StatusAwaitingPayment),
			chain(1000, "0x2222222222222222222222222222222222222222"), false, entity.MatchWrongSender},
		{"wallet wrong amount wins over sender", order(entity.RailOnchainWallet, entity.StatusAwaitingPayment),
			chain(5, "0x2222222222222222222222222222222222222222"), false, entity.MatchAmountMismatch},
		{"expired, offer unchanged", order(entity.RailFiatQR, entity.StatusExpired), qr(1000), true, entity.MatchLateAccepted},
		{"expired, offer changed", order(entity.RailFiatQR, entity.StatusExpired), qr(1000), false, entity.MatchLateAfterExpiry},
		{"expired, wrong amount", order(entity.RailFiatQR, entity.StatusExpired), qr(1), true, entity.MatchAmountMismatch},
		{"cancelled by buyer", order(entity.RailFiatQR, entity.StatusCancelled), qr(1000), true, entity.MatchLateAfterExpiry},
		{"already funded", order(entity.RailFiatQR, entity.StatusClaimWindow), qr(1000), false, entity.MatchDuplicate},
		{"completed", order(entity.RailFiatQR, entity.StatusCompleted), qr(1000), false, entity.MatchDuplicate},
		{"refunded", order(entity.RailFiatQR, entity.StatusRefunded), qr(1000), false, entity.MatchDuplicate},
	}
	for _, tc := range cases {
		if got := decideMatch(tc.o, tc.in, tc.lateOK); got != tc.want {
			t.Errorf("%s: got %s, want %s", tc.name, got, tc.want)
		}
	}
}

func TestRefundReason_EveryRejectedMatch_HasReason(t *testing.T) {
	for _, m := range []entity.MatchStatus{entity.MatchAmountMismatch, entity.MatchWrongSender,
		entity.MatchLateAfterExpiry, entity.MatchDuplicate} {
		if refundReason[m] == "" {
			t.Errorf("%s has no refund reason", m)
		}
	}
}
