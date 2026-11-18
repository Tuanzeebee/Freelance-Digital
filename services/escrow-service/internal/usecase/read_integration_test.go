package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

func TestTimeline_ParticipantsSeeEventsAndMoney(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, _ := e.completed()

	tl, err := e.orders.Timeline(ctx, Viewer{AccountID: o.SellerID}, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	if tl.Status != "COMPLETED" || len(tl.Events) != 3 || tl.Events[2].ToStatus != "COMPLETED" || tl.Events[2].Actor != "buyer" {
		t.Fatalf("events: %+v", tl)
	}
	kinds := map[string]TimelineMoney{}
	for _, m := range tl.Money {
		kinds[m.Kind] = m
	}
	if kinds["payment"].Detail != "matched" || kinds["payment"].Amount != "150000" ||
		kinds["payout_main"].Amount != "124200" || kinds["payout_main"].Status != "SCHEDULED" ||
		kinds["holdback"].Amount != "13800" || kinds["holdback"].Status != "HELD" {
		t.Fatalf("money: %+v", tl.Money)
	}
	if _, err := e.orders.Timeline(ctx, admin, o.ID); err != nil {
		t.Fatalf("admin: %v", err)
	}
	if _, err := e.orders.Timeline(ctx, e.buyer(), o.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
	if _, err := e.orders.Timeline(ctx, admin, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown order: %v", err)
	}
}

func TestSummary_BuyerAndSellerPositionsPerCurrency(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, _ := e.completed()

	s, err := e.orders.Summary(ctx, Viewer{AccountID: o.SellerID})
	if err != nil {
		t.Fatal(err)
	}
	if len(s.AsBuyer) != 0 || len(s.AsSeller) != 1 {
		t.Fatalf("seller only: %+v", s)
	}
	if got := s.AsSeller[0]; got.Currency != "VND" || got.Completed != 1 || got.InEscrow != "0" ||
		got.HoldbackHeld != "13800" || got.PayoutScheduled != "124200" || got.PaidOut != "0" {
		t.Fatalf("seller: %+v", got)
	}
	s, _ = e.orders.Summary(ctx, Viewer{AccountID: o.BuyerID})
	if got := s.AsBuyer[0]; len(s.AsSeller) != 0 || got.Completed != 1 || got.CompletedAmount != "150000" || got.InEscrow != "0" {
		t.Fatalf("buyer: %+v", s)
	}
	s, _ = e.orders.Summary(ctx, e.buyer())
	if s.AsBuyer == nil || s.AsSeller == nil || len(s.AsBuyer)+len(s.AsSeller) != 0 {
		t.Fatalf("no orders -> empty lists, not null: %+v", s)
	}
}

func TestMine_StatusFilter(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, _ := e.completed()
	b := Viewer{AccountID: o.BuyerID}
	if got, _ := e.orders.Mine(ctx, b, false, nil, entity.StatusCompleted); len(got) != 1 || got[0].Order.ID != o.ID {
		t.Fatalf("COMPLETED: %v", got)
	}
	if got, _ := e.orders.Mine(ctx, b, false, nil, entity.StatusClaimWindow); len(got) != 0 {
		t.Fatalf("CLAIM_WINDOW: %v", got)
	}
	if _, err := e.orders.Mine(ctx, b, false, nil, "PAID"); !errors.Is(err, ErrValidation) {
		t.Fatalf("unknown status: %v", err)
	}
}

// spec test 26: the research dataset carries the experiment variables and no
// real account, asset or payment identifier.
func TestResearchDataset_VariablesWithoutIdentifiers(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	done, _ := e.completed()
	disp, s := e.funded()
	if _, err := s.Dispute(ctx, Viewer{AccountID: disp.BuyerID}, disp.ID, "The archive does not build at all", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Resolve(ctx, admin, disp.ID, "favor_buyer"); err != nil {
		t.Fatal(err)
	}
	unpaid := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)

	ref := func(id uuid.UUID) string { h := sha256.Sum256([]byte(id.String())); return hex.EncodeToString(h[:]) }
	row := func(id uuid.UUID) (bucket, status, by, outcome string, disputed bool, n int) {
		t.Helper()
		err := e.pool.QueryRow(ctx, `SELECT amount_bucket, final_status, coalesce(completed_by,''),
				coalesce(dispute_outcome,''), disputed, count(*) OVER ()
			FROM escrow.research_dataset WHERE order_ref = $1`, ref(id)).Scan(&bucket, &status, &by, &outcome, &disputed, &n)
		if err != nil {
			t.Fatalf("row for %s: %v", id, err)
		}
		return
	}
	if b, st, by, out, d, n := row(done.ID); n != 1 || b != "vnd_100k_500k" || st != "COMPLETED" || by != "buyer" || out != "" || d {
		t.Fatalf("completed order: %s %s %s %q %v", b, st, by, out, d)
	}
	if _, st, by, out, d, _ := row(disp.ID); st != "REFUND_PENDING" || by != "" || out != "favor_buyer" || !d {
		t.Fatalf("disputed order: %s %q %s %v", st, by, out, d)
	}
	if e.count(`SELECT count(*) FROM escrow.research_dataset WHERE order_ref = $1`, ref(unpaid.ID)) != 0 {
		t.Fatal("unpaid orders are not in the dataset")
	}

	if n := e.count(`SELECT count(*) FROM information_schema.columns WHERE table_schema = 'escrow'
		AND table_name = 'research_dataset' AND (column_name LIKE '%\_id' OR column_name LIKE '%wallet%'
		OR column_name LIKE '%account%' OR column_name LIKE '%code%')`); n != 0 {
		t.Fatalf("%d identifier-like columns in research_dataset", n)
	}
	rows, err := e.pool.Query(ctx, `SELECT row_to_json(r)::text FROM escrow.research_dataset r`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	secrets := []string{}
	for _, o := range []*entity.Order{done, disp} {
		secrets = append(secrets, o.ID.String(), o.BuyerID.String(), o.SellerID.String(), o.AssetID.String(), o.OrderCode)
	}
	for rows.Next() {
		var js string
		if err := rows.Scan(&js); err != nil {
			t.Fatal(err)
		}
		for _, s := range secrets {
			if strings.Contains(js, s) {
				t.Fatalf("research_dataset leaks %s: %s", s, js)
			}
		}
	}
}

func TestOpsStats_ReflectsQueues(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	before, err := e.store.OpsStats(ctx)
	if err != nil {
		t.Fatal(err)
	}
	e.webhook("OPS"+uuid.NewString()[:8], 50000, "no order code here")
	e.completed()
	after, err := e.store.OpsStats(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if after.Unmatched != before.Unmatched+1 || after.PayoutsScheduled != before.PayoutsScheduled+1 ||
		after.OutboxBacklog <= before.OutboxBacklog || after.AnchorLag <= 0 || after.PayoutOldest < 0 {
		t.Fatalf("before %+v after %+v", before, after)
	}
}

// ADR-053: the buyer of a COMPLETED order sees what they may still claim.
func TestOrderView_TreasuryWalletCompleted_BlockedByRail(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	o := e.create(b, e.listed().AssetID, MethodFujiNative)
	if err := e.chainConfirmed(o, tx64(uuid.NewString()[:8]), buyerW, o.Amount.String()); err != nil {
		t.Fatal(err)
	}
	if _, err := NewSettleUsecase(e.store, 100).Confirm(ctx, b, o.ID); err != nil {
		t.Fatal(err)
	}
	v, err := e.orders.Get(ctx, b, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	if v.ClaimsAfterRelease || v.PostRelease.Available || v.PostRelease.Blocked != ClaimBlockedRail {
		t.Fatalf("view = %+v", v.PostRelease)
	}
}

func TestOrderView_CompletedBuyer_HasPostRelease(t *testing.T) {
	e := newEnv(t)
	o, _ := e.completed()
	v, err := e.orders.Get(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	pr := v.PostRelease
	if pr == nil || !pr.Available || pr.ClaimDays != 14 || pr.MaxAmount.Int64() != 13800 || pr.Claim != nil ||
		!pr.Deadline.Equal(o.CompletedAt.AddDate(0, 0, 14)) {
		t.Fatalf("post_release = %+v", pr)
	}
}

func TestOrderView_Seller_NoPostRelease(t *testing.T) {
	e := newEnv(t)
	o, _ := e.completed()
	v, err := e.orders.Get(context.Background(), Viewer{AccountID: o.SellerID}, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	if v.PostRelease != nil {
		t.Fatalf("seller must not see post_release: %+v", v.PostRelease)
	}
	f, _ := e.funded()
	if v, _ := e.orders.Get(context.Background(), Viewer{AccountID: f.BuyerID}, f.ID); v.PostRelease != nil {
		t.Fatal("an order still in its claim window has no post_release block")
	}
}

func TestOrderView_AfterClaim_ShowsClaimNotAvailable(t *testing.T) {
	e := newEnv(t)
	o, _ := e.claimed()
	v, err := e.orders.Get(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	pr := v.PostRelease
	if pr == nil || pr.Available || pr.Claim == nil || pr.Claim.Status != entity.ClaimOpen || pr.Claim.RequestedAmount.Int64() != 13800 {
		t.Fatalf("post_release = %+v", pr)
	}
}
