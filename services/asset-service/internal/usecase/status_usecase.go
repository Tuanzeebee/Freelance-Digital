package usecase

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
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
	Error   string `json:"error"`
}

// RegistryConfirmed is the payload subset published by blockchain-service.
type RegistryConfirmed struct {
	AssetID        string `json:"asset_id"`
	TxHash         string `json:"tx_hash"`
	OnChainAssetID string `json:"onchain_asset_id"`
	Error          string `json:"error"`
}

// StatusForVerdict maps an ai-service verdict (policy.py, 7 values) onto the
// state machine. Unknown verdicts return "" so the caller rejects them.
func StatusForVerdict(verdict string) string {
	switch verdict {
	case "PASS", "REGISTER_FLAGGED":
		return entity.StatusPassed
	case "PENDING_REVIEW", "NEW_VERSION":
		return entity.StatusHold // needs owner/moderator action before registering
	case "REJECT", "SELF_DUPLICATE":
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

func parseEvent(payload []byte, v any, assetID func() string) (uuid.UUID, error) {
	if err := json.Unmarshal(payload, v); err != nil {
		return uuid.Nil, fmt.Errorf("%w: %w", queue.ErrPermanent, err)
	}
	id, err := uuid.Parse(assetID())
	if err != nil {
		return uuid.Nil, fmt.Errorf("%w: bad asset_id %q: %w", queue.ErrPermanent, assetID(), err)
	}
	return id, nil
}

// ApplyDetection moves DETECTING → PASSED/HOLD/REJECTED/FAILED. The raw
// payload is kept as the detection report (evidence spans, matches, summary).
func (u *StatusUsecase) ApplyDetection(ctx context.Context, payload []byte) error {
	var evt DetectionCompleted
	id, err := parseEvent(payload, &evt, func() string { return evt.AssetID })
	if err != nil {
		return fmt.Errorf("StatusUsecase.ApplyDetection: %w", err)
	}
	to := StatusForVerdict(evt.Verdict)
	if evt.Verdict == "NEW_VERSION" {
		// Similar to the seller's own earlier work: fine when they declared it
		// as a new version (parent_asset_id), a human decides otherwise.
		if a, err := u.assets.GetByID(ctx, id); err == nil && a.ParentAssetID != nil {
			to = entity.StatusPassed
		}
	}
	if to == "" {
		metrics.Verdicts.Inc("unknown") // never an untrusted string as a label
		return fmt.Errorf("StatusUsecase.ApplyDetection: %w: unknown verdict %q", queue.ErrPermanent, evt.Verdict)
	}
	metrics.Verdicts.Inc(evt.Verdict)
	t := repository.Transition{
		Cause: "ai", Detail: evt.Verdict,
		DetectionVerdict: &evt.Verdict, DetectionReport: payload,
	}
	if evt.Level != "" {
		t.DetectionLevel = &evt.Level
	}
	if evt.Error != "" {
		t.StatusReason = &evt.Error
	}
	if to != entity.StatusFailed {
		// Seal accepted bundles / drop rejected ones. FAILED keeps staging so
		// detection can be retried.
		t.Events = []repository.OutboxEvent{jobEvent(TopicAssetFinalize, id)}
	}
	if to == entity.StatusPassed {
		// Ready to register: ask blockchain-service for an attestation now so
		// register-params is usually answered without waiting.
		if a, err := u.assets.GetByID(ctx, id); err == nil {
			t.Events = append(t.Events, attestationRequest(a))
		}
	}
	if _, err := move(ctx, u.assets, id, to, t); err != nil {
		return fmt.Errorf("StatusUsecase.ApplyDetection: %w", err)
	}
	return nil
}

// ApplyRegistry moves REGISTERING → REGISTERED on a verified receipt, or back
// to PASSED (retryable) when blockchain-service reports an error.
func (u *StatusUsecase) ApplyRegistry(ctx context.Context, payload []byte) error {
	var evt RegistryConfirmed
	id, err := parseEvent(payload, &evt, func() string { return evt.AssetID })
	if err != nil {
		return fmt.Errorf("StatusUsecase.ApplyRegistry: %w", err)
	}
	if evt.Error != "" {
		reason := "REGISTRATION_FAILED: " + evt.Error
		_, err := move(ctx, u.assets, id, entity.StatusPassed, repository.Transition{
			Cause: "chain", Detail: evt.Error, StatusReason: &reason,
		})
		if err != nil {
			return fmt.Errorf("StatusUsecase.ApplyRegistry: %w", err)
		}
		return nil
	}
	t := repository.Transition{Cause: "chain", Detail: evt.TxHash, SetRegisteredAt: true}
	if evt.TxHash != "" {
		t.TxHash = &evt.TxHash
	}
	if evt.OnChainAssetID != "" {
		t.OnchainAssetID = &evt.OnChainAssetID
	}
	if _, err := move(ctx, u.assets, id, entity.StatusRegistered, t); err != nil {
		return fmt.Errorf("StatusUsecase.ApplyRegistry: %w", err)
	}
	return nil
}
