package usecase

import (
	"context"
	"crypto/sha256"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Migration 0013_progress (plan 2026-10-22-dot3-phan-c, T1).

// reminderRow writes one reminder straight into pool.
func reminderRow(t *testing.T, pool *pgxpool.Pool, contractID uuid.UUID, kind string, level, seq int, anchor string) error {
	t.Helper()
	_, err := pool.Exec(context.Background(), `INSERT INTO job.contract_reminders (id, contract_id, kind, level, milestone_seq, anchor, at)
		VALUES ($1,$2,$3,$4,$5,$6,now())`, uuid.New(), contractID, kind, level, seq, anchor)
	return err
}

func TestProgressMigration_Constraints(t *testing.T) {
	pool := migratedDB(t, 13)
	ctx := context.Background()
	c := contractRows(t, pool)

	if _, err := pool.Exec(ctx, `INSERT INTO job.contract_start_plans (id, contract_id, account_id, start_date, note, at)
		VALUES ($1,$2,$3,'2030-01-02','',now())`, uuid.New(), c.ID, c.FreelancerID); err != nil {
		t.Fatalf("start plan: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO job.contract_progress_updates (id, contract_id, account_id, note, expected_date, at)
		VALUES ($1,$2,$3,'Đúng tiến độ',NULL,now())`, uuid.New(), c.ID, c.FreelancerID); err != nil {
		t.Fatalf("progress update: %v", err)
	}

	// one reminder per (contract, kind, milestone, anchor)
	if err := reminderRow(t, pool, c.ID, "start_due", 1, 0, "plan:x"); err != nil {
		t.Fatal(err)
	}
	wantSQLState(t, reminderRow(t, pool, c.ID, "start_due", 1, 0, "plan:x"), "23505", "second reminder")
	if err := reminderRow(t, pool, c.ID, "start_due", 1, 0, "plan:y"); err != nil {
		t.Fatalf("reminder of a new anchor: %v", err)
	}
	if err := reminderRow(t, pool, c.ID, "milestone_overdue", 2, 1, "due:2030-01-02"); err != nil {
		t.Fatalf("milestone reminder: %v", err)
	}
	wantSQLState(t, reminderRow(t, pool, c.ID, "nudge", 1, 0, "x"), "23514", "reminder kind nudge")
	wantSQLState(t, reminderRow(t, pool, c.ID, "start_final", 4, 0, "plan:z"), "23514", "reminder level 4")

	for _, table := range []string{"contract_start_plans", "contract_progress_updates", "contract_reminders"} {
		for _, stmt := range []string{`UPDATE job.` + table + ` SET at = at`, `DELETE FROM job.` + table, `TRUNCATE job.` + table + ` CASCADE`} {
			tx, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			_, err = tx.Exec(ctx, stmt)
			_ = tx.Rollback(ctx)
			wantSQLState(t, err, "55000", stmt)
		}
	}

	h := sha256.Sum256([]byte("p"))
	for _, kind := range []string{"start_plan", "progress_update", "contract_reminder"} {
		if _, err := pool.Exec(ctx, `INSERT INTO job.chain_events (subject_type, subject_id, seq, kind, source_key, payload_hash, event_hash, created_at)
			VALUES ('contract', $1, 1, $2, $2 || ':x', $3, $3, now())`, uuid.New(), kind, h[:]); err != nil {
			t.Fatalf("chain kind %s: %v", kind, err)
		}
	}
}

func TestProgressMigration_Down_RefusedWithRows(t *testing.T) {
	pool := migratedDB(t, 13)
	c := contractRows(t, pool)
	if err := runMigration(pool, 13, "down"); err != nil {
		t.Fatalf("0013 down with nothing recorded: %v", err)
	}
	if err := runMigration(pool, 13, "up"); err != nil {
		t.Fatal(err)
	}
	if err := reminderRow(t, pool, c.ID, "plan_missing", 1, 0, "signed"); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 13, "down"); err == nil {
		t.Fatal("0013 down with a reminder: want a refusal")
	}
}
