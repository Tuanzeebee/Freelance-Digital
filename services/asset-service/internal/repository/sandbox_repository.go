package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// SandboxRepository is the part of the asset store behind the sandbox rules (ADR-054).
type SandboxRepository interface {
	SetSandboxAccount(ctx context.Context, accountID uuid.UUID, sandbox bool, at time.Time,
		eventFor func(assetID uuid.UUID) OutboxEvent) (bool, error)
	IsSandboxAccount(ctx context.Context, accountID uuid.UUID) (bool, error)
	ListSandboxListed(ctx context.Context, limit int32) ([]*entity.Asset, error)
}

// NewSandboxRepository returns the sandbox view of the asset store.
func NewSandboxRepository(pool *pgxpool.Pool) SandboxRepository {
	return NewAssetRepository(pool).(*pgAssetRepository)
}

// SetSandboxAccount applies account.sandbox_changed and, when it changed
// anything, queues eventFor each listed asset of the account so the search
// index follows. It reports whether the event was applied.
func (r *pgAssetRepository) SetSandboxAccount(ctx context.Context, accountID uuid.UUID, sandbox bool, at time.Time,
	eventFor func(assetID uuid.UUID) OutboxEvent) (bool, error) {
	applied := false
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		n, err := q.UpsertSandboxAccount(ctx, sqlcdb.UpsertSandboxAccountParams{AccountID: accountID, Sandbox: sandbox, UpdatedAt: at})
		if err != nil {
			return err
		}
		if n == 0 {
			return nil
		}
		applied = true
		ids, err := q.ListOwnerListedIDs(ctx, accountID)
		if err != nil {
			return err
		}
		events := make([]OutboxEvent, len(ids))
		for i, id := range ids {
			events[i] = eventFor(id)
		}
		return insertEvents(ctx, q, events)
	})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.SetSandboxAccount: %w", err)
	}
	return applied, nil
}

// IsSandboxAccount reports whether an account currently has the SANDBOX role.
func (r *pgAssetRepository) IsSandboxAccount(ctx context.Context, accountID uuid.UUID) (bool, error) {
	on, err := r.q.IsSandboxAccount(ctx, accountID)
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.IsSandboxAccount: %w", err)
	}
	return on, nil
}

// ListSandboxListed returns the demo catalogue: listings of sandbox sellers.
func (r *pgAssetRepository) ListSandboxListed(ctx context.Context, limit int32) ([]*entity.Asset, error) {
	rows, err := r.q.ListSandboxListed(ctx, limit)
	return toEntities(rows, err, "ListSandboxListed")
}
