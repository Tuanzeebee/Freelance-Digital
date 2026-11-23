package usecase

import (
	"context"
	"crypto/rand"
	"math/big"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Stats fixtures are written straight into the tables so every timestamp is
// exact; the clawback test goes through the real usecases instead.

func ts(s string) *time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		panic(err)
	}
	return &t
}

var (
	tFunded    = ts("2026-06-10T03:00:00Z")
	tCompleted = ts("2026-06-20T03:00:00Z")
)

// seedOrder inserts an order (8 % fee, no holdback unless set later).
func (e *env) seedOrder(buyer, seller uuid.UUID, cur string, amount int64, status string, funded, completed *time.Time) uuid.UUID {
	e.t.Helper()
	id := uuid.New()
	fee := amount * 8 / 100
	rail, wallet, chain, dest, ref := "FIAT_QR", any(nil), any(nil), any(nil), any(nil)
	if cur == "AVAX_WEI" {
		b := make([]byte, 32)
		_, _ = rand.Read(b)
		rail, wallet, chain, dest, ref = "ONCHAIN_WALLET", buyerW, 43113, treasury, b
	}
	_, err := e.pool.Exec(context.Background(), `INSERT INTO escrow.orders (id, order_code, buyer_id, seller_id,
		asset_id, asset_version, payment_rail, currency, amount, platform_fee, holdback_amount, seller_net,
		payer_wallet, chain_id, destination, chain_ref, verification_level, claim_window_days, holdback_days,
		status, payment_expires_at, funded_at, completed_at)
		VALUES ($1, $2, $3, $4, $5, 1, $6, $7, $8, $9, 0, $10, $11, $12, $13, $14, 'none', 7, 30, $15, now(), $16, $17)`,
		id, "ST"+id.String()[:12], buyer, seller, uuid.New(), rail, cur, amount, fee, amount-fee, wallet, chain, dest, ref,
		status, funded, completed)
	if err != nil {
		e.t.Fatal(err)
	}
	return id
}

func (e *env) seedPayment(orderID *uuid.UUID, amount int64) uuid.UUID {
	e.t.Helper()
	id := uuid.New()
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO escrow.payments (id, order_id, provider,
		provider_txn_id, payment_rail, currency, amount, received_at, match_status, raw_payload_hash)
		VALUES ($1, $2, 'sandbox', $3, 'FIAT_QR', 'VND', $4, now(), 'matched', '\x00')`,
		id, orderID, id.String(), amount); err != nil {
		e.t.Fatal(err)
	}
	return id
}

func (e *env) seedRefund(orderID, paymentID uuid.UUID, amount int64, reason, status string, executed *time.Time) {
	e.t.Helper()
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO escrow.refunds (id, order_id, payment_id,
		currency, amount, reason, status, executed_at) VALUES ($1, $2, $3, 'VND', $4, $5, $6, $7)`,
		uuid.New(), orderID, paymentID, amount, reason, status, executed); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) seedPayout(orderID, seller uuid.UUID, kind string, amount int64, paid *time.Time) {
	e.t.Helper()
	status, account, ref := "SCHEDULED", any(nil), any(nil)
	if paid != nil {
		acc := uuid.New()
		if _, err := e.pool.Exec(context.Background(), `INSERT INTO escrow.payout_accounts (id, seller_id, kind,
			bank_bin, account_number_enc, account_number_last4, account_name, deleted_at)
			VALUES ($1, $2, 'BANK', '970422', '\x01', '6789', 'A', now())`, acc, seller); err != nil {
			e.t.Fatal(err)
		}
		status, account, ref = "PAID", acc, "FT"
	}
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO escrow.payouts (id, order_id, kind, seller_id,
		currency, amount, status, account_id, executed_ref, executed_at) VALUES ($1, $2, $3, $4, 'VND', $5, $6, $7, $8, $9)`,
		uuid.New(), orderID, kind, seller, amount, status, account, ref, paid); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) seedHoldback(orderID uuid.UUID, held, clawed int64, status string) {
	e.t.Helper()
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO escrow.holdbacks (order_id, currency, amount,
		clawed_amount, status, release_at) VALUES ($1, 'VND', $2, $3, $4, now())`, orderID, held, clawed, status); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) stats(account uuid.UUID, r StatsRange) *repository.EscrowStats {
	e.t.Helper()
	if r.Limit == 0 {
		r.Limit = 10
	}
	s, err := e.orders.Stats(context.Background(), Viewer{AccountID: account}, r)
	if err != nil {
		e.t.Fatal(err)
	}
	return s
}

func allTime() StatsRange { return StatsRange{To: time.Now().Add(time.Hour), Limit: 10} }

func atoi(t *testing.T, s string) int64 {
	t.Helper()
	n, ok := new(big.Int).SetString(s, 10)
	if !ok {
		t.Fatalf("not a number: %q", s)
	}
	return n.Int64()
}

func TestEscrowStats_BuyerFlows_SpentRefundedNetCompleted(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	e.seedOrder(b, uuid.New(), "VND", 100000, "COMPLETED", tFunded, tCompleted)
	e.seedOrder(b, uuid.New(), "VND", 200000, "COMPLETED", tFunded, tCompleted)
	lost := e.seedOrder(b, uuid.New(), "VND", 300000, "REFUNDED", tFunded, nil)
	e.seedRefund(lost, e.seedPayment(&lost, 300000), 300000, "dispute_buyer", "REFUNDED", ts("2026-07-01T03:00:00Z"))

	got := e.stats(b, allTime()).Buyer["VND"]
	if got != (repository.BuyerStats{Spent: "600000", Refunded: "300000", NetSpent: "300000", Completed: "300000",
		InEscrow: "0", RefundPending: "0"}) {
		t.Fatalf("%+v", got)
	}
}

func TestEscrowStats_BuyerSnapshots_InEscrowAndRefundPending(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	e.seedOrder(b, uuid.New(), "VND", 100000, "CLAIM_WINDOW", tFunded, nil)
	e.seedOrder(b, uuid.New(), "VND", 200000, "DISPUTED", tFunded, nil)
	p := e.seedOrder(b, uuid.New(), "VND", 400000, "REFUND_PENDING", tFunded, nil)
	e.seedRefund(p, e.seedPayment(&p, 400000), 400000, "dispute_buyer", "REQUESTED", nil)
	// a snapshot ignores the range: an empty range still shows what is held now
	empty := StatsRange{From: ts("2020-01-01T00:00:00Z"), To: *ts("2020-01-01T00:00:00Z")}
	got := e.stats(b, empty).Buyer["VND"]
	if got.InEscrow != "300000" || got.RefundPending != "400000" || got.Refunded != "0" || got.Spent != "0" {
		t.Fatalf("%+v", got)
	}
}

func TestEscrowStats_NonOrderRefunds_Ignored(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	o := e.seedOrder(b, uuid.New(), "VND", 150000, "CLAIM_WINDOW", tFunded, nil)
	e.seedRefund(o, e.seedPayment(&o, 150000), 150000, "duplicate_payment", "REFUNDED", tCompleted)
	e.seedRefund(o, e.seedPayment(&o, 90000), 90000, "amount_mismatch", "REFUNDED", tCompleted)
	e.seedRefund(o, e.seedPayment(&o, 150000), 150000, "license_unavailable", "REQUESTED", nil)
	got := e.stats(b, allTime()).Buyer["VND"]
	if got.Spent != "150000" || got.Refunded != "0" || got.RefundPending != "0" || got.InEscrow != "150000" {
		t.Fatalf("%+v", got)
	}
}

func TestEscrowStats_FailedRefund_Ignored(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	o := e.seedOrder(b, uuid.New(), "VND", 150000, "COMPLETED", tFunded, tCompleted)
	e.seedRefund(o, e.seedPayment(&o, 150000), 5000, "clawback", "FAILED", nil)
	got := e.stats(b, allTime()).Buyer["VND"]
	if got.Refunded != "0" || got.RefundPending != "0" || got.NetSpent != "150000" {
		t.Fatalf("%+v", got)
	}
}

// Real usecases: 150 000 order, holdback 13 800, main payout 124 200.
func TestEscrowStats_PartialClawbacks_FromHoldbackThenReserve(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, p := e.completed()
	for _, amt := range []int64{5000, 20000} {
		if _, err := p.Clawback(ctx, admin, o.ID, big.NewInt(amt)); err != nil {
			t.Fatal(err)
		}
	}
	buyer := e.stats(o.BuyerID, allTime()).Buyer["VND"]
	if buyer.Refunded != "0" || buyer.RefundPending != "25000" {
		t.Fatalf("requested clawbacks are pending, not refunded: %+v", buyer)
	}
	rows, err := e.pool.Query(ctx, `SELECT id FROM escrow.refunds WHERE order_id = $1 AND status = 'REQUESTED'`, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		_ = rows.Scan(&id)
		ids = append(ids, id)
	}
	rows.Close()
	for _, id := range ids {
		if _, err := p.MarkRefundExecuted(ctx, admin, id, "FT"+id.String()[:6]); err != nil {
			t.Fatal(err)
		}
	}
	s := e.stats(o.BuyerID, allTime())
	if b := s.Buyer["VND"]; b.Spent != "150000" || b.Refunded != "25000" || b.NetSpent != "125000" ||
		b.RefundPending != "0" || b.Completed != "150000" {
		t.Fatalf("buyer: %+v", b)
	}
	seller := e.stats(o.SellerID, allTime()).Seller["VND"]
	// holdback fully clawed (13 800), the other 11 200 came from the reserve (A4)
	if seller.ClawedBack != "13800" || seller.Held != "0" || seller.Sales != "138000" || seller.Scheduled != "124200" {
		t.Fatalf("seller: %+v", seller)
	}
	// seller identity: sales = paid_out + scheduled + held holdbacks + clawed_back
	if atoi(t, seller.Sales) != atoi(t, seller.PaidOut)+atoi(t, seller.Scheduled)+0+atoi(t, seller.ClawedBack) {
		t.Fatalf("seller reconciliation: %+v", seller)
	}
}

func TestEscrowStats_PostReleaseClaimRefund_CountsAsRefunded(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	o := e.seedOrder(b, uuid.New(), "VND", 150000, "COMPLETED", tFunded, tCompleted)
	e.seedRefund(o, e.seedPayment(&o, 150000), 6900, "post_release_claim", "REFUNDED", tCompleted)
	if got := e.stats(b, allTime()).Buyer["VND"]; got.Refunded != "6900" || got.NetSpent != "143100" {
		t.Fatalf("%+v", got)
	}
}

func TestEscrowStats_Held_NoDoubleCount(t *testing.T) {
	e := newEnv(t)
	s := uuid.New()
	e.seedOrder(uuid.New(), s, "VND", 100000, "CLAIM_WINDOW", tFunded, nil) // seller_net 92 000
	done := e.seedOrder(uuid.New(), s, "VND", 150000, "COMPLETED", tFunded, tCompleted)
	e.seedHoldback(done, 13800, 0, "HELD")
	e.seedPayout(done, s, "main", 124200, nil)
	got := e.stats(s, allTime()).Seller["VND"]
	if got.Held != "105800" || got.Scheduled != "124200" || got.PaidOut != "0" || got.Sales != "138000" {
		t.Fatalf("%+v", got)
	}
}

func TestEscrowStats_ReconcileBuyer_AllTime(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	e.seedOrder(b, uuid.New(), "VND", 110000, "CLAIM_WINDOW", tFunded, nil)
	e.seedOrder(b, uuid.New(), "VND", 120000, "DISPUTED", tFunded, nil)
	e.seedOrder(b, uuid.New(), "VND", 130000, "COMPLETED", tFunded, tCompleted)
	pend := e.seedOrder(b, uuid.New(), "VND", 140000, "REFUND_PENDING", tFunded, nil)
	e.seedRefund(pend, e.seedPayment(&pend, 140000), 140000, "dispute_buyer", "REQUESTED", nil)
	done := e.seedOrder(b, uuid.New(), "VND", 150000, "REFUNDED", tFunded, nil)
	e.seedRefund(done, e.seedPayment(&done, 150000), 150000, "dispute_buyer", "REFUNDED", tCompleted)
	e.seedOrder(b, uuid.New(), "VND", 999000, "AWAITING_PAYMENT", nil, nil)
	e.seedOrder(b, uuid.New(), "VND", 999000, "CANCELLED", nil, nil)

	r, err := ParseStatsRange("", "", "true", "", time.Now().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	g := e.stats(b, r).Buyer["VND"]
	if atoi(t, g.Spent) != 650000 ||
		atoi(t, g.Spent) != atoi(t, g.InEscrow)+atoi(t, g.Completed)+atoi(t, g.RefundPending)+atoi(t, g.Refunded) {
		t.Fatalf("spent = in_escrow + completed + refund_pending + refunded: %+v", g)
	}
}

func TestEscrowStats_ReconcileSeller_AllTime(t *testing.T) {
	e := newEnv(t)
	s := uuid.New()
	a := e.seedOrder(uuid.New(), s, "VND", 150000, "COMPLETED", tFunded, tCompleted) // released and paid
	e.seedPayout(a, s, "main", 124200, tCompleted)
	e.seedHoldback(a, 13800, 0, "RELEASED")
	e.seedPayout(a, s, "holdback", 13800, tCompleted)
	b := e.seedOrder(uuid.New(), s, "VND", 150000, "COMPLETED", tFunded, tCompleted) // held, main scheduled
	e.seedPayout(b, s, "main", 124200, nil)
	e.seedHoldback(b, 13800, 0, "HELD")
	c := e.seedOrder(uuid.New(), s, "VND", 150000, "COMPLETED", tFunded, tCompleted) // partly clawed
	e.seedPayout(c, s, "main", 124200, tCompleted)
	e.seedHoldback(c, 8800, 5000, "HELD")
	heldHoldbacks := int64(13800 + 8800)

	g := e.stats(s, allTime()).Seller["VND"]
	if atoi(t, g.Sales) != 3*138000 || atoi(t, g.Sales) != atoi(t, g.PaidOut)+atoi(t, g.Scheduled)+heldHoldbacks+atoi(t, g.ClawedBack) {
		t.Fatalf("sales = paid_out + scheduled + held holdbacks + clawed_back: %+v", g)
	}
	if g.Held != "22600" || g.ClawedBack != "5000" {
		t.Fatalf("%+v", g)
	}
}

func TestEscrowStats_MonthBoundaryVN_LocalMonthAndRangeEnd(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	e.seedOrder(b, uuid.New(), "VND", 100000, "CLAIM_WINDOW", ts("2026-10-31T17:30:00Z"), nil) // 00:30 1 Nov VN
	e.seedOrder(b, uuid.New(), "VND", 200000, "CLAIM_WINDOW", ts("2026-10-31T16:59:59Z"), nil) // 23:59:59 31 Oct VN

	s := e.stats(b, allTime())
	months := map[string]string{}
	for _, m := range s.Monthly {
		months[m.Month] = m.Spent
	}
	if months["2026-11"] != "100000" || months["2026-10"] != "200000" {
		t.Fatalf("months: %+v", s.Monthly)
	}
	cut := e.stats(b, StatsRange{From: ts("2026-10-01T00:00:00+07:00"), To: *ts("2026-11-01T00:00:00+07:00")})
	if cut.Buyer["VND"].Spent != "200000" || len(cut.Monthly) != 1 || cut.Monthly[0].Month != "2026-10" {
		t.Fatalf("to is exclusive at VN midnight: %+v", cut)
	}
}

func TestEscrowStats_BuyerAndSellerSameAccount_SidesSeparate(t *testing.T) {
	e := newEnv(t)
	me := uuid.New()
	e.seedOrder(me, uuid.New(), "VND", 100000, "COMPLETED", tFunded, tCompleted)
	e.seedOrder(uuid.New(), me, "VND", 200000, "COMPLETED", tFunded, tCompleted)
	s := e.stats(me, allTime())
	if s.Buyer["VND"].Spent != "100000" || s.Seller["VND"].Sales != "184000" || s.RecentTotal != 2 {
		t.Fatalf("%+v", s)
	}
	sides := map[string]string{}
	for _, r := range s.Recent {
		sides[r.Side] = r.Amount
	}
	if sides["buyer"] != "100000" || sides["seller"] != "184000" {
		t.Fatalf("recent amount is amount for the buyer, seller_net for the seller: %+v", s.Recent)
	}
	if len(s.Monthly) != 1 || s.Monthly[0].Spent != "100000" || s.Monthly[0].Sales != "184000" {
		t.Fatalf("monthly: %+v", s.Monthly)
	}
}

func TestEscrowStats_OtherAccount_SeesNothing(t *testing.T) {
	e := newEnv(t)
	e.seedOrder(uuid.New(), uuid.New(), "VND", 100000, "COMPLETED", tFunded, tCompleted)
	s := e.stats(uuid.New(), allTime())
	if len(s.Buyer)+len(s.Seller)+len(s.Monthly)+len(s.Recent) != 0 || s.RecentTotal != 0 {
		t.Fatalf("%+v", s)
	}
}

func TestEscrowStats_AvaxOrder_OwnCurrencyKey(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	e.seedOrder(b, uuid.New(), "AVAX_WEI", 10000000000000000, "COMPLETED", tFunded, tCompleted)
	e.seedOrder(b, uuid.New(), "VND", 150000, "COMPLETED", tFunded, tCompleted)
	s := e.stats(b, allTime())
	if s.Buyer["AVAX_WEI"].Spent != "10000000000000000" || s.Buyer["VND"].Spent != "150000" {
		t.Fatalf("%+v", s.Buyer)
	}
}

func TestEscrowStats_RecentLimit_TotalAndNewestFirst(t *testing.T) {
	e := newEnv(t)
	b := uuid.New()
	e.seedOrder(b, uuid.New(), "VND", 100000, "CLAIM_WINDOW", ts("2026-06-01T00:00:00Z"), nil)
	newest := e.seedOrder(b, uuid.New(), "VND", 200000, "COMPLETED", ts("2026-06-02T00:00:00Z"), ts("2026-06-09T00:00:00Z"))
	e.seedOrder(b, uuid.New(), "VND", 300000, "CLAIM_WINDOW", ts("2026-06-05T00:00:00Z"), nil)
	e.seedOrder(b, uuid.New(), "VND", 400000, "AWAITING_PAYMENT", nil, nil)
	r := allTime()
	r.Limit = 1
	s := e.stats(b, r)
	if len(s.Recent) != 1 || s.Recent[0].OrderID != newest || s.RecentTotal != 3 ||
		!s.Recent[0].At.Equal(*ts("2026-06-09T00:00:00Z")) {
		t.Fatalf("%+v", s)
	}
}

func TestEscrowStats_NoRows_ZerosAndEmptyArrays(t *testing.T) {
	e := newEnv(t)
	s := e.stats(uuid.New(), allTime())
	if s.Buyer == nil || s.Seller == nil || s.Monthly == nil || s.Recent == nil || s.AsOf.IsZero() {
		t.Fatalf("never null: %+v", s)
	}
}
