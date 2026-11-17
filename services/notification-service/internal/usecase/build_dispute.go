package usecase

import (
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
)

// Dispute and violation events of dispute-service (ADR-006, internal/usecase/events.go there). The
// kind is the routing key; the parties come from the payload's buyer_id and seller_id.
const (
	TopicDisputeOpened          = "dispute.opened"
	TopicDisputeSellerResponded = "dispute.seller_responded"
	TopicDisputeEscalated       = "dispute.escalated"
	TopicDisputeDecided         = "dispute.decided"
	TopicDisputeAppealed        = "dispute.appealed"
	TopicDisputeResolved        = "dispute.resolved"
	TopicDisputeWithdrawn       = "dispute.withdrawn"

	TopicViolationFrozen   = "violation.frozen"
	TopicViolationUnfrozen = "violation.unfrozen"
	TopicViolationRejected = "violation.rejected"
	TopicViolationEnforced = "violation.enforced"
	TopicViolationClosed   = "violation.closed"
	TopicViolationRestored = "violation.restored"
)

// Case kinds (dispute.cases.kind).
const (
	caseOrderDispute  = "order_dispute"
	caseSystemDispute = "system_dispute"
	caseViolation     = "violation"
	casePostRelease   = "post_release" // a claim after the order COMPLETED (ADR-053): routed like an order dispute
)

// casePayload holds the dispute-service fields we read. It never reads a message, a rationale or a
// report: the payload carries ids and enums only, and data is built key by key below.
type casePayload struct {
	CaseNo       string     `json:"case_no"`
	Kind         string     `json:"kind"`
	BuyerID      uuid.UUID  `json:"buyer_id"`
	SellerID     uuid.UUID  `json:"seller_id"`
	Action       string     `json:"action"`
	SellerSilent bool       `json:"seller_silent"`
	Outcome      string     `json:"outcome"`
	DecidedVia   string     `json:"decided_via"`
	Reason       string     `json:"reason"`
	FrozenUntil  *time.Time `json:"frozen_until"`
}

// caseNotifications tells the parties of a case what happened. Who is told (ADR-006, spec §7.3):
//   - opened: the seller of an order dispute, who has a deadline to answer. A system dispute (R7) is
//     decided at once, so its parties hear about it from dispute.decided.
//   - seller_responded: the buyer.
//   - escalated, decided, resolved: both parties of a dispute. A violation escalated because its
//     freeze ran out is a staff matter; the seller hears of the unfreeze from violation.unfrozen.
//   - appealed: the other party (action names who appealed).
//   - withdrawn: the seller of an order dispute (the buyer withdrew); both parties of a system
//     dispute (its violation was overturned).
//   - violation.*: the seller. Reporters are not in the payload; registered ones follow the case
//     in "My cases". violation.reported is not bound on purpose: it would warn the seller before a
//     moderator has looked.
func caseNotifications(kind string, payload []byte) ([]entity.Notification, error) {
	var p casePayload
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	if !caseNoRe.MatchString(p.CaseNo) || p.SellerID == uuid.Nil {
		return nil, errors.New("no case_no or seller_id")
	}
	// A post-release claim is the buyer's own case, like an order dispute.
	buyerCase := p.Kind == caseOrderDispute || p.Kind == casePostRelease
	dispute := buyerCase || p.Kind == caseSystemDispute
	if !dispute && p.Kind != caseViolation {
		return nil, fmt.Errorf("unknown case kind %q", p.Kind)
	}
	both := func() ([]uuid.UUID, error) {
		if p.BuyerID == uuid.Nil {
			return nil, errors.New("dispute without buyer_id")
		}
		return []uuid.UUID{p.BuyerID, p.SellerID}, nil
	}
	var to []uuid.UUID
	var err error
	switch kind {
	case TopicDisputeOpened:
		if buyerCase {
			to = []uuid.UUID{p.SellerID}
		}
	case TopicDisputeSellerResponded:
		if p.BuyerID == uuid.Nil {
			return nil, errors.New("seller response without buyer_id")
		}
		to = []uuid.UUID{p.BuyerID}
	case TopicDisputeEscalated, TopicDisputeDecided, TopicDisputeResolved:
		if dispute {
			to, err = both()
		}
	case TopicDisputeAppealed:
		if dispute {
			switch p.Action {
			case "buyer":
				to = []uuid.UUID{p.SellerID}
			case "seller":
				if p.BuyerID == uuid.Nil {
					return nil, errors.New("appeal without buyer_id")
				}
				to = []uuid.UUID{p.BuyerID}
			default:
				return nil, fmt.Errorf("appeal by %q", p.Action)
			}
		}
	case TopicDisputeWithdrawn:
		switch p.Kind {
		case caseOrderDispute, casePostRelease:
			to = []uuid.UUID{p.SellerID}
		case caseSystemDispute:
			to, err = both()
		}
	case TopicViolationFrozen, TopicViolationUnfrozen, TopicViolationRejected, TopicViolationEnforced,
		TopicViolationClosed, TopicViolationRestored:
		to = []uuid.UUID{p.SellerID}
	}
	if err != nil {
		return nil, err
	}
	frozenUntil := ""
	if p.FrozenUntil != nil {
		frozenUntil = p.FrozenUntil.UTC().Format(time.RFC3339)
	}
	silent := ""
	if p.SellerSilent {
		silent = "1"
	}
	// reason and action are enums today (a claim type, "freeze_expired", "offer"…); anything else is
	// dropped, so free text added to the payload later can never reach a notification.
	reason, action := enumOnly(p.Reason), enumOnly(p.Action)
	out := make([]entity.Notification, 0, len(to))
	for _, id := range to {
		role := "seller"
		if id == p.BuyerID {
			role = "buyer"
		}
		// Every key is present on every kind (the web reads "" as absent).
		out = append(out, entity.Notification{RecipientID: id, Kind: kind, Data: map[string]any{
			"case_no": p.CaseNo, "case_kind": p.Kind, "role": role, "outcome": enumOnly(p.Outcome), "decided_via": enumOnly(p.DecidedVia),
			"action": action, "seller_silent": silent, "reason": reason, "frozen_until": frozenUntil,
		}})
	}
	return out, nil
}

var (
	enumRe   = regexp.MustCompile(`^[a-z][a-z_]{0,39}$`)
	caseNoRe = regexp.MustCompile(`^(DSP|VIO)-\d{4}-\d{6,}$`) // dispute-service NextCaseNo
)

func enumOnly(s string) string {
	if enumRe.MatchString(s) {
		return s
	}
	return ""
}
