// Package email is dispute-service's outbound mail (guest report
// confirmation links). Same SMTP/noop pair as user-service's email package:
// Mailhog locally, any SMTP relay in production.
package email

import (
	"context"
	"fmt"
	"log"
	"net/smtp"
	"strings"
)

// SMTPSender talks plain SMTP. Auth is optional (Mailhog needs none).
type SMTPSender struct {
	Host, Port, From, User, Pass string
}

// Send delivers one plain-text message. The context is honored only before
// dialing (net/smtp has no context support).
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
	if err := smtp.SendMail(s.Host+":"+s.Port, auth, s.From, []string{to}, []byte(msg)); err != nil {
		return fmt.Errorf("email.SMTPSender.Send: %w", err)
	}
	return nil
}

// NoopSender drops mail (dev without SMTP). It logs the subject only: the
// recipient is personal data and the body carries a one-time link.
type NoopSender struct{}

// Send logs and discards.
func (NoopSender) Send(_ context.Context, _, subject, _ string) error {
	log.Printf("email: noop sender, dropping %q", subject)
	return nil
}
