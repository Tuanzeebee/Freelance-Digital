package provider

import (
	"bytes"
	"context"
	"errors"
	"math/big"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// memStore is an in-memory SandboxStore with the repository's semantics
// (the repository itself is tested against Postgres).
type memStore struct {
	mu     sync.Mutex
	ops    map[uuid.UUID]Command
	refs   map[uuid.UUID]string
	faults map[OpKind][]Fault
	err    error
}

func newMem() *memStore {
	return &memStore{ops: map[uuid.UUID]Command{}, refs: map[uuid.UUID]string{}, faults: map[OpKind][]Fault{}}
}

func (m *memStore) RecordExecution(_ context.Context, cmd Command, ref string) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.err != nil {
		return "", m.err
	}
	if old, ok := m.ops[cmd.ID]; ok {
		if !bytes.Equal(old.Fingerprint(), cmd.Fingerprint()) {
			return "", ErrIdempotencyConflict
		}
		return m.refs[cmd.ID], nil
	}
	m.ops[cmd.ID], m.refs[cmd.ID] = cmd, ref
	return ref, nil
}

func (m *memStore) FindExecution(_ context.Context, id uuid.UUID) (string, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.err != nil {
		return "", false, m.err
	}
	ref, ok := m.refs[id]
	return ref, ok, nil
}

func (m *memStore) TakeFault(_ context.Context, kind OpKind) (Fault, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if q := m.faults[kind]; len(q) > 0 {
		m.faults[kind] = q[1:]
		return q[0], nil
	}
	return Fault{Mode: FaultOK}, nil
}

func (m *memStore) inject(kind OpKind, f Fault, n int) {
	for i := 0; i < n; i++ {
		m.faults[kind] = append(m.faults[kind], f)
	}
}

func cmd(kind OpKind) Command {
	return Command{ID: uuid.New(), Kind: kind, OrderID: uuid.New(), Amount: big.NewInt(150000), Currency: entity.CurrencyVND,
		Recipient: "payout_account:" + uuid.NewString()}
}

func short(t *testing.T) context.Context {
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	t.Cleanup(cancel)
	return ctx
}

func TestEscrowSandbox_SameCommandIDTwice_ExecutesOnceSameRef(t *testing.T) {
	m := newMem()
	s := NewEscrowSandbox(m)
	c := cmd(OpPayout)
	r1, err := s.Execute(context.Background(), c)
	if err != nil || r1.Status != StatusSucceeded || r1.ProviderRef == "" {
		t.Fatalf("first: %+v %v", r1, err)
	}
	r2, err := s.Execute(context.Background(), c)
	if err != nil || r2 != r1 || len(m.ops) != 1 {
		t.Fatalf("resend: %+v %v ops=%d", r2, err, len(m.ops))
	}
	if r, found, err := s.Lookup(context.Background(), c.ID); err != nil || !found || r != r1 {
		t.Fatalf("lookup: %+v %v %v", r, found, err)
	}
}

// F1: a command id is bound to its fingerprint; changing any part of it is
// refused and executes nothing.
func TestEscrowSandbox_CommandIDReusedWithOtherFingerprint_Rejected(t *testing.T) {
	m := newMem()
	s := NewEscrowSandbox(m)
	c := cmd(OpPayout)
	if _, err := s.Execute(context.Background(), c); err != nil {
		t.Fatal(err)
	}
	for name, mut := range map[string]func(*Command){
		"kind":      func(x *Command) { x.Kind = OpRefund },
		"order":     func(x *Command) { x.OrderID = uuid.New() },
		"amount":    func(x *Command) { x.Amount = big.NewInt(1) },
		"recipient": func(x *Command) { x.Recipient = "payout_account:" + uuid.NewString() },
	} {
		x := c
		mut(&x)
		if _, err := s.Execute(context.Background(), x); !errors.Is(err, ErrIdempotencyConflict) || !errors.Is(err, ErrRejected) {
			t.Fatalf("%s changed: %v", name, err)
		}
	}
	if len(m.ops) != 1 {
		t.Fatalf("executions = %d", len(m.ops))
	}
}

// The fingerprint covers every field; currency is checked here because a
// non-VND command never reaches the store.
func TestCommand_Fingerprint_EveryFieldCounts(t *testing.T) {
	c := cmd(OpPayout)
	seen := map[string]bool{string(c.Fingerprint()): true}
	for _, mut := range []func(*Command){
		func(x *Command) { x.Kind = OpRefund }, func(x *Command) { x.OrderID = uuid.New() },
		func(x *Command) { x.Amount = big.NewInt(1) }, func(x *Command) { x.Currency = entity.CurrencyAVAXWei },
		func(x *Command) { x.Recipient = "payout_account:x" },
	} {
		x := c
		mut(&x)
		if seen[string(x.Fingerprint())] {
			t.Fatalf("fingerprint did not change: %+v", x)
		}
		seen[string(x.Fingerprint())] = true
	}
	if y := c; !bytes.Equal(y.Fingerprint(), c.Fingerprint()) || len(c.Fingerprint()) != 32 {
		t.Fatal("fingerprint not stable or not 32 bytes")
	}
}

func TestEscrowSandbox_InvalidCommand_Rejected(t *testing.T) {
	s := NewEscrowSandbox(newMem())
	for name, mut := range map[string]func(*Command){
		"nil id":       func(c *Command) { c.ID = uuid.Nil },
		"bad kind":     func(c *Command) { c.Kind = "hold" },
		"not VND":      func(c *Command) { c.Currency = entity.CurrencyAVAXWei },
		"nil amount":   func(c *Command) { c.Amount = nil },
		"zero amount":  func(c *Command) { c.Amount = big.NewInt(0) },
		"no recipient": func(c *Command) { c.Recipient = "" },
	} {
		c := cmd(OpPayout)
		mut(&c)
		if _, err := s.Execute(context.Background(), c); !errors.Is(err, ErrRejected) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}

// Each fault mode: what Execute answers and what a later Lookup finds.
func TestEscrowSandbox_FaultModes_ExecuteAndLookup(t *testing.T) {
	cases := []struct {
		fault     Fault
		wantErr   error
		wantState Status
		executed  bool
	}{
		{Fault{Mode: FaultOK}, nil, StatusSucceeded, true},
		{Fault{Mode: FaultTimeoutThenSuccess}, nil, StatusUnknown, true},
		{Fault{Mode: FaultTimeoutThenNotDone}, nil, StatusUnknown, false},
		{Fault{Mode: FaultResponseLost}, ErrResponseLost, "", true}, // done, reply lost at once
		{Fault{Mode: FaultError5xx}, ErrRetryable, "", false},
		{Fault{Mode: FaultReject4xx}, ErrRejected, "", false},
		{Fault{Mode: FaultLatency, LatencyMS: 5}, nil, StatusSucceeded, true},
		{Fault{Mode: FaultLatency, LatencyMS: 5000}, nil, StatusUnknown, false}, // the caller gives up first
	}
	for _, tc := range cases {
		m := newMem()
		m.inject(OpPayout, tc.fault, 1)
		s := NewEscrowSandbox(m)
		c := cmd(OpPayout)
		r, err := s.Execute(short(t), c)
		if !errors.Is(err, tc.wantErr) || (tc.wantErr == nil && r.Status != tc.wantState) {
			t.Fatalf("%+v: execute = %+v, %v", tc.fault, r, err)
		}
		_, found, err := s.Lookup(context.Background(), c.ID)
		if err != nil || found != tc.executed {
			t.Fatalf("%+v: lookup found=%v (want %v) err=%v", tc.fault, found, tc.executed, err)
		}
	}
}

// A fault applies to `count` calls, then the sandbox is back to ok; faults are per kind.
func TestEscrowSandbox_FaultCount_ThenOK(t *testing.T) {
	m := newMem()
	m.inject(OpRefund, Fault{Mode: FaultError5xx}, 2)
	s := NewEscrowSandbox(m)
	c := cmd(OpRefund)
	for i := 0; i < 2; i++ {
		if _, err := s.Execute(context.Background(), c); !errors.Is(err, ErrRetryable) {
			t.Fatalf("call %d: %v", i, err)
		}
	}
	if r, err := s.Execute(context.Background(), c); err != nil || r.Status != StatusSucceeded {
		t.Fatalf("after the faults: %+v %v", r, err)
	}
	if r, err := s.Execute(context.Background(), cmd(OpPayout)); err != nil || r.Status != StatusSucceeded {
		t.Fatalf("other kind: %+v %v", r, err)
	}
}

// A store failure while recording is not a success and not a rejection: the
// caller must treat it as unknown and ask Lookup later.
func TestEscrowSandbox_StoreError_NeitherSuccessNorRejected(t *testing.T) {
	m := newMem()
	m.err = errors.New("db down")
	s := NewEscrowSandbox(m)
	if r, err := s.Execute(context.Background(), cmd(OpPayout)); err == nil || errors.Is(err, ErrRejected) || r.Status == StatusSucceeded {
		t.Fatalf("store error: %+v %v", r, err)
	}
	if _, _, err := s.Lookup(context.Background(), uuid.New()); err == nil {
		t.Fatal("lookup with store error: nil")
	}
}

func TestEscrowLicensed_EveryCall_NotConfigured(t *testing.T) {
	var p EscrowProvider = EscrowLicensed{}
	if _, err := p.Execute(context.Background(), cmd(OpPayout)); !errors.Is(err, ErrProviderNotConfigured) {
		t.Fatalf("execute: %v", err)
	}
	if _, _, err := p.Lookup(context.Background(), uuid.New()); !errors.Is(err, ErrProviderNotConfigured) {
		t.Fatalf("lookup: %v", err)
	}
}

func TestValidFaultMode_KnownModesOnly(t *testing.T) {
	for _, m := range []string{"ok", "timeout_then_success", "timeout_then_not_done", "success_response_lost", "error_5xx", "reject_4xx", "latency"} {
		if !ValidFaultMode(m) {
			t.Fatalf("%s invalid", m)
		}
	}
	if ValidFaultMode("latency:5") || ValidFaultMode("") {
		t.Fatal("bad mode accepted")
	}
}

func TestNew_ModeToProvider(t *testing.T) {
	if _, ok := New("sandbox", newMem()).(*EscrowSandbox); !ok {
		t.Fatal("sandbox")
	}
	if _, ok := New("licensed", nil).(EscrowLicensed); !ok {
		t.Fatal("licensed")
	}
	if New("manual", nil) != nil || New("", nil) != nil {
		t.Fatal("manual must have no provider")
	}
}
