package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"math/big"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

const claimReason = "The API returns 500 once it runs in my project"

// done returns a completed QR order (holdback 13 800 of a 150 000 order) and
// a SettleUsecase whose clock is `after` past now.
func (e *env) done(after time.Duration) (*entity.Order, *SettleUsecase) {
	e.t.Helper()
	o, _ := e.completed()
	s := NewSettleUsecase(e.store, 100)
	s.now = later(after)
	return o, s
}

func claimIn(amount int64) ClaimInput {
	return ClaimInput{Category: "not_working", Reason: claimReason, RequestedAmount: big.NewInt(amount)}
}

func (e *env) claimStatus(orderID uuid.UUID) string {
	e.t.Helper()
	c, err := e.store.Claim(context.Background(), orderID)
	if err != nil {
		e.t.Fatal(err)
	}
	return c.Status
}

func TestOpenClaim_CompletedWithinWindow_OpensAndEnqueues(t *testing.T) {
	e := newEnv(t)
	o, s := e.done(48 * time.Hour)
	events := e.count(`SELECT count(*) FROM escrow.order_events WHERE order_id = $1`, o.ID)
	got, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimIn(13800))
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != entity.StatusCompleted || e.claimStatus(o.ID) != entity.ClaimOpen {
		t.Fatalf("order %s, claim must be OPEN", got.Status)
	}
	msgs := e.outbox(o.ID, TopicEscrowClaimOpened)
	if len(msgs) != 1 || msgs[0]["requested_amount"] != "13800" || msgs[0]["max_amount"] != "13800" ||
		msgs[0]["category"] != "not_working" || msgs[0]["reason"] != claimReason || msgs[0]["seller_id"] != o.SellerID.String() {
		t.Fatalf("claim_opened: %v", msgs)
	}
	if e.count(`SELECT count(*) FROM escrow.order_events WHERE order_id = $1`, o.ID) != events+1 {
		t.Fatal("the claim must be noted on the hash chain")
	}
}

func TestOpenClaim_AfterFourteenDays_ReturnsWindowOver(t *testing.T) {
	e := newEnv(t)
	o, s := e.done(14*24*time.Hour + time.Second)
	if _, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimIn(100)); !errors.Is(err, ErrClaimWindowOver) {
		t.Fatalf("want ErrClaimWindowOver, got %v", err)
	}
}

func TestOpenClaim_HoldbackReleased_ReturnsNoHoldback(t *testing.T) {
	e := newEnv(t)
	o, s := e.done(time.Hour)
	if _, err := e.pool.Exec(context.Background(), `UPDATE escrow.holdbacks SET status = 'RELEASED' WHERE order_id = $1`, o.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimIn(100)); !errors.Is(err, ErrNoHoldback) {
		t.Fatalf("want ErrNoHoldback, got %v", err)
	}
}

func TestOpenClaim_HoldbackPinnedByViolation_ReturnsNoHoldback(t *testing.T) {
	e := newEnv(t)
	o, s := e.done(time.Hour)
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO escrow.violation_actions (case_id, order_id, action)
		VALUES ($1, $2, 'clawback_pending')`, uuid.New(), o.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimIn(100)); !errors.Is(err, ErrNoHoldback) {
		t.Fatalf("want ErrNoHoldback, got %v", err)
	}
}

func TestOpenClaim_Twice_ReturnsAlreadyClaimed(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.done(time.Hour)
	b := Viewer{AccountID: o.BuyerID}
	if _, err := s.OpenClaim(ctx, b, o.ID, claimIn(100)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.OpenClaim(ctx, b, o.ID, claimIn(100)); !errors.Is(err, ErrAlreadyClaimed) {
		t.Fatalf("open claim: want ErrAlreadyClaimed, got %v", err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.post_release_claims SET status = 'REJECTED', approved_amount = 0,
		resolved_at = now() WHERE order_id = $1`, o.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.OpenClaim(ctx, b, o.ID, claimIn(100)); !errors.Is(err, ErrAlreadyClaimed) {
		t.Fatalf("closed claim: want ErrAlreadyClaimed, got %v", err)
	}
}

func TestOpenClaim_AmountAboveRemaining_ReturnsValidation(t *testing.T) {
	e := newEnv(t)
	o, s := e.done(time.Hour)
	if _, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimIn(13801)); !errors.Is(err, ErrValidation) {
		t.Fatalf("want ErrValidation, got %v", err)
	}
	for _, in := range []ClaimInput{claimIn(0), {Category: "nope", Reason: claimReason, RequestedAmount: big.NewInt(1)},
		{Category: "other", Reason: "short", RequestedAmount: big.NewInt(1)}} {
		if _, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, in); !errors.Is(err, ErrValidation) {
			t.Fatalf("%+v: want ErrValidation, got %v", in, err)
		}
	}
}

func TestOpenClaim_PartlyClawedHoldback_MaxIsRemaining(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.done(time.Hour)
	if _, err := NewPayoutUsecase(e.store, make([]byte, 32)).Clawback(ctx, admin, o.ID, big.NewInt(6900)); err != nil {
		t.Fatal(err)
	}
	b := Viewer{AccountID: o.BuyerID}
	if _, err := s.OpenClaim(ctx, b, o.ID, claimIn(6901)); !errors.Is(err, ErrValidation) {
		t.Fatalf("above remaining: want ErrValidation, got %v", err)
	}
	if _, err := s.OpenClaim(ctx, b, o.ID, claimIn(6900)); err != nil {
		t.Fatal(err)
	}
	if m := e.outbox(o.ID, TopicEscrowClaimOpened); len(m) != 1 || m[0]["max_amount"] != "6900" {
		t.Fatalf("max_amount must be what is left: %v", m)
	}
}

func TestOpenClaim_NotBuyer_ReturnsNotFound(t *testing.T) {
	e := newEnv(t)
	o, s := e.done(time.Hour)
	for _, v := range []Viewer{e.buyer(), {AccountID: o.SellerID}} {
		if _, err := s.OpenClaim(context.Background(), v, o.ID, claimIn(100)); !errors.Is(err, ErrNotFound) {
			t.Fatalf("want ErrNotFound, got %v", err)
		}
	}
}

func TestOpenClaim_WalletRail_ReturnsInvalidState(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	o := e.create(b, e.listed().AssetID, MethodFujiNative)
	if err := e.chainConfirmed(o, tx64(uuid.NewString()[:8]), buyerW, o.Amount.String()); err != nil {
		t.Fatal(err)
	}
	s := NewSettleUsecase(e.store, 100)
	if _, err := s.Confirm(ctx, b, o.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.OpenClaim(ctx, b, o.ID, claimIn(100)); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("want ErrInvalidState, got %v", err)
	}
}

func TestOpenClaim_ClaimWindowOrder_ReturnsInvalidState(t *testing.T) {
	e := newEnv(t)
	o, s := e.funded()
	if _, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimIn(100)); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("want ErrInvalidState, got %v", err)
	}
}

func TestDispute_CompletedWithinClaimDays_ReturnsUsePostReleaseClaim(t *testing.T) {
	e := newEnv(t)
	o, s := e.done(time.Hour)
	if _, err := s.Dispute(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimReason, "not_working"); !errors.Is(err, ErrUsePostReleaseClaim) {
		t.Fatalf("want ErrUsePostReleaseClaim, got %v", err)
	}
	s.now = later(15 * 24 * time.Hour)
	if _, err := s.Dispute(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimReason, "not_working"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("after the claim days: want ErrInvalidState, got %v", err)
	}
}

// claimed opens a claim for the whole holdback (13 800) on a completed order.
func (e *env) claimed() (*entity.Order, *SettleUsecase) {
	e.t.Helper()
	o, s := e.done(time.Hour)
	if _, err := s.OpenClaim(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID, claimIn(13800)); err != nil {
		e.t.Fatal(err)
	}
	return o, s
}

func postReleaseMsg(o *entity.Order, outcome, amount string) []byte {
	b, _ := json.Marshal(map[string]string{"event_id": uuid.NewString(), "order_id": o.ID.String(),
		"case_id": uuid.NewString(), "kind": KindPostRelease, "outcome": outcome, "amount": amount})
	return b
}

func (e *env) holdback(orderID uuid.UUID) (amount int, status string) {
	e.t.Helper()
	if err := e.pool.QueryRow(context.Background(), `SELECT amount::int, status FROM escrow.holdbacks WHERE order_id = $1`,
		orderID).Scan(&amount, &status); err != nil {
		e.t.Fatal(err)
	}
	return
}

func (e *env) refunds(orderID uuid.UUID, reason string) int {
	return e.count(`SELECT coalesce(sum(amount),0)::int FROM escrow.refunds WHERE order_id = $1 AND reason = $2`, orderID, reason)
}

func TestReleaseDueHoldbacks_OpenClaim_SkipsUntilClosed(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.claimed()
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	p.now = later(31 * 24 * time.Hour)
	e.releaseAll(p)
	if _, st := e.holdback(o.ID); st != "HELD" {
		t.Fatalf("an open claim must hold the holdback, got %s", st)
	}
	if err := s.ApplyDisputeResolved(ctx, postReleaseMsg(o, OutcomeFavorSeller, "0")); err != nil {
		t.Fatal(err)
	}
	e.releaseAll(p)
	if _, st := e.holdback(o.ID); st != "RELEASED" {
		t.Fatalf("a rejected claim lets the holdback go, got %s", st)
	}
}

func TestApplyDisputeResolved_PostReleaseFavorBuyer_RefundsFromHoldbackOnly(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.claimed()
	reserve := e.ledger(o.ID, entity.AccountReserveFund)
	if err := s.ApplyDisputeResolved(ctx, postReleaseMsg(o, OutcomeFavorBuyer, "6900")); err != nil {
		t.Fatal(err)
	}
	if got := e.refunds(o.ID, "post_release_claim"); got != 6900 {
		t.Fatalf("refund %d, want 6900", got)
	}
	if left, st := e.holdback(o.ID); left != 6900 || st != "HELD" {
		t.Fatalf("holdback %d %s, want 6900 HELD", left, st)
	}
	if e.ledger(o.ID, entity.AccountReserveFund) != reserve {
		t.Fatal("a post-release claim never draws on the reserve fund")
	}
	c, _ := e.store.Claim(ctx, o.ID)
	if c.Status != entity.ClaimUpheld || c.ApprovedAmount.Int64() != 6900 || c.ResolvedAt == nil {
		t.Fatalf("claim %+v", c)
	}
	if e.order(o.ID).Status != entity.StatusCompleted {
		t.Fatal("the order stays COMPLETED: the buyer keeps the purchase")
	}
}

func TestApplyDisputeResolved_PostReleaseAmountAboveHoldback_Clamps(t *testing.T) {
	e := newEnv(t)
	o, s := e.claimed()
	if err := s.ApplyDisputeResolved(context.Background(), postReleaseMsg(o, OutcomeFavorBuyer, "50000")); err != nil {
		t.Fatal(err)
	}
	if got := e.refunds(o.ID, "post_release_claim"); got != 13800 {
		t.Fatalf("refund %d, want the 13800 still held", got)
	}
	if _, st := e.holdback(o.ID); st != "CLAWED_BACK" {
		t.Fatalf("holdback %s, want CLAWED_BACK", st)
	}
}

func TestApplyDisputeResolved_PostReleaseFavorSeller_Rejects(t *testing.T) {
	e := newEnv(t)
	o, s := e.claimed()
	if err := s.ApplyDisputeResolved(context.Background(), postReleaseMsg(o, OutcomeFavorSeller, "0")); err != nil {
		t.Fatal(err)
	}
	if e.claimStatus(o.ID) != entity.ClaimRejected || e.refunds(o.ID, "post_release_claim") != 0 {
		t.Fatal("favor_seller rejects the claim without a refund")
	}
	// favor_buyer with amount 0 is the same as favor_seller (01_DESIGN §8).
	o2, s2 := e.claimed()
	if err := s2.ApplyDisputeResolved(context.Background(), postReleaseMsg(o2, OutcomeFavorBuyer, "0")); err != nil {
		t.Fatal(err)
	}
	if e.claimStatus(o2.ID) != entity.ClaimRejected {
		t.Fatal("amount 0 rejects the claim")
	}
}

func TestApplyDisputeWithdrawn_PostRelease_Withdraws(t *testing.T) {
	e := newEnv(t)
	o, s := e.claimed()
	if err := s.ApplyDisputeWithdrawn(context.Background(), postReleaseMsg(o, "", "")); err != nil {
		t.Fatal(err)
	}
	if e.claimStatus(o.ID) != entity.ClaimWithdrawn || e.order(o.ID).Status != entity.StatusCompleted {
		t.Fatal("withdrawing closes the claim and leaves the order COMPLETED")
	}
}

func TestApplyDisputeResolved_PostReleaseTwice_OneRefund(t *testing.T) {
	e := newEnv(t)
	o, s := e.claimed()
	for i := 0; i < 2; i++ {
		if err := s.ApplyDisputeResolved(context.Background(), postReleaseMsg(o, OutcomeFavorBuyer, "1000")); err != nil {
			t.Fatalf("delivery %d: %v", i, err)
		}
	}
	if got := e.refunds(o.ID, "post_release_claim"); got != 1000 {
		t.Fatalf("refund %d, want one refund of 1000", got)
	}
}

func TestOpenClaimVsRelease_Concurrent_OneWins(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	for i := 0; i < 20; i++ {
		o, s := e.done(0)
		// The holdback is due now; the buyer is still inside the 14 days (claim days set past release).
		if _, err := e.pool.Exec(ctx, `UPDATE escrow.holdbacks SET release_at = now() - interval '1 second' WHERE order_id = $1`, o.ID); err != nil {
			t.Fatal(err)
		}
		p := NewPayoutUsecase(e.store, make([]byte, 32))
		var wg sync.WaitGroup
		var claimErr, releaseErr error
		wg.Add(2)
		go func() {
			defer wg.Done()
			_, claimErr = s.OpenClaim(ctx, Viewer{AccountID: o.BuyerID}, o.ID, claimIn(100))
		}()
		go func() {
			defer wg.Done()
			for n := 1; n > 0 && releaseErr == nil; {
				n, releaseErr = p.ReleaseDueHoldbacks(ctx)
			}
		}()
		wg.Wait()
		if releaseErr != nil {
			t.Fatal(releaseErr)
		}
		_, st := e.holdback(o.ID)
		switch {
		case claimErr == nil && st == "HELD":
		case errors.Is(claimErr, ErrNoHoldback) && st == "RELEASED":
		default:
			t.Fatalf("round %d: claim err %v, holdback %s", i, claimErr, st)
		}
	}
}
