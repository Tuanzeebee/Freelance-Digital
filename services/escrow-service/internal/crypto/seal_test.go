package crypto

import (
	"bytes"
	"testing"
)

func TestSeal_RoundTrip_AndNonDeterministic(t *testing.T) {
	key := bytes.Repeat([]byte{7}, 32)
	a, err := Seal(key, "0123456789")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := Seal(key, "0123456789")
	if bytes.Equal(a, b) || bytes.Contains(a, []byte("0123456789")) {
		t.Fatal("ciphertext must be randomized and not contain the plaintext")
	}
	if got, err := Open(key, a); err != nil || got != "0123456789" {
		t.Fatalf("Open = %q, %v", got, err)
	}
}

func TestOpen_WrongKeyOrTampered_Fails(t *testing.T) {
	key := bytes.Repeat([]byte{7}, 32)
	sealed, _ := Seal(key, "secret")
	if _, err := Open(bytes.Repeat([]byte{8}, 32), sealed); err == nil {
		t.Fatal("wrong key opened the data")
	}
	sealed[len(sealed)-1] ^= 1
	if _, err := Open(key, sealed); err == nil {
		t.Fatal("tampered ciphertext opened")
	}
	if _, err := Open(key, []byte{1, 2}); err == nil {
		t.Fatal("short ciphertext opened")
	}
}

func TestSeal_Empty_StaysEmpty(t *testing.T) {
	key := bytes.Repeat([]byte{7}, 32)
	if s, err := Seal(key, ""); err != nil || s != nil {
		t.Fatalf("Seal(\"\") = %v, %v", s, err)
	}
	if s, err := Open(key, nil); err != nil || s != "" {
		t.Fatalf("Open(nil) = %q, %v", s, err)
	}
	if _, err := Seal([]byte("short"), "x"); err == nil {
		t.Fatal("bad key accepted")
	}
}
