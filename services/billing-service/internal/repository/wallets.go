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

const walletCols = `account_id, balance, held, period_granted, period_used, period_start, period_end`

func scanWallet(r pgx.Row) (entity.Wallet, error) {
	var w entity.Wallet
	err := r.Scan(&w.AccountID, &w.Balance, &w.Held, &w.PeriodGranted, &w.PeriodUsed, &w.PeriodStart, &w.PeriodEnd)
	return w, err
}

// InsertWallet creates a wallet.
func (t *Tx) InsertWallet(ctx context.Context, w entity.Wallet) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO billing.credit_wallets
		(account_id, balance, held, period_granted, period_used, period_start, period_end)
		VALUES ($1,$2,0,$3,0,$4,$5)`, w.AccountID, w.Balance, w.PeriodGranted, w.PeriodStart, w.PeriodEnd); err != nil {
		return fmt.Errorf("Tx.InsertWallet: %w", err)
	}
	return nil
}

// ResetWallet starts a new credit period: balance and period_granted become grant, period_used 0.
// held is kept: generations in flight finish against the new period.
func (t *Tx) ResetWallet(ctx context.Context, id uuid.UUID, grant int, start, end time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.credit_wallets SET balance = $2, period_granted = $2,
		period_used = 0, period_start = $3, period_end = $4, updated_at = now() WHERE account_id = $1`,
		id, grant, start, end); err != nil {
		return fmt.Errorf("Tx.ResetWallet: %w", err)
	}
	return nil
}

// LockWallet reads a wallet FOR UPDATE.
func (t *Tx) LockWallet(ctx context.Context, id uuid.UUID) (entity.Wallet, error) {
	w, err := scanWallet(t.tx.QueryRow(ctx, `SELECT `+walletCols+` FROM billing.credit_wallets WHERE account_id = $1 FOR UPDATE`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return w, fmt.Errorf("Tx.LockWallet: %w", ErrNotFound)
	}
	if err != nil {
		return w, fmt.Errorf("Tx.LockWallet: %w", err)
	}
	return w, nil
}

// DueFreeWallets locks up to limit wallets whose period ended and whose account has no live
// subscription (paid wallets are reset by payment and expiry, never by the monthly rollover).
// SKIP LOCKED lets several pods sweep at once.
func (t *Tx) DueFreeWallets(ctx context.Context, now time.Time, limit int) ([]entity.Wallet, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+walletCols+` FROM billing.credit_wallets w
		WHERE w.period_end <= $1
		  AND NOT EXISTS (SELECT 1 FROM billing.subscriptions s
		                  WHERE s.account_id = w.account_id AND s.status IN ('active','grace'))
		ORDER BY w.period_end LIMIT $2 FOR UPDATE OF w SKIP LOCKED`, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.DueFreeWallets: %w", err)
	}
	ws, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Wallet, error) { return scanWallet(r) })
	if err != nil {
		return nil, fmt.Errorf("Tx.DueFreeWallets: %w", err)
	}
	return ws, nil
}

// InsertCreditTx appends one ledger row. generationID may be nil.
func (t *Tx) InsertCreditTx(ctx context.Context, account uuid.UUID, kind string, amount int, generationID *uuid.UUID, reason string) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO billing.credit_transactions (account_id, kind, amount, generation_id, reason)
		VALUES ($1,$2,$3,$4,NULLIF($5,''))`, account, kind, amount, generationID, reason); err != nil {
		return fmt.Errorf("Tx.InsertCreditTx: %w", err)
	}
	return nil
}
