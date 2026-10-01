package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

var allStatuses = []entity.Status{
	entity.StatusAwaitingSeller, entity.StatusNegotiating, entity.StatusAnalyzing, entity.StatusInReview,
	entity.StatusAwaitingApproval, entity.StatusAwaitingInfo, entity.StatusConfirmed, entity.StatusEnforced,
	entity.StatusRejected, entity.StatusWithdrawn, entity.StatusAppealWindow, entity.StatusAppealed,
	entity.StatusInAppealReview, entity.StatusClosed, entity.StatusFinal,
}

// Transcribed independently from ADR-006 so a drift in the edge maps fails here.
var wantDispute = map[string]bool{
	"AWAITING_SELLER>NEGOTIATING": true, "AWAITING_SELLER>ANALYZING": true,
	"AWAITING_SELLER>CLOSED": true, "AWAITING_SELLER>WITHDRAWN": true,
	"NEGOTIATING>ANALYZING": true, "NEGOTIATING>CLOSED": true,
	"ANALYZING>IN_REVIEW": true, "ANALYZING>APPEAL_WINDOW": true,
	"IN_REVIEW>APPEAL_WINDOW": true, "IN_REVIEW>AWAITING_APPROVAL": true,
	"AWAITING_APPROVAL>APPEAL_WINDOW": true, "AWAITING_APPROVAL>IN_REVIEW": true,
	"APPEAL_WINDOW>CLOSED": true, "APPEAL_WINDOW>APPEALED": true,
	"APPEAL_WINDOW>WITHDRAWN":   true, // system dispute whose violation was overturned (Phase 8)
	"APPEALED>IN_APPEAL_REVIEW": true, "IN_APPEAL_REVIEW>FINAL": true,
}

var wantViolation = map[string]bool{
	"ANALYZING>IN_REVIEW": true,
	"IN_REVIEW>REJECTED":  true, "IN_REVIEW>CONFIRMED": true, "IN_REVIEW>AWAITING_INFO": true,
	"AWAITING_INFO>IN_REVIEW": true,
	"CONFIRMED>ENFORCED":      true, "CONFIRMED>REJECTED": true,
	"ENFORCED>APPEAL_WINDOW": true,
	"APPEAL_WINDOW>CLOSED":   true, "APPEAL_WINDOW>APPEALED": true,
	"APPEALED>IN_APPEAL_REVIEW": true, "IN_APPEAL_REVIEW>FINAL": true,
}

func TestCanTransition_EveryPair_MatchesADR(t *testing.T) {
	for _, tc := range []struct {
		kind entity.Kind
		want map[string]bool
	}{
		{entity.KindOrderDispute, wantDispute},
		{entity.KindSystemDispute, wantDispute},
		{entity.KindViolation, wantViolation},
	} {
		for _, from := range allStatuses {
			for _, to := range allStatuses {
				key := string(from) + ">" + string(to)
				if got := CanTransition(tc.kind, from, to); got != tc.want[key] {
					t.Errorf("%s %s: got %v, want %v", tc.kind, key, got, tc.want[key])
				}
			}
		}
	}
}

func TestCanTransition_UnknownKind_Rejected(t *testing.T) {
	if CanTransition("bogus", entity.StatusAnalyzing, entity.StatusInReview) {
		t.Fatal("unknown kind must have no edges")
	}
}

func TestCanTransition_Terminals_HaveNoExit(t *testing.T) {
	for _, k := range []entity.Kind{entity.KindOrderDispute, entity.KindViolation} {
		for _, s := range []entity.Status{entity.StatusClosed, entity.StatusFinal, entity.StatusWithdrawn, entity.StatusRejected} {
			if len(edgesOf(k)[s]) != 0 {
				t.Errorf("%s %s must be terminal", k, s)
			}
		}
	}
}

// D6: money moves only at CLOSED/FINAL, and a decision (other than agreement)
// always passes through APPEAL_WINDOW first.
func TestCanTransition_DecisionNeverSkipsAppealWindow(t *testing.T) {
	for _, from := range []entity.Status{entity.StatusAnalyzing, entity.StatusInReview, entity.StatusAwaitingApproval} {
		if CanTransition(entity.KindOrderDispute, from, entity.StatusClosed) {
			t.Errorf("%s→CLOSED would move money without an appeal window", from)
		}
	}
}

func TestInitialStatus_PerKind(t *testing.T) {
	for k, want := range map[entity.Kind]entity.Status{
		entity.KindOrderDispute:  entity.StatusAwaitingSeller,
		entity.KindSystemDispute: entity.StatusAnalyzing,
		entity.KindViolation:     entity.StatusAnalyzing,
	} {
		if got, err := InitialStatus(k); err != nil || got != want {
			t.Errorf("%s: got %s, %v; want %s", k, got, err, want)
		}
	}
	if _, err := InitialStatus("bogus"); err == nil {
		t.Error("unknown kind must fail")
	}
}

// fakeTx is an in-memory CaseTx.
type fakeTx struct {
	saved  []entity.Status
	events []entity.CaseEvent
}

func (f *fakeTx) SaveCase(_ context.Context, c *entity.Case) error {
	f.saved = append(f.saved, c.Status)
	return nil
}

func (f *fakeTx) LastEvent(_ context.Context, _ uuid.UUID) (int, []byte, error) {
	if len(f.events) == 0 {
		return 0, nil, nil
	}
	last := f.events[len(f.events)-1]
	return last.Seq, last.EventHash, nil
}

func (f *fakeTx) AppendEvent(_ context.Context, e entity.CaseEvent) error {
	f.events = append(f.events, e)
	return nil
}

func TestTransition_ValidPath_ChainsEvents(t *testing.T) {
	ctx, tx := context.Background(), &fakeTx{}
	now := time.Date(2026, 9, 30, 10, 0, 0, 123456789, time.UTC)
	c := &entity.Case{ID: uuid.New(), Kind: entity.KindOrderDispute, Status: entity.StatusAwaitingSeller}
	path := []entity.Status{entity.StatusAnalyzing, entity.StatusInReview, entity.StatusAppealWindow, entity.StatusClosed}
	for i, to := range path {
		if err := transition(ctx, tx, c, to, Change{Action: "step", Actor: entity.ActorSystem}, now.Add(time.Duration(i)*time.Minute)); err != nil {
			t.Fatalf("→%s: %v", to, err)
		}
	}
	if c.Status != entity.StatusClosed || len(tx.saved) != 4 || len(tx.events) != 4 {
		t.Fatalf("status %s, saved %d, events %d", c.Status, len(tx.saved), len(tx.events))
	}
	if tx.events[0].FromStatus != entity.StatusAwaitingSeller || tx.events[3].ToStatus != entity.StatusClosed {
		t.Fatalf("event statuses wrong: %+v", tx.events)
	}
	if tx.events[0].CreatedAt.Nanosecond()%1000 != 0 {
		t.Fatal("created_at must be truncated to microseconds like Postgres")
	}
	if i := VerifyChain(tx.events); i != -1 {
		t.Fatalf("chain broken at %d", i)
	}
}

func TestTransition_InvalidEdge_WritesNothing(t *testing.T) {
	tx := &fakeTx{}
	c := &entity.Case{ID: uuid.New(), Kind: entity.KindViolation, Status: entity.StatusInReview}
	err := transition(context.Background(), tx, c, entity.StatusEnforced, Change{Action: "enforce", Actor: entity.ActorAdmin}, time.Now())
	if !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("want ErrInvalidTransition, got %v", err)
	}
	if c.Status != entity.StatusInReview || len(tx.saved) != 0 || len(tx.events) != 0 {
		t.Fatal("rejected transition must not touch the case or the log")
	}
}
