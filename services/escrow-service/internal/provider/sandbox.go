// Package provider holds the FIAT_QR payment provider. Only the sandbox
// exists until D1/D2 pick a real one (ADR-004 P10); the PaymentProvider
// interface is extracted when that second implementation arrives.
package provider

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/url"
	"strings"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// SandboxName is the :provider path segment of the webhook.
const SandboxName = "sandbox"

// SignatureHeader carries hex(HMAC-SHA256(secret, raw body)).
const SignatureHeader = "X-Sandbox-Signature"

// ErrBadSignature means the webhook was not signed by the provider.
var ErrBadSignature = errors.New("provider: bad webhook signature")

// ErrBadPayload means a signed webhook that cannot be understood.
var ErrBadPayload = errors.New("provider: bad webhook payload")

// Sandbox simulates a bank-transfer notification service (SePay/Casso
// style): one signed webhook per credited transfer.
type Sandbox struct {
	secret      []byte
	bankBIN     string
	accountNo   string
	accountName string
}

// NewSandbox returns a Sandbox provider for the platform receiving account.
func NewSandbox(secret, bankBIN, accountNo, accountName string) *Sandbox {
	return &Sandbox{secret: []byte(secret), bankBIN: bankBIN, accountNo: accountNo, accountName: accountName}
}

// QR is what the buyer needs to pay by bank transfer.
type QR struct {
	Provider    string `json:"provider"`
	QRURL       string `json:"qr_url"`
	BankBIN     string `json:"bank_bin"`
	AccountNo   string `json:"account_no"`
	AccountName string `json:"account_name"`
	AmountVND   int64  `json:"amount_vnd"`
	Content     string `json:"content"`
}

// QRFor builds a VietQR Quick Link image (img.vietqr.io renders a standard
// EMVCo VietQR that bank apps scan) with a fixed amount and the order code
// as transfer content (spec §7.1).
func (s *Sandbox) QRFor(orderCode string, amountVND int64) QR {
	q := url.Values{}
	q.Set("amount", fmt.Sprint(amountVND))
	q.Set("addInfo", orderCode)
	q.Set("accountName", s.accountName)
	return QR{
		Provider: SandboxName,
		QRURL: fmt.Sprintf("https://img.vietqr.io/image/%s-%s-compact2.png?%s",
			url.PathEscape(s.bankBIN), url.PathEscape(s.accountNo), q.Encode()),
		BankBIN: s.bankBIN, AccountNo: s.accountNo, AccountName: s.accountName,
		AmountVND: amountVND, Content: orderCode,
	}
}

// Webhook is the sandbox notification body.
type Webhook struct {
	TxnID       string    `json:"txn_id"`
	Amount      int64     `json:"amount"`
	Content     string    `json:"content"`
	AccountNo   string    `json:"account_no"`
	AccountName string    `json:"account_name"`
	ReceivedAt  time.Time `json:"received_at"`
}

// Sign returns the signature header value for a raw body.
func (s *Sandbox) Sign(body []byte) string {
	m := hmac.New(sha256.New, s.secret)
	m.Write(body)
	return hex.EncodeToString(m.Sum(nil))
}

// Parse verifies the signature on the exact raw body first, then decodes it.
func (s *Sandbox) Parse(body []byte, signature string) (entity.IncomingPayment, error) {
	got, err := hex.DecodeString(strings.TrimSpace(signature))
	if err != nil || !hmac.Equal(got, mustHex(s.Sign(body))) {
		return entity.IncomingPayment{}, ErrBadSignature
	}
	var w Webhook
	if err := json.Unmarshal(body, &w); err != nil {
		return entity.IncomingPayment{}, fmt.Errorf("%w: %v", ErrBadPayload, err)
	}
	if w.TxnID == "" || len(w.TxnID) > 128 || w.Amount <= 0 || w.ReceivedAt.IsZero() {
		return entity.IncomingPayment{}, fmt.Errorf("%w: txn_id, positive amount and received_at are required", ErrBadPayload)
	}
	sum := sha256.Sum256(body)
	return entity.IncomingPayment{
		Provider: SandboxName, TxnID: w.TxnID, Rail: entity.RailFiatQR, Amount: big.NewInt(w.Amount),
		Content: w.Content, PayerAccount: w.AccountNo, PayerName: w.AccountName,
		ReceivedAt: w.ReceivedAt, PayloadHash: sum[:], Actor: entity.ActorProviderWebhook,
	}, nil
}

func mustHex(s string) []byte {
	b, _ := hex.DecodeString(s)
	return b
}
