package usecase

import (
	"bytes"
	"crypto/ed25519"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Routing keys of AI generations: billing asks ai-service, ai-service answers.
const (
	TopicAIRequested = "ai.generate.requested"
	TopicAICompleted = "ai.generate.completed"
)

// Errors of the credit flow; the handler maps them onto HTTP codes.
var (
	ErrCostChanged         = errors.New("cost changed")
	ErrIdempotencyConflict = errors.New("idempotency key reused with another input")
	ErrInsufficientCredits = errors.New("not enough credits")
)

// CreditError carries the numbers the confirm dialog shows again.
type CreditError struct {
	Err           error
	Cost, Balance int
}

func (e *CreditError) Error() string { return e.Err.Error() }
func (e *CreditError) Unwrap() error { return e.Err }

const (
	// StaleAfter: a generation with no result after this is failed and refunded (ADR-048 §6).
	StaleAfter = 3 * time.Minute
	// OutputTTL: generated text is dropped after this.
	OutputTTL = 24 * time.Hour
	// maxOutputChars caps what billing stores from ai-service.
	maxOutputChars = 20000
)

// CreditUsecase quotes, holds, commits and refunds AI credits.
type CreditUsecase struct {
	store      *repository.Store
	now        func() time.Time
	receiptKey ed25519.PrivateKey // nil = no receipts (ADR-060)
	receiptKID string
}

// NewCreditUsecase returns a CreditUsecase.
func NewCreditUsecase(store *repository.Store, now func() time.Time) *CreditUsecase {
	return &CreditUsecase{store: store, now: now}
}

func (u *CreditUsecase) at() time.Time { return u.now().UTC().Truncate(time.Microsecond) }

func action(ctx context.Context, tx *repository.Tx, code string) (entity.AIAction, error) {
	a, err := tx.AIAction(ctx, code)
	if errors.Is(err, repository.ErrNotFound) {
		return entity.AIAction{}, ErrActionDisabled
	}
	if err != nil {
		return entity.AIAction{}, err
	}
	return *a, nil
}

// Quote prices action on an input of chars characters and reads the balance; it writes nothing
// except creating the account's Free wallet on first use.
func (u *CreditUsecase) Quote(ctx context.Context, acct uuid.UUID, code string, chars int) (cost, balance int, err error) {
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		a, err := action(ctx, tx, code)
		if err != nil {
			return err
		}
		if cost, err = CreditCost(a, strings.Repeat("x", max(chars, 0))); err != nil {
			return err
		}
		if _, err := ensureAccount(ctx, tx, acct, u.at()); err != nil {
			return err
		}
		w, err := tx.Wallet(ctx, acct)
		balance = w.Balance
		return err
	})
	if err != nil {
		return 0, 0, fmt.Errorf("CreditUsecase.Quote: %w", err)
	}
	return cost, balance, nil
}

// GenerateInput is a confirmed AI request. Lang is "", "vi" or "en" ("" = the input's language).
type GenerateInput struct {
	Action, Input, Lang string
	ExpectedCost        int
	IdempotencyKey      string
}

func inputHash(in GenerateInput) []byte {
	h := sha256.Sum256([]byte(in.Action + "\n" + in.Lang + "\n" + in.Input))
	return h[:]
}

// Generate holds the cost and queues the request (ADR-048 §6). The same idempotency key with the
// same input returns the first generation without holding again.
func (u *CreditUsecase) Generate(ctx context.Context, acct uuid.UUID, in GenerateInput) (*entity.Generation, error) {
	in.IdempotencyKey = strings.TrimSpace(in.IdempotencyKey)
	if in.IdempotencyKey == "" || len(in.IdempotencyKey) > 100 || in.ExpectedCost <= 0 ||
		(in.Lang != "" && in.Lang != "vi" && in.Lang != "en") {
		return nil, fmt.Errorf("CreditUsecase.Generate: %w", ErrValidation)
	}
	hash := inputHash(in)
	// The Free wallet is created on first use, apart from the request, so a refused request still
	// reports the real balance.
	if err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		_, err := ensureAccount(ctx, tx, acct, u.at())
		return err
	}); err != nil {
		return nil, fmt.Errorf("CreditUsecase.Generate: %w", err)
	}
	var gen *entity.Generation
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		var err error
		gen, err = u.generateTx(ctx, tx, acct, in, hash)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("CreditUsecase.Generate: %w", err)
	}
	return gen, nil
}

// generateTx holds the cost and queues the request inside tx: the body of Generate. A quote run
// (ADR-060) calls it in the transaction that locks the quote, so both commit together.
func (u *CreditUsecase) generateTx(ctx context.Context, tx *repository.Tx, acct uuid.UUID, in GenerateInput, hash []byte) (*entity.Generation, error) {
	var gen *entity.Generation
	err := func() error {
		replay := func() error {
			old, err := tx.GenerationByKey(ctx, acct, in.IdempotencyKey)
			if err != nil {
				return err
			}
			if !bytes.Equal(old.InputHash, hash) {
				return ErrIdempotencyConflict
			}
			gen = old
			return nil
		}
		if err := replay(); !errors.Is(err, repository.ErrNotFound) {
			return err
		}
		a, err := action(ctx, tx, in.Action)
		if err != nil {
			return err
		}
		cost, err := CreditCost(a, in.Input)
		if err != nil {
			return err
		}
		if cost != in.ExpectedCost {
			w, err := tx.Wallet(ctx, acct)
			if err != nil {
				return err
			}
			return &CreditError{Err: ErrCostChanged, Cost: cost, Balance: w.Balance}
		}
		g := entity.Generation{ID: uuid.New(), AccountID: acct, Action: a.Code, Cost: cost, Status: entity.GenPending,
			CreatedAt: u.at(), InputHash: hash}
		first, err := tx.InsertGeneration(ctx, g, in.IdempotencyKey)
		if err != nil {
			return err
		}
		if !first { // a concurrent retry with the same key committed first
			return replay()
		}
		held, err := tx.HoldCredits(ctx, acct, cost)
		if err != nil {
			return err
		}
		if !held {
			w, err := tx.Wallet(ctx, acct)
			if err != nil {
				return err
			}
			return &CreditError{Err: ErrInsufficientCredits, Cost: cost, Balance: w.Balance}
		}
		if err := tx.InsertCreditTx(ctx, acct, "hold", -cost, &g.ID, a.Code); err != nil {
			return err
		}
		payload, err := json.Marshal(map[string]any{"generation_id": g.ID, "action": a.Code, "input": in.Input,
			"lang": in.Lang})
		if err != nil {
			return err
		}
		gen = &g
		return tx.Enqueue(ctx, queue.ExchangePlatformEvents, TopicAIRequested, payload)
	}()
	return gen, err
}

// Generation reads one of the caller's generations (another account's is ErrNotFound).
func (u *CreditUsecase) Generation(ctx context.Context, acct, id uuid.UUID) (*entity.Generation, error) {
	g, err := u.store.Generation(ctx, acct, id)
	if err != nil {
		return nil, fmt.Errorf("CreditUsecase.Generation: %w", err)
	}
	if g.Receipt, err = u.receipt(g); err != nil {
		return nil, fmt.Errorf("CreditUsecase.Generation: %w", err)
	}
	return g, nil
}

// GenerateResult is ai-service's answer (ai.generate.completed).
type GenerateResult struct {
	GenerationID uuid.UUID `json:"generation_id"`
	OK           bool      `json:"ok"`
	Output       string    `json:"output"`
	ErrorCode    string    `json:"error_code"`
}

// HandleCompleted is the consumer of ai.generate.completed.
func (u *CreditUsecase) HandleCompleted(ctx context.Context, body []byte) error {
	var r GenerateResult
	if err := json.Unmarshal(body, &r); err != nil || r.GenerationID == uuid.Nil {
		return fmt.Errorf("CreditUsecase.HandleCompleted: bad payload: %w", queue.ErrPermanent)
	}
	return u.Complete(ctx, r)
}

var errorCodes = map[string]bool{"timeout": true, "rate_limited": true, "provider_error": true, "empty_output": true}

// Complete settles a generation once: success commits the held credits, failure refunds them. A
// result for a generation no longer pending (a duplicate, or one already timed out) does nothing.
func (u *CreditUsecase) Complete(ctx context.Context, r GenerateResult) error {
	r.Output = strings.TrimSpace(r.Output)
	if r.OK && r.Output == "" {
		r.OK, r.ErrorCode = false, "empty_output"
	}
	if !r.OK && !errorCodes[r.ErrorCode] {
		r.ErrorCode = "provider_error"
	}
	if rs := []rune(r.Output); len(rs) > maxOutputChars {
		r.Output = string(rs[:maxOutputChars])
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error { return finish(ctx, tx, r, u.at()) })
	if err != nil {
		return fmt.Errorf("CreditUsecase.Complete: %w", err)
	}
	return nil
}

func finish(ctx context.Context, tx *repository.Tx, r GenerateResult, at time.Time) error {
	status, output, code := entity.GenFailed, "", r.ErrorCode
	if r.OK {
		status, output, code = entity.GenSucceeded, r.Output, ""
	}
	g, err := tx.FinishGeneration(ctx, r.GenerationID, status, output, code, at)
	if err != nil || g == nil {
		return err
	}
	if err := tx.SettleCredits(ctx, g.AccountID, g.Cost, r.OK); err != nil {
		return err
	}
	if r.OK {
		return tx.InsertCreditTx(ctx, g.AccountID, "commit", 0, &g.ID, g.Action) // balance already moved at hold
	}
	return tx.InsertCreditTx(ctx, g.AccountID, "release", g.Cost, &g.ID, code)
}

const staleBatch = 100

// ReleaseStale fails and refunds generations pending longer than StaleAfter, and drops outputs
// older than OutputTTL. Safe on several pods. Returns how many generations it refunded.
func (u *CreditUsecase) ReleaseStale(ctx context.Context, now time.Time) (int, error) {
	now = now.UTC().Truncate(time.Microsecond)
	total := 0
	for {
		n := 0
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			ids, err := tx.StaleGenerations(ctx, now.Add(-StaleAfter), staleBatch)
			if err != nil {
				return err
			}
			for _, id := range ids {
				if err := finish(ctx, tx, GenerateResult{GenerationID: id, ErrorCode: "timeout"}, now); err != nil {
					return err
				}
			}
			n = len(ids)
			return nil
		})
		if err != nil {
			return total, fmt.Errorf("CreditUsecase.ReleaseStale: %w", err)
		}
		total += n
		if n < staleBatch {
			break
		}
	}
	if err := u.store.InTx(ctx, func(tx *repository.Tx) error { return tx.PurgeOutputs(ctx, now.Add(-OutputTTL)) }); err != nil {
		return total, fmt.Errorf("CreditUsecase.ReleaseStale: %w", err)
	}
	return total, nil
}
