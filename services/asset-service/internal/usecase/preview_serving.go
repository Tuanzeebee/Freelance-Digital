package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	imaging "github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
)

// Preview resources a key opens (D-17 C-1).
const (
	previewResourcePages  = "pages"  // published, approved pages
	previewResourceReview = "review" // the owner's or a moderator's private review
	previewKeyTTL         = 15 * time.Minute
	previewDisclaimer     = "WATERMARK_NOT_DRM"
)

// Kinds of preview image.
const (
	PreviewPage      = "page"
	PreviewCandidate = "candidate"
)

var (
	// ErrPreviewChanged: the preview is not the one the seller reviewed (409).
	ErrPreviewChanged = errors.New("preview changed since it was reviewed")
	// ErrPreviewToken: the page key is missing, expired, revoked or not for this page (403).
	ErrPreviewToken = errors.New("preview key invalid")
)

// PreviewKeyStore is redisx.PreviewKeys.
type PreviewKeyStore interface {
	Issue(ctx context.Context, g redisx.PreviewGrant, ttl time.Duration) (string, error)
	Check(ctx context.Context, token string) (*redisx.PreviewGrant, error)
	RevokeAll(ctx context.Context, previewID uuid.UUID) error
}

// PreviewObjects reads stored page bytes (storage.MinIO).
type PreviewObjects interface {
	Open(ctx context.Context, bucket, key string) (storage.Object, error)
}

// WithServing adds what the read routes need: keys, objects and the media bucket.
func (u *PreviewUsecase) WithServing(keys PreviewKeyStore, objects PreviewObjects, mediaBucket string) *PreviewUsecase {
	u.keys, u.objects, u.media = keys, objects, mediaBucket
	return u
}

// PreviewList is GET /assets/:id/previews.
type PreviewList struct {
	Previews       []PreviewView `json:"previews"`
	DisclaimerCode string        `json:"disclaimer_code"`
}

// PreviewView is one preview as the caller may see it. Buyers get published pages and the public
// graph only; the owner and moderators also get the state, errors, candidates and review graph.
type PreviewView struct {
	ID          string            `json:"id"`
	Strategy    string            `json:"strategy"`
	Pages       []PreviewPageView `json:"pages"`
	Graph       json.RawMessage   `json:"graph,omitempty"`
	Labels      string            `json:"labels"`
	PreviewHash string            `json:"preview_hash,omitempty"`
	Watermark   bool              `json:"watermark"`
	PublishedAt *time.Time        `json:"published_at,omitempty"`

	Status        string                 `json:"status,omitempty"`
	ErrorCode     string                 `json:"error_code,omitempty"`
	Published     *bool                  `json:"published,omitempty"`
	OutputHash    string                 `json:"output_hash,omitempty"`
	ReviewGraph   json.RawMessage        `json:"review_graph,omitempty"`
	Candidates    []PreviewCandidateView `json:"candidates,omitempty"`
	Selection     []string               `json:"selection,omitempty"`
	Skipped       map[string]int         `json:"skipped,omitempty"`
	BundleVersion int                    `json:"bundle_version,omitempty"`
	SiteRoot      string                 `json:"site_root,omitempty"` // site, owner and moderators
}

// PreviewPageView is one page; Status only for the owner and moderators.
type PreviewPageView struct {
	N      int    `json:"n"`
	W      int    `json:"w"`
	H      int    `json:"h"`
	Status string `json:"status,omitempty"`
}

// PreviewCandidateView is one owner-only candidate thumbnail.
type PreviewCandidateView struct {
	K          int    `json:"k"`
	SourcePath string `json:"source_path"`
	W          int    `json:"w"`
	H          int    `json:"h"`
}

func terminal(p *entity.Preview) bool {
	return p.Status == entity.PreviewFailed || p.Status == entity.PreviewDisabled
}

// access loads the asset for the caller (listing rule; moderators see every asset) and says whether
// the caller reviews privately (owner or moderator).
func (u *PreviewUsecase) access(ctx context.Context, viewer *uuid.UUID, moderator bool, assetID uuid.UUID) (*entity.Asset, bool, error) {
	if !u.enabled {
		return nil, false, repository.ErrNotFound
	}
	if moderator {
		a, err := u.assets.GetByID(ctx, assetID)
		return a, true, err
	}
	a, err := canView(ctx, u.assets, viewer, assetID)
	if err != nil {
		return nil, false, err
	}
	return a, viewer != nil && *viewer == a.OwnerID, nil
}

// List shows the asset's previews to the caller.
func (u *PreviewUsecase) List(ctx context.Context, viewer *uuid.UUID, moderator bool, assetID uuid.UUID) (*PreviewList, error) {
	a, private, err := u.access(ctx, viewer, moderator, assetID)
	if err != nil {
		return nil, fmt.Errorf("PreviewUsecase.List: %w", err)
	}
	all, err := u.previews.ListByAsset(ctx, a.ID)
	if err != nil {
		return nil, fmt.Errorf("PreviewUsecase.List: %w", err)
	}
	out := &PreviewList{Previews: []PreviewView{}, DisclaimerCode: previewDisclaimer}
	for _, p := range all {
		if p.ContentHash != a.ContentHash || (p.Status == entity.PreviewFailed && p.ErrorCode == entity.PreviewErrDeleted) || u.hidden(p) {
			continue
		}
		public := p.Published && p.Status == entity.PreviewReady
		if !private && !public {
			continue
		}
		v := PreviewView{ID: p.ID.String(), Strategy: p.Strategy, Pages: []PreviewPageView{}, Labels: p.Labels, Watermark: p.Strategy != entity.PreviewWorkflow}
		if public {
			v.PreviewHash, v.PublishedAt, v.Graph = p.PreviewHash, p.PublishedAt, json.RawMessage(p.PublicGraph)
		}
		for _, g := range p.Pages {
			switch {
			case terminal(p):
			case g.Status == entity.PageApproved && (public || private):
				v.Pages = append(v.Pages, PreviewPageView{N: g.N, W: g.W, H: g.H})
			case private:
				v.Pages = append(v.Pages, PreviewPageView{N: g.N, W: g.W, H: g.H})
			}
		}
		if private {
			published := p.Published
			v.Status, v.ErrorCode, v.Published, v.OutputHash, v.Selection, v.Skipped, v.BundleVersion, v.SiteRoot =
				p.Status, p.ErrorCode, &published, p.OutputHash, p.Selection, p.Skipped, p.BundleVersion, p.SiteRoot
			for i := range v.Pages {
				v.Pages[i].Status = p.Pages[i].Status
			}
			if !terminal(p) {
				v.ReviewGraph = json.RawMessage(p.Graph)
				for _, c := range p.Candidates {
					v.Candidates = append(v.Candidates, PreviewCandidateView{K: c.K, SourcePath: c.SourcePath, W: c.W, H: c.H})
				}
			}
		}
		out.Previews = append(out.Previews, v)
	}
	return out, nil
}

// Session hands out a 15-minute key for the preview's images and logs the view (account or a
// random guest session, never an IP). Buyers get published pages; the owner and moderators a
// private review key.
func (u *PreviewUsecase) Session(ctx context.Context, viewer *uuid.UUID, moderator bool, assetID, previewID uuid.UUID) (string, time.Time, error) {
	const op = "PreviewUsecase.Session"
	a, private, err := u.access(ctx, viewer, moderator, assetID)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	p, err := u.previews.Get(ctx, previewID)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	if p.AssetID != a.ID || p.ContentHash != a.ContentHash || terminal(p) || u.hidden(p) {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	resource := previewResourceReview
	if !private {
		if !p.Published || p.Status != entity.PreviewReady {
			return "", time.Time{}, fmt.Errorf("%s: %w", op, repository.ErrNotFound)
		}
		resource = previewResourcePages
	}
	var guest *uuid.UUID
	who := ""
	if viewer == nil {
		g := uuid.New()
		guest = &g
	} else {
		who = viewer.String()
	}
	if err := u.previews.AddView(ctx, p.ID, viewer, guest); err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	tok, err := u.keys.Issue(ctx, redisx.PreviewGrant{AssetID: a.ID.String(), PreviewID: p.ID.String(), ContentHash: p.ContentHash,
		Attempt: p.Attempt, Resource: resource, Viewer: who, Moderator: moderator, Published: publication(p)}, previewKeyTTL)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	return tok, u.now().Add(previewKeyTTL), nil
}

// Page returns the JPEG of one page (thumb or lg) or one candidate (thumb). Every request checks
// the key and the live preview and asset again, as the viewer the key was issued to.
func (u *PreviewUsecase) Page(ctx context.Context, assetID, previewID uuid.UUID, kind string, n int, size, token string) ([]byte, error) {
	const op = "PreviewUsecase.Page"
	if !u.enabled {
		return nil, fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	if (size != "thumb" && size != "lg") || (kind == PreviewCandidate && size != "thumb") || (kind != PreviewPage && kind != PreviewCandidate) {
		return nil, fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	g, err := u.keys.Check(ctx, token)
	if errors.Is(err, redisx.ErrPreviewKey) {
		return nil, fmt.Errorf("%s: %w", op, ErrPreviewToken)
	}
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if g.AssetID != assetID.String() || g.PreviewID != previewID.String() {
		return nil, fmt.Errorf("%s: %w: other preview", op, ErrPreviewToken)
	}
	p, err := u.previews.Get(ctx, previewID)
	if err != nil || p.Attempt != g.Attempt || p.ContentHash != g.ContentHash || terminal(p) || u.hidden(p) {
		return nil, fmt.Errorf("%s: %w: preview changed", op, ErrPreviewToken)
	}
	var viewer *uuid.UUID
	if id, err := uuid.Parse(g.Viewer); err == nil {
		viewer = &id
	}
	a, private, err := u.access(ctx, viewer, g.Moderator, assetID)
	if err != nil || a.ContentHash != p.ContentHash {
		return nil, fmt.Errorf("%s: %w: no access", op, ErrPreviewToken)
	}
	name := ""
	switch {
	case g.Resource == previewResourcePages && kind == PreviewPage:
		if !p.Published || p.Status != entity.PreviewReady || g.Published != publication(p) || !pageIs(p, n, entity.PageApproved) {
			return nil, fmt.Errorf("%s: %w", op, ErrPreviewToken)
		}
		name = fmt.Sprintf("%02d-%s.jpg", n, size)
	case g.Resource == previewResourceReview && private && kind == PreviewPage:
		if !pageIs(p, n, entity.PageApproved) && !pageIs(p, n, entity.PagePending) {
			return nil, fmt.Errorf("%s: %w", op, ErrPreviewToken)
		}
		name = fmt.Sprintf("%02d-%s.jpg", n, size)
	case g.Resource == previewResourceReview && private && kind == PreviewCandidate:
		if p.Status != entity.PreviewSelecting || !slices.ContainsFunc(p.Candidates, func(c entity.PreviewCandidate) bool { return c.K == n }) {
			return nil, fmt.Errorf("%s: %w", op, ErrPreviewToken)
		}
		name = fmt.Sprintf("cand-%02d.jpg", n)
	default:
		return nil, fmt.Errorf("%s: %w", op, ErrPreviewToken)
	}
	obj, err := u.objects.Open(ctx, u.media, previewObject(p.ID, p.Attempt, name))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	defer obj.Close()
	data, err := io.ReadAll(io.LimitReader(obj, imaging.MaxBytes))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return data, nil
}

// publication names the current publication of a preview, 0 when it is not published.
func publication(p *entity.Preview) int64 {
	if !p.Published || p.PublishedAt == nil {
		return 0
	}
	return p.PublishedAt.UnixNano()
}

func pageIs(p *entity.Preview, n int, status string) bool {
	return slices.ContainsFunc(p.Pages, func(g entity.PreviewPage) bool { return g.N == n && g.Status == status })
}

// Publish makes a READY preview public after the seller's explicit confirmation (D-17 C-3, C-6):
// outputHash must be the one they reviewed. A workflow chooses names or generic labels; the
// published bytes and their preview_hash are stored, and the P1_RENDER receipt is queued.
func (u *PreviewUsecase) Publish(ctx context.Context, owner, assetID, previewID uuid.UUID, outputHash, labels string) (*entity.Preview, error) {
	const op = "PreviewUsecase.Publish"
	p, err := u.ownedPreview(ctx, owner, assetID, previewID)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if p.Status != entity.PreviewReady {
		return nil, fmt.Errorf("%s: %w: preview is %s", op, ErrInvalidState, p.Status)
	}
	if outputHash != p.OutputHash {
		return nil, fmt.Errorf("%s: %w", op, ErrPreviewChanged)
	}
	if labels == "" {
		labels = entity.LabelsNames
	}
	public, previewHash, err := publishPayload(p, labels)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	ok, err := u.previews.Publish(ctx, p.ID, p.Attempt, labels, public, previewHash, previewEvent(PreviewActionReceipt, p))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if !ok {
		return nil, fmt.Errorf("%s: %w", op, ErrPreviewChanged)
	}
	if err := u.killSite(ctx, p); err != nil { // publication moved: the owner's review labels stop too
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if p, err = u.previews.Get(ctx, p.ID); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return p, nil
}

// publishPayload is what a READY preview publishes with labels: the public graph (workflow) and
// the preview hash the P1_RENDER receipt binds. Shared by Publish and the worker's auto-publish.
func publishPayload(p *entity.Preview, labels string) (public []byte, previewHash string, err error) {
	switch {
	case p.Strategy == entity.PreviewWorkflow && (labels == entity.LabelsNames || labels == entity.LabelsGeneric):
		var g Graph
		if err := json.Unmarshal(p.Graph, &g); err != nil {
			return nil, "", err
		}
		if public, err = json.Marshal(g.WithLabels(labels)); err != nil {
			return nil, "", err
		}
		return public, previewHashGraph(public), nil
	case p.Strategy == entity.PreviewSite && labels == entity.LabelsNames:
		return nil, previewHashGraph(p.Graph), nil // the manifest the seller reviewed; never made public
	case (p.Strategy == entity.PreviewImages || p.Strategy == entity.PreviewPDF || p.Strategy == entity.PreviewOffice) && labels == entity.LabelsNames:
		var approved []entity.PreviewPage
		for _, g := range p.Pages {
			if g.Status == entity.PageApproved {
				approved = append(approved, g)
			}
		}
		return nil, previewHashPages(approved), nil
	default:
		return nil, "", fmt.Errorf("%w: labels %q", ErrSelectionInvalid, labels)
	}
}

// Unpublish hides the preview and revokes every key at once.
func (u *PreviewUsecase) Unpublish(ctx context.Context, owner, assetID, previewID uuid.UUID) (*entity.Preview, error) {
	const op = "PreviewUsecase.Unpublish"
	p, err := u.ownedPreview(ctx, owner, assetID, previewID)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if _, err := u.previews.Unpublish(ctx, p.ID); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if err := u.keys.RevokeAll(ctx, p.ID); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if err := u.killSite(ctx, p); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if p, err = u.previews.Get(ctx, p.ID); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return p, nil
}

// Delete is the owner removing a preview: FAILED: DELETED (objects go with the sweep), keys revoked.
func (u *PreviewUsecase) Delete(ctx context.Context, owner, assetID, previewID uuid.UUID) error {
	const op = "PreviewUsecase.Delete"
	p, err := u.ownedPreview(ctx, owner, assetID, previewID)
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if !terminal(p) {
		ok, err := u.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{p.Status}, Attempt: p.Attempt,
			To: entity.PreviewFailed, ErrorCode: entity.PreviewErrDeleted})
		if err != nil {
			return fmt.Errorf("%s: %w", op, err)
		}
		if !ok {
			return fmt.Errorf("%s: %w: preview changed", op, ErrInvalidState)
		}
	}
	if err := u.keys.RevokeAll(ctx, p.ID); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if err := u.killSite(ctx, p); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// Disable is a moderator's stop (D-17 C-5): reason 5–500 characters; who, when and why are
// recorded; keys are revoked at once.
func (u *PreviewUsecase) Disable(ctx context.Context, moderator, assetID, previewID uuid.UUID, reason string) error {
	const op = "PreviewUsecase.Disable"
	if !u.enabled {
		return fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	if n := utf8.RuneCountInString(reason); n < 5 || n > 500 {
		return &ValidationError{Field: "reason", Msg: "reason must be 5 to 500 characters"}
	}
	p, err := u.previews.Get(ctx, previewID)
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if p.AssetID != assetID {
		return fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	ok, err := u.previews.Disable(ctx, p.ID, moderator, reason)
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if !ok && p.Status != entity.PreviewDisabled {
		return fmt.Errorf("%s: %w: preview is %s", op, ErrInvalidState, p.Status)
	}
	if err := u.keys.RevokeAll(ctx, p.ID); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if err := u.killSite(ctx, p); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}
