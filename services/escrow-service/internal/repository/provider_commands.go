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

const commandColumns = `c.command_id, c.payout_id, c.account_id, c.caused_by::text[], c.provider, c.status,
	coalesce(c.provider_ref,''), coalesce(c.last_error,''), c.sends, c.lookups, c.lease_until, c.next_attempt_at,
	c.created_at, c.updated_at, c.resolved_by, c.resolved_at, coalesce(c.resolution_outcome,''),
	p.order_id, p.amount::text, p.currency
	FROM escrow.provider_commands c JOIN escrow.payouts p ON p.id = c.payout_id`

func scanCommand(row scanner) (*entity.ProviderCommand, error) {
	var c entity.ProviderCommand
	var amount string
	var caused []string
	err := row.Scan(&c.ID, &c.PayoutID, &c.AccountID, &caused, &c.Provider, &c.Status, &c.ProviderRef, &c.LastError,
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
	for _, v := range caused {
		id, err := uuid.Parse(v)
		if err != nil {
			return nil, err
		}
		c.CausedBy = append(c.CausedBy, id)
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
// other than FAILED ones. A command made after a FAILED one carries the two
// admins of that resolution in caused_by. Concurrent workers: the partial unique index
// lets one insert win and ON CONFLICT drops the other.
func (s *Store) CreatePayoutCommands(ctx context.Context, providerName string, now time.Time) (int, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO escrow.provider_commands
		(command_id, payout_id, account_id, caused_by, provider, status, next_attempt_at, created_at, updated_at)
		SELECT gen_random_uuid(), p.id, a.id,
			coalesce((SELECT ARRAY[r.proposed_by, r.approved_by] FROM escrow.provider_resolutions r
			    JOIN escrow.provider_commands f ON f.command_id = r.command_id
			   WHERE f.payout_id = p.id AND r.status = 'APPROVED' AND r.outcome = 'failed'
			   ORDER BY r.approved_at DESC LIMIT 1), '{}'),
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

// ResolveCommand closes a NEEDS_ADMIN command with an approved resolution
// (by = the approver).
func (t *Tx) ResolveCommand(ctx context.Context, id uuid.UUID, status string, by uuid.UUID, at time.Time, outcome string) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.provider_commands SET status = $2, resolved_by = $3, resolved_at = $4,
		resolution_outcome = $5, updated_at = $4 WHERE command_id = $1`, id, status, by, at, outcome); err != nil {
		return fmt.Errorf("Tx.ResolveCommand: %w", err)
	}
	return nil
}

// --- two-admin resolutions (O11 = A)

const resolutionColumns = `id, command_id, outcome, reason, coalesce(transfer_ref,''), proposed_by, proposed_at, expires_at,
	status, approved_by, approved_at, lookup_at, lookup_found, coalesce(lookup_status,'') FROM escrow.provider_resolutions`

func scanResolution(row scanner) (*entity.ProviderResolution, error) {
	var r entity.ProviderResolution
	err := row.Scan(&r.ID, &r.CommandID, &r.Outcome, &r.Reason, &r.TransferRef, &r.ProposedBy, &r.ProposedAt, &r.ExpiresAt,
		&r.Status, &r.ApprovedBy, &r.ApprovedAt, &r.LookupAt, &r.LookupFound, &r.LookupStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &r, err
}

// LiveResolution is the command's PROPOSED resolution, locked.
func (t *Tx) LiveResolution(ctx context.Context, commandID uuid.UUID) (*entity.ProviderResolution, error) {
	r, err := scanResolution(t.tx.QueryRow(ctx, `SELECT `+resolutionColumns+` WHERE command_id = $1 AND status = 'PROPOSED' FOR UPDATE`, commandID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LiveResolution: %w", err)
	}
	return r, nil
}

// InsertResolution stores a proposal.
func (t *Tx) InsertResolution(ctx context.Context, r *entity.ProviderResolution) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.provider_resolutions
		(id, command_id, outcome, reason, transfer_ref, proposed_by, proposed_at, expires_at, status)
		VALUES ($1, $2, $3, $4, nullif($5,''), $6, $7, $8, 'PROPOSED')`,
		r.ID, r.CommandID, r.Outcome, r.Reason, r.TransferRef, r.ProposedBy, r.ProposedAt, r.ExpiresAt); err != nil {
		return fmt.Errorf("Tx.InsertResolution: %w", err)
	}
	return nil
}

// SaveResolution writes the mutable part of a proposal: status, approval, Lookup.
func (t *Tx) SaveResolution(ctx context.Context, r *entity.ProviderResolution) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.provider_resolutions SET status = $2, approved_by = $3, approved_at = $4,
		lookup_at = $5, lookup_found = $6, lookup_status = nullif($7,'') WHERE id = $1`,
		r.ID, r.Status, r.ApprovedBy, r.ApprovedAt, r.LookupAt, r.LookupFound, r.LookupStatus); err != nil {
		return fmt.Errorf("Tx.SaveResolution: %w", err)
	}
	return nil
}

// LatestResolution is the command's most recent proposal (any status).
func (s *Store) LatestResolution(ctx context.Context, commandID uuid.UUID) (*entity.ProviderResolution, error) {
	r, err := scanResolution(s.pool.QueryRow(ctx, `SELECT `+resolutionColumns+` WHERE command_id = $1
		ORDER BY proposed_at DESC, id LIMIT 1`, commandID))
	if err != nil {
		return nil, fmt.Errorf("repository.LatestResolution: %w", err)
	}
	return r, nil
}

// Command reads one command (no lock).
func (s *Store) Command(ctx context.Context, id uuid.UUID) (*entity.ProviderCommand, error) {
	c, err := scanCommand(s.pool.QueryRow(ctx, `SELECT `+commandColumns+` WHERE c.command_id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("repository.Command: %w", err)
	}
	return c, nil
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

// AdvanceDevClock moves the demo clock forward by sec seconds and returns the
// new offset; in a Tx so the dev.clock_advanced outbox row commits with it.
func (t *Tx) AdvanceDevClock(ctx context.Context, sec int64) (time.Duration, error) {
	var total int64
	if err := t.tx.QueryRow(ctx, `INSERT INTO escrow.dev_clock (id, offset_seconds, updated_at) VALUES (TRUE, $1, now())
		ON CONFLICT (id) DO UPDATE SET offset_seconds = escrow.dev_clock.offset_seconds + $1, updated_at = now()
		RETURNING offset_seconds`, sec).Scan(&total); err != nil {
		return 0, fmt.Errorf("repository.AdvanceDevClock: %w", err)
	}
	return time.Duration(total) * time.Second, nil
}
