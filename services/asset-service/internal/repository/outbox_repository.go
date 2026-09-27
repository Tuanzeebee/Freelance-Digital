package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// OutboxRepository drains asset_outbox.
type OutboxRepository struct {
	pool *pgxpool.Pool
}

// NewOutboxRepository returns an OutboxRepository.
func NewOutboxRepository(pool *pgxpool.Pool) *OutboxRepository {
	return &OutboxRepository{pool: pool}
}

// PublishPending locks up to batch unpublished rows (FOR UPDATE SKIP LOCKED,
// so replicas never publish the same row concurrently), calls publish for each
// in creation order and marks the successful prefix published. It stops at the
// first failure to preserve ordering; that row's attempts counter is bumped
// and it is retried on the next tick. Returns how many rows were published.
func (r *OutboxRepository) PublishPending(ctx context.Context, batch int32,
	publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error) {
	done := 0
	var pubErr error // kept outside: returning it from BeginFunc would roll back the published prefix
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		q := sqlcdb.New(tx)
		rows, err := q.LockPendingOutbox(ctx, batch)
		if err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(rows))
		for _, row := range rows {
			if pubErr = publish(row.ID, row.Exchange, row.RoutingKey, row.Payload); pubErr != nil {
				if err := q.BumpOutboxAttempts(ctx, row.ID); err != nil {
					return err
				}
				break
			}
			ids = append(ids, row.ID)
		}
		if len(ids) > 0 {
			if err := q.MarkOutboxPublished(ctx, ids); err != nil {
				return err
			}
		}
		done = len(ids)
		return nil
	})
	if err != nil {
		return 0, fmt.Errorf("OutboxRepository.PublishPending: %w", err)
	}
	if pubErr != nil {
		return done, fmt.Errorf("OutboxRepository.PublishPending: publish: %w", pubErr)
	}
	return done, nil
}
