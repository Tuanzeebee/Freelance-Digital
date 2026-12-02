package usecase

import (
	"context"
	"slices"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// fakePreviewRepo mirrors pgPreviewRepository's contract: partial uniqueness per (asset,
// strategy) among live previews, CAS on status + attempt, events kept with the write.
type fakePreviewRepo struct {
	mu     sync.Mutex
	byID   map[uuid.UUID]*entity.Preview
	events []repository.OutboxEvent
}

func newFakePreviewRepo() *fakePreviewRepo {
	return &fakePreviewRepo{byID: map[uuid.UUID]*entity.Preview{}}
}

func clonePreview(p *entity.Preview) *entity.Preview {
	cp := *p
	cp.Selection = slices.Clone(p.Selection)
	cp.Pages = slices.Clone(p.Pages)
	cp.Candidates = slices.Clone(p.Candidates)
	return &cp
}

func (f *fakePreviewRepo) Create(_ context.Context, p *entity.Preview, events ...repository.OutboxEvent) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, o := range f.byID {
		if o.AssetID == p.AssetID && o.Strategy == p.Strategy && o.Status != entity.PreviewFailed && o.Status != entity.PreviewDisabled {
			return repository.ErrPreviewExists
		}
	}
	now := time.Now().UTC()
	p.CreatedAt, p.UpdatedAt = now, now
	f.byID[p.ID] = clonePreview(p)
	f.events = append(f.events, events...)
	return nil
}

func (f *fakePreviewRepo) Get(_ context.Context, id uuid.UUID) (*entity.Preview, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return clonePreview(p), nil
}

func (f *fakePreviewRepo) ListByAsset(_ context.Context, assetID uuid.UUID) ([]*entity.Preview, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []*entity.Preview
	for _, p := range f.byID {
		if p.AssetID == assetID {
			out = append(out, clonePreview(p))
		}
	}
	slices.SortFunc(out, func(a, b *entity.Preview) int { return a.CreatedAt.Compare(b.CreatedAt) })
	return out, nil
}

func (f *fakePreviewRepo) CountCreatedSince(_ context.Context, owner uuid.UUID, since time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, p := range f.byID {
		if p.RequestedBy == owner && !p.CreatedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

func (f *fakePreviewRepo) Move(_ context.Context, m repository.PreviewMove) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[m.ID]
	if !ok || !slices.Contains(m.From, p.Status) || p.Attempt != m.Attempt {
		return false, nil
	}
	p.Status = m.To
	if m.NextAttempt {
		p.Attempt++
	}
	if m.Selection != nil {
		p.Selection = slices.Clone(m.Selection)
	}
	if m.To == entity.PreviewFailed {
		p.ErrorCode, p.ErrorDetail = m.ErrorCode, m.ErrorDetail
	}
	if m.To == entity.PreviewFailed || m.To == entity.PreviewDisabled {
		p.Published = false
	}
	if m.Skipped != nil {
		p.Skipped = m.Skipped
	}
	if m.Candidates != nil {
		p.Candidates = slices.Clone(*m.Candidates)
	}
	if m.Pages != nil {
		p.Pages = nil // Get returns the current attempt's pages only
		for _, g := range m.Pages {
			g.Attempt = p.Attempt
			p.Pages = append(p.Pages, g)
		}
	}
	if m.Graph != nil {
		p.Graph = slices.Clone(m.Graph)
	}
	if m.OutputHash != "" {
		p.OutputHash = m.OutputHash
	}
	p.UpdatedAt = time.Now().UTC()
	f.events = append(f.events, m.Events...)
	return true, nil
}

// previewEvents returns the actions queued on asset.preview, in order.
func (f *fakePreviewRepo) previewEvents() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []string
	for _, e := range f.events {
		if e.RoutingKey == TopicAssetPreview {
			out = append(out, e.Payload.(map[string]any)["action"].(string))
		}
	}
	return out
}
