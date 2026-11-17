package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// ErrDuplicate: the order already has a post-release claim.
var ErrDuplicate = errors.New("duplicate")

const claimCols = `order_id, currency, requested_amount::text, approved_amount::text, category, reason,
	status, created_at, resolved_at`

// InsertClaim stores a new post-release claim (ErrDuplicate: one exists).
func (t *Tx) InsertClaim(ctx context.Context, c *entity.PostReleaseClaim) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO escrow.post_release_claims
		(order_id, currency, requested_amount, category, reason, status, created_at)
		VALUES ($1,$2,$3::numeric,$4,$5,$6,$7)`,
		c.OrderID, c.Currency, c.RequestedAmount.String(), c.Category, c.Reason, c.Status, c.CreatedAt)
	if uniqueViolation(err) != "" {
		return fmt.Errorf("Tx.InsertClaim: %w", ErrDuplicate)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertClaim: %w", err)
	}
	return nil
}

// LockClaim reads an order's claim FOR UPDATE (ErrNotFound: none).
func (t *Tx) LockClaim(ctx context.Context, orderID uuid.UUID) (*entity.PostReleaseClaim, error) {
	c, err := scanClaim(t.tx.QueryRow(ctx, `SELECT `+claimCols+` FROM escrow.post_release_claims
		WHERE order_id = $1 FOR UPDATE`, orderID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockClaim: %w", err)
	}
	return c, nil
}

// SaveClaim writes a claim's outcome.
func (t *Tx) SaveClaim(ctx context.Context, c *entity.PostReleaseClaim) error {
	var approved *string
	if c.ApprovedAmount != nil {
		s := c.ApprovedAmount.String()
		approved = &s
	}
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.post_release_claims SET status = $2,
		approved_amount = $3::numeric, resolved_at = $4 WHERE order_id = $1`,
		c.OrderID, c.Status, approved, c.ResolvedAt); err != nil {
		return fmt.Errorf("Tx.SaveClaim: %w", err)
	}
	return nil
}

// Claim reads an order's claim without locking (ErrNotFound: none).
func (s *Store) Claim(ctx context.Context, orderID uuid.UUID) (*entity.PostReleaseClaim, error) {
	c, err := scanClaim(s.pool.QueryRow(ctx, `SELECT `+claimCols+` FROM escrow.post_release_claims
		WHERE order_id = $1`, orderID))
	if err != nil {
		return nil, fmt.Errorf("Store.Claim: %w", err)
	}
	return c, nil
}

func scanClaim(row pgx.Row) (*entity.PostReleaseClaim, error) {
	var c entity.PostReleaseClaim
	var requested string
	var approved *string
	err := row.Scan(&c.OrderID, &c.Currency, &requested, &approved, &c.Category, &c.Reason,
		&c.Status, &c.CreatedAt, &c.ResolvedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if c.RequestedAmount, err = bigOf(requested); err != nil {
		return nil, err
	}
	if approved != nil {
		if c.ApprovedAmount, err = bigOf(*approved); err != nil {
			return nil, err
		}
	}
	return &c, nil
}
