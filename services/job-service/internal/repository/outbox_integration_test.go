package repository

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// outboxStore returns a Store on a fresh database that holds schema job and the outbox table of
// 0006 only. PublishPending drains every pending row of its database, so the tests here must not
// share one with other packages (whose usecases will enqueue events too); each gets its own.
// Skipped without TEST_DATABASE_URL, like the other integration tests (the user needs CREATEDB).
func outboxStore(t *testing.T) *Store {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	name := "outbox_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:16]
	if _, err := admin.Exec(ctx, `CREATE DATABASE `+name); err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		_, _ = admin.Exec(context.Background(), `DROP DATABASE IF EXISTS `+name+` WITH (FORCE)`)
	})
	up, err := os.ReadFile("../../migrations/0006_outbox.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `CREATE SCHEMA job`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, string(up)); err != nil {
		t.Fatalf("0006 up: %v", err)
	}
	return NewStore(pool)
}

// enqueueN commits n outbox rows, one transaction each. The payload is spelled the way jsonb
// prints it, so it reads back byte for byte.
func enqueueN(t *testing.T, s *Store, n int) {
	t.Helper()
	for i := 0; i < n; i++ {
		err := s.InTx(context.Background(), func(tx *Tx) error {
			return tx.Enqueue(context.Background(), "fdasmart.events", fmt.Sprintf("job.k%d", i), []byte(fmt.Sprintf(`{"i": %d}`, i)))
		})
		if err != nil {
			t.Fatal(err)
		}
	}
}

// idsBySeq lists the outbox ids in insert order.
func idsBySeq(t *testing.T, s *Store) []uuid.UUID {
	t.Helper()
	rows, err := s.pool.Query(context.Background(), `SELECT id FROM job.outbox ORDER BY seq`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return ids
}

func outboxCount(t *testing.T, s *Store, where string) int {
	t.Helper()
	var n int
	if err := s.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.outbox WHERE `+where).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestPublishPending_PublishesInSeqOrderAndMarksThem(t *testing.T) {
	s, ctx := outboxStore(t), context.Background()
	enqueueN(t, s, 3)
	want := idsBySeq(t, s)

	var got []uuid.UUID
	var keys, payloads []string
	publish := func(id uuid.UUID, exchange, key string, payload []byte) error {
		if exchange != "fdasmart.events" {
			t.Errorf("exchange = %q", exchange)
		}
		got, keys, payloads = append(got, id), append(keys, key), append(payloads, string(payload))
		return nil
	}
	n, err := s.PublishPending(ctx, 10, publish)
	if err != nil || n != 3 {
		t.Fatalf("PublishPending = %d, %v; want 3, nil", n, err)
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("published ids %v, want seq order %v", got, want)
	}
	if fmt.Sprint(keys) != "[job.k0 job.k1 job.k2]" || fmt.Sprint(payloads) != `[{"i": 0} {"i": 1} {"i": 2}]` {
		t.Fatalf("keys %v payloads %v", keys, payloads)
	}
	if c := outboxCount(t, s, `published_at IS NOT NULL`); c != 3 {
		t.Fatalf("%d rows marked published, want 3", c)
	}
	n, err = s.PublishPending(ctx, 10, func(uuid.UUID, string, string, []byte) error {
		t.Error("a published row was handed out again")
		return nil
	})
	if err != nil || n != 0 {
		t.Fatalf("second PublishPending = %d, %v; want 0, nil", n, err)
	}
}

func TestPublishPending_StopsAtFirstFailure_KeepsRestPending(t *testing.T) {
	s, ctx := outboxStore(t), context.Background()
	enqueueN(t, s, 3)
	ids := idsBySeq(t, s)
	boom := errors.New("broker down")

	calls := 0
	n, err := s.PublishPending(ctx, 10, func(uuid.UUID, string, string, []byte) error {
		if calls++; calls == 2 {
			return boom
		}
		return nil
	})
	if n != 1 || !errors.Is(err, boom) {
		t.Fatalf("PublishPending = %d, %v; want 1 and the publish error", n, err)
	}
	if calls != 2 {
		t.Fatalf("publish called %d times, want it to stop at the failure (2)", calls)
	}
	rows, err := s.pool.Query(ctx, `SELECT attempts, published_at IS NOT NULL FROM job.outbox ORDER BY seq`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var state []string
	for rows.Next() {
		var attempts int
		var published bool
		if err := rows.Scan(&attempts, &published); err != nil {
			t.Fatal(err)
		}
		state = append(state, fmt.Sprintf("%d/%v", attempts, published))
	}
	if got := fmt.Sprint(state); got != "[0/true 1/false 0/false]" {
		t.Fatalf("attempts/published per row = %s, want [0/true 1/false 0/false]", got)
	}

	// the next round resumes at the row that failed
	var got []uuid.UUID
	n, err = s.PublishPending(ctx, 10, func(id uuid.UUID, _, _ string, _ []byte) error { got = append(got, id); return nil })
	if err != nil || n != 2 || fmt.Sprint(got) != fmt.Sprint(ids[1:]) {
		t.Fatalf("retry = %d, %v, ids %v; want 2, nil, %v", n, err, got, ids[1:])
	}
}

func TestPublishPending_TwoRelaysConcurrently_NoRowTwice(t *testing.T) {
	s, ctx := outboxStore(t), context.Background()
	const rows = 50
	enqueueN(t, s, rows)

	var mu sync.Mutex
	seen := map[uuid.UUID]int{}
	publish := func(id uuid.UUID, _, _ string, _ []byte) error {
		time.Sleep(2 * time.Millisecond) // hold the row locks long enough for the relays to overlap
		mu.Lock()
		seen[id]++
		mu.Unlock()
		return nil
	}
	var wg sync.WaitGroup
	for r := 0; r < 2; r++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for {
				n, err := s.PublishPending(ctx, 7, publish)
				if err != nil {
					t.Errorf("PublishPending: %v", err)
					return
				}
				if n == 0 {
					return
				}
			}
		}()
	}
	wg.Wait()

	total := 0
	for id, c := range seen {
		if c != 1 {
			t.Errorf("row %s published %d times", id, c)
		}
		total += c
	}
	if total != rows || len(seen) != rows {
		t.Fatalf("%d publishes of %d distinct rows, want %d of %d", total, len(seen), rows, rows)
	}
	if c := outboxCount(t, s, `published_at IS NULL`); c != 0 {
		t.Fatalf("%d rows still pending", c)
	}
}

func TestEnqueue_RolledBackTx_LeavesNoRow(t *testing.T) {
	s, ctx := outboxStore(t), context.Background()
	enqueueN(t, s, 1) // control: a committed Enqueue does leave its row, so zero below means rollback worked

	err := s.InTx(ctx, func(tx *Tx) error {
		if err := tx.Enqueue(ctx, "fdasmart.events", "job.closed", []byte(`{}`)); err != nil {
			return err
		}
		return errors.New("business step failed")
	})
	if err == nil {
		t.Fatal("InTx swallowed the error")
	}
	if c := outboxCount(t, s, `true`); c != 1 {
		t.Fatalf("outbox holds %d rows, want only the committed control row", c)
	}
	if c := outboxCount(t, s, `routing_key = 'job.closed'`); c != 0 {
		t.Fatalf("rolled-back Enqueue left %d rows", c)
	}
}
