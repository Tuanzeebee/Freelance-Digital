package usecase

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

func fixedEvent(seq int, prev []byte) entity.ChainEvent {
	ph := sha256.Sum256([]byte("payload"))
	e := entity.ChainEvent{SubjectType: subjectContract, SubjectID: uuid.MustParse("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"),
		Seq: seq, Kind: kindContractSignature, PayloadHash: ph[:], PrevHash: prev,
		CreatedAt: time.Date(2026, 10, 21, 9, 0, 0, 500_000_000, time.UTC)}
	e.EventHash = ChainEventHash(prev, e)
	return e
}

// The canonical JSON is what verify_contract_proof.py rebuilds: fixed key order, hex hashes,
// RFC 3339 UTC time with Go's trimmed fraction.
func TestChainEventHash_FieldOrderPinned(t *testing.T) {
	prev := bytes.Repeat([]byte{7}, 32)
	e := fixedEvent(2, prev)
	ph := sha256.Sum256([]byte("payload"))
	body := `{"subject_type":"contract","subject_id":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","seq":2,"kind":"contract_signature",` +
		`"payload_hash":"` + hex.EncodeToString(ph[:]) + `","created_at":"2026-10-21T09:00:00.5Z"}`
	want := sha256.Sum256(append(append([]byte{}, prev...), body...))
	if !bytes.Equal(e.EventHash, want[:]) {
		t.Fatalf("event hash = %x, want %x over %s", e.EventHash, want, body)
	}
}

func TestVerifyChainEvents_TamperedOrGap(t *testing.T) {
	a := fixedEvent(1, nil)
	b := fixedEvent(2, a.EventHash)
	c := fixedEvent(3, b.EventHash)
	if i := VerifyChainEvents([]entity.ChainEvent{a, b, c}); i != -1 {
		t.Fatalf("intact chain broken at %d", i)
	}
	b2 := b
	b2.Kind = kindContractStatus
	if i := VerifyChainEvents([]entity.ChainEvent{a, b2, c}); i != 1 {
		t.Fatalf("edited event: broken at %d, want 1", i)
	}
	if i := VerifyChainEvents([]entity.ChainEvent{a, c}); i != 1 {
		t.Fatalf("missing event: broken at %d, want 1", i)
	}
}

func TestPayloadHash_KeyOrderAndSpacingIndependent(t *testing.T) {
	h1, err1 := payloadHash([]byte(`{"b": 1, "a": "x", "c": {"z": null, "y": [1, 2]}}`))
	h2, err2 := payloadHash([]byte(`{"a":"x","c":{"y":[1,2],"z":null},"b":1}`))
	if err1 != nil || err2 != nil || !bytes.Equal(h1, h2) {
		t.Fatalf("payload hashes differ: %x %x (%v %v)", h1, h2, err1, err2)
	}
	if _, err := payloadHash([]byte(`not json`)); err == nil {
		t.Fatal("bad payload hashed")
	}
}
