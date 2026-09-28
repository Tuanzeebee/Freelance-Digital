package usecase

import (
	"context"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

func chain(t *testing.T, n int) []entity.OrderEvent {
	t.Helper()
	o := newOrder(entity.StatusAwaitingPayment)
	tx := newFakeTx(o)
	now := time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC)
	for i := 0; i < n; i++ {
		if err := appendEvent(context.Background(), tx, o.ID, "", entity.StatusAwaitingPayment,
			entity.ActorSystem, []byte{byte(i)}, now.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	return tx.events
}

func TestVerifyChain_Intact_ReturnsMinusOne(t *testing.T) {
	if i := VerifyChain(chain(t, 5)); i != -1 {
		t.Fatalf("intact chain reported broken at %d", i)
	}
}

func TestVerifyChain_TamperedEvent_DetectedAtThatEvent(t *testing.T) {
	cases := map[string]func(e *entity.OrderEvent){
		"status":   func(e *entity.OrderEvent) { e.ToStatus = entity.StatusCompleted },
		"actor":    func(e *entity.OrderEvent) { e.Actor = entity.ActorAdmin },
		"evidence": func(e *entity.OrderEvent) { e.EvidenceHash = []byte{9} },
		"time":     func(e *entity.OrderEvent) { e.CreatedAt = e.CreatedAt.Add(time.Microsecond) },
	}
	for name, tamper := range cases {
		evs := chain(t, 5)
		tamper(&evs[2])
		if i := VerifyChain(evs); i != 2 {
			t.Errorf("%s tamper detected at %d, want 2", name, i)
		}
	}
}

func TestVerifyChain_DeletedEvent_Detected(t *testing.T) {
	evs := chain(t, 5)
	evs = append(evs[:1], evs[2:]...)
	if i := VerifyChain(evs); i != 1 {
		t.Fatalf("deletion detected at %d, want 1", i)
	}
}
