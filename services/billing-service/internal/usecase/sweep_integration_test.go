package usecase

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

// plusAccount buys Plus at t0 and returns the account.
func plusAccount(t *testing.T, u *SubscriptionUsecase) uuid.UUID {
	t.Helper()
	acct := uuid.New()
	pay(t, u, checkout(t, u, acct, "plus", "new").Invoice, 26000, "T"+uuid.NewString()[:8], t0)
	return acct
}

func sweepAt(t *testing.T, _ *pgxpool.Pool, u *SubscriptionUsecase, at time.Time) {
	t.Helper()
	if err := NewSubscriptionUsecase(u.store, fixedClock(at), testQR).Sweep(context.Background(), at); err != nil {
		t.Fatal(err)
	}
}

func TestSweep_InvoiceExpired(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	sweepAt(t, pool, u, t0.Add(16*time.Minute))
	if got, _ := u.Invoice(context.Background(), acct, inv.ID); got.Status != "expired" {
		t.Fatalf("status = %s", got.Status)
	}
}

func TestSweep_RenewalDueOnce(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := plusAccount(t, u)
	at := t0.AddDate(0, 0, 27).Add(time.Hour) // 3 days before the end
	sweepAt(t, pool, u, at)
	sweepAt(t, pool, u, at.Add(time.Hour))
	if n := outboxCount(t, pool, "billing.renewal_due", acct); n != 1 {
		t.Fatalf("renewal_due events = %d, want 1", n)
	}
	var amount float64
	if err := pool.QueryRow(context.Background(), `SELECT (payload->>'amount_vnd')::float FROM billing.outbox
		WHERE routing_key='billing.renewal_due' AND payload->>'account_id'=$1`, acct.String()).Scan(&amount); err != nil || amount != 130000 {
		t.Fatalf("amount = %v err=%v (renewal is the full price)", amount, err)
	}
}

func TestSweep_TooEarly_NoReminder(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := plusAccount(t, u)
	sweepAt(t, pool, u, t0.AddDate(0, 0, 26))
	if n := outboxCount(t, pool, "billing.renewal_due", acct); n != 0 {
		t.Fatalf("renewal_due events = %d", n)
	}
}

func TestSweep_RenewOff_NoReminder(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := plusAccount(t, u)
	if err := u.SetRenew(context.Background(), acct, false); err != nil {
		t.Fatal(err)
	}
	sweepAt(t, pool, u, t0.AddDate(0, 0, 28))
	if n := outboxCount(t, pool, "billing.renewal_due", acct); n != 0 {
		t.Fatalf("renewal_due events = %d", n)
	}
}

func TestSweep_ActiveEnded_Grace3Days(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := plusAccount(t, u)
	end := t0.AddDate(0, 0, 30)
	sweepAt(t, pool, u, end.Add(time.Minute))
	s := liveRow(t, pool, acct)
	if s == nil || s.status != "grace" || s.graceEnds == nil || !s.graceEnds.Equal(end.AddDate(0, 0, 3)) {
		t.Fatalf("sub = %+v", s)
	}
	if subtxKinds(t, pool, acct)["grace_started"] != 1 {
		t.Fatal("no grace_started row")
	}
	// Still Plus during grace: the limit does not drop yet.
	if ev := entitlementEvents(t, pool, acct); ev[len(ev)-1]["plan"] != "plus" {
		t.Fatalf("entitlement during grace = %v", ev[len(ev)-1])
	}
}

func TestSweep_GraceEnded_ExpiredFree50AndEntitlement(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := plusAccount(t, u)
	end := t0.AddDate(0, 0, 30)
	sweepAt(t, pool, u, end.Add(time.Minute))
	expiredAt := end.AddDate(0, 0, 3).Add(time.Minute)
	sweepAt(t, pool, u, expiredAt)
	if s := liveRow(t, pool, acct); s != nil {
		t.Fatalf("still live: %+v", s)
	}
	w := wallet(t, pool, acct)
	if w.Balance != 50 || w.PeriodGranted != 50 || !w.PeriodStart.Equal(expiredAt) || !w.PeriodEnd.Equal(expiredAt.AddDate(0, 0, 30)) {
		t.Fatalf("wallet = %+v", w)
	}
	ev := entitlementEvents(t, pool, acct)
	if last := ev[len(ev)-1]; last["plan"] != "free" || last["project_limit"] != float64(3) {
		t.Fatalf("last entitlement = %v", last)
	}
	if outboxCount(t, pool, "billing.subscription.expired", acct) != 1 || subtxKinds(t, pool, acct)["expired"] != 1 {
		t.Fatal("no expired event/history")
	}
	// After expiry the account can buy again; Plus is now full price (intro used).
	if inv := checkout(t, NewSubscriptionUsecase(u.store, fixedClock(expiredAt), testQR), acct, "plus", "new").Invoice; inv.AmountVND != 130000 {
		t.Fatalf("re-buy invoice = %+v", inv)
	}
}

func TestSweep_TwoConcurrent_NoDoubleTransition(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := plusAccount(t, u)
	at := t0.AddDate(0, 0, 30).Add(time.Minute)
	var wg sync.WaitGroup
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_ = NewSubscriptionUsecase(u.store, fixedClock(at), testQR).Sweep(context.Background(), at)
		}()
	}
	wg.Wait()
	if n := subtxKinds(t, pool, acct)["grace_started"]; n != 1 {
		t.Fatalf("grace_started rows = %d, want 1", n)
	}
}

func TestRenew_Toggle_RecordsHistory(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := plusAccount(t, u)
	ctx := context.Background()
	if err := u.SetRenew(ctx, acct, false); err != nil {
		t.Fatal(err)
	}
	if err := u.SetRenew(ctx, acct, false); err != nil { // no-op
		t.Fatal(err)
	}
	if err := u.SetRenew(ctx, acct, true); err != nil {
		t.Fatal(err)
	}
	if k := subtxKinds(t, pool, acct); k["renew_off"] != 1 || k["renew_on"] != 1 {
		t.Fatalf("history = %v", k)
	}
	if err := u.SetRenew(ctx, uuid.New(), false); !errors.Is(err, ErrNoLivePlan) {
		t.Fatalf("free account err=%v, want ErrNoLivePlan", err)
	}
}

func TestHistory_NewestFirstWithAccountRowsOnly(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	acct := plusAccount(t, u)
	items, total, err := u.History(context.Background(), acct, entity.PageQuery{Page: 1, Size: 20})
	if err != nil || total != 2 || len(items) != 2 || items[0].Kind != "activated" || items[1].Kind != "payment_received" {
		t.Fatalf("items=%+v total=%d err=%v", items, total, err)
	}
	items, total, err = u.History(context.Background(), acct, entity.PageQuery{Page: 1, Size: 1, Asc: true})
	if err != nil || total != 2 || len(items) != 1 || items[0].Kind != "payment_received" {
		t.Fatalf("asc items=%+v total=%d err=%v", items, total, err)
	}
	if _, _, err := u.History(context.Background(), acct, entity.PageQuery{Page: 1, Size: 101}); !errors.Is(err, ErrValidation) {
		t.Fatalf("size 101 err=%v, want ErrValidation", err)
	}
}

func TestAdminMismatches_ListAndResolve(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	txn := "T" + uuid.NewString()[:8]
	pay(t, u, inv, 1000, txn, t0) // wrong amount
	list, err := u.Mismatches(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var id int64
	for _, m := range list {
		if m.ProviderTxnID == txn {
			id = m.ID
		}
	}
	if id == 0 {
		t.Fatal("mismatch not listed")
	}
	if err := u.ResolveMismatch(context.Background(), uuid.New(), id, " "); !errors.Is(err, ErrValidation) {
		t.Fatalf("empty note err=%v", err)
	}
	if err := u.ResolveMismatch(context.Background(), uuid.New(), id, "hoàn 1.000 đ qua MB, mã FT123"); err != nil {
		t.Fatal(err)
	}
	if err := u.ResolveMismatch(context.Background(), uuid.New(), id, "again"); !errors.Is(err, ErrAlreadyResolved) {
		t.Fatalf("second resolve err=%v", err)
	}
	list, _ = u.Mismatches(context.Background())
	for _, m := range list {
		if m.ProviderTxnID == txn {
			t.Fatal("resolved mismatch still listed")
		}
	}
	if subtxKinds(t, pool, acct)["mismatch_resolved"] != 1 {
		t.Fatal("no mismatch_resolved row")
	}
}
