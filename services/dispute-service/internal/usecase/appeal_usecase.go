package usecase

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// Appeals (spec dispute-9, ADR-006 Phase 8): the losing party of a ruling
// may appeal once, during the appeal window, with new evidence. An admin who
// took no part in the first ruling reviews it; the appeal decision is FINAL
// and only then does money move (dispute.resolved) or an enforcement take
// its irreversible effect (violation.closed) or get undone (violation.restored).
const (
	TopicDisputeAppealed   = "dispute.appealed"
	TopicViolationRestored = "violation.restored" // asset-service restores the asset; escrow unpins holdbacks, resets the tier
	stageAppeal            = "appeal"
	appealReasonMin        = 100
	appealReasonMax        = 5000
	appealEvidenceMax      = 20
)

// ErrAlreadyAppealed: the party used its one appeal (409).
var ErrAlreadyAppealed = errors.New("you already appealed this case")

// AppealRequest is the losing party's appeal.
type AppealRequest struct {
	Reason      string
	EvidenceIDs []uuid.UUID
}

// loser is the party a ruling went against ("" when nobody can appeal it).
func loser(outcome string) string {
	switch outcome {
	case outcomeFavorBuyer, outcomeConfirmViolation:
		return roleSeller
	case outcomeFavorSeller:
		return roleBuyer
	}
	return ""
}

// Appeal files the viewer's appeal (spec test 24): one per party (409),
// only the losing party (403), only during the appeal window (409), a reason
// of 100+ characters and at least one new clean piece of the appellant's own
// evidence submitted after the ruling (400).
func (u *CaseUsecase) Appeal(ctx context.Context, v Viewer, caseNo string, in AppealRequest) (*entity.Case, error) {
	reason := strings.TrimSpace(in.Reason)
	if n := len([]rune(reason)); n < appealReasonMin || n > appealReasonMax {
		return nil, fmt.Errorf("%w: reason must be %d–%d characters", ErrValidation, appealReasonMin, appealReasonMax)
	}
	ids := slices.Compact(slices.SortedFunc(slices.Values(in.EvidenceIDs), func(a, b uuid.UUID) int {
		return strings.Compare(a.String(), b.String())
	}))
	if len(ids) == 0 || len(ids) > appealEvidenceMax {
		return nil, fmt.Errorf("%w: an appeal needs 1–%d new evidence items", ErrValidation, appealEvidenceMax)
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleBuyer && role != roleSeller {
			return ErrForbidden
		}
		appealed, err := tx.HasAppeal(ctx, c.ID, role)
		if err != nil {
			return err
		}
		if appealed {
			return ErrAlreadyAppealed
		}
		if c.Status != entity.StatusAppealWindow {
			return ErrInvalidState
		}
		d, err := tx.LatestDecision(ctx, c.ID)
		if err != nil {
			return err
		}
		if loser(d.Outcome) != role {
			return ErrForbidden // only the party the ruling went against
		}
		n, err := tx.CountNewEvidence(ctx, c.ID, v.AccountID, ids, d.CreatedAt)
		if err != nil {
			return err
		}
		if n != len(ids) {
			return fmt.Errorf("%w: every evidence item must be yours, clean and added after the decision", ErrValidation)
		}
		if err := tx.InsertAppeal(ctx, c.ID, v.AccountID, role, reason, ids, now); errors.Is(err, repository.ErrDuplicateAppeal) {
			return ErrAlreadyAppealed
		} else if err != nil {
			return err
		}
		id := v.AccountID
		due := now.Add(u.cfg.ReviewSLA)
		c.SLADueAt, c.AssignedTo, c.AssignedAt = &due, nil, nil
		if err := transition(ctx, tx, c, entity.StatusAppealed, Change{Action: "appealed", Actor: actorOf(role), ActorID: &id,
			Payload: digest(struct {
				Reason   string
				Evidence []uuid.UUID
			}{reason, ids}),
			Summary: strings.ToUpper(role[:1]) + role[1:] + " appealed the decision"}, now); err != nil {
			return err
		}
		msg := newCaseMessage(c, now)
		msg.Action = role
		return enqueue(ctx, tx, TopicDisputeAppealed, msg)
	})
}

// claimAppeal: only an admin who took no part in the first ruling may review
// the appeal (§10); claiming moves APPEALED → IN_APPEAL_REVIEW.
func (u *CaseUsecase) claimAppeal(ctx context.Context, tx *repository.Tx, v Viewer, c *entity.Case, role string, now time.Time) error {
	if role != roleAdmin {
		return ErrForbidden
	}
	deciders, err := tx.InitialDeciders(ctx, c.ID)
	if err != nil {
		return err
	}
	if slices.Contains(deciders, v.AccountID) {
		return ErrForbidden
	}
	if c.AssignedTo != nil && *c.AssignedTo != v.AccountID && c.AssignedAt.Add(u.cfg.ClaimTTL).After(now) {
		return ErrClaimed
	}
	id := v.AccountID
	c.AssignedTo, c.AssignedAt, c.UpdatedAt = &id, &now, now
	if c.Status == entity.StatusInAppealReview {
		if err := tx.SaveCase(ctx, c); err != nil {
			return err
		}
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "claimed", Actor: entity.ActorAdmin,
			ActorID: &id, Summary: "An admin took the appeal"}, now)
	}
	return transition(ctx, tx, c, entity.StatusInAppealReview, Change{Action: "appeal_claimed", Actor: entity.ActorAdmin,
		ActorID: &id, Summary: "An admin took the appeal"}, now)
}

// decideAppeal records the appeal ruling (stage appeal) and makes it FINAL
// (spec test 25). Disputes: dispute.resolved with the new outcome. Violations:
// upheld → the deferred consequences run (closeEnforced); overturned → the
// seller's strikes for the case are revoked and the enforcement is undone.
func (u *CaseUsecase) decideAppeal(ctx context.Context, tx *repository.Tx, v Viewer, c *entity.Case, role,
	outcome, rationale string, amount *big.Int, sig *Signed, now time.Time) error {
	if role != roleAdmin {
		return ErrForbidden
	}
	if c.AssignedTo == nil || *c.AssignedTo != v.AccountID {
		return ErrNotClaimed
	}
	if err := u.verifySigned(ctx, tx, v, c, role, eip712.ActionAppealDecide, outcome, amount, sig, now); err != nil {
		return err // violations are not signable (§6): verifySigned passes them
	}
	policy, err := tx.CurrentPolicy(ctx, now)
	if err != nil {
		return err
	}
	id := v.AccountID
	via := roleAdmin
	if v.SuperAdmin {
		via = "superadmin"
	}
	d := &entity.Decision{ID: uuid.New(), CaseID: c.ID, Stage: stageAppeal, DecidedBy: &id, DecidedVia: via,
		Outcome: outcome, Rationale: rationale, Amount: amount, PolicyVersion: policy, CreatedAt: now}
	if err := tx.InsertDecision(ctx, d); err != nil {
		return err
	}
	if err := tx.SetAppealReviewer(ctx, c.ID, id); err != nil {
		return err
	}
	c.SLADueAt = nil
	if err := transition(ctx, tx, c, entity.StatusFinal, Change{Action: "appeal_decided", Actor: entity.ActorAdmin,
		ActorID: &id, Payload: decisionDigest(d), Summary: "Appeal decided: " + outcome}, now); err != nil {
		return err
	}
	if c.Kind != entity.KindViolation {
		msg := newCaseMessage(c, now)
		msg.Outcome, msg.DecidedVia, msg.Amount = d.Outcome, d.DecidedVia, resolvedAmount(c, d)
		return enqueue(ctx, tx, TopicDisputeResolved, msg)
	}
	if outcome == outcomeConfirmViolation {
		return u.closeEnforced(ctx, tx, c, now)
	}
	return u.restore(ctx, tx, c, now)
}

// restore undoes an enforcement overturned on appeal: the seller's strikes
// for the case are revoked, violation.restored brings the asset back (paused:
// the seller relists) and tells escrow to release the pinned holdbacks and
// reset the seller's tier; the R7 system disputes still waiting on this case
// are withdrawn, so each order returns to its claim window (no money moved,
// no automatic favor_seller ruling — D1).
func (u *CaseUsecase) restore(ctx context.Context, tx *repository.Tx, c *entity.Case, now time.Time) error {
	if _, err := tx.RevokeStrikes(ctx, c.ID, c.SellerID, now); err != nil {
		return err
	}
	severity, err := tx.ActiveStrikeSeverity(ctx, c.SellerID, strikeSellerViolation, now)
	if err != nil {
		return err
	}
	tier := 0
	if severity >= u.cfg.TierStrikes {
		tier = 1
	}
	msg := newCaseMessage(c, now)
	msg.SellerTier = &tier
	if err := enqueue(ctx, tx, TopicViolationRestored, msg); err != nil {
		return err
	}
	children, err := tx.ChildCases(ctx, c.ID, string(entity.StatusAppealWindow))
	if err != nil {
		return err
	}
	for _, no := range children {
		k, err := tx.LockCase(ctx, no)
		if err != nil {
			return err
		}
		if k.Status != entity.StatusAppealWindow {
			continue
		}
		k.SLADueAt = nil
		if err := transition(ctx, tx, k, entity.StatusWithdrawn, Change{Action: "withdrawn_parent_overturned",
			Actor: entity.ActorSystem, Summary: "Withdrawn: violation " + c.CaseNo + " was overturned on appeal"}, now); err != nil {
			return err
		}
		if err := enqueue(ctx, tx, TopicDisputeWithdrawn, newCaseMessage(k, now)); err != nil {
			return err
		}
	}
	return nil
}

// parentFinal: a system dispute's ruling rests on its parent violation, so
// it closes (money moves) only once the parent can no longer be overturned.
func parentFinal(ctx context.Context, tx *repository.Tx, c *entity.Case) (bool, error) {
	if c.Kind != entity.KindSystemDispute || c.ParentCaseID == nil {
		return true, nil
	}
	s, err := tx.CaseStatus(ctx, *c.ParentCaseID)
	if err != nil {
		return false, err
	}
	return s == string(entity.StatusClosed) || s == string(entity.StatusFinal), nil
}
