package usecase

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Clock is the business clock new usecases start with (orders, funding,
// settlement, payouts). main swaps it for a DevClock in development/test
// before building them (ADR-038 D6). The executor and anchoring keep real
// time: leases, backoff and chain retries are about processes, not the demo.
var Clock = time.Now

// DevClock is time.Now plus the forward offset of POST /dev/clock, read from
// the DB at most once a second so escrow-service and escrow-worker agree.
type DevClock struct {
	store  *repository.Store
	mu     sync.Mutex
	offset time.Duration
	readAt time.Time
}

// NewDevClock builds the demo clock over the DB offset.
func NewDevClock(store *repository.Store) *DevClock { return &DevClock{store: store} }

// Now is the demo time. A failed read keeps the last offset (the clock never
// goes back on a DB hiccup).
func (c *DevClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	real := time.Now()
	if real.Sub(c.readAt) >= time.Second {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		off, err := c.store.DevClockOffset(ctx)
		cancel()
		if err != nil {
			log.Printf("dev clock: keeping offset %s: %v", c.offset, err)
		} else if off > c.offset {
			c.offset = off
		}
		c.readAt = real
	}
	return real.Add(c.offset)
}
