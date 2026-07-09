package usecase

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// Topics consumed from the asset.events exchange.
const (
	TopicDetectionCompleted = "detection.completed"
	TopicRegistryConfirmed  = "registry.confirmed"
)

// DetectionCompleted is the payload subset published by ai-service.
type DetectionCompleted struct {
	AssetID string `json:"asset_id"`
	Verdict string `json:"verdict"`
	Level   string `json:"level"`
}

// RegistryConfirmed is the payload subset published by blockchain-service.
type RegistryConfirmed struct {
	AssetID        string `json:"asset_id"`
	TxHash         string `json:"tx_hash"`
	OnChainAssetID string `json:"onchain_asset_id"`
	Error          string `json:"error"`
}

// StatusForVerdict maps an ai-service verdict onto the asset state machine
// (ADR-001 §2.5 states, ADR-002 §2.2a verdicts). Unknown verdicts return ""
// so the caller can reject rather than corrupt the state machine.
func StatusForVerdict(verdict string) string {
	switch verdict {
	case "PASS", "REGISTER_FLAGGED":
		return entity.StatusPassed // blockchain-service takes it from here
	case "PENDING_REVIEW", "NEW_VERSION":
		return entity.StatusHold // needs owner/jury action before registering
	case "REJECT":
		return entity.StatusRejected
	case "ERROR":
		return entity.StatusFailed
	default:
		return ""
	}
}

// StatusUsecase applies queue events to the assets state machine.
type StatusUsecase struct {
	assets repository.AssetRepository
}

// NewStatusUsecase constructs a StatusUsecase.
func NewStatusUsecase(assets repository.AssetRepository) *StatusUsecase {
	return &StatusUsecase{assets: assets}
}

// ApplyDetection records a detection.completed event. The raw payload is kept
// as the detection report (evidence spans, project matches, summary).
func (u *StatusUsecase) ApplyDetection(ctx context.Context, payload []byte) error {
	var evt DetectionCompleted
	if err := json.Unmarshal(payload, &evt); err != nil {
		return fmt.Errorf("StatusUsecase.ApplyDetection: %w", err)
	}
	id, err := uuid.Parse(evt.AssetID)
	if err != nil {
		return fmt.Errorf("StatusUsecase.ApplyDetection: bad asset_id %q: %w", evt.AssetID, err)
	}
	status := StatusForVerdict(evt.Verdict)
	if status == "" {
		return fmt.Errorf("StatusUsecase.ApplyDetection: unknown verdict %q", evt.Verdict)
	}
	if err := u.assets.UpdateDetection(ctx, id, status, evt.Verdict, evt.Level, payload); err != nil {
		return fmt.Errorf("StatusUsecase.ApplyDetection: %w", err)
	}
	return nil
}

// ApplyRegistry records a registry.confirmed event: REGISTERED on success,
// FAILED when blockchain-service reported a chain error.
func (u *StatusUsecase) ApplyRegistry(ctx context.Context, payload []byte) error {
	var evt RegistryConfirmed
	if err := json.Unmarshal(payload, &evt); err != nil {
		return fmt.Errorf("StatusUsecase.ApplyRegistry: %w", err)
	}
	id, err := uuid.Parse(evt.AssetID)
	if err != nil {
		return fmt.Errorf("StatusUsecase.ApplyRegistry: bad asset_id %q: %w", evt.AssetID, err)
	}
	status := entity.StatusRegistered
	if evt.Error != "" {
		status = entity.StatusFailed
	}
	if err := u.assets.UpdateRegistered(ctx, id, status, evt.TxHash, evt.OnChainAssetID); err != nil {
		return fmt.Errorf("StatusUsecase.ApplyRegistry: %w", err)
	}
	return nil
}
