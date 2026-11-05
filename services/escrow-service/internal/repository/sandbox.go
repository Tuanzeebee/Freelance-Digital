package repository

import (
	"bytes"
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
)

// The sandbox escrow provider's books (provider.SandboxStore, ADR-038 D4).
// Development/test only; nothing here moves money.

var _ provider.SandboxStore = (*Store)(nil)

// RecordExecution stores cmd once per command id and returns the ref stored
// first; a resend with another fingerprint is refused. Two statements on
// purpose: a conflicting insert committed by another transaction is only
// visible to a new statement (READ COMMITTED).
func (s *Store) RecordExecution(ctx context.Context, cmd provider.Command, ref string) (string, error) {
	var stored string
	fp := cmd.Fingerprint()
	err := s.pool.QueryRow(ctx, `INSERT INTO escrow.sandbox_operations
		(command_id, kind, currency, amount, provider_ref, fingerprint, executed_at)
		VALUES ($1, $2, $3, $4::numeric, $5, $6, now()) ON CONFLICT (command_id) DO NOTHING
		RETURNING provider_ref`, cmd.ID, cmd.Kind, cmd.Currency, cmd.Amount.String(), ref, fp).Scan(&stored)
	if err == nil {
		return stored, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("repository.RecordExecution: %w", err)
	}
	var storedFP []byte
	if err := s.pool.QueryRow(ctx, `SELECT provider_ref, fingerprint FROM escrow.sandbox_operations
		WHERE command_id = $1`, cmd.ID).Scan(&stored, &storedFP); err != nil {
		return "", fmt.Errorf("repository.RecordExecution: %w", err)
	}
	if !bytes.Equal(storedFP, fp) { // a NULL (pre-0014) fingerprint never matches
		return "", provider.ErrIdempotencyConflict
	}
	return stored, nil
}

// FindExecution returns the ref of an executed command.
func (s *Store) FindExecution(ctx context.Context, commandID uuid.UUID) (string, bool, error) {
	var ref string
	err := s.pool.QueryRow(ctx, `SELECT provider_ref FROM escrow.sandbox_operations WHERE command_id = $1`,
		commandID).Scan(&ref)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("repository.FindExecution: %w", err)
	}
	return ref, true, nil
}

// TakeFault consumes one injected fault for kind (row-locked by the UPDATE,
// so two concurrent calls never take the same one).
func (s *Store) TakeFault(ctx context.Context, kind provider.OpKind) (provider.Fault, error) {
	var f provider.Fault
	err := s.pool.QueryRow(ctx, `UPDATE escrow.sandbox_faults SET remaining = remaining - 1, updated_at = now()
		WHERE kind = $1 AND remaining > 0 RETURNING mode, latency_ms`, kind).Scan(&f.Mode, &f.LatencyMS)
	if errors.Is(err, pgx.ErrNoRows) {
		return provider.Fault{Mode: provider.FaultOK}, nil
	}
	if err != nil {
		return provider.Fault{}, fmt.Errorf("repository.TakeFault: %w", err)
	}
	return f, nil
}

// SetFault makes the next count calls of kind behave as f (count 0 clears).
func (s *Store) SetFault(ctx context.Context, kind provider.OpKind, f provider.Fault, count int) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO escrow.sandbox_faults (kind, mode, remaining, latency_ms, updated_at)
		VALUES ($1, $2, $3, $4, now())
		ON CONFLICT (kind) DO UPDATE SET mode = $2, remaining = $3, latency_ms = $4, updated_at = now()`,
		kind, f.Mode, count, f.LatencyMS); err != nil {
		return fmt.Errorf("repository.SetFault: %w", err)
	}
	return nil
}
