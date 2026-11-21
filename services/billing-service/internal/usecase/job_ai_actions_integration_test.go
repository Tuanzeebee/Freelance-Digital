package usecase

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ADR-059: job_import (50) and the per-field job_suggest_* actions (15) keep every ADR-048 guarantee
// (one hold per key, one commit or one release per generation).

func jobImportIn(cost int) GenerateInput {
	return GenerateInput{Action: "job_import", Input: "Tài liệu mô tả job thiết kế logo", ExpectedCost: cost, IdempotencyKey: uuid.NewString()}
}

func ledgerCount(t *testing.T, pool *pgxpool.Pool, gen uuid.UUID, kind string) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.credit_transactions
		WHERE generation_id=$1 AND kind=$2`, gen, kind).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestCreditUsecase_JobActionQuotes_Import50Fields15(t *testing.T) {
	c, _ := newCredits(t, t0)
	acct := uuid.New()
	for code, want := range map[string]int{"job_import": 50, "job_suggest_deliverables": 15, "job_suggest_skills": 15} {
		for _, chars := range []int{1, 8000} {
			if cost, _, err := c.Quote(context.Background(), acct, code, chars); err != nil || cost != want {
				t.Fatalf("%s %d chars: cost=%d err=%v", code, chars, cost, err)
			}
		}
		if _, _, err := c.Quote(context.Background(), acct, code, 8001); !errors.Is(err, ErrInputTooLong) {
			t.Fatalf("%s 8001 chars err=%v", code, err)
		}
	}
	// Replaced by the per-field actions (migration 0008): off, so nothing can be charged for it.
	if _, _, err := c.Quote(context.Background(), acct, "job_smart_assist", 10); !errors.Is(err, ErrActionDisabled) {
		t.Fatalf("job_smart_assist err=%v", err)
	}
}

func TestCreditUsecase_JobImportSameKeyRetried_OneHold(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	in := jobImportIn(50)
	a := mustGenerate(t, c, acct, in)
	b := mustGenerate(t, c, acct, in)
	if a.ID != b.ID {
		t.Fatal("retry made a second generation")
	}
	if n := ledgerCount(t, pool, a.ID, "hold"); n != 1 {
		t.Fatalf("holds = %d", n)
	}
	if w := wallet(t, pool, acct); w.Balance != 0 || w.Held != 50 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_JobImportSameKeyConcurrent_OneGeneration(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	if _, _, err := c.Quote(context.Background(), acct, "job_import", 10); err != nil { // creates the wallet
		t.Fatal(err)
	}
	in := jobImportIn(50)
	var wg sync.WaitGroup
	var mu sync.Mutex
	ids := map[uuid.UUID]bool{}
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			g, err := c.Generate(context.Background(), acct, in)
			if err != nil {
				return // a loser may see a serialization error; it must not hold
			}
			mu.Lock()
			ids[g.ID] = true
			mu.Unlock()
		}()
	}
	wg.Wait()
	if len(ids) != 1 {
		t.Fatalf("generations = %d", len(ids))
	}
	var n int
	_ = pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.credit_transactions t
		JOIN billing.ai_generations g ON g.id = t.generation_id WHERE g.account_id=$1 AND t.kind='hold'`, acct).Scan(&n)
	if n != 1 {
		t.Fatalf("holds = %d", n)
	}
	if w := wallet(t, pool, acct); w.Balance != 0 || w.Held != 50 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_JobImportDuplicateCompleted_OneCommit(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, jobImportIn(50))
	r := GenerateResult{GenerationID: g.ID, OK: true, Output: `{"deliverables":[],"missing":[]}`}
	for i := 0; i < 2; i++ {
		if err := c.Complete(context.Background(), r); err != nil {
			t.Fatal(err)
		}
	}
	if n := ledgerCount(t, pool, g.ID, "commit"); n != 1 {
		t.Fatalf("commits = %d", n)
	}
	if w := wallet(t, pool, acct); w.PeriodUsed != 50 || w.Held != 0 || w.Balance != 0 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_JobImportInvalidOutput_ReleasedOnce(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, jobImportIn(50))
	r := GenerateResult{GenerationID: g.ID, ErrorCode: "invalid_output"}
	for i := 0; i < 2; i++ {
		if err := c.Complete(context.Background(), r); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := c.Generation(context.Background(), acct, g.ID)
	if got.Status != "failed" || ledgerCount(t, pool, g.ID, "release") != 1 || ledgerCount(t, pool, g.ID, "commit") != 0 {
		t.Fatalf("gen = %+v", got)
	}
	if w := wallet(t, pool, acct); w.Balance != 50 || w.Held != 0 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_JobImportSweptThenLateSuccess_Ignored(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, jobImportIn(50))
	if _, err := c.ReleaseStale(context.Background(), t0.Add(4*time.Minute)); err != nil {
		t.Fatal(err)
	}
	if err := c.Complete(context.Background(), GenerateResult{GenerationID: g.ID, OK: true, Output: `{"missing":[]}`}); err != nil {
		t.Fatal(err)
	}
	got, _ := c.Generation(context.Background(), acct, g.ID)
	if got.Status != "failed" || ledgerCount(t, pool, g.ID, "release") != 1 || ledgerCount(t, pool, g.ID, "commit") != 0 {
		t.Fatalf("gen = %+v", got)
	}
	if w := wallet(t, pool, acct); w.Balance != 50 || w.PeriodUsed != 0 {
		t.Fatalf("wallet = %+v", w)
	}
}
