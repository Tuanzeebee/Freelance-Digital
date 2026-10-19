package crypto

import (
	"bytes"
	"testing"
)

func TestSeal_RoundTrip_TamperFails(t *testing.T) {
	key := bytes.Repeat([]byte{7}, 32)
	sealed, err := Seal(key, []byte("buyer screenshot"))
	if err != nil || bytes.Contains(sealed, []byte("buyer screenshot")) {
		t.Fatalf("seal: %v", err)
	}
	if pt, err := Open(key, sealed); err != nil || string(pt) != "buyer screenshot" {
		t.Fatalf("open: %q %v", pt, err)
	}
	sealed[len(sealed)-1] ^= 1
	if _, err := Open(key, sealed); err == nil {
		t.Fatal("tampered ciphertext must not open")
	}
	if _, err := Open(key, []byte{1}); err == nil {
		t.Fatal("short ciphertext must fail")
	}
	if _, err := Seal([]byte("short"), nil); err == nil {
		t.Fatal("bad key must fail")
	}
}
