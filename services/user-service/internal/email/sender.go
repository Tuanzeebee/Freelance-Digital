// Package email defines the outbound-mail port for the auth module (spec D6:
// interface + smtp impl for local Mailhog / any SMTP relay + noop for tests).
// Swapping to Resend later means adding one more implementation.
package email

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"log"
	"mime"
	"mime/multipart"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"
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
	msg, err := buildMessage(Lang(ctx), s.From, to, subject, body)
	if err != nil {
		return fmt.Errorf("email.SMTPSender.Send: %w", err)
	}

	var auth smtp.Auth
	if s.User != "" {
		auth = smtp.PlainAuth("", s.User, s.Pass, s.Host)
	}
	addr := s.Host + ":" + s.Port
	if err := smtp.SendMail(addr, auth, s.From, []string{to}, msg); err != nil {
		return fmt.Errorf("email.SMTPSender.Send: %w", err)
	}
	return nil
}

// buildMessage assembles
//
//	multipart/related
//	├─ multipart/alternative
//	│  ├─ text/plain   ← FIRST: the demo/E2E scripts regex the OTP out of the raw
//	│  └─ text/html       Mailhog body; clients still render the last part (HTML)
//	└─ image/png       ← the logo, referenced as cid:logo@prova
func buildMessage(lang, from, to, subject, body string) ([]byte, error) {
	html, err := renderHTML(lang, subject, body)
	if err != nil {
		return nil, err
	}
	var alt bytes.Buffer
	aw := multipart.NewWriter(&alt)
	for _, p := range []struct{ ctype, content string }{
		{"text/plain; charset=UTF-8", body},
		{"text/html; charset=UTF-8", html},
	} {
		if err := writePart(aw, textproto.MIMEHeader{
			"Content-Type":              {p.ctype},
			"Content-Transfer-Encoding": {"8bit"},
		}, []byte(p.content)); err != nil {
			return nil, err
		}
	}
	if err := aw.Close(); err != nil {
		return nil, err
	}

	var rel bytes.Buffer
	rw := multipart.NewWriter(&rel)
	if err := writePart(rw, textproto.MIMEHeader{
		"Content-Type": {"multipart/alternative; boundary=" + aw.Boundary()},
	}, alt.Bytes()); err != nil {
		return nil, err
	}
	if err := writePart(rw, textproto.MIMEHeader{
		"Content-Type":              {"image/png"},
		"Content-Transfer-Encoding": {"base64"},
		"Content-ID":                {"<" + logoCID + ">"},
		"Content-Disposition":       {`inline; filename="prova.png"`},
	}, base64Lines(logoPNG)); err != nil {
		return nil, err
	}
	if err := rw.Close(); err != nil {
		return nil, err
	}

	head := strings.Join([]string{
		"From: " + (&mail.Address{Name: "Prova", Address: from}).String(),
		"To: " + to,
		"Subject: " + mime.QEncoding.Encode("utf-8", subject), // RFC 2047: Vietnamese subjects
		"Date: " + time.Now().Format(time.RFC1123Z),
		"MIME-Version: 1.0",
		`Content-Type: multipart/related; type="multipart/alternative"; boundary=` + rw.Boundary(),
		"", "",
	}, "\r\n")
	return append([]byte(head), rel.Bytes()...), nil
}

func writePart(w *multipart.Writer, h textproto.MIMEHeader, content []byte) error {
	pw, err := w.CreatePart(h)
	if err != nil {
		return err
	}
	_, err = pw.Write(content)
	return err
}

// base64Lines encodes b wrapped at 76 columns (RFC 2045).
func base64Lines(b []byte) []byte {
	enc := base64.StdEncoding.EncodeToString(b)
	var out bytes.Buffer
	for len(enc) > 76 {
		out.WriteString(enc[:76] + "\r\n")
		enc = enc[76:]
	}
	out.WriteString(enc)
	return out.Bytes()
}

// NoopSender drops mail on the floor. Used in tests and when SMTP is not
// configured; logs the recipient (never the body — it can contain OTPs).
type NoopSender struct{}

// Send logs and discards.
func (NoopSender) Send(_ context.Context, to, subject, _ string) error {
	log.Printf("email: noop sender, dropping mail to=%s subject=%q", to, subject)
	return nil
}
