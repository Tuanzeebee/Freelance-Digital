package usecase

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Two-admin resolution of a NEEDS_ADMIN provider command (ADR-038 D5,
// O11 = A, docs/escrow/01_DESIGN.md §4.8):
//
//	propose (admin X) → [lookup] → approve (admin Y ≠ X)
//
// Neither X nor Y may be an admin who caused the command. "succeeded" needs
// the bank reference. "failed" is approved only after a Lookup run after the
// proposal, at most LookupFreshFor ago, answered "not found". A proposal
// lapses ResolutionTTL after it was made. Every step is stamped on the
// order's hash chain with hashes only.

const (
	OutcomeSucceeded = "succeeded" // transferred outside the provider
	OutcomeFailed    = "failed"    // not transferred: the executor makes a new command
	ResolutionTTL    = 24 * time.Hour
	LookupFreshFor   = 10 * time.Minute
)

var (
	ErrProposalPending = errors.New("another resolution is waiting for approval")
	ErrProposalExpired = errors.New("the proposal expired before approval; propose again")
	ErrNoProposal      = errors.New("no resolution is waiting for approval")
	ErrLookupRequired  = errors.New(`"not transferred" needs a fresh Lookup answering "not found"`)
	ErrNoProvider      = errors.New("no escrow provider is configured")
)

// ProposeInput is admin X's proposal.
type ProposeInput struct {
	Outcome     string
	Reason      string // 10–500 characters
	TransferRef string // bank transaction id: required for "succeeded", optional for "failed"
}

// SetProvider gives the admin Lookup a provider (nil in manual mode).
func (u *PayoutUsecase) SetProvider(p provider.EscrowProvider, timeout time.Duration) {
	u.provider, u.lookupTimeout = p, timeout
}

func sha(s string) string {
	h := sha256.Sum256([]byte(s))
	return fmt.Sprintf("%x", h)
}

// lockStuck locks a NEEDS_ADMIN command the viewer may act on.
func lockStuck(ctx context.Context, tx *repository.Tx, admin Viewer, id uuid.UUID) (*entity.ProviderCommand, error) {
	c, err := tx.LockCommand(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if c.Status != entity.CmdNeedsAdmin {
		return nil, ErrInvalidState
	}
	if slices.Contains(c.CausedBy, admin.AccountID) {
		return nil, ErrSameActor
	}
	return c, nil
}

// ProposeResolution records admin X's proposal; nothing moves yet.
func (u *PayoutUsecase) ProposeResolution(ctx context.Context, admin Viewer, id uuid.UUID, in ProposeInput) (*entity.ProviderResolution, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	reason, ref := trimmed(in.Reason), trimmed(in.TransferRef)
	switch {
	case in.Outcome != OutcomeSucceeded && in.Outcome != OutcomeFailed:
		return nil, fmt.Errorf("%w: outcome must be succeeded or failed", ErrValidation)
	case len([]rune(reason)) < 10 || len([]rune(reason)) > 500:
		return nil, fmt.Errorf("%w: reason must be 10–500 characters", ErrValidation)
	case in.Outcome == OutcomeSucceeded && ref == "":
		return nil, fmt.Errorf("%w: transfer_ref (bank transaction id) is required for succeeded", ErrValidation)
	case len([]rune(ref)) > 128:
		return nil, fmt.Errorf("%w: transfer_ref max 128 characters", ErrValidation)
	}
	var out *entity.ProviderResolution
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		c, err := lockStuck(ctx, tx, admin, id)
		if err != nil {
			return err
		}
		now := u.now().UTC().Truncate(time.Microsecond)
		live, err := tx.LiveResolution(ctx, c.ID)
		switch {
		case err == nil && now.After(live.ExpiresAt):
			live.Status = entity.ResExpired
			if err := tx.SaveResolution(ctx, live); err != nil {
				return err
			}
		case err == nil:
			return ErrProposalPending
		case !errors.Is(err, repository.ErrNotFound):
			return err
		}
		r := &entity.ProviderResolution{ID: uuid.New(), CommandID: c.ID, Outcome: in.Outcome, Reason: reason, TransferRef: ref,
			ProposedBy: admin.AccountID, ProposedAt: now, ExpiresAt: now.Add(ResolutionTTL), Status: entity.ResProposed}
		if err := tx.InsertResolution(ctx, r); err != nil {
			return err
		}
		out = r
		return appendNote(ctx, tx, c.OrderID, entity.ActorAdmin, noteHash(struct {
			ResolutionID      string `json:"resolution_id"`
			CommandID         string `json:"command_id"`
			Step              string `json:"step"`
			Outcome           string `json:"outcome"`
			ReasonSHA256      string `json:"reason_sha256"`
			TransferRefSHA256 string `json:"transfer_ref_sha256"`
			ProposedBy        string `json:"proposed_by"`
		}{r.ID.String(), c.ID.String(), "proposed", r.Outcome, sha(reason), sha(ref), admin.AccountID.String()}), now)
	})
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.ProposeResolution: %w", err)
	}
	return out, nil
}

// LookupForResolution asks the provider about the command now and records the
// answer on the waiting proposal, for the approver to see.
func (u *PayoutUsecase) LookupForResolution(ctx context.Context, admin Viewer, id uuid.UUID) (*entity.ProviderResolution, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	if u.provider == nil {
		return nil, ErrNoProvider
	}
	c, err := u.store.Command(ctx, id) // never call the provider for an id we do not hold
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.LookupForResolution: %w", err)
	}
	if c.Status != entity.CmdNeedsAdmin {
		return nil, ErrInvalidState
	}
	callCtx, cancel := context.WithTimeout(ctx, u.lookupTimeout)
	res, found, callErr := u.provider.Lookup(callCtx, id)
	cancel()
	status := "not_found"
	switch {
	case errors.Is(callErr, provider.ErrProviderNotConfigured):
		status = "not_configured"
	case callErr != nil:
		status = "error"
	case found:
		status = string(res.Status)
	}
	var out *entity.ProviderResolution
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := lockStuck(ctx, tx, admin, id); err != nil {
			return err
		}
		r, err := tx.LiveResolution(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNoProposal
		}
		if err != nil {
			return err
		}
		now := u.now().UTC().Truncate(time.Microsecond)
		r.LookupAt, r.LookupStatus, r.LookupFound = &now, status, nil
		if callErr == nil {
			r.LookupFound = &found
		}
		out = r
		return tx.SaveResolution(ctx, r)
	})
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.LookupForResolution: %w", err)
	}
	return out, nil
}

// ApproveResolution is admin Y's approval: the command is settled and, for
// "succeeded", the payout is paid as Y's transfer with the proposal's reference.
func (u *PayoutUsecase) ApproveResolution(ctx context.Context, admin Viewer, id uuid.UUID) (*entity.ProviderResolution, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	var out *entity.ProviderResolution
	expired := false
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		c, err := lockStuck(ctx, tx, admin, id)
		if err != nil {
			return err
		}
		r, err := tx.LiveResolution(ctx, c.ID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNoProposal
		}
		if err != nil {
			return err
		}
		if r.ProposedBy == admin.AccountID {
			return ErrSameActor
		}
		now := u.now().UTC().Truncate(time.Microsecond)
		if now.After(r.ExpiresAt) { // commit the lapse, then report it
			expired, r.Status = true, entity.ResExpired
			return tx.SaveResolution(ctx, r)
		}
		status := entity.CmdFailed
		if r.Outcome == OutcomeFailed {
			fresh := r.LookupAt != nil && !r.LookupAt.Before(r.ProposedAt) && now.Sub(*r.LookupAt) <= LookupFreshFor
			if !fresh || r.LookupFound == nil || *r.LookupFound {
				return ErrLookupRequired
			}
		} else {
			p, err := tx.LockPayout(ctx, c.PayoutID)
			if err != nil {
				return err
			}
			if p.Status != "SCHEDULED" {
				return ErrInvalidState
			}
			if err := payPayout(ctx, tx, p, c.AccountID, &admin.AccountID, r.TransferRef, now); err != nil {
				return err
			}
			status = entity.CmdSucceeded
		}
		if err := tx.ResolveCommand(ctx, c.ID, status, admin.AccountID, now, r.Outcome); err != nil {
			return err
		}
		r.Status, r.ApprovedBy, r.ApprovedAt = entity.ResApproved, &admin.AccountID, &now
		if err := tx.SaveResolution(ctx, r); err != nil {
			return err
		}
		out = r
		lookupAt := ""
		if r.LookupAt != nil {
			lookupAt = r.LookupAt.UTC().Format(time.RFC3339Nano)
		}
		return appendNote(ctx, tx, c.OrderID, entity.ActorAdmin, noteHash(struct {
			ResolutionID string `json:"resolution_id"`
			CommandID    string `json:"command_id"`
			Step         string `json:"step"`
			Outcome      string `json:"outcome"`
			ApprovedBy   string `json:"approved_by"`
			LookupStatus string `json:"lookup_status"`
			LookupAt     string `json:"lookup_at"`
		}{r.ID.String(), c.ID.String(), "approved", r.Outcome, admin.AccountID.String(), r.LookupStatus, lookupAt}), now)
	})
	if err == nil && expired {
		err = ErrProposalExpired
	}
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.ApproveResolution: %w", err)
	}
	return out, nil
}

// LatestResolution is the command's latest proposal, with reason and
// reference, for admins (the approver must read what they approve).
func (u *PayoutUsecase) LatestResolution(ctx context.Context, admin Viewer, id uuid.UUID) (*entity.ProviderResolution, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	r, err := u.store.LatestResolution(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("PayoutUsecase.LatestResolution: %w", err)
	}
	return r, nil
}
