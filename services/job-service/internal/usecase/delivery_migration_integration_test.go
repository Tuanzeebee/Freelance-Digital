package usecase

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

// Migration 0018_deliveries: shape constraints, and the down refuses once there is anything to lose.

func TestDeliveryMigration_ConstraintsAndDownRefused(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	ctx := context.Background()
	c := contractRows(t, pool) // a draft contract with one milestone

	// D6b shape: "other" needs 1-200 characters, a text needs a code
	for name, q := range map[string]string{
		"other without text": `INSERT INTO job.access_log (id, job_id, account_id, action, at, reason_code, reason_text)
			VALUES (gen_random_uuid(), $1, gen_random_uuid(), 'download_delivery', now(), 'other', '')`,
		"text without code": `INSERT INTO job.access_log (id, job_id, account_id, action, at, reason_text)
			VALUES (gen_random_uuid(), $1, gen_random_uuid(), 'download_delivery', now(), 'x')`,
		"unknown code": `INSERT INTO job.access_log (id, job_id, account_id, action, at, reason_code)
			VALUES (gen_random_uuid(), $1, gen_random_uuid(), 'download_delivery', now(), 'curious')`,
	} {
		_, err := pool.Exec(ctx, q, c.JobID)
		wantSQLState(t, err, "23514", name)
	}
	// a delivery file needs its contract and milestone
	_, err := pool.Exec(ctx, `INSERT INTO job.attachments (id, job_id, uploaded_by, filename, size_bytes, content_hash, storage_key,
		scan_status, created_at, purpose) VALUES ($1, $2, $3, 'a.pdf', 1, $4, 'k', 'pending', now(), 'delivery')`,
		uuid.New(), c.JobID, uuid.New(), make([]byte, 32))
	wantSQLState(t, err, "23514", "delivery file without contract")

	if err := runMigration(pool, 18, "down"); err != nil {
		t.Fatalf("0018 down with nothing recorded: %v", err)
	}
	if err := runMigration(pool, 18, "up"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE job.contracts SET status = 'completed' WHERE id = $1`, c.ID); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 18, "down"); err == nil {
		t.Fatal("0018 down with a completed contract: allowed")
	}
}

func TestStrikeReviewMigration_Down_RefusedWithMarks(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	ctx := context.Background()
	if err := runMigration(pool, 19, "down"); err != nil {
		t.Fatalf("0019 down with no mark: %v", err)
	}
	if err := runMigration(pool, 19, "up"); err != nil {
		t.Fatal(err)
	}
	c := contractRows(t, pool)
	aid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO job.attachments (id, job_id, uploaded_by, filename, size_bytes, content_hash, storage_key,
		scan_status, reject_reason, created_at) VALUES ($1, $2, gen_random_uuid(), 'a.png', 1, '\x01', 'k', 'rejected', 'infected', now())`,
		aid, c.JobID); err != nil {
		t.Fatal(err)
	}
	_, err := pool.Exec(ctx, `INSERT INTO job.strike_reviews (id, attachment_id, decision, reason, reviewer_id, at)
		VALUES (gen_random_uuid(), $1, 'false_positive', '', gen_random_uuid(), now())`, aid)
	wantSQLState(t, err, "23514", "empty reason")
	if _, err := pool.Exec(ctx, `INSERT INTO job.strike_reviews (id, attachment_id, decision, reason, reviewer_id, at)
		VALUES (gen_random_uuid(), $1, 'false_positive', 'nhầm', gen_random_uuid(), now())`, aid); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 19, "down"); err == nil {
		t.Fatal("0019 down with a mark: allowed")
	}
}

func TestProgressLinksMigration_ShapeAndDownRefused(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	ctx := context.Background()
	if err := runMigration(pool, 20, "down"); err != nil {
		t.Fatalf("0020 down with no links: %v", err)
	}
	if err := runMigration(pool, 20, "up"); err != nil {
		t.Fatal(err)
	}
	c := contractRows(t, pool)
	insert := func(links string) error {
		_, err := pool.Exec(ctx, `INSERT INTO job.contract_progress_updates (id, contract_id, account_id, note, links, at)
			VALUES (gen_random_uuid(), $1, $2, 'x', $3::jsonb, now())`, c.ID, c.FreelancerID, links)
		return err
	}
	wantSQLState(t, insert(`["a","b","c","d"]`), "23514", "four links")
	wantSQLState(t, insert(`{"a":1}`), "23514", "links not an array")
	if err := insert(`[]`); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 20, "down"); err != nil {
		t.Fatalf("0020 down with only empty links: %v", err)
	}
	if err := runMigration(pool, 20, "up"); err != nil {
		t.Fatal(err)
	}
	if err := insert(`["https://a.com"]`); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 20, "down"); err == nil {
		t.Fatal("0020 down with links: allowed")
	}
}
