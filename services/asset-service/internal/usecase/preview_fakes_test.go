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
	views  map[uuid.UUID]time.Time
	// viewRows records AddView calls in order (no IP column exists to record).
	viewRows []viewRow
	// siteViews records AddSiteView calls in order.
	siteViews []siteViewRow
}

type siteViewRow struct {
	preview uuid.UUID
	account *uuid.UUID
	outcome string
	at      time.Time
}

func (f *fakePreviewRepo) AddSiteView(_ context.Context, previewID, account uuid.UUID, outcome string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.siteViews = append(f.siteViews, siteViewRow{preview: previewID, account: &account, outcome: outcome, at: time.Now()})
	return nil
}

func (f *fakePreviewRepo) CountSiteSessions(_ context.Context, account uuid.UUID, since time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, r := range f.siteViews {
		if *r.account == account && r.outcome == "opened" && !r.at.Before(since) {
			n++
		}
	}
	return n, nil
}

type viewRow struct{ account, guest *uuid.UUID }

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
	if p.Status == entity.PreviewRendering && (m.To == entity.PreviewModerating || m.To == entity.PreviewReady) {
		now := time.Now().UTC()
		p.RenderedAt = &now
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
	if m.Source != nil {
		p.SourceSHA256, p.SourceSize = m.Source.SourceSHA256, m.Source.SourceSize
	}
	if m.RendererBuild != "" {
		p.RendererBuild = m.RendererBuild
	}
	if m.Intermediate != nil {
		p.IntermediateSHA256, p.IntermediateSize = m.Intermediate.SourceSHA256, m.Intermediate.SourceSize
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

func (f *fakePreviewRepo) DecidePage(_ context.Context, previewID uuid.UUID, attempt int, pageID uuid.UUID, status string,
	finish func([]entity.PreviewPage) repository.PreviewFinish) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[previewID]
	if !ok || p.Status != entity.PreviewModerating || p.Attempt != attempt {
		return false, nil
	}
	i := slices.IndexFunc(p.Pages, func(g entity.PreviewPage) bool { return g.ID == pageID && g.Status == entity.PagePending })
	if i < 0 {
		return false, nil
	}
	p.Pages[i].Status = status
	if slices.ContainsFunc(p.Pages, func(g entity.PreviewPage) bool { return g.Status == entity.PagePending }) {
		return true, nil
	}
	fin := finish(slices.Clone(p.Pages))
	p.Status, p.ErrorCode, p.OutputHash = fin.To, fin.ErrorCode, fin.OutputHash
	return true, nil
}

func (f *fakePreviewRepo) RequeuePages(_ context.Context, olderThan, now time.Time, limit int,
	msg func(repository.PendingPage) (repository.OutboxEvent, error)) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, p := range f.byID {
		if p.Status != entity.PreviewModerating {
			continue
		}
		for i := range p.Pages {
			if p.Pages[i].Status == entity.PagePending && p.Pages[i].RequestedAt.Before(olderThan) && n < limit {
				p.Pages[i].RequestedAt = now
				e, err := msg(repository.PendingPage{PreviewID: p.ID, Page: p.Pages[i]})
				if err != nil {
					return n, err
				}
				f.events = append(f.events, e)
				n++
			}
		}
	}
	return n, nil
}

func (f *fakePreviewRepo) Stale(_ context.Context, statuses []string, before time.Time, limit int) ([]*entity.Preview, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []*entity.Preview
	for _, p := range f.byID {
		if slices.Contains(statuses, p.Status) && p.UpdatedAt.Before(before) && len(out) < limit {
			out = append(out, clonePreview(p))
		}
	}
	return out, nil
}

func (f *fakePreviewRepo) Touch(_ context.Context, id uuid.UUID, status string, attempt int, events ...repository.OutboxEvent) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok || p.Status != status || p.Attempt != attempt {
		return false, nil
	}
	p.UpdatedAt = time.Now().UTC()
	f.events = append(f.events, events...)
	return true, nil
}

func (f *fakePreviewRepo) PurgeJobs(_ context.Context, limit int) ([]repository.PreviewPurge, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []repository.PreviewPurge
	for _, p := range f.byID {
		upto := p.Attempt - 1
		if p.Status == entity.PreviewFailed || p.Status == entity.PreviewDisabled {
			upto = p.Attempt
		}
		below := max(p.PurgedBelow, 1)
		if below <= upto && len(out) < limit {
			out = append(out, repository.PreviewPurge{ID: p.ID, From: below, To: upto, All: upto == p.Attempt})
		}
	}
	return out, nil
}

func (f *fakePreviewRepo) MarkPurged(_ context.Context, id uuid.UUID, below int) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if p, ok := f.byID[id]; ok {
		p.PurgedBelow = max(p.PurgedBelow, below)
	}
	return nil
}

func (f *fakePreviewRepo) DeleteViewsBefore(_ context.Context, t time.Time) (int64, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var n int64
	for id, at := range f.views {
		if at.Before(t) {
			delete(f.views, id)
			n++
		}
	}
	return n, nil
}

func (f *fakePreviewRepo) Publish(_ context.Context, id uuid.UUID, attempt int, labels string, publicGraph []byte, previewHash string,
	events ...repository.OutboxEvent) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok || p.Status != entity.PreviewReady || p.Attempt != attempt {
		return false, nil
	}
	now := time.Now().UTC()
	p.Published, p.PublishedAt, p.Labels, p.PublicGraph, p.PreviewHash = true, &now, labels, slices.Clone(publicGraph), previewHash
	p.Publication++
	p.AutoPublish = false
	f.events = append(f.events, events...)
	return true, nil
}

func (f *fakePreviewRepo) Unpublish(_ context.Context, id uuid.UUID) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok || !p.Published {
		return false, nil
	}
	p.Published = false
	p.Publication++
	return true, nil
}

func (f *fakePreviewRepo) Disable(_ context.Context, id, by uuid.UUID, reason string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok || p.Status == entity.PreviewFailed || p.Status == entity.PreviewDisabled {
		return false, nil
	}
	now := time.Now().UTC()
	p.Status, p.Published, p.DisabledBy, p.DisabledAt, p.DisabledReason = entity.PreviewDisabled, false, &by, &now, reason
	return true, nil
}

func (f *fakePreviewRepo) AddView(_ context.Context, _ uuid.UUID, account, guest *uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.viewRows = append(f.viewRows, viewRow{account: account, guest: guest})
	return nil
}
