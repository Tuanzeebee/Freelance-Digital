package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Integration tests run against a real, migrated Postgres (TEST_DATABASE_URL); fresh random ids
// per test, so they share the dev database.
func newTestStore(t *testing.T) (*repository.Store, *pgxpool.Pool) {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return repository.NewStore(pool), pool
}

var t0 = time.Date(2026, 11, 14, 8, 0, 0, 0, time.UTC)

func fixedClock(at time.Time) func() time.Time { return func() time.Time { return at } }

func body(t *testing.T, v any) []byte {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// entitlementEvents returns the billing.entitlement.changed payloads of account id, oldest first.
func entitlementEvents(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) []map[string]any {
	t.Helper()
	rows, err := pool.Query(context.Background(), `SELECT payload FROM billing.outbox
		WHERE routing_key = 'billing.entitlement.changed' AND payload->>'account_id' = $1 ORDER BY seq`, id.String())
	if err != nil {
		t.Fatal(err)
	}
	var out []map[string]any
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			t.Fatal(err)
		}
		var m map[string]any
		if err := json.Unmarshal(raw, &m); err != nil {
			t.Fatal(err)
		}
		out = append(out, m)
	}
	return out
}

func countRows(t *testing.T, pool *pgxpool.Pool, q string, args ...any) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), q, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestAccountUsecase_OnRegistered_Twice_OneWalletOneGrant(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	msg := body(t, map[string]any{"account_id": id, "email": "a@example.com", "role": "CLIENT", "at": t0})
	for i := 0; i < 2; i++ {
		if err := u.HandleRegistered(context.Background(), msg); err != nil {
			t.Fatal(err)
		}
	}
	var balance, granted int
	var start, end time.Time
	if err := pool.QueryRow(context.Background(), `SELECT balance, period_granted, period_start, period_end
		FROM billing.credit_wallets WHERE account_id = $1`, id).Scan(&balance, &granted, &start, &end); err != nil {
		t.Fatal(err)
	}
	if balance != 50 || granted != 50 || !start.Equal(t0) || !end.Equal(t0.AddDate(0, 0, 30)) {
		t.Errorf("wallet balance=%d granted=%d %v..%v", balance, granted, start, end)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_transactions
		WHERE account_id=$1 AND kind='grant' AND reason='free_monthly' AND amount=50`, id); n != 1 {
		t.Errorf("grants = %d, want 1", n)
	}
	ev := entitlementEvents(t, pool, id)
	if len(ev) != 1 || ev[0]["plan"] != "free" || ev[0]["project_limit"] != float64(3) || ev[0]["overflow_grace_days"] != float64(7) {
		t.Errorf("entitlement events = %v", ev)
	}
}

func TestAccountUsecase_OnKYCReviewed_Verified_PublishesLimit5(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	// No registered event first: an account older than billing-service is created on the spot.
	if err := u.HandleKYCReviewed(context.Background(), body(t, map[string]any{"account_id": id, "kyc_status": "verified", "at": t0})); err != nil {
		t.Fatal(err)
	}
	ev := entitlementEvents(t, pool, id)
	if len(ev) == 0 || ev[len(ev)-1]["project_limit"] != float64(5) {
		t.Fatalf("events = %v, want last project_limit 5", ev)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_wallets WHERE account_id=$1 AND balance=50`, id); n != 1 {
		t.Errorf("lazily created wallet missing")
	}
}

func TestAccountUsecase_OnKYCReviewed_Rejected_NoEvent(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = u.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	before := len(entitlementEvents(t, pool, id))
	if err := u.HandleKYCReviewed(context.Background(), body(t, map[string]any{"account_id": id, "kyc_status": "rejected"})); err != nil {
		t.Fatal(err)
	}
	if after := len(entitlementEvents(t, pool, id)); after != before {
		t.Errorf("events %d -> %d, want unchanged", before, after)
	}
}

func TestAccountUsecase_OnKYCReviewed_VerifiedTwice_OneEvent(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = u.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	for i := 0; i < 2; i++ {
		if err := u.HandleKYCReviewed(context.Background(), body(t, map[string]any{"account_id": id, "kyc_status": "verified"})); err != nil {
			t.Fatal(err)
		}
	}
	if ev := entitlementEvents(t, pool, id); len(ev) != 2 { // registered + one change
		t.Errorf("events = %d, want 2", len(ev))
	}
}

func TestAccountUsecase_OnProfileCompleteness_AfterKYC_PublishesLimit7(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = u.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	_ = u.HandleKYCReviewed(context.Background(), body(t, map[string]any{"account_id": id, "kyc_status": "verified"}))
	if err := u.HandleProfileCompleteness(context.Background(), body(t, map[string]any{"account_id": id, "complete": true})); err != nil {
		t.Fatal(err)
	}
	ev := entitlementEvents(t, pool, id)
	if ev[len(ev)-1]["project_limit"] != float64(7) {
		t.Fatalf("last limit = %v, want 7", ev[len(ev)-1]["project_limit"])
	}
	// Losing completeness takes the bonus back.
	_ = u.HandleProfileCompleteness(context.Background(), body(t, map[string]any{"account_id": id, "complete": false}))
	ev = entitlementEvents(t, pool, id)
	if ev[len(ev)-1]["project_limit"] != float64(5) {
		t.Fatalf("after incomplete limit = %v, want 5", ev[len(ev)-1]["project_limit"])
	}
}

func TestAccountUsecase_BadPayload_Permanent(t *testing.T) {
	store, _ := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	for name, msg := range map[string][]byte{
		"not json": []byte("{"), "no id": []byte(`{"kyc_status":"verified"}`), "bad id": []byte(`{"account_id":"x"}`),
	} {
		if err := u.HandleKYCReviewed(context.Background(), msg); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("%s: err=%v, want ErrPermanent", name, err)
		}
	}
}

func TestEntitlement_VersionIncreases(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = u.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	_ = u.HandleKYCReviewed(context.Background(), body(t, map[string]any{"account_id": id, "kyc_status": "verified"}))
	ev := entitlementEvents(t, pool, id)
	if len(ev) != 2 || !(ev[1]["version"].(float64) > ev[0]["version"].(float64)) {
		t.Fatalf("versions not increasing: %v", ev)
	}
}

func TestWalletUsecase_Rollover_ExpiresBalanceKeepsHeld(t *testing.T) {
	store, pool := newTestStore(t)
	acc := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = acc.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	if _, err := pool.Exec(context.Background(), `UPDATE billing.credit_wallets SET balance=30, held=15, period_used=5
		WHERE account_id=$1`, id); err != nil {
		t.Fatal(err)
	}
	w := NewWalletUsecase(store)
	now := t0.AddDate(0, 0, 30).Add(time.Minute)
	if _, err := w.Rollover(context.Background(), now); err != nil {
		t.Fatal(err)
	}
	var balance, held, granted, used int
	var start, end time.Time
	_ = pool.QueryRow(context.Background(), `SELECT balance, held, period_granted, period_used, period_start, period_end
		FROM billing.credit_wallets WHERE account_id=$1`, id).Scan(&balance, &held, &granted, &used, &start, &end)
	if balance != 50 || held != 15 || granted != 50 || used != 0 {
		t.Errorf("after rollover balance=%d held=%d granted=%d used=%d", balance, held, granted, used)
	}
	if !start.Equal(t0.AddDate(0, 0, 30)) || !end.Equal(t0.AddDate(0, 0, 60)) {
		t.Errorf("period %v..%v, want anchored to signup", start, end)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_transactions WHERE account_id=$1 AND kind='expire' AND amount=-30`, id); n != 1 {
		t.Errorf("expire rows = %d", n)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_transactions WHERE account_id=$1 AND kind='grant'`, id); n != 2 {
		t.Errorf("grant rows = %d, want 2", n)
	}
}

func TestWalletUsecase_Rollover_NotDue_NoChange(t *testing.T) {
	store, pool := newTestStore(t)
	acc := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = acc.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	if _, err := NewWalletUsecase(store).Rollover(context.Background(), t0.AddDate(0, 0, 29)); err != nil {
		t.Fatal(err)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_transactions WHERE account_id=$1`, id); n != 1 {
		t.Errorf("ledger rows = %d, want only the first grant", n)
	}
}

func TestWalletUsecase_Rollover_MonthsLate_CatchesUpToCurrentPeriod(t *testing.T) {
	store, pool := newTestStore(t)
	acc := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = acc.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	now := t0.AddDate(0, 0, 95) // three periods missed
	if _, err := NewWalletUsecase(store).Rollover(context.Background(), now); err != nil {
		t.Fatal(err)
	}
	var start, end time.Time
	_ = pool.QueryRow(context.Background(), `SELECT period_start, period_end FROM billing.credit_wallets WHERE account_id=$1`, id).Scan(&start, &end)
	if !start.Equal(t0.AddDate(0, 0, 90)) || !end.Equal(t0.AddDate(0, 0, 120)) {
		t.Errorf("period %v..%v, want day 90..120", start, end)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_transactions WHERE account_id=$1 AND kind='grant'`, id); n != 2 {
		t.Errorf("grant rows = %d, want 2 (one catch-up grant, not three)", n)
	}
}

func TestWalletUsecase_Rollover_LiveSubscription_Skipped(t *testing.T) {
	store, pool := newTestStore(t)
	acc := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	_ = acc.HandleRegistered(context.Background(), body(t, map[string]any{"account_id": id, "at": t0}))
	// A Plus subscription in grace: paid wallets are reset by payment and expiry (Part B), never by the monthly rollover.
	if _, err := pool.Exec(context.Background(), `INSERT INTO billing.subscriptions
		(id, account_id, plan_code, rail, status, current_period_start, current_period_end, grace_ends_at)
		VALUES ($1,$2,'plus','vietqr','grace',$3,$4,$5)`, uuid.New(), id, t0, t0.AddDate(0, 0, 30), t0.AddDate(0, 0, 33)); err != nil {
		t.Fatal(err)
	}
	if _, err := NewWalletUsecase(store).Rollover(context.Background(), t0.AddDate(0, 0, 31)); err != nil {
		t.Fatal(err)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_transactions WHERE account_id=$1`, id); n != 1 {
		t.Errorf("ledger rows = %d, want 1 (no rollover during a live subscription)", n)
	}
}
