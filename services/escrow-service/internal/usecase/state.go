package usecase

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// ErrInvalidTransition is returned for any edge not in the table (HTTP 409).
var ErrInvalidTransition = errors.New("invalid order transition")

// edges is the whole escrow state machine (ADR-004 P4). Anything not listed
// is rejected before a single row is written.
var edges = map[entity.Status][]entity.Status{
	entity.StatusAwaitingPayment: {entity.StatusClaimWindow, entity.StatusExpired, entity.StatusCancelled},
	entity.StatusExpired:         {entity.StatusClaimWindow}, // late payment accepted (P7)
	entity.StatusClaimWindow:     {entity.StatusCompleted, entity.StatusDisputed},
	// → CLAIM_WINDOW: buyer withdrew the dispute in M06 (ADR-006 Q6); the
	// window is not extended, so an expired one auto-completes next tick.
	entity.StatusDisputed:      {entity.StatusCompleted, entity.StatusRefundPending, entity.StatusClaimWindow},
	entity.StatusRefundPending: {entity.StatusRefunded},
}

// knownStatus is every status an order can be in (list filters).
var knownStatus = map[entity.Status]bool{
	entity.StatusAwaitingPayment: true, entity.StatusClaimWindow: true, entity.StatusDisputed: true,
	entity.StatusCompleted: true, entity.StatusRefundPending: true, entity.StatusRefunded: true,
	entity.StatusExpired: true, entity.StatusCancelled: true,
}

// CanTransition reports whether from → to is an edge of the state machine.
func CanTransition(from, to entity.Status) bool {
	for _, s := range edges[from] {
		if s == to {
			return true
		}
	}
	return false
}

// OrderTx is the transactional slice of the repository a state change needs.
// Implemented by repository.Tx (inside a DB transaction, order row already
// locked FOR UPDATE) and by an in-memory fake in tests.
type OrderTx interface {
	LockOrder(ctx context.Context, id uuid.UUID) (*entity.Order, error)
	SaveOrder(ctx context.Context, o *entity.Order) error
	LastEvent(ctx context.Context, orderID uuid.UUID) (seq int, hash []byte, err error)
	AppendEvent(ctx context.Context, e entity.OrderEvent) error
	PostLedger(ctx context.Context, entries []entity.LedgerEntry) error
	Enqueue(ctx context.Context, exchange, routingKey string, payload []byte) error
}

// transition moves a locked order along one edge, stamping the event log in
// the same transaction. It is the only writer of orders.status.
func transition(ctx context.Context, tx OrderTx, o *entity.Order, to entity.Status,
	actor entity.Actor, evidence []byte, now time.Time) error {
	if !CanTransition(o.Status, to) {
		return fmt.Errorf("usecase.transition %s→%s: %w", o.Status, to, ErrInvalidTransition)
	}
	from := o.Status
	o.Status, o.UpdatedAt = to, now
	if err := tx.SaveOrder(ctx, o); err != nil {
		return fmt.Errorf("usecase.transition: %w", err)
	}
	if err := appendEvent(ctx, tx, o.ID, from, to, actor, evidence, now); err != nil {
		return fmt.Errorf("usecase.transition: %w", err)
	}
	return nil
}

// appendNote stamps an order's hash chain without changing its status
// (from = to = current status): money leaving through the provider, an
// admin's resolution. It locks the order first so it serialises with
// transition(). evidence is the hash of the record behind the note.
func appendNote(ctx context.Context, tx OrderTx, orderID uuid.UUID, actor entity.Actor, evidence []byte, now time.Time) error {
	o, err := tx.LockOrder(ctx, orderID)
	if err != nil {
		return fmt.Errorf("usecase.appendNote: %w", err)
	}
	return appendEvent(ctx, tx, o.ID, o.Status, o.Status, actor, evidence, now)
}

// appendEvent writes the next hash-chained event of an order.
func appendEvent(ctx context.Context, tx OrderTx, orderID uuid.UUID, from, to entity.Status,
	actor entity.Actor, evidence []byte, now time.Time) error {
	seq, prev, err := tx.LastEvent(ctx, orderID)
	if err != nil {
		return fmt.Errorf("usecase.appendEvent: %w", err)
	}
	e := entity.OrderEvent{
		ID: uuid.New(), OrderID: orderID, Seq: seq + 1, FromStatus: from, ToStatus: to,
		Actor: actor, EvidenceHash: evidence,
		// Postgres keeps microseconds; hash exactly what is stored.
		CreatedAt: now.UTC().Truncate(time.Microsecond),
	}
	e.EventHash = EventHash(prev, e)
	if err := tx.AppendEvent(ctx, e); err != nil {
		return fmt.Errorf("usecase.appendEvent: %w", err)
	}
	return nil
}
