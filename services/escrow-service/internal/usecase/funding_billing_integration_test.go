package usecase

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// ADR-048 §3: a bank transfer for a plan invoice carries a PVS code and no order code. Escrow keeps
// owning the bank webhook (signature, account, dedup) and hands the money to billing-service.

func billingEvents(e *env, txn string) []map[string]any {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT payload FROM escrow.outbox
		WHERE routing_key = 'billing.payment.received' AND payload->>'txn_id' = $1 ORDER BY seq`, txn)
	if err != nil {
		e.t.Fatal(err)
	}
	var out []map[string]any
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			e.t.Fatal(err)
		}
		var m map[string]any
		_ = json.Unmarshal(raw, &m)
		out = append(out, m)
	}
	return out
}

func TestFund_PVSContent_StoredAsBillingAndOneEvent(t *testing.T) {
	e := newEnv(t)
	code := codeWith("PVS", "7K2Q9M")
	txn := "B" + uuid.NewString()[:8]
	revenue := `SELECT count(*) FROM escrow.ledger_entries WHERE account='subscription_revenue' AND amount=-26000`
	before := e.count(revenue)
	res := e.webhook(txn, 26000, "TT goi Plus "+code)
	if res.Match != entity.MatchBilling || res.OrderID != nil || res.Duplicate {
		t.Fatalf("res = %+v", res)
	}
	if n := e.count(`SELECT count(*) FROM escrow.payments WHERE provider_txn_id=$1 AND match_status='billing' AND order_id IS NULL`, txn); n != 1 {
		t.Fatalf("billing payments = %d", n)
	}
	ev := billingEvents(e, txn)
	if len(ev) != 1 || ev[0]["payment_code"] != code || ev[0]["amount_vnd"] != float64(26000) ||
		ev[0]["provider"] != "sandbox" || ev[0]["received_at"] == nil {
		t.Fatalf("events = %v", ev)
	}
	// The bank side stays balanced: the money is owed to plan revenue, not to a buyer or seller.
	if after := e.count(revenue); after != before+1 {
		t.Fatalf("subscription_revenue postings %d -> %d, want +1", before, after)
	}
}

func TestFund_PVSRedelivered_DuplicateNoSecondEvent(t *testing.T) {
	e := newEnv(t)
	code := codeWith("PVS", "8L3R4N")
	txn := "B" + uuid.NewString()[:8]
	e.webhook(txn, 130000, code)
	if res := e.webhook(txn, 130000, code); !res.Duplicate {
		t.Fatalf("second delivery res = %+v, want duplicate", res)
	}
	if ev := billingEvents(e, txn); len(ev) != 1 {
		t.Fatalf("events = %d, want 1", len(ev))
	}
}

func TestFund_FDAAndPVSBoth_OrderWins(t *testing.T) {
	e := newEnv(t)
	offer := e.listed()
	o := e.create(e.buyer(), offer.AssetID, MethodVietQR)
	txn := "B" + uuid.NewString()[:8]
	res := e.webhook(txn, 150000, o.OrderCode+" "+codeWith("PVS", "9M4S5P"))
	if res.Match != entity.MatchMatched || res.OrderID == nil || *res.OrderID != o.ID {
		t.Fatalf("res = %+v", res)
	}
	if ev := billingEvents(e, txn); len(ev) != 0 {
		t.Fatalf("billing events = %d, want 0", len(ev))
	}
}

func TestFund_InvalidPVSChecksum_Unmatched(t *testing.T) {
	e := newEnv(t)
	bad := []byte(codeWith("PVS", "7K2Q9M"))
	bad[9] = map[bool]byte{true: '2', false: '3'}[bad[9] != '2']
	txn := "B" + uuid.NewString()[:8]
	if res := e.webhook(txn, 26000, string(bad)); res.Match != entity.MatchUnmatched {
		t.Fatalf("res = %+v, want unmatched", res)
	}
	if ev := billingEvents(e, txn); len(ev) != 0 {
		t.Fatalf("billing events = %d", len(ev))
	}
}
