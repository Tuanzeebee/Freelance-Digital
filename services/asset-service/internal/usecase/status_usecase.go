package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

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
	// TopicAssetRegistered tells user-service the asset is registered on chain (profile portfolio).
	TopicAssetRegistered = "asset.registered"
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

// StatusForVerdict maps an ai-service verdict (policy.py, 8 values) onto the
// state machine. Unknown verdicts return "" so the caller rejects them.
func StatusForVerdict(verdict string) string {
	switch verdict {
	case entity.VerdictPass, "REGISTER_FLAGGED", entity.VerdictNotCovered: // not compared is not a reason to block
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
	// EvidenceEnabled: a confirmed registration asks for an L1 receipt naming the on-chain record.
	EvidenceEnabled bool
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

// ApplyDetection moves DETECTING → PASSED/HOLD/REJECTED/FAILED, and from no other status. The raw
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
	metrics.Verdicts.Inc(evt.Verdict) // as received
	verdict := entity.EffectiveVerdict(evt.Verdict, payload)
	if verdict == entity.VerdictNotCovered {
		evt.Level = "" // no comparison, no similarity band
	}
	t := repository.Transition{
		Cause: "ai", Detail: verdict,
		DetectionVerdict: &verdict, DetectionReport: payload,
	}
	if evt.Level != "" || verdict == entity.VerdictNotCovered {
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
	// Only from DETECTING: HOLD → PASSED/REJECTED is the moderator's decision, and a late or
	// re-sent detection must not take it.
	t.From = entity.StatusDetecting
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
	// Read first for the event's title and cover; move re-checks the state, so a redelivered
	// confirmation (already REGISTERED) is dropped without a second event.
	if a, err := u.assets.GetByID(ctx, id); err == nil {
		t.Events = []repository.OutboxEvent{platformEvent(TopicAssetRegistered, registeredPayload(a, evt))}
	}
	if u.EvidenceEnabled { // in the transition's transaction: a redelivery adds nothing
		t.Events = append(t.Events, jobEvent(TopicAssetEvidence, id))
	}
	if _, err := move(ctx, u.assets, id, entity.StatusRegistered, t); err != nil {
		return fmt.Errorf("StatusUsecase.ApplyRegistry: %w", err)
	}
	return nil
}

// registeredPayload is the asset.registered contract (user-service AssetRegisteredEvent). Migration
// 0012 builds the same fields in SQL for assets registered before the event existed.
func registeredPayload(a *entity.Asset, evt RegistryConfirmed) map[string]any {
	var att Attestation
	_ = json.Unmarshal(a.Attestation, &att) // chain the asset was registered on
	now := time.Now().UTC()
	return map[string]any{
		"event_id": uuid.NewString(), "schema_version": 1, "asset_id": a.ID, "seller_id": a.OwnerID,
		"title": a.Title, "thumbnail_url": thumbnailURL(a), "tx_hash": evt.TxHash,
		"onchain_asset_id": evt.OnChainAssetID, "chain_id": att.ChainID, "at": now,
	}
}
