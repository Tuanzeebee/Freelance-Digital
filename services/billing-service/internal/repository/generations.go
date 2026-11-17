package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

const genCols = `id, account_id, action, cost, status, COALESCE(output,''), COALESCE(error_code,''), created_at,
	finished_at, input_hash`

func scanGen(r pgx.Row) (*entity.Generation, error) {
	var g entity.Generation
	err := r.Scan(&g.ID, &g.AccountID, &g.Action, &g.Cost, &g.Status, &g.Output, &g.ErrorCode, &g.CreatedAt,
		&g.FinishedAt, &g.InputHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &g, nil
}

// AIAction reads one AI action's price, enabled or not.
func (t *Tx) AIAction(ctx context.Context, code string) (*entity.AIAction, error) {
	var a entity.AIAction
	err := t.tx.QueryRow(ctx, `SELECT code, short_cost, long_cost, long_threshold_chars, max_input_chars, enabled
		FROM billing.ai_actions WHERE code = $1`, code).
		Scan(&a.Code, &a.ShortCost, &a.LongCost, &a.LongThresholdChars, &a.MaxInputChars, &a.Enabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("Tx.AIAction: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.AIAction: %w", err)
	}
	return &a, nil
}

// GenerationByKey is the account's generation opened with idempotency key, or ErrNotFound.
func (t *Tx) GenerationByKey(ctx context.Context, account uuid.UUID, key string) (*entity.Generation, error) {
	g, err := scanGen(t.tx.QueryRow(ctx, `SELECT `+genCols+` FROM billing.ai_generations
		WHERE account_id = $1 AND idempotency_key = $2`, account, key))
	if err != nil {
		return nil, fmt.Errorf("Tx.GenerationByKey: %w", err)
	}
	return g, nil
}

// InsertGeneration writes a pending generation; false when the key is already used (a concurrent
// retry committed first).
func (t *Tx) InsertGeneration(ctx context.Context, g entity.Generation, key string) (bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO billing.ai_generations (id, account_id, idempotency_key, action, cost,
		input_hash, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,'pending',$7)
		ON CONFLICT (account_id, idempotency_key) DO NOTHING`, g.ID, g.AccountID, key, g.Action, g.Cost, g.InputHash, g.CreatedAt)
	if err != nil {
		return false, fmt.Errorf("Tx.InsertGeneration: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// HoldCredits moves cost from balance to held only if the balance covers it. This single
// statement is the only way credits are spent, so the balance can never go negative.
func (t *Tx) HoldCredits(ctx context.Context, account uuid.UUID, cost int) (bool, error) {
	tag, err := t.tx.Exec(ctx, `UPDATE billing.credit_wallets SET balance = balance - $2, held = held + $2, updated_at = now()
		WHERE account_id = $1 AND balance >= $2`, account, cost)
	if err != nil {
		return false, fmt.Errorf("Tx.HoldCredits: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// FinishGeneration closes a pending generation; ok is false when it was no longer pending.
func (t *Tx) FinishGeneration(ctx context.Context, id uuid.UUID, status, output, code string, at time.Time) (*entity.Generation, error) {
	g, err := scanGen(t.tx.QueryRow(ctx, `UPDATE billing.ai_generations SET status = $2, output = NULLIF($3,''),
		error_code = NULLIF($4,''), finished_at = $5 WHERE id = $1 AND status = 'pending' RETURNING `+genCols,
		id, status, output, code, at))
	if errors.Is(err, ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.FinishGeneration: %w", err)
	}
	return g, nil
}

// SettleCredits ends a hold: spent moves it into period_used, otherwise it returns to balance.
func (t *Tx) SettleCredits(ctx context.Context, account uuid.UUID, cost int, spent bool) error {
	q := `UPDATE billing.credit_wallets SET held = held - $2, balance = balance + $2, updated_at = now() WHERE account_id = $1`
	if spent {
		q = `UPDATE billing.credit_wallets SET held = held - $2, period_used = period_used + $2, updated_at = now() WHERE account_id = $1`
	}
	if _, err := t.tx.Exec(ctx, q, account, cost); err != nil {
		return fmt.Errorf("Tx.SettleCredits: %w", err)
	}
	return nil
}

// StaleGenerations locks up to limit generations pending since before (SKIP LOCKED for many pods).
func (t *Tx) StaleGenerations(ctx context.Context, before time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT id FROM billing.ai_generations WHERE status = 'pending' AND created_at <= $1
		ORDER BY created_at LIMIT $2 FOR NO KEY UPDATE SKIP LOCKED`, before, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.StaleGenerations: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.StaleGenerations: %w", err)
	}
	return ids, nil
}

// PurgeOutputs drops generated text finished before before, and the user's text from
// ai.generate.requested outbox rows published before before (both kept 24 hours, ADR-048 §6).
func (t *Tx) PurgeOutputs(ctx context.Context, before time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.ai_generations SET output = NULL
		WHERE output IS NOT NULL AND finished_at <= $1`, before); err != nil {
		return fmt.Errorf("Tx.PurgeOutputs: %w", err)
	}
	if _, err := t.tx.Exec(ctx, `UPDATE billing.outbox SET payload = payload - 'input'
		WHERE routing_key = 'ai.generate.requested' AND published_at <= $1 AND payload ? 'input'`, before); err != nil {
		return fmt.Errorf("Tx.PurgeOutputs: inputs: %w", err)
	}
	return nil
}

// Generation reads one of the account's generations.
func (s *Store) Generation(ctx context.Context, account, id uuid.UUID) (*entity.Generation, error) {
	g, err := scanGen(s.pool.QueryRow(ctx, `SELECT `+genCols+` FROM billing.ai_generations
		WHERE id = $1 AND account_id = $2`, id, account))
	if err != nil {
		return nil, fmt.Errorf("Store.Generation: %w", err)
	}
	return g, nil
}
