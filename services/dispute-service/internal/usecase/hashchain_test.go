package usecase

import (
	"bytes"
	"crypto/sha256"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

func chain(t *testing.T, n int) []entity.CaseEvent {
	t.Helper()
	id := uuid.MustParse("11111111-2222-3333-4444-555555555555")
	at := time.Date(2026, 9, 30, 8, 0, 0, 0, time.UTC)
	var prev []byte
	out := make([]entity.CaseEvent, n)
	for i := range out {
		e := entity.CaseEvent{CaseID: id, Seq: i + 1, ToStatus: entity.StatusAnalyzing, Action: "a",
			ActorRole: entity.ActorSystem, PublicSummary: "s", CreatedAt: at.Add(time.Duration(i) * time.Second)}
		e.EventHash = EventHash(prev, e)
		prev, out[i] = e.EventHash, e
	}
	return out
}

func TestVerifyChain_Intact_ReturnsMinusOne(t *testing.T) {
	if i := VerifyChain(chain(t, 3)); i != -1 {
		t.Fatalf("got %d", i)
	}
	if i := VerifyChain(nil); i != -1 {
		t.Fatalf("empty chain: got %d", i)
	}
}

// Spec test 26 (unit half): editing any hashed field of a stored event breaks the chain there.
func TestVerifyChain_Tampered_ReturnsIndex(t *testing.T) {
	for name, mutate := range map[string]func(*entity.CaseEvent){
		"summary": func(e *entity.CaseEvent) { e.PublicSummary = "rewritten" },
		"status":  func(e *entity.CaseEvent) { e.ToStatus = entity.StatusClosed },
		"actor":   func(e *entity.CaseEvent) { e.ActorRole = entity.ActorAdmin },
		"payload": func(e *entity.CaseEvent) { e.PayloadHash = []byte{1} },
		"time":    func(e *entity.CaseEvent) { e.CreatedAt = e.CreatedAt.Add(time.Microsecond) },
		"seq":     func(e *entity.CaseEvent) { e.Seq = 7 },
	} {
		evs := chain(t, 3)
		mutate(&evs[1])
		if i := VerifyChain(evs); i != 1 {
			t.Errorf("%s: got %d, want 1", name, i)
		}
	}
	evs := chain(t, 3)
	if i := VerifyChain(append(evs[:1], evs[2])); i != 1 {
		t.Errorf("deleted event: got %d, want 1", i)
	}
}

// Locks the canonical encoding: an independent verifier hashes exactly this JSON.
func TestEventHash_CanonicalJSON_Golden(t *testing.T) {
	e := entity.CaseEvent{
		CaseID: uuid.MustParse("11111111-2222-3333-4444-555555555555"), Seq: 1,
		ToStatus: entity.StatusAwaitingSeller, Action: "opened", ActorRole: entity.ActorBuyer,
		PayloadHash: []byte{0xab, 0xcd}, PublicSummary: "Buyer opened a dispute",
		CreatedAt: time.Date(2026, 9, 30, 8, 0, 0, 1000, time.UTC),
	}
	body := `{"case_id":"11111111-2222-3333-4444-555555555555","seq":1,"from_status":"","to_status":"AWAITING_SELLER",` +
		`"action":"opened","actor_role":"buyer","payload_hash":"abcd","public_summary":"Buyer opened a dispute",` +
		`"created_at":"2026-09-30T08:00:00.000001Z"}`
	prev := []byte("prev")
	want := sha256.Sum256(append(append([]byte{}, prev...), body...))
	if got := EventHash(prev, e); !bytes.Equal(got, want[:]) {
		t.Fatalf("canonical encoding changed: %x != %x", got, want)
	}
}
