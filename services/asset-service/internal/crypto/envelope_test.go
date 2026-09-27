package crypto

import (
	"bytes"
	"crypto/rand"
	"errors"
	"testing"

	"github.com/google/uuid"
)

func seal(t *testing.T, plain []byte, dek []byte, id uuid.UUID) []byte {
	t.Helper()
	var ct bytes.Buffer
	if err := Encrypt(&ct, bytes.NewReader(plain), dek, id); err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	return ct.Bytes()
}

func open(ct, dek []byte, id uuid.UUID) ([]byte, error) {
	var out bytes.Buffer
	err := Decrypt(&out, bytes.NewReader(ct), dek, id)
	return out.Bytes(), err
}

func TestEnvelope_RoundTrip_AllChunkBoundaries(t *testing.T) {
	dek, _ := NewDEK()
	id := uuid.New()
	for _, size := range []int{0, 1, ChunkSize - 1, ChunkSize, ChunkSize + 1, 3*ChunkSize + 17} {
		plain := make([]byte, size)
		_, _ = rand.Read(plain)
		ct := seal(t, plain, dek, id)
		if bytes.Contains(ct, plain) && size > 16 {
			t.Fatalf("size %d: plaintext visible in ciphertext", size)
		}
		got, err := open(ct, dek, id)
		if err != nil || !bytes.Equal(got, plain) {
			t.Fatalf("size %d: round trip failed: %v", size, err)
		}
	}
}

func TestEnvelope_Tampering_FailsAuthentication(t *testing.T) {
	dek, _ := NewDEK()
	id := uuid.New()
	plain := make([]byte, 2*ChunkSize+100)
	_, _ = rand.Read(plain)
	ct := seal(t, plain, dek, id)
	chunk := ChunkSize + tagLen
	hdr := len(magic) + prefixLen

	flipped := bytes.Clone(ct)
	flipped[hdr+10] ^= 1

	truncatedAtChunk := ct[:hdr+chunk] // drops chunks 1..2: chunk 0 not flagged last
	cutTail := ct[:len(ct)-1]
	appended := append(bytes.Clone(ct), 0)

	swapped := bytes.Clone(ct)
	copy(swapped[hdr:hdr+chunk], ct[hdr+chunk:hdr+2*chunk])
	copy(swapped[hdr+chunk:hdr+2*chunk], ct[hdr:hdr+chunk])

	otherDEK, _ := NewDEK()
	cases := map[string]struct {
		ct  []byte
		dek []byte
		id  uuid.UUID
	}{
		"bit flip":           {flipped, dek, id},
		"truncated at chunk": {truncatedAtChunk, dek, id},
		"last byte cut":      {cutTail, dek, id},
		"trailing byte":      {appended, dek, id},
		"chunks reordered":   {swapped, dek, id},
		"wrong key":          {ct, otherDEK, id},
		"other asset id":     {ct, dek, uuid.New()},
		"empty":              {nil, dek, id},
	}
	for name, c := range cases {
		if _, err := open(c.ct, c.dek, c.id); !errors.Is(err, ErrAuth) {
			t.Errorf("%s: want ErrAuth, got %v", name, err)
		}
	}
}

func TestWrapDEK_RoundTripAndBinding(t *testing.T) {
	kek, _ := NewDEK()
	dek, _ := NewDEK()
	id := uuid.New()
	wrapped, err := WrapDEK(kek, dek, id)
	if err != nil {
		t.Fatal(err)
	}
	got, err := UnwrapDEK(kek, wrapped, id)
	if err != nil || !bytes.Equal(got, dek) {
		t.Fatalf("unwrap: %v", err)
	}
	otherKEK, _ := NewDEK()
	if _, err := UnwrapDEK(otherKEK, wrapped, id); !errors.Is(err, ErrAuth) {
		t.Errorf("wrong KEK: want ErrAuth, got %v", err)
	}
	if _, err := UnwrapDEK(kek, wrapped, uuid.New()); !errors.Is(err, ErrAuth) {
		t.Errorf("moved to another asset: want ErrAuth, got %v", err)
	}
	if _, err := UnwrapDEK(kek, wrapped[:5], id); !errors.Is(err, ErrAuth) {
		t.Errorf("short input: want ErrAuth, got %v", err)
	}
}
