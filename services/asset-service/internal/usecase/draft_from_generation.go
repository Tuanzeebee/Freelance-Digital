package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// Draft-from-generation errors (ADR-060 §9.3).
var (
	ErrDraftsOff     = errors.New("drafts from AI generations are not configured")
	ErrOutputInvalid = errors.New("output is not an asset_draft_fill result")
)

// DraftResult is what the MCP tool shows: the draft and where to finish it on Prova Web.
type DraftResult struct {
	DraftID uuid.UUID `json:"draft_id"`
	Status  string    `json:"status"`
	URL     string    `json:"url"`
}

// DraftExistsError: this generation already made a draft (maybe deleted since).
type DraftExistsError struct{ Existing DraftResult }

func (e *DraftExistsError) Error() string { return "a draft already exists for this generation" }

// DraftURL opens the upload screen on the draft: the seller adds the .zip there.
func DraftURL(webBase string, id uuid.UUID) string {
	return webBase + "/?v=dashboard&role=freelancer&tab=asset-upload&draft=" + id.String()
}

type aiField[T any] struct {
	Value  *T     `json:"value"`
	Status string `json:"status"`
}

// get: found, or inferred where a guess is allowed (price and license are evidence-only).
func (f aiField[T]) get(evidence bool) (T, bool) {
	var zero T
	if f.Value == nil || !(f.Status == "found" || (!evidence && f.Status == "inferred")) {
		return zero, false
	}
	return *f.Value, true
}

// assetDraftOut is ai-service's asset_draft_fill JSON (app/assist/schema.py AssetDraftOut).
type assetDraftOut struct {
	Title       aiField[string]   `json:"title"`
	Description aiField[string]   `json:"description"`
	Category    aiField[string]   `json:"category"`
	AssetType   aiField[string]   `json:"asset_type"`
	Tags        aiField[[]string] `json:"tags"`
	License     aiField[string]   `json:"license"`
}

// draftFromOutput keeps only values the create rules accept; the upload screen asks for the rest.
// The suggested price is never stored: an asset is priced after REGISTERED (Module 03).
func (u *UploadUsecase) draftFromOutput(ctx context.Context, output string) (*entity.Asset, error) {
	var o assetDraftOut
	if err := json.Unmarshal([]byte(output), &o); err != nil || o.Title.Status == "" {
		return nil, ErrOutputInvalid
	}
	a := &entity.Asset{License: "personal", Tags: []string{}, Version: 1, SaleStatus: entity.SaleDraft}
	if v, ok := o.Title.get(false); ok {
		if t, err := checkTitle(v); err == nil {
			a.Title = t
		}
	}
	if v, ok := o.Description.get(false); ok {
		if d, err := checkDescription(v); err == nil {
			a.Description = d
		}
	}
	if v, ok := o.Category.get(false); ok && checkCategory(ctx, u.assets, v) == nil {
		a.Category = v
	}
	if v, ok := o.AssetType.get(false); ok && assetTypes[v] {
		a.AssetType = v
	}
	if v, ok := o.Tags.get(false); ok && normalizeTags(v) == nil {
		a.Tags = v
	}
	if v, ok := o.License.get(true); ok && checkLicense(v) == nil {
		a.License = v
	}
	return a, nil
}

func (u *UploadUsecase) existing(ctx context.Context, gen uuid.UUID) error {
	s, err := u.Drafts.BySourceGeneration(ctx, gen)
	if err != nil {
		return err
	}
	st := s.Status
	if s.Deleted {
		st = "deleted"
	}
	return &DraftExistsError{Existing: DraftResult{DraftID: s.ID, Status: st, URL: DraftURL(u.WebBaseURL, s.ID)}}
}

// CreateDraftFromGeneration makes the seller's asset DRAFT from an asset_draft_fill result billing
// signed, without a file and without an upload session (ADR-060 §9.3).
func (u *UploadUsecase) CreateDraftFromGeneration(ctx context.Context, owner uuid.UUID, wallet, receipt, output string) (*DraftResult, error) {
	if u.Drafts == nil || u.Receipts == nil {
		return nil, fmt.Errorf("UploadUsecase.CreateDraftFromGeneration: %w", ErrDraftsOff)
	}
	c, err := u.Receipts.Verify(receipt, output, owner, "asset_draft_fill")
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.CreateDraftFromGeneration: %w", err)
	}
	gen, err := uuid.Parse(c.ID)
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.CreateDraftFromGeneration: %w", goauth.ErrReceiptInvalid)
	}
	if !walletRe.MatchString(wallet) {
		return nil, ErrWalletRequired
	}
	a, err := u.draftFromOutput(ctx, output)
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.CreateDraftFromGeneration: %w", err)
	}
	a.OwnerID, a.SellerWallet = owner, strings.ToLower(wallet)
	err = u.Drafts.CreateFromGeneration(ctx, a, gen)
	if errors.Is(err, repository.ErrSourceGenerationUsed) {
		if e := u.existing(ctx, gen); e != nil {
			err = e
		}
	}
	if err != nil {
		return nil, fmt.Errorf("UploadUsecase.CreateDraftFromGeneration: %w", err)
	}
	return &DraftResult{DraftID: a.ID, Status: a.Status, URL: DraftURL(u.WebBaseURL, a.ID)}, nil
}

// OpenUploadSession gives the owner's DRAFT (made without a file) its upload, with the metadata
// the seller confirmed on the upload screen, checked by the same rules as POST /assets. A retry
// replaces an unfinished session. The state machine is unchanged: DRAFT → PENDING still happens
// only on upload-complete.
func (u *UploadUsecase) OpenUploadSession(ctx context.Context, id uuid.UUID, in CreateInput) (*entity.Asset, *UploadPlan, error) {
	if u.Drafts == nil {
		return nil, nil, fmt.Errorf("UploadUsecase.OpenUploadSession: %w", ErrDraftsOff)
	}
	if !walletRe.MatchString(in.Wallet) {
		return nil, nil, ErrWalletRequired
	}
	if err := u.validate(ctx, &in); err != nil {
		return nil, nil, fmt.Errorf("UploadUsecase.OpenUploadSession: %w", err)
	}
	s, plan, err := u.startUpload(ctx, id, in)
	if err != nil {
		return nil, nil, fmt.Errorf("UploadUsecase.OpenUploadSession: %w", err)
	}
	old, err := u.Drafts.OpenUploadSession(ctx, in.OwnerID, repository.DraftMeta{Title: in.Title, Description: in.Description,
		Category: in.Category, AssetType: in.AssetType, License: in.License, Tags: in.Tags, Wallet: strings.ToLower(in.Wallet)}, s)
	if err != nil {
		u.abort(ctx, s)
		if errors.Is(err, repository.ErrStaleState) {
			err = ErrInvalidState
		}
		return nil, nil, fmt.Errorf("UploadUsecase.OpenUploadSession: %w", err)
	}
	if old != nil {
		u.abort(ctx, *old)
	}
	a, err := u.assets.GetByID(ctx, id)
	if err != nil {
		return nil, nil, fmt.Errorf("UploadUsecase.OpenUploadSession: %w", err)
	}
	return a, plan, nil
}
