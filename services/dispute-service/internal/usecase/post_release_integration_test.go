package usecase

import (
	"context"
	"crypto/ecdsa"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// insertPostRelease stores a post_release case directly (repository level).
func (e *env) insertPostRelease(orderID uuid.UUID, maxAmount *big.Int) (*entity.Case, error) {
	e.t.Helper()
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Microsecond)
	c := &entity.Case{ID: uuid.New(), Kind: entity.KindPostRelease, Status: entity.StatusAwaitingSeller, OrderID: &orderID,
		AssetID: uuid.New(), BuyerID: ptr(uuid.New()), SellerID: uuid.New(), Category: "not_working", Currency: "VND",
		Amount: big.NewInt(5000), MaxAmount: maxAmount, CreatedAt: now, UpdatedAt: now}
	err := e.store.InTx(ctx, func(tx *repository.Tx) error {
		var err error
		if c.CaseNo, err = tx.NextCaseNo(ctx, c.Kind, now); err != nil {
			return err
		}
		if c.PolicyVersion, err = tx.CurrentPolicy(ctx, now); err != nil {
			return err
		}
		return tx.InsertCase(ctx, c)
	})
	return c, err
}

func TestCaseRepo_PostRelease_RoundTripsMaxAmount(t *testing.T) {
	e := newEnv(t)
	c, err := e.insertPostRelease(uuid.New(), big.NewInt(13800))
	if err != nil {
		t.Fatal(err)
	}
	got := e.get(c.CaseNo)
	if got.Kind != entity.KindPostRelease || got.MaxAmount == nil || got.MaxAmount.Int64() != 13800 || got.Amount.Int64() != 5000 {
		t.Fatalf("case %+v", got)
	}
}

func TestCaseRepo_PostReleaseWithoutMax_Rejected(t *testing.T) {
	e := newEnv(t)
	if _, err := e.insertPostRelease(uuid.New(), nil); err == nil {
		t.Fatal("a post_release case needs its max_amount")
	}
	if _, err := e.insertPostRelease(uuid.New(), big.NewInt(4999)); err == nil {
		t.Fatal("the requested amount cannot exceed max_amount")
	}
}

func TestCaseRepo_TwoOpenCasesSameOrder_Rejected(t *testing.T) {
	e := newEnv(t)
	d := e.open()
	if _, err := e.insertPostRelease(d.orderID, big.NewInt(13800)); !errors.Is(err, repository.ErrDuplicate) {
		t.Fatalf("an order has at most one open dispute of any kind: %v", err)
	}
}

func claimPayload(eventID string, orderID, buyer, seller uuid.UUID, requested, max string) []byte {
	b, _ := json.Marshal(map[string]any{"event_id": eventID, "schema_version": 1, "order_id": orderID,
		"buyer_id": buyer, "seller_id": seller, "asset_id": uuid.New(), "payment_rail": "FIAT_QR",
		"currency": "VND", "amount": "150000", "requested_amount": requested, "max_amount": max,
		"reason": "Two days in, the API returns 500 on every call", "category": "not_working",
		"occurred_at": time.Now().UTC()})
	return b
}

// claim opens a post_release case asking 10 000 of a 13 800 holdback.
func (e *env) claim() dispute {
	e.t.Helper()
	d := dispute{orderID: uuid.New(), buyer: Viewer{AccountID: uuid.New()}, seller: Viewer{AccountID: uuid.New()}}
	if err := e.cases.OpenFromClaim(context.Background(), claimPayload(uuid.NewString(), d.orderID,
		d.buyer.AccountID, d.seller.AccountID, "10000", "13800")); err != nil {
		e.t.Fatalf("open claim: %v", err)
	}
	cs, err := e.cases.Mine(context.Background(), d.buyer, &d.orderID)
	if err != nil || len(cs) != 1 {
		e.t.Fatalf("case for order: %v %d", err, len(cs))
	}
	d.caseNo = cs[0].CaseNo
	return d
}

// claimInReview lets the seller stay silent until the case reaches IN_REVIEW.
func (e *env) claimInReview() dispute {
	e.t.Helper()
	d := e.claim()
	e.advanceUntil(d.caseNo, 73*time.Hour, entity.StatusInReview)
	return d
}

// signAmount is signFor for a ruling that moves amount to the buyer.
func (e *env) signAmount(k *ecdsa.PrivateKey, caseNo string, action uint8, outcome string, amount *big.Int) *Signed {
	e.t.Helper()
	ev := e.evidenceHash(caseNo)
	d := decisionAmount(e.get(caseNo), action, outcome, amount, ev)
	d.Nonce, d.Deadline = randNonce(), big.NewInt(soon())
	return &Signed{Nonce: d.Nonce.String(), Deadline: d.Deadline.Int64(), Signature: signHex(e.t, k, d.Digest(testDomains.Decision)),
		EvidenceHash: "0x" + hex.EncodeToString(ev[:])}
}

func TestOpenFromClaim_Payload_OpensAwaitingSeller(t *testing.T) {
	e := newEnv(t)
	d := e.claim()
	c := e.get(d.caseNo)
	if c.Kind != entity.KindPostRelease || c.Status != entity.StatusAwaitingSeller || c.Amount.Int64() != 10000 ||
		c.MaxAmount.Int64() != 13800 || c.SLADueAt == nil || c.Category != "not_working" {
		t.Fatalf("case %+v", c)
	}
	if m := e.outbox(d.caseNo, TopicDisputeOpened); len(m) != 1 || m[0]["kind"] != "post_release" {
		t.Fatalf("dispute.opened: %v", m)
	}
	e.chainIntact(d.caseNo)
}

func TestOpenFromClaim_Redelivered_OneCase(t *testing.T) {
	e := newEnv(t)
	order, buyer, seller := uuid.New(), uuid.New(), uuid.New()
	ev := uuid.NewString()
	for i := 0; i < 2; i++ {
		if err := e.cases.OpenFromClaim(context.Background(), claimPayload(ev, order, buyer, seller, "100", "13800")); err != nil {
			t.Fatal(err)
		}
	}
	if n := e.count(`SELECT count(*) FROM dispute.cases WHERE order_id = $1`, order); n != 1 {
		t.Fatalf("%d cases", n)
	}
	for _, bad := range [][]byte{claimPayload(uuid.NewString(), uuid.New(), buyer, seller, "0", "13800"),
		claimPayload(uuid.NewString(), uuid.New(), buyer, seller, "14000", "13800")} {
		if err := e.cases.OpenFromClaim(context.Background(), bad); !errors.Is(err, queue.ErrPermanent) {
			t.Fatalf("bad amounts must be dropped: %v", err)
		}
	}
}

func TestPostRelease_SellerAcceptsRefund_ResolvedWithRequestedAmount(t *testing.T) {
	e := newEnv(t)
	d := e.claim()
	if _, err := e.cases.SellerRespond(context.Background(), d.seller, d.caseNo, SellerResponse{Action: ActionAcceptRefund}); err != nil {
		t.Fatal(err)
	}
	m := e.outbox(d.caseNo, TopicDisputeResolved)
	if len(m) != 1 || m[0]["outcome"] != "favor_buyer" || m[0]["amount"] != "10000" || m[0]["kind"] != "post_release" {
		t.Fatalf("dispute.resolved: %v", m)
	}
}

func TestPostRelease_SellerSilent_GoesToReviewWithoutAnalysis(t *testing.T) {
	e := newEnv(t)
	d := e.claimInReview()
	if n := len(e.outbox(d.caseNo, TopicAnalysisRequested)); n != 0 {
		t.Fatalf("no machine analysis for post_release, got %d requests", n)
	}
	if c := e.get(d.caseNo); !c.SellerSilent || c.SLADueAt == nil {
		t.Fatalf("case %+v", c)
	}
}

func TestPostRelease_ModeratorSmallAmount_StillNeedsSecondAdmin(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.claimInReview()
	mod, a1, a2 := staff(true), staff(false), staff(false)
	if _, err := e.cases.Claim(ctx, mod, d.caseNo); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.DecideAmount(ctx, mod, d.caseNo, "favor_buyer", reason60, big.NewInt(5000), nil); !errors.Is(err, ErrForbidden) {
		t.Fatalf("a moderator never rules a post_release case: %v", err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE dispute.cases SET assigned_to = $2 WHERE case_no = $1`, d.caseNo, a1.AccountID); err != nil {
		t.Fatal(err)
	}
	c, err := e.cases.DecideAmount(ctx, a1, d.caseNo, "favor_buyer", reason60, big.NewInt(5000), nil)
	if err != nil || c.Status != entity.StatusAwaitingApproval || c.ProposedAmount == nil || c.ProposedAmount.Int64() != 5000 {
		t.Fatalf("proposal: %+v %v", c, err)
	}
	if _, err := e.cases.Approve(ctx, a2, d.caseNo, true, ""); err != nil {
		t.Fatal(err)
	}
	e.advanceUntil(d.caseNo, 8*24*time.Hour, entity.StatusClosed)
	m := e.outbox(d.caseNo, TopicDisputeResolved)
	if len(m) != 1 || m[0]["amount"] != "5000" || m[0]["outcome"] != "favor_buyer" {
		t.Fatalf("dispute.resolved: %v", m)
	}
}

func TestPostRelease_AmountAboveMax_Returns400(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.claimInReview()
	a := staff(false)
	_, _ = e.cases.Claim(ctx, a, d.caseNo)
	for _, amount := range []*big.Int{nil, big.NewInt(0), big.NewInt(13801)} {
		if _, err := e.cases.DecideAmount(ctx, a, d.caseNo, "favor_buyer", reason60, amount, nil); !errors.Is(err, ErrValidation) {
			t.Fatalf("amount %v: %v", amount, err)
		}
	}
}

func TestPostRelease_FavorSellerWithAmount_Returns400(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.claimInReview()
	a := staff(false)
	_, _ = e.cases.Claim(ctx, a, d.caseNo)
	if _, err := e.cases.DecideAmount(ctx, a, d.caseNo, "favor_seller", reason60, big.NewInt(1), nil); !errors.Is(err, ErrValidation) {
		t.Fatalf("favor_seller with an amount: %v", err)
	}
	o := e.review("VND", "150000")
	_, _ = e.cases.Claim(ctx, a, o.caseNo)
	if _, err := e.cases.DecideAmount(ctx, a, o.caseNo, "favor_buyer", reason60, big.NewInt(1), nil); !errors.Is(err, ErrValidation) {
		t.Fatalf("an order dispute is all or nothing: %v", err)
	}
}

func TestPostRelease_SignedDecision_AmountInTypedData(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	e.cases.cfg.RequireSignature = true
	d := e.claimInReview()
	a1, a2, a3 := staff(false), staff(false), staff(false)
	p := e.arbiter(a1, a3)
	_, _ = e.cases.Claim(ctx, a1, d.caseNo)
	wrong := e.signAmount(p.key, d.caseNo, eip712.ActionDecide, "favor_buyer", big.NewInt(4000))
	if _, err := e.cases.DecideAmount(ctx, a1, d.caseNo, "favor_buyer", reason60, big.NewInt(5000), wrong); err == nil {
		t.Fatal("a signature over another amount must fail")
	}
	right := e.signAmount(p.key, d.caseNo, eip712.ActionDecide, "favor_buyer", big.NewInt(5000))
	if _, err := e.cases.DecideAmount(ctx, a1, d.caseNo, "favor_buyer", reason60, big.NewInt(5000), right); err != nil {
		t.Fatal(err)
	}
	td, err := e.cases.DecisionTypedDataAmount(ctx, a2, d.caseNo, "approve", "favor_buyer", big.NewInt(5000))
	if err != nil || td["message"].(map[string]any)["amount"] != "5000" {
		t.Fatalf("typed data %v %v", td, err)
	}
}

func TestPostRelease_Closed_ResolvedCarriesKindAndAmount(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.claimInReview()
	a1, a2 := staff(false), staff(false)
	_, _ = e.cases.Claim(ctx, a1, d.caseNo)
	if _, err := e.cases.DecideAmount(ctx, a1, d.caseNo, "favor_seller", reason60, nil, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.Approve(ctx, a2, d.caseNo, true, ""); err != nil {
		t.Fatal(err)
	}
	e.advanceUntil(d.caseNo, 8*24*time.Hour, entity.StatusClosed)
	m := e.outbox(d.caseNo, TopicDisputeResolved)
	if len(m) != 1 || m[0]["kind"] != "post_release" || m[0]["amount"] != "0" || m[0]["outcome"] != "favor_seller" {
		t.Fatalf("dispute.resolved: %v", m)
	}
}

func TestOrderDispute_Closed_ResolvedAmountUnchanged(t *testing.T) {
	e := newEnv(t)
	d := e.open()
	if _, err := e.cases.SellerRespond(context.Background(), d.seller, d.caseNo, SellerResponse{Action: ActionAcceptRefund}); err != nil {
		t.Fatal(err)
	}
	if m := e.outbox(d.caseNo, TopicDisputeResolved); len(m) != 1 || m[0]["amount"] != "150000" || m[0]["kind"] != "order_dispute" {
		t.Fatalf("dispute.resolved: %v", m)
	}
}

func TestBuyerHistory_CountsPostRelease(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.claim()
	other := e.openFor(d.buyer)
	det, err := e.cases.Detail(ctx, staff(false), other.caseNo)
	if err != nil || det.BuyerHistory == nil || det.BuyerHistory.Opened != 1 {
		t.Fatalf("history %+v %v", det.BuyerHistory, err)
	}
}
