package provider

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// EscrowProvider moves money out of escrow: a seller payout or a buyer refund
// (ADR-038 D3, docs/escrow/01_DESIGN.md §4.1). There is no Hold: with the
// sandbox, "holding" is only the ledger entry made when an order is funded.
// A licensed custodian would add it (ADR-038 D3).
type EscrowProvider interface {
	// Execute sends a command. Sending the same Command.ID again returns the
	// first result and never moves money twice. When the outcome is not known
	// (timeout) it returns Result{Status: StatusUnknown} and a nil error; any
	// other non-sentinel error also means "unknown" to the caller.
	Execute(ctx context.Context, cmd Command) (Result, error)
	// Lookup asks about a command already sent; found=false means the
	// provider never received it, so resending the same Command.ID is safe.
	Lookup(ctx context.Context, commandID uuid.UUID) (res Result, found bool, err error)
}

// OpKind is what a command does; main and holdback payouts are both payouts.
type OpKind string

const (
	OpPayout OpKind = "payout"
	OpRefund OpKind = "refund"
)

// Command is one instruction to the provider. ID is the idempotency key.
type Command struct {
	ID       uuid.UUID
	Kind     OpKind
	OrderID  uuid.UUID
	Amount   *big.Int
	Currency entity.Currency
	// Recipient names who is paid without personal data, e.g.
	// "payout_account:<uuid>"; fixed when the command is created.
	Recipient string
}

// Fingerprint is what a command id is bound to: a resend must carry the same
// kind, order, amount, currency and recipient (ADR-038 D5, F1).
func (c Command) Fingerprint() []byte {
	sum := sha256.Sum256([]byte(strings.Join([]string{string(c.Kind), c.OrderID.String(), c.Amount.String(),
		string(c.Currency), c.Recipient}, "\n")))
	return sum[:]
}

// Status is a command's outcome as the provider reports it.
type Status string

const (
	StatusSucceeded Status = "SUCCEEDED"
	StatusFailed    Status = "FAILED"
	StatusUnknown   Status = "UNKNOWN"
)

// Result of Execute or Lookup.
type Result struct {
	Status      Status
	ProviderRef string
}

var (
	ErrProviderNotConfigured = errors.New("provider: escrow provider not configured")
	ErrRetryable             = errors.New("provider: temporary failure, command not executed") // 5xx
	ErrRejected              = errors.New("provider: rejected permanently")                    // 4xx
)

func (c Command) validate() error {
	switch {
	case c.ID == uuid.Nil:
		return fmt.Errorf("%w: command id is required", ErrRejected)
	case c.Kind != OpPayout && c.Kind != OpRefund:
		return fmt.Errorf("%w: unknown kind %q", ErrRejected, c.Kind)
	case c.Currency != entity.CurrencyVND: // FIAT_QR only (ADR-038 D2)
		return fmt.Errorf("%w: currency must be VND", ErrRejected)
	case c.Amount == nil || c.Amount.Sign() <= 0:
		return fmt.Errorf("%w: amount must be positive", ErrRejected)
	case c.Recipient == "" || len(c.Recipient) > 64:
		return fmt.Errorf("%w: recipient is required", ErrRejected)
	}
	return nil
}

// New is the provider for an ESCROW_PROVIDER mode (config.Load already refused
// sandbox outside development/test); nil for manual.
func New(mode string, store SandboxStore) EscrowProvider {
	switch mode {
	case "sandbox":
		return NewEscrowSandbox(store)
	case "licensed":
		return EscrowLicensed{}
	}
	return nil
}

// --- licensed (stub) ---

// EscrowLicensed is where a licensed custodian plugs in (ADR-011 model A).
// None is contracted, so every call fails with ErrProviderNotConfigured.
type EscrowLicensed struct{}

func (EscrowLicensed) Execute(context.Context, Command) (Result, error) {
	return Result{}, ErrProviderNotConfigured
}

func (EscrowLicensed) Lookup(context.Context, uuid.UUID) (Result, bool, error) {
	return Result{}, false, ErrProviderNotConfigured
}

// --- sandbox ---

// Fault modes of the sandbox (01_DESIGN §4.6).
const (
	FaultOK                 = "ok"
	FaultTimeoutThenSuccess = "timeout_then_success" // executes, then hangs until the caller gives up
	FaultTimeoutThenNotDone = "timeout_then_not_done"
	FaultResponseLost       = "success_response_lost" // executes, then the reply is lost (network error at once)
	FaultError5xx           = "error_5xx"
	FaultReject4xx          = "reject_4xx"
	FaultLatency            = "latency" // sleeps LatencyMS, then as ok
)

// MaxFaultLatency bounds the latency mode.
const MaxFaultLatency = 10 * time.Second

// Fault is how the next call of one kind behaves.
type Fault struct {
	Mode      string
	LatencyMS int
}

// ValidFaultMode reports whether mode is one of the sandbox fault modes.
func ValidFaultMode(mode string) bool {
	switch mode {
	case FaultOK, FaultTimeoutThenSuccess, FaultTimeoutThenNotDone, FaultResponseLost, FaultError5xx, FaultReject4xx, FaultLatency:
		return true
	}
	return false
}

// ErrIdempotencyConflict: a command id already executed with another
// fingerprint. The provider refuses rather than guess which one was meant.
var ErrIdempotencyConflict = fmt.Errorf("%w: command id reused with different details", ErrRejected)

// ErrResponseLost is the sandbox's "connection reset after the provider acted":
// not a sentinel, so the caller must treat the outcome as unknown.
var ErrResponseLost = errors.New("provider: connection reset, response lost")

// SandboxStore is the sandbox's persistence (implemented by the repository,
// so the provider never touches the DB itself).
type SandboxStore interface {
	// RecordExecution stores the execution of cmd once. A second call with the
	// same command id returns the ref stored first (ErrIdempotencyConflict if
	// its Fingerprint differs).
	RecordExecution(ctx context.Context, cmd Command, ref string) (storedRef string, err error)
	FindExecution(ctx context.Context, commandID uuid.UUID) (ref string, found bool, err error)
	// TakeFault consumes one injected fault for kind; none left = mode ok.
	TakeFault(ctx context.Context, kind OpKind) (Fault, error)
}

// EscrowSandbox pretends to be a custodian: it records what it "executed" and
// moves no money. Allowed only in development/test (config.Load refuses it
// elsewhere, ADR-038 D4).
type EscrowSandbox struct {
	store SandboxStore
}

// NewEscrowSandbox builds the sandbox provider over its store.
func NewEscrowSandbox(store SandboxStore) *EscrowSandbox { return &EscrowSandbox{store: store} }

// Execute applies the next injected fault for cmd.Kind, then executes once
// per command id. The timeout modes wait for ctx to end, so the caller must
// set a deadline (the executor always does).
func (s *EscrowSandbox) Execute(ctx context.Context, cmd Command) (Result, error) {
	if err := cmd.validate(); err != nil {
		return Result{}, err
	}
	f, err := s.store.TakeFault(ctx, cmd.Kind)
	if err != nil {
		return Result{}, fmt.Errorf("EscrowSandbox.Execute: %w", err)
	}
	switch f.Mode {
	case FaultError5xx:
		return Result{}, ErrRetryable
	case FaultReject4xx:
		return Result{}, fmt.Errorf("%w: sandbox fault reject_4xx", ErrRejected)
	case FaultTimeoutThenNotDone:
		<-ctx.Done()
		return Result{Status: StatusUnknown}, nil
	case FaultTimeoutThenSuccess:
		if _, err := s.record(ctx, cmd); err != nil {
			return Result{}, err
		}
		<-ctx.Done()
		return Result{Status: StatusUnknown}, nil
	case FaultResponseLost:
		if _, err := s.record(ctx, cmd); err != nil {
			return Result{}, err
		}
		return Result{}, ErrResponseLost
	case FaultLatency:
		d := min(time.Duration(f.LatencyMS)*time.Millisecond, MaxFaultLatency)
		select {
		case <-ctx.Done(): // gave up before the provider acted
			return Result{Status: StatusUnknown}, nil
		case <-time.After(d):
		}
	}
	return s.record(ctx, cmd)
}

func (s *EscrowSandbox) record(ctx context.Context, cmd Command) (Result, error) {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	ref, err := s.store.RecordExecution(ctx, cmd, "SBX-"+hex.EncodeToString(b))
	if err != nil {
		if errors.Is(err, ErrRejected) {
			return Result{}, err
		}
		return Result{}, fmt.Errorf("EscrowSandbox.Execute: %w", err)
	}
	return Result{Status: StatusSucceeded, ProviderRef: ref}, nil
}

// Lookup reports a recorded execution. The sandbox never records failures:
// a command it refused or never received is found=false.
func (s *EscrowSandbox) Lookup(ctx context.Context, commandID uuid.UUID) (Result, bool, error) {
	ref, found, err := s.store.FindExecution(ctx, commandID)
	if err != nil {
		return Result{}, false, fmt.Errorf("EscrowSandbox.Lookup: %w", err)
	}
	if !found {
		return Result{}, false, nil
	}
	return Result{Status: StatusSucceeded, ProviderRef: ref}, true, nil
}
