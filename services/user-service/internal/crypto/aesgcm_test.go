package crypto

import (
	"bytes"
	"testing"
)

func newTestAEAD(t *testing.T) *AEAD {
	t.Helper()
	key, err := GenerateAEADKey()
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	a, err := NewAEAD(key)
	if err != nil {
		t.Fatalf("new aead: %v", err)
	}
	return a
}

func TestAEAD_RoundTrip(t *testing.T) {
	a := newTestAEAD(t)
	plaintext := []byte("JBSWY3DPEHPK3PXP-totp-secret")

	ct, nonce, err := a.Encrypt(plaintext)
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	if bytes.Contains(ct, plaintext) {
		t.Fatal("ciphertext must not contain plaintext")
	}
	got, err := a.Decrypt(ct, nonce)
	if err != nil {
		t.Fatalf("decrypt: %v", err)
	}
	if !bytes.Equal(got, plaintext) {
		t.Fatalf("roundtrip mismatch: %q", got)
	}
}

func TestAEAD_NoncesAreUnique(t *testing.T) {
	a := newTestAEAD(t)
	_, n1, _ := a.Encrypt([]byte("x"))
	_, n2, _ := a.Encrypt([]byte("x"))
	if bytes.Equal(n1, n2) {
		t.Fatal("two encryptions must use different nonces")
	}
}

func TestAEAD_TamperedCiphertext_Fails(t *testing.T) {
	a := newTestAEAD(t)
	ct, nonce, _ := a.Encrypt([]byte("secret"))
	ct[0] ^= 0xFF
	if _, err := a.Decrypt(ct, nonce); err == nil {
		t.Fatal("tampered ciphertext must fail authentication")
	}
}

func TestAEAD_WrongKey_Fails(t *testing.T) {
	a := newTestAEAD(t)
	b := newTestAEAD(t)
	ct, nonce, _ := a.Encrypt([]byte("secret"))
	if _, err := b.Decrypt(ct, nonce); err == nil {
		t.Fatal("decryption with a different key must fail")
	}
}

func TestNewAEAD_RejectsBadKeys(t *testing.T) {
	if _, err := NewAEAD("not base64!!!"); err == nil {
		t.Fatal("non-base64 key must be rejected")
	}
	if _, err := NewAEAD("c2hvcnQ="); err == nil { // "short"
		t.Fatal("key shorter than 32 bytes must be rejected")
	}
}
