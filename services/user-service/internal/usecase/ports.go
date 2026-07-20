package usecase

import (
	"context"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// CodeStore is the short-lived KV needed by the auth flows (backed by Redis in
// production — see internal/redisx). Keys: OTPs, password-reset tokens, the
// access-token jti denylist, and OTP attempt counters.
type CodeStore interface {
	Set(ctx context.Context, key, value string, ttl time.Duration) error
	// Get returns "" when the key does not exist.
	Get(ctx context.Context, key string) (string, error)
	// GetDel atomically reads and deletes — single-use token semantics.
	GetDel(ctx context.Context, key string) (string, error)
	Del(ctx context.Context, key string) error
	// Incr increments a counter, applying ttl when the key is created.
	Incr(ctx context.Context, key string, ttl time.Duration) (int64, error)
}

// AuditSink receives security-relevant events without blocking the request
// path. *AuditWriter satisfies it.
type AuditSink interface {
	Enqueue(log entity.AuditLog)
}
