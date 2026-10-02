// Package redisx holds dispute-service's Redis use: the sliding-window rate
// limiter (same algorithm as user-service's and asset-service's redisx).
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

// RateLimiter approximates a sliding window from two fixed windows: the
// previous window's count is weighted by its remaining overlap.
type RateLimiter struct {
	rdb *redis.Client
	now func() time.Time
}

// NewRateLimiter wraps a Redis client.
func NewRateLimiter(rdb *redis.Client) *RateLimiter {
	return &RateLimiter{rdb: rdb, now: time.Now}
}

// Allow records one hit for key and reports whether it stays within limit.
func (l *RateLimiter) Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error) {
	now := l.now()
	windowStart := now.Truncate(window)
	elapsed := now.Sub(windowStart)
	curKey := fmt.Sprintf("dispute:rl:%s:%d", key, windowStart.Unix())
	prevKey := fmt.Sprintf("dispute:rl:%s:%d", key, windowStart.Add(-window).Unix())

	pipe := l.rdb.Pipeline()
	incr := pipe.Incr(ctx, curKey)
	pipe.Expire(ctx, curKey, 2*window)
	prevGet := pipe.Get(ctx, prevKey)
	if _, err := pipe.Exec(ctx); err != nil && !errors.Is(err, redis.Nil) {
		return false, 0, fmt.Errorf("RateLimiter.Allow: %w", err)
	}
	prev, _ := prevGet.Int64()
	estimated := float64(prev)*(1-float64(elapsed)/float64(window)) + float64(incr.Val())
	if estimated > float64(limit) {
		return false, window - elapsed, nil
	}
	return true, 0, nil
}
