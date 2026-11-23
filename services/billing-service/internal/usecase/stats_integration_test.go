package usecase

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

func ts(s string) *time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		panic(err)
	}
	return &t
}

type statsFx struct {
	t    *testing.T
	pool *pgxpool.Pool
	u    *AccountUsecase
	id   uuid.UUID
}

func newStatsFx(t *testing.T) *statsFx {
	store, pool := newTestStore(t)
	f := &statsFx{t: t, pool: pool, u: NewAccountUsecase(store, time.Now), id: uuid.New()}
	f.exec(`INSERT INTO billing.accounts (account_id) VALUES ($1)`, f.id)
	return f
}

func (f *statsFx) exec(sql string, args ...any) {
	f.t.Helper()
	if _, err := f.pool.Exec(context.Background(), sql, args...); err != nil {
		f.t.Fatal(err)
	}
}

func (f *statsFx) invoice(rail, status string, amount int64, paid *time.Time) {
	f.t.Helper()
	id := uuid.New()
	f.exec(`INSERT INTO billing.invoices (id, number, account_id, idempotency_key, kind, plan_code, rail, amount_vnd,
		status, expires_at, paid_at) VALUES ($1, $2, $3, $4, 'new', 'plus', $5, $6, $7, now(), $8)`,
		id, "T-"+id.String()[:13], f.id, id.String(), rail, amount, status, paid)
}

// generation holds cost credits and then commits ("commit"), releases ("release") or keeps holding ("").
func (f *statsFx) generation(cost int, end string, at *time.Time) {
	f.t.Helper()
	g := uuid.New()
	f.exec(`INSERT INTO billing.ai_generations (id, account_id, idempotency_key, action, cost, input_hash, status)
		VALUES ($1, $2, $3, (SELECT code FROM billing.ai_actions LIMIT 1), $4, $5, 'pending')`, g, f.id, g.String(), cost, []byte{0})
	f.exec(`INSERT INTO billing.credit_transactions (account_id, kind, amount, generation_id, created_at)
		VALUES ($1, 'hold', $2, $3, $4)`, f.id, -cost, g, at.Add(-time.Minute))
	switch end {
	case "commit":
		f.exec(`INSERT INTO billing.credit_transactions (account_id, kind, amount, generation_id, created_at)
			VALUES ($1, 'commit', 0, $2, $3)`, f.id, g, at)
	case "release":
		f.exec(`INSERT INTO billing.credit_transactions (account_id, kind, amount, generation_id, created_at)
			VALUES ($1, 'release', $2, $3, $4)`, f.id, cost, g, at)
	}
}

func (f *statsFx) stats(account uuid.UUID, r StatsRange) *repository.BillingStats {
	f.t.Helper()
	if r.Limit == 0 {
		r.Limit = 10
	}
	s, err := f.u.Stats(context.Background(), account, r)
	if err != nil {
		f.t.Fatal(err)
	}
	return s
}

func everything() StatsRange { return StatsRange{To: time.Now().Add(time.Hour)} }

func TestBillingStats_VietqrPaidCounted_StripeListedNotCounted(t *testing.T) {
	f := newStatsFx(t)
	f.invoice("vietqr", "paid", 130000, ts("2026-10-05T03:00:00Z"))
	f.invoice("stripe", "paid", 520000, ts("2026-10-06T03:00:00Z"))
	s := f.stats(f.id, everything())
	if s.PaidVND != 130000 || len(s.Monthly) != 1 || s.Monthly[0].PaidVND != 130000 {
		t.Fatalf("%+v", s)
	}
	if s.RecentTotal != 2 || len(s.Recent) != 2 || s.Recent[0].Rail != "stripe" || s.Recent[1].Rail != "vietqr" {
		t.Fatalf("recent lists both rails, newest first: %+v", s.Recent)
	}
}

func TestBillingStats_OpenVoidExpired_Ignored(t *testing.T) {
	f := newStatsFx(t)
	f.invoice("vietqr", "void", 130000, nil)
	f.invoice("vietqr", "expired", 130000, nil)
	f.invoice("vietqr", "open", 130000, nil)
	if s := f.stats(f.id, everything()); s.PaidVND != 0 || s.RecentTotal != 0 || len(s.Recent) != 0 {
		t.Fatalf("%+v", s)
	}
}

func TestBillingStats_CommittedCounted_ReleasedAndHeldNot(t *testing.T) {
	f := newStatsFx(t)
	f.generation(15, "commit", ts("2026-10-05T03:00:00Z"))
	f.generation(50, "release", ts("2026-10-05T03:00:00Z"))
	f.generation(15, "", ts("2026-10-05T03:00:00Z"))
	if s := f.stats(f.id, everything()); s.CreditsUsed != 15 {
		t.Fatalf("%+v", s)
	}
}

func TestBillingStats_CreditsDatedByCommit(t *testing.T) {
	f := newStatsFx(t)
	f.generation(15, "commit", ts("2026-10-31T17:00:00Z")) // held 23:59 VN, committed 00:00 1 Nov VN
	oct := StatsRange{From: ts("2026-10-01T00:00:00+07:00"), To: *ts("2026-11-01T00:00:00+07:00")}
	nov := StatsRange{From: ts("2026-11-01T00:00:00+07:00"), To: *ts("2026-12-01T00:00:00+07:00")}
	if a, b := f.stats(f.id, oct).CreditsUsed, f.stats(f.id, nov).CreditsUsed; a != 0 || b != 15 {
		t.Fatalf("october %d, november %d", a, b)
	}
}

func TestBillingStats_MonthBoundaryVN_LocalMonthAndRangeEnd(t *testing.T) {
	f := newStatsFx(t)
	f.invoice("vietqr", "paid", 130000, ts("2026-10-31T17:30:00Z")) // 00:30 1 Nov VN
	f.invoice("vietqr", "paid", 520000, ts("2026-10-31T16:59:59Z")) // 23:59:59 31 Oct VN
	months := map[string]int64{}
	for _, m := range f.stats(f.id, everything()).Monthly {
		months[m.Month] = m.PaidVND
	}
	if months["2026-11"] != 130000 || months["2026-10"] != 520000 {
		t.Fatalf("%v", months)
	}
	cut := f.stats(f.id, StatsRange{From: ts("2026-10-01T00:00:00+07:00"), To: *ts("2026-11-01T00:00:00+07:00")})
	if cut.PaidVND != 520000 || cut.RecentTotal != 1 {
		t.Fatalf("to is exclusive at VN midnight: %+v", cut)
	}
}

func TestBillingStats_PlanFromLiveSubscription(t *testing.T) {
	f := newStatsFx(t)
	f.exec(`INSERT INTO billing.subscriptions (id, account_id, plan_code, rail, status, current_period_start, current_period_end)
		VALUES ($1, $2, 'pro', 'vietqr', 'grace', now() - interval '31 days', now() - interval '1 day')`, uuid.New(), f.id)
	if s := f.stats(f.id, everything()); s.PlanCode != "pro" {
		t.Fatalf("%+v", s)
	}
}

func TestBillingStats_OtherAccount_SeesNothing(t *testing.T) {
	f := newStatsFx(t)
	f.invoice("vietqr", "paid", 130000, ts("2026-10-05T03:00:00Z"))
	f.generation(15, "commit", ts("2026-10-05T03:00:00Z"))
	other := newStatsFx(t)
	if s := other.stats(other.id, everything()); s.PaidVND != 0 || s.CreditsUsed != 0 || s.RecentTotal != 0 {
		t.Fatalf("%+v", s)
	}
}

func TestBillingStats_NoAccountRow_ZerosFree(t *testing.T) {
	f := newStatsFx(t)
	never := uuid.New()
	s := f.stats(never, everything())
	if s.PlanCode != "free" || s.PaidVND != 0 || s.Monthly == nil || s.Recent == nil || s.AsOf.IsZero() {
		t.Fatalf("%+v", s)
	}
	var n int
	_ = f.pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.accounts WHERE account_id = $1`, never).Scan(&n)
	if n != 0 {
		t.Fatal("a read must not create the account")
	}
}
