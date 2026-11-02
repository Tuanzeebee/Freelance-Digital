package provider

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strconv"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

const (
	// SePayName is the :provider path segment of the webhook.
	SePayName = "sepay"
	// SePaySignatureHeader carries "sha256=" + hex(HMAC-SHA256(secret, "<timestamp>.<raw body>")).
	SePaySignatureHeader = "X-SePay-Signature"
	// SePayTimestampHeader carries the unix seconds the delivery was signed at.
	SePayTimestampHeader = "X-SePay-Timestamp"

	// sePayWindow bounds |now - timestamp|; SePay re-signs every retry with a fresh timestamp.
	sePayWindow = 300 * time.Second
)

// ErrIgnored means a validly signed webhook that is not a credit to the platform account.
var ErrIgnored = errors.New("provider: not an incoming transfer to the platform account")

var (
	sePayInt = regexp.MustCompile(`^[1-9][0-9]{0,18}$`)
	sePayICT = time.FixedZone("ICT", 7*3600)
)

// SePay verifies and parses SePay bank-transfer webhooks. It never touches the DB.
type SePay struct {
	secret    []byte
	accountNo string
	now       func() time.Time
}

// NewSePay returns a SePay provider for the platform receiving account.
func NewSePay(secret, accountNo string) *SePay {
	return &SePay{secret: []byte(secret), accountNo: accountNo, now: time.Now}
}

// Sign returns the signature header value for a timestamp and raw body.
func (s *SePay) Sign(timestamp string, body []byte) string {
	m := hmac.New(sha256.New, s.secret)
	m.Write([]byte(timestamp + "."))
	m.Write(body)
	return "sha256=" + hex.EncodeToString(m.Sum(nil))
}

// sePayWebhook is the subset of the SePay payload we use; id and amount stay
// json.Number so money is never a float. Other fields (code, subAccount,
// accumulated, gateway, description) are ignored.
type sePayWebhook struct {
	ID              json.Number `json:"id"`
	AccountNumber   string      `json:"accountNumber"`
	TransactionDate string      `json:"transactionDate"`
	Content         string      `json:"content"`
	TransferType    string      `json:"transferType"`
	TransferAmount  json.Number `json:"transferAmount"`
	ReferenceCode   string      `json:"referenceCode"`
}

// Parse checks, in order: signature, timestamp window, JSON, direction/account, fields.
func (s *SePay) Parse(body []byte, signature, timestamp string) (entity.IncomingPayment, error) {
	if timestamp == "" || !hmac.Equal([]byte(signature), []byte(s.Sign(timestamp, body))) {
		return entity.IncomingPayment{}, fmt.Errorf("provider.SePay.Parse: %w", ErrBadSignature)
	}
	ts, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return entity.IncomingPayment{}, fmt.Errorf("provider.SePay.Parse: non-numeric timestamp: %w", ErrBadSignature)
	}
	if d := s.now().Sub(time.Unix(ts, 0)); d > sePayWindow || d < -sePayWindow {
		return entity.IncomingPayment{}, fmt.Errorf("provider.SePay.Parse: stale timestamp: %w", ErrBadSignature)
	}
	var w sePayWebhook
	if err := json.Unmarshal(body, &w); err != nil {
		return entity.IncomingPayment{}, fmt.Errorf("provider.SePay.Parse: %w: %v", ErrBadPayload, err)
	}
	if w.TransferType != "in" || w.AccountNumber != s.accountNo {
		return entity.IncomingPayment{}, fmt.Errorf("provider.SePay.Parse: %w", ErrIgnored)
	}
	amount, _ := new(big.Int).SetString(w.TransferAmount.String(), 10)
	if !sePayInt.MatchString(w.ID.String()) || !sePayInt.MatchString(w.TransferAmount.String()) || len(w.ReferenceCode) > 64 {
		return entity.IncomingPayment{}, fmt.Errorf("provider.SePay.Parse: %w: id, positive integer transferAmount and referenceCode <= 64 chars required", ErrBadPayload)
	}
	at, err := time.ParseInLocation("2006-01-02 15:04:05", w.TransactionDate, sePayICT)
	if err != nil {
		return entity.IncomingPayment{}, fmt.Errorf("provider.SePay.Parse: %w: transactionDate: %v", ErrBadPayload, err)
	}
	sum := sha256.Sum256(body)
	return entity.IncomingPayment{
		Provider: SePayName, TxnID: w.ID.String(), Rail: entity.RailFiatQR, Amount: amount,
		Content: w.Content, ProviderRef: w.ReferenceCode,
		ReceivedAt: at.UTC(), PayloadHash: sum[:], Actor: entity.ActorProviderWebhook,
	}, nil
}
