// Package usecase holds billing-service business logic (ADR-048).
package usecase

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"unicode/utf8"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

// Errors of the pure rules.
var (
	ErrActionDisabled = errors.New("ai action disabled")
	ErrInputEmpty     = errors.New("input is empty")
	ErrInputTooLong   = errors.New("input is too long")
)

// CreditCost is the credit price of running action a on input (D7): short_cost up to
// long_threshold_chars Unicode characters, long_cost above, refused above max_input_chars.
func CreditCost(a entity.AIAction, input string) (int, error) {
	if !a.Enabled {
		return 0, ErrActionDisabled
	}
	if strings.TrimSpace(input) == "" {
		return 0, ErrInputEmpty
	}
	return costForChars(a, utf8.RuneCountInString(input))
}

// CreditCostForChars prices a preview by length alone (GET /billing/ai/quote?chars=), without
// building an input: chars comes from the client, so a string of that size could exhaust memory.
func CreditCostForChars(a entity.AIAction, chars int) (int, error) {
	if !a.Enabled {
		return 0, ErrActionDisabled
	}
	if chars <= 0 {
		return 0, ErrInputEmpty
	}
	return costForChars(a, chars)
}

func costForChars(a entity.AIAction, n int) (int, error) {
	switch {
	case n > a.MaxInputChars:
		return 0, ErrInputTooLong
	case n > a.LongThresholdChars:
		return a.LongCost, nil
	default:
		return a.ShortCost, nil
	}
}

// EffectiveLimit is the per-kind project limit of an account on plan p (D4, D16); nil is unlimited.
// The KYC and profile bonus slots apply only to the free plan.
func EffectiveLimit(p entity.Plan, a entity.Account) *int {
	if p.ProjectLimit == nil {
		return nil
	}
	n := *p.ProjectLimit
	if p.Code == entity.PlanFree {
		if a.KYCVerified {
			n += p.KYCBonusSlots
		}
		if a.ProfileComplete {
			n += p.ProfileBonusSlots
		}
	}
	return &n
}

// Payment codes are what a VietQR transfer carries for a plan invoice: "PVS" + 6 random chars + 1
// Luhn mod-32 check char = 10 chars. Same alphabet and check as escrow-service's order codes
// (services/escrow-service/internal/usecase/ordercode.go), which use the prefix "FDA"; escrow routes
// a transfer to billing when its content holds a valid PVS code and no order code (ADR-048 §3).
const (
	paymentCodePrefix = "PVS"
	codeAlphabet      = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ" // 32 symbols, no 0/O/1/I
	codeBodyLen       = 6
	paymentCodeLen    = len(paymentCodePrefix) + codeBodyLen + 1
)

// NewPaymentCode returns a random, checksummed payment code.
func NewPaymentCode() (string, error) {
	body := make([]byte, codeBodyLen)
	for i := range body {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(codeAlphabet))))
		if err != nil {
			return "", fmt.Errorf("usecase.NewPaymentCode: %w", err)
		}
		body[i] = codeAlphabet[n.Int64()]
	}
	return paymentCodePrefix + string(body) + string(luhnCheck(string(body))), nil
}

// ValidPaymentCode reports whether s is a well-formed payment code with a valid check char.
func ValidPaymentCode(s string) bool {
	if len(s) != paymentCodeLen || !strings.HasPrefix(s, paymentCodePrefix) {
		return false
	}
	body := s[len(paymentCodePrefix) : paymentCodeLen-1]
	for i := 0; i < len(body); i++ {
		if strings.IndexByte(codeAlphabet, body[i]) < 0 {
			return false
		}
	}
	return luhnCheck(body) == s[paymentCodeLen-1]
}

// luhnCheck is the Luhn mod N check character over codeAlphabet (copy of escrow-service's).
func luhnCheck(body string) byte {
	n := len(codeAlphabet)
	factor, sum := 2, 0
	for i := len(body) - 1; i >= 0; i-- {
		addend := factor * strings.IndexByte(codeAlphabet, body[i])
		addend = addend/n + addend%n
		sum += addend
		if factor == 2 {
			factor = 1
		} else {
			factor = 2
		}
	}
	return codeAlphabet[(n-sum%n)%n]
}
