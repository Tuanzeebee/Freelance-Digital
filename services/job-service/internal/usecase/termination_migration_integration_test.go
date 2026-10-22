package usecase

import (
	"context"
	"crypto/sha256"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Migration 0012_terminations (plan 2026-10-22-dot3-phan-b, T1).

// terminationNote writes one note of kind on contractID straight into pool.
func terminationNote(t *testing.T, pool *pgxpool.Pool, contractID uuid.UUID, kind string) error {
	t.Helper()
	_, err := pool.Exec(context.Background(), `INSERT INTO job.contract_termination_notes
		(id, contract_id, kind, role, account_id, reason_code, text, at) VALUES ($1,$2,$3,'freelancer',$4,'personal','lý do',now())`,
		uuid.New(), contractID, kind, uuid.New())
	return err
}

func TestTerminationMigration_Constraints(t *testing.T) {
	pool := migratedDB(t, 12)
	ctx := context.Background()
	c := contractRows(t, pool)

	// a contract can be terminated, by a party, with a reason code
	if _, err := pool.Exec(ctx, `UPDATE job.contracts SET status = 'terminated', terminated_by = 'freelancer',
		termination_reason = 'personal' WHERE id = $1`, c.ID); err != nil {
		t.Fatalf("terminated contract: %v", err)
	}
	_, err := pool.Exec(ctx, `UPDATE job.contracts SET terminated_by = 'moderator' WHERE id = $1`, c.ID)
	wantSQLState(t, err, "23514", "terminated_by moderator")

	// one termination and at most one response per contract
	if err = terminationNote(t, pool, c.ID, "termination"); err != nil {
		t.Fatal(err)
	}
	wantSQLState(t, terminationNote(t, pool, c.ID, "termination"), "23505", "second termination note")
	wantSQLState(t, terminationNote(t, pool, c.ID, "appeal"), "23514", "note kind appeal")
	if err = terminationNote(t, pool, c.ID, "response"); err != nil {
		t.Fatalf("response note: %v", err)
	}

	// a reopening names the job and the terminated contract
	if _, err = pool.Exec(ctx, `INSERT INTO job.job_reopenings (id, job_id, contract_id, actor_id, deadline_before, deadline_after, at)
		VALUES ($1,$2,$3,$4,NULL,'2030-01-31',now())`, uuid.New(), c.JobID, c.ID, c.ClientID); err != nil {
		t.Fatalf("reopening: %v", err)
	}

	// both evidence tables are append-only
	for _, table := range []string{"contract_termination_notes", "job_reopenings"} {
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

	// the chain accepts the new kind
	h := sha256.Sum256([]byte("n"))
	if _, err = pool.Exec(ctx, `INSERT INTO job.chain_events (subject_type, subject_id, seq, kind, source_key, payload_hash, event_hash, created_at)
		VALUES ('contract', $1, 1, 'termination_note', 'termination_note:x', $2, $2, now())`, c.ID, h[:]); err != nil {
		t.Fatalf("chain kind termination_note: %v", err)
	}
}

func TestTerminationMigration_Down_RefusedWithNotes(t *testing.T) {
	pool := migratedDB(t, 12)
	c := contractRows(t, pool)
	if err := runMigration(pool, 12, "down"); err != nil {
		t.Fatalf("0012 down with nothing terminated: %v", err)
	}
	if err := runMigration(pool, 12, "up"); err != nil {
		t.Fatal(err)
	}
	if err := terminationNote(t, pool, c.ID, "termination"); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 12, "down"); err == nil {
		t.Fatal("0012 down with a termination note: want a refusal")
	}
}
