package db

import (
	"context"
	"fmt"
	"net/url"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// defaultMaxConns keeps every process at 10 connections unless DATABASE_URL sets
// pool_max_conns: 10 processes (7 services + 3 workers) share one Postgres whose
// max_connections is 120 (ADR-057).
const defaultMaxConns int32 = 10

// New opens a pgx connection pool against the given URL and verifies it with
// a ping. Callers should defer pool.Close().
func New(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	cfg, err := poolConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("db.New: %w", err)
	}

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("db.New: connect: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("db.New: ping: %w", err)
	}
	return pool, nil
}

// poolConfig parses databaseURL; pool_max_conns in the URL wins over defaultMaxConns.
func poolConfig(databaseURL string) (*pgxpool.Config, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("db.poolConfig: parse config: %w", err)
	}
	if u, err := url.Parse(databaseURL); err != nil || !u.Query().Has("pool_max_conns") {
		cfg.MaxConns = defaultMaxConns
	}
	cfg.MinConns = 2
	cfg.MaxConnLifetime = time.Hour
	cfg.MaxConnIdleTime = 30 * time.Minute
	cfg.HealthCheckPeriod = time.Minute
	return cfg, nil
}
