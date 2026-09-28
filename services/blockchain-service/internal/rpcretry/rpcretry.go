// Package rpcretry is the one chain-call retry rule (CLAUDE.md: every
// blockchain call retries 3× with exponential backoff), shared by the payment
// verifier and the anchorer.
package rpcretry

import (
	"context"
	"errors"
	"fmt"
	"time"
)

// ErrPending is an answer, not a failure (e.g. "tx not mined yet"): Do
// returns it at once without retrying.
var ErrPending = errors.New("rpc: pending")

// Do runs fn up to 3 times with backoff base, 2·base on errors.
func Do[T any](ctx context.Context, base time.Duration, fn func() (T, error)) (T, error) {
	var zero T
	var err error
	for attempt := 0; attempt < 3; attempt++ {
		var v T
		if v, err = fn(); err == nil || errors.Is(err, ErrPending) {
			return v, err
		}
		if attempt == 2 {
			break
		}
		select {
		case <-ctx.Done():
			return zero, ctx.Err()
		case <-time.After(base << attempt):
		}
	}
	return zero, fmt.Errorf("rpc: %w", err)
}
