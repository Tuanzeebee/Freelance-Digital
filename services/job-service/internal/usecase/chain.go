package usecase

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Hash chain of a job's and a contract's evidence (spec 2026-10-21-dot2 D13). The formula is
// dispute-service's (hashchain.go); the fields are job-service's own.

// Chain subjects and event kinds (CHECK constraints of job.chain_events).
const (
	subjectJob      = "job"
	subjectContract = "contract"

	kindNDAVersion        = "nda_version"
	kindNDAAccepted       = "nda_accepted"
	kindAccess            = "access"
	kindContractVersion   = "contract_version"
	kindContractSignature = "contract_signature"
	kindContractStatus    = "contract_status"
	kindBoardEvent        = "board_event"
	kindTerminationNote   = "termination_note"
	kindStartPlan         = "start_plan"
	kindProgressUpdate    = "progress_update"
	kindContractReminder  = "contract_reminder"
)

// canonicalChainEvent fixes field order and encodings so anyone can recompute a hash from the public
// proof without our Go code. No account id: the proof is public; who acted is bound through
// payload_hash.
type canonicalChainEvent struct {
	SubjectType string `json:"subject_type"`
	SubjectID   string `json:"subject_id"`
	Seq         int    `json:"seq"`
	Kind        string `json:"kind"`
	PayloadHash string `json:"payload_hash"`
	CreatedAt   string `json:"created_at"`
}

// chainTime is how an event's time is written into its hash and its proof.
func chainTime(t time.Time) string { return t.UTC().Format(time.RFC3339Nano) }

// ChainEventHash = SHA-256(prev_event_hash || canonical_json(event)); prev is nil for a subject's first event.
func ChainEventHash(prev []byte, e entity.ChainEvent) []byte {
	body, _ := json.Marshal(canonicalChainEvent{ // cannot fail: strings and ints only
		SubjectType: e.SubjectType, SubjectID: e.SubjectID.String(), Seq: e.Seq, Kind: e.Kind,
		PayloadHash: hex.EncodeToString(e.PayloadHash), CreatedAt: chainTime(e.CreatedAt),
	})
	h := sha256.New()
	h.Write(prev)
	h.Write(body)
	return h.Sum(nil)
}

// VerifyChainEvents recomputes one subject's chain (ordered by seq) and returns the index of the first
// broken event, or -1 when intact.
func VerifyChainEvents(events []entity.ChainEvent) int {
	var prev []byte
	for i, e := range events {
		if e.Seq != i+1 || !bytes.Equal(e.PrevHash, prev) || !bytes.Equal(ChainEventHash(prev, e), e.EventHash) {
			return i
		}
		prev = e.EventHash
	}
	return -1
}

// payloadHash is the SHA-256 of a source row's JSON with sorted keys and no spaces, so the same row
// always commits to the same hash whatever spelling the database returned.
func payloadHash(payload []byte) ([]byte, error) {
	var v any
	if err := json.Unmarshal(payload, &v); err != nil {
		return nil, fmt.Errorf("payloadHash: %w", err)
	}
	canon, err := json.Marshal(v) // maps marshal with sorted keys
	if err != nil {
		return nil, fmt.Errorf("payloadHash: %w", err)
	}
	sum := sha256.Sum256(canon)
	return sum[:], nil
}
