package provider

import (
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// Vector D1, computed independently (Python hmac over "<ts>.<body>").
const (
	sepayTS     = "1761710913"
	sepayBody   = `{"id":92704,"gateway":"Vietcombank","transactionDate":"2026-10-29 11:08:33","accountNumber":"0123456789","subAccount":"","code":null,"content":"CT FDA7K2Q9MX thanh toan","transferType":"in","description":"","transferAmount":300000,"accumulated":0,"referenceCode":"FT24012345678"}`
	sepayVector = "sha256=8f49a5e1e40829565a1f929612f259dc85b1c1f53626bbe32c503d002bbe4225"
)

func newTestSePay() *SePay {
	s := NewSePay("test-secret", "0123456789")
	s.now = func() time.Time { return time.Unix(1761710913, 0) }
	return s
}

func TestSePaySign_KnownVector_Matches(t *testing.T) {
	if got := newTestSePay().Sign(sepayTS, []byte(sepayBody)); got != sepayVector {
		t.Fatalf("Sign = %s, want %s", got, sepayVector)
	}
}

func TestSePayParse_ValidSignature_ReturnsIncoming(t *testing.T) {
	in, err := newTestSePay().Parse([]byte(sepayBody), sepayVector, sepayTS)
	if err != nil {
		t.Fatal(err)
	}
	if in.Provider != "sepay" || in.TxnID != "92704" || in.Rail != entity.RailFiatQR ||
		in.Amount.Int64() != 300000 || in.Content != "CT FDA7K2Q9MX thanh toan" ||
		!in.ReceivedAt.Equal(time.Date(2026, 10, 29, 4, 8, 33, 0, time.UTC)) ||
		in.PayerAccount != "" || in.PayerName != "" || in.ProviderRef != "FT24012345678" ||
		in.Actor != entity.ActorProviderWebhook || len(in.PayloadHash) != 32 {
		t.Fatalf("incoming = %+v", in)
	}
}

func TestSePayParse_RealPayloadShape_Accepted(t *testing.T) {
	// Real deliveries send "code":"" and a non-empty subAccount.
	s := newTestSePay()
	body := []byte(strings.Replace(strings.Replace(sepayBody, `"code":null`, `"code":""`, 1), `"subAccount":""`, `"subAccount":"VA01"`, 1))
	if _, err := s.Parse(body, s.Sign(sepayTS, body), sepayTS); err != nil {
		t.Fatal(err)
	}
}

func TestSePayParse_TamperedUnsignedOrWrongPrefix_BadSignature(t *testing.T) {
	s := newTestSePay()
	tampered := strings.Replace(sepayBody, "300000", "300001", 1)
	for name, tc := range map[string]struct{ body, sig, ts string }{
		"tampered body":     {tampered, sepayVector, sepayTS},
		"no signature":      {sepayBody, "", sepayTS},
		"missing prefix":    {sepayBody, strings.TrimPrefix(sepayVector, "sha256="), sepayTS},
		"other timestamp":   {sepayBody, sepayVector, "1761710914"},
		"missing timestamp": {sepayBody, s.Sign("", []byte(sepayBody)), ""},
		"other secret":      {sepayBody, NewSePay("other", "0123456789").Sign(sepayTS, []byte(sepayBody)), sepayTS},
	} {
		if _, err := s.Parse([]byte(tc.body), tc.sig, tc.ts); !errors.Is(err, ErrBadSignature) {
			t.Errorf("%s: err = %v, want ErrBadSignature", name, err)
		}
	}
}

func TestSePayParse_TimestampOutsideWindow_BadSignature(t *testing.T) {
	s := newTestSePay()
	now := s.now().Unix()
	body := []byte(sepayBody)
	for name, tc := range map[string]struct {
		ts      string
		wantErr bool
	}{
		"300s old boundary": {strconv.FormatInt(now-300, 10), false},
		"299s old":          {strconv.FormatInt(now-299, 10), false},
		"301s old":          {strconv.FormatInt(now-301, 10), true},
		"301s ahead":        {strconv.FormatInt(now+301, 10), true},
		"non-numeric":       {"abc", true},
	} {
		_, err := s.Parse(body, s.Sign(tc.ts, body), tc.ts) // validly signed: only the window can reject
		if tc.wantErr && !errors.Is(err, ErrBadSignature) {
			t.Errorf("%s: err = %v, want ErrBadSignature", name, err)
		}
		if !tc.wantErr && err != nil {
			t.Errorf("%s: err = %v, want accepted", name, err)
		}
	}
}

func TestSePayParse_OutgoingOrOtherAccount_Ignored(t *testing.T) {
	s := newTestSePay()
	for name, body := range map[string]string{
		"outgoing":      strings.Replace(sepayBody, `"in"`, `"out"`, 1),
		"other account": strings.Replace(sepayBody, "0123456789", "999", 1),
	} {
		if _, err := s.Parse([]byte(body), s.Sign(sepayTS, []byte(body)), sepayTS); !errors.Is(err, ErrIgnored) {
			t.Errorf("%s: err = %v, want ErrIgnored", name, err)
		}
	}
}

func TestSePayParse_OutgoingBadSignature_BadSignature(t *testing.T) {
	body := strings.Replace(sepayBody, `"in"`, `"out"`, 1)
	if _, err := newTestSePay().Parse([]byte(body), sepayVector, sepayTS); !errors.Is(err, ErrBadSignature) {
		t.Fatalf("err = %v, want ErrBadSignature", err)
	}
}

func TestSePayParse_SignedButInvalid_BadPayload(t *testing.T) {
	s := newTestSePay()
	r := func(old, new string) string { return strings.Replace(sepayBody, old, new, 1) }
	for name, body := range map[string]string{
		"not json":          "not json",
		"id zero":           r(`"id":92704`, `"id":0`),
		"id missing":        r(`"id":92704,`, ``),
		"amount zero":       r(`"transferAmount":300000`, `"transferAmount":0`),
		"amount negative":   r(`"transferAmount":300000`, `"transferAmount":-5`),
		"amount fractional": r(`"transferAmount":300000`, `"transferAmount":1.5`),
		"date ISO":          r(`2026-10-29 11:08:33`, `2026-10-29T11:08:33Z`),
		"date empty":        r(`2026-10-29 11:08:33`, ``),
		"reference long":    r(`FT24012345678`, strings.Repeat("F", 65)),
	} {
		if _, err := s.Parse([]byte(body), s.Sign(sepayTS, []byte(body)), sepayTS); !errors.Is(err, ErrBadPayload) {
			t.Errorf("%s: err = %v, want ErrBadPayload", name, err)
		}
	}
}
