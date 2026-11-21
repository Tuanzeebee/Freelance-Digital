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

const quoteCols = `id, account_id, action, COALESCE(input,''), lang, input_hash, cost, client_id, status, confirm_channel,
	created_at, expires_at, confirmed_at, consumed_at, generation_id`

func scanQuote(r pgx.Row) (*entity.Quote, error) {
	var q entity.Quote
	err := r.Scan(&q.ID, &q.AccountID, &q.Action, &q.Input, &q.Lang, &q.InputHash, &q.Cost, &q.ClientID, &q.Status,
		&q.ConfirmChannel, &q.CreatedAt, &q.ExpiresAt, &q.ConfirmedAt, &q.ConsumedAt, &q.GenerationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &q, nil
}

// InsertQuote writes a pending quote.
func (t *Tx) InsertQuote(ctx context.Context, q entity.Quote) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO billing.ai_quotes (id, account_id, action, input, lang, input_hash, cost,
		client_id, status, created_at, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10)`,
		q.ID, q.AccountID, q.Action, q.Input, q.Lang, q.InputHash, q.Cost, q.ClientID, q.CreatedAt, q.ExpiresAt); err != nil {
		return fmt.Errorf("Tx.InsertQuote: %w", err)
	}
	return nil
}

// LockQuote reads the account's quote FOR UPDATE.
func (t *Tx) LockQuote(ctx context.Context, account, id uuid.UUID) (*entity.Quote, error) {
	q, err := scanQuote(t.tx.QueryRow(ctx, `SELECT `+quoteCols+` FROM billing.ai_quotes
		WHERE id = $1 AND account_id = $2 FOR UPDATE`, id, account))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockQuote: %w", err)
	}
	return q, nil
}

// Quote reads one of the account's quotes.
func (s *Store) Quote(ctx context.Context, account, id uuid.UUID) (*entity.Quote, error) {
	q, err := scanQuote(s.pool.QueryRow(ctx, `SELECT `+quoteCols+` FROM billing.ai_quotes
		WHERE id = $1 AND account_id = $2`, id, account))
	if err != nil {
		return nil, fmt.Errorf("Store.Quote: %w", err)
	}
	return q, nil
}

// ConfirmQuote moves a pending, unexpired quote of the account to confirmed; false otherwise.
func (t *Tx) ConfirmQuote(ctx context.Context, account, id uuid.UUID, channel string, at time.Time) (bool, error) {
	tag, err := t.tx.Exec(ctx, `UPDATE billing.ai_quotes SET status = 'confirmed', confirm_channel = $3, confirmed_at = $4
		WHERE id = $1 AND account_id = $2 AND status = 'pending' AND expires_at > $4`, id, account, channel, at)
	if err != nil {
		return false, fmt.Errorf("Tx.ConfirmQuote: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// SetQuoteStatus ends a quote (cancelled or expired) when it is still open.
func (t *Tx) SetQuoteStatus(ctx context.Context, account, id uuid.UUID, status string) (bool, error) {
	tag, err := t.tx.Exec(ctx, `UPDATE billing.ai_quotes SET status = $3
		WHERE id = $1 AND account_id = $2 AND status IN ('pending','confirmed')`, id, account, status)
	if err != nil {
		return false, fmt.Errorf("Tx.SetQuoteStatus: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// ConsumeQuote records the generation a confirmed quote ran.
func (t *Tx) ConsumeQuote(ctx context.Context, id, generation uuid.UUID, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.ai_quotes SET status = 'consumed', generation_id = $2, consumed_at = $3
		WHERE id = $1 AND status = 'confirmed'`, id, generation, at); err != nil {
		return fmt.Errorf("Tx.ConsumeQuote: %w", err)
	}
	return nil
}

// ExpireQuotes closes pending quotes past their window and confirmed ones not run within runWindow.
func (t *Tx) ExpireQuotes(ctx context.Context, now time.Time, runWindow time.Duration) (int64, error) {
	tag, err := t.tx.Exec(ctx, `UPDATE billing.ai_quotes SET status = 'expired'
		WHERE (status = 'pending' AND expires_at <= $1) OR (status = 'confirmed' AND confirmed_at <= $2)`,
		now, now.Add(-runWindow))
	if err != nil {
		return 0, fmt.Errorf("Tx.ExpireQuotes: %w", err)
	}
	return tag.RowsAffected(), nil
}

// PurgeQuoteInputs drops the text of closed quotes created before the cut-off.
func (t *Tx) PurgeQuoteInputs(ctx context.Context, before time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.ai_quotes SET input = NULL
		WHERE input IS NOT NULL AND created_at < $1 AND status IN ('consumed','expired','cancelled')`, before); err != nil {
		return fmt.Errorf("Tx.PurgeQuoteInputs: %w", err)
	}
	return nil
}
