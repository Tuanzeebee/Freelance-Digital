// Package redisx wraps the Redis concerns of the auth module: the short-lived
// code store (OTP, password-reset tokens, access-token denylist) and the
// sliding-window rate limiter from 01_AUTH_WALLET.md §2.7 and §7.
package redisx

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

// New connects and pings a Redis client from a redis:// URL.
func New(ctx context.Context, url string) (*redis.Client, error) {
	opts, err := redis.ParseURL(url)
	if err != nil {
		return nil, fmt.Errorf("redisx.New: parse url: %w", err)
	}
	client := redis.NewClient(opts)
	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx).Err(); err != nil {
		_ = client.Close()
		return nil, fmt.Errorf("redisx.New: ping: %w", err)
	}
	return client, nil
}

// CodeStore is a thin Redis-backed KV used by the auth usecase for OTPs,
// reset tokens and the jti denylist. Implements usecase.CodeStore.
type CodeStore struct {
	rdb *redis.Client
}

// NewCodeStore wraps a Redis client.
func NewCodeStore(rdb *redis.Client) *CodeStore { return &CodeStore{rdb: rdb} }

// Set stores value under key with a TTL.
func (s *CodeStore) Set(ctx context.Context, key, value string, ttl time.Duration) error {
	if err := s.rdb.Set(ctx, key, value, ttl).Err(); err != nil {
		return fmt.Errorf("CodeStore.Set: %w", err)
	}
	return nil
}

// Get returns the value or "" when the key is missing.
func (s *CodeStore) Get(ctx context.Context, key string) (string, error) {
	v, err := s.rdb.Get(ctx, key).Result()
	if errors.Is(err, redis.Nil) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("CodeStore.Get: %w", err)
	}
	return v, nil
}

// GetDel atomically reads and deletes (single-use semantics — the GETDEL
// required by spec §5.2e for nonces and §2.7 for reset tokens).
func (s *CodeStore) GetDel(ctx context.Context, key string) (string, error) {
	v, err := s.rdb.GetDel(ctx, key).Result()
	if errors.Is(err, redis.Nil) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("CodeStore.GetDel: %w", err)
	}
	return v, nil
}

// Del removes a key.
func (s *CodeStore) Del(ctx context.Context, key string) error {
	if err := s.rdb.Del(ctx, key).Err(); err != nil {
		return fmt.Errorf("CodeStore.Del: %w", err)
	}
	return nil
}

// Incr increments a counter, setting the TTL when the key is created.
func (s *CodeStore) Incr(ctx context.Context, key string, ttl time.Duration) (int64, error) {
	n, err := s.rdb.Incr(ctx, key).Result()
	if err != nil {
		return 0, fmt.Errorf("CodeStore.Incr: %w", err)
	}
	if n == 1 {
		if err := s.rdb.Expire(ctx, key, ttl).Err(); err != nil {
			return n, fmt.Errorf("CodeStore.Incr expire: %w", err)
		}
	}
	return n, nil
}

// RateLimiter implements a two-window sliding-window approximation: the
// previous fixed window's count is weighted by its remaining overlap with the
// sliding window. One INCR + one GET per check.
type RateLimiter struct {
	rdb *redis.Client
	now func() time.Time
}

// NewRateLimiter wraps a Redis client.
func NewRateLimiter(rdb *redis.Client) *RateLimiter {
	return &RateLimiter{rdb: rdb, now: time.Now}
}

// Allow records one hit for key and reports whether the estimated rate over
// the sliding window stays within limit. retryAfter is a hint for the
// Retry-After header when denied.
func (l *RateLimiter) Allow(ctx context.Context, key string, limit int, window time.Duration) (allowed bool, retryAfter time.Duration, err error) {
	now := l.now()
	windowStart := now.Truncate(window)
	elapsed := now.Sub(windowStart)

	curKey := fmt.Sprintf("auth:rl:%s:%d", key, windowStart.Unix())
	prevKey := fmt.Sprintf("auth:rl:%s:%d", key, windowStart.Add(-window).Unix())

	pipe := l.rdb.Pipeline()
	incr := pipe.Incr(ctx, curKey)
	pipe.Expire(ctx, curKey, 2*window)
	prevGet := pipe.Get(ctx, prevKey)
	if _, err := pipe.Exec(ctx); err != nil && !errors.Is(err, redis.Nil) {
		return false, 0, fmt.Errorf("RateLimiter.Allow: %w", err)
	}

	cur := incr.Val()
	prev, _ := prevGet.Int64() // redis.Nil → 0

	weight := 1 - float64(elapsed)/float64(window)
	estimated := float64(prev)*weight + float64(cur)
	if estimated > float64(limit) {
		return false, window - elapsed, nil
	}
	return true, 0, nil
}
