// Package repository is billing-service's only access to PostgreSQL (schema billing).
package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Store opens transactions and runs the outbox relay's queries.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store.
func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// InTx runs fn inside one DB transaction; any error rolls everything back.
func (s *Store) InTx(ctx context.Context, fn func(*Tx) error) error {
	if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return fn(&Tx{tx: tx}) }); err != nil {
		return fmt.Errorf("repository.InTx: %w", err)
	}
	return nil
}

// Tx is a live transaction.
type Tx struct {
	tx pgx.Tx
}

// Enqueue writes an outbox row in the current transaction; the relay publishes it after commit.
// payload must be valid JSON (the column is jsonb).
func (t *Tx) Enqueue(ctx context.Context, exchange, routingKey string, payload []byte) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO billing.outbox (exchange, routing_key, payload) VALUES ($1,$2,$3)`,
		exchange, routingKey, payload); err != nil {
		return fmt.Errorf("Tx.Enqueue: %w", err)
	}
	return nil
}

// PublishPending locks up to batch unpublished outbox rows (SKIP LOCKED, so several pods can run
// a relay), publishes them in seq order and marks the successful prefix published. It stops at
// the first publish error, counts an attempt on that row and leaves it and the rest pending.
// Same contract as job-service's relay.
func (s *Store) PublishPending(ctx context.Context, batch int,
	publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error) {
	done := 0
	var pubErr error // kept outside: returning it from the closure would roll back the published prefix
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id, exchange, routing_key, payload FROM billing.outbox
			WHERE published_at IS NULL ORDER BY seq LIMIT $1 FOR UPDATE SKIP LOCKED`, batch)
		if err != nil {
			return fmt.Errorf("select pending: %w", err)
		}
		type msg struct {
			id            uuid.UUID
			exchange, key string
			payload       []byte
		}
		msgs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (msg, error) {
			var m msg
			return m, r.Scan(&m.id, &m.exchange, &m.key, &m.payload)
		})
		if err != nil {
			return fmt.Errorf("read pending: %w", err)
		}
		ids := make([]uuid.UUID, 0, len(msgs))
		for _, m := range msgs {
			if pubErr = publish(m.id, m.exchange, m.key, m.payload); pubErr != nil {
				if _, err := tx.Exec(ctx, `UPDATE billing.outbox SET attempts = attempts + 1 WHERE id = $1`, m.id); err != nil {
					return fmt.Errorf("count attempt: %w", err)
				}
				break
			}
			ids = append(ids, m.id)
		}
		if len(ids) > 0 {
			if _, err := tx.Exec(ctx, `UPDATE billing.outbox SET published_at = now() WHERE id = ANY($1)`, ids); err != nil {
				return fmt.Errorf("mark published: %w", err)
			}
		}
		done = len(ids)
		return nil
	})
	if err != nil {
		return 0, fmt.Errorf("Store.PublishPending: %w", err)
	}
	if pubErr != nil {
		return done, fmt.Errorf("Store.PublishPending: publish: %w", pubErr)
	}
	return done, nil
}
