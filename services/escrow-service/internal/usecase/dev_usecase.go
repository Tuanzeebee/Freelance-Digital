package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// DevUsecase backs the /dev/* demo controls. The routes exist only in
// development/test (ADR-038 D6); this usecase adds an admin-only check.
type DevUsecase struct {
	store *repository.Store
}

// NewDevUsecase constructs a DevUsecase.
func NewDevUsecase(store *repository.Store) *DevUsecase { return &DevUsecase{store: store} }

// FaultRequest injects a sandbox provider fault (01_DESIGN §4.6).
type FaultRequest struct {
	Kind      string
	Mode      string
	Count     int // the next Count calls of Kind behave as Mode; 0 clears
	LatencyMS int // latency mode only
}

const maxFaultCount = 100

// SetFault validates and stores a fault for the sandbox provider.
func (u *DevUsecase) SetFault(ctx context.Context, v Viewer, in FaultRequest) error {
	if !v.Admin {
		return ErrForbidden
	}
	kind := provider.OpKind(in.Kind)
	if kind != provider.OpPayout && kind != provider.OpRefund {
		return fmt.Errorf("%w: kind must be payout or refund", ErrValidation)
	}
	if !provider.ValidFaultMode(in.Mode) {
		return fmt.Errorf("%w: unknown fault mode", ErrValidation)
	}
	if in.Count < 0 || in.Count > maxFaultCount {
		return fmt.Errorf("%w: count must be 0–%d", ErrValidation, maxFaultCount)
	}
	maxMS := int(provider.MaxFaultLatency.Milliseconds())
	if in.Mode == provider.FaultLatency && (in.LatencyMS < 1 || in.LatencyMS > maxMS) {
		return fmt.Errorf("%w: latency_ms must be 1–%d", ErrValidation, maxMS)
	}
	if in.Mode != provider.FaultLatency {
		in.LatencyMS = 0
	}
	if err := u.store.SetFault(ctx, kind, provider.Fault{Mode: in.Mode, LatencyMS: in.LatencyMS}, in.Count); err != nil {
		return fmt.Errorf("DevUsecase.SetFault: %w", err)
	}
	return nil
}

// maxClockStep bounds one /dev/clock call (a claim window is 7 days, a
// holdback 30, a post-release claim 14).
const maxClockStep = 400 * 24 * 60 * 60

// TopicDevClockAdvanced carries the demo clock offset to the other workflow
// services (dispute-service), which honour it only in development/test (01_DESIGN §5).
const TopicDevClockAdvanced = "dev.clock_advanced"

// AdvanceClock moves the demo clock forward (never back) and returns the new
// offset. escrow-service and escrow-worker see it within a second; the same
// commit queues dev.clock_advanced with the total offset (idempotent: a
// consumer keeps the largest offset it has seen).
func (u *DevUsecase) AdvanceClock(ctx context.Context, v Viewer, seconds int64) (time.Duration, error) {
	if !v.Admin {
		return 0, ErrForbidden
	}
	if seconds < 1 || seconds > maxClockStep {
		return 0, fmt.Errorf("%w: advance_seconds must be 1–%d (the clock only moves forward)", ErrValidation, maxClockStep)
	}
	var off time.Duration
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		var err error
		if off, err = tx.AdvanceDevClock(ctx, seconds); err != nil {
			return err
		}
		body, err := json.Marshal(map[string]any{"event_id": uuid.NewString(), "offset_seconds": int64(off / time.Second)})
		if err != nil {
			return err
		}
		return tx.Enqueue(ctx, queue.ExchangePlatformEvents, TopicDevClockAdvanced, body)
	})
	if err != nil {
		return 0, fmt.Errorf("DevUsecase.AdvanceClock: %w", err)
	}
	return off, nil
}

// ClockOffset is the demo clock's current offset.
func (u *DevUsecase) ClockOffset(ctx context.Context, v Viewer) (time.Duration, error) {
	if !v.Admin {
		return 0, ErrForbidden
	}
	off, err := u.store.DevClockOffset(ctx)
	if err != nil {
		return 0, fmt.Errorf("DevUsecase.ClockOffset: %w", err)
	}
	return off, nil
}
