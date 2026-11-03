package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"time"

	"github.com/google/uuid"

	imaging "github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
)

// Image moderation routing keys on fdasmart.events (ADR-035 D10).
const (
	TopicImageModerate       = "image.moderate"        // → ai-service
	TopicImageModeratedAsset = "image.moderated.asset" // ai-service → asset-service
)

const (
	// MaxAssetImages caps the images of one asset that are not rejected.
	MaxAssetImages = 8
	// imageSlots bounds concurrent decodes per process (ADR-035 D3: a 4096²
	// decode is ~67MB, two fit asset-service's 1g with room to spare).
	imageSlots     = 2
	imageUploadTTL = 15 * time.Minute
	moderationTTL  = time.Hour
	sweepBatch     = 100
)

var (
	// ErrImageLimit: the asset already has MaxAssetImages images (409).
	ErrImageLimit = errors.New("image limit reached")
	// ErrImageBusy: every decode slot is taken; the client retries (503).
	ErrImageBusy = errors.New("image processing busy")
)

// ImageStore is the MinIO surface preview images use (storage.MinIO).
type ImageStore interface {
	PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	Size(ctx context.Context, bucket, key string) (int64, error)
	Open(ctx context.Context, bucket, key string) (storage.Object, error)
	Put(ctx context.Context, bucket, key string, r io.Reader) error
	PresignGetInternal(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	Delete(ctx context.Context, bucket, key string) error
}

// ImageBuckets: browsers PUT into Staging; re-encoded variants live in Media
// (public data, plaintext — never the encrypted originals bucket, D5).
type ImageBuckets struct{ Staging, Media string }

// ImageUpload is the answer to POST /assets/:id/images.
type ImageUpload struct {
	ImageID   uuid.UUID `json:"image_id"`
	UploadURL string    `json:"upload_url"`
	ExpiresAt time.Time `json:"expires_at"`
}

// ImageUsecase owns asset preview images (ADR-035): upload, re-encode,
// moderation, cover, removal and serving.
type ImageUsecase struct {
	assets     repository.AssetRepository
	store      ImageStore
	buckets    ImageBuckets
	cache      PageCache // nil = no cache
	retryAfter time.Duration
	slots      chan struct{}
	now        func() time.Time
}

// NewImageUsecase constructs an ImageUsecase; cache may be nil. retryAfter is
// how long an image may wait for a moderation verdict before it is asked again.
func NewImageUsecase(assets repository.AssetRepository, store ImageStore, b ImageBuckets, cache PageCache, retryAfter time.Duration) *ImageUsecase {
	return &ImageUsecase{assets: assets, store: store, buckets: b, cache: cache, retryAfter: retryAfter,
		slots: make(chan struct{}, imageSlots), now: time.Now}
}

func stagingImageKey(assetID, imageID uuid.UUID) string {
	return fmt.Sprintf("images/%s/%s", assetID, imageID)
}

func mediaImageKey(assetID, imageID uuid.UUID, size string) string {
	return fmt.Sprintf("media/%s/%s/%s.jpg", assetID, imageID, size)
}

// ImagePath is where GET serves a variant (thumbnail_url, web <img src>).
func ImagePath(assetID, imageID uuid.UUID, size string) string {
	return fmt.Sprintf("/api/v1/assets/%s/images/%s/%s", assetID, imageID, size)
}

func live(images []entity.AssetImage) int {
	n := 0
	for _, img := range images {
		if img.Status != entity.ImageRejected {
			n++
		}
	}
	return n
}

func findImage(images []entity.AssetImage, id uuid.UUID) int {
	return slices.IndexFunc(images, func(img entity.AssetImage) bool { return img.ID == id })
}

// Start hands out a presigned PUT for one new image. Nothing is recorded
// until Complete.
func (u *ImageUsecase) Start(ctx context.Context, ownerID, assetID uuid.UUID) (*ImageUpload, error) {
	a, err := ownedAsset(ctx, u.assets, ownerID, assetID)
	if err != nil {
		return nil, fmt.Errorf("ImageUsecase.Start: %w", err)
	}
	if live(a.Images) >= MaxAssetImages {
		return nil, fmt.Errorf("ImageUsecase.Start: %w", ErrImageLimit)
	}
	id := uuid.New()
	url, err := u.store.PresignPut(ctx, u.buckets.Staging, stagingImageKey(assetID, id), imageUploadTTL)
	if err != nil {
		return nil, fmt.Errorf("ImageUsecase.Start: %w", err)
	}
	return &ImageUpload{ImageID: id, UploadURL: url, ExpiresAt: u.now().Add(imageUploadTTL).UTC()}, nil
}

// Complete re-encodes the staged upload into the thumb and lg variants and
// records the image as pending moderation. Repeating it is a no-op.
func (u *ImageUsecase) Complete(ctx context.Context, ownerID, assetID, imageID uuid.UUID) (*entity.Asset, error) {
	const op = "ImageUsecase.Complete"
	a, err := ownedAsset(ctx, u.assets, ownerID, assetID)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if findImage(a.Images, imageID) >= 0 {
		return a, nil
	}
	select {
	case u.slots <- struct{}{}:
		defer func() { <-u.slots }()
	default:
		return nil, fmt.Errorf("%s: %w", op, ErrImageBusy)
	}

	staged := stagingImageKey(assetID, imageID)
	thumb, large, err := u.decodeStaged(ctx, staged)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	thumbKey, lgKey := mediaImageKey(assetID, imageID, "thumb"), mediaImageKey(assetID, imageID, "lg")
	if err := u.store.Put(ctx, u.buckets.Media, thumbKey, bytes.NewReader(thumb.Data)); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if err := u.store.Put(ctx, u.buckets.Media, lgKey, bytes.NewReader(large.Data)); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	moderate, err := u.moderateEvent(ctx, assetID, imageID)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	now := u.now().UTC()
	out, err := u.assets.UpdateImages(ctx, assetID, func(a *entity.Asset) ([]repository.OutboxEvent, error) {
		if findImage(a.Images, imageID) >= 0 {
			return nil, nil // a concurrent Complete won
		}
		if live(a.Images) >= MaxAssetImages {
			return nil, ErrImageLimit
		}
		a.Images = append(a.Images, entity.AssetImage{ID: imageID, W: large.W, H: large.H,
			Status: entity.ImagePending, RequestedAt: now})
		return []repository.OutboxEvent{moderate}, nil
	})
	if err != nil {
		if errors.Is(err, ErrImageLimit) {
			u.deleteVariants(ctx, assetID, imageID)
		}
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	logErr("delete staged image", u.store.Delete(ctx, u.buckets.Staging, staged))
	return out, nil
}

// decodeStaged reads the browser's upload (refusing anything over the cap
// before reading it) and re-encodes it.
func (u *ImageUsecase) decodeStaged(ctx context.Context, key string) (imaging.Variant, imaging.Variant, error) {
	var none imaging.Variant
	size, err := u.store.Size(ctx, u.buckets.Staging, key)
	if errors.Is(err, storage.ErrNotFound) {
		return none, none, &ValidationError{"image", "no uploaded image found; upload it first"}
	}
	if err != nil {
		return none, none, err
	}
	if size > imaging.MaxBytes {
		return none, none, &ValidationError{"image", "must be at most 5MB"}
	}
	obj, err := u.store.Open(ctx, u.buckets.Staging, key)
	if err != nil {
		return none, none, err
	}
	defer obj.Close()
	data, err := io.ReadAll(io.LimitReader(obj, imaging.MaxBytes+1))
	if err != nil {
		return none, none, err
	}
	thumb, large, err := imaging.Gallery(data)
	switch {
	case errors.Is(err, imaging.ErrUnsupported):
		return none, none, &ValidationError{"image", "must be a valid PNG, JPEG or WebP image"}
	case errors.Is(err, imaging.ErrTooLarge):
		return none, none, &ValidationError{"image", "must be at most 5MB and 4096px on each side"}
	case err != nil:
		return none, none, err
	}
	return thumb, large, nil
}

func (u *ImageUsecase) moderateEvent(ctx context.Context, assetID, imageID uuid.UUID) (repository.OutboxEvent, error) {
	url, err := u.store.PresignGetInternal(ctx, u.buckets.Media, mediaImageKey(assetID, imageID, "thumb"), moderationTTL)
	if err != nil {
		return repository.OutboxEvent{}, err
	}
	return platformEvent(TopicImageModerate, map[string]any{
		"event_id": uuid.NewString(), "kind": "asset", "ref_id": imageID, "parent_id": assetID,
		"image_url": url, "occurred_at": u.now().UTC(),
	}), nil
}

func (u *ImageUsecase) deleteVariants(ctx context.Context, assetID, imageID uuid.UUID) {
	for _, size := range []string{"thumb", "lg"} {
		logErr("delete image variant", u.store.Delete(ctx, u.buckets.Media, mediaImageKey(assetID, imageID, size)))
	}
}

// updatedEvent is asset.updated for a change the public can see.
func (u *ImageUsecase) updatedEvent(assetID uuid.UUID) repository.OutboxEvent {
	return platformEvent(TopicAssetUpdated, map[string]any{
		"event_id": uuid.NewString(), "asset_id": assetID, "changed_fields": []string{"images"},
		"occurred_at": u.now().UTC(),
	})
}

func (u *ImageUsecase) invalidate(ctx context.Context) {
	if u.cache != nil {
		logErr("list cache invalidate", u.cache.Invalidate(ctx))
	}
}

// HandleModerated applies image.moderated.asset. safe ⇒ approved (and the
// marketplace learns of it when the asset is listed); nsfw ⇒ rejected and the
// bytes are deleted; anything else leaves the image pending for the sweep.
// Idempotent: only a pending image changes, and a gone image or asset is a no-op.
func (u *ImageUsecase) HandleModerated(ctx context.Context, payload []byte) error {
	const op = "ImageUsecase.HandleModerated"
	var evt struct {
		RefID    string `json:"ref_id"`
		ParentID string `json:"parent_id"`
		Verdict  string `json:"verdict"`
	}
	if err := json.Unmarshal(payload, &evt); err != nil {
		return fmt.Errorf("%s: %w: %w", op, queue.ErrPermanent, err)
	}
	imageID, err1 := uuid.Parse(evt.RefID)
	assetID, err2 := uuid.Parse(evt.ParentID)
	if err1 != nil || err2 != nil {
		return fmt.Errorf("%s: %w: bad ref_id/parent_id", op, queue.ErrPermanent)
	}
	var to string
	switch evt.Verdict {
	case "safe":
		to = entity.ImageApproved
	case "nsfw":
		to = entity.ImageRejected
	default:
		return nil // error or unknown verdict: stays pending, the sweep asks again
	}

	changed, public := false, false
	_, err := u.assets.UpdateImages(ctx, assetID, func(a *entity.Asset) ([]repository.OutboxEvent, error) {
		i := findImage(a.Images, imageID)
		if i < 0 || a.Images[i].Status != entity.ImagePending {
			return nil, nil
		}
		a.Images[i].Status, changed = to, true
		if to == entity.ImageApproved && a.SaleStatus == entity.SaleListed {
			public = true
			return []repository.OutboxEvent{u.updatedEvent(assetID)}, nil
		}
		return nil, nil
	})
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if public {
		u.invalidate(ctx)
	}
	if changed && to == entity.ImageRejected {
		u.deleteVariants(ctx, assetID, imageID)
	}
	return nil
}

// SweepPending asks ai-service again for every image still pending after
// retryAfter (lost message, ai-service down, error verdict). Returns how
// many requests it sent.
func (u *ImageUsecase) SweepPending(ctx context.Context) (int, error) {
	assets, err := u.assets.ListPendingImages(ctx, sweepBatch)
	if err != nil {
		return 0, fmt.Errorf("ImageUsecase.SweepPending: %w", err)
	}
	sent := 0
	for _, listed := range assets {
		_, err := u.assets.UpdateImages(ctx, listed.ID, func(a *entity.Asset) ([]repository.OutboxEvent, error) {
			now := u.now().UTC()
			var events []repository.OutboxEvent
			for i := range a.Images {
				img := &a.Images[i]
				if img.Status != entity.ImagePending || now.Sub(img.RequestedAt) < u.retryAfter {
					continue
				}
				e, err := u.moderateEvent(ctx, a.ID, img.ID)
				if err != nil {
					return nil, err
				}
				img.RequestedAt = now
				events = append(events, e)
			}
			sent += len(events)
			return events, nil
		})
		if err != nil && !errors.Is(err, repository.ErrNotFound) {
			return sent, fmt.Errorf("ImageUsecase.SweepPending: %w", err)
		}
	}
	return sent, nil
}

// Remove drops one image of the owner's asset and deletes its bytes.
func (u *ImageUsecase) Remove(ctx context.Context, ownerID, assetID, imageID uuid.UUID) (*entity.Asset, error) {
	out, public, err := u.edit(ctx, ownerID, assetID, imageID, func(images []entity.AssetImage, i int) []entity.AssetImage {
		return slices.Delete(images, i, i+1)
	})
	if err != nil {
		return nil, fmt.Errorf("ImageUsecase.Remove: %w", err)
	}
	if public {
		u.invalidate(ctx)
	}
	u.deleteVariants(ctx, assetID, imageID)
	return out, nil
}

// SetCover moves one image to the front: the first approved image is the
// public cover.
func (u *ImageUsecase) SetCover(ctx context.Context, ownerID, assetID, imageID uuid.UUID) (*entity.Asset, error) {
	out, public, err := u.edit(ctx, ownerID, assetID, imageID, func(images []entity.AssetImage, i int) []entity.AssetImage {
		img := images[i]
		return append([]entity.AssetImage{img}, slices.Delete(images, i, i+1)...)
	})
	if err != nil {
		return nil, fmt.Errorf("ImageUsecase.SetCover: %w", err)
	}
	if public {
		u.invalidate(ctx)
	}
	return out, nil
}

// edit applies fn to an owned asset's images; public reports whether the
// change touched an approved image of a listed asset (asset.updated sent).
func (u *ImageUsecase) edit(ctx context.Context, ownerID, assetID, imageID uuid.UUID,
	fn func(images []entity.AssetImage, i int) []entity.AssetImage) (*entity.Asset, bool, error) {
	public := false
	out, err := u.assets.UpdateImages(ctx, assetID, func(a *entity.Asset) ([]repository.OutboxEvent, error) {
		i := findImage(a.Images, imageID)
		if a.OwnerID != ownerID || i < 0 {
			return nil, repository.ErrNotFound
		}
		public = a.Images[i].Status == entity.ImageApproved && a.SaleStatus == entity.SaleListed
		a.Images = fn(a.Images, i)
		if public {
			return []repository.OutboxEvent{u.updatedEvent(assetID)}, nil
		}
		return nil, nil
	})
	return out, public, err
}

// Bytes returns one variant (thumb or lg) of an approved image of a live
// asset; anything else is ErrNotFound.
func (u *ImageUsecase) Bytes(ctx context.Context, assetID, imageID uuid.UUID, size string) ([]byte, error) {
	if size != "thumb" && size != "lg" {
		return nil, fmt.Errorf("ImageUsecase.Bytes: %w", repository.ErrNotFound)
	}
	a, err := u.assets.GetByID(ctx, assetID)
	if err != nil {
		return nil, fmt.Errorf("ImageUsecase.Bytes: %w", err)
	}
	i := findImage(a.Images, imageID)
	if i < 0 || a.Images[i].Status != entity.ImageApproved {
		return nil, fmt.Errorf("ImageUsecase.Bytes: %w", repository.ErrNotFound)
	}
	obj, err := u.store.Open(ctx, u.buckets.Media, mediaImageKey(assetID, imageID, size))
	if err != nil {
		return nil, fmt.Errorf("ImageUsecase.Bytes: %w", err)
	}
	defer obj.Close()
	data, err := io.ReadAll(io.LimitReader(obj, imaging.MaxBytes))
	if err != nil {
		return nil, fmt.Errorf("ImageUsecase.Bytes: %w", err)
	}
	return data, nil
}
