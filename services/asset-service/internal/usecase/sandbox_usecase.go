package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// TopicSandboxChanged is published by user-service when the SANDBOX role of an
// account changes (ADR-054).
const TopicSandboxChanged = "account.sandbox_changed"

// sandboxCatalogSize bounds the demo catalogue.
// ponytail: no pagination, a demo has a handful of listings.
const sandboxCatalogSize = 50

// SandboxStore is what the sandbox rules need from the asset repository.
type SandboxStore interface {
	SetSandboxAccount(ctx context.Context, accountID uuid.UUID, sandbox bool, at time.Time,
		eventFor func(uuid.UUID) repository.OutboxEvent) (bool, error)
	IsSandboxAccount(ctx context.Context, accountID uuid.UUID) (bool, error)
	ListSandboxListed(ctx context.Context, limit int32) ([]*entity.Asset, error)
}

// SetSandbox enables the sandbox rules (nil in unit tests that do not need them).
func (u *MarketUsecase) SetSandbox(s SandboxStore) { u.sandbox = s }

// demoSellers answers whether an owner is a sandbox account, asking once per
// owner. A nil store means the sandbox rules are off: nobody is.
func demoSellers(store SandboxStore) func(context.Context, uuid.UUID) (bool, error) {
	known := map[uuid.UUID]bool{}
	return func(ctx context.Context, owner uuid.UUID) (bool, error) {
		if store == nil {
			return false, nil
		}
		demo, seen := known[owner]
		if seen {
			return demo, nil
		}
		demo, err := store.IsSandboxAccount(ctx, owner)
		if err != nil {
			return false, err
		}
		known[owner] = demo
		return demo, nil
	}
}

// SetSandbox makes the index flag listings of sandbox sellers.
func (s *SearchSync) SetSandbox(store SandboxStore) { s.sandbox = store }

// ApplySandboxChanged handles account.sandbox_changed: the seller's listings
// leave or rejoin the public marketplace, its cache and the search index.
func (u *MarketUsecase) ApplySandboxChanged(ctx context.Context, payload []byte) error {
	var e struct {
		AccountID uuid.UUID `json:"account_id"`
		Sandbox   bool      `json:"sandbox"`
		At        time.Time `json:"at"`
	}
	if err := json.Unmarshal(payload, &e); err != nil || e.AccountID == uuid.Nil || e.At.IsZero() {
		return fmt.Errorf("MarketUsecase.ApplySandboxChanged: %w: bad payload", queue.ErrPermanent)
	}
	applied, err := u.sandbox.SetSandboxAccount(ctx, e.AccountID, e.Sandbox, e.At, func(id uuid.UUID) repository.OutboxEvent {
		return platformEvent(TopicAssetUpdated, map[string]any{"event_id": uuid.NewString(), "asset_id": id,
			"changed_fields": []string{"sandbox"}, "occurred_at": u.now().UTC()})
	})
	if err != nil {
		return fmt.Errorf("MarketUsecase.ApplySandboxChanged: %w", err)
	}
	if applied {
		u.invalidate(ctx)
	}
	return nil
}

// SandboxCatalog lists what sandbox accounts can buy with testnet tokens.
func (u *MarketUsecase) SandboxCatalog(ctx context.Context) ([]entity.PublicAsset, error) {
	rows, err := u.sandbox.ListSandboxListed(ctx, sandboxCatalogSize)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.SandboxCatalog: %w", err)
	}
	out := make([]entity.PublicAsset, 0, len(rows))
	for _, a := range rows {
		out = append(out, a.Public())
	}
	return out, nil
}
