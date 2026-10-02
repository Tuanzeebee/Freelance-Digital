package usecase

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
)

// confirmed returns a report a moderator confirmed (CONFIRMED), for claim.
func (e *env) confirmed(asset uuid.UUID, claim string) string {
	e.t.Helper()
	ctx := context.Background()
	in := reportIn(asset, ptr(uuid.New()), "198.18.0."+uuid.NewString()[:2])
	in.ClaimType = claim
	rc, err := e.reports.Submit(ctx, in)
	if err != nil {
		e.t.Fatal(err)
	}
	e.checked(rc.CaseNo, intactFacts)
	mod := staff(true)
	if _, err := e.cases.Claim(ctx, mod, rc.CaseNo); err != nil {
		e.t.Fatal(err)
	}
	if _, err := e.cases.DecideViolation(ctx, mod, rc.CaseNo, outcomeConfirmViolation, reason60, nil); err != nil {
		e.t.Fatal(err)
	}
	return rc.CaseNo
}

// enforced runs propose + approve by two admins.
func (e *env) enforced(caseNo string) (Viewer, Viewer) {
	e.t.Helper()
	a1, a2 := staff(false), staff(false)
	if _, err := e.cases.ProposeEnforcement(context.Background(), a1, caseNo, reason60); err != nil {
		e.t.Fatal(err)
	}
	if _, err := e.cases.Approve(context.Background(), a2, caseNo, true, ""); err != nil {
		e.t.Fatal(err)
	}
	return a1, a2
}

// systemDisputed is escrow.disputed for an order escrow froze because the
// asset was removed (violation.enforced).
func systemDisputed(eventID string, order, buyer, seller, asset uuid.UUID, parent uuid.UUID) []byte {
	return mustJSON(map[string]any{"event_id": eventID, "order_id": order, "buyer_id": buyer, "seller_id": seller,
		"asset_id": asset, "currency": "VND", "amount": "250000", "category": "copyright",
		"reason": "Asset removed for a confirmed violation", "parent_case_id": parent})
}

// spec test 21 (dispute side): two admins enforce → ENFORCED → appeal window;
// the seller is struck; violation.enforced tells asset-service and escrow; an
// order escrow froze becomes a system dispute decided by R7 for the buyer.
func TestEnforce_FourEyes_StrikeEventsAndR7(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	no, asset := e.frozenCase()
	seller := e.get(no).SellerID
	e.checked(no, intactFacts)
	mod := staff(true)
	_, _ = e.cases.Claim(ctx, mod, no)
	if _, err := e.cases.DecideViolation(ctx, mod, no, outcomeConfirmViolation, reason60, nil); err != nil {
		t.Fatal(err)
	}
	a1, a2 := staff(false), staff(false)
	if _, err := e.cases.ProposeEnforcement(ctx, mod, no, reason60); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderators cannot enforce: %v", err)
	}
	if _, err := e.cases.ProposeEnforcement(ctx, a1, no, "too short"); !errors.Is(err, ErrValidation) {
		t.Fatalf("rationale: %v", err)
	}
	if _, err := e.cases.ProposeEnforcement(ctx, a1, no, reason60); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.ProposeEnforcement(ctx, a2, no, reason60); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("one proposal at a time: %v", err)
	}
	if _, err := e.cases.Approve(ctx, a1, no, true, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("self-approval: %v", err)
	}
	if c := e.get(no); c.Status != entity.StatusConfirmed || len(e.outbox(no, TopicViolationEnforced)) != 0 {
		t.Fatal("nothing happens before the second admin")
	}
	c, err := e.cases.Approve(ctx, a2, no, true, "")
	if err != nil || c.Status != entity.StatusAppealWindow || c.FrozenUntil != nil || c.ProposedBy != nil {
		t.Fatalf("approve: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND outcome = 'confirm_violation'
		AND decided_via = 'admin' AND decided_by = $2 AND second_approver = $3`, c.ID, a1.AccountID, a2.AccountID) != 1 {
		t.Fatal("enforcement decision carries both admins")
	}
	if e.count(`SELECT count(*) FROM dispute.case_events WHERE case_id = $1 AND action IN ('enforced','appeal_window_opened')`, c.ID) != 2 {
		t.Fatal("ENFORCED then APPEAL_WINDOW in the chain")
	}
	if e.count(`SELECT count(*) FROM dispute.strikes WHERE account_id = $1 AND subject = 'seller_violation' AND severity = 2`, seller) != 1 {
		t.Fatal("seller struck once (copyright = 2)")
	}
	if ev := e.outbox(no, TopicViolationEnforced); len(ev) != 1 || ev[0]["asset_id"] != asset.String() ||
		ev[0]["seller_id"] != seller.String() || ev[0]["reason"] != "copyright" {
		t.Fatalf("violation.enforced: %+v", ev)
	}
	if len(e.outbox(no, TopicViolationUnfrozen)) != 0 {
		t.Fatal("removal must not publish violation.unfrozen (it would relist)")
	}
	if ev := e.outbox(no, TopicSellerRiskRaised); len(ev) != 1 || ev[0]["seller_id"] != seller.String() || ev[0]["tier"] != float64(1) {
		t.Fatalf("seller.risk_tier_raised at 2 points: %+v", ev)
	}
	if len(e.outbox(no, TopicSuspendRequested)) != 0 {
		t.Fatal("2 < 5 points: no suspension")
	}
	e.chainIntact(no)

	// escrow froze an in-window order of the asset → system dispute, R7, appeal window.
	order, buyer, ev := uuid.New(), uuid.New(), uuid.NewString()
	if err := e.cases.OpenFromEscrow(ctx, systemDisputed(ev, order, buyer, seller, asset, c.ID)); err != nil {
		t.Fatal(err)
	}
	cs, _ := e.cases.Mine(ctx, Viewer{AccountID: buyer}, &order)
	if len(cs) != 1 || cs[0].Kind != entity.KindSystemDispute || cs[0].Status != entity.StatusAppealWindow ||
		*cs[0].ParentCaseID != c.ID || cs[0].OpenerID != nil {
		t.Fatalf("system dispute: %+v", cs)
	}
	sys := cs[0]
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND decided_via = 'deterministic_rule'
		AND rule_id = 'R7_ASSET_REMOVED_FOR_VIOLATION@v1' AND outcome = 'favor_buyer' AND decided_by IS NULL`, sys.ID) != 1 {
		t.Fatal("R7 decision")
	}
	if len(e.outbox(sys.CaseNo, TopicDisputeDecided)) != 1 || len(e.outbox(sys.CaseNo, TopicDisputeResolved)) != 0 {
		t.Fatal("money waits for the appeal window")
	}
	e.chainIntact(sys.CaseNo)

	// The violation's own window closes without any money event; only now
	// may escrow claw back (violation.closed).
	if len(e.outbox(no, TopicViolationClosed)) != 0 {
		t.Fatal("clawback waits for the appeal window")
	}
	e.advanceUntil(no, 7*24*time.Hour+time.Minute, entity.StatusClosed)
	if len(e.outbox(no, TopicDisputeResolved)) != 0 || len(e.outbox(no, TopicViolationClosed)) != 1 {
		t.Fatal("a report has no order: no dispute.resolved, one violation.closed")
	}
}

// spec test 22: re-running any step creates nothing twice.
func TestEnforce_Rerun_Idempotent(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, seller := e.listedAsset()
	no := e.confirmed(asset, "copyright")
	a1 := staff(false)
	if _, err := e.cases.ProposeEnforcement(ctx, a1, no, reason60); err != nil {
		t.Fatal(err)
	}
	// two second admins race: exactly one enforcement
	var wg sync.WaitGroup
	oks := make(chan bool, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := e.cases.Approve(ctx, staff(false), no, true, "")
			oks <- err == nil
		}()
	}
	wg.Wait()
	close(oks)
	n := 0
	for ok := range oks {
		if ok {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("%d enforcements", n)
	}
	if _, err := e.cases.Approve(ctx, staff(false), no, true, ""); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("approve again: %v", err)
	}
	if _, err := e.cases.ProposeEnforcement(ctx, staff(false), no, reason60); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("propose again: %v", err)
	}
	if e.count(`SELECT count(*) FROM dispute.strikes WHERE account_id = $1`, seller.AccountID) != 1 ||
		len(e.outbox(no, TopicViolationEnforced)) != 1 {
		t.Fatal("one strike, one violation.enforced")
	}
	id := e.get(no).ID
	order, buyer, ev := uuid.New(), uuid.New(), uuid.NewString()
	p := systemDisputed(ev, order, buyer, seller.AccountID, asset, id)
	if err := e.cases.OpenFromEscrow(ctx, p); err != nil {
		t.Fatal(err)
	}
	_ = e.cases.OpenFromEscrow(ctx, p) // redelivery
	if err := e.cases.OpenFromEscrow(ctx, systemDisputed(uuid.NewString(), order, buyer, seller.AccountID, asset, id)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("second event for the same open order: %v", err)
	}
	if e.count(`SELECT count(*) FROM dispute.cases WHERE order_id = $1`, order) != 1 {
		t.Fatal("one system dispute per order")
	}
	asset3, _ := e.listedAsset()
	pending := e.get(e.confirmed(asset3, "other")).ID
	for name, bad := range map[string][]byte{
		"unknown parent": systemDisputed(uuid.NewString(), uuid.New(), buyer, seller.AccountID, asset, uuid.New()),
		"other asset":    systemDisputed(uuid.NewString(), uuid.New(), buyer, seller.AccountID, uuid.New(), id),
		"not enforced":   systemDisputed(uuid.NewString(), uuid.New(), buyer, seller.AccountID, asset3, pending),
	} {
		if err := e.cases.OpenFromEscrow(ctx, bad); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// spec test 23: weighted strikes past the threshold suspend the seller
// (account.suspend_requested; user-service applies it, ADR-006 Q9).
func TestEnforce_StrikeThresholds_TierThenSuspend(t *testing.T) {
	e := newEnv(t)
	asset1, seller := e.listedAsset()
	no1 := e.confirmed(asset1, "malware")
	e.enforced(no1)
	e.advanceUntil(no1, 7*24*time.Hour+time.Minute, entity.StatusClosed)
	if len(e.outbox(no1, TopicSellerRiskRaised)) != 1 || len(e.outbox(no1, TopicSuspendRequested)) != 0 {
		t.Fatal("first malware (3 points): tier raised, not suspended")
	}
	asset2 := uuid.New()
	if err := e.cases.ApplyAssetListing(context.Background(), mustJSON(map[string]any{"asset_id": asset2,
		"seller_id": seller.AccountID})); err != nil {
		t.Fatal(err)
	}
	no2 := e.confirmed(asset2, "malware")
	e.enforced(no2)
	if len(e.outbox(no2, TopicSuspendRequested)) != 0 {
		t.Fatal("suspension waits for the appeal window")
	}
	e.advanceUntil(no2, 7*24*time.Hour+time.Minute, entity.StatusClosed)
	ev := e.outbox(no2, TopicSuspendRequested)
	if len(ev) != 1 || ev[0]["account_id"] != seller.AccountID.String() || ev[0]["case_no"] != no2 {
		t.Fatalf("6 points >= 5 at close: account.suspend_requested: %+v", ev)
	}
	if ev := e.outbox(no2, TopicSellerRiskRaised); len(ev) != 1 || ev[0]["strike_severity"] != float64(6) {
		t.Fatalf("tier event carries the weighted strikes: %+v", ev)
	}
}

// An admin may decline an enforcement (four-eyes reject) or overrule the
// moderator and reject a confirmed report; moderators cannot overrule.
func TestEnforce_DeclineAndOverrule(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	no := e.confirmed(asset, "trademark")
	a1, a2 := staff(false), staff(false)
	_, _ = e.cases.ProposeEnforcement(ctx, a1, no, reason60)
	c, err := e.cases.Approve(ctx, a2, no, false, "The trademark claim lacks a registration number.")
	if err != nil || c.Status != entity.StatusConfirmed || c.ProposedBy != nil {
		t.Fatalf("declined: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.evidence WHERE case_id = $1 AND visibility = 'staff_only'`, c.ID) != 1 {
		t.Fatal("staff-only note kept")
	}
	if _, err := e.cases.DecideViolation(ctx, staff(true), no, outcomeRejectViolation, reason60, nil); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator overruling a confirmation: %v", err)
	}
	if _, err := e.cases.DecideViolation(ctx, a1, no, outcomeConfirmViolation, reason60, nil); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("confirming twice: %v", err)
	}
	_, _ = e.cases.ProposeEnforcement(ctx, a1, no, reason60) // pending proposal dies with the rejection
	c, err = e.cases.DecideViolation(ctx, a2, no, outcomeRejectViolation, reason60, nil)
	if err != nil || c.Status != entity.StatusRejected || c.ProposedBy != nil {
		t.Fatalf("admin overrule: %+v %v", c, err)
	}
	if len(e.outbox(no, TopicViolationEnforced)) != 0 || len(e.outbox(no, TopicViolationRejected)) != 1 {
		t.Fatal("rejected, never enforced")
	}
}
