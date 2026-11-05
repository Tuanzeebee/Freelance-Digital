package repository

import (
	"context"
	"errors"
	"math/big"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
)

func sandboxCmd(kind provider.OpKind) provider.Command {
	return provider.Command{ID: uuid.New(), Kind: kind, OrderID: uuid.New(), Amount: big.NewInt(150000), Currency: entity.CurrencyVND,
		Recipient: "payout_account:" + uuid.NewString()}
}

func clearFaults(t *testing.T, s *Store) {
	t.Helper()
	for _, k := range []provider.OpKind{provider.OpPayout, provider.OpRefund} {
		if err := s.SetFault(context.Background(), k, provider.Fault{Mode: provider.FaultOK}, 0); err != nil {
			t.Fatal(err)
		}
	}
}

// 01_DESIGN §4.7 #3: one command id is executed at most once, even when it is
// sent concurrently: one row, and every caller gets the same ref.
func TestSandboxStore_SameCommandConcurrently_OneRowSameRef(t *testing.T) {
	s, pool := testStore(t)
	ctx := context.Background()
	c := sandboxCmd(provider.OpPayout)
	const n = 20
	refs := make([]string, n)
	errs := make([]error, n)
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			refs[i], errs[i] = s.RecordExecution(ctx, c, "SBX-"+uuid.NewString()[:8])
		}(i)
	}
	wg.Wait()
	for i := 0; i < n; i++ {
		if errs[i] != nil || refs[i] != refs[0] {
			t.Fatalf("call %d: ref %q (first %q) err %v", i, refs[i], refs[0], errs[i])
		}
	}
	var rows int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM escrow.sandbox_operations WHERE command_id = $1`, c.ID).Scan(&rows); err != nil || rows != 1 {
		t.Fatalf("rows = %d, %v", rows, err)
	}
	if ref, found, err := s.FindExecution(ctx, c.ID); err != nil || !found || ref != refs[0] {
		t.Fatalf("find: %q %v %v", ref, found, err)
	}
	if _, found, err := s.FindExecution(ctx, uuid.New()); err != nil || found {
		t.Fatalf("find unknown: %v %v", found, err)
	}
}

func TestSandboxStore_CommandIDReusedWithOtherFingerprint_Conflict(t *testing.T) {
	s, _ := testStore(t)
	ctx := context.Background()
	c := sandboxCmd(provider.OpRefund)
	if _, err := s.RecordExecution(ctx, c, "SBX-a"+uuid.NewString()[:8]); err != nil {
		t.Fatal(err)
	}
	other := c
	other.Amount = big.NewInt(149999)
	if _, err := s.RecordExecution(ctx, other, "SBX-b"+uuid.NewString()[:8]); !errors.Is(err, provider.ErrIdempotencyConflict) {
		t.Fatalf("other amount: %v", err)
	}
	other = c
	other.Kind = provider.OpPayout
	if _, err := s.RecordExecution(ctx, other, "SBX-c"+uuid.NewString()[:8]); !errors.Is(err, provider.ErrIdempotencyConflict) {
		t.Fatalf("other kind: %v", err)
	}
	other = c
	other.Recipient = "payout_account:" + uuid.NewString()
	if _, err := s.RecordExecution(ctx, other, "SBX-d"+uuid.NewString()[:8]); !errors.Is(err, provider.ErrIdempotencyConflict) {
		t.Fatalf("other recipient: %v", err)
	}
	other = c
	other.OrderID = uuid.New()
	if _, err := s.RecordExecution(ctx, other, "SBX-e"+uuid.NewString()[:8]); !errors.Is(err, provider.ErrIdempotencyConflict) {
		t.Fatalf("other order: %v", err)
	}
	if ref, err := s.RecordExecution(ctx, c, "SBX-f"+uuid.NewString()[:8]); err != nil || !strings.HasPrefix(ref, "SBX-a") {
		t.Fatalf("same fingerprint resend: %q %v", ref, err)
	}
}

// count faults are handed out exactly count times, even to concurrent callers.
func TestSandboxStore_TakeFaultConcurrently_ExactlyCount(t *testing.T) {
	s, _ := testStore(t)
	ctx := context.Background()
	t.Cleanup(func() { clearFaults(t, s) })
	if err := s.SetFault(ctx, provider.OpPayout, provider.Fault{Mode: provider.FaultError5xx}, 5); err != nil {
		t.Fatal(err)
	}
	var mu sync.Mutex
	got := map[string]int{}
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			f, err := s.TakeFault(ctx, provider.OpPayout)
			if err != nil {
				t.Error(err)
				return
			}
			mu.Lock()
			got[f.Mode]++
			mu.Unlock()
		}()
	}
	wg.Wait()
	if got[provider.FaultError5xx] != 5 || got[provider.FaultOK] != 15 {
		t.Fatalf("faults taken: %v", got)
	}
	if f, _ := s.TakeFault(ctx, provider.OpRefund); f.Mode != provider.FaultOK {
		t.Fatalf("other kind: %v", f)
	}
	// SetFault replaces the fault; count 0 clears it
	if err := s.SetFault(ctx, provider.OpPayout, provider.Fault{Mode: provider.FaultLatency, LatencyMS: 20}, 1); err != nil {
		t.Fatal(err)
	}
	if f, _ := s.TakeFault(ctx, provider.OpPayout); f.Mode != provider.FaultLatency || f.LatencyMS != 20 {
		t.Fatalf("replaced fault: %+v", f)
	}
}

// The sandbox over the real store: a command that executes and then times out
// is found by Lookup with the same ref a resend returns (the executor's
// reconcile path, P4).
func TestEscrowSandbox_TimeoutThenSuccessOnPostgres_LookupFindsIt(t *testing.T) {
	s, _ := testStore(t)
	t.Cleanup(func() { clearFaults(t, s) })
	if err := s.SetFault(context.Background(), provider.OpRefund, provider.Fault{Mode: provider.FaultTimeoutThenSuccess}, 1); err != nil {
		t.Fatal(err)
	}
	p := provider.NewEscrowSandbox(s)
	c := sandboxCmd(provider.OpRefund)
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	if r, err := p.Execute(ctx, c); err != nil || r.Status != provider.StatusUnknown {
		t.Fatalf("execute: %+v %v", r, err)
	}
	found, ok, err := p.Lookup(context.Background(), c.ID)
	if err != nil || !ok || found.Status != provider.StatusSucceeded {
		t.Fatalf("lookup: %+v %v %v", found, ok, err)
	}
	if again, err := p.Execute(context.Background(), c); err != nil || again != found {
		t.Fatalf("resend: %+v %v, want %+v", again, err, found)
	}
}
