package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// OutboxRepository persists domain events for the transactional-outbox
// pattern (spec §9): Insert runs inside the caller's transaction; a worker
// polls unpublished rows and pushes them to RabbitMQ.
type OutboxRepository interface {
	Insert(ctx context.Context, routingKey string, payload any) error
	FetchUnpublished(ctx context.Context, limit int) ([]entity.OutboxEvent, error)
	MarkPublished(ctx context.Context, ids []uuid.UUID) error
}

type pgOutboxRepository struct {
	db Querier
}

// NewOutboxRepository returns a Postgres-backed OutboxRepository.
func NewOutboxRepository(db Querier) OutboxRepository {
	return &pgOutboxRepository{db: db}
}

func (r *pgOutboxRepository) Insert(ctx context.Context, routingKey string, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("pgOutboxRepository.Insert: marshal: %w", err)
	}
	id, err := uuid.NewV7()
	if err != nil {
		return fmt.Errorf("pgOutboxRepository.Insert: id: %w", err)
	}
	_, err = r.db.Exec(ctx,
		`INSERT INTO auth_outbox (id, routing_key, payload) VALUES ($1, $2, $3)`,
		id, routingKey, body)
	if err != nil {
		return fmt.Errorf("pgOutboxRepository.Insert: %w", err)
	}
	return nil
}

func (r *pgOutboxRepository) FetchUnpublished(ctx context.Context, limit int) ([]entity.OutboxEvent, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, routing_key, payload, created_at
		FROM auth_outbox
		WHERE published_at IS NULL
		ORDER BY created_at
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("pgOutboxRepository.FetchUnpublished: %w", err)
	}
	defer rows.Close()
	var out []entity.OutboxEvent
	for rows.Next() {
		var e entity.OutboxEvent
		if err := rows.Scan(&e.ID, &e.RoutingKey, &e.Payload, &e.CreatedAt); err != nil {
			return nil, fmt.Errorf("pgOutboxRepository.FetchUnpublished scan: %w", err)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (r *pgOutboxRepository) MarkPublished(ctx context.Context, ids []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	_, err := r.db.Exec(ctx,
		`UPDATE auth_outbox SET published_at = $1 WHERE id = ANY($2)`,
		time.Now().UTC(), ids)
	if err != nil {
		return fmt.Errorf("pgOutboxRepository.MarkPublished: %w", err)
	}
	return nil
}
