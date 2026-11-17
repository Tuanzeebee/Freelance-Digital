package usecase

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

var reason120 = strings.Repeat("The decision ignored the build log I attached after the ruling. ", 2)

// newEvidence is a text item v adds now (clean at once).
func (e *env) newEvidence(v Viewer, caseNo string) uuid.UUID {
	e.t.Helper()
	up, err := e.evidence.Submit(context.Background(), v, caseNo, EvidenceRequest{Kind: "text", Text: "Build log: " + uuid.NewString()})
	if err != nil {
		e.t.Fatal(err)
	}
	return up.Evidence.ID
}

// spec test 24 + 25 (order dispute): only the loser, once, with new evidence;
// an admin who did not rule reviews it; the new ruling is FINAL and money
// moves on it, exactly once.
func TestAppeal_Dispute_GuardsThenOverturnFinal(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d, mod := e.decided("favor_buyer")
	buyerEv := e.newEvidence(d.buyer, d.caseNo)
	sellerEv := e.newEvidence(d.seller, d.caseNo)

	for name, tc := range map[string]struct {
		v    Viewer
		in   AppealRequest
		want error
	}{
		"no evidence (24)":        {d.seller, AppealRequest{Reason: reason120}, ErrValidation},
		"short reason":            {d.seller, AppealRequest{Reason: "unfair", EvidenceIDs: []uuid.UUID{sellerEv}}, ErrValidation},
		"someone else's evidence": {d.seller, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{buyerEv}}, ErrValidation},
		"unknown evidence":        {d.seller, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{uuid.New()}}, ErrValidation},
		"the winner":              {d.buyer, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{buyerEv}}, ErrForbidden},
		"staff":                   {mod, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{sellerEv}}, ErrForbidden},
		"stranger":                {Viewer{AccountID: uuid.New()}, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{sellerEv}}, ErrNotFound},
	} {
		if _, err := e.cases.Appeal(ctx, tc.v, d.caseNo, tc.in); !errors.Is(err, tc.want) {
			t.Errorf("%s: %v, want %v", name, err, tc.want)
		}
	}
	c, err := e.cases.Appeal(ctx, d.seller, d.caseNo, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{sellerEv, sellerEv}})
	if err != nil || c.Status != entity.StatusAppealed || len(e.outbox(d.caseNo, TopicDisputeAppealed)) != 1 {
		t.Fatalf("appeal: %+v %v", c, err)
	}
	if _, err := e.cases.Appeal(ctx, d.seller, d.caseNo, AppealRequest{Reason: reason120,
		EvidenceIDs: []uuid.UUID{sellerEv}}); !errors.Is(err, ErrAlreadyAppealed) {
		t.Fatalf("second appeal by the same party (24): %v", err)
	}
	if _, err := e.cases.AcceptDecision(ctx, d.buyer, d.caseNo); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("accepting an appealed decision: %v", err)
	}
	e.cases.now = at(8 * 24 * time.Hour)
	_, _ = e.cases.AdvanceDue(ctx)
	e.cases.now = time.Now
	if e.get(d.caseNo).Status != entity.StatusAppealed || len(e.outbox(d.caseNo, TopicDisputeResolved)) != 0 {
		t.Fatal("an appealed case never closes on the old window and moves no money")
	}

	// review: admins only, never the first decider (24), one at a time
	if _, err := e.cases.Claim(ctx, mod, d.caseNo); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator (and first decider) claiming the appeal: %v", err)
	}
	a, other := staff(false), staff(false)
	if c, err := e.cases.Claim(ctx, a, d.caseNo); err != nil || c.Status != entity.StatusInAppealReview {
		t.Fatalf("admin claims the appeal: %+v %v", c, err)
	}
	if _, err := e.cases.Claim(ctx, other, d.caseNo); !errors.Is(err, ErrClaimed) {
		t.Fatalf("second admin: %v", err)
	}
	if _, err := e.cases.Decide(ctx, other, d.caseNo, "favor_seller", reason60); !errors.Is(err, ErrNotClaimed) {
		t.Fatalf("deciding without the claim: %v", err)
	}
	if _, err := e.cases.DecideViolation(ctx, a, d.caseNo, outcomeRejectViolation, reason60, nil); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("violation outcome on a dispute appeal: %v", err)
	}
	c, err = e.cases.Decide(ctx, a, d.caseNo, "favor_seller", reason60)
	if err != nil || c.Status != entity.StatusFinal {
		t.Fatalf("appeal decided: %+v %v", c, err)
	}
	ev := e.outbox(d.caseNo, TopicDisputeResolved)
	if len(ev) != 1 || ev[0]["outcome"] != "favor_seller" || ev[0]["decided_via"] != "admin" {
		t.Fatalf("spec 25: dispute.resolved follows the new decision, once: %v", ev)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND stage = 'appeal' AND decided_by = $2
		AND outcome = 'favor_seller'`, c.ID, a.AccountID) != 1 ||
		e.count(`SELECT count(*) FROM dispute.appeals WHERE case_id = $1 AND party = 'seller' AND reviewer_id = $2`, c.ID, a.AccountID) != 1 {
		t.Fatal("appeal decision and reviewer recorded")
	}
	if _, err := e.cases.Decide(ctx, a, d.caseNo, "favor_buyer", reason60); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("FINAL is final: %v", err)
	}
	e.chainIntact(d.caseNo)
}

// The admin reviewing an appeal reads its reason and new evidence in the case;
// the parties read it too, but only staff learn who filed and who reviews.
func TestDetail_AppealedCase_ShowsAppealToPartiesAndStaff(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d, mod := e.decided("favor_buyer")
	if det, err := e.cases.Detail(ctx, d.seller, d.caseNo); err != nil || len(det.Appeals) != 0 {
		t.Fatalf("no appeal yet: %+v %v", det, err)
	}
	ev := e.newEvidence(d.seller, d.caseNo)
	if _, err := e.cases.Appeal(ctx, d.seller, d.caseNo, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{ev}}); err != nil {
		t.Fatal(err)
	}
	for name, v := range map[string]Viewer{"seller": d.seller, "buyer": d.buyer, "moderator": mod, "admin": staff(false)} {
		det, err := e.cases.Detail(ctx, v, d.caseNo)
		if err != nil || len(det.Appeals) != 1 {
			t.Fatalf("%s: %+v %v", name, det, err)
		}
		a := det.Appeals[0]
		if a.Party != "seller" || a.Reason != strings.TrimSpace(reason120) || len(a.NewEvidenceIDs) != 1 || a.NewEvidenceIDs[0] != ev ||
			a.AppellantID != d.seller.AccountID || a.ReviewerID != nil {
			t.Fatalf("%s: %+v", name, a)
		}
	}
}

// enforcedWithChild is an enforced violation plus one order escrow turned
// into an R7 system dispute.
func (e *env) enforcedWithChild() (no, child string, seller Viewer, mod Viewer, a1, a2 Viewer) {
	e.t.Helper()
	ctx := context.Background()
	asset, seller := e.listedAsset()
	no = e.confirmed(asset, "malware")
	a1, a2 = e.enforced(no)
	order := uuid.New()
	if err := e.cases.OpenFromEscrow(ctx, systemDisputed(uuid.NewString(), order, uuid.New(), seller.AccountID, asset,
		e.get(no).ID)); err != nil {
		e.t.Fatal(err)
	}
	cs, err := e.cases.Mine(ctx, seller, &order)
	if err != nil || len(cs) != 1 || cs[0].Status != entity.StatusAppealWindow {
		e.t.Fatalf("R7 child: %v %+v", err, cs)
	}
	var m string
	_ = e.pool.QueryRow(ctx, `SELECT decided_by::text FROM dispute.decisions WHERE case_id = $1 AND decided_via = 'moderator'`,
		e.get(no).ID).Scan(&m)
	return no, cs[0].CaseNo, seller, Viewer{AccountID: uuid.MustParse(m), Moderator: true}, a1, a2
}

// spec test 25 (violation): appeal won → strike revoked, enforcement undone
// (violation.restored), the R7 orders return to their claim window; nothing
// irreversible ran meanwhile.
func TestAppeal_Violation_OverturnRestores(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	no, child, seller, mod, a1, a2 := e.enforcedWithChild()
	ev := e.newEvidence(seller, no)
	if _, err := e.cases.Appeal(ctx, seller, no, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{ev}}); err != nil {
		t.Fatal(err)
	}
	// the R7 child's window runs out, but it waits for its parent
	e.cases.now = at(8 * 24 * time.Hour)
	for range 3 {
		_, _ = e.cases.AdvanceDue(ctx)
	}
	e.cases.now = time.Now
	if e.get(child).Status != entity.StatusAppealWindow || len(e.outbox(child, TopicDisputeResolved)) != 0 ||
		len(e.outbox(no, TopicViolationClosed)) != 0 || len(e.outbox(no, TopicSuspendRequested)) != 0 {
		t.Fatal("nothing irreversible while the violation is under appeal")
	}
	for _, v := range []Viewer{mod, a1, a2} {
		if _, err := e.cases.Claim(ctx, v, no); !errors.Is(err, ErrForbidden) {
			t.Fatalf("first-instance staff %v claiming the appeal (24): %v", v.AccountID, err)
		}
	}
	a3 := staff(false)
	if _, err := e.cases.Claim(ctx, a3, no); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.DecideViolation(ctx, a3, no, outcomeRejectViolation, reason60, []uuid.UUID{uuid.New()}); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad faith on an appeal: %v", err)
	}
	c, err := e.cases.DecideViolation(ctx, a3, no, outcomeRejectViolation, reason60, nil)
	if err != nil || c.Status != entity.StatusFinal {
		t.Fatalf("overturn: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.strikes WHERE case_id = $1 AND account_id = $2 AND revoked_at IS NOT NULL`,
		c.ID, seller.AccountID) != 1 {
		t.Fatal("spec 25: the seller's strike is revoked")
	}
	rs := e.outbox(no, TopicViolationRestored)
	if len(rs) != 1 || rs[0]["seller_tier"] != float64(0) || rs[0]["asset_id"] != c.AssetID.String() {
		t.Fatalf("violation.restored with the recomputed tier: %v", rs)
	}
	if k := e.get(child); k.Status != entity.StatusWithdrawn || len(e.outbox(child, TopicDisputeWithdrawn)) != 1 ||
		len(e.outbox(child, TopicDisputeResolved)) != 0 {
		t.Fatalf("the R7 order goes back to its claim window, no money: %s", k.Status)
	}
	if len(e.outbox(no, TopicViolationClosed)) != 0 || len(e.outbox(no, TopicSuspendRequested)) != 0 {
		t.Fatal("an overturned enforcement never claws back or suspends")
	}
	e.chainIntact(no)
	e.chainIntact(child)
}

// Upheld on appeal: the deferred consequences run, then the R7 child closes.
func TestAppeal_Violation_UpheldRunsDeferredConsequences(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	no, child, seller, _, _, _ := e.enforcedWithChild()
	if _, err := e.cases.Appeal(ctx, seller, no, AppealRequest{Reason: reason120,
		EvidenceIDs: []uuid.UUID{e.newEvidence(seller, no)}}); err != nil {
		t.Fatal(err)
	}
	a3 := staff(false)
	_, _ = e.cases.Claim(ctx, a3, no)
	if _, err := e.cases.DecideViolation(ctx, a3, no, outcomeConfirmViolation, reason60, nil); err != nil {
		t.Fatal(err)
	}
	if e.get(no).Status != entity.StatusFinal || len(e.outbox(no, TopicViolationClosed)) != 1 ||
		len(e.outbox(no, TopicViolationRestored)) != 0 ||
		e.count(`SELECT count(*) FROM dispute.strikes WHERE case_id = $1 AND revoked_at IS NULL`, e.get(no).ID) != 1 {
		t.Fatal("upheld: violation.closed, strike stands")
	}
	e.advanceUntil(child, 8*24*time.Hour, entity.StatusClosed)
	if ev := e.outbox(child, TopicDisputeResolved); len(ev) != 1 || ev[0]["outcome"] != "favor_buyer" {
		t.Fatalf("the R7 child closes once its parent is final: %v", ev)
	}
}

// The window of a violation nobody appealed closes as before (Phase 6), and
// only then may its R7 children close.
func TestAppeal_ChildWaitsForUnappealedParentWindow(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	no, child, _, _, _, _ := e.enforcedWithChild()
	c := e.get(child)
	past := time.Now().Add(-time.Minute)
	c.SLADueAt = &past // the child's window ended before its parent's
	if err := e.store.InTx(ctx, func(tx *repository.Tx) error { return tx.SaveCase(ctx, c) }); err != nil {
		t.Fatal(err)
	}
	_, _ = e.cases.AdvanceDue(ctx)
	if e.get(child).Status != entity.StatusAppealWindow {
		t.Fatal("the child waits while its parent can still be appealed")
	}
	e.advanceUntil(no, 8*24*time.Hour, entity.StatusClosed)
	e.advanceUntil(child, 9*24*time.Hour, entity.StatusClosed) // rechecked a minute after each wait
}

// The buyer appeals a favor_seller ruling; an idle reviewer's claim lapses
// and another admin takes over; upheld → FINAL, money as first decided.
func TestAppeal_BuyerAppeal_ClaimLapses_Upheld(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d, _ := e.decided("favor_seller")
	ev := e.newEvidence(d.buyer, d.caseNo)
	if _, err := e.cases.Appeal(ctx, d.seller, d.caseNo, AppealRequest{Reason: reason120,
		EvidenceIDs: []uuid.UUID{e.newEvidence(d.seller, d.caseNo)}}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("the winning seller: %v", err)
	}
	if _, err := e.cases.Appeal(ctx, d.buyer, d.caseNo, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{ev}}); err != nil {
		t.Fatal(err)
	}
	a, b := staff(false), staff(false)
	if _, err := e.cases.Claim(ctx, a, d.caseNo); err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE dispute.cases SET assigned_at = now() - interval '3 hours' WHERE case_no = $1`, d.caseNo); err != nil {
		t.Fatal(err)
	}
	if c, err := e.cases.Claim(ctx, b, d.caseNo); err != nil || c.Status != entity.StatusInAppealReview || *c.AssignedTo != b.AccountID {
		t.Fatalf("lapsed claim taken over: %+v %v", c, err)
	}
	if _, err := e.cases.Decide(ctx, a, d.caseNo, "favor_buyer", reason60); !errors.Is(err, ErrNotClaimed) {
		t.Fatalf("the lapsed reviewer: %v", err)
	}
	if c, err := e.cases.Decide(ctx, b, d.caseNo, "favor_seller", reason60); err != nil || c.Status != entity.StatusFinal {
		t.Fatalf("upheld: %+v %v", c, err)
	}
	if ev := e.outbox(d.caseNo, TopicDisputeResolved); len(ev) != 1 || ev[0]["outcome"] != "favor_seller" {
		t.Fatalf("resolved as first decided: %v", ev)
	}
	if loser("split") != "" || loser(outcomeRejectViolation) != "" {
		t.Fatal("rulings with no loser cannot be appealed")
	}
}
