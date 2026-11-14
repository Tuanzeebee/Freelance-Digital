package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// LockPlanLimit locks the client's plan limit row (ADR-048 §7), creating the Free default (limit
// 3, version 0) when there is none, so two publishes racing for the last slot serialize.
func (t *Tx) LockPlanLimit(ctx context.Context, client uuid.UUID) (entity.PlanLimit, error) {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.plan_limits (account_id, plan, project_limit, version)
		VALUES ($1, 'free', 3, 0) ON CONFLICT (account_id) DO NOTHING`, client); err != nil {
		return entity.PlanLimit{}, fmt.Errorf("Tx.LockPlanLimit: %w", err)
	}
	var l entity.PlanLimit
	if err := t.tx.QueryRow(ctx, `SELECT account_id, plan, project_limit, version FROM job.plan_limits
		WHERE account_id = $1 FOR UPDATE`, client).Scan(&l.AccountID, &l.Plan, &l.ProjectLimit, &l.Version); err != nil {
		return entity.PlanLimit{}, fmt.Errorf("Tx.LockPlanLimit: %w", err)
	}
	return l, nil
}

// CountOpenJobs counts the client's open jobs.
func (t *Tx) CountOpenJobs(ctx context.Context, client uuid.UUID) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM job.jobs WHERE client_id = $1 AND status = 'open'
		AND deleted_at IS NULL`, client).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountOpenJobs: %w", err)
	}
	return n, nil
}

// UpsertPlanLimit stores a newer limit; an older or equal version changes nothing.
func (s *Store) UpsertPlanLimit(ctx context.Context, l entity.PlanLimit) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO job.plan_limits (account_id, plan, project_limit, version)
		VALUES ($1,$2,$3,$4) ON CONFLICT (account_id) DO UPDATE SET plan = EXCLUDED.plan,
		project_limit = EXCLUDED.project_limit, version = EXCLUDED.version, updated_at = NOW()
		WHERE job.plan_limits.version < EXCLUDED.version`, l.AccountID, l.Plan, l.ProjectLimit, l.Version); err != nil {
		return fmt.Errorf("Store.UpsertPlanLimit: %w", err)
	}
	return nil
}
