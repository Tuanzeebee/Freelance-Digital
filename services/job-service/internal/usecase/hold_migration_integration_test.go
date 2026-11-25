package usecase

import (
	"context"
	"testing"
)

// Retention holds schema (ADR-062 G1-G3, migration 0025).

func TestHoldMigration_UpdateAfterRelease_Refused(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	ctx := context.Background()
	c := contractRows(t, pool)
	var id string
	if err := pool.QueryRow(ctx, `INSERT INTO job.retention_holds (id, contract_id, source, reason_code, reason_text, placed_by, placed_at)
		VALUES (gen_random_uuid(), $1, 'moderator', 'legal_request', 'công an yêu cầu', gen_random_uuid(), now()) RETURNING id`,
		c.ID).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE job.retention_holds SET reason_text = 'đổi' WHERE id = $1`, id); err == nil {
		t.Fatal("editing an active hold: allowed")
	}
	if _, err := pool.Exec(ctx, `UPDATE job.retention_holds SET released_at = now(), released_by = gen_random_uuid(),
		release_reason = 'đã xong' WHERE id = $1`, id); err != nil {
		t.Fatalf("first release: %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE job.retention_holds SET release_reason = 'lần hai' WHERE id = $1`, id); err == nil {
		t.Fatal("second release: allowed")
	}
	if _, err := pool.Exec(ctx, `DELETE FROM job.retention_holds WHERE id = $1`, id); err == nil {
		t.Fatal("delete: allowed")
	}
	if _, err := pool.Exec(ctx, `INSERT INTO job.retention_holds (id, contract_id, source, reason_code, reason_text, placed_at)
		VALUES (gen_random_uuid(), $1, 'moderator', 'other', 'x', now())`, c.ID); err == nil {
		t.Fatal("moderator hold without placed_by: allowed")
	}
}

func TestHoldMigration_DownRefusedWithHolds(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	ctx := context.Background()
	for _, step := range []string{"down", "up"} { // down while empty is fine
		if err := runMigration(pool, 25, step); err != nil {
			t.Fatalf("0025 %s: %v", step, err)
		}
	}
	c := contractRows(t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO job.retention_holds (id, contract_id, source, source_ref, reason_code, reason_text, placed_at)
		VALUES (gen_random_uuid(), $1, 'dispute_case', 'JD-1', 'dispute', 'vụ tranh chấp', now())`, c.ID); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 25, "down"); err == nil {
		t.Fatal("0025 down with a hold: allowed")
	}
}
