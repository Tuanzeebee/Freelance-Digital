package usecase

import (
	"context"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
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
