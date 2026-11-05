package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// ExecutorSettings are the executor's limits (config PROVIDER_*).
type ExecutorSettings struct {
	Provider    string // "sandbox" | "licensed": recorded on each command
	CallTimeout time.Duration
	Lease       time.Duration // > CallTimeout (config.Load refuses otherwise)
	MaxSends    int
	MaxLookups  int
}

// ExecutorUsecase executes scheduled VND payouts through the escrow provider
// (ADR-038 D5, docs/escrow/01_DESIGN.md §4.4). Every command carries one
// command_id for life; a command whose outcome is unknown is only ever asked
// about (Lookup), never resent, until the provider says it never received it.
// Refunds stay manual until Checkpoint 2B.
type ExecutorUsecase struct {
	store *repository.Store
	p     provider.EscrowProvider
	cfg   ExecutorSettings
	now   func() time.Time // real time: leases are about processes, not the demo clock
}

// NewExecutorUsecase builds the executor.
func NewExecutorUsecase(store *repository.Store, p provider.EscrowProvider, cfg ExecutorSettings) *ExecutorUsecase {
	return &ExecutorUsecase{store: store, p: p, cfg: cfg, now: time.Now}
}

const (
	executorBatch      = 20
	lookupRetryAfter   = 30 * time.Second
	errRejected        = "rejected"
	errNotConfigured   = "provider_not_configured"
	errRetryExhausted  = "retry_exhausted"
	errLookupExhausted = "lookup_exhausted"
	errProviderFailed  = "provider_failed"
	errPayoutState     = "payout_not_scheduled"
)

// backoff after the n-th send failed with a retryable error: 10s, 30s, 90s, 270s.
func backoff(sends int) time.Duration {
	d := 10 * time.Second
	for i := 1; i < sends && i < 4; i++ {
		d *= 3
	}
	return d
}

// Run is one executor round: create commands, reclaim dead leases, send due
// commands, reconcile unknown ones. It returns how many commands it acted on.
func (u *ExecutorUsecase) Run(ctx context.Context) (int, error) {
	now := u.now().UTC()
	created, err := u.store.CreatePayoutCommands(ctx, u.cfg.Provider, now)
	if err != nil {
		return 0, fmt.Errorf("ExecutorUsecase.Run: %w", err)
	}
	reclaimed, err := u.store.ReclaimLeases(ctx, now)
	if err != nil {
		return created, fmt.Errorf("ExecutorUsecase.Run: %w", err)
	}
	sent, errSend := u.sendDue(ctx)
	looked, errLookup := u.reconcileDue(ctx)
	if err := errors.Join(errSend, errLookup); err != nil {
		return created + reclaimed + sent + looked, fmt.Errorf("ExecutorUsecase.Run: %w", err)
	}
	return created + reclaimed + sent + looked, nil
}

func toCommand(c *entity.ProviderCommand) provider.Command {
	return provider.Command{ID: c.ID, Kind: provider.OpPayout, OrderID: c.OrderID, Amount: c.Amount,
		Currency: c.Currency, Recipient: "payout_account:" + c.AccountID.String()}
}

// sendDue sends claimed PENDING commands one by one.
// ponytail: sequential calls; run them in parallel if payouts pile up.
func (u *ExecutorUsecase) sendDue(ctx context.Context) (int, error) {
	now := u.now().UTC()
	claimed, err := u.store.ClaimPending(ctx, now, now.Add(u.cfg.Lease), executorBatch)
	if err != nil {
		return 0, err
	}
	var errs []error
	for _, c := range claimed {
		callCtx, cancel := context.WithTimeout(ctx, u.cfg.CallTimeout)
		res, callErr := u.p.Execute(callCtx, toCommand(c))
		cancel()
		metrics.ProviderCalls.Inc("execute", callResult(res, callErr))
		if err := u.recordSend(ctx, c, res, callErr); err != nil {
			errs = append(errs, err)
		}
	}
	return len(claimed), errors.Join(errs...)
}

func callResult(res provider.Result, err error) string {
	switch {
	case err == nil && res.Status == provider.StatusSucceeded:
		return "succeeded"
	case errors.Is(err, provider.ErrRetryable):
		return "retryable"
	case errors.Is(err, provider.ErrRejected):
		return "rejected"
	case errors.Is(err, provider.ErrProviderNotConfigured):
		return "not_configured"
	}
	return "unknown"
}

// recordSend applies a send's outcome, only if the command is still the
// IN_FLIGHT send we made (a reclaimed lease or a later resend wins).
func (u *ExecutorUsecase) recordSend(ctx context.Context, sent *entity.ProviderCommand, res provider.Result, callErr error) error {
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		c, err := tx.LockCommand(ctx, sent.ID)
		if err != nil {
			return err
		}
		if c.Status != entity.CmdInFlight || c.Sends != sent.Sends {
			return nil // late answer: reconcile asks the provider instead
		}
		now := u.now().UTC()
		c.LeaseUntil, c.UpdatedAt, c.NextAttemptAt = nil, now, now
		switch {
		case callErr == nil && res.Status == provider.StatusSucceeded:
			return u.succeed(ctx, tx, c, res.ProviderRef, now)
		case errors.Is(callErr, provider.ErrRetryable):
			if c.Sends >= u.cfg.MaxSends {
				c.Status, c.LastError = entity.CmdNeedsAdmin, errRetryExhausted
			} else {
				c.Status, c.NextAttemptAt = entity.CmdPending, now.Add(backoff(c.Sends))
			}
		case errors.Is(callErr, provider.ErrProviderNotConfigured):
			c.Status, c.LastError = entity.CmdNeedsAdmin, errNotConfigured // stop: no retry, nothing paid
		case errors.Is(callErr, provider.ErrRejected):
			c.Status, c.LastError = entity.CmdNeedsAdmin, errRejected
		default: // timeout, lost response, transport error: only a Lookup may decide
			c.Status = entity.CmdUnknown
		}
		return tx.SaveCommand(ctx, c)
	})
	if err != nil {
		return fmt.Errorf("ExecutorUsecase.recordSend %s: %w", sent.ID, err)
	}
	return nil
}

// reconcileDue asks the provider about UNKNOWN commands.
func (u *ExecutorUsecase) reconcileDue(ctx context.Context) (int, error) {
	now := u.now().UTC()
	claimed, err := u.store.ClaimUnknown(ctx, now, now.Add(lookupRetryAfter), executorBatch)
	if err != nil {
		return 0, err
	}
	var errs []error
	for _, c := range claimed {
		callCtx, cancel := context.WithTimeout(ctx, u.cfg.CallTimeout)
		res, found, callErr := u.p.Lookup(callCtx, c.ID)
		cancel()
		r := "not_found"
		if found {
			r = string(res.Status)
		}
		if callErr != nil {
			r = callResult(res, callErr)
		}
		metrics.ProviderCalls.Inc("lookup", r)
		if err := u.recordLookup(ctx, c, res, found, callErr); err != nil {
			errs = append(errs, err)
		}
	}
	return len(claimed), errors.Join(errs...)
}

func (u *ExecutorUsecase) recordLookup(ctx context.Context, asked *entity.ProviderCommand, res provider.Result,
	found bool, callErr error) error {
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		c, err := tx.LockCommand(ctx, asked.ID)
		if err != nil {
			return err
		}
		if c.Status != entity.CmdUnknown || c.Lookups != asked.Lookups {
			return nil
		}
		now := u.now().UTC()
		c.UpdatedAt = now
		switch {
		case errors.Is(callErr, provider.ErrProviderNotConfigured):
			c.Status, c.LastError = entity.CmdNeedsAdmin, errNotConfigured
		case callErr != nil || (found && res.Status == provider.StatusUnknown):
			if c.Lookups < u.cfg.MaxLookups {
				return nil // asked again after lookupRetryAfter (set when claimed)
			}
			c.Status, c.LastError = entity.CmdNeedsAdmin, errLookupExhausted
		case found && res.Status == provider.StatusSucceeded:
			return u.succeed(ctx, tx, c, res.ProviderRef, now)
		case found:
			c.Status, c.LastError = entity.CmdNeedsAdmin, errProviderFailed
		default: // the provider never received it: resending the same command_id is safe
			if c.Sends >= u.cfg.MaxSends {
				c.Status, c.LastError = entity.CmdNeedsAdmin, errRetryExhausted
			} else {
				c.Status, c.NextAttemptAt = entity.CmdPending, now
			}
		}
		return tx.SaveCommand(ctx, c)
	})
	if err != nil {
		return fmt.Errorf("ExecutorUsecase.recordLookup %s: %w", asked.ID, err)
	}
	return nil
}

// succeed pays the payout the provider executed and stamps the order's hash
// chain. A payout that is no longer SCHEDULED is never paid twice: the
// command goes to an admin instead.
func (u *ExecutorUsecase) succeed(ctx context.Context, tx *repository.Tx, c *entity.ProviderCommand, ref string, now time.Time) error {
	c.ProviderRef = ref
	p, err := tx.LockPayout(ctx, c.PayoutID)
	if err != nil {
		return err
	}
	if p.Status != "SCHEDULED" {
		c.Status, c.LastError = entity.CmdNeedsAdmin, errPayoutState
		return tx.SaveCommand(ctx, c)
	}
	if err := payPayout(ctx, tx, p, c.AccountID, nil, ref, now); err != nil {
		return err
	}
	if err := appendNote(ctx, tx, p.OrderID, entity.ActorSystem, noteHash(struct {
		CommandID   string `json:"command_id"`
		Kind        string `json:"kind"`
		PayoutID    string `json:"payout_id"`
		ProviderRef string `json:"provider_ref"`
	}{c.ID.String(), "payout", p.ID.String(), ref}), now); err != nil {
		return err
	}
	c.Status, c.LastError = entity.CmdSucceeded, ""
	return tx.SaveCommand(ctx, c)
}

// noteHash is the evidence hash of a chain note: SHA-256 of its JSON (fixed
// field order, so anyone holding the record can recompute it).
func noteHash(v any) []byte {
	b, _ := json.Marshal(v) // strings only: cannot fail
	h := sha256.Sum256(b)
	return h[:]
}

// --- admin resolution (01_DESIGN §4.8)

// ResolveInput is an admin's resolution of a NEEDS_ADMIN command.
type ResolveInput struct {
	Outcome     string // "succeeded" (transferred outside, transfer_ref = bank txn) | "failed" (not transferred)
	Reason      string // 10–500 characters
	TransferRef string // 1–128 characters: bank txn id, or the provider's inquiry ticket for "failed"
}

const (
	OutcomeSucceeded = "succeeded"
	OutcomeFailed    = "failed"
)

func sha(s string) string {
	h := sha256.Sum256([]byte(s))
	return fmt.Sprintf("%x", h)
}

// ResolveCommand settles a stuck command. The resolver must be an admin other
// than the one who caused the command; reason and reference are required;
// the decision is stamped on the order's hash chain (hashes only).
func (u *PayoutUsecase) ResolveCommand(ctx context.Context, admin Viewer, id uuid.UUID, in ResolveInput) (*entity.ProviderCommand, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	if in.Outcome != OutcomeSucceeded && in.Outcome != OutcomeFailed {
		return nil, fmt.Errorf("%w: outcome must be succeeded or failed", ErrValidation)
	}
	reason, ref := trimmed(in.Reason), trimmed(in.TransferRef)
	if n := len([]rune(reason)); n < 10 || n > 500 {
		return nil, fmt.Errorf("%w: reason must be 10–500 characters", ErrValidation)
	}
	if n := len([]rune(ref)); n < 1 || n > 128 {
		return nil, fmt.Errorf("%w: transfer_ref is required, max 128 characters", ErrValidation)
	}
	var out *entity.ProviderCommand
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		c, err := tx.LockCommand(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if c.Status != entity.CmdNeedsAdmin {
			return ErrInvalidState
		}
		if c.CreatedBy != nil && *c.CreatedBy == admin.AccountID {
			return ErrSameActor
		}
		now := u.now().UTC().Truncate(time.Microsecond)
		status := entity.CmdFailed
		if in.Outcome == OutcomeSucceeded {
			p, err := tx.LockPayout(ctx, c.PayoutID)
			if err != nil {
				return err
			}
			if p.Status != "SCHEDULED" {
				return ErrInvalidState
			}
			if err := payPayout(ctx, tx, p, c.AccountID, &admin.AccountID, ref, now); err != nil {
				return err
			}
			status = entity.CmdSucceeded
		}
		if err := tx.ResolveCommand(ctx, c.ID, status, admin.AccountID, now, in.Outcome, reason, ref); err != nil {
			return err
		}
		if err := appendNote(ctx, tx, c.OrderID, entity.ActorAdmin, noteHash(struct {
			CommandID         string `json:"command_id"`
			Outcome           string `json:"outcome"`
			ReasonSHA256      string `json:"reason_sha256"`
			TransferRefSHA256 string `json:"transfer_ref_sha256"`
			ResolvedBy        string `json:"resolved_by"`
		}{c.ID.String(), in.Outcome, sha(reason), sha(ref), admin.AccountID.String()}), now); err != nil {
			return err
		}
		c.Status, c.ResolvedBy, c.ResolvedAt, c.ResolutionOutcome = status, &admin.AccountID, &now, in.Outcome
		out = c
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.ResolveCommand: %w", err)
	}
	return out, nil
}

// ProviderCommands lists commands by status for the admin (default NEEDS_ADMIN).
func (u *PayoutUsecase) ProviderCommands(ctx context.Context, admin Viewer, status string) ([]*entity.ProviderCommand, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	if status == "" {
		status = entity.CmdNeedsAdmin
	}
	switch status {
	case entity.CmdPending, entity.CmdInFlight, entity.CmdUnknown, entity.CmdSucceeded, entity.CmdFailed, entity.CmdNeedsAdmin:
	default:
		return nil, fmt.Errorf("%w: unknown status", ErrValidation)
	}
	out, err := u.store.ProviderCommands(ctx, status, 200)
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.ProviderCommands: %w", err)
	}
	return out, nil
}
