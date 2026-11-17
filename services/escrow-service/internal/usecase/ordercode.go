package usecase

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"strings"
)

// Order codes are what the buyer's bank app carries in the transfer content
// (spec §7.1): "FDA" + 6 random chars + 1 Luhn mod-32 check char = 10 chars,
// within VietQR's orderId (13) and content (23) limits. The alphabet drops the
// easily confused 0/O and 1/I; banks often uppercase, strip or re-space the
// content, so matching normalizes before searching.
const (
	codePrefix   = "FDA"
	codeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ" // 32 symbols
	codeBodyLen  = 6
	codeLen      = len(codePrefix) + codeBodyLen + 1
)

// NewOrderCode returns a random, checksummed order code.
func NewOrderCode() (string, error) {
	body := make([]byte, codeBodyLen)
	for i := range body {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(codeAlphabet))))
		if err != nil {
			return "", fmt.Errorf("usecase.NewOrderCode: %w", err)
		}
		body[i] = codeAlphabet[n.Int64()]
	}
	return codePrefix + string(body) + string(luhnCheck(string(body))), nil
}

// BillingCodePrefix marks billing-service plan invoices (ADR-048 §3): "PVS" + the same body and
// check char as an order code. Escrow routes a transfer to billing when its content holds a valid
// PVS code and no order code.
const BillingCodePrefix = "PVS"

// ValidOrderCode reports whether s is a well-formed order code with a valid check char.
func ValidOrderCode(s string) bool { return ValidCode(s, codePrefix) }

// ValidCode reports whether s is prefix + 6 alphabet chars + a valid check char.
func ValidCode(s, prefix string) bool {
	if len(prefix) != len(codePrefix) || len(s) != codeLen || !strings.HasPrefix(s, prefix) {
		return false
	}
	body := s[len(prefix) : codeLen-1]
	for i := 0; i < len(body); i++ {
		if strings.IndexByte(codeAlphabet, body[i]) < 0 {
			return false
		}
	}
	return luhnCheck(body) == s[codeLen-1]
}

// FindOrderCodes extracts every valid order code candidate from free-form
// transfer content ("CT tu NGUYEN VAN A fda-7k2q 9mx ..."), in order. It keeps
// only [A-Z0-9] after uppercasing, then checks every 10-char window. Joining
// words can create a false candidate that passes the checksum by chance
// (1/32, e.g. a stray "FDA" right before the code), so the caller keeps the
// candidate that is an actual order.
func FindOrderCodes(content string) []string { return FindCodes(content, codePrefix) }

// FindCodes is FindOrderCodes for any 3-char prefix (BillingCodePrefix for plan invoices).
func FindCodes(content, prefix string) []string {
	var b strings.Builder
	for _, r := range strings.ToUpper(content) {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	s := b.String()
	var out []string
	for i := 0; i+codeLen <= len(s); i++ {
		if ValidCode(s[i:i+codeLen], prefix) {
			out = append(out, s[i:i+codeLen])
		}
	}
	return out
}

// luhnCheck is the Luhn mod N check character over codeAlphabet: it catches
// every single-character substitution and most adjacent transpositions.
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
