package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

var reason60 = "The buyer's build log shows the promised src/ folder is absent from the archive."

func at(d time.Duration) func() time.Time { return func() time.Time { return time.Now().Add(d) } }

// advanceUntil runs the deadline job at a shifted clock until the case
// reaches want (the DB is shared, so other cases may be due too).
func (e *env) advanceUntil(caseNo string, shift time.Duration, want entity.Status) {
	e.t.Helper()
	prev := e.cases.now
	e.cases.now = at(shift)
	defer func() { e.cases.now = prev }()
	for i := 0; i < 50 && e.get(caseNo).Status != want; i++ {
		if _, err := e.cases.AdvanceDue(context.Background()); err != nil {
			e.t.Fatal(err)
		}
	}
	if got := e.get(caseNo).Status; got != want {
		e.t.Fatalf("%s: status %s, want %s", caseNo, got, want)
	}
}

// review opens a contested case and lets analysis time out into IN_REVIEW.
func (e *env) review(currency, amount string) dispute {
	e.t.Helper()
	d := e.openWith(currency, amount)
	if _, err := e.cases.SellerRespond(context.Background(), d.seller, d.caseNo,
		SellerResponse{Action: ActionContest, Message: "It builds with Node 20 as documented"}); err != nil {
		e.t.Fatal(err)
	}
	e.advanceUntil(d.caseNo, 31*time.Minute, entity.StatusInReview)
	return d
}

func staff(mod bool) Viewer { return Viewer{AccountID: uuid.New(), Moderator: mod, Admin: !mod} }

// spec §4.1: analysis never blocks the queue — 30' without results → IN_REVIEW.
func TestAdvanceDue_AnalysisTimeout_QueuesForReview(t *testing.T) {
	e := newEnv(t)
	d := e.open()
	_, _ = e.cases.SellerRespond(context.Background(), d.seller, d.caseNo, SellerResponse{Action: ActionContest, Message: "no"})
	e.cases.now = at(29 * time.Minute)
	_, _ = e.cases.AdvanceDue(context.Background())
	if e.get(d.caseNo).Status != entity.StatusAnalyzing {
		t.Fatal("queued before the analysis deadline")
	}
	e.advanceUntil(d.caseNo, 31*time.Minute, entity.StatusInReview)
	c := e.get(d.caseNo)
	if c.SLADueAt == nil || c.SLADueAt.Sub(time.Now()) < 47*time.Hour {
		t.Fatalf("review SLA not set: %v", c.SLADueAt)
	}
	e.chainIntact(d.caseNo)
}

// spec test 10: staff who are a party can neither see the case in the queue nor claim it.
func TestClaim_StaffWhoIsParty_Forbidden(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.review("VND", "150000")
	modBuyer := Viewer{AccountID: d.buyer.AccountID, Moderator: true}
	if _, err := e.cases.Claim(ctx, modBuyer, d.caseNo); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator who is the buyer: %v", err)
	}
	q, err := e.cases.Queue(ctx, modBuyer, "", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range q {
		if c.CaseNo == d.caseNo {
			t.Fatal("a party must not see their own case in the staff queue")
		}
	}
	if _, err := e.cases.Queue(ctx, d.seller, "", ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("non-staff queue: %v", err)
	}
	if _, err := e.cases.Queue(ctx, staff(true), "CLOSED", ""); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad status filter: %v", err)
	}
	found := false
	q, _ = e.cases.Queue(ctx, staff(true), "", string(entity.KindOrderDispute))
	for _, c := range q {
		found = found || c.CaseNo == d.caseNo
	}
	if !found {
		t.Fatal("other staff must see the case")
	}
}

// Claim lock: one holder at a time; an idle claim lapses after ClaimTTL.
func TestClaim_LockAndLapse(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.review("VND", "150000")
	mod1, mod2 := staff(true), staff(true)
	if _, err := e.cases.Decide(ctx, mod1, d.caseNo, "favor_buyer", reason60); !errors.Is(err, ErrNotClaimed) {
		t.Fatalf("decide without claim: %v", err)
	}
	if c, err := e.cases.Claim(ctx, mod1, d.caseNo); err != nil || *c.AssignedTo != mod1.AccountID {
		t.Fatalf("claim: %+v %v", c, err)
	}
	if _, err := e.cases.Claim(ctx, mod2, d.caseNo); !errors.Is(err, ErrClaimed) {
		t.Fatalf("second claim: %v", err)
	}
	e.cases.now = at(2*time.Hour + time.Minute)
	if _, err := e.cases.Claim(ctx, mod2, d.caseNo); err != nil {
		t.Fatalf("claim after the lock lapsed: %v", err)
	}
	e.cases.now = time.Now
	if _, err := e.cases.Decide(ctx, mod1, d.caseNo, "favor_buyer", reason60); !errors.Is(err, ErrNotClaimed) {
		t.Fatalf("former holder deciding: %v", err)
	}
}

// spec test 12: every ruling carries a real rationale.
func TestDecide_RationaleAndOutcomeValidated(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.review("VND", "150000")
	mod := staff(true)
	_, _ = e.cases.Claim(ctx, mod, d.caseNo)
	for _, tc := range []struct{ outcome, rationale string }{
		{"favor_buyer", ""}, {"favor_buyer", "too short"}, {"split", reason60}, {"confirm_violation", reason60},
	} {
		if _, err := e.cases.Decide(ctx, mod, d.caseNo, tc.outcome, tc.rationale); !errors.Is(err, ErrValidation) {
			t.Errorf("%q/%q: %v", tc.outcome, tc.rationale, err)
		}
	}
	if _, err := e.cases.Decide(ctx, d.seller, d.caseNo, "favor_seller", reason60); !errors.Is(err, ErrForbidden) {
		t.Fatalf("party deciding: %v", err)
	}
}

// spec test 11: above the moderator limit an admin decides and a second admin approves (D9).
func TestDecide_AboveLimit_AdminWithFourEyes(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.review("VND", "3000000")
	mod, admin1, admin2 := staff(true), staff(false), staff(false)
	_, _ = e.cases.Claim(ctx, mod, d.caseNo)
	if _, err := e.cases.Decide(ctx, mod, d.caseNo, "favor_buyer", reason60); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator above the limit: %v", err)
	}
	e.cases.now = at(3 * time.Hour) // the moderator's claim lapsed
	if _, err := e.cases.Claim(ctx, admin1, d.caseNo); err != nil {
		t.Fatal(err)
	}
	e.cases.now = time.Now
	c, err := e.cases.Decide(ctx, admin1, d.caseNo, "favor_buyer", reason60)
	if err != nil || c.Status != entity.StatusAwaitingApproval || c.ProposedBy == nil || *c.ProposedBy != admin1.AccountID {
		t.Fatalf("admin proposal: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1`, c.ID) != 0 ||
		len(e.outbox(d.caseNo, TopicDisputeDecided)) != 0 {
		t.Fatal("a proposal is not a decision yet")
	}
	if _, err := e.cases.Approve(ctx, admin1, d.caseNo, true, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("self-approval: %v", err)
	}
	if _, err := e.cases.Approve(ctx, mod, d.caseNo, true, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator approving: %v", err)
	}
	if _, err := e.cases.Approve(ctx, admin2, d.caseNo, false, "short"); !errors.Is(err, ErrValidation) {
		t.Fatalf("rejection without a note: %v", err)
	}
	if c, err = e.cases.Approve(ctx, admin2, d.caseNo, false, "Check the Node version claim first"); err != nil ||
		c.Status != entity.StatusInReview || c.AssignedTo != nil || c.ProposedOutcome != "" {
		t.Fatalf("rejection: %+v %v", c, err)
	}
	det, _ := e.cases.Detail(ctx, d.buyer, d.caseNo)
	for _, ev := range det.Evidence {
		if ev.Visibility == "staff_only" {
			t.Fatal("the internal review note leaked to a party")
		}
	}
	_, _ = e.cases.Claim(ctx, admin1, d.caseNo)
	_, _ = e.cases.Decide(ctx, admin1, d.caseNo, "favor_buyer", reason60)
	if c, err = e.cases.Approve(ctx, admin2, d.caseNo, true, ""); err != nil || c.Status != entity.StatusAppealWindow {
		t.Fatalf("approval: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND decided_by = $2 AND second_approver = $3
		AND decided_via = 'admin' AND outcome = 'favor_buyer'`, c.ID, admin1.AccountID, admin2.AccountID) != 1 {
		t.Fatal("decision must carry both names")
	}
	if ev := e.outbox(d.caseNo, TopicDisputeDecided); len(ev) != 1 || ev[0]["outcome"] != "favor_buyer" {
		t.Fatalf("dispute.decided: %+v", ev)
	}
	e.chainIntact(d.caseNo)

	// AVAX: no FX snapshot, so always admin + four-eyes (ADR-006)
	w := e.review("AVAX_WEI", "1000")
	_, _ = e.cases.Claim(ctx, mod, w.caseNo)
	if _, err := e.cases.Decide(ctx, mod, w.caseNo, "favor_seller", reason60); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator on an AVAX case: %v", err)
	}
}

// decided is a small case a moderator ruled on: APPEAL_WINDOW.
func (e *env) decided(outcome string) (dispute, Viewer) {
	e.t.Helper()
	d := e.review("VND", "150000")
	mod := staff(true)
	_, _ = e.cases.Claim(context.Background(), mod, d.caseNo)
	if c, err := e.cases.Decide(context.Background(), mod, d.caseNo, outcome, reason60); err != nil || c.Status != entity.StatusAppealWindow {
		e.t.Fatalf("decide: %+v %v", c, err)
	}
	return d, mod
}

// spec tests 13 + 14: money moves only when the window closes, exactly once.
func TestAppealWindow_ClosesOncePublishesResolved(t *testing.T) {
	e := newEnv(t)
	d, _ := e.decided("favor_buyer")
	if len(e.outbox(d.caseNo, TopicDisputeDecided)) != 1 || len(e.outbox(d.caseNo, TopicDisputeResolved)) != 0 {
		t.Fatal("a ruling in its appeal window must not move money (D6)")
	}
	det, _ := e.cases.Detail(context.Background(), d.seller, d.caseNo)
	if len(det.Decisions) != 1 || det.Decisions[0].Rationale != reason60 {
		t.Fatalf("parties must read the rationale: %+v", det.Decisions)
	}
	e.cases.now = at(6 * 24 * time.Hour)
	_, _ = e.cases.AdvanceDue(context.Background())
	if e.get(d.caseNo).Status != entity.StatusAppealWindow {
		t.Fatal("closed before the window ended")
	}
	e.advanceUntil(d.caseNo, 7*24*time.Hour+time.Minute, entity.StatusClosed)
	e.advanceUntil(d.caseNo, 8*24*time.Hour, entity.StatusClosed) // a second round changes nothing
	ev := e.outbox(d.caseNo, TopicDisputeResolved)
	if len(ev) != 1 || ev[0]["outcome"] != "favor_buyer" || ev[0]["decided_via"] != "moderator" ||
		ev[0]["order_id"] != d.orderID.String() {
		t.Fatalf("dispute.resolved: %+v", ev)
	}
	e.chainIntact(d.caseNo)
}

// D6: both parties accepting closes the case without waiting for the window.
func TestAcceptDecision_BothParties_ClosesEarly(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d, mod := e.decided("favor_seller")
	if _, err := e.cases.AcceptDecision(ctx, mod, d.caseNo); !errors.Is(err, ErrForbidden) {
		t.Fatalf("staff accepting: %v", err)
	}
	c, err := e.cases.AcceptDecision(ctx, d.buyer, d.caseNo)
	if err != nil || c.Status != entity.StatusAppealWindow || c.BuyerAcceptedAt == nil {
		t.Fatalf("buyer accepts: %+v %v", c, err)
	}
	if _, err := e.cases.AcceptDecision(ctx, d.buyer, d.caseNo); err != nil {
		t.Fatalf("accepting twice is a no-op: %v", err)
	}
	if c, err = e.cases.AcceptDecision(ctx, d.seller, d.caseNo); err != nil || c.Status != entity.StatusClosed {
		t.Fatalf("seller accepts: %+v %v", c, err)
	}
	if ev := e.outbox(d.caseNo, TopicDisputeResolved); len(ev) != 1 || ev[0]["outcome"] != "favor_seller" {
		t.Fatalf("dispute.resolved: %+v", ev)
	}
	if _, err := e.cases.AcceptDecision(ctx, d.seller, d.caseNo); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("accept after close: %v", err)
	}
	e.chainIntact(d.caseNo)
}

// Staff evidence links: 60s, bound to the staff member, audited on use.
func TestStaffLink_SixtySecondsAudited(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	data := []byte("screenshot-ish bytes " + uuid.NewString())
	sum := sha256.Sum256(data)
	up, err := e.evidence.Submit(ctx, d.buyer, d.caseNo, EvidenceRequest{Kind: "file", Filename: "log.txt",
		Size: int64(len(data)), SHA256: hex.EncodeToString(sum[:])})
	if err != nil {
		t.Fatal(err)
	}
	_ = e.blob.Put(ctx, "stg", up.Evidence.StorageKey, data)
	if _, err := e.evidence.Complete(ctx, d.buyer, d.caseNo, up.Evidence.ID); err != nil {
		t.Fatal(err)
	}
	id := up.Evidence.ID
	if _, _, err := e.evidence.StaffLink(ctx, d.seller, d.caseNo, id); !errors.Is(err, ErrForbidden) {
		t.Fatalf("party asking for a staff link: %v", err)
	}
	mod := staff(true)
	token, exp, err := e.evidence.StaffLink(ctx, mod, d.caseNo, id)
	if err != nil || time.Until(exp) > time.Minute+time.Second {
		t.Fatalf("link: %v %v", exp, err)
	}
	if _, got, err := e.evidence.Redeem(ctx, token); err != nil || string(got) != string(data) {
		t.Fatalf("redeem: %v", err)
	}
	if e.count(`SELECT count(*) FROM dispute.evidence_access WHERE evidence_id = $1 AND account_id = $2 AND role = 'moderator'`,
		id, mod.AccountID) != 1 {
		t.Fatal("link use not audited to the staff member")
	}
	for name, bad := range map[string]string{
		"tampered": strings.Replace(token, token[5:6], map[bool]string{true: "A", false: "B"}[token[5:6] != "A"], 1),
		"garbage":  "abc", "no-mac": strings.Split(token, ".")[0],
	} {
		if _, _, err := e.evidence.Redeem(ctx, bad); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s token: %v", name, err)
		}
	}
	e.evidence.now = at(61 * time.Second)
	if _, _, err := e.evidence.Redeem(ctx, token); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expired link: %v", err)
	}
}
