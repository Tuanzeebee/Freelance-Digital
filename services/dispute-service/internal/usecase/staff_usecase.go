package usecase

import (
	"context"
	"crypto/sha256"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// queueStatuses are the statuses staff may list (default IN_REVIEW).
var queueStatuses = map[string]bool{
	string(entity.StatusInReview): true, string(entity.StatusAwaitingApproval): true,
	string(entity.StatusAnalyzing): true, string(entity.StatusAppealWindow): true,
	string(entity.StatusAwaitingInfo): true, string(entity.StatusConfirmed): true,
	string(entity.StatusAppealed): true, string(entity.StatusInAppealReview): true,
}

// Queue lists cases waiting on staff, oldest deadline first. Cases the
// viewer is a party to are left out: they could not claim them anyway.
func (u *CaseUsecase) Queue(ctx context.Context, v Viewer, status, kind string) ([]*entity.Case, error) {
	if !v.Moderator && !v.Admin {
		return nil, ErrForbidden
	}
	if status == "" {
		status = string(entity.StatusInReview)
	}
	if !queueStatuses[status] {
		return nil, fmt.Errorf("%w: status must be IN_REVIEW, AWAITING_APPROVAL, AWAITING_INFO, CONFIRMED, ANALYZING, APPEAL_WINDOW, APPEALED or IN_APPEAL_REVIEW", ErrValidation)
	}
	if kind != "" && kind != string(entity.KindOrderDispute) && kind != string(entity.KindSystemDispute) &&
		kind != string(entity.KindViolation) && kind != string(entity.KindPostRelease) {
		return nil, fmt.Errorf("%w: unknown kind", ErrValidation)
	}
	// ponytail: first 100 by deadline, no paging; add a cursor when the backlog outgrows it.
	cs, err := u.store.Queue(ctx, v.AccountID, []string{status}, kind, 100)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Queue: %w", err)
	}
	return cs, nil
}

// Claim locks a case in review for one staff member. A claim lapses after
// ClaimTTL without a decision, so an idle moderator never blocks the queue.
// Staff who are a party to the case cannot claim it (§10).
func (u *CaseUsecase) Claim(ctx context.Context, v Viewer, caseNo string) (*entity.Case, error) {
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if !isStaff(role) {
			return ErrForbidden
		}
		if c.Status == entity.StatusAppealed || c.Status == entity.StatusInAppealReview {
			return u.claimAppeal(ctx, tx, v, c, role, now)
		}
		if c.Status != entity.StatusInReview {
			return ErrInvalidState
		}
		if c.AssignedTo != nil && *c.AssignedTo != v.AccountID && c.AssignedAt.Add(u.cfg.ClaimTTL).After(now) {
			return ErrClaimed
		}
		id := v.AccountID
		c.AssignedTo, c.AssignedAt, c.UpdatedAt = &id, &now, now
		if err := tx.SaveCase(ctx, c); err != nil {
			return err
		}
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "claimed", Actor: actorOf(role),
			ActorID: &id, Summary: "A moderator took the case"}, now)
	})
}

// needsFourEyes: amounts above the moderator limit, every non-VND case (no
// FX snapshot yet, ADR-006), and every post_release case whatever its amount
// (01_DESIGN §8: staff set the sum) need an admin plus a second approver (D9).
func (u *CaseUsecase) needsFourEyes(c *entity.Case) bool {
	return c.Kind == entity.KindPostRelease ||
		c.Amount != nil && (c.Currency != "VND" || c.Amount.Cmp(u.cfg.ModeratorMaxVND) > 0)
}

// rulingAmount checks the amount sent with a ruling: post_release favor_buyer
// needs 1 ≤ amount ≤ max_amount, favor_seller none (or 0); other cases are
// all or nothing and take no amount. Returns the amount to record.
func rulingAmount(c *entity.Case, outcome string, amount *big.Int) (*big.Int, error) {
	if c.Kind != entity.KindPostRelease {
		if amount != nil {
			return nil, fmt.Errorf("%w: only a post-release ruling takes an amount", ErrValidation)
		}
		return nil, nil
	}
	if outcome == outcomeFavorSeller {
		if amount != nil && amount.Sign() != 0 {
			return nil, fmt.Errorf("%w: favor_seller gives nothing back", ErrValidation)
		}
		return new(big.Int), nil
	}
	if amount == nil || amount.Sign() <= 0 || c.MaxAmount == nil || amount.Cmp(c.MaxAmount) > 0 {
		return nil, fmt.Errorf("%w: amount must be between 1 and %v", ErrValidation, c.MaxAmount)
	}
	return amount, nil
}

func cleanRationale(s string) (string, error) {
	s = strings.TrimSpace(s)
	if n := len([]rune(s)); n < 50 || n > 5000 {
		return "", fmt.Errorf("%w: rationale must be 50–5000 characters: both parties read it", ErrValidation)
	}
	return s, nil
}

// Decide rules on a claimed dispute. Within the moderator limit it takes
// effect at once (into the appeal window); above it an admin's ruling waits
// for a second admin. Money never moves here: only CLOSED publishes
// dispute.resolved (D6).
func (u *CaseUsecase) Decide(ctx context.Context, v Viewer, caseNo, outcome, rationale string) (*entity.Case, error) {
	return u.DecideSigned(ctx, v, caseNo, outcome, rationale, nil)
}

// DecideSigned is Decide with the staff member's EIP-712 signature (01_DESIGN
// §6), required when DISPUTE_DECISION_SIGNATURE=required. It is checked after
// role, state and claim, inside the same transaction as the ruling.
func (u *CaseUsecase) DecideSigned(ctx context.Context, v Viewer, caseNo, outcome, rationale string, sig *Signed) (*entity.Case, error) {
	return u.DecideAmount(ctx, v, caseNo, outcome, rationale, nil, sig)
}

// DecideAmount is DecideSigned with the amount a post_release ruling gives
// back (ADR-053); nil for every other case.
func (u *CaseUsecase) DecideAmount(ctx context.Context, v Viewer, caseNo, outcome, rationale string, amount *big.Int, sig *Signed) (*entity.Case, error) {
	if outcome != outcomeFavorBuyer && outcome != outcomeFavorSeller {
		return nil, fmt.Errorf("%w: outcome must be favor_buyer or favor_seller", ErrValidation)
	}
	rationale, err := cleanRationale(rationale)
	if err != nil {
		return nil, err
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if !isStaff(role) {
			return ErrForbidden
		}
		amount, err := rulingAmount(c, outcome, amount)
		if err != nil {
			return err
		}
		if c.Status == entity.StatusInAppealReview && c.Kind != entity.KindViolation {
			return u.decideAppeal(ctx, tx, v, c, role, outcome, rationale, amount, sig, now)
		}
		if c.Status != entity.StatusInReview || c.Kind == entity.KindViolation {
			return ErrInvalidState
		}
		if c.AssignedTo == nil || *c.AssignedTo != v.AccountID {
			return ErrNotClaimed
		}
		id := v.AccountID
		if !u.needsFourEyes(c) {
			if err := u.verifySigned(ctx, tx, v, c, role, eip712.ActionDecide, outcome, amount, sig, now); err != nil {
				return err
			}
			via := role
			if v.SuperAdmin {
				via = "superadmin"
			}
			return u.decide(ctx, tx, c, &entity.Decision{DecidedBy: &id, DecidedVia: via, Outcome: outcome,
				Rationale: rationale, Amount: amount}, actorOf(role), now)
		}
		if role != roleAdmin {
			return ErrForbidden // above the moderator limit (§10)
		}
		if err := u.verifySigned(ctx, tx, v, c, role, eip712.ActionDecide, outcome, amount, sig, now); err != nil {
			return err
		}
		c.ProposedOutcome, c.ProposedRationale, c.ProposedBy, c.ProposedAt = outcome, rationale, &id, &now
		c.ProposedAmount = amount
		return transition(ctx, tx, c, entity.StatusAwaitingApproval, Change{Action: "decision_proposed",
			Actor: entity.ActorAdmin, ActorID: &id, Payload: digest(struct{ Outcome, Rationale string }{outcome, rationale}),
			Summary: "Decision proposed, waiting for a second approver"}, now)
	})
}

// decide records the ruling and opens the appeal window (dispute.decided).
func (u *CaseUsecase) decide(ctx context.Context, tx *repository.Tx, c *entity.Case, d *entity.Decision,
	actor entity.Actor, now time.Time) error {
	policy, err := tx.CurrentPolicy(ctx, now)
	if err != nil {
		return err
	}
	d.ID, d.CaseID, d.Stage, d.PolicyVersion, d.CreatedAt = uuid.New(), c.ID, stageInitial, policy, now
	if d.DecidedBy != nil { // a person decided: record the AI–human agreement (spec §1.4)
		if err := withAIAgreement(ctx, tx, d); err != nil {
			return err
		}
	}
	if err := tx.InsertDecision(ctx, d); err != nil {
		return err
	}
	due := now.Add(u.cfg.AppealWindow)
	c.SLADueAt = &due
	c.ProposedOutcome, c.ProposedRationale, c.ProposedBy, c.ProposedAt, c.ProposedAmount = "", "", nil, nil, nil
	c.BuyerAcceptedAt, c.SellerAcceptedAt = nil, nil
	who := d.DecidedBy
	if d.SecondApprover != nil {
		who = d.SecondApprover
	}
	if err := transition(ctx, tx, c, entity.StatusAppealWindow, Change{Action: "decided", Actor: actor, ActorID: who,
		Payload: decisionDigest(d), Summary: "Decision issued: " + d.Outcome}, now); err != nil {
		return err
	}
	msg := newCaseMessage(c, now)
	msg.Outcome, msg.DecidedVia = d.Outcome, d.DecidedVia
	return enqueue(ctx, tx, TopicDisputeDecided, msg)
}

// Approve is the second admin's call on a proposal (D9): a ruling above the
// moderator limit, or an enforcement of a confirmed violation. Approving
// issues it with both names; rejecting keeps a staff-only note (stored as
// staff_only text evidence, never shown to the parties) and sends a ruling
// back to review, or leaves the violation CONFIRMED without enforcement.
func (u *CaseUsecase) Approve(ctx context.Context, v Viewer, caseNo string, approve bool, note string) (*entity.Case, error) {
	return u.ApproveSigned(ctx, v, caseNo, approve, note, nil)
}

// ApproveSigned is Approve with the second admin's EIP-712 signature over the
// proposed ruling (action approve). A rejection moves no money and is not signed.
func (u *CaseUsecase) ApproveSigned(ctx context.Context, v Viewer, caseNo string, approve bool, note string, sig *Signed) (*entity.Case, error) {
	note = strings.TrimSpace(note)
	if !approve && (len([]rune(note)) < 10 || len([]rune(note)) > 2000) {
		return nil, fmt.Errorf("%w: a rejection needs a 10–2000 character note", ErrValidation)
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleAdmin {
			return ErrForbidden
		}
		enforcement := c.Kind == entity.KindViolation && c.Status == entity.StatusConfirmed && c.ProposedBy != nil
		if c.Status != entity.StatusAwaitingApproval && !enforcement {
			return ErrInvalidState
		}
		if c.ProposedBy == nil || *c.ProposedBy == v.AccountID {
			return ErrForbidden // four-eyes means two different people
		}
		id := v.AccountID
		if approve && enforcement {
			return u.enforce(ctx, tx, c, id, now)
		}
		if approve {
			if err := u.verifySigned(ctx, tx, v, c, role, eip712.ActionApprove, c.ProposedOutcome, c.ProposedAmount, sig, now); err != nil {
				return err
			}
			return u.decide(ctx, tx, c, &entity.Decision{DecidedBy: c.ProposedBy, DecidedVia: roleAdmin,
				Outcome: c.ProposedOutcome, Rationale: c.ProposedRationale, Amount: c.ProposedAmount,
				SecondApprover: &id}, entity.ActorAdmin, now)
		}
		sum := sha256.Sum256([]byte(note))
		ev := &entity.Evidence{ID: uuid.New(), CaseID: c.ID, SubmittedBy: &id, Party: roleModerator, Kind: "text",
			Text: note, ContentHash: sum[:], ScanStatus: "clean", Visibility: "staff_only",
			VisibilityReason: "internal four-eyes review note", CreatedAt: now}
		if err := tx.InsertEvidence(ctx, ev); err != nil {
			return err
		}
		c.ProposedOutcome, c.ProposedRationale, c.ProposedBy, c.ProposedAt, c.ProposedAmount = "", "", nil, nil, nil
		if enforcement {
			c.UpdatedAt = now
			if err := tx.SaveCase(ctx, c); err != nil {
				return err
			}
			return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "enforcement_rejected", Actor: entity.ActorAdmin,
				ActorID: &id, Payload: sum[:], Summary: "Second admin declined the enforcement"}, now)
		}
		c.AssignedTo, c.AssignedAt = nil, nil
		return transition(ctx, tx, c, entity.StatusInReview, Change{Action: "decision_rejected", Actor: entity.ActorAdmin,
			ActorID: &id, Payload: sum[:], Summary: "Second approver sent the decision back for review"}, now)
	})
}

// AcceptDecision is a party accepting the ruling; once both have, the case
// closes (and money moves) without waiting for the window (D6).
func (u *CaseUsecase) AcceptDecision(ctx context.Context, v Viewer, caseNo string) (*entity.Case, error) {
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleBuyer && role != roleSeller {
			return ErrForbidden
		}
		if c.Status != entity.StatusAppealWindow {
			return ErrInvalidState
		}
		if role == roleBuyer && c.BuyerAcceptedAt == nil {
			c.BuyerAcceptedAt = &now
		} else if role == roleSeller && c.SellerAcceptedAt == nil {
			c.SellerAcceptedAt = &now
		} else {
			return nil // already accepted
		}
		id := v.AccountID
		if c.BuyerAcceptedAt != nil && c.SellerAcceptedAt != nil {
			return u.close(ctx, tx, c, actorOf(role), &id, "Both parties accepted the decision", now)
		}
		c.UpdatedAt = now
		if err := tx.SaveCase(ctx, c); err != nil {
			return err
		}
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "decision_accepted", Actor: actorOf(role),
			ActorID: &id, Summary: strings.ToUpper(role[:1]) + role[1:] + " accepted the decision"}, now)
	})
}
