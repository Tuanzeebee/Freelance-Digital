package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// Violation events (ADR-006 Q1/Q8, spec §9.3).
const (
	TopicViolationReported  = "violation.reported"
	TopicViolationFrozen    = "violation.frozen"   // asset-service pauses the sale (Q8)
	TopicViolationUnfrozen  = "violation.unfrozen" // asset-service puts it back if it was listed
	TopicViolationRejected  = "violation.rejected"
	TopicAssetListed        = "asset.listed"         // consumed: asset → seller projection
	TopicAssetDelisted      = "asset.delisted"       // consumed: same
	TopicKYCReviewed        = "profile.kyc_reviewed" // consumed: user-service KYC decision
	TopicAIViolationChecked = "ai.violation_checked" // consumed: M04 similarity to the reporter's original
	outcomeConfirmViolation = "confirm_violation"
	outcomeRejectViolation  = "reject_violation"
	strikeReporterBadFaith  = "reporter_bad_faith"
)

// freezable: a freeze only protects a report still being handled.
var freezable = map[entity.Status]bool{
	entity.StatusAnalyzing: true, entity.StatusInReview: true, entity.StatusAwaitingInfo: true,
}

func reportDigest(r *entity.Report) []byte {
	return digest(struct{ ID, AssetID, ClaimType, RightsHolder, OriginalURL, Statement string }{
		r.ID.String(), r.AssetID.String(), r.ClaimType, strconv.FormatBool(r.IsRightsHolder), r.OriginalURL, r.Statement})
}

// triage attaches a report to the asset's open violation case, or opens one
// (ANALYZING, machine checks requested). Second and later reports merge into
// the case (spec §4.2), then the freeze policy runs. verifiedAt is set for a
// guest confirming the email link.
func (u *CaseUsecase) triage(ctx context.Context, tx *repository.Tx, r *entity.Report, seller uuid.UUID,
	verifiedAt *time.Time, now time.Time) (*entity.Case, error) {
	if err := tx.LockAsset(ctx, r.AssetID); err != nil {
		return nil, err
	}
	c, err := tx.LockOpenViolation(ctx, r.AssetID)
	switch {
	case errors.Is(err, repository.ErrNotFound):
		policy, err := tx.CurrentPolicy(ctx, now)
		if err != nil {
			return nil, err
		}
		caseNo, err := tx.NextCaseNo(ctx, entity.KindViolation, now)
		if err != nil {
			return nil, err
		}
		due := now.Add(u.cfg.AnalysisTimeout)
		c = &entity.Case{ID: uuid.New(), CaseNo: caseNo, Kind: entity.KindViolation, Status: entity.StatusAnalyzing,
			AssetID: r.AssetID, OpenerID: r.ReporterID, SellerID: seller, Category: r.ClaimType, SLADueAt: &due,
			PolicyVersion: policy, CreatedAt: now, UpdatedAt: now}
		if err := tx.InsertCase(ctx, c); err != nil {
			return nil, err
		}
		if err := tx.AttachReport(ctx, r.ID, c.ID, verifiedAt); err != nil {
			return nil, err
		}
		if err := appendEvent(ctx, tx, c.ID, "", c.Status, Change{Action: "reported", Actor: entity.ActorReporter,
			ActorID: r.ReporterID, Payload: reportDigest(r), Summary: "A violation report was filed (" + r.ClaimType + ")"}, now); err != nil {
			return nil, err
		}
		if err := enqueue(ctx, tx, TopicViolationReported, newCaseMessage(c, now)); err != nil {
			return nil, err
		}
		if err := requestAnalysis(ctx, tx, c); err != nil {
			return nil, err
		}
	case err != nil:
		return nil, err
	default:
		if err := tx.AttachReport(ctx, r.ID, c.ID, verifiedAt); err != nil {
			return nil, err
		}
		if err := appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "report_merged", Actor: entity.ActorReporter,
			ActorID: r.ReporterID, Payload: reportDigest(r), Summary: "Another report was merged into this case"}, now); err != nil {
			return nil, err
		}
	}
	return c, u.maybeFreeze(ctx, tx, c, now)
}

// maybeFreeze applies the freeze policy (§7.1) to an open violation. A case
// freezes at most once, for FreezeMax. It never moves the case: reading the
// AI similarity must not reach transition() (D1).
func (u *CaseUsecase) maybeFreeze(ctx context.Context, tx *repository.Tx, c *entity.Case, now time.Time) error {
	if c.Kind != entity.KindViolation || c.FrozenAt != nil || !freezable[c.Status] {
		return nil
	}
	in, err := tx.FreezeInputs(ctx, c.ID, now)
	if err != nil {
		return err
	}
	reason := FreezeReason(FreezeFacts{MalwareConfirmed: in.MalwareConfirmed, RightsHolderKYC: in.RightsHolderKYC,
		MaxSimilarity: in.MaxSimilarity, IndependentReports: in.IndependentReports})
	if reason == "" {
		return nil
	}
	until := now.Add(u.cfg.FreezeMax)
	c.FrozenAt, c.FrozenUntil, c.FreezeReason, c.UpdatedAt = &now, &until, reason, now
	if err := tx.SaveCase(ctx, c); err != nil {
		return err
	}
	if err := appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "frozen", Actor: entity.ActorSystem,
		Payload: digest(struct{ Reason, Until string }{reason, until.Format(time.RFC3339Nano)}),
		Summary: "Asset taken off sale while the report is reviewed"}, now); err != nil {
		return err
	}
	msg := newCaseMessage(c, now)
	msg.Reason, msg.FrozenUntil = reason, &until
	return enqueue(ctx, tx, TopicViolationFrozen, msg)
}

// unfreeze lifts a freeze (no-op when not frozen); asset-service puts the
// asset back on sale if it was listed.
func (u *CaseUsecase) unfreeze(ctx context.Context, tx *repository.Tx, c *entity.Case, action, reason, summary string,
	actor entity.Actor, actorID *uuid.UUID, now time.Time) error {
	if c.FrozenUntil == nil {
		return nil
	}
	c.FrozenUntil, c.UpdatedAt = nil, now
	if err := tx.SaveCase(ctx, c); err != nil {
		return err
	}
	if err := appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: action, Actor: actor, ActorID: actorID,
		Summary: summary}, now); err != nil {
		return err
	}
	msg := newCaseMessage(c, now)
	msg.Reason = reason
	return enqueue(ctx, tx, TopicViolationUnfrozen, msg)
}

// expireFreeze: a freeze that outlived FreezeMax without a ruling is lifted
// and the case escalated to admins (§7.1), so a slow queue cannot keep an
// asset off sale indefinitely.
func (u *CaseUsecase) expireFreeze(ctx context.Context, tx *repository.Tx, c *entity.Case, now time.Time) error {
	c.EscalatedAt = &now
	if err := u.unfreeze(ctx, tx, c, "freeze_expired", "freeze_expired",
		"Freeze expired before a ruling; the asset is back on sale and an admin was alerted", entity.ActorSystem, nil, now); err != nil {
		return err
	}
	msg := newCaseMessage(c, now)
	msg.Reason = "freeze_expired"
	return enqueue(ctx, tx, TopicDisputeEscalated, msg)
}

// violationChecked applies asset-worker's re-check to a violation: a scanner
// hit may freeze the asset; the case then goes to a moderator.
func (u *CaseUsecase) violationChecked(ctx context.Context, tx *repository.Tx, c *entity.Case, payload []byte, now time.Time) error {
	if err := u.maybeFreeze(ctx, tx, c, now); err != nil {
		return err
	}
	if c.Status != entity.StatusAnalyzing {
		return nil
	}
	due := now.Add(u.cfg.ReviewSLA)
	c.SLADueAt = &due
	return transition(ctx, tx, c, entity.StatusInReview, Change{Action: "analysis_complete", Actor: entity.ActorSystem,
		Payload: payload, Summary: "Automatic checks done; sent to a moderator"}, now)
}

// DecideViolation is a moderator's ruling on a claimed report (§10):
// confirming hands it to an admin for enforcement; rejecting ends it, lifts
// any freeze and strikes the reporters marked as bad faith (§7.2). An admin
// may also reject a CONFIRMED report instead of enforcing it (no claim needed).
func (u *CaseUsecase) DecideViolation(ctx context.Context, v Viewer, caseNo, outcome, rationale string,
	badFaith []uuid.UUID) (*entity.Case, error) {
	if outcome != outcomeConfirmViolation && outcome != outcomeRejectViolation {
		return nil, fmt.Errorf("%w: outcome must be confirm_violation or reject_violation", ErrValidation)
	}
	if len(badFaith) > 0 && outcome != outcomeRejectViolation {
		return nil, fmt.Errorf("%w: only a rejected report can be marked bad faith", ErrValidation)
	}
	rationale, err := cleanRationale(rationale)
	if err != nil {
		return nil, err
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if !isStaff(role) {
			return ErrForbidden
		}
		if c.Status == entity.StatusInAppealReview && c.Kind == entity.KindViolation {
			if len(badFaith) > 0 {
				return fmt.Errorf("%w: bad_faith_reports do not apply to an appeal", ErrValidation)
			}
			return u.decideAppeal(ctx, tx, v, c, role, outcome, rationale, nil, nil, now)
		}
		overrule := c.Status == entity.StatusConfirmed && outcome == outcomeRejectViolation
		if overrule && role != roleAdmin {
			return ErrForbidden
		}
		if c.Kind != entity.KindViolation || (c.Status != entity.StatusInReview && !overrule) {
			return ErrInvalidState
		}
		if !overrule && (c.AssignedTo == nil || *c.AssignedTo != v.AccountID) {
			return ErrNotClaimed
		}
		policy, err := tx.CurrentPolicy(ctx, now)
		if err != nil {
			return err
		}
		id := v.AccountID
		via := role
		if v.SuperAdmin {
			via = "superadmin"
		}
		d := &entity.Decision{ID: uuid.New(), CaseID: c.ID, Stage: stageInitial, DecidedBy: &id, DecidedVia: via,
			Outcome: outcome, Rationale: rationale, PolicyVersion: policy, CreatedAt: now}
		if err := withAIAgreement(ctx, tx, d); err != nil {
			return err
		}
		if err := tx.InsertDecision(ctx, d); err != nil {
			return err
		}
		c.SLADueAt = nil
		if outcome == outcomeConfirmViolation {
			return transition(ctx, tx, c, entity.StatusConfirmed, Change{Action: "violation_confirmed", Actor: actorOf(role),
				ActorID: &id, Payload: decisionDigest(d), Summary: "A moderator confirmed the violation; an admin decides on enforcement"}, now)
		}
		c.ProposedOutcome, c.ProposedRationale, c.ProposedBy, c.ProposedAt = "", "", nil, nil // a pending enforcement dies with it
		if err := u.strikeBadFaith(ctx, tx, c, badFaith, now); err != nil {
			return err
		}
		if err := u.unfreeze(ctx, tx, c, "unfrozen", "rejected", "Report rejected: the asset is back on sale",
			actorOf(role), &id, now); err != nil {
			return err
		}
		if err := transition(ctx, tx, c, entity.StatusRejected, Change{Action: "violation_rejected", Actor: actorOf(role),
			ActorID: &id, Payload: decisionDigest(d), Summary: "Report rejected"}, now); err != nil {
			return err
		}
		msg := newCaseMessage(c, now)
		msg.Outcome, msg.DecidedVia = outcome, via
		return enqueue(ctx, tx, TopicViolationRejected, msg)
	})
}

func (u *CaseUsecase) strikeBadFaith(ctx context.Context, tx *repository.Tx, c *entity.Case, ids []uuid.UUID, now time.Time) error {
	if len(ids) == 0 {
		return nil
	}
	want := map[uuid.UUID]bool{}
	for _, id := range ids {
		want[id] = true
	}
	reps, err := tx.MarkBadFaith(ctx, c.ID, ids, now)
	if err != nil {
		return err
	}
	if len(reps) != len(want) {
		return fmt.Errorf("%w: bad_faith_reports must be reports of this case", ErrValidation)
	}
	for _, r := range reps {
		s := repository.Strike{AccountID: r.ReporterID, Subject: strikeReporterBadFaith, CaseID: c.ID, Severity: 1,
			ExpiresAt: now.Add(u.cfg.StrikeTTL)}
		if r.ReporterID == nil {
			s.EmailHash = r.EmailHash
		}
		if err := tx.InsertStrike(ctx, s); err != nil {
			return err
		}
	}
	return nil
}

// RequestInfo asks the reporter or the seller for more information
// (AWAITING_INFO, InfoWindow). Their next message, or the deadline, returns
// the case to review. Only registered reporters can be asked.
func (u *CaseUsecase) RequestInfo(ctx context.Context, v Viewer, caseNo, party, message string) (*entity.Case, error) {
	if party != roleReporter && party != roleSeller {
		return nil, fmt.Errorf("%w: party must be reporter or seller", ErrValidation)
	}
	body, err := cleanBody(message)
	if err != nil {
		return nil, err
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if !isStaff(role) {
			return ErrForbidden
		}
		if c.Kind != entity.KindViolation || c.Status != entity.StatusInReview {
			return ErrInvalidState
		}
		if c.AssignedTo == nil || *c.AssignedTo != v.AccountID {
			return ErrNotClaimed
		}
		if party == roleReporter {
			ok, err := tx.HasRegisteredReporter(ctx, c.ID)
			if err != nil {
				return err
			}
			if !ok {
				return fmt.Errorf("%w: guest reporters cannot be asked for more information", ErrValidation)
			}
		}
		id := v.AccountID
		m := &entity.Message{ID: uuid.New(), CaseID: c.ID, AuthorID: id, Party: role, Body: body, CreatedAt: now}
		if err := tx.InsertMessage(ctx, m); err != nil {
			return err
		}
		due := now.Add(u.cfg.InfoWindow)
		c.SLADueAt, c.AwaitingParty = &due, party
		return transition(ctx, tx, c, entity.StatusAwaitingInfo, Change{Action: "info_requested", Actor: actorOf(role),
			ActorID: &id, Payload: messageDigest(m), Summary: "A moderator asked the " + party + " for more information"}, now)
	})
}

// backToReview returns an AWAITING_INFO case to its moderator.
func (u *CaseUsecase) backToReview(ctx context.Context, tx *repository.Tx, c *entity.Case, action, summary string,
	actor entity.Actor, actorID *uuid.UUID, now time.Time) error {
	due := now.Add(u.cfg.ReviewSLA)
	c.SLADueAt, c.AwaitingParty = &due, ""
	return transition(ctx, tx, c, entity.StatusInReview, Change{Action: action, Actor: actor, ActorID: actorID,
		Summary: summary}, now)
}

// --- consumers

// ApplyAssetListing keeps the asset → seller projection (asset.listed,
// asset.delisted); reports are accepted only for assets known here.
func (u *CaseUsecase) ApplyAssetListing(ctx context.Context, payload []byte) error {
	const op = "CaseUsecase.ApplyAssetListing"
	var e struct {
		AssetID  string `json:"asset_id"`
		SellerID string `json:"seller_id"`
	}
	if err := json.Unmarshal(payload, &e); err != nil {
		return permanent(op, "bad payload")
	}
	assetID, err1 := uuid.Parse(e.AssetID)
	sellerID, err2 := uuid.Parse(e.SellerID)
	if errors.Join(err1, err2) != nil {
		return permanent(op, "bad ids")
	}
	if err := u.store.UpsertAsset(ctx, assetID, sellerID); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// ApplyKYCReviewed keeps the "KYC verified" projection (profile.kyc_reviewed).
func (u *CaseUsecase) ApplyKYCReviewed(ctx context.Context, payload []byte) error {
	const op = "CaseUsecase.ApplyKYCReviewed"
	var e struct {
		AccountID string    `json:"account_id"`
		KYCStatus string    `json:"kyc_status"`
		At        time.Time `json:"at"`
	}
	if err := json.Unmarshal(payload, &e); err != nil || e.At.IsZero() {
		return permanent(op, "bad payload")
	}
	accountID, err := uuid.Parse(e.AccountID)
	if err != nil {
		return permanent(op, "bad account id")
	}
	if err := u.store.UpsertKYC(ctx, accountID, e.KYCStatus == "approved", e.At); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// aiViolationChecked is ai.violation_checked (M04 contract, spec §9.2).
type aiViolationChecked struct {
	EventID        string          `json:"event_id"`
	CaseID         string          `json:"case_id"`
	ModelVersion   string          `json:"model_version"`
	Similarity     *float64        `json:"similarity"`
	Matches        json.RawMessage `json:"matches"`
	Recommendation string          `json:"recommendation"`
}

// ApplyViolationCheck stores the AI similarity for staff. It may freeze the
// asset (§7.1: KYC'd rights holder + similarity ≥ 0.95) but never moves the
// case (D1).
func (u *CaseUsecase) ApplyViolationCheck(ctx context.Context, payload []byte) error {
	const op = "CaseUsecase.ApplyViolationCheck"
	var e aiViolationChecked
	if err := json.Unmarshal(payload, &e); err != nil || e.EventID == "" || e.ModelVersion == "" {
		return permanent(op, "bad payload")
	}
	caseID, err := uuid.Parse(e.CaseID)
	if err != nil {
		return permanent(op, "bad case id")
	}
	if e.Recommendation == "" {
		e.Recommendation = "insufficient"
	}
	if e.Similarity == nil || *e.Similarity < 0 || *e.Similarity > 1 ||
		(e.Recommendation != "insufficient" && e.Recommendation != outcomeConfirmViolation && e.Recommendation != outcomeRejectViolation) {
		return permanent(op, "bad similarity or recommendation")
	}
	if len(e.Matches) == 0 || !json.Valid(e.Matches) {
		e.Matches = json.RawMessage(`[]`)
	}
	findings, _ := json.Marshal(struct {
		Similarity float64         `json:"similarity"`
		Matches    json.RawMessage `json:"matches"`
	}{*e.Similarity, e.Matches})
	sum := sha256.Sum256(payload)
	now := u.now().UTC().Truncate(time.Microsecond)
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		fresh, err := tx.MarkProcessed(ctx, e.EventID)
		if err != nil || !fresh {
			return err
		}
		c, err := tx.LockCaseByID(ctx, caseID)
		if errors.Is(err, repository.ErrNotFound) {
			return permanent(op, "unknown case "+e.CaseID)
		}
		if err != nil {
			return err
		}
		if c.Kind != entity.KindViolation {
			return permanent(op, "not a violation case "+e.CaseID)
		}
		if err := tx.InsertAnalysis(ctx, &entity.Analysis{ID: uuid.New(), CaseID: c.ID, Source: sourceAI,
			ModelVersion: e.ModelVersion, InputHash: sum[:], Recommendation: e.Recommendation, Findings: findings,
			CreatedAt: now}); err != nil {
			return err
		}
		return u.maybeFreeze(ctx, tx, c, now)
	})
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// claimTypes a report may make (spec §5).
var claimTypes = map[string]bool{
	"copyright": true, "trademark": true, "malware": true, "illegal_content": true, "fraud": true, "other": true,
}

func cleanStatement(s string) (string, error) {
	s = strings.TrimSpace(s)
	if n := len([]rune(s)); n < 30 || n > 5000 {
		return "", fmt.Errorf("%w: statement must be 30–5000 characters", ErrValidation)
	}
	return s, nil
}
