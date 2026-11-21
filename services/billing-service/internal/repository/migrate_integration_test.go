package repository

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Integration tests run against a real, migrated Postgres:
//
//	TEST_DATABASE_URL=postgres://... go test ./internal/repository/
//
// Skipped without it (a failure under CI=true). Every test uses fresh random ids, so they share a DB.
func newPool(t *testing.T) *pgxpool.Pool {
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
	return pool
}

func TestMigration_Seed_PlansAndActionsPresent(t *testing.T) {
	pool := newPool(t)
	ctx := context.Background()

	type plan struct {
		code       string
		price      int64
		intro      *int64
		limit      *int
		credits    int
		graceDays  int
		kycBonus   int
		profBonus  int
		periodDays int
	}
	rows, err := pool.Query(ctx, `SELECT code, price_vnd, intro_price_vnd, project_limit, period_credits,
		overflow_grace_days, kyc_bonus_slots, profile_bonus_slots, period_days FROM billing.plans ORDER BY price_vnd`)
	if err != nil {
		t.Fatalf("query plans: %v", err)
	}
	var got []plan
	for rows.Next() {
		var p plan
		if err := rows.Scan(&p.code, &p.price, &p.intro, &p.limit, &p.credits, &p.graceDays, &p.kycBonus, &p.profBonus, &p.periodDays); err != nil {
			t.Fatal(err)
		}
		got = append(got, p)
	}
	if len(got) != 3 {
		t.Fatalf("want 3 plans, got %d", len(got))
	}
	free, plus, pro := got[0], got[1], got[2]
	if free.code != "free" || free.price != 0 || free.intro != nil || free.limit == nil || *free.limit != 3 ||
		free.credits != 50 || free.kycBonus != 2 || free.profBonus != 2 {
		t.Errorf("free = %+v", free)
	}
	if plus.code != "plus" || plus.price != 130000 || plus.intro == nil || *plus.intro != 26000 ||
		plus.limit == nil || *plus.limit != 10 || plus.credits != 300 || plus.kycBonus != 0 {
		t.Errorf("plus = %+v", plus)
	}
	if pro.code != "pro" || pro.price != 520000 || pro.intro != nil || pro.limit != nil || pro.credits != 800 {
		t.Errorf("pro = %+v", pro)
	}
	for _, p := range got {
		if p.graceDays != 7 || p.periodDays != 30 {
			t.Errorf("%s: grace %d period %d, want 7 and 30", p.code, p.graceDays, p.periodDays)
		}
	}

	// ADR-059: flat prices for the JSON job actions; job_smart_assist is kept but off (0008).
	for code, want := range map[string]int{"job_import": 50, "job_suggest_deliverables": 15, "job_suggest_skills": 15} {
		var short, long, threshold, max int
		if err := pool.QueryRow(ctx, `SELECT short_cost, long_cost, long_threshold_chars, max_input_chars
			FROM billing.ai_actions WHERE code = $1 AND enabled`, code).Scan(&short, &long, &threshold, &max); err != nil {
			t.Fatalf("%s: %v", code, err)
		}
		if short != want || long != want || threshold != 8000 || max != 8000 {
			t.Errorf("%s = %d %d %d %d", code, short, long, threshold, max)
		}
	}
	var assistOn bool
	if err := pool.QueryRow(ctx, `SELECT enabled FROM billing.ai_actions WHERE code = 'job_smart_assist'`).Scan(&assistOn); err != nil || assistOn {
		t.Errorf("job_smart_assist enabled=%v err=%v", assistOn, err)
	}

	for _, code := range []string{"job_brief_optimize", "asset_description_optimize"} {
		var short, long, threshold, max int
		var enabled bool
		err := pool.QueryRow(ctx, `SELECT short_cost, long_cost, long_threshold_chars, max_input_chars, enabled
			FROM billing.ai_actions WHERE code = $1`, code).Scan(&short, &long, &threshold, &max, &enabled)
		if err != nil {
			t.Fatalf("%s: %v", code, err)
		}
		if short != 10 || long != 15 || threshold != 1000 || max != 8000 || !enabled {
			t.Errorf("%s = %d %d %d %d %v", code, short, long, threshold, max, enabled)
		}
	}

	// A1 additions beyond ADR §4 (plan Task A1): invoice idempotency and the entitlement version sequence.
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_indexes WHERE schemaname='billing'
		AND tablename='invoices' AND indexdef LIKE '%(account_id, idempotency_key)%'`).Scan(&n); err != nil || n != 1 {
		t.Errorf("invoices (account_id, idempotency_key) unique index: n=%d err=%v", n, err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_sequences WHERE schemaname='billing'
		AND sequencename='entitlement_version_seq'`).Scan(&n); err != nil || n != 1 {
		t.Errorf("entitlement_version_seq: n=%d err=%v", n, err)
	}
}

func TestMigration_AdminOps_ManualRailAndAuditView(t *testing.T) {
	pool := newPool(t)
	ctx := context.Background()
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_constraint WHERE conname = 'subscriptions_rail_check'
		AND pg_get_constraintdef(oid) LIKE '%manual%'`).Scan(&n); err != nil || n != 1 {
		t.Errorf("subscriptions rail accepts manual: n=%d err=%v", n, err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM information_schema.views
		WHERE table_schema = 'admin_read' AND table_name = 'billing_admin_audit'`).Scan(&n); err != nil || n != 1 {
		t.Errorf("admin_read.billing_admin_audit: n=%d err=%v", n, err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO billing.admin_audit (admin_id, action, reason)
		VALUES (gen_random_uuid(), 'drop_tables', 'x')`); err == nil {
		t.Error("admin_audit accepted an unknown action")
	}
}
