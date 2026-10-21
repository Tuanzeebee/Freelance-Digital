package usecase

import (
	"context"
	"crypto/sha256"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Migration 0011_boards (plan 2026-10-21-dot2-phan-b, T1).

// boardRows writes a board with a "todo" and a "done" column and one card in "todo" on a fresh
// contract, straight into pool.
func boardRows(t *testing.T, pool *pgxpool.Pool) (contractID, todo, done, card uuid.UUID) {
	t.Helper()
	ctx := context.Background()
	contractID = contractRows(t, pool).ID
	todo, done, card = uuid.New(), uuid.New(), uuid.New()
	for _, q := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO job.boards (contract_id, template, label_names, created_at, updated_at) VALUES ($1,'code','{}',now(),now())`, []any{contractID}},
		{`INSERT INTO job.board_columns (id, contract_id, name, position, is_done) VALUES ($1,$2,'Todo',0,false)`, []any{todo, contractID}},
		{`INSERT INTO job.board_columns (id, contract_id, name, position, is_done) VALUES ($1,$2,'Done',1,true)`, []any{done, contractID}},
		{`INSERT INTO job.board_cards (id, contract_id, column_id, position, title, created_at, updated_at) VALUES ($1,$2,$3,0,'card',now(),now())`, []any{card, contractID, todo}},
	} {
		if _, err := pool.Exec(ctx, q.sql, q.args...); err != nil {
			t.Fatal(err)
		}
	}
	return contractID, todo, done, card
}

func TestBoardMigration_Constraints(t *testing.T) {
	pool := migratedDB(t, 11)
	ctx := context.Background()
	contractID, todo, _, card := boardRows(t, pool)

	// a second "done" column on the same board
	_, err := pool.Exec(ctx, `INSERT INTO job.board_columns (id, contract_id, name, position, is_done) VALUES ($1,$2,'Again',2,true)`, uuid.New(), contractID)
	wantSQLState(t, err, "23505", "second done column")

	// labels outside the six colours
	_, err = pool.Exec(ctx, `UPDATE job.board_cards SET labels = ARRAY['pink'] WHERE id = $1`, card)
	wantSQLState(t, err, "23514", "label pink")
	if _, err = pool.Exec(ctx, `UPDATE job.board_cards SET labels = ARRAY['red','blue'] WHERE id = $1`, card); err != nil {
		t.Fatalf("two valid labels: %v", err)
	}

	// a milestone seq outside the contract's 1..5
	_, err = pool.Exec(ctx, `UPDATE job.board_cards SET milestone_seq = 6 WHERE id = $1`, card)
	wantSQLState(t, err, "23514", "milestone seq 6")

	// a column can't be left pointing at nothing
	_, err = pool.Exec(ctx, `DELETE FROM job.board_columns WHERE id = $1`, todo)
	wantSQLState(t, err, "23503", "delete a column that still has a card")

	// board_events: append-only
	if _, err = pool.Exec(ctx, `INSERT INTO job.board_events (contract_id, actor_id, action, card_id, data, at)
		VALUES ($1,$2,'card_created',$3,'{"title":"card"}',now())`, contractID, uuid.New(), card); err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO job.board_events (contract_id, actor_id, action, data, at) VALUES ($1,$2,'nonsense','{}',now())`, contractID, uuid.New())
	wantSQLState(t, err, "23514", "unknown action")
	for _, stmt := range []string{`UPDATE job.board_events SET action = action`, `DELETE FROM job.board_events`, `TRUNCATE job.board_events CASCADE`} {
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		_, err = tx.Exec(ctx, stmt)
		_ = tx.Rollback(ctx)
		wantSQLState(t, err, "55000", stmt)
	}

	// the chain accepts the new kind
	h := sha256.Sum256([]byte("b"))
	if _, err = pool.Exec(ctx, `INSERT INTO job.chain_events (subject_type, subject_id, seq, kind, source_key, payload_hash, event_hash, created_at)
		VALUES ('contract', $1, 1, 'board_event', 'board_event:x', $2, $2, now())`, contractID, h[:]); err != nil {
		t.Fatalf("chain kind board_event: %v", err)
	}
}

func TestBoardMigration_Down_RefusedWithBoardEvents(t *testing.T) {
	pool := migratedDB(t, 11)
	ctx := context.Background()
	boardRows(t, pool)
	if err := runMigration(pool, 11, "down"); err != nil {
		t.Fatalf("0011 down with no board event: %v", err)
	}
	if err := runMigration(pool, 11, "up"); err != nil {
		t.Fatal(err)
	}
	contractID, _, _, _ := boardRows(t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO job.board_events (contract_id, actor_id, action, data, at) VALUES ($1,$2,'board_created','{}',now())`,
		contractID, uuid.New()); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 11, "down"); err == nil {
		t.Fatal("0011 down with a board event: want a refusal")
	}
}
