package usecase

import (
	"fmt"
	"math/big"
	"net/mail"
	"net/url"
	"strings"
	"time"
	_ "time/tzdata"
	"unicode/utf8"
)

func validateProfileContacts(in *UpdateProfileInput) error {
	for _, field := range []struct {
		value *string
		limit int
	}{{in.Location, 120}, {in.ContactEmail, 254}, {in.Github, 100}, {in.Twitter, 100}, {in.Telegram, 100}, {in.PortfolioURL, 2000}, {in.Timezone, 100}} {
		if field.value == nil {
			continue
		}
		*field.value = strings.TrimSpace(*field.value)
		if !utf8.ValidString(*field.value) || utf8.RuneCountInString(*field.value) > field.limit || strings.ContainsAny(*field.value, "\x00\r\n") {
			return fmt.Errorf("profile contacts: %w", ErrValidation)
		}
	}
	if in.ContactEmail != nil && *in.ContactEmail != "" {
		a, err := mail.ParseAddress(*in.ContactEmail)
		if err != nil || a.Address != *in.ContactEmail {
			return fmt.Errorf("profile contact email: %w", ErrValidation)
		}
	}
	if in.Timezone != nil && *in.Timezone != "" {
		if _, err := time.LoadLocation(*in.Timezone); err != nil {
			return fmt.Errorf("profile timezone: %w: use an IANA timezone", ErrValidation)
		}
	}
	if in.PortfolioURL != nil && *in.PortfolioURL != "" {
		u, err := url.Parse(*in.PortfolioURL)
		if err != nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
			return fmt.Errorf("profile portfolio URL: %w", ErrValidation)
		}
	}
	return nil
}
func validateEscrowAmounts(e EscrowCompletedEvent) error {
	if e.Currency == "" && e.Amount == "" && e.SellerNet == "" {
		return nil
	} // backward-compatible events
	if e.Currency != "VND" && e.Currency != "AVAX_WEI" {
		return fmt.Errorf("escrow currency: %w", ErrValidation)
	}
	for _, v := range []string{e.Amount, e.SellerNet} {
		if v == "" {
			continue
		}
		n, ok := new(big.Int).SetString(v, 10)
		if !ok || n.Sign() < 0 || len(v) > 78 || strings.HasPrefix(v, "+") {
			return fmt.Errorf("escrow amount: %w", ErrValidation)
		}
	}
	if e.Amount != "" && e.SellerNet != "" {
		a, _ := new(big.Int).SetString(e.Amount, 10)
		n, _ := new(big.Int).SetString(e.SellerNet, 10)
		if n.Cmp(a) > 0 {
			return fmt.Errorf("escrow net exceeds gross: %w", ErrValidation)
		}
	}
	return nil
}
