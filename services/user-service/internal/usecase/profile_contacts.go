package usecase

import (
	"fmt"
	"math/big"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"time"
	_ "time/tzdata"
	"unicode/utf8"
)

// FieldError is an invalid value of one profile field. It is an ErrValidation; the handler answers
// its Code so the client can show the message under that field (ADR-023).
type FieldError struct{ Code, Field string }

func (e *FieldError) Error() string { return "profile " + e.Field + ": " + ErrValidation.Error() }
func (e *FieldError) Unwrap() error { return ErrValidation }

var (
	ErrInvalidLocation     = &FieldError{"INVALID_LOCATION", "location"}
	ErrInvalidContactEmail = &FieldError{"INVALID_CONTACT_EMAIL", "contact_email"}
	ErrInvalidGithub       = &FieldError{"INVALID_GITHUB", "github"}
	ErrInvalidTwitter      = &FieldError{"INVALID_TWITTER", "twitter"}
	ErrInvalidTelegram     = &FieldError{"INVALID_TELEGRAM", "telegram"}
	ErrInvalidPortfolioURL = &FieldError{"INVALID_PORTFOLIO_URL", "portfolio_url"}
	ErrInvalidTimezone     = &FieldError{"INVALID_TIMEZONE", "timezone"}
	ErrInvalidCountry      = &FieldError{"INVALID_COUNTRY", "country"}
)

// Usernames only (the client strips pasted profile URLs and "@"), as each network allows them.
var (
	githubUser   = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$`) // 1-39, inner hyphens
	twitterUser  = regexp.MustCompile(`^[A-Za-z0-9_]{1,15}$`)
	telegramUser = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9]$`) // 5-32
)

func validateProfileContacts(in *UpdateProfileInput) error {
	for _, field := range []struct {
		value *string
		limit int
		err   *FieldError
	}{{in.Location, 120, ErrInvalidLocation}, {in.ContactEmail, 254, ErrInvalidContactEmail}, {in.Github, 100, ErrInvalidGithub}, {in.Twitter, 100, ErrInvalidTwitter},
		{in.Telegram, 100, ErrInvalidTelegram}, {in.PortfolioURL, 2000, ErrInvalidPortfolioURL}, {in.Timezone, 100, ErrInvalidTimezone}} {
		if field.value == nil {
			continue
		}
		*field.value = strings.TrimSpace(*field.value)
		if !utf8.ValidString(*field.value) || utf8.RuneCountInString(*field.value) > field.limit || strings.ContainsAny(*field.value, "\x00\r\n") {
			return field.err
		}
	}
	if in.ContactEmail != nil && *in.ContactEmail != "" {
		a, err := mail.ParseAddress(*in.ContactEmail)
		if err != nil || a.Address != *in.ContactEmail {
			return ErrInvalidContactEmail
		}
	}
	for _, handle := range []struct {
		value *string
		re    *regexp.Regexp
		err   *FieldError
	}{{in.Github, githubUser, ErrInvalidGithub}, {in.Twitter, twitterUser, ErrInvalidTwitter}, {in.Telegram, telegramUser, ErrInvalidTelegram}} {
		if handle.value != nil && *handle.value != "" && (!handle.re.MatchString(*handle.value) || strings.Contains(*handle.value, "--")) {
			return handle.err
		}
	}
	if in.Timezone != nil && *in.Timezone != "" {
		if _, err := time.LoadLocation(*in.Timezone); err != nil {
			return ErrInvalidTimezone
		}
	}
	if in.PortfolioURL != nil && *in.PortfolioURL != "" {
		u, err := url.Parse(*in.PortfolioURL)
		if err != nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
			return ErrInvalidPortfolioURL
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
