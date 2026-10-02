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
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
)

// listedBy lists a new VND 150.000 asset for seller.
func (e *env) listedBy(seller uuid.UUID) entity.Offer {
	e.t.Helper()
	o := entity.Offer{AssetID: uuid.New(), SellerID: seller, AssetVersion: 1, Title: "T",
		PriceVND: big.NewInt(150000), PriceAVAXWei: big.NewInt(1e16), VerificationLevel: "none", Listed: true,
		OccurredAt: time.Now().UTC()}
	if _, err := e.store.UpsertOffer(context.Background(), o); err != nil {
		e.t.Fatal(err)
	}
	return o
}

// paidOn returns a new buyer's funded QR order (CLAIM_WINDOW) on assetID.
func (e *env) paidOn(assetID uuid.UUID) *entity.Order {
	e.t.Helper()
	o := e.create(e.buyer(), assetID, MethodVietQR)
	if res := e.webhook("V"+uuid.NewString()[:8], 150000, o.OrderCode); res.Match != entity.MatchMatched {
		e.t.Fatalf("fund: %+v", res)
	}
	return e.order(o.ID)
}

func enforcedPayload(caseID uuid.UUID, assetID, sellerID uuid.UUID, claim string) []byte {
	b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "case_id": caseID, "case_no": "VR-TEST",
		"kind": "violation", "status": "ENFORCED", "asset_id": assetID, "seller_id": sellerID, "reason": claim,
		"occurred_at": time.Now().UTC()})
	return b
}

// spec test 21 (escrow side): an asset removed for a violation disputes the
// orders still in their window (R7 follows in dispute-service) and pins the
// still-held holdbacks of completed orders; the clawback waits for
// violation.closed (end of the appeal window). Released ones are left alone.
func TestViolationEnforced_DisputesWindowOrdersAndClawsBackHeldHoldbacks(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	s := NewSettleUsecase(e.store, 100)
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	offer := e.listed()
	inWindow := e.paidOn(offer.AssetID)
	held := e.paidOn(offer.AssetID)
	heldThenAdmin := e.paidOn(offer.AssetID)
	released := e.paidOn(offer.AssetID)
	unpaid := e.create(e.buyer(), offer.AssetID, MethodVietQR)
	for _, o := range []*entity.Order{held, heldThenAdmin, released} {
		if _, err := s.Confirm(ctx, Viewer{AccountID: o.BuyerID}, o.ID); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := p.Clawback(ctx, admin, held.ID, big.NewInt(5000)); err != nil { // an earlier partial clawback, holdback still HELD
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.holdbacks SET status = 'RELEASED' WHERE order_id = $1`, released.ID); err != nil {
		t.Fatal(err)
	}
	other := e.paidOn(e.listed().AssetID)

	caseID := uuid.New()
	if err := s.ApplyViolationEnforced(ctx, enforcedPayload(caseID, offer.AssetID, offer.SellerID, "malware")); err != nil {
		t.Fatal(err)
	}
	if got := e.order(inWindow.ID); got.Status != entity.StatusDisputed || got.DisputeReason != "Asset removed for a confirmed violation (VR-TEST)" {
		t.Fatalf("window order: %s %q", got.Status, got.DisputeReason)
	}
	ev := e.outbox(inWindow.ID, TopicEscrowDisputed)
	if len(ev) != 1 || ev[0]["parent_case_id"] != caseID.String() || ev[0]["category"] != "malware" {
		t.Fatalf("escrow.disputed: %v", ev)
	}
	// Enforcement moves no money on completed orders: the held holdback is pinned.
	if e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1`, held.ID) != 1 ||
		e.count(`SELECT count(*) FROM escrow.violation_actions WHERE case_id = $1 AND action = 'clawback_pending'`, caseID) != 2 {
		t.Fatal("held holdbacks pinned, not clawed back yet")
	}
	p.now = later(31 * 24 * time.Hour)
	e.releaseAll(p)
	if e.count(`SELECT count(*) FROM escrow.holdbacks WHERE order_id IN ($1, $2) AND status = 'HELD'`, held.ID, heldThenAdmin.ID) != 2 {
		t.Fatal("a pinned holdback is never released")
	}
	if _, err := p.Clawback(ctx, admin, heldThenAdmin.ID, big.NewInt(13800)); err != nil { // admin empties it meanwhile
		t.Fatal(err)
	}
	if e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1`, released.ID) != 0 ||
		e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1`, other.ID) != 0 ||
		e.order(unpaid.ID).Status != entity.StatusAwaitingPayment || e.order(other.ID).Status != entity.StatusClaimWindow {
		t.Fatal("released holdbacks, other assets and unpaid orders are not touched")
	}

	// spec test 22 (escrow side): redelivery changes nothing.
	if err := s.ApplyViolationEnforced(ctx, enforcedPayload(caseID, offer.AssetID, offer.SellerID, "malware")); err != nil {
		t.Fatal(err)
	}
	if len(e.outbox(inWindow.ID, TopicEscrowDisputed)) != 1 ||
		e.count(`SELECT count(*) FROM escrow.violation_actions WHERE case_id = $1`, caseID) != 3 {
		t.Fatal("violation.enforced redelivered must not dispute or pin twice")
	}

	// Appeal window over: claw back what the payment can still refund
	// (150000 − 5000), holdback first; the emptied one is skipped. Twice = once.
	closed, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "case_id": caseID, "case_no": "VR-TEST"})
	for range 2 {
		if err := s.ApplyViolationClosed(ctx, closed); err != nil {
			t.Fatal(err)
		}
	}
	if e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'clawback' AND amount = 145000`, held.ID) != 1 ||
		e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'clawback'`, held.ID) != 2 ||
		e.count(`SELECT count(*) FROM escrow.holdbacks WHERE order_id = $1 AND status = 'CLAWED_BACK'`, held.ID) != 1 {
		t.Fatal("held holdback must be clawed back once, up to the refundable rest")
	}
	if e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1`, heldThenAdmin.ID) != 1 ||
		e.count(`SELECT count(*) FROM escrow.violation_actions WHERE case_id = $1 AND action = 'clawback_skipped'`, caseID) != 1 ||
		e.count(`SELECT count(*) FROM escrow.violation_actions WHERE case_id = $1 AND action = 'clawed_back'`, caseID) != 1 {
		t.Fatal("an already emptied holdback is skipped")
	}
	if err := s.ApplyViolationClosed(ctx, []byte("{")); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad payload: %v", err)
	}
	// The R7 decision then settles the disputed order the normal way.
	resolved, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "order_id": inWindow.ID,
		"case_id": uuid.NewString(), "outcome": OutcomeFavorBuyer})
	if err := s.ApplyDisputeResolved(ctx, resolved); err != nil || e.order(inWindow.ID).Status != entity.StatusRefundPending {
		t.Fatalf("R7 favor_buyer: %v %s", err, e.order(inWindow.ID).Status)
	}
	if e.ledger(held.ID, entity.AccountBuyerRefundable) != -150000 {
		t.Fatal("ledger: the buyer is owed the whole payment")
	}
}

func TestViolationEnforced_ConcurrentDeliveries_ActOnce(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	s := NewSettleUsecase(e.store, 100)
	offer := e.listed()
	o := e.paidOn(offer.AssetID)
	payload := enforcedPayload(uuid.New(), offer.AssetID, offer.SellerID, "copyright")
	var wg sync.WaitGroup
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := s.ApplyViolationEnforced(ctx, payload); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if len(e.outbox(o.ID, TopicEscrowDisputed)) != 1 {
		t.Fatal("one system dispute per order")
	}
}

func TestViolationEnforced_BadPayload_Permanent(t *testing.T) {
	e := newEnv(t)
	s := NewSettleUsecase(e.store, 100)
	for _, p := range [][]byte{[]byte("{"), enforcedPayload(uuid.New(), uuid.Nil, uuid.New(), "")} {
		if err := s.ApplyViolationEnforced(context.Background(), p); !errors.Is(err, queue.ErrPermanent) {
			t.Fatalf("%s: %v", p, err)
		}
	}
	b, _ := json.Marshal(map[string]any{"case_id": "x", "asset_id": uuid.NewString(), "case_no": "VR", "reason": "fraud"})
	if err := s.ApplyViolationEnforced(context.Background(), b); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad case id: %v", err)
	}
}

// M05 D5b: a seller with an enforced violation keeps RiskHoldbackBps back on new orders.
func TestSellerRisk_RaisesHoldbackOnNewOrders(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	e.orders.cfg.RiskHoldbackBps = 3000
	seller := uuid.New()
	before := e.paidOn(e.listedBy(seller).AssetID)
	risk := func(tier int) []byte {
		b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "seller_id": seller, "tier": tier,
			"case_id": uuid.NewString(), "case_no": "VR-1", "strike_severity": 3})
		return b
	}
	for range 2 { // redelivery
		if err := e.orders.ApplySellerRisk(ctx, risk(1)); err != nil {
			t.Fatal(err)
		}
	}
	after := e.paidOn(e.listedBy(seller).AssetID)
	if before.HoldbackAmount.Int64() != 13800 || after.HoldbackAmount.Int64() != 41400 {
		t.Fatalf("holdback before/after: %s %s", before.HoldbackAmount, after.HoldbackAmount)
	}
	if n := e.paidOn(e.listed().AssetID); n.HoldbackAmount.Int64() != 13800 {
		t.Fatal("other sellers keep the policy holdback")
	}
	if err := e.orders.ApplySellerRisk(ctx, risk(0)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("tier 0: %v", err)
	}
	if err := e.orders.ApplySellerRisk(ctx, []byte("{")); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad payload: %v", err)
	}
	if tier, _ := e.store.SellerRiskTier(ctx, seller); tier != 1 {
		t.Fatalf("tier %d", tier)
	}
}

// Phase 8: overturned on appeal → pinned holdbacks are released untouched
// (the release job pays them again) and the seller's tier is reset.
func TestViolationRestored_ReleasesPinsAndResetsTier(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	s := NewSettleUsecase(e.store, 100)
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	offer := e.listed()
	o := e.paidOn(offer.AssetID)
	if _, err := s.Confirm(ctx, Viewer{AccountID: o.BuyerID}, o.ID); err != nil {
		t.Fatal(err)
	}
	caseID := uuid.New()
	if err := s.ApplyViolationEnforced(ctx, enforcedPayload(caseID, offer.AssetID, offer.SellerID, "malware")); err != nil {
		t.Fatal(err)
	}
	risk, _ := json.Marshal(map[string]any{"seller_id": offer.SellerID, "tier": 1, "case_id": caseID})
	if err := e.orders.ApplySellerRisk(ctx, risk); err != nil {
		t.Fatal(err)
	}
	restored := func(tier any) []byte {
		b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "case_id": caseID, "case_no": "VR-TEST",
			"seller_id": offer.SellerID, "seller_tier": tier})
		return b
	}
	for range 2 {
		if err := s.ApplyViolationRestored(ctx, restored(0)); err != nil {
			t.Fatal(err)
		}
	}
	if e.count(`SELECT count(*) FROM escrow.violation_actions WHERE case_id = $1 AND action = 'clawback_skipped'`, caseID) != 1 {
		t.Fatal("the pin is released")
	}
	if tier, _ := e.store.SellerRiskTier(ctx, offer.SellerID); tier != 0 {
		t.Fatalf("tier reset to 0, got %d", tier)
	}
	closed, _ := json.Marshal(map[string]any{"case_id": caseID, "case_no": "VR-TEST"})
	if err := s.ApplyViolationClosed(ctx, closed); err != nil || e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1`, o.ID) != 0 {
		t.Fatalf("nothing to claw back after a restore: %v", err)
	}
	p.now = later(31 * 24 * time.Hour)
	e.releaseAll(p)
	if e.count(`SELECT count(*) FROM escrow.holdbacks WHERE order_id = $1 AND status = 'RELEASED'`, o.ID) != 1 {
		t.Fatal("the released pin lets the holdback be paid out")
	}
	for _, bad := range [][]byte{[]byte("{"), restored(nil), restored(-1)} {
		if err := s.ApplyViolationRestored(ctx, bad); !errors.Is(err, queue.ErrPermanent) {
			t.Fatalf("%s: %v", bad, err)
		}
	}
}
