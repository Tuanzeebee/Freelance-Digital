package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
)

// Verified-escrow P2 (docs/escrow/01_DESIGN.md §13): demo scenarios S4, S6,
// S10 and the money invariants (§4.7 #1 #2 #4), proven on the code M05
// already ships. No production code changes in this phase.

func at(t time.Time) func() time.Time { return func() time.Time { return t } }

// assertInvariants checks the money invariants on the whole (shared) test
// database, so every test that ran before also has to keep them:
//  1. per order, payouts PAID + refunds REFUNDED <= money received;
//  2. every ledger transaction balances per currency.
//
// Invariant 4 (the hash chain verifies) is checked only for the given orders:
// the shared DB holds deliberately broken chains (a repository fixture with a
// fake hash, the anchor test that edits an event to prove the proof fails).
func (e *env) assertInvariants(orders ...uuid.UUID) {
	e.t.Helper()
	if err := e.checkInvariants(orders...); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) checkInvariants(orders ...uuid.UUID) error {
	ctx := context.Background()
	if n := e.count(`SELECT count(*) FROM escrow.orders o WHERE
		  coalesce((SELECT sum(amount) FROM escrow.payouts p WHERE p.order_id = o.id AND p.status = 'PAID'), 0)
		+ coalesce((SELECT sum(amount) FROM escrow.refunds r WHERE r.order_id = o.id AND r.status = 'REFUNDED'), 0)
		> coalesce((SELECT sum(amount) FROM escrow.payments m WHERE m.order_id = o.id), 0)`); n != 0 {
		return fmt.Errorf("invariant 1: %d orders paid out + refunded more than they received", n)
	}
	if n := e.count(`SELECT count(*) FROM (SELECT 1 FROM escrow.ledger_entries
		GROUP BY txn_group, currency HAVING sum(amount) <> 0) x`); n != 0 {
		return fmt.Errorf("invariant 2: %d unbalanced ledger transactions", n)
	}
	// 3 (S5): a payout has at most one SUCCEEDED command, and every SUCCEEDED
	// command's payout is PAID (one sandbox execution per command_id is the PK).
	if n := e.count(`SELECT count(*) FROM (SELECT payout_id FROM escrow.provider_commands
		WHERE status = 'SUCCEEDED' GROUP BY payout_id HAVING count(*) > 1) x`); n != 0 {
		return fmt.Errorf("invariant 3: %d payouts with more than one succeeded command", n)
	}
	if n := e.count(`SELECT count(*) FROM escrow.provider_commands c JOIN escrow.payouts p ON p.id = c.payout_id
		WHERE c.status = 'SUCCEEDED' AND p.status <> 'PAID'`); n != 0 {
		return fmt.Errorf("invariant 3: %d succeeded commands whose payout is not paid", n)
	}
	for _, id := range orders {
		evs, err := e.store.Events(ctx, id)
		if err != nil {
			return fmt.Errorf("invariant 4: events of %s: %w", id, err)
		}
		if i := VerifyChain(evs); i != -1 {
			return fmt.Errorf("invariant 4: order %s chain broken at event %d", id, i)
		}
	}
	return nil
}

// The chain check must go red on a chain this test broke itself, otherwise
// the invariant above proves nothing.
func TestInvariants_TamperedChainOfOwnOrder_Reported(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, _ := e.funded()
	if err := e.checkInvariants(o.ID); err != nil {
		t.Fatalf("before tampering: %v", err)
	}
	if _, err := e.pool.Exec(ctx, `ALTER TABLE escrow.order_events DISABLE TRIGGER order_events_append_only`); err != nil {
		t.Fatal(err)
	}
	_, err := e.pool.Exec(ctx, `UPDATE escrow.order_events SET actor = 'admin' WHERE order_id = $1 AND seq = 2`, o.ID)
	if _, rerr := e.pool.Exec(ctx, `ALTER TABLE escrow.order_events ENABLE TRIGGER order_events_append_only`); rerr != nil {
		t.Fatal(rerr)
	}
	if err != nil {
		t.Fatal(err)
	}
	err = e.checkInvariants(o.ID)
	if err == nil || !strings.Contains(err.Error(), "invariant 4") || !strings.Contains(err.Error(), o.ID.String()) {
		t.Fatalf("tampered chain: err = %v, want invariant 4 on %s", err, o.ID)
	}
}

// S4: the buyer disputes at the very end of the claim window while the
// auto-complete worker (whose clock is already past it) completes the order.
// The row lock serialises them: exactly one wins, never both. One round in
// three starts both at once; the others give one side a 5 ms head start so
// that both outcomes are exercised (a pure race is almost always won by the
// dispute, which needs no query before taking the lock).
func TestSettle_DisputeRacesAutoComplete_ExactlyOneWins(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	const rounds = 100
	disputeWins, completeWins := 0, 0
	var ids []uuid.UUID
	for i := 0; i < rounds; i++ {
		o, _ := e.funded()
		ids = append(ids, o.ID)
		end := *o.ClaimWindowEndsAt
		buyerSide := NewSettleUsecase(e.store, 100)
		buyerSide.now = at(end.Add(-time.Millisecond)) // still inside the window
		worker := NewSettleUsecase(e.store, 100)
		worker.now = at(end.Add(time.Millisecond)) // already past it

		var disputeDelay, workerDelay time.Duration
		switch i % 3 {
		case 1:
			disputeDelay = 5 * time.Millisecond
		case 2:
			workerDelay = 5 * time.Millisecond
		}
		start := make(chan struct{})
		var wg sync.WaitGroup
		var disputeErr, workerErr error
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			time.Sleep(disputeDelay)
			_, disputeErr = buyerSide.Dispute(ctx, Viewer{AccountID: o.BuyerID}, o.ID,
				"The archive does not build: missing src/ folder", "")
		}()
		go func() {
			defer wg.Done()
			<-start
			time.Sleep(workerDelay)
			for { // drain: other tests may have left due orders in the shared DB
				n, err := worker.AutoCompleteDue(ctx)
				if err != nil || n == 0 {
					workerErr = err
					return
				}
			}
		}()
		close(start)
		wg.Wait()
		if workerErr != nil {
			t.Fatalf("round %d worker: %v", i, workerErr)
		}

		got := e.order(o.ID)
		disputed := len(e.outbox(o.ID, TopicEscrowDisputed))
		completed := len(e.outboxBy(TopicEscrowCompleted, "escrow_id", o.ID))
		switch {
		case disputeErr == nil:
			if got.Status != entity.StatusDisputed || disputed != 1 || completed != 0 {
				t.Fatalf("round %d dispute won: status %s, disputed %d, completed %d", i, got.Status, disputed, completed)
			}
			disputeWins++
		case errors.Is(disputeErr, ErrUsePostReleaseClaim): // 01_DESIGN §4: the late buyer is sent to the claim form
			if got.Status != entity.StatusCompleted || disputed != 0 || completed != 1 {
				t.Fatalf("round %d completion won: status %s, disputed %d, completed %d", i, got.Status, disputed, completed)
			}
			completeWins++
		default:
			t.Fatalf("round %d: unexpected dispute error %v", i, disputeErr)
		}
		evs, _ := e.store.Events(ctx, o.ID)
		if VerifyChain(evs) != -1 {
			t.Fatalf("round %d: chain broken", i)
		}
	}
	t.Logf("S4 over %d rounds: dispute won %d, auto-complete won %d", rounds, disputeWins, completeWins)
	if disputeWins == 0 || completeWins == 0 {
		t.Fatal("both outcomes must occur, otherwise one branch was never checked")
	}
	e.assertInvariants(ids...)
}

// sepayBody is a SePay "money in" webhook body (ADR-037 field set).
func sepayBody(id int64, accountNo, content string, amount int64) []byte {
	b, _ := json.Marshal(map[string]any{
		"id": id, "gateway": "Vietcombank",
		"transactionDate": time.Now().In(time.FixedZone("ICT", 7*3600)).Format("2006-01-02 15:04:05"),
		"accountNumber":   accountNo, "subAccount": "", "code": "", "content": content,
		"transferType": "in", "description": "", "transferAmount": amount, "accumulated": 0,
		"referenceCode": fmt.Sprintf("FT%d", id),
	})
	return b
}

// S6: SePay delivers the same transfer 7 times. Every retry is re-signed with
// a fresh timestamp (ADR-037 E1), copies race and arrive out of order, and the
// last one lands after the buyer already confirmed. The order is funded once.
func TestFund_SePaySameTransferSevenTimesOutOfOrder_FundsOnce(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	const account = "0000000001"
	sp := provider.NewSePay("s6-secret", account)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	body := sepayBody(rand.Int63n(1<<40)+1, account, "CT "+o.OrderCode+" thanh toan", 150000)

	deliver := func(age time.Duration) (FundResult, error) {
		ts := strconv.FormatInt(time.Now().Add(-age).Unix(), 10)
		in, err := sp.Parse(body, sp.Sign(ts, body), ts)
		if err != nil {
			return FundResult{}, err
		}
		return e.funding.Fund(ctx, in)
	}

	ages := []time.Duration{0, 40 * time.Second, 80 * time.Second, 120 * time.Second, 160 * time.Second, 200 * time.Second}
	rand.Shuffle(len(ages), func(i, j int) { ages[i], ages[j] = ages[j], ages[i] })
	results := make([]FundResult, len(ages))
	errs := make([]error, len(ages))
	var wg sync.WaitGroup
	for i, age := range ages {
		wg.Add(1)
		go func(i int, age time.Duration) {
			defer wg.Done()
			results[i], errs[i] = deliver(age)
		}(i, age)
	}
	wg.Wait()
	matched := 0
	for i, r := range results {
		if errs[i] != nil {
			t.Fatalf("delivery %d: %v", i, errs[i])
		}
		switch {
		case r.Match == entity.MatchMatched && !r.Duplicate:
			matched++
		case r.Duplicate:
		default:
			t.Fatalf("delivery %d: %+v", i, r)
		}
	}
	if matched != 1 {
		t.Fatalf("%d of 6 concurrent deliveries funded the order", matched)
	}

	s := NewSettleUsecase(e.store, 100)
	if _, err := s.Confirm(ctx, Viewer{AccountID: o.BuyerID}, o.ID); err != nil {
		t.Fatal(err)
	}
	late, err := deliver(250 * time.Second) // 7th copy, after the order moved on
	if err != nil || !late.Duplicate {
		t.Fatalf("late copy: %+v %v", late, err)
	}

	if got := e.order(o.ID); got.Status != entity.StatusCompleted {
		t.Fatalf("status %s after the late copy", got.Status)
	}
	if n := e.count(`SELECT count(*) FROM escrow.payments WHERE order_id = $1`, o.ID); n != 1 {
		t.Fatalf("%d payments stored", n)
	}
	if n := e.count(`SELECT count(*) FROM escrow.order_events WHERE order_id = $1 AND to_status = 'CLAIM_WINDOW'`, o.ID); n != 1 {
		t.Fatalf("%d funding events", n)
	}
	if n := len(e.outbox(o.ID, TopicPaymentCompleted)); n != 1 {
		t.Fatalf("%d payment.completed events", n)
	}
	e.assertInvariants(o.ID)
}

// S10: money arrives with the wrong amount (short and over). The order is not
// funded, the admin sees a refund to handle, executing it leaves the order
// unpaid and does not undo any purchase, and a correct transfer still funds it.
func TestFund_WrongAmount_AdminRefundsOrderStaysUnpaid(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)

	for _, amount := range []int64{149000, 151000} {
		if res := e.webhook("S10"+uuid.NewString()[:8], amount, o.OrderCode); res.Match != entity.MatchAmountMismatch {
			t.Fatalf("amount %d: %+v", amount, res)
		}
	}
	if got := e.order(o.ID); got.Status != entity.StatusAwaitingPayment {
		t.Fatalf("status %s after mismatched transfers", got.Status)
	}

	queue, err := p.Refunds(ctx, admin, "REQUESTED")
	if err != nil {
		t.Fatal(err)
	}
	var mine []entity.Refund
	for _, r := range queue {
		if r.OrderID != nil && *r.OrderID == o.ID {
			mine = append(mine, r)
		}
	}
	if len(mine) != 2 {
		t.Fatalf("admin queue has %d refunds for the order, want 2", len(mine))
	}
	for i, r := range mine {
		if r.Reason != "amount_mismatch" {
			t.Fatalf("refund reason %q", r.Reason)
		}
		if _, err := p.MarkRefundExecuted(ctx, admin, r.ID, fmt.Sprintf("S10-REF-%d-%s", i, uuid.NewString()[:6])); err != nil {
			t.Fatalf("mark refund %d: %v", i, err)
		}
	}
	if got := e.order(o.ID); got.Status != entity.StatusAwaitingPayment {
		t.Fatalf("refunding a mismatch moved the order to %s", got.Status)
	}
	for _, evt := range e.outbox(o.ID, TopicEscrowRefunded) {
		if evt["revokes_purchase"] == true {
			t.Fatal("a mismatch refund must not revoke a purchase")
		}
	}

	if res := e.webhook("S10"+uuid.NewString()[:8], 150000, o.OrderCode); res.Match != entity.MatchMatched {
		t.Fatalf("correct transfer after mismatches: %+v", res)
	}
	if got := e.order(o.ID); got.Status != entity.StatusClaimWindow {
		t.Fatalf("status %s after the correct transfer", got.Status)
	}
	e.assertInvariants(o.ID)
}

// Invariants after every money path: payout paid to the seller, holdback
// released, dispute refunded to the buyer.
func TestInvariants_AfterPayoutHoldbackAndDisputeRefund_Hold(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()

	o, p := e.completed()
	if _, err := p.SetAccount(ctx, stepUp(o.SellerID), bankIn); err != nil {
		t.Fatal(err)
	}
	if _, err := p.MarkPayoutPaid(ctx, admin, e.payoutID(o.ID, "main"), "INV-MAIN-"+uuid.NewString()[:6]); err != nil {
		t.Fatal(err)
	}
	p.now = later(31 * 24 * time.Hour)
	e.releaseAll(p)
	if _, err := p.MarkPayoutPaid(ctx, admin, e.payoutID(o.ID, "holdback"), "INV-HOLD-"+uuid.NewString()[:6]); err != nil {
		t.Fatal(err)
	}

	d, s := e.funded()
	if _, err := s.Dispute(ctx, Viewer{AccountID: d.BuyerID}, d.ID, "The archive does not build: missing src/ folder", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Resolve(ctx, admin, d.ID, OutcomeFavorBuyer); err != nil {
		t.Fatal(err)
	}
	refundID := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1`, d.ID)
	if _, err := p.MarkRefundExecuted(ctx, admin, refundID, "INV-REF-"+uuid.NewString()[:6]); err != nil {
		t.Fatal(err)
	}
	if got := e.order(d.ID); got.Status != entity.StatusRefunded {
		t.Fatalf("disputed order ended %s", got.Status)
	}
	e.assertInvariants(o.ID, d.ID)
}
