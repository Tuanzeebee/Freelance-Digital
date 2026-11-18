package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// TopicAccountDeletionRequested is published by user-service when an owner asks to delete their
// account (ADR-055).
const TopicAccountDeletionRequested = "auth.account.deletion_requested"

// ApplyAccountDeletion takes the owner's listings off sale. Buyers keep what they bought: orders,
// grants and downloads are not touched. Repeating it changes nothing.
func (u *MarketUsecase) ApplyAccountDeletion(ctx context.Context, payload []byte) error {
	const op = "MarketUsecase.ApplyAccountDeletion"
	var e struct {
		AccountID uuid.UUID `json:"account_id"`
	}
	if err := json.Unmarshal(payload, &e); err != nil || e.AccountID == uuid.Nil {
		return fmt.Errorf("%s: %w: bad payload", op, queue.ErrPermanent)
	}
	ids, err := u.assets.ListedAssetIDs(ctx, e.AccountID)
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	changed := false
	for _, id := range ids {
		a, err := u.assets.GetByID(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			continue
		}
		if err != nil {
			return fmt.Errorf("%s: %w", op, err)
		}
		paused, err := u.assets.PauseListed(ctx, id, platformEvent(TopicAssetDelisted, u.delistedPayload(a)))
		if err != nil {
			return fmt.Errorf("%s: %w", op, err)
		}
		changed = changed || paused
	}
	if changed {
		u.invalidate(ctx)
	}
	return nil
}
