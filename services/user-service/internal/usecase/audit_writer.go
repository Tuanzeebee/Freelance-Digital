package usecase

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// AuditWriter is a non-blocking façade around AuditRepository. Producers call
// Enqueue and continue; a background goroutine drains the channel and persists
// rows. If the buffer is full we drop the row and log a warning rather than
// blocking the request path.
type AuditWriter struct {
	repo  repository.AuditRepository
	ch    chan entity.AuditLog
	stop  chan struct{}
	wg    sync.WaitGroup
	flush time.Duration
}

// NewAuditWriter constructs an AuditWriter with the given buffer size and
// kicks off its background consumer.
func NewAuditWriter(repo repository.AuditRepository, bufferSize int) *AuditWriter {
	if bufferSize <= 0 {
		bufferSize = 1024
	}
	w := &AuditWriter{
		repo:  repo,
		ch:    make(chan entity.AuditLog, bufferSize),
		stop:  make(chan struct{}),
		flush: 5 * time.Second,
	}
	w.wg.Add(1)
	go w.run()
	return w
}

// Enqueue submits a log entry for async persistence. Never blocks for more
// than O(few microseconds); drops the entry if the buffer is saturated.
func (w *AuditWriter) Enqueue(log entity.AuditLog) {
	if log.CreatedAt.IsZero() {
		log.CreatedAt = time.Now().UTC()
	}
	if log.Status == "" {
		log.Status = entity.AuditStatusSuccess
	}
	select {
	case w.ch <- log:
	default:
		// Buffer full — drop and report so ops can see it in monitoring.
		dropLog("audit: queue full, dropping entry action=%s", log.Action)
	}
}

// Stop waits for the consumer to drain and exit.
func (w *AuditWriter) Stop(ctx context.Context) {
	close(w.stop)
	done := make(chan struct{})
	go func() {
		w.wg.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-ctx.Done():
	}
}

func (w *AuditWriter) run() {
	defer w.wg.Done()
	for {
		select {
		case <-w.stop:
			// Drain remaining entries before exiting.
			for {
				select {
				case entry := <-w.ch:
					w.persist(entry)
				default:
					return
				}
			}
		case entry := <-w.ch:
			w.persist(entry)
		}
	}
}

func (w *AuditWriter) persist(entry entity.AuditLog) {
	ctx, cancel := context.WithTimeout(context.Background(), w.flush)
	defer cancel()
	if err := w.repo.Insert(ctx, &entry); err != nil {
		dropLog("audit: insert failed action=%s err=%v", entry.Action, err)
	}
}

// MaintainAuditPartitions keeps audit_logs partitions created monthsAhead
// months in advance: once at startup, then every interval until ctx ends.
// A failure is only logged — rows still land in audit_logs_default and the
// next run moves them into their month.
func MaintainAuditPartitions(ctx context.Context, repo repository.AuditRepository, monthsAhead int, every time.Duration) {
	for {
		if n, err := repo.EnsurePartitions(ctx, monthsAhead); err != nil {
			dropLog("audit: partition maintenance failed: %v", err)
		} else if n > 0 {
			log.Printf("audit: created %d audit_logs partition(s)", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(every):
		}
	}
}

// dropLog is a thin wrapper around log.Printf so tests can override it later.
var dropLog = func(format string, args ...any) {
	log.Printf(format, args...)
}
