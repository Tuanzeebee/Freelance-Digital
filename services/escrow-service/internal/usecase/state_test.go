package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

var allStatuses = []entity.Status{
	entity.StatusAwaitingPayment, entity.StatusClaimWindow, entity.StatusDisputed, entity.StatusCompleted,
	entity.StatusRefundPending, entity.StatusRefunded, entity.StatusExpired, entity.StatusCancelled,
}

func TestCanTransition_EveryPair_MatchesEdgeTable(t *testing.T) {
	valid := map[[2]entity.Status]bool{
		{entity.StatusAwaitingPayment, entity.StatusClaimWindow}: true,
		{entity.StatusAwaitingPayment, entity.StatusExpired}:     true,
		{entity.StatusAwaitingPayment, entity.StatusCancelled}:   true,
		{entity.StatusExpired, entity.StatusClaimWindow}:         true,
		{entity.StatusClaimWindow, entity.StatusCompleted}:       true,
		{entity.StatusClaimWindow, entity.StatusDisputed}:        true,
		{entity.StatusDisputed, entity.StatusCompleted}:          true,
		{entity.StatusDisputed, entity.StatusRefundPending}:      true,
		{entity.StatusDisputed, entity.StatusClaimWindow}:        true, // withdrawn in M06
		{entity.StatusRefundPending, entity.StatusRefunded}:      true,
	}
	for _, from := range allStatuses {
		for _, to := range allStatuses {
			if got, want := CanTransition(from, to), valid[[2]entity.Status{from, to}]; got != want {
				t.Errorf("%s→%s = %v, want %v", from, to, got, want)
			}
		}
	}
}

func TestCanTransition_TerminalStates_HaveNoExit(t *testing.T) {
	for _, s := range []entity.Status{entity.StatusCompleted, entity.StatusRefunded, entity.StatusCancelled} {
		if len(edges[s]) != 0 {
			t.Errorf("%s must be terminal, has edges %v", s, edges[s])
		}
	}
}

func newOrder(status entity.Status) *entity.Order {
	return &entity.Order{ID: uuid.New(), Status: status}
}

func TestTransition_ValidEdge_SavesAndChainsEvents(t *testing.T) {
	o := newOrder(entity.StatusAwaitingPayment)
	tx := newFakeTx(o)
	now := time.Date(2026, 9, 28, 10, 0, 0, 123456789, time.UTC)
	ctx := context.Background()

	if err := appendEvent(ctx, tx, o.ID, "", entity.StatusAwaitingPayment, entity.ActorBuyer, nil, now); err != nil {
		t.Fatal(err)
	}
	if err := transition(ctx, tx, o, entity.StatusClaimWindow, entity.ActorProviderWebhook, []byte{1, 2}, now); err != nil {
		t.Fatalf("transition: %v", err)
	}
	if err := transition(ctx, tx, o, entity.StatusCompleted, entity.ActorBuyer, nil, now.Add(time.Hour)); err != nil {
		t.Fatalf("transition: %v", err)
	}

	if tx.orders[o.ID].Status != entity.StatusCompleted {
		t.Fatalf("saved status = %s", tx.orders[o.ID].Status)
	}
	if len(tx.events) != 3 || tx.events[1].FromStatus != entity.StatusAwaitingPayment || tx.events[2].Seq != 3 {
		t.Fatalf("events = %+v", tx.events)
	}
	if tx.events[0].CreatedAt.Nanosecond()%1000 != 0 {
		t.Fatal("event time must be truncated to microseconds (Postgres precision)")
	}
	if i := VerifyChain(tx.events); i != -1 {
		t.Fatalf("chain broken at %d", i)
	}
}

func TestTransition_InvalidEdge_WritesNothing(t *testing.T) {
	o := newOrder(entity.StatusCompleted)
	tx := newFakeTx(o)
	err := transition(context.Background(), tx, o, entity.StatusRefunded, entity.ActorAdmin, nil, time.Now())
	if !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("err = %v, want ErrInvalidTransition", err)
	}
	if len(tx.events) != 0 || tx.orders[o.ID].Status != entity.StatusCompleted {
		t.Fatal("invalid transition must not write")
	}
}

func TestTransition_StoreFailure_ReturnsError(t *testing.T) {
	for _, method := range []string{"SaveOrder", "AppendEvent"} {
		o := newOrder(entity.StatusClaimWindow)
		tx := newFakeTx(o)
		tx.failOn = method
		if err := transition(context.Background(), tx, o, entity.StatusDisputed, entity.ActorBuyer, nil, time.Now()); !errors.Is(err, errFake) {
			t.Errorf("%s failure: err = %v", method, err)
		}
	}
}
