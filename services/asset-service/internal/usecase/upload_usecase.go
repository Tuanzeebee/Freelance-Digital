package usecase

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	profanity "github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
)

// Routing keys on asset.events.
const (
	TopicAssetUploaded = "asset.uploaded" // → ai-service (ADR-001 bước 7)
	TopicAssetProcess  = "asset.process"  // → asset-worker: verify the uploaded bundle
	TopicAssetFinalize = "asset.finalize" // → asset-worker: seal or drop staging after detection
)

// Upload plan parameters (spec v2 §7.1).
const (
	PartSize     = 16 << 20
	uploadURLTTL = time.Hour
)

// Usecase errors mapped to HTTP codes by the handler.
var (
	ErrWalletRequired   = errors.New("wallet required")
	ErrInvalidState     = errors.New("invalid state for this operation")
	ErrUploadIncomplete = errors.New("upload incomplete")
)

// ValidationError is a 400 on one input field.
type ValidationError struct{ Field, Msg string }

func (e *ValidationError) Error() string { return e.Field + ": " + e.Msg }

// ObjectStore is the MinIO surface the pipeline uses (storage.MinIO).
type ObjectStore interface {
	StartMultipart(ctx context.Context, bucket, key string) (string, error)
	PresignParts(ctx context.Context, bucket, key, uploadID string, parts int, ttl time.Duration) ([]string, error)
	CompleteMultipart(ctx context.Context, bucket, key, uploadID string, parts []storage.Part) error
	AbortMultipart(ctx context.Context, bucket, key, uploadID string) error
	Size(ctx context.Context, bucket, key string) (int64, error)
	Open(ctx context.Context, bucket, key string) (storage.Object, error)
	Put(ctx context.Context, bucket, key string, r io.Reader) error
	PresignGetInternal(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	Delete(ctx context.Context, bucket, key string) error
}

// Buckets names the two private buckets.
type Buckets struct{ Staging, Originals string }

// CreateInput is POST /assets after JSON decoding.
type CreateInput struct {
	OwnerID       uuid.UUID
	Wallet        string // from the gateway-signed identity, never the body
	Title         string
	Description   string
	Category      string
	AssetType     string
	Tags          []string
	License       string
	FileName      string
	FileSize      int64
	SHA256        string
	ParentAssetID *uuid.UUID
}

// UploadPart is one presigned PUT target.
type UploadPart struct {
	N   int    `json:"n"`
	URL string `json:"url"`
}

// UploadPlan tells the client how to upload the bundle.
type UploadPlan struct {
	PartSize  int64        `json:"part_size"`
	Parts     []UploadPart `json:"parts"`
	ExpiresAt time.Time    `json:"expires_at"`
}

// UploadUsecase owns the seller-facing upload steps: create a DRAFT with a
// presigned multipart upload, complete it, cancel it. The heavy verification
// runs in asset-worker (WorkerUsecase).
type UploadUsecase struct {
	assets  repository.AssetRepository
	store   ObjectStore
	buckets Buckets
	maxSize int64
	// ADR-060 drafts from Prova AI results: nil Drafts or Receipts = off.
	Drafts     repository.DraftRepository
	Receipts   *goauth.ReceiptVerifier
	WebBaseURL string
}

// NewUploadUsecase constructs an UploadUsecase.
func NewUploadUsecase(assets repository.AssetRepository, store ObjectStore, buckets Buckets, maxSize int64) *UploadUsecase {
	return &UploadUsecase{assets: assets, store: store, buckets: buckets, maxSize: maxSize}
}

var (
	assetTypes = map[string]bool{"source_code": true, "template_web": true, "mobile_app": true, "workflow": true}
	licenses   = map[string]bool{"personal": true, "commercial": true, "extended": true}
	sha256Re   = regexp.MustCompile(`^[0-9a-f]{64}$`)
	walletRe   = regexp.MustCompile(`^0x[0-9a-fA-F]{40}$`)
)

func (u *UploadUsecase) validate(ctx context.Context, in *CreateInput) error {
	var err error
	if in.Title, err = checkTitle(in.Title); err != nil {
		return err
	}
	if in.Description, err = checkDescription(in.Description); err != nil {
		return err
	}
	if !assetTypes[in.AssetType] {
		return &ValidationError{"asset_type", "must be one of source_code, template_web, mobile_app, workflow"}
	}
	if in.License == "" {
		in.License = "personal"
	}
	if err := checkLicense(in.License); err != nil {
		return err
	}
	if err := normalizeTags(in.Tags); err != nil {
		return err
	}
	if !strings.HasSuffix(strings.ToLower(in.FileName), ".zip") {
		return &ValidationError{"file_name", "only .zip bundles are accepted"}
	}
	if in.FileSize < 1 || in.FileSize > u.maxSize {
		return &ValidationError{"file_size", fmt.Sprintf("must be 1-%d bytes", u.maxSize)}
	}
	if in.SHA256 != "" && !sha256Re.MatchString(in.SHA256) {
		return &ValidationError{"sha256", "must be 64 lowercase hex characters"}
	}
	return checkCategory(ctx, u.assets, in.Category)
}

// Field rules shared by create (POST) and edit (PATCH).

func checkTitle(s string) (string, error) {
	s = strings.TrimSpace(s)
	if n := utf8.RuneCountInString(s); n < 5 || n > 120 {
		return "", &ValidationError{"title", "must be 5-120 characters"}
	}
	return profanity.Mask(s), nil // ADR-067; one '*' per letter, so the length check still holds
}

func checkDescription(s string) (string, error) {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > 5000 {
		return "", &ValidationError{"description", "must be at most 5000 characters"}
	}
	return profanity.Mask(s), nil
}

func checkLicense(s string) error {
	if !licenses[s] {
		return &ValidationError{"license", "must be personal, commercial or extended"}
	}
	return nil
}

// normalizeTags lowercases, trims and masks offensive words (ADR-067) in tags, in place.
func normalizeTags(tags []string) error {
	if len(tags) > 10 {
		return &ValidationError{"tags", "at most 10 tags"}
	}
	for i, t := range tags {
		t = strings.ToLower(strings.TrimSpace(t))
		if t == "" || utf8.RuneCountInString(t) > 32 {
			return &ValidationError{"tags", "each tag must be 1-32 characters"}
		}
		tags[i] = profanity.Mask(t)
	}
	return nil
}

func checkCategory(ctx context.Context, assets repository.AssetRepository, slug string) error {
	ok, err := assets.CategoryExists(ctx, slug)
	if err != nil {
		return err
	}
	if !ok {
		return &ValidationError{"category", "unknown category"}
	}
	return nil
}

// CreateDraft validates metadata, opens a multipart upload in the staging
// bucket and stores a DRAFT asset with its upload session.
func (u *UploadUsecase) CreateDraft(ctx context.Context, in CreateInput) (*entity.Asset, *UploadPlan, error) {
	// The payout/registration wallet must be one the seller proved (SIWE),
	// i.e. the signed X-User-Wallet claim.
	if !walletRe.MatchString(in.Wallet) {
		return nil, nil, ErrWalletRequired
	}
	if err := u.validate(ctx, &in); err != nil {
		return nil, nil, fmt.Errorf("UploadUsecase.CreateDraft: %w", err)
	}

	a := &entity.Asset{
		ID: uuid.New(), OwnerID: in.OwnerID, Title: in.Title, Description: in.Description,
		Category: in.Category, AssetType: in.AssetType, Tags: in.Tags, License: in.License,
		SellerWallet: strings.ToLower(in.Wallet), Version: 1, SaleStatus: entity.SaleDraft,
	}
	if in.ParentAssetID != nil {
		parent, err := u.assets.GetByID(ctx, *in.ParentAssetID)
		if errors.Is(err, repository.ErrNotFound) || (err == nil && parent.OwnerID != in.OwnerID) {
			// A new version can only extend your own asset (spec v2 test 24).
			return nil, nil, fmt.Errorf("UploadUsecase.CreateDraft: parent_asset_id: %w", ErrForbidden)
		}
		if err != nil {
			return nil, nil, fmt.Errorf("UploadUsecase.CreateDraft: parent: %w", err)
		}
		a.ParentAssetID, a.ParentHash, a.Version = &parent.ID, parent.ContentHash, parent.Version+1
	}

	s, plan, err := u.startUpload(ctx, a.ID, in)
	if err != nil {
		return nil, nil, fmt.Errorf("UploadUsecase.CreateDraft: %w", err)
	}
	if err := u.assets.CreateDraft(ctx, a, s); err != nil {
		u.abort(ctx, s)
		return nil, nil, fmt.Errorf("UploadUsecase.CreateDraft: %w", err)
	}
	return a, plan, nil
}

// startUpload opens the presigned multipart upload of asset id's bundle (not yet stored).
func (u *UploadUsecase) startUpload(ctx context.Context, id uuid.UUID, in CreateInput) (repository.UploadSession, *UploadPlan, error) {
	key := id.String() + "/bundle.zip"
	uploadID, err := u.store.StartMultipart(ctx, u.buckets.Staging, key)
	if err != nil {
		return repository.UploadSession{}, nil, err
	}
	s := repository.UploadSession{AssetID: id, S3UploadID: uploadID, ObjectKey: key, DeclaredSize: in.FileSize,
		DeclaredSHA256: in.SHA256, ExpiresAt: time.Now().Add(uploadURLTTL)}
	urls, err := u.store.PresignParts(ctx, u.buckets.Staging, key, uploadID, int((in.FileSize+PartSize-1)/PartSize), uploadURLTTL)
	if err != nil {
		u.abort(ctx, s)
		return repository.UploadSession{}, nil, err
	}
	plan := &UploadPlan{PartSize: PartSize, ExpiresAt: s.ExpiresAt.UTC()}
	for i, url := range urls {
		plan.Parts = append(plan.Parts, UploadPart{N: i + 1, URL: url})
	}
	return s, plan, nil
}

func (u *UploadUsecase) abort(ctx context.Context, s repository.UploadSession) {
	_ = u.store.AbortMultipart(ctx, u.buckets.Staging, s.ObjectKey, s.S3UploadID)
}

// CompleteUpload stitches the parts and queues verification (DRAFT →
// PENDING + asset.process). Size/checksum are checked by the worker against
// the stored object, not trusted from the client. Repeating the call after
// success returns the asset unchanged.
func (u *UploadUsecase) CompleteUpload(ctx context.Context, ownerID, id uuid.UUID, parts []storage.Part) (*entity.Asset, error) {
	a, err := ownedAsset(ctx, u.assets, ownerID, id)
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w", err)
	}
	s, err := u.assets.GetUploadSession(ctx, id)
	if errors.Is(err, repository.ErrNotFound) && a.Status == entity.StatusDraft {
		// A draft made without a file (ADR-060) has no upload until upload-session opens one.
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: no upload session: %w", ErrInvalidState)
	}
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w", err)
	}
	if a.Status != entity.StatusDraft {
		if s.CompletedAt != nil {
			return a, nil
		}
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w", ErrInvalidState)
	}
	if time.Now().After(s.ExpiresAt) {
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: upload session expired: %w", ErrInvalidState)
	}
	want := int((s.DeclaredSize + PartSize - 1) / PartSize)
	if len(parts) != want {
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %d of %d parts: %w", len(parts), want, ErrUploadIncomplete)
	}
	for i, p := range parts {
		if p.Number != i+1 || strings.TrimSpace(p.ETag) == "" {
			return nil, fmt.Errorf("UploadUsecase.CompleteUpload: parts must be 1..%d in order with etags: %w", want, ErrUploadIncomplete)
		}
	}

	if err := u.store.CompleteMultipart(ctx, u.buckets.Staging, s.ObjectKey, s.S3UploadID, parts); err != nil {
		if errors.Is(err, storage.ErrInvalidParts) {
			return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w: %w", ErrUploadIncomplete, err)
		}
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w", err)
	}
	if err := u.assets.SetStagingKey(ctx, id, s.ObjectKey); err != nil {
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w", err)
	}
	if err := u.assets.CompleteUploadSession(ctx, id); err != nil {
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w", err)
	}
	a, err = move(ctx, u.assets, id, entity.StatusPending, repository.Transition{
		Cause: "user", Events: []repository.OutboxEvent{jobEvent(TopicAssetProcess, id)},
	})
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.CompleteUpload: %w", err)
	}
	return a, nil
}

// Delete cancels an asset that is not (being) registered on-chain: soft
// delete (frees the content hash) and best-effort removal of its objects.
func (u *UploadUsecase) Delete(ctx context.Context, ownerID, id uuid.UUID) error {
	a, err := ownedAsset(ctx, u.assets, ownerID, id)
	if err != nil {
		return fmt.Errorf("UploadUsecase.Delete: %w", err)
	}
	if a.Status == entity.StatusRegistering || a.Status == entity.StatusRegistered {
		return fmt.Errorf("UploadUsecase.Delete: %s: %w", a.Status, ErrInvalidState)
	}
	if err := u.assets.SoftDelete(ctx, id, ownerID); err != nil {
		return fmt.Errorf("UploadUsecase.Delete: %w", err)
	}
	if a.Status == entity.StatusDraft {
		if s, err := u.assets.GetUploadSession(ctx, id); err == nil {
			logErr("abort multipart", u.store.AbortMultipart(ctx, u.buckets.Staging, s.ObjectKey, s.S3UploadID))
		}
	}
	if a.StagingKey != "" {
		logErr("delete staging", u.store.Delete(ctx, u.buckets.Staging, a.StagingKey))
	}
	if a.OriginalKey != "" {
		logErr("delete original", u.store.Delete(ctx, u.buckets.Originals, a.OriginalKey))
	}
	return nil
}

// jobEvent is an asset-worker job carried through the outbox.
func jobEvent(topic string, id uuid.UUID) repository.OutboxEvent {
	return repository.OutboxEvent{
		Exchange: repository.ExchangeAssetEvents, RoutingKey: topic,
		Payload: map[string]string{"event_id": uuid.NewString(), "asset_id": id.String()},
	}
}

func logErr(what string, err error) {
	if err != nil {
		log.Printf("%s: %v", what, err)
	}
}
