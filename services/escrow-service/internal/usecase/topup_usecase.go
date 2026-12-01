package usecase

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Topics for the account's notifications about a top-up.
const (
	TopicTopupSent   = "wallet.topup.sent"
	TopicTopupFailed = "wallet.topup.failed"
)

const (
	topupTTL = 10 * time.Minute
	// walletActivityLimit bounds the history.
	// ponytail: no pagination, same as /me/orders.
	walletActivityLimit = 50
)

// topupPacks are the amounts on offer, in wei of the testnet token. There is
// no price: the sandbox never relates a token to money (ADR-054).
var topupPacks = map[string]*big.Int{
	"small": big.NewInt(50_000_000_000_000_000),  // 0.05
	"large": big.NewInt(100_000_000_000_000_000), // 0.1
}

// TopupSettings configure top-ups.
type TopupSettings struct {
	Sandbox   SandboxSettings
	DailyMax  int
	PublicURL string // base of the QR link
}

// TopupUsecase runs the Sandbox Bank flow: a one-time link, confirmed once,
// makes the faucet send testnet tokens to the account's primary wallet.
type TopupUsecase struct {
	store *repository.Store
	cfg   TopupSettings
	now   func() time.Time
}

// NewTopupUsecase returns a TopupUsecase.
func NewTopupUsecase(store *repository.Store, cfg TopupSettings) *TopupUsecase {
	return &TopupUsecase{store: store, cfg: cfg, now: time.Now}
}

// NewTopup is a created top-up. URL carries the token and is shown only here.
type NewTopup struct {
	Topup *entity.WalletTopup
	URL   string
}

func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// Create opens a top-up for the viewer's primary wallet.
func (u *TopupUsecase) Create(ctx context.Context, v Viewer, chainID int64, pack string) (*NewTopup, error) {
	if !u.cfg.Sandbox.Enabled {
		return nil, ErrRailUnavailable
	}
	if !v.Sandbox {
		return nil, ErrSandboxRequired
	}
	if !addressRe.MatchString(v.Wallet) {
		return nil, ErrWalletRequired
	}
	if chainID != u.cfg.Sandbox.ChainID {
		return nil, fmt.Errorf("%w: chain_id must be %d", ErrValidation, u.cfg.Sandbox.ChainID)
	}
	amount, ok := topupPacks[pack]
	if !ok {
		return nil, fmt.Errorf("%w: pack must be small or large", ErrValidation)
	}
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return nil, fmt.Errorf("TopupUsecase.Create: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	now := u.now().UTC().Truncate(time.Microsecond)
	w := &entity.WalletTopup{ID: uuid.New(), AccountID: v.AccountID, ChainID: chainID, Address: strings.ToLower(v.Wallet),
		Amount: amount, TokenHash: hashToken(token), Status: entity.TopupCreated, ExpiresAt: now.Add(topupTTL),
		CreatedAt: now, UpdatedAt: now}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		if err := tx.LockTopupQuota(ctx, v.AccountID); err != nil {
			return err
		}
		used, err := tx.CountTopupsSince(ctx, v.AccountID, now.Add(-24*time.Hour))
		if err != nil {
			return err
		}
		if used >= u.cfg.DailyMax {
			return ErrTopupQuota
		}
		return tx.InsertTopup(ctx, w)
	})
	if err != nil {
		return nil, fmt.Errorf("TopupUsecase.Create: %w", err)
	}
	return &NewTopup{Topup: w, URL: fmt.Sprintf("%s/sandbox/topup/%s#%s", u.cfg.PublicURL, w.ID, token)}, nil
}

// Get returns the viewer's own top-up.
func (u *TopupUsecase) Get(ctx context.Context, v Viewer, id uuid.UUID) (*entity.WalletTopup, error) {
	w, err := u.store.GetTopup(ctx, id)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && w.AccountID != v.AccountID) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("TopupUsecase.Get: %w", err)
	}
	return w, nil
}

type sandboxReader interface {
	IsSandbox(ctx context.Context, accountID uuid.UUID) (bool, error)
}

// usable checks everything the public page may not learn apart: a wrong token,
// an expired or used link, and a revoked account all look the same. db is the open
// transaction when there is one, so it needs no second connection.
func (u *TopupUsecase) usable(ctx context.Context, db sandboxReader, w *entity.WalletTopup, token string, now time.Time) error {
	if subtle.ConstantTimeCompare(w.TokenHash, hashToken(token)) != 1 ||
		w.Status != entity.TopupCreated || !w.ExpiresAt.After(now) {
		return ErrTopupInvalid
	}
	on, err := db.IsSandbox(ctx, w.AccountID)
	if err != nil {
		return err
	}
	if !on {
		return ErrTopupInvalid
	}
	return nil
}

// Preview shows the Sandbox Bank page what is being confirmed.
func (u *TopupUsecase) Preview(ctx context.Context, id uuid.UUID, token string) (*entity.WalletTopup, error) {
	if !u.cfg.Sandbox.Enabled {
		return nil, ErrTopupInvalid
	}
	w, err := u.store.GetTopup(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrTopupInvalid
	}
	if err != nil {
		return nil, fmt.Errorf("TopupUsecase.Preview: %w", err)
	}
	if err := u.usable(ctx, u.store, w, token, u.now().UTC()); err != nil {
		return nil, fmt.Errorf("TopupUsecase.Preview: %w", err)
	}
	return w, nil
}

// Confirm spends the link once and asks the faucet to send the tokens.
func (u *TopupUsecase) Confirm(ctx context.Context, id uuid.UUID, token string) (*entity.WalletTopup, error) {
	if !u.cfg.Sandbox.Enabled {
		return nil, ErrTopupInvalid
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	var out *entity.WalletTopup
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		w, err := tx.LockTopup(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrTopupInvalid
		}
		if err != nil {
			return err
		}
		if err := u.usable(ctx, tx, w, token, now); err != nil {
			return err
		}
		w.Status, w.ConfirmedAt, w.UpdatedAt = entity.TopupConfirmed, &now, now
		if err := tx.SaveTopup(ctx, w); err != nil {
			return err
		}
		out = w
		return enqueue(ctx, tx, TopicChainCommand, ChainCommand{EventID: uuid.NewString(), CommandID: w.ID.String(),
			Kind: KindFaucetSend, ChainID: w.ChainID, To: w.Address, AmountWei: w.Amount.String()})
	})
	if err != nil {
		return nil, fmt.Errorf("TopupUsecase.Confirm: %w", err)
	}
	return out, nil
}

// topupEvent tells notification-service how a top-up ended.
type topupEvent struct {
	EventID   string `json:"event_id"`
	AccountID string `json:"account_id"`
	TopupID   string `json:"topup_id"`
	ChainID   int64  `json:"chain_id"`
	AmountWei string `json:"amount_wei"`
	Reason    string `json:"reason,omitempty"`
}

// ApplyResult records the faucet's answer once.
func (u *TopupUsecase) ApplyResult(ctx context.Context, r chainCommandResult) error {
	now := u.now().UTC().Truncate(time.Microsecond)
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		w, err := tx.LockTopup(ctx, r.CommandID)
		if errors.Is(err, repository.ErrNotFound) {
			return nil // nothing to update; never retried
		}
		if err != nil {
			return err
		}
		if w.Status != entity.TopupConfirmed {
			return nil // redelivered
		}
		topic := TopicTopupSent
		w.UpdatedAt = now
		if r.Status == entity.DispatchSucceeded {
			w.Status, w.TxHash = entity.TopupSent, strings.ToLower(r.TxHash)
		} else {
			w.Status, w.Reason, topic = entity.TopupFailed, r.Reason, TopicTopupFailed
		}
		if err := tx.SaveTopup(ctx, w); err != nil {
			return err
		}
		return enqueue(ctx, tx, topic, topupEvent{EventID: uuid.NewString(), AccountID: w.AccountID.String(),
			TopupID: w.ID.String(), ChainID: w.ChainID, AmountWei: w.Amount.String(), Reason: w.Reason})
	})
	if err != nil {
		return fmt.Errorf("TopupUsecase.ApplyResult: %w", err)
	}
	return nil
}

// ExpireDue is an escrow-worker job.
func (u *TopupUsecase) ExpireDue(ctx context.Context) (int, error) {
	n, err := u.store.ExpireTopups(ctx, u.now().UTC())
	if err != nil {
		return 0, fmt.Errorf("TopupUsecase.ExpireDue: %w", err)
	}
	return n, nil
}

// Activity is the viewer's testnet history.
func (u *TopupUsecase) Activity(ctx context.Context, v Viewer) ([]entity.WalletActivity, error) {
	if !v.Sandbox {
		return nil, ErrSandboxRequired
	}
	items, err := u.store.WalletActivity(ctx, v.AccountID, walletActivityLimit)
	if err != nil {
		return nil, fmt.Errorf("TopupUsecase.Activity: %w", err)
	}
	return items, nil
}
