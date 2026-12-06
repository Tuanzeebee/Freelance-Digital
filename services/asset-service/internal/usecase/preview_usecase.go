package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

// TopicAssetPreview carries preview work to asset-worker (queue asset-worker.preview). The
// payload names the action: scan, render, receipt or supersede.
const TopicAssetPreview = "asset.preview"

// Preview actions.
const (
	PreviewActionScan      = "scan"
	PreviewActionRender    = "render"
	PreviewActionReceipt   = "receipt"
	PreviewActionSupersede = "supersede"
)

const previewDailyQuota = 20

var (
	// ErrNotPreviewable: the asset is not sealed, or its bundle has nothing to preview (422).
	ErrNotPreviewable = errors.New("asset cannot be previewed")
	// ErrSelectionInvalid: the chosen files are not candidates, or not 1–12 of them (422).
	ErrSelectionInvalid = errors.New("invalid preview selection")
	// ErrPreviewExists: a live preview of that strategy exists (409).
	ErrPreviewExists = errors.New("a preview of this kind exists")
	// ErrPreviewQuota: the seller asked for 20 previews in the last 24 hours (429).
	ErrPreviewQuota = errors.New("preview quota reached")
)

// PreviewUsecase is the API side of previews (PE-1 Part C): options, requests and the seller's
// confirmations. Rendering, moderation and receipts run in asset-worker (PreviewJob).
type PreviewUsecase struct {
	assets   repository.AssetRepository
	previews repository.PreviewRepository
	enabled  bool
	pdf      bool // PREVIEW_PDF_ENABLED (Part D)
	office   bool // PREVIEW_OFFICE_ENABLED (PE-2); office previews also need pdf
	site     bool // PREVIEW_SITE_ENABLED (PE-2 Part B)
	now      func() time.Time

	keys    PreviewKeyStore // WithServing
	objects PreviewObjects
	media   string

	siteStore SiteStore // WithSiteSessions (PE-2 Part B)
	siteBkt   string
	siteKey   []byte
	siteURL   string
}

// NewPreviewUsecase constructs a PreviewUsecase; with enabled false every call is ErrNotFound.
func NewPreviewUsecase(assets repository.AssetRepository, previews repository.PreviewRepository, enabled bool) *PreviewUsecase {
	return &PreviewUsecase{assets: assets, previews: previews, enabled: enabled, now: time.Now}
}

// WithPDF turns PDF previews on or off (PREVIEW_PDF_ENABLED, D-18 D18-8). Off: no pdf option,
// create refused, and existing pdf previews are hidden from everyone, their keys refused.
func (u *PreviewUsecase) WithPDF(enabled bool) *PreviewUsecase {
	u.pdf = enabled
	return u
}

// WithOffice turns Office previews on or off (PREVIEW_OFFICE_ENABLED, PE-2). They also need PDF
// previews on (their pages are drawn by pdf-renderer). Off: like PDF previews off (D18-8).
func (u *PreviewUsecase) WithOffice(enabled bool) *PreviewUsecase {
	u.office = enabled
	return u
}

// WithSite turns interactive site previews on or off (PREVIEW_SITE_ENABLED, PE-2 Part B). Off: no
// site option, create refused, published sites hidden and no session handed out.
func (u *PreviewUsecase) WithSite(enabled bool) *PreviewUsecase {
	u.site = enabled
	return u
}

// off: a strategy whose flag is off (its option is not offered, its previews are hidden).
func (u *PreviewUsecase) off(strategy string) bool {
	switch strategy {
	case entity.PreviewPDF:
		return !u.pdf
	case entity.PreviewOffice:
		return !u.pdf || !u.office
	case entity.PreviewSite:
		return !u.site
	}
	return false
}

// hidden: a preview whose strategy is off is hidden from everyone and its keys are refused.
func (u *PreviewUsecase) hidden(p *entity.Preview) bool { return u.off(p.Strategy) }

func previewEvent(action string, p *entity.Preview) repository.OutboxEvent {
	return repository.OutboxEvent{Exchange: repository.ExchangeAssetEvents, RoutingKey: TopicAssetPreview, Payload: map[string]any{
		"event_id": uuid.NewString(), "preview_id": p.ID.String(), "asset_id": p.AssetID.String(), "action": action, "attempt": p.Attempt,
	}}
}

// previewable: sealed, live and past detection (spec §8: listing never needs a preview).
func previewable(a *entity.Asset) bool {
	return a.DeletedAt == nil && a.OriginalKey != "" && a.ContentHash != "" &&
		slices.Contains([]string{entity.StatusPassed, entity.StatusRegistering, entity.StatusRegistered}, a.Status)
}

func storedTree(a *entity.Asset) []PreviewEntry {
	var p Preview
	if len(a.Preview) == 0 || json.Unmarshal(a.Preview, &p) != nil {
		return nil
	}
	return p.Tree
}

func findOption(opts []PreviewOption, strategy string) PreviewOption {
	for _, o := range opts {
		if o.Strategy == strategy {
			return o
		}
	}
	return PreviewOption{}
}

// ownedPreviewable loads an asset the owner may preview and its options.
func (u *PreviewUsecase) ownedPreviewable(ctx context.Context, owner, assetID uuid.UUID) (*entity.Asset, []PreviewOption, error) {
	if !u.enabled {
		return nil, nil, repository.ErrNotFound
	}
	a, err := ownedAsset(ctx, u.assets, owner, assetID)
	if err != nil {
		return nil, nil, err
	}
	tree := storedTree(a)
	if !previewable(a) || len(tree) == 0 {
		return nil, nil, ErrNotPreviewable
	}
	opts := DetectOptions(tree)
	opts = slices.DeleteFunc(opts, func(o PreviewOption) bool { return u.off(o.Strategy) })
	return a, opts, nil
}

// Options lists what the owner's bundle can be previewed as, from the stored tree.
func (u *PreviewUsecase) Options(ctx context.Context, owner, assetID uuid.UUID) ([]PreviewOption, error) {
	_, opts, err := u.ownedPreviewable(ctx, owner, assetID)
	if err != nil {
		return nil, fmt.Errorf("PreviewUsecase.Options: %w", err)
	}
	return opts, nil
}

// Create records a preview request. Images start at SCANNING with nothing selected (D-17
// C-3); a workflow names its one JSON file and goes straight to the render queue. autoPublish is
// the seller's confirmation given before the build (upload form): the worker publishes at READY.
func (u *PreviewUsecase) Create(ctx context.Context, owner, assetID uuid.UUID, strategy, sourcePath string, autoPublish bool) (*entity.Preview, error) {
	const op = "PreviewUsecase.Create"
	a, opts, err := u.ownedPreviewable(ctx, owner, assetID)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	p := &entity.Preview{ID: uuid.New(), AssetID: a.ID, ContentHash: a.ContentHash, BundleVersion: max(a.Version, 1),
		Strategy: strategy, Labels: entity.LabelsNames, RequestedBy: owner, AutoPublish: autoPublish}
	action := PreviewActionScan
	switch strategy {
	case entity.PreviewImages:
		if findOption(opts, strategy).Count == 0 {
			return nil, fmt.Errorf("%s: %w: no image in the bundle", op, ErrNotPreviewable)
		}
		p.Status = entity.PreviewScanning
	case entity.PreviewWorkflow, entity.PreviewPDF, entity.PreviewOffice:
		if u.off(strategy) {
			return nil, fmt.Errorf("%s: %w: %s previews are off", op, ErrNotPreviewable, strategy)
		}
		name, ok := NormalizeEntry(sourcePath)
		if !ok || !slices.Contains(findOption(opts, strategy).SourcePaths, name) {
			return nil, fmt.Errorf("%s: %w: not a %s candidate", op, ErrSelectionInvalid, strategy)
		}
		p.Status, p.Selection, action = entity.PreviewQueued, []string{name}, PreviewActionRender
	default:
		return nil, fmt.Errorf("%s: %w: strategy %q", op, ErrNotPreviewable, strategy)
	}
	return u.store(ctx, op, p, action)
}

// CreateSite records an interactive site preview of one directory holding an index.html (PE-2
// Part B). consent must be the current opt-in version: the seller accepts that every file under
// the root reaches the viewer's browser as it is.
func (u *PreviewUsecase) CreateSite(ctx context.Context, owner, assetID uuid.UUID, root, consent string, autoPublish bool) (*entity.Preview, error) {
	const op = "PreviewUsecase.CreateSite"
	a, opts, err := u.ownedPreviewable(ctx, owner, assetID)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if u.off(entity.PreviewSite) {
		return nil, fmt.Errorf("%s: %w: site previews are off", op, ErrNotPreviewable)
	}
	if consent != site.ConsentVersion {
		return nil, &ValidationError{Field: "consent_version", Msg: "the seller must accept the current site preview terms (" + site.ConsentVersion + ")"}
	}
	if !slices.Contains(findOption(opts, entity.PreviewSite).SourcePaths, root) {
		return nil, fmt.Errorf("%s: %w: not a site root", op, ErrSelectionInvalid)
	}
	now := u.now().UTC()
	p := &entity.Preview{ID: uuid.New(), AssetID: a.ID, ContentHash: a.ContentHash, BundleVersion: max(a.Version, 1),
		Strategy: entity.PreviewSite, Status: entity.PreviewQueued, Labels: entity.LabelsNames, RequestedBy: owner,
		SiteRoot: root, ConsentVersion: consent, ConsentAt: &now, AutoPublish: autoPublish}
	return u.store(ctx, op, p, PreviewActionRender)
}

// store applies the owner's daily quota and records p with its first job.
func (u *PreviewUsecase) store(ctx context.Context, op string, p *entity.Preview, action string) (*entity.Preview, error) {
	n, err := u.previews.CountCreatedSince(ctx, p.RequestedBy, u.now().Add(-24*time.Hour))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if n >= previewDailyQuota {
		return nil, fmt.Errorf("%s: %w", op, ErrPreviewQuota)
	}
	err = u.previews.Create(ctx, p, previewEvent(action, p))
	if errors.Is(err, repository.ErrPreviewExists) {
		return nil, fmt.Errorf("%s: %w", op, ErrPreviewExists)
	}
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return p, nil
}

// ownedPreview loads a preview of an asset the caller owns.
func (u *PreviewUsecase) ownedPreview(ctx context.Context, owner, assetID, previewID uuid.UUID) (*entity.Preview, error) {
	if !u.enabled {
		return nil, repository.ErrNotFound
	}
	if _, err := ownedAsset(ctx, u.assets, owner, assetID); err != nil {
		return nil, err
	}
	p, err := u.previews.Get(ctx, previewID)
	if err != nil {
		return nil, err
	}
	if p.AssetID != assetID || u.hidden(p) {
		return nil, repository.ErrNotFound
	}
	return p, nil
}

// Select confirms 1–12 of the candidate images (D-17 C-3) and queues the render.
func (u *PreviewUsecase) Select(ctx context.Context, owner, assetID, previewID uuid.UUID, paths []string) (*entity.Preview, error) {
	const op = "PreviewUsecase.Select"
	p, err := u.ownedPreview(ctx, owner, assetID, previewID)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if p.Status != entity.PreviewSelecting {
		return nil, fmt.Errorf("%s: %w: preview is %s", op, ErrInvalidState, p.Status)
	}
	if len(paths) == 0 || len(paths) > entity.MaxPreviewImages {
		return nil, fmt.Errorf("%s: %w: %d files", op, ErrSelectionInvalid, len(paths))
	}
	seen := map[string]bool{}
	for _, path := range paths {
		isCandidate := slices.ContainsFunc(p.Candidates, func(c entity.PreviewCandidate) bool { return c.SourcePath == path })
		if !isCandidate || seen[path] {
			return nil, fmt.Errorf("%s: %w: %q", op, ErrSelectionInvalid, path)
		}
		seen[path] = true
	}
	ok, err := u.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewSelecting}, Attempt: p.Attempt,
		To: entity.PreviewQueued, Selection: slices.Clone(paths), Candidates: &[]entity.PreviewCandidate{}, Events: []repository.OutboxEvent{previewEvent(PreviewActionRender, p)}})
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if !ok {
		return nil, fmt.Errorf("%s: %w: preview changed", op, ErrInvalidState)
	}
	if p, err = u.previews.Get(ctx, p.ID); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return p, nil
}
