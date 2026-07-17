// Package email defines the outbound-mail port for the auth module (spec D6:
// interface + smtp impl for local Mailhog / any SMTP relay + noop for tests).
// Swapping to Resend later means adding one more implementation.
package email

import (
	"context"
	"fmt"
	"log"
	"net/smtp"
	"strings"
)

// Sender delivers a plain-text email.
type Sender interface {
	Send(ctx context.Context, to, subject, body string) error
}

// SMTPSender talks plain SMTP. Auth is optional (Mailhog needs none).
type SMTPSender struct {
	Host string
	Port string
	From string
	User string // optional
	Pass string // optional
}

// NewSMTPSender constructs an SMTPSender.
func NewSMTPSender(host, port, from, user, pass string) *SMTPSender {
	return &SMTPSender{Host: host, Port: port, From: from, User: user, Pass: pass}
}

// Send delivers one message. The context is honored only for cancellation
// before dialing (net/smtp has no context support).
func (s *SMTPSender) Send(ctx context.Context, to, subject, body string) error {
	if err := ctx.Err(); err != nil {
		return fmt.Errorf("email.SMTPSender.Send: %w", err)
	}
	msg := strings.Join([]string{
		"From: " + s.From,
		"To: " + to,
		"Subject: " + subject,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		body,
	}, "\r\n")

	var auth smtp.Auth
	if s.User != "" {
		auth = smtp.PlainAuth("", s.User, s.Pass, s.Host)
	}
	addr := s.Host + ":" + s.Port
	if err := smtp.SendMail(addr, auth, s.From, []string{to}, []byte(msg)); err != nil {
		return fmt.Errorf("email.SMTPSender.Send: %w", err)
	}
	return nil
}

// NoopSender drops mail on the floor. Used in tests and when SMTP is not
// configured; logs the recipient (never the body — it can contain OTPs).
type NoopSender struct{}

// Send logs and discards.
func (NoopSender) Send(_ context.Context, to, subject, _ string) error {
	log.Printf("email: noop sender, dropping mail to=%s subject=%q", to, subject)
	return nil
}
