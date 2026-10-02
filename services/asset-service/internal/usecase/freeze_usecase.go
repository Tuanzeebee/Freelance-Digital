package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// Violation freezes from dispute-service (Module 06, ADR-006 Q8): while a
// report is reviewed the asset is off sale — asset.delisted tells escrow and
// search — and the seller cannot relist it. Lifting the freeze relists it
// only if the freeze was what took it off sale.
const (
	TopicViolationFrozen   = "violation.frozen"
	TopicViolationUnfrozen = "violation.unfrozen"
	// TopicViolationEnforced: a confirmed violation was enforced (ADR-006
	// Phase 6) — the asset leaves the platform for good.
	TopicViolationEnforced = "violation.enforced"
	// TopicViolationRestored: the removal was overturned on appeal (Phase 8).
	TopicViolationRestored = "violation.restored"
)

// ErrFrozen: the asset is off sale while a violation report is reviewed (409).
var ErrFrozen = errors.New("asset is frozen while a violation report is reviewed")

type violationFreeze struct {
	CaseID  string `json:"case_id"`
	AssetID string `json:"asset_id"`
}

func parseFreeze(op string, payload []byte) (assetID, caseID uuid.UUID, err error) {
	var e violationFreeze
	if err := json.Unmarshal(payload, &e); err != nil {
		return uuid.Nil, uuid.Nil, fmt.Errorf("%s: %w: %w", op, queue.ErrPermanent, err)
	}
	assetID, err1 := uuid.Parse(e.AssetID)
	caseID, err2 := uuid.Parse(e.CaseID)
	if err := errors.Join(err1, err2); err != nil {
		return uuid.Nil, uuid.Nil, fmt.Errorf("%s: %w: %w", op, queue.ErrPermanent, err)
	}
	return assetID, caseID, nil
}

func (u *MarketUsecase) delistedPayload(a *entity.Asset) map[string]any {
	now := u.now().UTC()
	return map[string]any{"event_id": uuid.NewString(), "schema_version": 1, "asset_id": a.ID, "seller_id": a.OwnerID,
		"asset_version": a.Version, "occurred_at": now, "at": now}
}

// ApplyViolationFrozen takes the asset off sale for the case (idempotent).
func (u *MarketUsecase) ApplyViolationFrozen(ctx context.Context, payload []byte) error {
	const op = "MarketUsecase.ApplyViolationFrozen"
	assetID, caseID, err := parseFreeze(op, payload)
	if err != nil {
		return err
	}
	a, err := u.assets.GetByID(ctx, assetID)
	if errors.Is(err, repository.ErrNotFound) {
		return fmt.Errorf("%s: %w: unknown asset %s", op, queue.ErrPermanent, assetID)
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	frozen, err := u.assets.Freeze(ctx, assetID, caseID, platformEvent(TopicAssetDelisted, u.delistedPayload(a)))
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if !frozen {
		log.Printf("violation.frozen asset %s case %s: already frozen", assetID, caseID)
	}
	u.invalidate(ctx)
	return nil
}

// ApplyViolationUnfrozen lifts the case's freeze (idempotent).
func (u *MarketUsecase) ApplyViolationUnfrozen(ctx context.Context, payload []byte) error {
	const op = "MarketUsecase.ApplyViolationUnfrozen"
	assetID, caseID, err := parseFreeze(op, payload)
	if err != nil {
		return err
	}
	a, err := u.assets.GetByID(ctx, assetID)
	if errors.Is(err, repository.ErrNotFound) {
		return fmt.Errorf("%s: %w: unknown asset %s", op, queue.ErrPermanent, assetID)
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	relisted, err := u.assets.Unfreeze(ctx, assetID, caseID, platformEvent(TopicAssetListed, u.listedPayload(a)))
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if relisted {
		u.invalidate(ctx)
	}
	return nil
}

// ApplyViolationEnforced removes the asset (soft delete, content hash kept so
// the bundle cannot come back) and lifts its freeze. Idempotent: an asset
// already removed is a no-op. Orders and refunds are escrow's (it consumes the
// same event); the on-chain record stays as the history of what was removed.
func (u *MarketUsecase) ApplyViolationEnforced(ctx context.Context, payload []byte) error {
	const op = "MarketUsecase.ApplyViolationEnforced"
	assetID, caseID, err := parseFreeze(op, payload)
	if err != nil {
		return err
	}
	a, err := u.assets.GetByID(ctx, assetID)
	if errors.Is(err, repository.ErrNotFound) {
		log.Printf("violation.enforced asset %s case %s: already removed", assetID, caseID)
		return nil
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if _, err := u.assets.RemoveForViolation(ctx, assetID, platformEvent(TopicAssetDelisted, u.delistedPayload(a))); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	u.invalidate(ctx)
	return nil
}

// ApplyViolationRestored brings back an asset whose removal was overturned on
// appeal. It stays PAUSED: the seller decides when to list it again (which
// publishes asset.listed the usual way). Idempotent.
func (u *MarketUsecase) ApplyViolationRestored(ctx context.Context, payload []byte) error {
	const op = "MarketUsecase.ApplyViolationRestored"
	assetID, caseID, err := parseFreeze(op, payload)
	if err != nil {
		return err
	}
	restored, err := u.assets.RestoreAfterAppeal(ctx, assetID)
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if !restored {
		log.Printf("violation.restored asset %s case %s: nothing to restore", assetID, caseID)
	}
	return nil
}
