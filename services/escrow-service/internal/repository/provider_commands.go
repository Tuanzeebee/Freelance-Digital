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

// Payout commands for the escrow provider executor (ADR-038 D5, 01_DESIGN
// §4.3–4.4). Refund commands come after Checkpoint 2B.

const commandColumns = `c.command_id, c.payout_id, c.account_id, c.created_by, c.provider, c.status,
	coalesce(c.provider_ref,''), coalesce(c.last_error,''), c.sends, c.lookups, c.lease_until, c.next_attempt_at,
	c.created_at, c.updated_at, c.resolved_by, c.resolved_at, coalesce(c.resolution_outcome,''),
	p.order_id, p.amount::text, p.currency
	FROM escrow.provider_commands c JOIN escrow.payouts p ON p.id = c.payout_id`

func scanCommand(row scanner) (*entity.ProviderCommand, error) {
	var c entity.ProviderCommand
	var amount string
	err := row.Scan(&c.ID, &c.PayoutID, &c.AccountID, &c.CreatedBy, &c.Provider, &c.Status, &c.ProviderRef, &c.LastError,
		&c.Sends, &c.Lookups, &c.LeaseUntil, &c.NextAttemptAt, &c.CreatedAt, &c.UpdatedAt, &c.ResolvedBy, &c.ResolvedAt,
		&c.ResolutionOutcome, &c.OrderID, &amount, &c.Currency)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if c.Amount, err = bigOf(amount); err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *Store) commands(ctx context.Context, where string, args ...any) ([]*entity.ProviderCommand, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+commandColumns+` `+where, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*entity.ProviderCommand
	for rows.Next() {
		c, err := scanCommand(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// CreatePayoutCommands makes one PENDING command for every scheduled VND
// payout whose seller has an active bank account and that has no command
// other than FAILED ones. A command made after a FAILED one carries the admin
// who resolved it as created_by. Concurrent workers: the partial unique index
// lets one insert win and ON CONFLICT drops the other.
func (s *Store) CreatePayoutCommands(ctx context.Context, providerName string, now time.Time) (int, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO escrow.provider_commands
		(command_id, payout_id, account_id, created_by, provider, status, next_attempt_at, created_at, updated_at)
		SELECT gen_random_uuid(), p.id, a.id,
			(SELECT f.resolved_by FROM escrow.provider_commands f WHERE f.payout_id = p.id AND f.status = 'FAILED'
			  ORDER BY f.resolved_at DESC LIMIT 1),
			$1, 'PENDING', $2, $2, $2
		  FROM escrow.payouts p
		  JOIN escrow.payout_accounts a ON a.seller_id = p.seller_id AND a.kind = 'BANK' AND a.deleted_at IS NULL
		 WHERE p.status = 'SCHEDULED' AND p.currency = 'VND'
		   AND NOT EXISTS (SELECT 1 FROM escrow.provider_commands c WHERE c.payout_id = p.id AND c.status <> 'FAILED')
		ON CONFLICT DO NOTHING`, providerName, now)
	if err != nil {
		return 0, fmt.Errorf("repository.CreatePayoutCommands: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// ClaimPending takes due PENDING commands for sending: IN_FLIGHT under a
// lease, sends + 1. SKIP LOCKED: two workers never take the same command.
func (s *Store) ClaimPending(ctx context.Context, now, leaseUntil time.Time, limit int) ([]*entity.ProviderCommand, error) {
	return s.claim(ctx, `WITH due AS (SELECT command_id FROM escrow.provider_commands
		WHERE status = 'PENDING' AND next_attempt_at <= $1 ORDER BY next_attempt_at LIMIT $3 FOR UPDATE SKIP LOCKED)
		UPDATE escrow.provider_commands c SET status = 'IN_FLIGHT', lease_until = $2, sends = c.sends + 1, updated_at = $1
		FROM due WHERE c.command_id = due.command_id RETURNING c.command_id`, now, leaseUntil, limit)
}

// ClaimUnknown takes due UNKNOWN commands for a Lookup: lookups + 1 and the
// next attempt pushed back, so nobody else takes them while the call runs and
// no transaction stays open across it.
func (s *Store) ClaimUnknown(ctx context.Context, now, retryAt time.Time, limit int) ([]*entity.ProviderCommand, error) {
	return s.claim(ctx, `WITH due AS (SELECT command_id FROM escrow.provider_commands
		WHERE status = 'UNKNOWN' AND next_attempt_at <= $1 ORDER BY next_attempt_at LIMIT $3 FOR UPDATE SKIP LOCKED)
		UPDATE escrow.provider_commands c SET lookups = c.lookups + 1, next_attempt_at = $2, updated_at = $1
		FROM due WHERE c.command_id = due.command_id RETURNING c.command_id`, now, retryAt, limit)
}

func (s *Store) claim(ctx context.Context, sql string, args ...any) ([]*entity.ProviderCommand, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("repository.claim: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("repository.claim: %w", err)
	}
	if len(ids) == 0 {
		return nil, nil
	}
	out, err := s.commands(ctx, `WHERE c.command_id = ANY($1) ORDER BY c.next_attempt_at`, ids)
	if err != nil {
		return nil, fmt.Errorf("repository.claim: %w", err)
	}
	return out, nil
}

// ReclaimLeases turns IN_FLIGHT commands whose lease ran out into UNKNOWN: the
// worker died or hung mid-call, so only a Lookup may decide (never a resend).
func (s *Store) ReclaimLeases(ctx context.Context, now time.Time) (int, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE escrow.provider_commands SET status = 'UNKNOWN', lease_until = NULL,
		next_attempt_at = $1, updated_at = $1 WHERE status = 'IN_FLIGHT' AND lease_until < $1`, now)
	if err != nil {
		return 0, fmt.Errorf("repository.ReclaimLeases: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// ProviderCommands lists commands by status for the admin, oldest change first.
func (s *Store) ProviderCommands(ctx context.Context, status string, limit int) ([]*entity.ProviderCommand, error) {
	out, err := s.commands(ctx, `WHERE c.status = $1 ORDER BY c.updated_at LIMIT $2`, status, limit)
	if err != nil {
		return nil, fmt.Errorf("repository.ProviderCommands: %w", err)
	}
	return out, nil
}

// ProviderCommandStats counts the commands an operator must look at.
func (s *Store) ProviderCommandStats(ctx context.Context) (needsAdmin, unknown int, err error) {
	err = s.pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE status = 'NEEDS_ADMIN'),
		count(*) FILTER (WHERE status = 'UNKNOWN') FROM escrow.provider_commands`).Scan(&needsAdmin, &unknown)
	if err != nil {
		return 0, 0, fmt.Errorf("repository.ProviderCommandStats: %w", err)
	}
	return needsAdmin, unknown, nil
}

// LockCommand reads a command FOR UPDATE.
func (t *Tx) LockCommand(ctx context.Context, id uuid.UUID) (*entity.ProviderCommand, error) {
	c, err := scanCommand(t.tx.QueryRow(ctx, `SELECT `+commandColumns+` WHERE c.command_id = $1 FOR UPDATE OF c`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockCommand: %w", err)
	}
	return c, nil
}

// SaveCommand writes a command's outcome fields.
func (t *Tx) SaveCommand(ctx context.Context, c *entity.ProviderCommand) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.provider_commands SET status = $2, provider_ref = nullif($3,''),
		last_error = nullif($4,''), lease_until = $5, next_attempt_at = $6, updated_at = $7 WHERE command_id = $1`,
		c.ID, c.Status, c.ProviderRef, c.LastError, c.LeaseUntil, c.NextAttemptAt, c.UpdatedAt); err != nil {
		return fmt.Errorf("Tx.SaveCommand: %w", err)
	}
	return nil
}

// ResolveCommand records an admin's resolution of a NEEDS_ADMIN command.
func (t *Tx) ResolveCommand(ctx context.Context, id uuid.UUID, status string, by uuid.UUID, at time.Time,
	outcome, reason, ref string) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.provider_commands SET status = $2, resolved_by = $3, resolved_at = $4,
		resolution_outcome = $5, resolution_reason = $6, resolution_ref = $7, updated_at = $4 WHERE command_id = $1`,
		id, status, by, at, outcome, reason, ref); err != nil {
		return fmt.Errorf("Tx.ResolveCommand: %w", err)
	}
	return nil
}

// --- demo clock (development/test only)

// DevClockOffset is the demo clock's forward offset (0 when never advanced).
func (s *Store) DevClockOffset(ctx context.Context) (time.Duration, error) {
	var sec int64
	err := s.pool.QueryRow(ctx, `SELECT offset_seconds FROM escrow.dev_clock`).Scan(&sec)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("repository.DevClockOffset: %w", err)
	}
	return time.Duration(sec) * time.Second, nil
}

// AdvanceDevClock moves the demo clock forward by sec seconds and returns the new offset.
func (s *Store) AdvanceDevClock(ctx context.Context, sec int64) (time.Duration, error) {
	var total int64
	if err := s.pool.QueryRow(ctx, `INSERT INTO escrow.dev_clock (id, offset_seconds, updated_at) VALUES (TRUE, $1, now())
		ON CONFLICT (id) DO UPDATE SET offset_seconds = escrow.dev_clock.offset_seconds + $1, updated_at = now()
		RETURNING offset_seconds`, sec).Scan(&total); err != nil {
		return 0, fmt.Errorf("repository.AdvanceDevClock: %w", err)
	}
	return time.Duration(total) * time.Second, nil
}
