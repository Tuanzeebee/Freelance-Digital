package usecase

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// openFor opens an order dispute for a given buyer (a fresh seller and order each time).
func (e *env) openFor(buyer Viewer) dispute {
	e.t.Helper()
	d := dispute{orderID: uuid.New(), buyer: buyer, seller: Viewer{AccountID: uuid.New()}}
	if err := e.cases.OpenFromEscrow(context.Background(), disputedPayload(uuid.NewString(), d.orderID,
		buyer.AccountID, d.seller.AccountID, "VND", "150000", "not_working")); err != nil {
		e.t.Fatalf("open: %v", err)
	}
	cs, err := e.cases.Mine(context.Background(), buyer, &d.orderID)
	if err != nil || len(cs) != 1 {
		e.t.Fatalf("case for order: %v %d", err, len(cs))
	}
	d.caseNo = cs[0].CaseNo
	return d
}

// B4.2: the staff member deciding a case sees the buyer's other order disputes, each counted once
// by the decision in force; the parties never see it.
func TestDetail_Staff_SeesBuyerHistory_PartiesDoNot(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	buyer := Viewer{AccountID: uuid.New()}

	upheld := e.openFor(buyer) // the seller refunds
	if _, err := e.cases.SellerRespond(ctx, upheld.seller, upheld.caseNo, SellerResponse{Action: ActionAcceptRefund}); err != nil {
		t.Fatal(err)
	}

	rejected := e.openFor(buyer) // a moderator rules for the seller, both accept
	if _, err := e.cases.SellerRespond(ctx, rejected.seller, rejected.caseNo,
		SellerResponse{Action: ActionContest, Message: "It builds with Node 20 as documented"}); err != nil {
		t.Fatal(err)
	}
	e.advanceUntil(rejected.caseNo, 31*time.Minute, entity.StatusInReview)
	mod := staff(true)
	if _, err := e.cases.Claim(ctx, mod, rejected.caseNo); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.Decide(ctx, mod, rejected.caseNo, "favor_seller", reason60); err != nil {
		t.Fatal(err)
	}
	for _, v := range []Viewer{rejected.buyer, rejected.seller} {
		if _, err := e.cases.AcceptDecision(ctx, v, rejected.caseNo); err != nil {
			t.Fatal(err)
		}
	}

	fixed := e.openFor(buyer) // the buyer accepts a fix: the seller's by agreement, not a rejection
	due := time.Now().Add(48 * time.Hour)
	if _, err := e.cases.SellerRespond(ctx, fixed.seller, fixed.caseNo,
		SellerResponse{Action: ActionOffer, Message: "I will send the missing src/ folder", FixDueAt: &due}); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.RespondOffer(ctx, fixed.buyer, fixed.caseNo, true, "ok"); err != nil {
		t.Fatal(err)
	}

	withdrawn := e.openFor(buyer)
	if _, err := e.cases.Withdraw(ctx, buyer, withdrawn.caseNo); err != nil {
		t.Fatal(err)
	}

	running := e.openFor(buyer) // still waiting for the seller

	old := e.openFor(buyer) // outside the window (the strike lifetime)
	if _, err := e.pool.Exec(ctx, `UPDATE dispute.cases SET created_at = now() - interval '400 days' WHERE case_no = $1`, old.caseNo); err != nil {
		t.Fatal(err)
	}

	e.openWith("VND", "150000") // another buyer's dispute never counts

	// strikes: one active, one expired, one revoked; only the first counts
	now := time.Now()
	for _, s := range []struct {
		caseNo  string
		expires time.Time
		revoked any
	}{
		{rejected.caseNo, now.Add(30 * 24 * time.Hour), nil},
		{withdrawn.caseNo, now.Add(-time.Hour), nil},
		{running.caseNo, now.Add(30 * 24 * time.Hour), now},
	} {
		if _, err := e.pool.Exec(ctx, `INSERT INTO dispute.strikes (id, account_id, subject, case_id, severity, expires_at, revoked_at)
			VALUES ($1, $2, 'buyer_abusive_dispute', $3, 1, $4, $5)`, uuid.New(), buyer.AccountID, e.get(s.caseNo).ID, s.expires, s.revoked); err != nil {
			t.Fatal(err)
		}
	}

	current := e.openFor(buyer) // the case being decided is not part of its own history
	det, err := e.cases.Detail(ctx, staff(true), current.caseNo)
	if err != nil {
		t.Fatal(err)
	}
	h := det.BuyerHistory
	if h == nil {
		t.Fatal("staff must get the buyer history")
	}
	got := [6]int{h.Opened, h.Upheld, h.Rejected, h.Withdrawn, h.Open, h.AbusiveStrikes}
	// opened: upheld, rejected, fixed, withdrawn, running (old and current excluded)
	if want := [6]int{5, 1, 1, 1, 1, 1}; got != want {
		t.Fatalf("opened/upheld/rejected/withdrawn/open/strikes = %v, want %v", got, want)
	}
	if want := det.Now.Add(-365 * 24 * time.Hour); !h.Since.Equal(want) {
		t.Fatalf("since = %v, want %v (the strike lifetime)", h.Since, want)
	}

	for _, v := range []Viewer{current.buyer, current.seller} {
		det, err := e.cases.Detail(ctx, v, current.caseNo)
		if err != nil {
			t.Fatal(err)
		}
		if det.BuyerHistory != nil {
			t.Fatalf("%s sees the buyer history", det.Role)
		}
	}
}

// A first dispute reads as an empty history, not as missing data.
func TestDetail_Staff_FirstDispute_EmptyHistory(t *testing.T) {
	e := newEnv(t)
	d := e.open()
	det, err := e.cases.Detail(context.Background(), staff(false), d.caseNo)
	if err != nil {
		t.Fatal(err)
	}
	if h := det.BuyerHistory; h == nil || h.Opened != 0 || h.AbusiveStrikes != 0 {
		t.Fatalf("history = %+v, want zeros", h)
	}
}
