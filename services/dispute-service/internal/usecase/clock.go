package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"sync"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// Clock is the business clock the case, evidence and report usecases start
// with: every deadline rule (response, analysis, review, appeal, info,
// freeze, strikes) and every timestamp compared with one (evidence "added
// after the decision", reports triaged into a case), so they never mix
// clocks. main swaps it for a DevClock in development/test before building
// usecases (01_DESIGN §5). Short tokens on it (staff evidence links, email
// links) are issued and checked on the same clock: a jump only shortens them.
// Real time stays for the EIP-712 deadline, anchoring, the worker intervals
// and rate limits.
var Clock = time.Now

// TopicDevClockAdvanced is escrow's demo clock offset (escrow-service dev_usecase.go).
const TopicDevClockAdvanced = "dev.clock_advanced"

// maxDevOffset bounds an offset taken from the queue (10 years).
const maxDevOffset = 10 * 365 * 24 * 3600

// DevClock is time.Now plus the demo offset escrow announced, read from
// dispute.dev_clock at most once a second so dispute-service and
// dispute-worker agree. It never goes back.
type DevClock struct {
	store  *repository.Store
	mu     sync.Mutex
	offset time.Duration
	readAt time.Time
}

// NewDevClock builds the demo clock over the DB offset.
func NewDevClock(store *repository.Store) *DevClock { return &DevClock{store: store} }

// Now is the demo time; a failed read keeps the last offset.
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

// ApplyClockAdvanced stores escrow's dev.clock_advanced offset. main binds it
// only in development/test, so production never follows a demo clock.
func (c *DevClock) ApplyClockAdvanced(ctx context.Context, payload []byte) error {
	const op = "DevClock.ApplyClockAdvanced"
	var e struct {
		OffsetSeconds *int64 `json:"offset_seconds"`
	}
	if err := json.Unmarshal(payload, &e); err != nil || e.OffsetSeconds == nil ||
		*e.OffsetSeconds < 0 || *e.OffsetSeconds > maxDevOffset {
		return permanent(op, "bad offset")
	}
	if err := c.store.RaiseDevClock(ctx, *e.OffsetSeconds); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}
