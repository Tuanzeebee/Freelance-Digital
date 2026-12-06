package repository

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func newPreview(a *entity.Asset, strategy string) *entity.Preview {
	return &entity.Preview{ID: uuid.New(), AssetID: a.ID, ContentHash: a.ContentHash, BundleVersion: 1, Strategy: strategy,
		Status: entity.PreviewScanning, Labels: entity.LabelsNames, RequestedBy: a.OwnerID}
}

func TestPreviewRepo_CreateGet_RoundTripAndOutbox(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewWorkflow)
	p.Status, p.Selection = entity.PreviewQueued, []string{"flow.json"}
	key := uuid.NewString()
	if err := pr.Create(context.Background(), p, OutboxEvent{Exchange: ExchangeAssetEvents, RoutingKey: "asset.preview", Payload: map[string]string{"k": key}}); err != nil {
		t.Fatal(err)
	}
	got, err := pr.Get(context.Background(), p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != entity.PreviewQueued || got.ContentHash != a.ContentHash || !slices.Equal(got.Selection, []string{"flow.json"}) ||
		got.Labels != entity.LabelsNames || got.RequestedBy != a.OwnerID || got.CreatedAt.IsZero() {
		t.Fatalf("%+v", got)
	}
	if pendingOutbox(t, pool, key) != 1 {
		t.Fatal("event not written with the preview")
	}
	list, err := pr.ListByAsset(context.Background(), a.ID)
	if err != nil || len(list) != 1 || list[0].ID != p.ID {
		t.Fatalf("list %v %v", list, err)
	}
	if n, err := pr.CountCreatedSince(context.Background(), a.OwnerID, time.Now().Add(-time.Hour)); err != nil || n != 1 {
		t.Fatalf("count %d %v", n, err)
	}
	if _, err := pr.Get(context.Background(), uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing: %v", err)
	}
}

func TestPreviewRepo_PartialUnique_AfterFailedAllowed(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	first := newPreview(a, entity.PreviewImages)
	if err := pr.Create(context.Background(), first); err != nil {
		t.Fatal(err)
	}
	if err := pr.Create(context.Background(), newPreview(a, entity.PreviewImages)); !errors.Is(err, ErrPreviewExists) {
		t.Fatalf("second live preview: %v", err)
	}
	ok, err := pr.Move(context.Background(), PreviewMove{ID: first.ID, From: []string{entity.PreviewScanning}, To: entity.PreviewFailed,
		ErrorCode: entity.PreviewErrInternal, ErrorDetail: "x"})
	if err != nil || !ok {
		t.Fatalf("fail: %v %v", ok, err)
	}
	if err := pr.Create(context.Background(), newPreview(a, entity.PreviewImages)); err != nil {
		t.Fatalf("after FAILED: %v", err)
	}
	got, _ := pr.Get(context.Background(), first.ID)
	if got.ErrorCode != entity.PreviewErrInternal || got.ErrorDetail != "x" {
		t.Fatalf("%+v", got)
	}
}

func TestPreviewRepo_CAS_OneWinner(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	wins := make(chan bool, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewScanning}, Attempt: 0,
				To: entity.PreviewScanning, NextAttempt: true})
			if err != nil {
				t.Error(err)
			}
			wins <- ok
		}()
	}
	wg.Wait()
	close(wins)
	n := 0
	for ok := range wins {
		if ok {
			n++
		}
	}
	got, _ := pr.Get(context.Background(), p.ID)
	if n != 1 || got.Attempt != 1 {
		t.Fatalf("%d winners, attempt %d", n, got.Attempt)
	}
}

func TestPreviewRepo_WrongAttempt_NoWrite(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	p.Status, p.Attempt = entity.PreviewSelecting, 2
	key := uuid.NewString()
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewSelecting}, Attempt: 1, To: entity.PreviewQueued,
		Selection: []string{"a.png"}, Events: []OutboxEvent{{Exchange: ExchangeAssetEvents, RoutingKey: "asset.preview", Payload: map[string]string{"k": key}}}})
	if err != nil || ok {
		t.Fatalf("stale attempt moved: %v %v", ok, err)
	}
	got, _ := pr.Get(context.Background(), p.ID)
	if got.Status != entity.PreviewSelecting || len(got.Selection) != 0 || pendingOutbox(t, pool, key) != 0 {
		t.Fatalf("stale write leaked: %+v", got)
	}
	if _, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewSelecting}, Attempt: 2, To: entity.PreviewRendering}); err == nil {
		t.Fatal("a move the state table refuses was accepted")
	}
}

func TestPreviewRepo_TerminalRowsNeverChange(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	now := time.Now().UTC()
	p.Status, p.DisabledAt, p.DisabledBy, p.DisabledReason = entity.PreviewDisabled, &now, &a.OwnerID, "test reason"
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE asset_previews SET status = 'READY' WHERE id = $1`, p.ID); err == nil {
		t.Fatal("a DISABLED preview was revived by SQL")
	}
}

func TestPreviewRepo_MoveWithChildren_StoredUnderNewAttempt(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	cands := []entity.PreviewCandidate{{K: 0, SourcePath: "a.png", W: 10, H: 5}, {K: 1, SourcePath: "b.png", W: 3, H: 4}}
	ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewScanning}, To: entity.PreviewSelecting,
		NextAttempt: true, Candidates: &cands, Skipped: map[string]int{"not_image": 2}})
	if err != nil || !ok {
		t.Fatalf("%v %v", ok, err)
	}
	got, _ := pr.Get(context.Background(), p.ID)
	if got.Attempt != 1 || len(got.Candidates) != 2 || got.Candidates[1].SourcePath != "b.png" || got.Skipped["not_image"] != 2 {
		t.Fatalf("%+v", got)
	}
	ok, _ = pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewSelecting}, Attempt: 1, To: entity.PreviewQueued, Selection: []string{"a.png"}})
	ok2, _ := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewQueued}, Attempt: 1, To: entity.PreviewRendering, NextAttempt: true})
	h := strings.Repeat("ab", 32)
	page := entity.PreviewPage{ID: uuid.New(), N: 1, SourcePath: "a.png", SourceSize: 9, SourceSHA256: h, W: 10, H: 5,
		Status: entity.PagePending, RequestedAt: time.Now().UTC(), ThumbSHA256: h, LgSHA256: h}
	ok3, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: 2, To: entity.PreviewModerating, Pages: []entity.PreviewPage{page}})
	if !ok || !ok2 || !ok3 || err != nil {
		t.Fatalf("%v %v %v %v", ok, ok2, ok3, err)
	}
	got, _ = pr.Get(context.Background(), p.ID)
	if got.Status != entity.PreviewModerating || len(got.Pages) != 1 || got.Pages[0].Attempt != 2 || got.Pages[0].ThumbSHA256 != h {
		t.Fatalf("%+v", got)
	}
	// A later attempt hides the pages of the earlier one.
	if ok, _ := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewModerating}, Attempt: 2, To: entity.PreviewReady}); !ok {
		t.Fatal("ready")
	}
	graph := []byte(`{"nodes":[],"edges":[]}`)
	w := newPreview(a, entity.PreviewWorkflow)
	w.Status = entity.PreviewRendering
	_ = pr.Create(context.Background(), w)
	if ok, err := pr.Move(context.Background(), PreviewMove{ID: w.ID, From: []string{entity.PreviewRendering}, To: entity.PreviewReady, Graph: graph, OutputHash: h}); !ok || err != nil {
		t.Fatalf("%v %v", ok, err)
	}
	gw, _ := pr.Get(context.Background(), w.ID)
	if string(gw.Graph) != string(graph) || gw.OutputHash != h {
		t.Fatalf("%+v", gw)
	}
}

// moderatingPreview stores a MODERATING preview at attempt 1 with n pending pages.
func moderatingPreview(t *testing.T, pr PreviewRepository, a *entity.Asset, n int, asked time.Time) (*entity.Preview, []entity.PreviewPage) {
	t.Helper()
	p := newPreview(a, entity.PreviewImages)
	p.Status = entity.PreviewQueued
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	if ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewQueued}, To: entity.PreviewRendering, NextAttempt: true}); !ok || err != nil {
		t.Fatalf("claim %v %v", ok, err)
	}
	h := strings.Repeat("cd", 32)
	var pages []entity.PreviewPage
	for i := 1; i <= n; i++ {
		pages = append(pages, entity.PreviewPage{ID: uuid.New(), N: i, SourcePath: fmt.Sprintf("%d.png", i), SourceSize: 1, SourceSHA256: h,
			W: 1, H: 1, Status: entity.PagePending, RequestedAt: asked, ThumbSHA256: h, LgSHA256: h})
	}
	if ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: 1, To: entity.PreviewModerating, Pages: pages}); !ok || err != nil {
		t.Fatalf("render %v %v", ok, err)
	}
	return p, pages
}

func TestPreviewRepo_DecidePage_ConcurrentLastVerdicts_FinishOnce(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p, pages := moderatingPreview(t, pr, a, 8, time.Now())
	var mu sync.Mutex
	finishes := 0
	var wg sync.WaitGroup
	for _, g := range pages {
		wg.Add(1)
		go func(g entity.PreviewPage) {
			defer wg.Done()
			_, err := pr.DecidePage(context.Background(), p.ID, 1, g.ID, entity.PageApproved, func(all []entity.PreviewPage) PreviewFinish {
				mu.Lock()
				finishes++
				mu.Unlock()
				return PreviewFinish{To: entity.PreviewReady, OutputHash: strings.Repeat("ef", 32)}
			})
			if err != nil {
				t.Error(err)
			}
		}(g)
	}
	wg.Wait()
	got, _ := pr.Get(context.Background(), p.ID)
	if finishes != 1 || got.Status != entity.PreviewReady || got.OutputHash != strings.Repeat("ef", 32) {
		t.Fatalf("finishes %d, %+v", finishes, got)
	}
	// Late or wrong-attempt verdicts change nothing.
	if ok, _ := pr.DecidePage(context.Background(), p.ID, 1, pages[0].ID, entity.PageRejected, nil); ok {
		t.Fatal("a decided page changed again")
	}
}

func TestPreviewRepo_RequeuePages_StampsAndQueuesOnce(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p, _ := moderatingPreview(t, pr, a, 2, time.Now().Add(-time.Hour))
	key := uuid.NewString()
	msg := func(pp PendingPage) (OutboxEvent, error) {
		return OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "image.moderate", Payload: map[string]string{"k": key, "page": pp.Page.ID.String()}}, nil
	}
	now := time.Now()
	n, err := pr.RequeuePages(context.Background(), now.Add(-time.Minute), now, 100, msg)
	if err != nil || n < 2 || pendingOutbox(t, pool, key) < 2 {
		t.Fatalf("n %d, outbox %d, %v", n, pendingOutbox(t, pool, key), err)
	}
	before := pendingOutbox(t, pool, key)
	if _, err := pr.RequeuePages(context.Background(), now.Add(-time.Minute), now, 100, msg); err != nil || pendingOutbox(t, pool, key) != before {
		t.Fatalf("asked again right away: %v", err)
	}
	_ = p
}

func TestPreviewRepo_StaleTouchPurgeViews(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE asset_previews SET updated_at = NOW() - interval '1 hour', attempt = 3 WHERE id = $1`, p.ID); err != nil {
		t.Fatal(err)
	}
	stale, err := pr.Stale(context.Background(), []string{entity.PreviewScanning}, time.Now().Add(-time.Minute), 1000)
	if err != nil || !slices.ContainsFunc(stale, func(s *entity.Preview) bool { return s.ID == p.ID }) {
		t.Fatalf("stale %v %v", stale, err)
	}
	if ok, _ := pr.Touch(context.Background(), p.ID, entity.PreviewScanning, 2); ok {
		t.Fatal("touched with a wrong attempt")
	}
	if ok, err := pr.Touch(context.Background(), p.ID, entity.PreviewScanning, 3); !ok || err != nil {
		t.Fatalf("touch %v %v", ok, err)
	}
	stale, _ = pr.Stale(context.Background(), []string{entity.PreviewScanning}, time.Now().Add(-time.Minute), 1000)
	if slices.ContainsFunc(stale, func(s *entity.Preview) bool { return s.ID == p.ID }) {
		t.Fatal("still stale after touch")
	}
	// Live at attempt 3: attempts 1..2 can go. Deleted asset: all 3.
	jobs, _ := pr.PurgeJobs(context.Background(), 1000)
	if j := findPurge(jobs, p.ID); j == nil || j.From != 1 || j.To != 2 {
		t.Fatalf("live purge %+v", j)
	}
	_ = pr.MarkPurged(context.Background(), p.ID, 3)
	jobs, _ = pr.PurgeJobs(context.Background(), 1000)
	if findPurge(jobs, p.ID) != nil {
		t.Fatal("purged attempts listed again")
	}
	if _, err := pool.Exec(context.Background(), `UPDATE assets SET deleted_at = NOW() WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	jobs, _ = pr.PurgeJobs(context.Background(), 1000)
	if j := findPurge(jobs, p.ID); j == nil || j.From != 3 || j.To != 3 {
		t.Fatalf("deleted asset purge %+v", j)
	}
	old, fresh := uuid.New(), uuid.New()
	if _, err := pool.Exec(context.Background(), `INSERT INTO preview_views (id, preview_id, account_id, viewed_at) VALUES
	    ($1, $3, $4, NOW() - interval '91 days'), ($2, $3, NULL, NOW() - interval '89 days')`, old, fresh, p.ID, uuid.New()); err == nil {
		t.Fatal("a view row without account or guest session was accepted")
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO preview_views (id, preview_id, account_id, viewed_at) VALUES ($1, $2, $3, NOW() - interval '91 days')`, old, p.ID, uuid.New()); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO preview_views (id, preview_id, guest_session, viewed_at) VALUES ($1, $2, $3, NOW() - interval '89 days')`, fresh, p.ID, uuid.New()); err != nil {
		t.Fatal(err)
	}
	if n, err := pr.DeleteViewsBefore(context.Background(), time.Now().Add(-90*24*time.Hour)); err != nil || n < 1 {
		t.Fatalf("deleted %d %v", n, err)
	}
	var left int
	_ = pool.QueryRow(context.Background(), `SELECT count(*) FROM preview_views WHERE id = ANY($1)`, []uuid.UUID{old, fresh}).Scan(&left)
	if left != 1 {
		t.Fatalf("%d of the two views left", left)
	}
}

func findPurge(jobs []PreviewPurge, id uuid.UUID) *PreviewPurge {
	for i := range jobs {
		if jobs[i].ID == id {
			return &jobs[i]
		}
	}
	return nil
}

func TestPreviewRepo_PublishUnpublishDisableAddView(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	p := newPreview(a, entity.PreviewWorkflow)
	if err := pr.Create(ctx, p); err != nil {
		t.Fatal(err)
	}
	key := uuid.NewString()
	ev := OutboxEvent{Exchange: ExchangeAssetEvents, RoutingKey: "asset.preview", Payload: map[string]string{"k": key}}
	if ok, err := pr.Publish(ctx, p.ID, 1, entity.LabelsNames, []byte(`{"nodes":[]}`), "h", ev); ok || err != nil {
		t.Fatalf("published while SCANNING: %v %v", ok, err)
	}
	if _, err := pool.Exec(ctx, `UPDATE asset_previews SET status = 'READY', attempt = 2 WHERE id = $1`, p.ID); err != nil {
		t.Fatal(err)
	}
	if ok, _ := pr.Publish(ctx, p.ID, 1, entity.LabelsNames, nil, "h", ev); ok {
		t.Fatal("published with a stale attempt")
	}
	if pendingOutbox(t, pool, key) != 0 {
		t.Fatal("event written without a publish")
	}
	if ok, err := pr.Publish(ctx, p.ID, 2, entity.LabelsGeneric, []byte(`{"nodes":[]}`), strings.Repeat("b", 64), ev); !ok || err != nil {
		t.Fatalf("publish %v %v", ok, err)
	}
	got, _ := pr.Get(ctx, p.ID)
	if !got.Published || got.PublishedAt == nil || got.Labels != entity.LabelsGeneric || got.PreviewHash != strings.Repeat("b", 64) || pendingOutbox(t, pool, key) != 1 {
		t.Fatalf("after publish %+v", got)
	}
	if ok, _ := pr.Unpublish(ctx, p.ID); !ok {
		t.Fatal("unpublish")
	}
	if ok, _ := pr.Unpublish(ctx, p.ID); ok {
		t.Fatal("unpublished twice")
	}
	mod := uuid.New()
	if ok, err := pr.Disable(ctx, p.ID, mod, "copyright claim"); !ok || err != nil {
		t.Fatalf("disable %v %v", ok, err)
	}
	got, _ = pr.Get(ctx, p.ID)
	if got.Status != entity.PreviewDisabled || got.Published || got.DisabledBy == nil || *got.DisabledBy != mod ||
		got.DisabledAt == nil || got.DisabledReason != "copyright claim" {
		t.Fatalf("after disable %+v", got)
	}
	if ok, _ := pr.Disable(ctx, p.ID, mod, "again"); ok {
		t.Fatal("disabled twice")
	}
	guest := uuid.New()
	if err := pr.AddView(ctx, p.ID, nil, &guest); err != nil {
		t.Fatal(err)
	}
	if err := pr.AddView(ctx, p.ID, nil, nil); err == nil {
		t.Fatal("a view with neither account nor guest session was stored")
	}
	var n int
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM preview_views WHERE preview_id = $1 AND guest_session = $2 AND account_id IS NULL`, p.ID, guest).Scan(&n)
	if n != 1 {
		t.Fatalf("guest views = %d", n)
	}
}

// Part D (0020): a pdf preview stores the PDF as its source and the renderer build that made
// its pages, for the P1_RENDER receipt.
func TestPreviewRepo_PDFStrategy_RendererBuild(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewPDF)
	p.Status, p.Selection = entity.PreviewQueued, []string{"docs/guide.pdf"}
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	if ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewQueued}, Attempt: 0, To: entity.PreviewRendering, NextAttempt: true}); !ok || err != nil {
		t.Fatalf("claim %v %v", ok, err)
	}
	page := entity.PreviewPage{ID: uuid.New(), N: 1, SourcePath: "docs/guide.pdf", SourceSize: 900, SourceSHA256: strings.Repeat("ab", 32),
		W: 1600, H: 2263, Status: entity.PagePending, RequestedAt: time.Now(), ThumbSHA256: strings.Repeat("cd", 32), LgSHA256: strings.Repeat("ef", 32)}
	ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: 1, To: entity.PreviewModerating,
		Pages: []entity.PreviewPage{page}, Source: &entity.PreviewPage{SourceSize: 900, SourceSHA256: strings.Repeat("ab", 32)}, RendererBuild: "go-pdfium v1.21.5"})
	if !ok || err != nil {
		t.Fatalf("move %v %v", ok, err)
	}
	got, err := pr.Get(context.Background(), p.ID)
	if err != nil || got.Strategy != entity.PreviewPDF || got.RendererBuild != "go-pdfium v1.21.5" || got.SourceSize != 900 || len(got.Pages) != 1 {
		t.Fatalf("%+v %v", got, err)
	}
	// a later move without a build keeps the one recorded
	if _, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewModerating}, Attempt: 1, To: entity.PreviewReady, OutputHash: strings.Repeat("12", 32)}); err != nil {
		t.Fatal(err)
	}
	if got, _ := pr.Get(context.Background(), p.ID); got.RendererBuild != "go-pdfium v1.21.5" {
		t.Fatalf("build lost: %q", got.RendererBuild)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE asset_previews SET strategy = 'video' WHERE id = $1`, p.ID); err == nil {
		t.Fatal("strategy check accepts anything")
	}
}

// PE-2 (0021): an office preview stores the office file as its source and the intermediate PDF
// that pdf-renderer drew its pages from, for the P1_RENDER receipt.
func TestPreviewRepo_OfficeStrategy_IntermediateStored(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewOffice)
	p.Status, p.Selection = entity.PreviewQueued, []string{"slides/deck.pptx"}
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	if ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewQueued}, Attempt: 0, To: entity.PreviewRendering, NextAttempt: true}); !ok || err != nil {
		t.Fatalf("claim %v %v", ok, err)
	}
	ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: 1, To: entity.PreviewModerating,
		Source:       &entity.PreviewPage{SourceSize: 4000, SourceSHA256: strings.Repeat("ab", 32)},
		Intermediate: &entity.PreviewPage{SourceSize: 900, SourceSHA256: strings.Repeat("cd", 32)}, RendererBuild: "LibreOffice 26.8.3.1; go-pdfium v1.21.5"})
	if !ok || err != nil {
		t.Fatalf("move %v %v", ok, err)
	}
	got, err := pr.Get(context.Background(), p.ID)
	if err != nil || got.Strategy != entity.PreviewOffice || got.IntermediateSHA256 != strings.Repeat("cd", 32) || got.IntermediateSize != 900 || got.SourceSize != 4000 {
		t.Fatalf("%+v %v", got, err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE asset_previews SET intermediate_sha256 = 'not-hex' WHERE id = $1`, p.ID); err == nil {
		t.Fatal("intermediate_sha256 accepts anything")
	}
	// another preview without an intermediate reads back empty
	q := newPreview(a, entity.PreviewImages)
	if err := pr.Create(context.Background(), q); err != nil {
		t.Fatal(err)
	}
	if got, _ := pr.Get(context.Background(), q.ID); got.IntermediateSHA256 != "" || got.IntermediateSize != 0 {
		t.Fatalf("images preview has an intermediate: %+v", got)
	}
}

// PE-2 Part B (0022): a site preview stores its root and the seller's consent; every publish and
// unpublish moves `publication`, which session labels carry, so old labels stop.
func TestPreviewRepo_SiteStrategy_ConsentAndPublication(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	p := newPreview(a, entity.PreviewSite)
	at := time.Now().UTC().Truncate(time.Second)
	p.Status, p.SiteRoot, p.ConsentVersion, p.ConsentAt = entity.PreviewQueued, "dist/", "site-v1", &at
	if err := pr.Create(ctx, p); err != nil {
		t.Fatal(err)
	}
	got, err := pr.Get(ctx, p.ID)
	if err != nil || got.SiteRoot != "dist/" || got.ConsentVersion != "site-v1" || got.ConsentAt == nil || !got.ConsentAt.Equal(at) || got.Publication != 0 {
		t.Fatalf("%+v %v", got, err)
	}
	if _, err := pool.Exec(ctx, `UPDATE asset_previews SET status = 'READY', attempt = 1, output_hash = $2 WHERE id = $1`, p.ID, strings.Repeat("a", 64)); err != nil {
		t.Fatal(err)
	}
	if ok, err := pr.Publish(ctx, p.ID, 1, entity.LabelsNames, nil, strings.Repeat("a", 64)); !ok || err != nil {
		t.Fatalf("publish %v %v", ok, err)
	}
	if got, _ := pr.Get(ctx, p.ID); got.Publication != 1 {
		t.Fatalf("publication after publish = %d", got.Publication)
	}
	if ok, _ := pr.Unpublish(ctx, p.ID); !ok {
		t.Fatal("unpublish")
	}
	if got, _ := pr.Get(ctx, p.ID); got.Publication != 2 {
		t.Fatalf("publication after unpublish = %d", got.Publication)
	}
	// a site row without consent or root is refused by the schema
	q := newPreview(a, entity.PreviewSite)
	q.Status = entity.PreviewQueued
	if err := pr.Create(ctx, q); err == nil {
		t.Fatal("site preview without consent stored")
	}
	if _, err := pool.Exec(ctx, `INSERT INTO preview_views (id, preview_id, guest_session, outcome) VALUES ($1,$2,$3,'nope')`, uuid.New(), p.ID, uuid.New()); err == nil {
		t.Fatal("preview_views.outcome accepts anything")
	}
	var outcome string
	g := uuid.New()
	if err := pr.AddView(ctx, p.ID, nil, &g); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT outcome FROM preview_views WHERE guest_session = $1`, g).Scan(&outcome); err != nil || outcome != "opened" {
		t.Fatalf("outcome %q %v", outcome, err)
	}
	// the daily quota counts opened site sessions of one account, not refusals or other strategies
	viewer := uuid.New()
	for _, o := range []string{"opened", "opened", "refused_quota", "refused_flag"} {
		if err := pr.AddSiteView(ctx, p.ID, viewer, o); err != nil {
			t.Fatal(err)
		}
	}
	img := newPreview(a, entity.PreviewImages)
	if err := pr.Create(ctx, img); err != nil {
		t.Fatal(err)
	}
	_ = pr.AddView(ctx, img.ID, &viewer, nil)
	if n, err := pr.CountSiteSessions(ctx, viewer, time.Now().Add(-time.Hour)); err != nil || n != 2 {
		t.Fatalf("site sessions %d %v", n, err)
	}
	if n, _ := pr.CountSiteSessions(ctx, viewer, time.Now().Add(time.Hour)); n != 0 {
		t.Fatalf("since the future %d", n)
	}
	if err := pr.AddSiteView(ctx, p.ID, viewer, "bogus"); err == nil {
		t.Fatal("unknown outcome stored")
	}
}

func TestPreviewRepo_AutoPublish_StoredAndSpentByPublish(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	p := newPreview(a, entity.PreviewWorkflow)
	p.AutoPublish = true
	if err := pr.Create(ctx, p); err != nil {
		t.Fatal(err)
	}
	if got, err := pr.Get(ctx, p.ID); err != nil || !got.AutoPublish {
		t.Fatalf("not stored: %+v %v", got, err)
	}
	if _, err := pool.Exec(ctx, `UPDATE asset_previews SET status = 'READY', attempt = 1 WHERE id = $1`, p.ID); err != nil {
		t.Fatal(err)
	}
	if ok, err := pr.Publish(ctx, p.ID, 1, entity.LabelsNames, []byte(`{"nodes":[]}`), strings.Repeat("c", 64)); !ok || err != nil {
		t.Fatalf("publish %v %v", ok, err)
	}
	if got, _ := pr.Get(ctx, p.ID); got.AutoPublish || !got.Published {
		t.Fatalf("publish must spend auto_publish: %+v", got)
	}
}
