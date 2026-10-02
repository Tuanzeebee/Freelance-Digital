package usecase

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// canonicalEvent fixes field order and encodings so anyone can recompute a
// hash from the public timeline (spec §8) without our Go code. The actor's
// account id is left out on purpose: the public proof must not expose staff
// identities; who decided is bound through payload_hash (the decision row).
type canonicalEvent struct {
	CaseID        string `json:"case_id"`
	Seq           int    `json:"seq"`
	FromStatus    string `json:"from_status"`
	ToStatus      string `json:"to_status"`
	Action        string `json:"action"`
	ActorRole     string `json:"actor_role"`
	PayloadHash   string `json:"payload_hash"`
	PublicSummary string `json:"public_summary"`
	CreatedAt     string `json:"created_at"`
}

// EventHash = SHA-256(prev_event_hash || canonical_json(event)). prev is nil
// for a case's first event.
func EventHash(prev []byte, e entity.CaseEvent) []byte {
	body, _ := json.Marshal(canonicalEvent{ // cannot fail: strings and ints only
		CaseID: e.CaseID.String(), Seq: e.Seq, FromStatus: string(e.FromStatus),
		ToStatus: string(e.ToStatus), Action: e.Action, ActorRole: string(e.ActorRole),
		PayloadHash: hex.EncodeToString(e.PayloadHash), PublicSummary: e.PublicSummary,
		CreatedAt: e.CreatedAt.UTC().Format(time.RFC3339Nano),
	})
	h := sha256.New()
	h.Write(prev)
	h.Write(body)
	return h.Sum(nil)
}

// VerifyChain recomputes the chain of one case's events (ordered by seq) and
// returns the index of the first broken event, or -1 when intact.
func VerifyChain(events []entity.CaseEvent) int {
	var prev []byte
	for i, e := range events {
		if e.Seq != i+1 || !bytes.Equal(EventHash(prev, e), e.EventHash) {
			return i
		}
		prev = e.EventHash
	}
	return -1
}
