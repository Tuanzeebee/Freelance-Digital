package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// LimitTx is one transaction over an account's plan limit and listings (ADR-048 §7).
type LimitTx interface {
	// LockLimit locks the account's limit row, creating the Free default when there is none.
	LockLimit(ctx context.Context, owner uuid.UUID) (entity.PlanLimit, error)
	CountListed(ctx context.Context, owner uuid.UUID) (int, error)
	// ListAsset puts an owned asset on sale from sale status from (ErrStaleState otherwise).
	ListAsset(ctx context.Context, id, owner uuid.UUID, from string) error
	Enqueue(ctx context.Context, events ...OutboxEvent) error
}

// LimitRepository stores plan limits and runs LimitTx transactions.
type LimitRepository interface {
	InLimitTx(ctx context.Context, fn func(LimitTx) error) error
	// UpsertLimit stores a newer limit; an older or equal version changes nothing.
	UpsertLimit(ctx context.Context, l entity.PlanLimit) error
}

type pgLimitRepository struct {
	pool *pgxpool.Pool
	q    *sqlcdb.Queries
}

// NewLimitRepository returns a Postgres-backed LimitRepository.
func NewLimitRepository(pool *pgxpool.Pool) LimitRepository {
	return &pgLimitRepository{pool: pool, q: sqlcdb.New(pool)}
}

type limitTx struct{ q *sqlcdb.Queries }

func (r *pgLimitRepository) InLimitTx(ctx context.Context, fn func(LimitTx) error) error {
	if err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error { return fn(limitTx{q: r.q.WithTx(tx)}) }); err != nil {
		return fmt.Errorf("pgLimitRepository.InLimitTx: %w", err)
	}
	return nil
}

func (r *pgLimitRepository) UpsertLimit(ctx context.Context, l entity.PlanLimit) error {
	var lim *int32
	if l.ProjectLimit != nil {
		v := int32(*l.ProjectLimit)
		lim = &v
	}
	if err := r.q.UpsertPlanLimit(ctx, sqlcdb.UpsertPlanLimitParams{AccountID: l.AccountID, Plan: l.Plan,
		ProjectLimit: lim, Version: l.Version}); err != nil {
		return fmt.Errorf("pgLimitRepository.UpsertLimit: %w", err)
	}
	return nil
}

func (t limitTx) LockLimit(ctx context.Context, owner uuid.UUID) (entity.PlanLimit, error) {
	if err := t.q.EnsurePlanLimit(ctx, owner); err != nil {
		return entity.PlanLimit{}, fmt.Errorf("limitTx.LockLimit: %w", err)
	}
	r, err := t.q.LockPlanLimit(ctx, owner)
	if err != nil {
		return entity.PlanLimit{}, fmt.Errorf("limitTx.LockLimit: %w", err)
	}
	l := entity.PlanLimit{AccountID: r.AccountID, Plan: r.Plan, Version: r.Version}
	if r.ProjectLimit != nil {
		v := int(*r.ProjectLimit)
		l.ProjectLimit = &v
	}
	return l, nil
}

func (t limitTx) CountListed(ctx context.Context, owner uuid.UUID) (int, error) {
	n, err := t.q.CountListed(ctx, owner)
	if err != nil {
		return 0, fmt.Errorf("limitTx.CountListed: %w", err)
	}
	return int(n), nil
}

func (t limitTx) ListAsset(ctx context.Context, id, owner uuid.UUID, from string) error {
	n, err := t.q.SetSaleStatus(ctx, sqlcdb.SetSaleStatusParams{ID: id, OwnerID: owner, FromStatus: from,
		ToStatus: entity.SaleListed})
	if err != nil {
		return fmt.Errorf("limitTx.ListAsset: %w", err)
	}
	if n == 0 {
		return fmt.Errorf("limitTx.ListAsset: %w", ErrStaleState)
	}
	return nil
}

func (t limitTx) Enqueue(ctx context.Context, events ...OutboxEvent) error {
	if err := insertEvents(ctx, t.q, events); err != nil {
		return fmt.Errorf("limitTx.Enqueue: %w", err)
	}
	return nil
}
