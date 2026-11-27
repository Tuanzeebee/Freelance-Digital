package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
)

func pay(t *testing.T, u *SubscriptionUsecase, inv entity.Invoice, amount int64, txn string, at time.Time) {
	t.Helper()
	if err := u.ApplyPayment(context.Background(), PaymentReceived{Provider: "sandbox", TxnID: txn,
		PaymentCode: inv.PaymentCode, AmountVND: amount, ReceivedAt: at}); err != nil {
		t.Fatalf("ApplyPayment: %v", err)
	}
}

type subRow struct {
	plan, status          string
	start, end            time.Time
	graceEnds, remindedAt *time.Time
}

func liveRow(t *testing.T, pool *pgxpool.Pool, acct uuid.UUID) *subRow {
	t.Helper()
	var s subRow
	err := pool.QueryRow(context.Background(), `SELECT plan_code, status, current_period_start, current_period_end,
		grace_ends_at, reminded_at FROM billing.subscriptions WHERE account_id=$1 AND status IN ('active','grace')`, acct).
		Scan(&s.plan, &s.status, &s.start, &s.end, &s.graceEnds, &s.remindedAt)
	if err != nil {
		return nil
	}
	return &s
}

func wallet(t *testing.T, pool *pgxpool.Pool, acct uuid.UUID) entity.Wallet {
	t.Helper()
	var w entity.Wallet
	if err := pool.QueryRow(context.Background(), `SELECT balance, held, period_granted, period_used, period_start, period_end
		FROM billing.credit_wallets WHERE account_id=$1`, acct).Scan(&w.Balance, &w.Held, &w.PeriodGranted, &w.PeriodUsed,
		&w.PeriodStart, &w.PeriodEnd); err != nil {
		t.Fatal(err)
	}
	return w
}

func subtxKinds(t *testing.T, pool *pgxpool.Pool, acct uuid.UUID) map[string]int {
	t.Helper()
	rows, _ := pool.Query(context.Background(), `SELECT kind FROM billing.subscription_transactions WHERE account_id=$1`, acct)
	out := map[string]int{}
	for rows.Next() {
		var k string
		_ = rows.Scan(&k)
		out[k]++
	}
	return out
}

func outboxCount(t *testing.T, pool *pgxpool.Pool, key string, acct uuid.UUID) int {
	t.Helper()
	return countRows(t, pool, `SELECT count(*) FROM billing.outbox WHERE routing_key=$1 AND payload->>'account_id'=$2`, key, acct.String())
}

func TestApplyPayment_NewPlus_ActiveAnd300Credits(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	paidAt := t0.Add(2 * time.Minute)
	pay(t, u, inv, 26000, "T"+uuid.NewString()[:8], paidAt)

	s := liveRow(t, pool, acct)
	if s == nil || s.plan != "plus" || s.status != "active" || !s.start.Equal(paidAt) || !s.end.Equal(paidAt.AddDate(0, 0, 30)) {
		t.Fatalf("sub = %+v", s)
	}
	w := wallet(t, pool, acct)
	if w.Balance != 300 || w.PeriodGranted != 300 || !w.PeriodStart.Equal(paidAt) || !w.PeriodEnd.Equal(s.end) {
		t.Fatalf("wallet = %+v", w)
	}
	got, _ := u.Invoice(context.Background(), acct, inv.ID)
	if got.Status != "paid" || got.PaidAt == nil {
		t.Fatalf("invoice = %+v", got)
	}
	k := subtxKinds(t, pool, acct)
	if k["payment_received"] != 1 || k["activated"] != 1 {
		t.Fatalf("history = %v", k)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.accounts WHERE account_id=$1 AND intro_used_at IS NOT NULL`, acct); n != 1 {
		t.Fatal("intro_used_at not set")
	}
	ev := entitlementEvents(t, pool, acct)
	if last := ev[len(ev)-1]; last["plan"] != "plus" || last["project_limit"] != float64(10) {
		t.Fatalf("last entitlement = %v", last)
	}
	if outboxCount(t, pool, "billing.subscription.activated", acct) != 1 {
		t.Fatal("no billing.subscription.activated")
	}
}

func TestApplyPayment_Redelivered_ActivatesOnce(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	txn := "T" + uuid.NewString()[:8]
	pay(t, u, inv, 26000, txn, t0)
	pay(t, u, inv, 26000, txn, t0)
	if k := subtxKinds(t, pool, acct); k["payment_received"] != 1 || k["activated"] != 1 || k["payment_mismatch"] != 0 {
		t.Fatalf("history = %v", k)
	}
	if w := wallet(t, pool, acct); w.Balance != 300 {
		t.Fatalf("balance = %d", w.Balance)
	}
}

func TestApplyPayment_ExpiredInvoice_StillActivates(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "pro", "new").Invoice
	if _, err := pool.Exec(context.Background(), `UPDATE billing.invoices SET status='expired' WHERE id=$1`, inv.ID); err != nil {
		t.Fatal(err)
	}
	pay(t, u, inv, 520000, "T"+uuid.NewString()[:8], t0.Add(time.Hour))
	if s := liveRow(t, pool, acct); s == nil || s.plan != "pro" {
		t.Fatalf("sub = %+v", s)
	}
}

func TestApplyPayment_VoidInvoice_Mismatch(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	first := checkout(t, u, acct, "plus", "new").Invoice
	checkout(t, u, acct, "pro", "new") // voids the first
	pay(t, u, first, 26000, "T"+uuid.NewString()[:8], t0)
	if s := liveRow(t, pool, acct); s != nil {
		t.Fatalf("a void invoice must not activate: %+v", s)
	}
	if k := subtxKinds(t, pool, acct); k["payment_mismatch"] != 1 {
		t.Fatalf("history = %v", k)
	}
	if outboxCount(t, pool, "billing.payment_mismatch", acct) != 1 {
		t.Fatal("no billing.payment_mismatch event")
	}
}

func TestApplyPayment_WrongAmount_MismatchInvoiceStaysOpen(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	pay(t, u, inv, 25000, "T"+uuid.NewString()[:8], t0)
	got, _ := u.Invoice(context.Background(), acct, inv.ID)
	if got.Status != "open" || liveRow(t, pool, acct) != nil || subtxKinds(t, pool, acct)["payment_mismatch"] != 1 {
		t.Fatalf("invoice=%s sub=%v", got.Status, liveRow(t, pool, acct))
	}
}

func TestApplyPayment_UnknownCode_MismatchWithoutAccount(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	code, _ := NewPaymentCode()
	txn := "T" + uuid.NewString()[:8]
	if err := u.ApplyPayment(context.Background(), PaymentReceived{Provider: "sandbox", TxnID: txn, PaymentCode: code,
		AmountVND: 26000, ReceivedAt: t0}); err != nil {
		t.Fatal(err)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.subscription_transactions
		WHERE provider_txn_id=$1 AND kind='payment_mismatch' AND account_id IS NULL`, txn); n != 1 {
		t.Fatalf("mismatch rows = %d", n)
	}
}

func TestApplyPayment_SecondPaymentOfPaidInvoice_Mismatch(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	pay(t, u, inv, 26000, "T"+uuid.NewString()[:8], t0)
	pay(t, u, inv, 26000, "T"+uuid.NewString()[:8], t0.Add(time.Minute)) // another transfer, same code
	if k := subtxKinds(t, pool, acct); k["activated"] != 1 || k["payment_mismatch"] != 1 {
		t.Fatalf("history = %v", k)
	}
}

func TestApplyPayment_RenewalInGrace_StartsAtOldEnd(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	pay(t, u, checkout(t, u, acct, "plus", "new").Invoice, 26000, "T"+uuid.NewString()[:8], t0)
	oldEnd := t0.AddDate(0, 0, 30)
	if _, err := pool.Exec(context.Background(), `UPDATE billing.subscriptions SET status='grace', grace_ends_at=$2,
		reminded_at=$3 WHERE account_id=$1`, acct, oldEnd.AddDate(0, 0, 3), oldEnd.AddDate(0, 0, -3)); err != nil {
		t.Fatal(err)
	}
	later := NewSubscriptionUsecase(u.store, fixedClock(oldEnd.Add(24*time.Hour)), testQR)
	inv := checkout(t, later, acct, "plus", "renewal").Invoice
	if inv.AmountVND != 130000 || inv.IsIntro {
		t.Fatalf("renewal invoice = %+v", inv)
	}
	pay(t, later, inv, 130000, "T"+uuid.NewString()[:8], oldEnd.Add(25*time.Hour))
	s := liveRow(t, pool, acct)
	if s == nil || s.status != "active" || !s.start.Equal(oldEnd) || !s.end.Equal(oldEnd.AddDate(0, 0, 30)) ||
		s.graceEnds != nil || s.remindedAt != nil {
		t.Fatalf("sub = %+v", s)
	}
	if w := wallet(t, pool, acct); w.Balance != 300 || !w.PeriodEnd.Equal(s.end) {
		t.Fatalf("wallet = %+v", w)
	}
	if subtxKinds(t, pool, acct)["renewed"] != 1 {
		t.Fatal("no renewed history row")
	}
}

func TestApplyPayment_RenewalAfterExpired_StartsNow(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	pay(t, u, checkout(t, u, acct, "plus", "new").Invoice, 26000, "T"+uuid.NewString()[:8], t0)
	inv := checkout(t, u, acct, "plus", "renewal").Invoice // opened while live
	if _, err := pool.Exec(context.Background(), `UPDATE billing.subscriptions SET status='expired' WHERE account_id=$1`, acct); err != nil {
		t.Fatal(err)
	}
	paidAt := t0.AddDate(0, 0, 40)
	pay(t, u, inv, 130000, "T"+uuid.NewString()[:8], paidAt)
	if s := liveRow(t, pool, acct); s == nil || !s.start.Equal(paidAt) || !s.end.Equal(paidAt.AddDate(0, 0, 30)) {
		t.Fatalf("sub = %+v", s)
	}
}

func TestApplyPayment_UpgradePlusToPro_Plus500OnceAndNewPeriod(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	pay(t, u, checkout(t, u, acct, "plus", "new").Invoice, 26000, "T"+uuid.NewString()[:8], t0)
	if _, err := pool.Exec(context.Background(), `UPDATE billing.credit_wallets SET balance=120, period_used=180 WHERE account_id=$1`, acct); err != nil {
		t.Fatal(err)
	}
	upAt := t0.AddDate(0, 0, 10)
	inv := checkout(t, u, acct, "pro", "upgrade").Invoice
	if inv.AmountVND != 520000 {
		t.Fatalf("upgrade invoice = %+v", inv)
	}
	txn := "T" + uuid.NewString()[:8]
	pay(t, u, inv, 520000, txn, upAt)
	pay(t, u, inv, 520000, txn, upAt) // redelivery adds nothing
	s := liveRow(t, pool, acct)
	if s == nil || s.plan != "pro" || !s.start.Equal(upAt) || !s.end.Equal(upAt.AddDate(0, 0, 30)) {
		t.Fatalf("sub = %+v", s)
	}
	w := wallet(t, pool, acct)
	if w.Balance != 620 || w.PeriodGranted != 800 || w.PeriodUsed != 180 || !w.PeriodEnd.Equal(s.end) {
		t.Fatalf("wallet = %+v (want balance 120+500, granted 300+500)", w)
	}
	ev := entitlementEvents(t, pool, acct)
	if last := ev[len(ev)-1]; last["plan"] != "pro" || last["project_limit"] != nil {
		t.Fatalf("last entitlement = %v", last)
	}
	if k := subtxKinds(t, pool, acct); k["upgraded"] != 1 {
		t.Fatalf("history = %v", k)
	}
}

// The Plus intro price is once per account: an old intro invoice left expired (not voided) must
// not buy a second intro-priced period after the first was paid and has lapsed.
func TestApplyPayment_StaleIntroInvoiceAfterIntroUsed_Mismatch(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	stale := checkout(t, u, acct, "plus", "new").Invoice
	if _, err := pool.Exec(context.Background(), `UPDATE billing.invoices SET status='expired' WHERE id=$1`, stale.ID); err != nil {
		t.Fatal(err)
	}
	first := checkout(t, u, acct, "plus", "new").Invoice
	if !stale.IsIntro || !first.IsIntro {
		t.Fatalf("fixture: both invoices must carry the intro price (%v %v)", stale.IsIntro, first.IsIntro)
	}
	pay(t, u, first, 26000, "T"+uuid.NewString()[:8], t0)
	if _, err := pool.Exec(context.Background(), `UPDATE billing.subscriptions SET status='expired' WHERE account_id=$1`, acct); err != nil {
		t.Fatal(err)
	}
	pay(t, u, stale, 26000, "T"+uuid.NewString()[:8], t0.Add(time.Minute))
	if s := liveRow(t, pool, acct); s != nil || subtxKinds(t, pool, acct)["payment_mismatch"] != 1 {
		t.Fatalf("second intro accepted: sub=%+v history=%v", s, subtxKinds(t, pool, acct))
	}
}

func TestApplyPayment_IntroUsedSetOnlyForIntro(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	pay(t, u, checkout(t, u, acct, "pro", "new").Invoice, 520000, "T"+uuid.NewString()[:8], t0)
	if n := countRows(t, pool, `SELECT count(*) FROM billing.accounts WHERE account_id=$1 AND intro_used_at IS NULL`, acct); n != 1 {
		t.Fatal("buying Pro must not use the Plus intro price")
	}
}

func TestApplyPayment_NewInvoiceWhileLive_Mismatch(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	stale := checkout(t, u, acct, "plus", "new").Invoice
	if _, err := pool.Exec(context.Background(), `UPDATE billing.invoices SET status='expired' WHERE id=$1`, stale.ID); err != nil {
		t.Fatal(err)
	}
	pay(t, u, checkout(t, u, acct, "pro", "new").Invoice, 520000, "T"+uuid.NewString()[:8], t0)
	pay(t, u, stale, 26000, "T"+uuid.NewString()[:8], t0.Add(time.Minute)) // an old Plus invoice paid after buying Pro
	if s := liveRow(t, pool, acct); s.plan != "pro" || subtxKinds(t, pool, acct)["payment_mismatch"] != 1 {
		t.Fatalf("sub=%+v history=%v", s, subtxKinds(t, pool, acct))
	}
}

func TestHandlePaymentReceived_BadPayload_Permanent(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	for name, msg := range map[string][]byte{"not json": []byte("{"), "no code": []byte(`{"txn_id":"x","amount_vnd":1}`),
		"no txn": []byte(`{"payment_code":"PVS2222222","amount_vnd":1}`)} {
		if err := u.HandlePaymentReceived(context.Background(), msg); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("%s: err=%v", name, err)
		}
	}
}
