package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
)

// funded returns a QR order in CLAIM_WINDOW plus a SettleUsecase (reserve 1% of fee).
func (e *env) funded() (*entity.Order, *SettleUsecase) {
	e.t.Helper()
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if res := e.webhook("F"+uuid.NewString()[:8], 150000, o.OrderCode); res.Match != entity.MatchMatched {
		e.t.Fatalf("fund: %+v", res)
	}
	return e.order(o.ID), NewSettleUsecase(e.store, 100)
}

// autoCompleteAll drains the job (batches of 100, shared DB).
func (e *env) autoCompleteAll(s *SettleUsecase) {
	e.t.Helper()
	for {
		n, err := s.AutoCompleteDue(context.Background())
		if err != nil {
			e.t.Fatal(err)
		}
		if n == 0 {
			return
		}
	}
}

func (e *env) ledger(orderID uuid.UUID, account string) int {
	return e.count(`SELECT coalesce(sum(amount),0)::int FROM escrow.ledger_entries WHERE order_id = $1 AND account = $2`, orderID, account)
}

func later(d time.Duration) func() time.Time { return func() time.Time { return time.Now().Add(d) } }

// spec test 1: buy → pay → confirm → COMPLETED, escrow.completed per contract.
func TestConfirm_FundedOrder_CompletesWithLedgerAndEvent(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.funded()
	buyer := Viewer{AccountID: o.BuyerID}
	if _, err := s.Confirm(ctx, e.buyer(), o.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger confirm: %v", err)
	}
	got, err := s.Confirm(ctx, buyer, o.ID)
	if err != nil || got.Status != entity.StatusCompleted || got.CompletedAt == nil {
		t.Fatalf("confirm: %+v %v", got, err)
	}
	if _, err := s.Confirm(ctx, buyer, o.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("second confirm: %v", err)
	}
	// 150.000: fee 12.000 (reserve 120), seller_net 138.000, holdback 13.800, payout 124.200
	if e.ledger(o.ID, entity.AccountEscrowLiability) != 0 || e.ledger(o.ID, entity.AccountPlatformRevenue) != -11880 ||
		e.ledger(o.ID, entity.AccountReserveFund) != -120 || e.ledger(o.ID, entity.AccountSellerPayable) != -124200 ||
		e.ledger(o.ID, entity.AccountHoldbackLiability) != -13800 {
		t.Fatal("completion ledger does not match the snapshot split")
	}
	evs := e.outboxBy(TopicEscrowCompleted, "escrow_id", o.ID)
	if len(evs) != 1 {
		t.Fatalf("%d escrow.completed", len(evs))
	}
	ev := evs[0]
	// user-service EscrowCompletedEvent: escrow_id, buyer_id, seller_id, asset_id, completed_at
	if ev["escrow_id"] != o.ID.String() || ev["buyer_id"] != o.BuyerID.String() || ev["seller_id"] != o.SellerID.String() ||
		ev["asset_id"] != o.AssetID.String() || ev["amount"] != "150000" || ev["currency"] != "VND" {
		t.Fatalf("escrow.completed = %v", ev)
	}
	if _, err := time.Parse(time.RFC3339Nano, ev["completed_at"].(string)); err != nil {
		t.Fatalf("completed_at: %v", err)
	}
	unpaid := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if _, err := s.Confirm(ctx, Viewer{AccountID: unpaid.BuyerID}, unpaid.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("confirm unpaid: %v", err)
	}
}

// spec test 2: claim window ends without dispute → COMPLETED by the worker.
func TestAutoComplete_WindowEnded_CompletesOnce(t *testing.T) {
	e := newEnv(t)
	o, s := e.funded()
	e.autoCompleteAll(s) // window still open
	if e.order(o.ID).Status != entity.StatusClaimWindow {
		t.Fatal("completed before the window ended")
	}
	s.now = later(8 * 24 * time.Hour)
	e.autoCompleteAll(s)
	got := e.order(o.ID)
	evs, _ := e.store.Events(context.Background(), o.ID)
	if got.Status != entity.StatusCompleted || evs[len(evs)-1].Actor != entity.ActorSystem || VerifyChain(evs) != -1 {
		t.Fatalf("order = %s, events = %+v", got.Status, evs)
	}
}

// spec test 21: two workers racing never complete an order twice.
func TestAutoComplete_ConcurrentWorkers_OneCompletion(t *testing.T) {
	e := newEnv(t)
	o, s := e.funded()
	s.now = later(8 * 24 * time.Hour)
	var wg sync.WaitGroup
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := s.AutoCompleteDue(context.Background()); err != nil {
				t.Errorf("worker: %v", err)
			}
		}()
	}
	wg.Wait()
	e.autoCompleteAll(s)
	if n := len(e.outboxBy(TopicEscrowCompleted, "escrow_id", o.ID)); n != 1 {
		t.Fatalf("%d escrow.completed events", n)
	}
	if n := e.count(`SELECT count(DISTINCT txn_group) FROM escrow.ledger_entries WHERE order_id = $1 AND account = 'seller_payable'`, o.ID); n != 1 {
		t.Fatalf("%d completion ledger transactions", n)
	}
}

// spec tests 16 + 17.
func TestDispute_InsideWindowFreezes_AfterWindowRefused(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.funded()
	buyer := Viewer{AccountID: o.BuyerID}
	if _, err := s.Dispute(ctx, buyer, o.ID, "short", ""); !errors.Is(err, ErrValidation) {
		t.Fatalf("short reason: %v", err)
	}
	if _, err := s.Dispute(ctx, Viewer{AccountID: o.SellerID}, o.ID, "the seller cannot dispute this", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("seller dispute: %v", err)
	}
	got, err := s.Dispute(ctx, buyer, o.ID, "The archive does not build: missing src/ folder", "")
	if err != nil || got.Status != entity.StatusDisputed {
		t.Fatalf("dispute: %+v %v", got, err)
	}
	if len(e.outbox(o.ID, TopicEscrowDisputed)) != 1 {
		t.Fatal("escrow.disputed not enqueued")
	}
	s.now = later(8 * 24 * time.Hour)
	e.autoCompleteAll(s)
	if e.order(o.ID).Status != entity.StatusDisputed {
		t.Fatal("auto-complete must skip a disputed order")
	}

	late, s2 := e.funded()
	s2.now = later(7*24*time.Hour + time.Minute)
	if _, err := s2.Dispute(ctx, Viewer{AccountID: late.BuyerID}, late.ID, "Found a problem after the window closed", ""); !errors.Is(err, ErrClaimWindowClosed) {
		t.Fatalf("late dispute: %v", err)
	}
}

// spec test 18: favor_buyer → refund to the source payment; favor_seller → COMPLETED.
func TestResolve_Outcomes_RefundOrComplete(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	admin := Viewer{AccountID: uuid.New(), Admin: true}

	o, s := e.funded()
	if _, err := s.Resolve(ctx, admin, o.ID, OutcomeFavorBuyer); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("resolve undisputed: %v", err)
	}
	_, _ = s.Dispute(ctx, Viewer{AccountID: o.BuyerID}, o.ID, "Not what the description promised", "")
	if _, err := s.Resolve(ctx, Viewer{AccountID: o.BuyerID}, o.ID, OutcomeFavorBuyer); !errors.Is(err, ErrForbidden) {
		t.Fatalf("non-admin resolve: %v", err)
	}
	if _, err := s.Resolve(ctx, admin, o.ID, "split"); !errors.Is(err, ErrValidation) {
		t.Fatalf("split outcome: %v", err)
	}
	// An admin who is the buyer or the seller never rules on their own order.
	for _, party := range []uuid.UUID{o.BuyerID, o.SellerID} {
		if _, err := s.Resolve(ctx, Viewer{AccountID: party, Admin: true}, o.ID, OutcomeFavorBuyer); !errors.Is(err, ErrPartyAdmin) {
			t.Fatalf("party admin resolve: %v", err)
		}
	}
	got, err := s.Resolve(ctx, admin, o.ID, OutcomeFavorBuyer)
	if err != nil || got.Status != entity.StatusRefundPending {
		t.Fatalf("favor buyer: %+v %v", got, err)
	}
	if e.count(`SELECT count(*) FROM escrow.refunds r JOIN escrow.payments p ON p.id = r.payment_id
		WHERE r.order_id = $1 AND r.reason = 'dispute_buyer' AND r.amount = 150000 AND p.match_status = 'matched'`, o.ID) != 1 ||
		e.ledger(o.ID, entity.AccountEscrowLiability) != 0 || e.ledger(o.ID, entity.AccountBuyerRefundable) != -150000 {
		t.Fatal("favor_buyer must queue a full refund to the funding payment")
	}
	if len(e.outboxBy(TopicEscrowCompleted, "escrow_id", o.ID)) != 0 {
		t.Fatal("a refunded order must not open the review gate")
	}

	o2, s2 := e.funded()
	_, _ = s2.Dispute(ctx, Viewer{AccountID: o2.BuyerID}, o2.ID, "I changed my mind about this one", "")
	if got, err := s2.Resolve(ctx, admin, o2.ID, OutcomeFavorSeller); err != nil || got.Status != entity.StatusCompleted {
		t.Fatalf("favor seller: %+v %v", got, err)
	}
	if len(e.outboxBy(TopicEscrowCompleted, "escrow_id", o2.ID)) != 1 {
		t.Fatal("favor_seller must complete and publish escrow.completed")
	}
}

// spec test 25: changing the policy never touches orders already created.
func TestPolicyChange_ExistingOrder_KeepsSnapshot(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.claim_window_policy SET claim_window_days = 1, holdback_bps = 5000 WHERE verification_level = 'none'`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = e.pool.Exec(ctx, `UPDATE escrow.claim_window_policy SET claim_window_days = 7, holdback_bps = 1000 WHERE verification_level = 'none'`)
	})
	e.webhook("P"+uuid.NewString()[:8], 150000, o.OrderCode)
	got := e.order(o.ID)
	if got.ClaimWindowDays != 7 || got.HoldbackAmount.Int64() != 13800 || got.ClaimWindowEndsAt.Sub(*got.FundedAt) != 7*24*time.Hour {
		t.Fatalf("snapshot changed: days=%d holdback=%s", got.ClaimWindowDays, got.HoldbackAmount)
	}
	fresh := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if fresh.ClaimWindowDays != 1 || fresh.HoldbackAmount.Int64() != 69000 {
		t.Fatalf("new order ignores the new policy: %+v", fresh)
	}
}

func TestConfirm_WalletOrder_CompletesInWei(t *testing.T) {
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
	ev := e.outboxBy(TopicEscrowCompleted, "escrow_id", o.ID)
	if len(ev) != 1 || ev[0]["currency"] != "AVAX_WEI" || ev[0]["amount"] != "10000000000000000" || ev[0]["payment_rail"] != "ONCHAIN_WALLET" {
		t.Fatalf("escrow.completed = %v", ev)
	}
	if n := e.count(`SELECT count(*) FROM (SELECT 1 FROM escrow.ledger_entries WHERE order_id = $1
		GROUP BY txn_group, currency HAVING sum(amount) <> 0 OR bool_or(currency <> 'AVAX_WEI')) x`, o.ID); n != 0 {
		t.Fatal("wallet order ledger must balance, in wei only")
	}
}

// ADR-006 Q2: escrow.disputed carries what dispute-service needs to open the case.
func TestDispute_Event_CarriesReasonAndCategory(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.funded()
	if _, err := s.Dispute(ctx, Viewer{AccountID: o.BuyerID}, o.ID, "Setup script ships a miner", "bogus"); !errors.Is(err, ErrValidation) {
		t.Fatalf("unknown category: %v", err)
	}
	if _, err := s.Dispute(ctx, Viewer{AccountID: o.BuyerID}, o.ID, "Setup script ships a miner", "malware"); err != nil {
		t.Fatal(err)
	}
	ev := e.outbox(o.ID, TopicEscrowDisputed)
	if len(ev) != 1 || ev[0]["reason"] != "Setup script ships a miner" || ev[0]["category"] != "malware" ||
		ev[0]["buyer_id"] != o.BuyerID.String() || ev[0]["amount"] != "150000" || ev[0]["currency"] != "VND" {
		t.Fatalf("escrow.disputed payload: %+v", ev)
	}
}

func disputeMsg(o *entity.Order, outcome string) []byte {
	b, _ := json.Marshal(map[string]string{"event_id": uuid.NewString(), "order_id": o.ID.String(),
		"case_id": uuid.NewString(), "outcome": outcome})
	return b
}

// ADR-006 Q3: dispute.resolved moves the money exactly once, as dispute_service.
func TestApplyDisputeResolved_SettlesOnce(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.funded()
	_, _ = s.Dispute(ctx, Viewer{AccountID: o.BuyerID}, o.ID, "Not what the description promised", "")
	if err := s.ApplyDisputeResolved(ctx, disputeMsg(o, "split")); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("split must be rejected permanently: %v", err)
	}
	if err := s.ApplyDisputeResolved(ctx, []byte(`{"order_id":"nope"}`)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad payload: %v", err)
	}
	if err := s.ApplyDisputeResolved(ctx, disputeMsg(o, OutcomeFavorBuyer)); err != nil {
		t.Fatal(err)
	}
	if err := s.ApplyDisputeResolved(ctx, disputeMsg(o, OutcomeFavorBuyer)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("redelivery must be dropped, not applied: %v", err)
	}
	if e.order(o.ID).Status != entity.StatusRefundPending ||
		e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'dispute_buyer'`, o.ID) != 1 ||
		e.count(`SELECT count(*) FROM escrow.order_events WHERE order_id = $1 AND actor = 'dispute_service'`, o.ID) != 1 {
		t.Fatal("favor_buyer must refund exactly once, recorded as dispute_service")
	}

	o2, s2 := e.funded()
	_, _ = s2.Dispute(ctx, Viewer{AccountID: o2.BuyerID}, o2.ID, "Not what the description promised", "")
	if err := s2.ApplyDisputeResolved(ctx, disputeMsg(o2, OutcomeFavorSeller)); err != nil {
		t.Fatal(err)
	}
	if e.order(o2.ID).Status != entity.StatusCompleted || len(e.outboxBy(TopicEscrowCompleted, "escrow_id", o2.ID)) != 1 {
		t.Fatal("favor_seller must complete the order")
	}
}

// ADR-006 Q6: withdrawing reopens the window without extending it.
func TestApplyDisputeWithdrawn_ReopensWindow_NotExtended(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.funded()
	if err := s.ApplyDisputeWithdrawn(ctx, disputeMsg(o, "")); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("withdraw of an undisputed order: %v", err)
	}
	_, _ = s.Dispute(ctx, Viewer{AccountID: o.BuyerID}, o.ID, "Not what the description promised", "")
	if err := s.ApplyDisputeWithdrawn(ctx, disputeMsg(o, "")); err != nil {
		t.Fatal(err)
	}
	got := e.order(o.ID)
	if got.Status != entity.StatusClaimWindow || !got.ClaimWindowEndsAt.Equal(*o.ClaimWindowEndsAt) {
		t.Fatalf("withdrawn: %s window %v (was %v)", got.Status, got.ClaimWindowEndsAt, o.ClaimWindowEndsAt)
	}
	s.now = later(8 * 24 * time.Hour)
	e.autoCompleteAll(s)
	if e.order(o.ID).Status != entity.StatusCompleted {
		t.Fatal("an expired window must auto-complete after the withdrawal")
	}
	if e.count(`SELECT count(*) FROM escrow.research_dataset
		WHERE order_ref = encode(sha256(convert_to($1::text, 'UTF8')), 'hex') AND dispute_outcome = 'withdrawn'`, o.ID) != 1 {
		t.Fatal("research dataset must label the dispute withdrawn")
	}
}
