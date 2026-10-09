package usecase

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// fakeAuditRepo captures Insert calls for the AuditWriter tests.
type fakeAuditRepo struct {
	mu          sync.Mutex
	entries     []entity.AuditLog
	err         error
	ensureCalls int
	ensureAhead int
	ensureErr   error
}

func (f *fakeAuditRepo) EnsurePartitions(_ context.Context, monthsAhead int) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.ensureCalls++
	f.ensureAhead = monthsAhead
	return 1, f.ensureErr
}

func (f *fakeAuditRepo) calls() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.ensureCalls
}

func (f *fakeAuditRepo) Insert(_ context.Context, log *entity.AuditLog) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.err != nil {
		return f.err
	}
	f.entries = append(f.entries, *log)
	return nil
}

func (f *fakeAuditRepo) snapshot() []entity.AuditLog {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]entity.AuditLog, len(f.entries))
	copy(out, f.entries)
	return out
}

func TestAuditWriter_EnqueueAndDrain(t *testing.T) {
	repo := &fakeAuditRepo{}
	w := NewAuditWriter(repo, 16)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()
		w.Stop(ctx)
	})

	w.Enqueue(entity.AuditLog{Action: "TEST_ONE"})
	w.Enqueue(entity.AuditLog{Action: "TEST_TWO"})

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if len(repo.snapshot()) == 2 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	got := repo.snapshot()
	if len(got) != 2 {
		t.Fatalf("expected 2 entries; got %d", len(got))
	}
	if got[0].Status != entity.AuditStatusSuccess {
		t.Fatalf("expected default status SUCCESS; got %s", got[0].Status)
	}
	if got[0].CreatedAt.IsZero() {
		t.Fatal("expected CreatedAt to be auto-populated")
	}
}

func TestAuditWriter_DropsWhenBufferFull(t *testing.T) {
	dropped := 0
	originalDrop := dropLog
	dropLog = func(format string, args ...any) {
		dropped++
	}
	t.Cleanup(func() { dropLog = originalDrop })

	// repo with an artificial delay so we can saturate the buffer.
	repo := &slowAuditRepo{delay: 100 * time.Millisecond}
	w := NewAuditWriter(repo, 2)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		w.Stop(ctx)
	})

	// Flood far more than the buffer holds.
	for i := 0; i < 50; i++ {
		w.Enqueue(entity.AuditLog{Action: "FLOOD"})
	}

	// Give the writer a moment for at least one drop to be logged.
	time.Sleep(50 * time.Millisecond)
	if dropped == 0 {
		t.Fatal("expected at least one drop log under saturation")
	}
}

func TestAuditWriter_StopDrainsRemaining(t *testing.T) {
	repo := &fakeAuditRepo{}
	w := NewAuditWriter(repo, 32)

	for i := 0; i < 5; i++ {
		w.Enqueue(entity.AuditLog{Action: "TO_DRAIN"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	w.Stop(ctx)

	if len(repo.snapshot()) != 5 {
		t.Fatalf("expected 5 entries persisted; got %d", len(repo.snapshot()))
	}
}

type slowAuditRepo struct {
	delay time.Duration
}

func (s *slowAuditRepo) Insert(_ context.Context, _ *entity.AuditLog) error {
	time.Sleep(s.delay)
	return nil
}

func (s *slowAuditRepo) EnsurePartitions(context.Context, int) (int, error) { return 0, nil }

func TestMaintainAuditPartitions_RunsAtStartAndRepeats_StopsOnCancel(t *testing.T) {
	repo := &fakeAuditRepo{}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { MaintainAuditPartitions(ctx, repo, 3, 10*time.Millisecond); close(done) }()

	deadline := time.Now().Add(2 * time.Second)
	for repo.calls() < 2 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	if repo.calls() < 2 {
		t.Fatalf("expected a run at start and a repeat; got %d calls", repo.calls())
	}
	repo.mu.Lock()
	ahead := repo.ensureAhead
	repo.mu.Unlock()
	if ahead != 3 {
		t.Fatalf("expected monthsAhead 3; got %d", ahead)
	}
	cancel()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("maintenance loop did not stop after cancel")
	}
}

func TestMaintainAuditPartitions_RepoError_LoggedAndRetried(t *testing.T) {
	var mu sync.Mutex
	logged := 0
	originalDrop := dropLog
	dropLog = func(string, ...any) { mu.Lock(); logged++; mu.Unlock() }
	t.Cleanup(func() { dropLog = originalDrop })

	repo := &fakeAuditRepo{ensureErr: errors.New("db down")}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { MaintainAuditPartitions(ctx, repo, 3, 10*time.Millisecond); close(done) }()

	deadline := time.Now().Add(2 * time.Second)
	for repo.calls() < 2 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	cancel()
	<-done
	mu.Lock()
	defer mu.Unlock()
	if repo.calls() < 2 || logged < 2 {
		t.Fatalf("expected the error to be logged and retried; calls=%d logged=%d", repo.calls(), logged)
	}
}
