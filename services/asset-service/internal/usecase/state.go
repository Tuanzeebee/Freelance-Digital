package usecase

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// ErrInvalidTransition means the requested move is not an edge of the state
// machine (spec v2 §3.2). It is permanent: redelivery cannot fix it.
var ErrInvalidTransition = errors.New("invalid status transition")

// edges is the complete state machine. Anything not listed is rejected.
var edges = map[string][]string{
	entity.StatusDraft:       {entity.StatusPending, entity.StatusAbandoned},
	entity.StatusPending:     {entity.StatusDetecting, entity.StatusUploadFailed, entity.StatusRejected},
	entity.StatusDetecting:   {entity.StatusPassed, entity.StatusHold, entity.StatusRejected, entity.StatusFailed},
	entity.StatusFailed:      {entity.StatusDetecting},
	entity.StatusHold:        {entity.StatusPassed, entity.StatusRejected},
	entity.StatusPassed:      {entity.StatusRegistering, entity.StatusAbandoned},
	entity.StatusRegistering: {entity.StatusRegistered, entity.StatusPassed},
}

// CanTransition reports whether from → to is an edge of the state machine.
func CanTransition(from, to string) bool {
	for _, s := range edges[from] {
		if s == to {
			return true
		}
	}
	return false
}

// move validates and applies one transition with compare-and-set on the
// asset's current status. Events are written to the outbox in the same DB
// transaction. Invalid edges, unknown assets and lost races are permanent
// (queue.ErrPermanent) — a duplicate or out-of-order event must be dropped,
// not retried.
func move(ctx context.Context, assets repository.AssetRepository, id uuid.UUID, to string, t repository.Transition) (*entity.Asset, error) {
	a, err := assets.GetByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("move %s: %w: %w", id, queue.ErrPermanent, err)
	}
	if err != nil {
		return nil, fmt.Errorf("move %s: %w", id, err)
	}
	// t.From, when set, is the only status this move may start from (a caller's own edge).
	if !CanTransition(a.Status, to) || (t.From != "" && t.From != a.Status) {
		return a, fmt.Errorf("move %s %s→%s: %w: %w", id, a.Status, to, queue.ErrPermanent, ErrInvalidTransition)
	}
	t.ID, t.From, t.To = id, a.Status, to
	if err := assets.Transition(ctx, t); err != nil {
		if errors.Is(err, repository.ErrStaleState) {
			return a, fmt.Errorf("move %s: %w: %w", id, queue.ErrPermanent, err)
		}
		return a, fmt.Errorf("move %s: %w", id, err)
	}
	a.Status = to
	return a, nil
}
