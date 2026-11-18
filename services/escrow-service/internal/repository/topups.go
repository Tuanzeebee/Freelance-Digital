package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

const topupColumns = `id, account_id, chain_id, address, amount_wei::text, token_hash, status,
	coalesce(tx_hash,''), coalesce(reason,''), expires_at, confirmed_at, created_at, updated_at`

func scanTopup(row pgx.Row) (*entity.WalletTopup, error) {
	var t entity.WalletTopup
	var amount string
	err := row.Scan(&t.ID, &t.AccountID, &t.ChainID, &t.Address, &amount, &t.TokenHash, &t.Status,
		&t.TxHash, &t.Reason, &t.ExpiresAt, &t.ConfirmedAt, &t.CreatedAt, &t.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if t.Amount, err = bigOf(amount); err != nil {
		return nil, err
	}
	return &t, nil
}

// LockTopupQuota serializes top-up creation per account until commit.
func (t *Tx) LockTopupQuota(ctx context.Context, accountID uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 54))`, accountID.String()); err != nil {
		return fmt.Errorf("Tx.LockTopupQuota: %w", err)
	}
	return nil
}

// CountTopupsSince counts top-ups that use quota: failed and expired ones do not.
func (t *Tx) CountTopupsSince(ctx context.Context, accountID uuid.UUID, since time.Time) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM escrow.wallet_topups
		WHERE account_id = $1 AND created_at >= $2 AND status IN ('CREATED','CONFIRMED','SENT')`, accountID, since).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountTopupsSince: %w", err)
	}
	return n, nil
}

// InsertTopup stores a new top-up.
func (t *Tx) InsertTopup(ctx context.Context, w *entity.WalletTopup) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.wallet_topups (id, account_id, chain_id, address, amount_wei,
		token_hash, status, expires_at, created_at, updated_at) VALUES ($1,$2,$3,$4,$5::numeric,$6,$7,$8,$9,$10)`,
		w.ID, w.AccountID, w.ChainID, w.Address, w.Amount.String(), w.TokenHash, w.Status, w.ExpiresAt, w.CreatedAt, w.UpdatedAt); err != nil {
		return fmt.Errorf("Tx.InsertTopup: %w", err)
	}
	return nil
}

// GetTopup reads a top-up.
func (s *Store) GetTopup(ctx context.Context, id uuid.UUID) (*entity.WalletTopup, error) {
	w, err := scanTopup(s.pool.QueryRow(ctx, `SELECT `+topupColumns+` FROM escrow.wallet_topups WHERE id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("Store.GetTopup: %w", err)
	}
	return w, nil
}

// LockTopup reads a top-up FOR UPDATE.
func (t *Tx) LockTopup(ctx context.Context, id uuid.UUID) (*entity.WalletTopup, error) {
	w, err := scanTopup(t.tx.QueryRow(ctx, `SELECT `+topupColumns+` FROM escrow.wallet_topups WHERE id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockTopup: %w", err)
	}
	return w, nil
}

// SaveTopup writes the mutable fields of a top-up.
func (t *Tx) SaveTopup(ctx context.Context, w *entity.WalletTopup) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.wallet_topups SET status = $2, tx_hash = nullif($3,''),
		reason = nullif($4,''), confirmed_at = $5, updated_at = $6 WHERE id = $1`,
		w.ID, w.Status, w.TxHash, w.Reason, w.ConfirmedAt, w.UpdatedAt); err != nil {
		return fmt.Errorf("Tx.SaveTopup: %w", err)
	}
	return nil
}

// ExpireTopups closes unconfirmed top-ups past their deadline.
func (s *Store) ExpireTopups(ctx context.Context, now time.Time) (int, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE escrow.wallet_topups SET status = 'EXPIRED', updated_at = $1
		WHERE status = 'CREATED' AND expires_at <= $1`, now)
	if err != nil {
		return 0, fmt.Errorf("Store.ExpireTopups: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// WalletActivity lists an account's testnet movements, newest first: top-ups,
// payments into the contract, and releases and refunds of its contract orders.
func (s *Store) WalletActivity(ctx context.Context, accountID uuid.UUID, limit int) ([]entity.WalletActivity, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT * FROM (
			SELECT 'topup' AS kind, t.chain_id, t.amount_wei::text AS amount, t.address,
				coalesce(t.tx_hash,'') AS tx_hash, t.status, NULL::uuid AS order_id, t.created_at AS at
			FROM escrow.wallet_topups t
			WHERE t.account_id = $1 AND t.status <> 'EXPIRED'
			UNION ALL
			SELECT 'payment', c.chain_id, o.amount::text, c.contract,
				coalesce((SELECT s.tx_hash FROM escrow.chain_submissions s WHERE s.order_id = o.id
				          ORDER BY s.created_at DESC LIMIT 1), ''),
				o.status, o.id, o.created_at
			FROM escrow.contract_orders c JOIN escrow.orders o ON o.id = c.order_id
			WHERE o.buyer_id = $1 AND o.funded_at IS NOT NULL
			UNION ALL
			SELECT d.kind, c.chain_id, (d.seller_amount + d.amount)::text,
				CASE d.kind WHEN 'release' THEN c.seller_wallet ELSE o.payer_wallet END,
				coalesce(d.tx_hash,''), d.status, o.id, d.created_at
			FROM escrow.chain_dispatches d
			JOIN escrow.orders o ON o.id = d.order_id
			JOIN escrow.contract_orders c ON c.order_id = o.id
			WHERE o.buyer_id = $1 OR o.seller_id = $1
		) a ORDER BY at DESC LIMIT $2`, accountID, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.WalletActivity: %w", err)
	}
	defer rows.Close()
	out := []entity.WalletActivity{}
	for rows.Next() {
		var a entity.WalletActivity
		if err := rows.Scan(&a.Kind, &a.ChainID, &a.AmountWei, &a.Address, &a.TxHash, &a.Status, &a.OrderID, &a.At); err != nil {
			return nil, fmt.Errorf("Store.WalletActivity: %w", err)
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.WalletActivity: %w", err)
	}
	return out, nil
}
