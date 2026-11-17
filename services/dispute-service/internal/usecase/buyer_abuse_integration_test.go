package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

const abuseRationale = "The buyer downloaded the bundle, used it, and disputed it as broken without any evidence."

// closedForSeller is an order dispute a moderator ruled for the seller, closed after both accepted.
func (e *env) closedForSeller() dispute {
	e.t.Helper()
	d, _ := e.decided("favor_seller")
	for _, v := range []Viewer{d.buyer, d.seller} {
		if _, err := e.cases.AcceptDecision(context.Background(), v, d.caseNo); err != nil {
			e.t.Fatal(err)
		}
	}
	if s := e.get(d.caseNo).Status; s != entity.StatusClosed {
		e.t.Fatalf("status %s, want CLOSED", s)
	}
	return d
}

func (e *env) abusiveStrikes(buyer uuid.UUID) int {
	return e.count(`SELECT count(*) FROM dispute.strikes WHERE account_id = $1 AND subject = 'buyer_abusive_dispute'
		AND revoked_at IS NULL AND expires_at > now()`, buyer)
}

// B4.3: an admin records a closed ruling for the seller as opened in bad faith, once; it goes into
// the hash chain and shows in the buyer's history; another admin can revoke it.
func TestBuyerAbuse_RecordOnceThenAnotherAdminRevokes(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.closedForSeller()
	admin, other := staff(false), staff(false)

	if _, err := e.cases.RecordBuyerAbuse(ctx, admin, d.caseNo, "too short"); !errors.Is(err, ErrValidation) {
		t.Fatalf("short rationale: %v", err)
	}
	c, err := e.cases.RecordBuyerAbuse(ctx, admin, d.caseNo, abuseRationale)
	if err != nil || c.Status != entity.StatusClosed {
		t.Fatalf("record: %+v %v (the case status must not change)", c, err)
	}
	if n := e.abusiveStrikes(d.buyer.AccountID); n != 1 {
		t.Fatalf("strikes = %d, want 1", n)
	}
	if _, err := e.cases.RecordBuyerAbuse(ctx, other, d.caseNo, abuseRationale); !errors.Is(err, ErrAlreadyRecorded) {
		t.Fatalf("second record: %v, want ErrAlreadyRecorded", err)
	}
	if n := e.count(`SELECT count(*) FROM dispute.case_events WHERE case_id = $1 AND action = 'buyer_abuse_recorded'`, e.get(d.caseNo).ID); n != 1 {
		t.Fatalf("recorded events = %d, want 1", n)
	}
	e.chainIntact(d.caseNo)

	// it shows in the history staff read on the buyer's next dispute
	next := e.openFor(d.buyer)
	det, err := e.cases.Detail(ctx, staff(true), next.caseNo)
	if err != nil || det.BuyerHistory == nil || det.BuyerHistory.AbusiveStrikes != 1 || det.BuyerHistory.Rejected != 1 {
		t.Fatalf("history: %+v %v", det.BuyerHistory, err)
	}

	if _, err := e.cases.RevokeBuyerAbuse(ctx, admin, d.caseNo, abuseRationale); !errors.Is(err, ErrForbidden) {
		t.Fatalf("the recorder revoking: %v, want ErrForbidden", err)
	}
	if _, err := e.cases.RevokeBuyerAbuse(ctx, other, d.caseNo, "The evidence shows the archive really was missing a folder."); err != nil {
		t.Fatalf("revoke: %v", err)
	}
	if n := e.abusiveStrikes(d.buyer.AccountID); n != 0 {
		t.Fatalf("strikes after revoke = %d, want 0", n)
	}
	if _, err := e.cases.RevokeBuyerAbuse(ctx, other, d.caseNo, abuseRationale); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("revoking twice: %v, want ErrInvalidState", err)
	}
	if _, err := e.cases.RecordBuyerAbuse(ctx, admin, d.caseNo, abuseRationale); !errors.Is(err, ErrAlreadyRecorded) {
		t.Fatalf("recording again after a revoke: %v, want ErrAlreadyRecorded", err)
	}
	e.chainIntact(d.caseNo)
}

// Only an admin, only on a closed ruling for the seller: not while it can still be appealed, not
// for a buyer who won, not for a fix the buyer accepted, not for a withdrawn dispute.
func TestBuyerAbuse_Guards(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()

	closed := e.closedForSeller()
	if _, err := e.cases.RecordBuyerAbuse(ctx, staff(true), closed.caseNo, abuseRationale); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator: %v, want ErrForbidden", err)
	}
	if _, err := e.cases.RecordBuyerAbuse(ctx, closed.seller, closed.caseNo, abuseRationale); !errors.Is(err, ErrForbidden) {
		t.Fatalf("the seller: %v, want ErrForbidden", err)
	}
	sellerAdmin := Viewer{AccountID: closed.seller.AccountID, Admin: true}
	if _, err := e.cases.RecordBuyerAbuse(ctx, sellerAdmin, closed.caseNo, abuseRationale); !errors.Is(err, ErrForbidden) {
		t.Fatalf("an admin who is the seller: %v, want ErrForbidden", err)
	}

	inWindow, _ := e.decided("favor_seller") // the buyer may still appeal
	buyerWon, _ := e.decided("favor_buyer")
	for _, v := range []Viewer{buyerWon.buyer, buyerWon.seller} {
		if _, err := e.cases.AcceptDecision(ctx, v, buyerWon.caseNo); err != nil {
			t.Fatal(err)
		}
	}
	fixed := e.open()
	due := time.Now().Add(48 * time.Hour)
	if _, err := e.cases.SellerRespond(ctx, fixed.seller, fixed.caseNo,
		SellerResponse{Action: ActionOffer, Message: "I will send the missing src/ folder", FixDueAt: &due}); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.RespondOffer(ctx, fixed.buyer, fixed.caseNo, true, "ok"); err != nil {
		t.Fatal(err)
	}
	withdrawn := e.open()
	if _, err := e.cases.Withdraw(ctx, withdrawn.buyer, withdrawn.caseNo); err != nil {
		t.Fatal(err)
	}
	for name, d := range map[string]dispute{"in its appeal window": inWindow, "won by the buyer": buyerWon,
		"a fix the buyer accepted": fixed, "withdrawn": withdrawn} {
		if _, err := e.cases.RecordBuyerAbuse(ctx, staff(false), d.caseNo, abuseRationale); !errors.Is(err, ErrInvalidState) {
			t.Errorf("%s: %v, want ErrInvalidState", name, err)
		}
		if n := e.abusiveStrikes(d.buyer.AccountID); n != 0 {
			t.Errorf("%s: %d strikes", name, n)
		}
	}
	if _, err := e.cases.RevokeBuyerAbuse(ctx, staff(false), closed.caseNo, abuseRationale); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("revoking what was never recorded: %v, want ErrInvalidState", err)
	}
}
