package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
)

// Routing keys (ADR-006 event table).
const (
	TopicEscrowDisputed    = "escrow.disputed"     // consumed
	TopicEscrowClaimOpened = "escrow.claim_opened" // consumed: post_release case (ADR-053)
	TopicDisputeOpened     = "dispute.opened"
	TopicSellerResponded   = "dispute.seller_responded"
	TopicDisputeEscalated  = "dispute.escalated"
	TopicDisputeDecided    = "dispute.decided"  // a ruling entered its appeal window: no money yet
	TopicDisputeResolved   = "dispute.resolved" // escrow moves money on this (CLOSED/FINAL only)
	TopicDisputeWithdrawn  = "dispute.withdrawn"
	eventSchemaVersion     = 1
	outcomeFavorBuyer      = "favor_buyer"
	outcomeFavorSeller     = "favor_seller"
	decidedViaAgreement    = "agreement"
	stageInitial           = "initial"
)

// Enqueuer is the outbox slice of a transaction.
type Enqueuer interface {
	Enqueue(ctx context.Context, exchange, routingKey string, payload []byte) error
}

func enqueue(ctx context.Context, tx Enqueuer, key string, v any) error {
	body, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("usecase.enqueue %s: %w", key, err)
	}
	return tx.Enqueue(ctx, queue.ExchangePlatformEvents, key, body)
}

// caseMessage is the payload of every dispute.* event. Notification and
// escrow read only what they need; ids only, never message bodies.
type caseMessage struct {
	EventID       string     `json:"event_id"`
	SchemaVersion int        `json:"schema_version"`
	CaseID        string     `json:"case_id"`
	CaseNo        string     `json:"case_no"`
	Kind          string     `json:"kind"`
	Status        string     `json:"status"`
	OrderID       string     `json:"order_id,omitempty"`
	AssetID       string     `json:"asset_id"`
	BuyerID       string     `json:"buyer_id,omitempty"`
	SellerID      string     `json:"seller_id"`
	Action        string     `json:"action,omitempty"`       // dispute.seller_responded
	SellerSilent  bool       `json:"seller_silent"`          // dispute.escalated
	Outcome       string     `json:"outcome,omitempty"`      // dispute.resolved
	DecidedVia    string     `json:"decided_via,omitempty"`  // dispute.resolved
	Amount        string     `json:"amount,omitempty"`       // dispute.resolved: what the buyer gets back
	Reason        string     `json:"reason,omitempty"`       // violation.frozen/unfrozen, dispute.escalated
	FrozenUntil   *time.Time `json:"frozen_until,omitempty"` // violation.frozen
	SellerTier    *int       `json:"seller_tier,omitempty"`  // violation.restored: tier after the revoked strikes
	OccurredAt    time.Time  `json:"occurred_at"`
}

func newCaseMessage(c *entity.Case, now time.Time) caseMessage {
	m := caseMessage{EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion, CaseID: c.ID.String(),
		CaseNo: c.CaseNo, Kind: string(c.Kind), Status: string(c.Status), AssetID: c.AssetID.String(),
		SellerID: c.SellerID.String(), SellerSilent: c.SellerSilent, OccurredAt: now.UTC()}
	if c.OrderID != nil {
		m.OrderID = c.OrderID.String()
	}
	if c.BuyerID != nil {
		m.BuyerID = c.BuyerID.String()
	}
	return m
}

// digest is SHA-256 over the canonical JSON of v: the payload_hash that binds
// a message, decision or evidence into the case's hash chain.
func digest(v any) []byte {
	b, _ := json.Marshal(v) // plain structs of strings: cannot fail
	h := sha256.Sum256(b)
	return h[:]
}

// decisionDigest binds who decided, what and why into the chain (hashchain.go
// leaves actor ids out of the public event on purpose).
func decisionDigest(d *entity.Decision) []byte {
	id := func(p *uuid.UUID) string {
		if p == nil {
			return ""
		}
		return p.String()
	}
	return digest(struct {
		ID, CaseID, Stage, DecidedBy, DecidedVia, Outcome, Rationale, RuleID, SecondApprover, PolicyVersion, CreatedAt string
	}{d.ID.String(), d.CaseID.String(), d.Stage, id(d.DecidedBy), d.DecidedVia, d.Outcome, d.Rationale, d.RuleID,
		id(d.SecondApprover), d.PolicyVersion, d.CreatedAt.UTC().Format(time.RFC3339Nano)})
}
