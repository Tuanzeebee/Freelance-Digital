package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
)

// analyzing opens a dispute the seller contests: ANALYZING, analysis requested.
func (e *env) analyzing() dispute {
	e.t.Helper()
	d := e.open()
	if _, err := e.cases.SellerRespond(context.Background(), d.seller, d.caseNo,
		SellerResponse{Action: ActionContest, Message: "It builds with Node 20 as documented"}); err != nil {
		e.t.Fatal(err)
	}
	return d
}

func (e *env) integrity(d dispute, facts map[string]any) error {
	c := e.get(d.caseNo)
	m := map[string]any{"event_id": uuid.NewString(), "case_id": c.ID, "asset_id": c.AssetID,
		"expected_hash": "aa", "actual_hash": "aa"}
	for k, v := range facts {
		m[k] = v
	}
	b, _ := json.Marshal(m)
	return e.cases.ApplyIntegrity(context.Background(), b)
}

var intactFacts = map[string]any{"available": true, "decrypt_ok": true, "archive_ok": true, "hash_matches": true, "scan_ok": true}

func (e *env) ai(d dispute, rec string, conf float64) error {
	b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "case_id": e.get(d.caseNo).ID,
		"model_version": "stub-0", "recommendation": rec, "confidence": conf, "findings": map[string]any{"summary": "x"}})
	return e.cases.ApplyAIAnalysis(context.Background(), b)
}

func TestToAnalysis_RequestsMachineChecks(t *testing.T) {
	e := newEnv(t)
	d := e.analyzing()
	ev := e.outbox(d.caseNo, TopicAnalysisRequested)
	if len(ev) != 1 || ev[0]["asset_id"] != e.get(d.caseNo).AssetID.String() || ev[0]["category"] != "not_working" {
		t.Fatalf("dispute.analysis_requested: %+v", ev)
	}
}

// spec test 8: the re-check proves the delivered file is not the verified one
// → R1 decides for the buyer → APPEAL_WINDOW like any ruling (money waits, D6).
func TestApplyIntegrity_RuleFires_DecidesForBuyer(t *testing.T) {
	e := newEnv(t)
	for name, facts := range map[string]map[string]any{
		"R1_HASH_MISMATCH": {"available": true, "decrypt_ok": false},
		"R2_CORRUPTED":     {"available": true, "decrypt_ok": true, "scan_ok": true},
		"R3_MALWARE":       {"available": true, "decrypt_ok": true, "archive_ok": true, "hash_matches": true, "scan_ok": true, "malware": true, "signature": "Eicar"},
	} {
		d := e.analyzing()
		if err := e.integrity(d, facts); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		c := e.get(d.caseNo)
		if c.Status != entity.StatusAppealWindow {
			t.Fatalf("%s: status %s", name, c.Status)
		}
		if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND decided_via = 'deterministic_rule'
			AND decided_by IS NULL AND outcome = 'favor_buyer' AND rule_id = $2 AND ai_agreed IS NULL`, c.ID, name+"@v1") != 1 {
			t.Fatalf("%s: rule decision not recorded", name)
		}
		if len(e.outbox(d.caseNo, TopicDisputeDecided)) != 1 || len(e.outbox(d.caseNo, TopicDisputeResolved)) != 0 {
			t.Fatalf("%s: a rule decision still waits for the appeal window", name)
		}
		e.chainIntact(d.caseNo)
	}
}

func TestApplyIntegrity_NothingWrong_ToReviewAtOnce(t *testing.T) {
	e := newEnv(t)
	for name, facts := range map[string]map[string]any{"intact": intactFacts, "no original": {"available": false}} {
		d := e.analyzing()
		if err := e.integrity(d, facts); err != nil {
			t.Fatal(err)
		}
		c := e.get(d.caseNo)
		if c.Status != entity.StatusInReview || e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1`, c.ID) != 0 {
			t.Fatalf("%s: %s", name, c.Status)
		}
		if e.count(`SELECT count(*) FROM dispute.analyses WHERE case_id = $1 AND source = 'deterministic_rules'
			AND recommendation = 'insufficient'`, c.ID) != 1 {
			t.Fatalf("%s: analysis not stored", name)
		}
	}
}

// A late re-check (case already with a moderator) and a redelivery change nothing.
func TestApplyIntegrity_LateOrRedelivered_OnlyRecorded(t *testing.T) {
	e := newEnv(t)
	d := e.analyzing()
	_ = e.integrity(d, intactFacts) // → IN_REVIEW
	late := map[string]any{"available": true, "decrypt_ok": false}
	if err := e.integrity(d, late); err != nil {
		t.Fatal(err)
	}
	c := e.get(d.caseNo)
	if c.Status != entity.StatusInReview || e.count(`SELECT count(*) FROM dispute.analyses WHERE case_id = $1`, c.ID) != 2 {
		t.Fatalf("late finding must be recorded for staff, not acted on: %s", c.Status)
	}
	b, _ := json.Marshal(map[string]any{"event_id": "same-" + uuid.NewString(), "case_id": c.ID, "asset_id": c.AssetID, "available": false})
	_ = e.cases.ApplyIntegrity(context.Background(), b)
	_ = e.cases.ApplyIntegrity(context.Background(), b)
	if e.count(`SELECT count(*) FROM dispute.analyses WHERE case_id = $1`, c.ID) != 3 {
		t.Fatal("redelivery stored twice")
	}
	for name, bad := range map[string][]byte{
		"json": []byte(`{`), "ids": []byte(`{"event_id":"x","case_id":"nope"}`),
		"other asset":  mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": c.ID, "asset_id": uuid.New()}),
		"unknown case": mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": uuid.New(), "asset_id": uuid.New()}),
	} {
		if err := e.cases.ApplyIntegrity(context.Background(), bad); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func mustJSON(v any) []byte { b, _ := json.Marshal(v); return b }

// spec test 9 / D1: a 0.99-confident AI recommendation with no rule firing
// leaves the case with a person.
func TestApplyAIAnalysis_HighConfidence_NeverDecides(t *testing.T) {
	e := newEnv(t)
	d := e.analyzing()
	if err := e.ai(d, "favor_seller", 0.99); err != nil {
		t.Fatal(err)
	}
	if c := e.get(d.caseNo); c.Status != entity.StatusAnalyzing {
		t.Fatalf("AI moved the case: %s", c.Status)
	}
	_ = e.integrity(d, intactFacts)
	if err := e.ai(d, "favor_buyer", 1.0); err != nil {
		t.Fatal(err)
	}
	c := e.get(d.caseNo)
	if c.Status != entity.StatusInReview || e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1`, c.ID) != 0 {
		t.Fatalf("AI decided: %s", c.Status)
	}
	det, _ := e.cases.Detail(context.Background(), staff(true), d.caseNo)
	if len(det.Analyses) != 3 || det.Analyses[0].Confidence == nil || *det.Analyses[0].Confidence != 0.99 {
		t.Fatalf("staff must see the analyses: %+v", det.Analyses)
	}
	if det, _ := e.cases.Detail(context.Background(), d.buyer, d.caseNo); det.Analyses != nil {
		t.Fatal("analyses are staff-only")
	}
	for name, bad := range map[string][]byte{
		"confidence>1": mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": c.ID, "model_version": "m", "recommendation": "favor_buyer", "confidence": 1.5}),
		"rec":          mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": c.ID, "model_version": "m", "recommendation": "auto_refund"}),
		"no model":     mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": c.ID, "recommendation": "favor_buyer"}),
		"no case":      mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": uuid.New(), "model_version": "m", "recommendation": "favor_buyer"}),
	} {
		if err := e.cases.ApplyAIAnalysis(context.Background(), bad); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// spec test 28: the AI–human agreement metric over 20 simulated cases.
func TestMetrics_AIAgreement_TwentyCases(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	admin := staff(false)
	if _, err := e.cases.Metrics(ctx, staff(true)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator metrics: %v", err)
	}
	before, err := e.cases.Metrics(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	// 20 cases: AI favours the buyer on all; 13 humans agree, 5 disagree,
	// 2 cases have an 'insufficient' AI (not comparable).
	for i := 0; i < 20; i++ {
		d := e.analyzing()
		rec := "favor_buyer"
		if i >= 18 {
			rec = "insufficient"
		}
		_ = e.ai(d, rec, 0.5+float64(i)/100)
		_ = e.integrity(d, intactFacts)
		mod := staff(true)
		_, _ = e.cases.Claim(ctx, mod, d.caseNo)
		outcome := "favor_buyer"
		if i >= 13 && i < 18 {
			outcome = "favor_seller"
		}
		if _, err := e.cases.Decide(ctx, mod, d.caseNo, outcome, reason60); err != nil {
			t.Fatalf("case %d: %v", i, err)
		}
	}
	after, _ := e.cases.Metrics(ctx, admin)
	if got := after.AIComparable - before.AIComparable; got != 18 {
		t.Fatalf("comparable: %d, want 18", got)
	}
	if got := after.AIAgreed - before.AIAgreed; got != 13 {
		t.Fatalf("agreed: %d, want 13", got)
	}
	if after.DecisionsByVia["moderator"]-before.DecisionsByVia["moderator"] != 20 {
		t.Fatalf("by via: %+v", after.DecisionsByVia)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE ai_analysis_id IS NOT NULL AND ai_agreed IS NULL
		AND created_at > now() - interval '1 minute'`) < 2 {
		t.Fatal("an 'insufficient' AI must be linked but not counted")
	}
}
