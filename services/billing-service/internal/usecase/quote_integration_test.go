package usecase

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

var quoteSecret = []byte("test-mcp-confirm-secret")

type moveClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *moveClock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *moveClock) add(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

func newQuotes(t *testing.T) (*QuoteUsecase, *moveClock, *pgxpool.Pool) {
	t.Helper()
	store, pool := newTestStore(t)
	clk := &moveClock{t: t0}
	return NewQuoteUsecase(store, NewCreditUsecase(store, clk.now), quoteSecret, clk.now), clk, pool
}

func skillsQuote(t *testing.T, u *QuoteUsecase, acct uuid.UUID) *entity.Quote {
	t.Helper()
	q, _, err := u.Create(context.Background(), acct, QuoteInput{Action: "job_suggest_skills", Input: "Thiết kế logo quán cà phê", Lang: "vi", ClientID: "dcr_x"})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	return q
}

func notRunnable(err error) bool {
	var qe *QuoteError
	return errors.As(err, &qe) && errors.Is(err, ErrQuoteNotRunnable)
}

func TestQuoteUsecase_Create_PricesWithoutMovingCredits(t *testing.T) {
	u, _, pool := newQuotes(t)
	acct := uuid.New()
	q, bal, err := u.Create(context.Background(), acct, QuoteInput{Action: "job_import", Input: "Need a logo", ClientID: "dcr_a"})
	if err != nil || q.Cost != 50 || bal != 50 || q.Status != entity.QuotePending || !q.ExpiresAt.Equal(t0.Add(10*time.Minute)) {
		t.Fatalf("q=%+v bal=%d err=%v", q, bal, err)
	}
	if w := wallet(t, pool, acct); w.Balance != 50 || w.Held != 0 {
		t.Fatalf("wallet moved: %+v", w)
	}
}

func TestQuoteUsecase_Create_RefusesNonMCPActionsAndBadInput(t *testing.T) {
	u, _, _ := newQuotes(t)
	ctx, acct := context.Background(), uuid.New()
	for name, in := range map[string]QuoteInput{
		"web-only action": {Action: "job_brief_optimize", Input: "x"},
		"unknown":         {Action: "mint_money", Input: "x"},
	} {
		if _, _, err := u.Create(ctx, acct, in); !errors.Is(err, ErrActionNotAllowed) {
			t.Errorf("%s: %v", name, err)
		}
	}
	for name, in := range map[string]QuoteInput{
		"bad lang":  {Action: "job_import", Input: "x", Lang: "fr"},
		"nul byte":  {Action: "job_import", Input: "a\x00b"},
		"bad utf-8": {Action: "job_import", Input: "\xff\xfe"},
	} {
		if _, _, err := u.Create(ctx, acct, in); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, _, err := u.Create(ctx, acct, QuoteInput{Action: "job_import", Input: ""}); !errors.Is(err, ErrInputEmpty) {
		t.Errorf("empty: %v", err)
	}
}

func TestQuoteUsecase_Run_WithoutConfirmation_Refused(t *testing.T) {
	u, _, pool := newQuotes(t)
	acct := uuid.New()
	q := skillsQuote(t, u, acct)
	if _, err := u.Run(context.Background(), acct, q.ID); !notRunnable(err) {
		t.Fatalf("run unconfirmed: %v", err)
	}
	if w := wallet(t, pool, acct); w.Held != 0 || w.Balance != 50 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestQuoteUsecase_ConfirmWebThenRun_HoldsOnceAndConsumes(t *testing.T) {
	u, _, pool := newQuotes(t)
	ctx, acct := context.Background(), uuid.New()
	q := skillsQuote(t, u, acct)
	if c, err := u.ConfirmWeb(ctx, acct, q.ID); err != nil || c.Status != entity.QuoteConfirmed || *c.ConfirmChannel != "web" {
		t.Fatalf("confirm: %+v %v", c, err)
	}
	g, err := u.Run(ctx, acct, q.ID)
	if err != nil || g.Cost != 15 || g.Status != "pending" {
		t.Fatalf("run: %+v %v", g, err)
	}
	again, err := u.Run(ctx, acct, q.ID)
	if err != nil || again.ID != g.ID {
		t.Fatalf("second run: %+v %v", again, err)
	}
	if w := wallet(t, pool, acct); w.Balance != 35 || w.Held != 15 {
		t.Fatalf("wallet = %+v", w)
	}
	got, _, _ := u.Get(ctx, acct, q.ID)
	if got.Status != entity.QuoteConsumed || *got.GenerationID != g.ID {
		t.Fatalf("quote = %+v", got)
	}
}

func TestQuoteUsecase_Run_ConcurrentRunsGetOneGeneration(t *testing.T) {
	u, _, pool := newQuotes(t)
	ctx, acct := context.Background(), uuid.New()
	q := skillsQuote(t, u, acct)
	if _, err := u.ConfirmWeb(ctx, acct, q.ID); err != nil {
		t.Fatal(err)
	}
	ids := make(chan uuid.UUID, 10)
	var wg sync.WaitGroup
	for range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			g, err := u.Run(ctx, acct, q.ID)
			if err != nil {
				t.Errorf("run: %v", err)
				return
			}
			ids <- g.ID
		}()
	}
	wg.Wait()
	close(ids)
	seen := map[uuid.UUID]bool{}
	for id := range ids {
		seen[id] = true
	}
	if len(seen) != 1 {
		t.Fatalf("generations = %d", len(seen))
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.ai_generations WHERE account_id=$1`, acct); n != 1 {
		t.Fatalf("generation rows = %d", n)
	}
	if w := wallet(t, pool, acct); w.Held != 15 {
		t.Fatalf("held = %d", w.Held)
	}
}

const trustedClient = "https://claude.ai/oauth/mcp-oauth-client-metadata"

// An elicitation "accept" is said by the MCP client itself, so it only counts for a client whose
// identity Prova verified (a CIMD document on an allowlisted host). Any other client, e.g. one an
// attacker registered by DCR, could script its own "accept": the user must confirm on Prova Web.
func TestQuoteUsecase_ConfirmElicited_UntrustedClient_Refused(t *testing.T) {
	u, clk, _ := newQuotes(t)
	u.ElicitationHosts = []string{"claude.ai"}
	ctx, acct := context.Background(), uuid.New()
	for _, client := range []string{"dcr_x", "https://claude.ai.evil.example/meta", "http://claude.ai/meta", "https://evil.example/claude.ai", ""} {
		q, _, err := u.Create(ctx, acct, QuoteInput{Action: "job_suggest_skills", Input: "Logo", Lang: "vi", ClientID: client})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := u.ConfirmElicited(ctx, acct, q.ID, goauth.SignConfirmation(quoteSecret, q.ID, acct, clk.now())); !errors.Is(err, ErrElicitationUntrusted) {
			t.Fatalf("%q: %v", client, err)
		}
		if c, err := u.ConfirmWeb(ctx, acct, q.ID); err != nil || c.Status != entity.QuoteConfirmed {
			t.Fatalf("%q: web confirm still works: %+v %v", client, c, err)
		}
	}
}

func TestQuoteUsecase_ConfirmElicited_NeedsServerSignature(t *testing.T) {
	u, clk, _ := newQuotes(t)
	u.ElicitationHosts = []string{"claude.ai"}
	ctx, acct := context.Background(), uuid.New()
	q, _, err := u.Create(ctx, acct, QuoteInput{Action: "job_suggest_skills", Input: "Thiết kế logo quán cà phê", Lang: "vi", ClientID: trustedClient})
	if err != nil {
		t.Fatal(err)
	}
	for name, sig := range map[string]string{
		"none":          "",
		"model-made":    "confirmed",
		"wrong secret":  goauth.SignConfirmation([]byte("guess"), q.ID, acct, clk.now()),
		"other account": goauth.SignConfirmation(quoteSecret, q.ID, uuid.New(), clk.now()),
		"stale":         goauth.SignConfirmation(quoteSecret, q.ID, acct, clk.now().Add(-2*time.Minute)),
	} {
		if _, err := u.ConfirmElicited(ctx, acct, q.ID, sig); !errors.Is(err, ErrBadConfirmation) {
			t.Errorf("%s: %v", name, err)
		}
	}
	c, err := u.ConfirmElicited(ctx, acct, q.ID, goauth.SignConfirmation(quoteSecret, q.ID, acct, clk.now()))
	if err != nil || c.Status != entity.QuoteConfirmed || *c.ConfirmChannel != "elicitation" {
		t.Fatalf("good: %+v %v", c, err)
	}
	// A second confirmation of the same quote is refused (replay).
	if _, err := u.ConfirmElicited(ctx, acct, q.ID, goauth.SignConfirmation(quoteSecret, q.ID, acct, clk.now())); !errors.Is(err, ErrQuoteNotConfirmable) {
		t.Fatalf("replay: %v", err)
	}
}

func TestQuoteUsecase_Expiry_ConfirmAndRunWindows(t *testing.T) {
	u, clk, _ := newQuotes(t)
	ctx, acct := context.Background(), uuid.New()
	late := skillsQuote(t, u, acct)
	clk.add(10 * time.Minute)
	var qe *QuoteError
	if _, err := u.ConfirmWeb(ctx, acct, late.ID); !errors.As(err, &qe) || qe.Status != entity.QuoteExpired {
		t.Fatalf("confirm after 10m: %v", err)
	}
	if got, _, _ := u.Get(ctx, acct, late.ID); got.Status != entity.QuoteExpired {
		t.Fatalf("visible status = %s", got.Status)
	}
	slow := skillsQuote(t, u, acct)
	if _, err := u.ConfirmWeb(ctx, acct, slow.ID); err != nil {
		t.Fatal(err)
	}
	clk.add(10 * time.Minute)
	if _, err := u.Run(ctx, acct, slow.ID); !notRunnable(err) {
		t.Fatalf("run after window: %v", err)
	}
	// The test DB is shared, so other tests' open quotes may expire too.
	if n, err := u.ExpireAndPurge(ctx); err != nil || n < 2 {
		t.Fatalf("sweep n=%d err=%v", n, err)
	}
	_, pool := newTestStore(t)
	if n := countRows(t, pool, `SELECT count(*) FROM billing.ai_quotes WHERE id = ANY($1) AND status='expired'`, []uuid.UUID{late.ID, slow.ID}); n != 2 {
		t.Fatalf("expired rows = %d", n)
	}
}

func TestQuoteUsecase_Cancel_ThenNothingRuns(t *testing.T) {
	u, _, _ := newQuotes(t)
	ctx, acct := context.Background(), uuid.New()
	q := skillsQuote(t, u, acct)
	if err := u.Cancel(ctx, acct, q.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := u.ConfirmWeb(ctx, acct, q.ID); !errors.Is(err, ErrQuoteNotConfirmable) {
		t.Fatalf("confirm cancelled: %v", err)
	}
	if err := u.Cancel(ctx, acct, q.ID); !errors.Is(err, ErrQuoteNotConfirmable) {
		t.Fatalf("cancel twice: %v", err)
	}
}

func TestQuoteUsecase_OtherAccount_NotFound(t *testing.T) {
	u, _, _ := newQuotes(t)
	ctx := context.Background()
	q := skillsQuote(t, u, uuid.New())
	other := uuid.New()
	if _, _, err := u.Get(ctx, other, q.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Errorf("get: %v", err)
	}
	if _, err := u.ConfirmWeb(ctx, other, q.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Errorf("confirm: %v", err)
	}
	if _, err := u.Run(ctx, other, q.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Errorf("run: %v", err)
	}
}

func TestQuoteUsecase_Run_InsufficientCredits_QuoteStaysConfirmed(t *testing.T) {
	u, _, pool := newQuotes(t)
	ctx, acct := context.Background(), uuid.New()
	q := skillsQuote(t, u, acct)
	if _, err := u.ConfirmWeb(ctx, acct, q.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE billing.credit_wallets SET balance = 5 WHERE account_id=$1`, acct); err != nil {
		t.Fatal(err)
	}
	if _, err := u.Run(ctx, acct, q.ID); !errors.Is(err, ErrInsufficientCredits) {
		t.Fatalf("run: %v", err)
	}
	if got, _, _ := u.Get(ctx, acct, q.ID); got.Status != entity.QuoteConfirmed {
		t.Fatalf("status = %s", got.Status)
	}
}

func TestQuoteUsecase_Run_CostChanged_ExpiresQuote(t *testing.T) {
	u, _, _ := newQuotes(t)
	ctx, acct := context.Background(), uuid.New()
	q := skillsQuote(t, u, acct)
	if _, err := u.ConfirmWeb(ctx, acct, q.ID); err != nil {
		t.Fatal(err)
	}
	_, pool := newTestStore(t)
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `UPDATE billing.ai_actions SET short_cost=15, long_cost=15 WHERE code='job_suggest_skills'`)
	})
	if _, err := pool.Exec(ctx, `UPDATE billing.ai_actions SET short_cost=20, long_cost=20 WHERE code='job_suggest_skills'`); err != nil {
		t.Fatal(err)
	}
	if _, err := u.Run(ctx, acct, q.ID); !errors.Is(err, ErrCostChanged) {
		t.Fatalf("run: %v", err)
	}
	if got, _, _ := u.Get(ctx, acct, q.ID); got.Status != entity.QuoteExpired {
		t.Fatalf("status = %s", got.Status)
	}
}

func TestQuoteUsecase_AssetDraftFill_50Credits(t *testing.T) {
	u, _, _ := newQuotes(t)
	q, _, err := u.Create(context.Background(), uuid.New(), QuoteInput{Action: "asset_draft_fill", Input: "Next.js SaaS starter"})
	if err != nil || q.Cost != 50 {
		t.Fatalf("q=%+v err=%v", q, err)
	}
}
