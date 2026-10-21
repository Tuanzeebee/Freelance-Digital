package queue

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
)

// fakeOutbox behaves like Store.PublishPending: it hands out pending rows in order, stops at the
// first publish error and keeps that row and the rest pending.
type fakeOutbox struct {
	mu        sync.Mutex
	pending   []uuid.UUID
	published []uuid.UUID
	rounds    int
}

func newFakeOutbox(n int) *fakeOutbox {
	f := &fakeOutbox{}
	for i := 0; i < n; i++ {
		f.pending = append(f.pending, uuid.New())
	}
	return f
}

func (f *fakeOutbox) PublishPending(_ context.Context, batch int,
	publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.rounds++
	n := 0
	for len(f.pending) > 0 && n < batch {
		if err := publish(f.pending[0], "fdasmart.events", "job.closed", []byte(`{}`)); err != nil {
			return n, err
		}
		f.published = append(f.published, f.pending[0])
		f.pending = f.pending[1:]
		n++
	}
	return n, nil
}

func (f *fakeOutbox) publishedCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.published)
}

// flakyPublisher fails its first `fail` calls, like a broker that is down and comes back.
type flakyPublisher struct {
	mu    sync.Mutex
	fail  int
	calls int
	ids   []string // message ids that were accepted
}

func (p *flakyPublisher) Publish(_ context.Context, _, _ string, _ []byte, messageID string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.calls++
	if p.calls <= p.fail {
		return errors.New("broker down")
	}
	p.ids = append(p.ids, messageID)
	return nil
}

// runRelay starts the relay and returns a stop func that cancels it and waits for it to return.
func runRelay(store OutboxStore, pub Publisher, interval time.Duration) (stop func()) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); RunOutboxRelay(ctx, store, pub, interval) }()
	return func() {
		cancel()
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			panic("RunOutboxRelay did not return after its context was cancelled")
		}
	}
}

func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(time.Millisecond)
	}
}

func TestRunOutboxRelay_BrokerDown_RowsStayPendingThenDrain(t *testing.T) {
	// interval is an hour, so only the error backoff can bring the relay back after a failure
	old := errorBackoff
	errorBackoff = 5 * time.Millisecond
	store, pub := newFakeOutbox(3), &flakyPublisher{fail: 2}
	want := append([]uuid.UUID(nil), store.pending...)

	stop := runRelay(store, pub, time.Hour)
	waitFor(t, "all three rows to be published", func() bool { return store.publishedCount() == 3 })
	stop()
	errorBackoff = old

	if len(store.pending) != 0 {
		t.Fatalf("%d rows were lost or left pending", len(store.pending))
	}
	if pub.calls != 5 { // row 1 fails twice (the store stops at the failure), then rows 1-3 go through
		t.Fatalf("publisher called %d times, want 5", pub.calls)
	}
	for i, id := range want {
		if store.published[i] != id || pub.ids[i] != id.String() {
			t.Fatalf("row %d: marked %s, sent as %s, want %s (in order, id as the message id)", i, store.published[i], pub.ids[i], id)
		}
	}
}

func TestRunOutboxRelay_FullBatch_RunsNextRoundWithoutWaiting(t *testing.T) {
	store := newFakeOutbox(250) // 100 + 100 + 50
	stop := runRelay(store, &flakyPublisher{}, time.Hour)
	waitFor(t, "the backlog to drain without waiting an interval", func() bool { return store.publishedCount() == 250 })
	stop()
}

func TestRunOutboxRelay_ContextCancelled_Returns(t *testing.T) {
	stop := runRelay(newFakeOutbox(0), &flakyPublisher{}, time.Hour)
	stop() // panics if the relay is still sleeping on its interval
}
