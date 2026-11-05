package usecase

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
)

// POST /dev/faults → the sandbox provider sees the fault on its next call,
// through the DB (escrow-service and escrow-worker are two processes).
func TestDev_SetFault_SandboxTakesItThenOK(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	dev := NewDevUsecase(e.store)
	admin := Viewer{AccountID: uuid.New(), Admin: true}
	t.Cleanup(func() { _ = dev.SetFault(ctx, admin, FaultRequest{Kind: "payout", Mode: provider.FaultOK}) })

	if err := dev.SetFault(ctx, Viewer{AccountID: uuid.New()}, FaultRequest{Kind: "payout", Mode: "ok"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("not admin: %v", err)
	}
	// latency_ms is ignored outside the latency mode
	if err := dev.SetFault(ctx, admin, FaultRequest{Kind: "payout", Mode: provider.FaultError5xx, Count: 1, LatencyMS: 9}); err != nil {
		t.Fatal(err)
	}
	if f, err := e.store.TakeFault(ctx, provider.OpPayout); err != nil || f != (provider.Fault{Mode: provider.FaultError5xx}) {
		t.Fatalf("first take: %+v %v", f, err)
	}
	if f, err := e.store.TakeFault(ctx, provider.OpPayout); err != nil || f.Mode != provider.FaultOK {
		t.Fatalf("after count: %+v %v", f, err)
	}
	if err := dev.SetFault(ctx, admin, FaultRequest{Kind: "payout", Mode: provider.FaultLatency, Count: 1, LatencyMS: 30}); err != nil {
		t.Fatal(err)
	}
	if f, _ := e.store.TakeFault(ctx, provider.OpPayout); f != (provider.Fault{Mode: provider.FaultLatency, LatencyMS: 30}) {
		t.Fatalf("latency: %+v", f)
	}
}
