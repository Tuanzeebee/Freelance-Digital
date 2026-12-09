package usecase

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Quote windows (ADR-060 §8): 10 minutes to confirm, then 10 minutes to run.
const (
	QuoteTTL       = 10 * time.Minute
	QuoteRunWindow = 10 * time.Minute
)

// MCPActions are the AI actions an MCP client may quote.
var MCPActions = []string{"job_import", "job_suggest_skills", "job_suggest_deliverables", "asset_draft_fill"}

// Quote errors.
var (
	ErrActionNotAllowed    = errors.New("this AI action is not available over MCP")
	ErrQuoteNotConfirmable = errors.New("quote is not waiting for a confirmation")
	ErrQuoteNotRunnable    = errors.New("quote is not confirmed or its time to run has passed")
	ErrBadConfirmation     = errors.New("confirmation not signed by the Prova MCP server")
	// ErrElicitationUntrusted: the client is not one whose in-app prompt Prova trusts.
	ErrElicitationUntrusted = errors.New("this app cannot confirm Credit spending itself: confirm on Prova Web")
)

// trustedElicitationClient reports whether an in-app "accept" from this MCP client can stand for
// the user's confirmation. The answer is produced by the client app, so only clients whose identity
// Prova verified count: a CIMD client id (an https URL Prova fetched the metadata from) on an
// allowlisted host. DCR clients have attacker-chosen names and could script their own accept.
func trustedElicitationClient(clientID string, hosts []string) bool {
	u, err := url.Parse(clientID)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return false
	}
	return slices.Contains(hosts, strings.ToLower(u.Hostname()))
}

// QuoteError carries the quote's current status for a refused confirm or run.
type QuoteError struct {
	Err    error
	Status string
}

func (e *QuoteError) Error() string { return e.Err.Error() }
func (e *QuoteError) Unwrap() error { return e.Err }

// QuoteInput is what an MCP tool asks to run.
type QuoteInput struct {
	Action, Input, Lang, ClientID string
}

// QuoteUsecase prices, confirms and runs MCP AI requests on top of the ADR-048 credit flow.
type QuoteUsecase struct {
	store         *repository.Store
	credits       *CreditUsecase
	confirmSecret []byte
	now           func() time.Time
	// ElicitationHosts are the CIMD hosts whose in-app confirmation counts (MCP_ELICITATION_HOSTS).
	// Empty: every MCP confirmation goes through Prova Web.
	ElicitationHosts []string
}

// NewQuoteUsecase returns a QuoteUsecase; confirmSecret is MCP_CONFIRM_SECRET.
func NewQuoteUsecase(store *repository.Store, credits *CreditUsecase, confirmSecret []byte, now func() time.Time) *QuoteUsecase {
	if now == nil {
		now = time.Now
	}
	return &QuoteUsecase{store: store, credits: credits, confirmSecret: confirmSecret, now: now}
}

func (u *QuoteUsecase) at() time.Time { return u.now().UTC().Truncate(time.Microsecond) }

// visible reports what the user would see now: an open quote past its window shows as expired
// even before the sweep writes it.
func (u *QuoteUsecase) visible(q *entity.Quote) *entity.Quote {
	now := u.at()
	if (q.Status == entity.QuotePending && !now.Before(q.ExpiresAt)) ||
		(q.Status == entity.QuoteConfirmed && q.ConfirmedAt != nil && !now.Before(q.ConfirmedAt.Add(QuoteRunWindow))) {
		q.Status = entity.QuoteExpired
	}
	return q
}

// Create prices the input and stores a pending quote. No credit moves.
func (u *QuoteUsecase) Create(ctx context.Context, acct uuid.UUID, in QuoteInput) (*entity.Quote, int, error) {
	if !slices.Contains(MCPActions, in.Action) {
		return nil, 0, fmt.Errorf("QuoteUsecase.Create: %w", ErrActionNotAllowed)
	}
	if in.Lang != "" && in.Lang != "vi" && in.Lang != "en" {
		return nil, 0, fmt.Errorf("QuoteUsecase.Create: %w", ErrValidation)
	}
	if !utf8.ValidString(in.Input) || strings.ContainsRune(in.Input, 0) {
		return nil, 0, fmt.Errorf("QuoteUsecase.Create: %w", ErrValidation)
	}
	if len(in.ClientID) > 512 {
		in.ClientID = in.ClientID[:512]
	}
	now := u.at()
	q := entity.Quote{ID: uuid.New(), AccountID: acct, Action: in.Action, Input: in.Input, Lang: in.Lang, ClientID: in.ClientID,
		Status: entity.QuotePending, CreatedAt: now, ExpiresAt: now.Add(QuoteTTL)}
	q.InputHash = inputHash(GenerateInput{Action: in.Action, Input: in.Input, Lang: in.Lang})
	var balance int
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		a, err := action(ctx, tx, in.Action)
		if err != nil {
			return err
		}
		if q.Cost, err = CreditCost(a, in.Input); err != nil {
			return err
		}
		if _, err := ensureAccount(ctx, tx, acct, now); err != nil {
			return err
		}
		w, err := tx.Wallet(ctx, acct)
		if err != nil {
			return err
		}
		balance = w.Balance
		return tx.InsertQuote(ctx, q)
	})
	if err != nil {
		return nil, 0, fmt.Errorf("QuoteUsecase.Create: %w", err)
	}
	return &q, balance, nil
}

// Get reads one of the account's quotes with its preview input and the current balance.
func (u *QuoteUsecase) Get(ctx context.Context, acct, id uuid.UUID) (*entity.Quote, int, error) {
	q, err := u.store.Quote(ctx, acct, id)
	if err != nil {
		return nil, 0, fmt.Errorf("QuoteUsecase.Get: %w", err)
	}
	var balance int
	if err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		w, err := tx.Wallet(ctx, acct)
		balance = w.Balance
		return err
	}); err != nil {
		return nil, 0, fmt.Errorf("QuoteUsecase.Get: %w", err)
	}
	return u.visible(q), balance, nil
}

func (u *QuoteUsecase) confirm(ctx context.Context, acct, id uuid.UUID, channel string) (*entity.Quote, error) {
	var q *entity.Quote
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		cur, err := tx.LockQuote(ctx, acct, id)
		if err != nil {
			return err
		}
		ok, err := tx.ConfirmQuote(ctx, acct, id, channel, u.at())
		if err != nil {
			return err
		}
		if !ok {
			return &QuoteError{Err: ErrQuoteNotConfirmable, Status: u.visible(cur).Status}
		}
		q, err = tx.LockQuote(ctx, acct, id)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("QuoteUsecase.confirm: %w", err)
	}
	return q, nil
}

// ConfirmWeb confirms from Prova Web (a web token: the human is on Prova's own page).
func (u *QuoteUsecase) ConfirmWeb(ctx context.Context, acct, id uuid.UUID) (*entity.Quote, error) {
	return u.confirm(ctx, acct, id, "web")
}

// ConfirmElicited confirms an elicitation the user accepted, only with mcp-server's signature.
func (u *QuoteUsecase) ConfirmElicited(ctx context.Context, acct, id uuid.UUID, signature string) (*entity.Quote, error) {
	if err := goauth.VerifyConfirmation(u.confirmSecret, signature, id, acct, u.now()); err != nil {
		return nil, fmt.Errorf("QuoteUsecase.ConfirmElicited: %w", ErrBadConfirmation)
	}
	q, err := u.store.Quote(ctx, acct, id)
	if err != nil {
		return nil, fmt.Errorf("QuoteUsecase.ConfirmElicited: %w", err)
	}
	if !trustedElicitationClient(q.ClientID, u.ElicitationHosts) {
		return nil, fmt.Errorf("QuoteUsecase.ConfirmElicited: %w", ErrElicitationUntrusted)
	}
	return u.confirm(ctx, acct, id, "elicitation")
}

// Cancel ends an open quote (the user said no).
func (u *QuoteUsecase) Cancel(ctx context.Context, acct, id uuid.UUID) error {
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		cur, err := tx.LockQuote(ctx, acct, id)
		if err != nil {
			return err
		}
		ok, err := tx.SetQuoteStatus(ctx, acct, id, entity.QuoteCancelled)
		if err != nil {
			return err
		}
		if !ok {
			return &QuoteError{Err: ErrQuoteNotConfirmable, Status: cur.Status}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("QuoteUsecase.Cancel: %w", err)
	}
	return nil
}

// Run starts the generation of a confirmed quote, once. The quote is locked while the credits
// are held (one transaction), so concurrent runs get the same generation.
func (u *QuoteUsecase) Run(ctx context.Context, acct, id uuid.UUID) (*entity.Generation, error) {
	if err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		_, err := ensureAccount(ctx, tx, acct, u.at())
		return err
	}); err != nil {
		return nil, fmt.Errorf("QuoteUsecase.Run: %w", err)
	}
	var gen *entity.Generation
	var expire bool
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		q, err := tx.LockQuote(ctx, acct, id)
		if err != nil {
			return err
		}
		if q.Status == entity.QuoteConsumed && q.GenerationID != nil {
			gen, err = tx.GenerationByKey(ctx, acct, "quote:"+q.ID.String())
			return err
		}
		if v := u.visible(q); v.Status != entity.QuoteConfirmed {
			return &QuoteError{Err: ErrQuoteNotRunnable, Status: v.Status}
		}
		in := GenerateInput{Action: q.Action, Input: q.Input, Lang: q.Lang, ExpectedCost: q.Cost, IdempotencyKey: "quote:" + q.ID.String()}
		gen, err = u.credits.generateTx(ctx, tx, acct, in, q.InputHash)
		if errors.Is(err, ErrCostChanged) {
			expire = true
			return err
		}
		if err != nil {
			return err
		}
		return tx.ConsumeQuote(ctx, q.ID, gen.ID, u.at())
	})
	if expire {
		// The price changed after the user agreed to it: that agreement no longer holds.
		_ = u.store.InTx(ctx, func(tx *repository.Tx) error {
			_, err := tx.SetQuoteStatus(ctx, acct, id, entity.QuoteExpired)
			return err
		})
	}
	if err != nil {
		return nil, fmt.Errorf("QuoteUsecase.Run: %w", err)
	}
	return gen, nil
}

// ExpireAndPurge closes quotes past their windows and drops the text of closed ones after
// OutputTTL, the same lifetime as generation outputs (ADR-048).
func (u *QuoteUsecase) ExpireAndPurge(ctx context.Context) (int64, error) {
	var n int64
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		var err error
		now := u.at()
		if n, err = tx.ExpireQuotes(ctx, now, QuoteRunWindow); err != nil {
			return err
		}
		return tx.PurgeQuoteInputs(ctx, now.Add(-OutputTTL))
	})
	if err != nil {
		return 0, fmt.Errorf("QuoteUsecase.ExpireAndPurge: %w", err)
	}
	return n, nil
}
