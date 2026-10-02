package usecase

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// Enforcement (dispute-6, spec §7.3, ADR-006 Phase 6). There is no stake to
// slash (spec §1.3): enforcing a confirmed violation removes the asset,
// refunds or claws back its orders, strikes the seller and, past the
// thresholds, raises their holdback tier and suspends them.
//
// The dispute side is one transaction — decision, status, strike and every
// outbox event commit together or not at all — so there is no half-run saga
// to compensate here. The other side is choreographed: each consumer acts on
// violation.enforced idempotently (asset-service removes the asset; escrow
// disputes in-window orders and pins held holdbacks; the resulting
// escrow.disputed opens R7 system disputes here, once per order). Clawback
// and suspension wait for the appeal window (closeEnforced).
const (
	TopicViolationEnforced = "violation.enforced"        // asset-service removes; escrow disputes window orders, pins held holdbacks
	TopicViolationClosed   = "violation.closed"          // appeal window over: escrow claws back the pinned holdbacks
	TopicSellerRiskRaised  = "seller.risk_tier_raised"   // escrow raises the seller's holdback (M05 D5b)
	TopicSuspendRequested  = "account.suspend_requested" // user-service suspends the seller (ADR-006 Q9)
	strikeSellerViolation  = "seller_violation"
)

// strikeSeverity weighs a confirmed violation by its claim ([GIẢ ĐỊNH]).
var strikeSeverity = map[string]int{
	"malware": 3, "illegal_content": 3, "fraud": 3, "copyright": 2, "trademark": 2, "other": 1,
}

// sellerRisk is seller.risk_tier_raised.
type sellerRisk struct {
	EventID        string    `json:"event_id"`
	SellerID       string    `json:"seller_id"`
	Tier           int       `json:"tier"`
	CaseID         string    `json:"case_id"`
	CaseNo         string    `json:"case_no"`
	StrikeSeverity int       `json:"strike_severity"` // active seller strikes, weighted
	OccurredAt     time.Time `json:"occurred_at"`
}

// suspendRequest is account.suspend_requested.
type suspendRequest struct {
	EventID    string    `json:"event_id"`
	AccountID  string    `json:"account_id"`
	CaseID     string    `json:"case_id"`
	CaseNo     string    `json:"case_no"`
	Reason     string    `json:"reason"`
	OccurredAt time.Time `json:"occurred_at"`
}

// ProposeEnforcement is an admin proposing to enforce a confirmed violation.
// Nothing happens until a second admin approves it (D9: every enforcement).
func (u *CaseUsecase) ProposeEnforcement(ctx context.Context, v Viewer, caseNo, rationale string) (*entity.Case, error) {
	rationale, err := cleanRationale(rationale)
	if err != nil {
		return nil, err
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleAdmin {
			return ErrForbidden // moderators confirm; only admins enforce (§10)
		}
		if c.Kind != entity.KindViolation || c.Status != entity.StatusConfirmed || c.ProposedBy != nil {
			return ErrInvalidState
		}
		id := v.AccountID
		c.ProposedOutcome, c.ProposedRationale, c.ProposedBy, c.ProposedAt, c.UpdatedAt =
			outcomeConfirmViolation, rationale, &id, &now, now
		if err := tx.SaveCase(ctx, c); err != nil {
			return err
		}
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "enforcement_proposed", Actor: entity.ActorAdmin,
			ActorID: &id, Payload: digest(struct{ Outcome, Rationale string }{outcomeConfirmViolation, rationale}),
			Summary: "An admin proposed enforcement; waiting for a second admin"}, now)
	})
}

// enforce runs the dispute side of the saga for an approved proposal.
func (u *CaseUsecase) enforce(ctx context.Context, tx *repository.Tx, c *entity.Case, approver uuid.UUID, now time.Time) error {
	policy, err := tx.CurrentPolicy(ctx, now)
	if err != nil {
		return err
	}
	d := &entity.Decision{ID: uuid.New(), CaseID: c.ID, Stage: stageInitial, DecidedBy: c.ProposedBy, DecidedVia: roleAdmin,
		Outcome: outcomeConfirmViolation, Rationale: c.ProposedRationale, SecondApprover: &approver,
		PolicyVersion: policy, CreatedAt: now}
	if err := tx.InsertDecision(ctx, d); err != nil {
		return err
	}
	c.ProposedOutcome, c.ProposedRationale, c.ProposedBy, c.ProposedAt = "", "", nil, nil
	c.FrozenUntil = nil // removal supersedes the freeze; violation.unfrozen would relist it
	if err := transition(ctx, tx, c, entity.StatusEnforced, Change{Action: "enforced", Actor: entity.ActorAdmin,
		ActorID: &approver, Payload: decisionDigest(d), Summary: "Violation enforced: the asset is removed"}, now); err != nil {
		return err
	}
	if err := tx.InsertStrike(ctx, repository.Strike{AccountID: &c.SellerID, Subject: strikeSellerViolation, CaseID: c.ID,
		Severity: max(strikeSeverity[c.Category], 1), ExpiresAt: now.Add(u.cfg.StrikeTTL)}); err != nil {
		return err
	}
	severity, err := tx.ActiveStrikeSeverity(ctx, c.SellerID, strikeSellerViolation, now)
	if err != nil {
		return err
	}
	msg := newCaseMessage(c, now)
	msg.Reason = c.Category
	if err := enqueue(ctx, tx, TopicViolationEnforced, msg); err != nil {
		return err
	}
	if severity >= u.cfg.TierStrikes {
		if err := enqueue(ctx, tx, TopicSellerRiskRaised, sellerRisk{EventID: uuid.NewString(), SellerID: c.SellerID.String(),
			Tier: 1, CaseID: c.ID.String(), CaseNo: c.CaseNo, StrikeSeverity: severity, OccurredAt: now}); err != nil {
			return err
		}
	}
	due := now.Add(u.cfg.AppealWindow)
	c.SLADueAt = &due
	return transition(ctx, tx, c, entity.StatusAppealWindow, Change{Action: "appeal_window_opened", Actor: entity.ActorSystem,
		Summary: "The seller may appeal until the window ends"}, now)
}

// closeEnforced runs the consequences that wait for the appeal window (D6,
// CP6): violation.closed lets escrow claw back the held holdbacks it pinned at
// enforcement, and the seller is suspended only now, if their active strikes
// still reach the threshold (an appeal may have revoked some by then).
func (u *CaseUsecase) closeEnforced(ctx context.Context, tx *repository.Tx, c *entity.Case, now time.Time) error {
	if err := enqueue(ctx, tx, TopicViolationClosed, newCaseMessage(c, now)); err != nil {
		return err
	}
	severity, err := tx.ActiveStrikeSeverity(ctx, c.SellerID, strikeSellerViolation, now)
	if err != nil || severity < u.cfg.SuspendStrikes {
		return err
	}
	return enqueue(ctx, tx, TopicSuspendRequested, suspendRequest{EventID: uuid.NewString(), AccountID: c.SellerID.String(),
		CaseID: c.ID.String(), CaseNo: c.CaseNo, Reason: "violations enforced (" + c.CaseNo + ")", OccurredAt: now})
}
