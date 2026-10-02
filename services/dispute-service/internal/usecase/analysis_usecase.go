package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/rules"
)

// Analysis events (ADR-006 Q11, spec §9.2).
const (
	TopicAnalysisRequested = "dispute.analysis_requested" // asset-worker re-checks the original; M04 AI analyses
	TopicIntegrityChecked  = "asset.integrity_checked"    // consumed: facts for the rule engine
	TopicAIAnalyzed        = "ai.dispute_analyzed"        // consumed: a recommendation for staff, never acted on
	sourceRules            = "deterministic_rules"
	sourceAI               = "ai"
	decidedViaRule         = "deterministic_rule"
)

// analysisRequest is dispute.analysis_requested.
type analysisRequest struct {
	EventID  string `json:"event_id"`
	CaseID   string `json:"case_id"`
	CaseNo   string `json:"case_no"`
	Kind     string `json:"kind"`
	OrderID  string `json:"order_id,omitempty"`
	AssetID  string `json:"asset_id"`
	Category string `json:"category"`
}

func requestAnalysis(ctx context.Context, tx Enqueuer, c *entity.Case) error {
	r := analysisRequest{EventID: uuid.NewString(), CaseID: c.ID.String(), CaseNo: c.CaseNo, Kind: string(c.Kind),
		AssetID: c.AssetID.String(), Category: c.Category}
	if c.OrderID != nil {
		r.OrderID = c.OrderID.String()
	}
	return enqueue(ctx, tx, TopicAnalysisRequested, r)
}

// integrityChecked is asset.integrity_checked (asset-service integrity_usecase.go).
type integrityChecked struct {
	EventID      string `json:"event_id"`
	CaseID       string `json:"case_id"`
	AssetID      string `json:"asset_id"`
	Available    bool   `json:"available"`
	DecryptOK    bool   `json:"decrypt_ok"`
	ArchiveOK    bool   `json:"archive_ok"`
	HashMatches  bool   `json:"hash_matches"`
	ExpectedHash string `json:"expected_hash"`
	ActualHash   string `json:"actual_hash"`
	ScanOK       bool   `json:"scan_ok"`
	Malware      bool   `json:"malware"`
	Signature    string `json:"signature"`
}

// ApplyIntegrity runs the deterministic rules over asset-worker's re-check.
// A rule that fires decides for the buyer and the case enters its appeal
// window like any ruling; no rule sends the case to a moderator at once.
// A result for a case that already left ANALYZING is kept for staff only.
func (u *CaseUsecase) ApplyIntegrity(ctx context.Context, payload []byte) error {
	const op = "CaseUsecase.ApplyIntegrity"
	var e integrityChecked
	if err := json.Unmarshal(payload, &e); err != nil || e.EventID == "" {
		return permanent(op, "bad payload")
	}
	caseID, err1 := uuid.Parse(e.CaseID)
	assetID, err2 := uuid.Parse(e.AssetID)
	if errors.Join(err1, err2) != nil {
		return permanent(op, "bad ids")
	}
	match, matched := rules.Evaluate(rules.Facts{Available: e.Available, DecryptOK: e.DecryptOK, ArchiveOK: e.ArchiveOK,
		HashMatches: e.HashMatches, ScanOK: e.ScanOK, Malware: e.Malware, Signature: e.Signature})
	now := u.now().UTC().Truncate(time.Microsecond)
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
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
		if c.AssetID != assetID {
			return permanent(op, "asset does not belong to case "+e.CaseID)
		}
		findings, _ := json.Marshal(struct {
			integrityChecked
			RuleID string `json:"rule_id,omitempty"`
		}{e, match.RuleID})
		sum := sha256.Sum256(payload)
		a := &entity.Analysis{ID: uuid.New(), CaseID: c.ID, Source: sourceRules, ModelVersion: "rules-" + rules.Version,
			InputHash: sum[:], Recommendation: "insufficient", Findings: findings, CreatedAt: now}
		switch {
		case c.Kind == entity.KindViolation && e.ScanOK && e.Malware:
			a.Recommendation = outcomeConfirmViolation
		case c.Kind != entity.KindViolation && matched:
			a.Recommendation = match.Outcome
		}
		if err := tx.InsertAnalysis(ctx, a); err != nil {
			return err
		}
		if c.Kind == entity.KindViolation { // rules decide disputes, never reports
			return u.violationChecked(ctx, tx, c, sum[:], now)
		}
		if c.Status != entity.StatusAnalyzing {
			return nil
		}
		if !matched {
			due := now.Add(u.cfg.ReviewSLA)
			c.SLADueAt = &due
			return transition(ctx, tx, c, entity.StatusInReview, Change{Action: "analysis_complete",
				Actor: entity.ActorSystem, Payload: sum[:], Summary: "Automatic checks found nothing decisive; sent to a moderator"}, now)
		}
		if match.Outcome != outcomeFavorBuyer {
			return fmt.Errorf("%s: rule %s ruled against the complainant: v1 rules must not", op, match.RuleID)
		}
		return u.decide(ctx, tx, c, &entity.Decision{DecidedVia: decidedViaRule, RuleID: match.RuleID + "@" + rules.Version,
			Outcome: match.Outcome, Rationale: match.Rationale}, entity.ActorSystem, now)
	})
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// aiRecommendations an analysis may carry.
var aiRecommendations = map[string]bool{
	"favor_buyer": true, "favor_seller": true, "confirm_violation": true, "reject_violation": true, "insufficient": true,
}

// aiAnalyzed is ai.dispute_analyzed (M04 contract, spec §9.2).
type aiAnalyzed struct {
	EventID        string          `json:"event_id"`
	CaseID         string          `json:"case_id"`
	ModelVersion   string          `json:"model_version"`
	Recommendation string          `json:"recommendation"`
	Confidence     *float64        `json:"confidence"`
	Findings       json.RawMessage `json:"findings"`
}

// ApplyAIAnalysis stores an AI recommendation for staff to read. It never
// changes a case (D1): the recommendation only feeds the AI–human agreement
// metric when a person decides (TestNoCodePath_ConfidenceDrivesTransition).
func (u *CaseUsecase) ApplyAIAnalysis(ctx context.Context, payload []byte) error {
	const op = "CaseUsecase.ApplyAIAnalysis"
	var e aiAnalyzed
	if err := json.Unmarshal(payload, &e); err != nil || e.EventID == "" || e.ModelVersion == "" {
		return permanent(op, "bad payload")
	}
	caseID, err := uuid.Parse(e.CaseID)
	if err != nil {
		return permanent(op, "bad case id")
	}
	if !aiRecommendations[e.Recommendation] || (e.Confidence != nil && (*e.Confidence < 0 || *e.Confidence > 1)) {
		return permanent(op, "bad recommendation or confidence")
	}
	if len(e.Findings) == 0 || !json.Valid(e.Findings) {
		e.Findings = json.RawMessage(`{}`)
	}
	sum := sha256.Sum256(payload)
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		fresh, err := tx.MarkProcessed(ctx, e.EventID)
		if err != nil || !fresh {
			return err
		}
		if _, err := tx.LockCaseByID(ctx, caseID); errors.Is(err, repository.ErrNotFound) {
			return permanent(op, "unknown case "+e.CaseID)
		} else if err != nil {
			return err
		}
		return tx.InsertAnalysis(ctx, &entity.Analysis{ID: uuid.New(), CaseID: caseID, Source: sourceAI,
			ModelVersion: e.ModelVersion, InputHash: sum[:], Recommendation: e.Recommendation,
			Confidence: e.Confidence, Findings: e.Findings, CreatedAt: u.now().UTC()})
	})
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// withAIAgreement records, on a human decision, the AI recommendation in
// force and whether the person reached the same outcome (spec §1.4 metric).
// Only the recommendation is compared; its confidence plays no part.
func withAIAgreement(ctx context.Context, tx *repository.Tx, d *entity.Decision) error {
	ai, err := tx.LatestAI(ctx, d.CaseID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	d.AIAnalysisID = &ai.ID
	if ai.Recommendation != "insufficient" {
		agreed := ai.Recommendation == d.Outcome
		d.AIAgreed = &agreed
	}
	return nil
}

// Metrics is the staff dashboard (admins): backlog, overdue reviews,
// decisions by route and the AI–human agreement rate.
func (u *CaseUsecase) Metrics(ctx context.Context, v Viewer) (*repository.Metrics, error) {
	if !v.Admin {
		return nil, ErrForbidden
	}
	m, err := u.store.ReadMetrics(ctx, u.now().UTC())
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Metrics: %w", err)
	}
	return m, nil
}
