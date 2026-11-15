package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

func newCredits(t *testing.T, at time.Time) (*CreditUsecase, *pgxpool.Pool) {
	t.Helper()
	store, pool := newTestStore(t)
	return NewCreditUsecase(store, fixedClock(at)), pool
}

func genIn(input string, cost int) GenerateInput {
	return GenerateInput{Action: "job_brief_optimize", Input: input, ExpectedCost: cost, IdempotencyKey: uuid.NewString()}
}

func mustGenerate(t *testing.T, c *CreditUsecase, acct uuid.UUID, in GenerateInput) *entity.Generation {
	t.Helper()
	g, err := c.Generate(context.Background(), acct, in)
	if err != nil {
		t.Fatalf("Generate: %v", err)
	}
	return g
}

func ledgerKinds(t *testing.T, pool *pgxpool.Pool, gen uuid.UUID) map[string]int {
	t.Helper()
	rows, _ := pool.Query(context.Background(), `SELECT kind, amount FROM billing.credit_transactions WHERE generation_id=$1`, gen)
	out := map[string]int{}
	for rows.Next() {
		var k string
		var a int
		_ = rows.Scan(&k, &a)
		out[k] = a
	}
	return out
}

func TestCreditUsecase_Quote_ShortLongTooLong(t *testing.T) {
	c, _ := newCredits(t, t0)
	acct := uuid.New()
	if cost, bal, err := c.Quote(context.Background(), acct, "job_brief_optimize", 1000); err != nil || cost != 10 || bal != 50 {
		t.Fatalf("1000 chars: cost=%d bal=%d err=%v", cost, bal, err)
	}
	if cost, _, _ := c.Quote(context.Background(), acct, "job_brief_optimize", 1001); cost != 15 {
		t.Fatalf("1001 chars: cost=%d", cost)
	}
	if _, _, err := c.Quote(context.Background(), acct, "job_brief_optimize", 8001); !errors.Is(err, ErrInputTooLong) {
		t.Fatalf("8001 chars err=%v", err)
	}
	if _, _, err := c.Quote(context.Background(), acct, "nope", 10); !errors.Is(err, ErrActionDisabled) {
		t.Fatalf("unknown action err=%v", err)
	}
}

func TestCreditUsecase_Generate_HoldsAndQueues(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("Cần thiết kế logo cho quán cà phê", 10))
	if g.Status != "pending" || g.Cost != 10 {
		t.Fatalf("gen = %+v", g)
	}
	w := wallet(t, pool, acct)
	if w.Balance != 40 || w.Held != 10 {
		t.Fatalf("wallet = %+v", w)
	}
	if k := ledgerKinds(t, pool, g.ID); k["hold"] != -10 {
		t.Fatalf("ledger = %v", k)
	}
	var payload []byte
	if err := pool.QueryRow(context.Background(), `SELECT payload FROM billing.outbox WHERE routing_key='ai.generate.requested'
		AND payload->>'generation_id'=$1`, g.ID.String()).Scan(&payload); err != nil {
		t.Fatalf("no ai.generate.requested: %v", err)
	}
	var ev map[string]any
	_ = json.Unmarshal(payload, &ev)
	if ev["action"] != "job_brief_optimize" || ev["input"] != "Cần thiết kế logo cho quán cà phê" {
		t.Fatalf("event = %v", ev)
	}
}

func TestCreditUsecase_Generate_SameKeyTwice_HoldsOnce(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	in := genIn("brief", 10)
	a := mustGenerate(t, c, acct, in)
	b := mustGenerate(t, c, acct, in)
	if a.ID != b.ID {
		t.Fatal("retry made a second generation")
	}
	if w := wallet(t, pool, acct); w.Balance != 40 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_Generate_SameKeyOtherInput_Conflict(t *testing.T) {
	c, _ := newCredits(t, t0)
	acct := uuid.New()
	in := genIn("brief one", 10)
	mustGenerate(t, c, acct, in)
	in.Input = "brief two"
	if _, err := c.Generate(context.Background(), acct, in); !errors.Is(err, ErrIdempotencyConflict) {
		t.Fatalf("err = %v", err)
	}
}

func TestCreditUsecase_Generate_CostChanged_409(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	_, err := c.Generate(context.Background(), acct, genIn(strings.Repeat("a", 1200), 10))
	var ce *CreditError
	if !errors.Is(err, ErrCostChanged) || !errors.As(err, &ce) || ce.Cost != 15 {
		t.Fatalf("err = %v", err)
	}
	if w := wallet(t, pool, acct); w.Balance != 50 || w.Held != 0 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_Generate_NotEnough_402NoHold(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	for i := 0; i < 5; i++ {
		mustGenerate(t, c, acct, genIn("brief", 10))
	}
	_, err := c.Generate(context.Background(), acct, genIn("brief", 10))
	var ce *CreditError
	if !errors.Is(err, ErrInsufficientCredits) || !errors.As(err, &ce) || ce.Cost != 10 || ce.Balance != 0 {
		t.Fatalf("err = %v", err)
	}
	var n int
	_ = pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.ai_generations WHERE account_id=$1`, acct).Scan(&n)
	if n != 5 {
		t.Fatalf("generations = %d", n)
	}
}

func TestCreditUsecase_Generate_50Concurrent_NeverNegative(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	if _, _, err := c.Quote(context.Background(), acct, "job_brief_optimize", 10); err != nil { // creates the wallet
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	ok := 0
	for i := 0; i < 50; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := c.Generate(context.Background(), acct, genIn("brief", 10)); err == nil {
				mu.Lock()
				ok++
				mu.Unlock()
			} else if !errors.Is(err, ErrInsufficientCredits) {
				t.Errorf("unexpected: %v", err)
			}
		}()
	}
	wg.Wait()
	w := wallet(t, pool, acct)
	if ok != 5 || w.Balance != 0 || w.Held != 50 {
		t.Fatalf("ok=%d wallet=%+v", ok, w)
	}
}

func TestCreditUsecase_Complete_OK_Commit(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief", 10))
	if err := c.Complete(context.Background(), GenerateResult{GenerationID: g.ID, OK: true, Output: "Brief mới"}); err != nil {
		t.Fatal(err)
	}
	w := wallet(t, pool, acct)
	if w.Balance != 40 || w.Held != 0 || w.PeriodUsed != 10 {
		t.Fatalf("wallet = %+v", w)
	}
	got, err := c.Generation(context.Background(), acct, g.ID)
	if err != nil || got.Status != "succeeded" || got.Output != "Brief mới" {
		t.Fatalf("gen=%+v err=%v", got, err)
	}
	if _, err := c.Generation(context.Background(), uuid.New(), g.ID); err == nil {
		t.Fatal("another account can read the generation")
	}
}

func TestCreditUsecase_Complete_Fail_Release(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief", 10))
	if err := c.Complete(context.Background(), GenerateResult{GenerationID: g.ID, ErrorCode: "provider_error"}); err != nil {
		t.Fatal(err)
	}
	w := wallet(t, pool, acct)
	if w.Balance != 50 || w.Held != 0 || w.PeriodUsed != 0 {
		t.Fatalf("wallet = %+v", w)
	}
	if k := ledgerKinds(t, pool, g.ID); k["release"] != 10 {
		t.Fatalf("ledger = %v", k)
	}
}

func TestCreditUsecase_Complete_Twice_Once(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief", 10))
	r := GenerateResult{GenerationID: g.ID, OK: true, Output: "x"}
	_ = c.Complete(context.Background(), r)
	if err := c.Complete(context.Background(), r); err != nil {
		t.Fatal(err)
	}
	if w := wallet(t, pool, acct); w.PeriodUsed != 10 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_Complete_OKEmptyOutput_Release(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief", 10))
	_ = c.Complete(context.Background(), GenerateResult{GenerationID: g.ID, OK: true, Output: "  "})
	if w := wallet(t, pool, acct); w.Balance != 50 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_ReleaseStale_3Min(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief", 10))
	if _, err := c.ReleaseStale(context.Background(), t0.Add(2*time.Minute)); err != nil {
		t.Fatal(err)
	}
	if w := wallet(t, pool, acct); w.Held != 10 {
		t.Fatalf("released too early: %+v", w)
	}
	if _, err := c.ReleaseStale(context.Background(), t0.Add(3*time.Minute+time.Second)); err != nil {
		t.Fatal(err)
	}
	got, _ := c.Generation(context.Background(), acct, g.ID)
	if w := wallet(t, pool, acct); w.Held != 0 || w.Balance != 50 || got.Status != "failed" || got.ErrorCode != "timeout" {
		t.Fatalf("wallet=%+v gen=%+v", w, got)
	}
}

func TestCreditUsecase_Complete_AfterStaleRelease_Ignored(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief", 10))
	if _, err := c.ReleaseStale(context.Background(), t0.Add(4*time.Minute)); err != nil {
		t.Fatal(err)
	}
	if err := c.Complete(context.Background(), GenerateResult{GenerationID: g.ID, OK: true, Output: "late"}); err != nil {
		t.Fatal(err)
	}
	if w := wallet(t, pool, acct); w.Balance != 50 || w.PeriodUsed != 0 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestCreditUsecase_PurgeOutputs_After24h(t *testing.T) {
	c, _ := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief", 10))
	_ = c.Complete(context.Background(), GenerateResult{GenerationID: g.ID, OK: true, Output: "kết quả"})
	if _, err := c.ReleaseStale(context.Background(), t0.Add(25*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if got, _ := c.Generation(context.Background(), acct, g.ID); got.Output != "" || got.Status != "succeeded" {
		t.Fatalf("gen = %+v", got)
	}
}

// The text sent to the AI rides in the ai.generate.requested outbox row; like the output it is not
// kept past 24 hours once published (ADR-048 §6). The row stays, without the input.
func TestCreditUsecase_PurgeInputs_PublishedRequestDropsInputAfter24h(t *testing.T) {
	c, pool := newCredits(t, t0)
	acct := uuid.New()
	g := mustGenerate(t, c, acct, genIn("brief bí mật của khách", 10))
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `UPDATE billing.outbox SET published_at = $1
		WHERE routing_key = 'ai.generate.requested' AND payload->>'generation_id' = $2`, t0, g.ID.String()); err != nil {
		t.Fatal(err)
	}
	if _, err := c.ReleaseStale(ctx, t0.Add(25*time.Hour)); err != nil {
		t.Fatal(err)
	}
	var hasInput bool
	var gen string
	if err := pool.QueryRow(ctx, `SELECT payload ? 'input', payload->>'generation_id' FROM billing.outbox
		WHERE routing_key = 'ai.generate.requested' AND payload->>'generation_id' = $1`, g.ID.String()).Scan(&hasInput, &gen); err != nil {
		t.Fatal(err)
	}
	if hasInput || gen != g.ID.String() {
		t.Fatalf("input kept = %v, generation_id = %q", hasInput, gen)
	}
}
