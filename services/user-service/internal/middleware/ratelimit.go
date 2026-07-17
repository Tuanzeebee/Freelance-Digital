package middleware

import (
	"context"
	"log"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
)

// Limiter is the sliding-window rate limiter port (redisx.RateLimiter).
type Limiter interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (allowed bool, retryAfter time.Duration, err error)
}

// RateLimit enforces `limit` hits per `window` per client IP for a route
// scope (spec §7). Exceeding it returns 429 with Retry-After. If the limiter
// backend errors (e.g. Redis outage) the request is allowed — availability
// over strictness — and the incident is logged.
func RateLimit(l Limiter, scope string, limit int, window time.Duration) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if l == nil {
			return c.Next()
		}
		allowed, retryAfter, err := l.Allow(c.Context(), scope+":ip:"+c.IP(), limit, window)
		if err != nil {
			log.Printf("ratelimit: %s check failed (failing open): %v", scope, err)
			return c.Next()
		}
		if !allowed {
			return tooManyRequests(c, retryAfter)
		}
		return c.Next()
	}
}

func tooManyRequests(c *fiber.Ctx, retryAfter time.Duration) error {
	secs := int(retryAfter/time.Second) + 1
	c.Set(fiber.HeaderRetryAfter, strconv.Itoa(secs))
	return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
		"success": false,
		"error":   fiber.Map{"code": "RATE_LIMITED", "message": "too many requests"},
	})
}
