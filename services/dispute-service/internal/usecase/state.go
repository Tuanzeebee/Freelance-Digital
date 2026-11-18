package usecase

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// ErrInvalidTransition is returned for any edge not in the tables (HTTP 409).
var ErrInvalidTransition = errors.New("invalid case transition")

// disputeEdges is the order/system dispute state machine (ADR-006). Money
// only moves after CLOSED or FINAL (D6), never from a decision directly.
var disputeEdges = map[entity.Status][]entity.Status{
	entity.StatusAwaitingSeller: {entity.StatusNegotiating, entity.StatusAnalyzing,
		entity.StatusClosed /* agreement */, entity.StatusWithdrawn},
	entity.StatusNegotiating:      {entity.StatusAnalyzing, entity.StatusClosed /* agreement */},
	entity.StatusAnalyzing:        {entity.StatusInReview, entity.StatusAppealWindow /* deterministic rule */},
	entity.StatusInReview:         {entity.StatusAppealWindow, entity.StatusAwaitingApproval},
	entity.StatusAwaitingApproval: {entity.StatusAppealWindow, entity.StatusInReview},
	// WITHDRAWN: a system dispute whose parent violation was overturned (Phase 8).
	entity.StatusAppealWindow:   {entity.StatusClosed, entity.StatusAppealed, entity.StatusWithdrawn},
	entity.StatusAppealed:       {entity.StatusInAppealReview},
	entity.StatusInAppealReview: {entity.StatusFinal},
}

// violationEdges is the violation report state machine (ADR-006). Freezing
// is a flag beside the status, not a state.
var violationEdges = map[entity.Status][]entity.Status{
	entity.StatusAnalyzing:      {entity.StatusInReview},
	entity.StatusInReview:       {entity.StatusRejected, entity.StatusConfirmed, entity.StatusAwaitingInfo},
	entity.StatusAwaitingInfo:   {entity.StatusInReview},
	entity.StatusConfirmed:      {entity.StatusEnforced, entity.StatusRejected}, // admin only
	entity.StatusEnforced:       {entity.StatusAppealWindow},                    // saga finished
	entity.StatusAppealWindow:   {entity.StatusClosed, entity.StatusAppealed},
	entity.StatusAppealed:       {entity.StatusInAppealReview},
	entity.StatusInAppealReview: {entity.StatusFinal},
}

// postReleaseEdges is disputeEdges without machine analysis: a seller who
// contests or stays silent sends the case straight to a person (ADR-053).
var postReleaseEdges = func() map[entity.Status][]entity.Status {
	m := map[entity.Status][]entity.Status{}
	for k, v := range disputeEdges {
		m[k] = v
	}
	m[entity.StatusAwaitingSeller] = []entity.Status{entity.StatusNegotiating, entity.StatusInReview,
		entity.StatusClosed, entity.StatusWithdrawn}
	m[entity.StatusNegotiating] = []entity.Status{entity.StatusInReview, entity.StatusClosed}
	delete(m, entity.StatusAnalyzing)
	return m
}()

func edgesOf(k entity.Kind) map[entity.Status][]entity.Status {
	switch k {
	case entity.KindPostRelease:
		return postReleaseEdges
	case entity.KindOrderDispute, entity.KindSystemDispute:
		return disputeEdges
	case entity.KindViolation:
		return violationEdges
	}
	return nil
}

// InitialStatus is the status a new case of kind k is created in.
func InitialStatus(k entity.Kind) (entity.Status, error) {
	switch k {
	case entity.KindOrderDispute, entity.KindPostRelease:
		return entity.StatusAwaitingSeller, nil
	case entity.KindSystemDispute, entity.KindViolation:
		return entity.StatusAnalyzing, nil
	}
	return "", fmt.Errorf("usecase.InitialStatus: unknown kind %q", k)
}

// CanTransition reports whether from → to is an edge of kind k's machine.
func CanTransition(k entity.Kind, from, to entity.Status) bool {
	for _, s := range edgesOf(k)[from] {
		if s == to {
			return true
		}
	}
	return false
}

// CaseTx is the transactional slice of the repository a state change needs.
// Implemented by the repository inside a DB transaction (case row already
// locked FOR UPDATE) and by an in-memory fake in tests.
type CaseTx interface {
	SaveCase(ctx context.Context, c *entity.Case) error
	LastEvent(ctx context.Context, caseID uuid.UUID) (seq int, hash []byte, err error)
	AppendEvent(ctx context.Context, e entity.CaseEvent) error
}

// Change describes who moved a case and why, for the event log.
type Change struct {
	Action  string
	Actor   entity.Actor
	ActorID *uuid.UUID
	Payload []byte // hash of the decision/evidence behind the change
	Summary string // public, no PII
}

// transition moves a locked case along one edge, stamping the event log in
// the same transaction. It is the only writer of cases.status.
func transition(ctx context.Context, tx CaseTx, c *entity.Case, to entity.Status, ch Change, now time.Time) error {
	if !CanTransition(c.Kind, c.Status, to) {
		return fmt.Errorf("usecase.transition %s %s→%s: %w", c.Kind, c.Status, to, ErrInvalidTransition)
	}
	from := c.Status
	c.Status, c.UpdatedAt = to, now
	if err := tx.SaveCase(ctx, c); err != nil {
		return fmt.Errorf("usecase.transition: %w", err)
	}
	if err := appendEvent(ctx, tx, c.ID, from, to, ch, now); err != nil {
		return fmt.Errorf("usecase.transition: %w", err)
	}
	return nil
}

// appendEvent writes the next hash-chained event of a case. from is empty
// for the creation event.
func appendEvent(ctx context.Context, tx CaseTx, caseID uuid.UUID, from, to entity.Status, ch Change, now time.Time) error {
	seq, prev, err := tx.LastEvent(ctx, caseID)
	if err != nil {
		return fmt.Errorf("usecase.appendEvent: %w", err)
	}
	e := entity.CaseEvent{
		ID: uuid.New(), CaseID: caseID, Seq: seq + 1, FromStatus: from, ToStatus: to,
		Action: ch.Action, ActorRole: ch.Actor, ActorID: ch.ActorID, PayloadHash: ch.Payload,
		PublicSummary: ch.Summary,
		// Postgres keeps microseconds; hash exactly what is stored.
		CreatedAt: now.UTC().Truncate(time.Microsecond),
	}
	e.EventHash = EventHash(prev, e)
	if err := tx.AppendEvent(ctx, e); err != nil {
		return fmt.Errorf("usecase.appendEvent: %w", err)
	}
	return nil
}
