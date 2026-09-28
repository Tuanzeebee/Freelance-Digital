package provider

import (
	"errors"
	"net/url"
	"strings"
	"testing"
)

func TestSandboxParse_ValidSignature_ReturnsIncoming(t *testing.T) {
	s := NewSandbox("secret", "970422", "0123", "FDA")
	body := []byte(`{"txn_id":"T1","amount":150000,"content":"CT FDA23456789","account_no":"999","account_name":"NGUYEN A","received_at":"2026-09-28T10:00:00Z"}`)
	in, err := s.Parse(body, s.Sign(body))
	if err != nil {
		t.Fatal(err)
	}
	if in.TxnID != "T1" || in.Amount.Int64() != 150000 || in.PayerAccount != "999" || len(in.PayloadHash) != 32 {
		t.Fatalf("incoming = %+v", in)
	}
}

func TestSandboxParse_TamperedOrUnsigned_Rejected(t *testing.T) {
	s := NewSandbox("secret", "970422", "0123", "FDA")
	body := []byte(`{"txn_id":"T1","amount":150000,"content":"x","received_at":"2026-09-28T10:00:00Z"}`)
	sig := s.Sign(body)
	tampered := []byte(strings.Replace(string(body), "150000", "150001", 1))
	for name, tc := range map[string]struct {
		body []byte
		sig  string
	}{
		"tampered body": {tampered, sig},
		"no signature":  {body, ""},
		"not hex":       {body, "zz"},
		"other secret":  {body, NewSandbox("other", "", "", "").Sign(body)},
	} {
		if _, err := s.Parse(tc.body, tc.sig); !errors.Is(err, ErrBadSignature) {
			t.Errorf("%s: err = %v, want ErrBadSignature", name, err)
		}
	}
}

func TestSandboxParse_SignedButInvalid_BadPayload(t *testing.T) {
	s := NewSandbox("secret", "", "", "")
	for _, body := range []string{`nope`, `{"txn_id":"","amount":1,"received_at":"2026-09-28T10:00:00Z"}`,
		`{"txn_id":"T","amount":0,"received_at":"2026-09-28T10:00:00Z"}`, `{"txn_id":"T","amount":5}`} {
		if _, err := s.Parse([]byte(body), s.Sign([]byte(body))); !errors.Is(err, ErrBadPayload) {
			t.Errorf("%s: err = %v, want ErrBadPayload", body, err)
		}
	}
}

func TestSandboxQRFor_BuildsQuickLinkWithFixedAmountAndCode(t *testing.T) {
	q := NewSandbox("s", "970422", "0123456789", "FDASMART SANDBOX").QRFor("FDA23456789", 150000)
	u, err := url.Parse(q.QRURL)
	if err != nil {
		t.Fatal(err)
	}
	if u.Host != "img.vietqr.io" || u.Path != "/image/970422-0123456789-compact2.png" ||
		u.Query().Get("amount") != "150000" || u.Query().Get("addInfo") != "FDA23456789" ||
		u.Query().Get("accountName") != "FDASMART SANDBOX" || q.Content != "FDA23456789" {
		t.Fatalf("qr = %+v", q)
	}
}
