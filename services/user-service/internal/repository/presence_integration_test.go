package repository

import (
	"context"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
	"time"
)

func TestPresenceRepository_DuplicateAndOutOfOrder_MonotonicTimestamp(t *testing.T) {
	raw := os.Getenv("PROFILE_TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("PROFILE_TEST_DATABASE_URL not set")
		}
		t.Skip("PROFILE_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	id, other := uuid.New(), uuid.New()
	for _, account := range []uuid.UUID{id, other} {
		if _, err := tx.Exec(ctx, `INSERT INTO accounts(id,username,email)VALUES($1,$2,$3)`, account, account.String(), account.String()+"@example.com"); err != nil {
			t.Fatal(err)
		}
	}
	r := NewPresenceRepository(tx)
	at := time.Now().UTC().Truncate(time.Microsecond)
	for _, stamp := range []time.Time{at, at, at.Add(-time.Hour)} {
		if err := r.Seen(ctx, id, stamp); err != nil {
			t.Fatal(err)
		}
	}
	var got time.Time
	if err := tx.QueryRow(ctx, `SELECT last_seen_at FROM accounts WHERE id=$1`, id).Scan(&got); err != nil || !got.Equal(at) {
		t.Fatalf("timestamp regressed: %v %v", got, err)
	}
	var untouched *time.Time
	if err := tx.QueryRow(ctx, `SELECT last_seen_at FROM accounts WHERE id=$1`, other).Scan(&untouched); err != nil || untouched != nil {
		t.Fatal("another account modified")
	}
	if _, err := tx.Exec(ctx, `UPDATE accounts SET deleted_at=now() WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if err := r.Seen(ctx, id, at.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `SELECT last_seen_at FROM accounts WHERE id=$1`, id).Scan(&got); err != nil || !got.Equal(at) {
		t.Fatal("deleted account updated")
	}
}
