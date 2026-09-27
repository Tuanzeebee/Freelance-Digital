// Package redisx holds asset-service's Redis concerns: the sliding-window
// rate limiter (same algorithm as user-service's redisx) and the versioned
// marketplace list cache.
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
	curKey := fmt.Sprintf("asset:rl:%s:%d", key, windowStart.Unix())
	prevKey := fmt.Sprintf("asset:rl:%s:%d", key, windowStart.Add(-window).Unix())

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

// ListCache caches marketplace pages under a version counter: every listing
// change bumps the version, so stale pages are never served (unlist must
// disappear immediately, spec v2 test 18) and old keys just expire.
type ListCache struct {
	rdb *redis.Client
	ttl time.Duration
}

const listVersionKey = "asset:list:ver"

// NewListCache wraps a Redis client.
func NewListCache(rdb *redis.Client, ttl time.Duration) *ListCache {
	return &ListCache{rdb: rdb, ttl: ttl}
}

func (c *ListCache) key(ctx context.Context, k string) (string, error) {
	ver, err := c.rdb.Get(ctx, listVersionKey).Result()
	if errors.Is(err, redis.Nil) {
		ver = "0"
	} else if err != nil {
		return "", err
	}
	return "asset:list:" + ver + ":" + k, nil
}

// Get returns the cached page or nil.
func (c *ListCache) Get(ctx context.Context, k string) ([]byte, error) {
	key, err := c.key(ctx, k)
	if err != nil {
		return nil, fmt.Errorf("ListCache.Get: %w", err)
	}
	b, err := c.rdb.Get(ctx, key).Bytes()
	if errors.Is(err, redis.Nil) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("ListCache.Get: %w", err)
	}
	return b, nil
}

// Set stores a page.
func (c *ListCache) Set(ctx context.Context, k string, v []byte) error {
	key, err := c.key(ctx, k)
	if err == nil {
		err = c.rdb.Set(ctx, key, v, c.ttl).Err()
	}
	if err != nil {
		return fmt.Errorf("ListCache.Set: %w", err)
	}
	return nil
}

// Invalidate bumps the version so every cached page is bypassed.
func (c *ListCache) Invalidate(ctx context.Context) error {
	if err := c.rdb.Incr(ctx, listVersionKey).Err(); err != nil {
		return fmt.Errorf("ListCache.Invalidate: %w", err)
	}
	return nil
}
