package usecase

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// canonicalEvent fixes field order and encodings so anyone can recompute a
// hash from the public proof (Phase 6) without our Go code.
type canonicalEvent struct {
	OrderID      string `json:"order_id"`
	Seq          int    `json:"seq"`
	FromStatus   string `json:"from_status"`
	ToStatus     string `json:"to_status"`
	Actor        string `json:"actor"`
	EvidenceHash string `json:"evidence_hash"`
	CreatedAt    string `json:"created_at"`
}

// EventHash = SHA-256(prev_event_hash || canonical_json(event)). prev is nil
// for an order's first event.
func EventHash(prev []byte, e entity.OrderEvent) []byte {
	body, _ := json.Marshal(canonicalEvent{ // cannot fail: strings and ints only
		OrderID: e.OrderID.String(), Seq: e.Seq, FromStatus: string(e.FromStatus),
		ToStatus: string(e.ToStatus), Actor: string(e.Actor),
		EvidenceHash: hex.EncodeToString(e.EvidenceHash),
		CreatedAt:    e.CreatedAt.UTC().Format(time.RFC3339Nano),
	})
	h := sha256.New()
	h.Write(prev)
	h.Write(body)
	return h.Sum(nil)
}

// VerifyChain recomputes the chain of one order's events (ordered by seq) and
// returns the index of the first broken event, or -1 when intact.
func VerifyChain(events []entity.OrderEvent) int {
	var prev []byte
	for i, e := range events {
		if e.Seq != i+1 || !bytes.Equal(EventHash(prev, e), e.EventHash) {
			return i
		}
		prev = e.EventHash
	}
	return -1
}
