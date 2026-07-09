package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/ipfs"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// TopicAssetUploaded is the routing key ai-service consumes (ADR-001 bước 7).
const TopicAssetUploaded = "asset.uploaded"

// DuplicateError is returned when the exact same bundle is already owned by a
// DIFFERENT account. It carries the evidence ADR-002 §2.2a requires — never a
// silent reject.
type DuplicateError struct {
	ExistingAssetID uuid.UUID
	OwnerID         uuid.UUID
	RegisteredAt    time.Time
}

func (e *DuplicateError) Error() string {
	return fmt.Sprintf("asset with identical content already registered as %s at %s",
		e.ExistingAssetID, e.RegisteredAt.Format(time.RFC3339))
}

// UploadInput is a validated multipart upload from the handler.
type UploadInput struct {
	OwnerID uuid.UUID
	Title   string
	Data    []byte
}

// UploadOutput reports the created (or pre-existing) asset. Duplicate is true
// on the idempotent path: the same owner re-uploaded identical content.
type UploadOutput struct {
	Asset     *entity.Asset
	Duplicate bool
}

// UploadUsecase implements Pha 0 of ADR-001 §2.2: validate → canonical hash →
// exact-dup check → IPFS → PENDING row → publish asset.uploaded.
type UploadUsecase struct {
	assets repository.AssetRepository
	ipfs   ipfs.Client
	queue  queue.Publisher
	limits ZipLimits
}

// NewUploadUsecase constructs an UploadUsecase.
func NewUploadUsecase(assets repository.AssetRepository, ipfsClient ipfs.Client, publisher queue.Publisher, limits ZipLimits) *UploadUsecase {
	return &UploadUsecase{assets: assets, ipfs: ipfsClient, queue: publisher, limits: limits}
}

// assetUploadedEvent is the payload published on TopicAssetUploaded.
type assetUploadedEvent struct {
	AssetID     uuid.UUID `json:"asset_id"`
	OwnerID     uuid.UUID `json:"owner_id"`
	ContentHash string    `json:"content_hash"`
	CID         string    `json:"cid,omitempty"`
}

// Upload runs the Pha 0 flow. Exact-dup policy (ADR-002 §2.2a):
//   - same owner  → idempotent: return the existing asset, no new row;
//   - other owner → *DuplicateError with evidence (409 at the handler).
func (u *UploadUsecase) Upload(ctx context.Context, in UploadInput) (*UploadOutput, error) {
	if in.OwnerID == uuid.Nil {
		return nil, fmt.Errorf("UploadUsecase.Upload: missing owner")
	}

	info, err := InspectZip(in.Data, u.limits)
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.Upload: %w", err)
	}

	existing, err := u.assets.GetByContentHash(ctx, info.ContentHash)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("UploadUsecase.Upload: check duplicate: %w", err)
	}
	if existing != nil {
		if existing.OwnerID != in.OwnerID {
			return nil, &DuplicateError{
				ExistingAssetID: existing.ID,
				OwnerID:         existing.OwnerID,
				RegisteredAt:    existing.CreatedAt,
			}
		}
		// Idempotent self re-upload. If the asset is still PENDING the earlier
		// asset.uploaded event may have been lost — republish so a client retry
		// also unsticks detection (consumers dedupe by content_hash).
		if existing.Status == entity.StatusPending {
			if err := u.publishUploaded(ctx, existing); err != nil {
				return nil, fmt.Errorf("UploadUsecase.Upload: republish: %w", err)
			}
		}
		return &UploadOutput{Asset: existing, Duplicate: true}, nil
	}

	cid, err := u.ipfs.Add(ctx, in.Data)
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.Upload: ipfs add: %w", err)
	}

	asset := &entity.Asset{
		ID:          uuid.New(),
		OwnerID:     in.OwnerID,
		ContentHash: info.ContentHash,
		CID:         cid,
		Title:       in.Title,
		Status:      entity.StatusPending,
		Version:     1,
		SizeBytes:   info.SizeBytes,
		FileCount:   info.FileCount,
	}
	if err := u.assets.Create(ctx, asset); err != nil {
		return nil, fmt.Errorf("UploadUsecase.Upload: %w", err)
	}

	if err := u.publishUploaded(ctx, asset); err != nil {
		// Row exists but the event is lost; the client retry hits the
		// idempotent branch above, which republishes. So surface the error.
		return nil, fmt.Errorf("UploadUsecase.Upload: publish: %w", err)
	}

	return &UploadOutput{Asset: asset}, nil
}

func (u *UploadUsecase) publishUploaded(ctx context.Context, a *entity.Asset) error {
	payload, err := json.Marshal(assetUploadedEvent{
		AssetID:     a.ID,
		OwnerID:     a.OwnerID,
		ContentHash: a.ContentHash,
		CID:         a.CID,
	})
	if err != nil {
		return fmt.Errorf("marshal event: %w", err)
	}
	if err := u.queue.Publish(ctx, TopicAssetUploaded, payload); err != nil {
		return fmt.Errorf("publish %s: %w", TopicAssetUploaded, err)
	}
	return nil
}
