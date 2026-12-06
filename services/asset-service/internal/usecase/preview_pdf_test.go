package usecase

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/pdfclient"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

const pdfBody = "%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF"

// fakePDF stands in for pdf-renderer.
type fakePDF struct {
	mu    sync.Mutex
	res   *pdfclient.Result
	err   error
	calls int
	got   []byte
	pages int
	hook  func()
	seq   []error // consumed one per call before err/res apply: a busy renderer that frees up
}

func (r *fakePDF) Render(_ context.Context, pdf []byte, pages int) (*pdfclient.Result, error) {
	r.mu.Lock()
	r.calls++
	r.got, r.pages = pdf, pages
	hook := r.hook
	if len(r.seq) > 0 {
		e := r.seq[0]
		r.seq = r.seq[1:]
		if e != nil {
			r.mu.Unlock()
			return nil, e
		}
	}
	r.mu.Unlock()
	if hook != nil {
		hook()
	}
	return r.res, r.err
}

func jpegPage(t *testing.T, w, h int, shade uint8) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{shade, uint8(x), uint8(y), 255})
		}
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func renderedPages(t *testing.T, n, pageCount int) *pdfclient.Result {
	res := &pdfclient.Result{PageCount: pageCount, Renderer: "go-pdfium v1.21.5", Metrics: pdfclient.Metrics{CPUMs: 4100, PeakRSSKB: 187000, WallMs: 4200}}
	for i := 1; i <= n; i++ {
		res.Pages = append(res.Pages, pdfclient.Page{N: i, W: 310, H: 438, JPEG: jpegPage(t, 310, 438, uint8(i*40))})
	}
	return res
}

func (f *previewJobFixture) pdfPreview(t *testing.T, r *fakePDF, member string) (*entity.Asset, *entity.Preview) {
	t.Helper()
	f.job.WithPDF(r, true)
	a := f.sealedBundle(t, [][2]string{{"docs/guide.pdf", member}, {"README.md", "# guide " + uuid.NewString()}})
	return a, f.preview(a, entity.PreviewPDF, entity.PreviewQueued, "docs/guide.pdf")
}

func TestDetectOptions_PDF_ByExtensionAndSize(t *testing.T) {
	opts := DetectOptions(tree(
		PreviewEntry{Path: "docs/Guide.PDF", Size: 900},
		PreviewEntry{Path: "big.pdf", Size: entity.MaxPDFBytes + 1},
		PreviewEntry{Path: "a.pdf", Size: entity.MaxPDFBytes},
		PreviewEntry{Path: "notes.txt", Size: 10},
	))
	pdf := option(opts, entity.PreviewPDF)
	if pdf.Count != 2 || !slices.Equal(pdf.SourcePaths, []string{"a.pdf", "docs/Guide.PDF"}) || pdf.Skipped["too_large"] != 1 {
		t.Fatalf("pdf = %+v", pdf)
	}
}

func TestPDF_Create_QueuedWithItsFile_FlagOffNotOffered(t *testing.T) {
	ctx := context.Background()
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"docs/guide.pdf", pdfBody}, {"shots/a.png", pngBytes(t, 60, 40, 9)}})
	off := NewPreviewUsecase(f.repo, f.previews, true)
	opts, err := off.Options(ctx, a.OwnerID, a.ID)
	if err != nil || slices.ContainsFunc(opts, func(o PreviewOption) bool { return o.Strategy == entity.PreviewPDF }) {
		t.Fatalf("pdf offered with PREVIEW_PDF_ENABLED off: %+v %v", opts, err)
	}
	if _, err := off.Create(ctx, a.OwnerID, a.ID, entity.PreviewPDF, "docs/guide.pdf", false); !errors.Is(err, ErrNotPreviewable) {
		t.Fatalf("create with the flag off: %v", err)
	}
	on := NewPreviewUsecase(f.repo, f.previews, true).WithPDF(true)
	opts, _ = on.Options(ctx, a.OwnerID, a.ID)
	if o := option(opts, entity.PreviewPDF); o.Count != 1 || o.SourcePaths[0] != "docs/guide.pdf" {
		t.Fatalf("pdf option %+v", o)
	}
	if _, err := on.Create(ctx, a.OwnerID, a.ID, entity.PreviewPDF, "README.md", false); !errors.Is(err, ErrSelectionInvalid) {
		t.Fatalf("not a pdf candidate: %v", err)
	}
	p, err := on.Create(ctx, a.OwnerID, a.ID, entity.PreviewPDF, `docs\guide.pdf`, false)
	if err != nil || p.Status != entity.PreviewQueued || !slices.Equal(p.Selection, []string{"docs/guide.pdf"}) {
		t.Fatalf("%+v %v", p, err)
	}
	if evs := f.previews.previewEvents(); len(evs) != 1 || evs[0] != PreviewActionRender {
		t.Fatalf("queued %v", evs)
	}
}

func TestPDF_Render_PagesWatermarkedAndModerated(t *testing.T) {
	f := newPreviewJobFixture(t)
	r := &fakePDF{res: renderedPages(t, 2, 13)}
	a, p := f.pdfPreview(t, r, pdfBody)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewModerating || len(got.Pages) != 2 {
		t.Fatalf("%+v %v", got, err)
	}
	if string(r.got) != pdfBody || r.pages != pdfclient.MaxPages {
		t.Fatalf("renderer got %q, %d pages", r.got, r.pages)
	}
	src := sha256Hex([]byte(pdfBody))
	for i, g := range got.Pages {
		if g.N != i+1 || g.SourcePath != "docs/guide.pdf" || g.SourceSHA256 != src || g.Status != entity.PagePending {
			t.Fatalf("page %+v", g)
		}
		lg := f.pipeline.store.objects[mediaBucket+"/"+previewObject(p.ID, got.Attempt, "0"+string(rune('1'+i))+"-lg.jpg")]
		if len(lg) == 0 || bytes.Equal(lg, r.res.Pages[i].JPEG) || sha256Hex(lg) != g.LgSHA256 {
			t.Fatalf("page %d stored as the renderer sent it (no watermark) or not at all", i+1)
		}
	}
	if got.SourceSHA256 != src || got.SourceSize != int64(len(pdfBody)) || got.RendererBuild != "go-pdfium v1.21.5" {
		t.Fatalf("source %+v", got)
	}
	if evs := f.moderateEvents(); len(evs) != 2 || evs[0]["kind"] != "preview" {
		t.Fatalf("moderation %v", evs)
	}
	_ = a
	f.tmpEmpty(t)
}

func TestPDF_Failures_MapToCodes(t *testing.T) {
	for name, c := range map[string]struct {
		member string
		res    *pdfclient.Result
		err    error
		code   string
		called bool
	}{
		"not a pdf (no magic)": {member: "MZ\x90\x00 an exe", code: entity.PreviewErrPDFCorrupt},
		"encrypted":            {member: pdfBody, err: pdfclient.ErrEncrypted, code: entity.PreviewErrPDFEncrypted, called: true},
		"corrupt":              {member: pdfBody, err: pdfclient.ErrCorrupt, code: entity.PreviewErrPDFCorrupt, called: true},
		"limit":                {member: pdfBody, err: pdfclient.ErrLimit, code: entity.PreviewErrPDFLimit, called: true},
		"zero pages":           {member: pdfBody, res: &pdfclient.Result{PageCount: 0}, code: entity.PreviewErrPDFCorrupt, called: true},
		"page not a jpeg":      {member: pdfBody, res: &pdfclient.Result{PageCount: 1, Pages: []pdfclient.Page{{N: 1, W: 9, H: 9, JPEG: []byte("<svg/>")}}}, code: entity.PreviewErrPDFCorrupt, called: true},
	} {
		t.Run(name, func(t *testing.T) {
			f := newPreviewJobFixture(t)
			r := &fakePDF{res: c.res, err: c.err}
			_, p := f.pdfPreview(t, r, c.member)
			got, err := f.run(t, p, PreviewActionRender)
			if err != nil || got.Status != entity.PreviewFailed || got.ErrorCode != c.code {
				t.Fatalf("%+v %v", got, err)
			}
			if (r.calls > 0) != c.called {
				t.Fatalf("renderer called %d times", r.calls)
			}
			if objs := f.objectsOf(p.ID, got.Attempt); len(objs) != 0 {
				t.Fatalf("objects left: %v", objs)
			}
			f.tmpEmpty(t)
		})
	}
}

func TestPDF_FewerPagesThanAsked_StoresThose(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.pdfPreview(t, &fakePDF{res: renderedPages(t, 1, 3)}, pdfBody)
	if got, err := f.run(t, p, PreviewActionRender); err != nil || got.Status != entity.PreviewModerating || len(got.Pages) != 1 {
		t.Fatalf("%+v %v", got, err)
	}
}

// Another document is rendering (spec §9.5: one at a time): wait and ask again in the same job,
// with the worker's backoff, instead of handing the message back at once.
func TestPDF_BusyThenFree_RetriedWithBackoffInTheSameJob(t *testing.T) {
	f := newPreviewJobFixture(t)
	f.worker.Backoff = []time.Duration{time.Millisecond, time.Millisecond, time.Hour}
	r := &fakePDF{res: renderedPages(t, 1, 3), seq: []error{pdfclient.ErrBusy, pdfclient.ErrDown}}
	_, p := f.pdfPreview(t, r, pdfBody)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewModerating || r.calls != 3 || got.Attempt != 1 {
		t.Fatalf("%+v %v (%d calls)", got, err, r.calls)
	}
}

func TestPDF_Busy_Retried_NotFailed(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.pdfPreview(t, &fakePDF{err: pdfclient.ErrBusy}, pdfBody)
	got, err := f.run(t, p, PreviewActionRender)
	if err == nil || got.Status != entity.PreviewRendering {
		t.Fatalf("busy renderer became a finding: %+v %v", got, err)
	}
}

func TestPDF_RendererDown_ThirdAttempt_RendererOff_ImagesStillWork(t *testing.T) {
	f := newPreviewJobFixture(t)
	r := &fakePDF{err: pdfclient.ErrDown}
	_, p := f.pdfPreview(t, r, pdfBody)
	for i := 1; i <= 2; i++ {
		if got, err := f.run(t, p, PreviewActionRender); err == nil || got.Status != entity.PreviewRendering {
			t.Fatalf("attempt %d: %+v %v", i, got, err)
		}
	}
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrRendererOff || r.calls != 3 {
		t.Fatalf("third attempt: %+v %v (%d calls)", got, err, r.calls)
	}
	entries := imageEntries(t, 2)
	a := f.sealedBundle(t, entries)
	img, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewQueued, entries[0][0], entries[1][0]), PreviewActionRender)
	if err != nil || img.Status != entity.PreviewModerating {
		t.Fatalf("images with the renderer down: %+v %v", img, err)
	}
}

// A new version sealed (or a second worker) while the renderer works: the stale attempt writes
// nothing and removes what it uploaded.
func TestPDF_StaleAttempt_WritesNothing(t *testing.T) {
	f := newPreviewJobFixture(t)
	r := &fakePDF{res: renderedPages(t, 2, 13)}
	_, p := f.pdfPreview(t, r, pdfBody)
	r.hook = func() {
		_, _ = f.previews.Move(context.Background(), repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: 1,
			To: entity.PreviewRendering, NextAttempt: true})
	}
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Attempt != 2 || len(got.Pages) != 0 || got.RendererBuild != "" {
		t.Fatalf("stale render wrote: %+v %v", got, err)
	}
	if objs := f.objectsOf(p.ID, 1); len(objs) != 0 {
		t.Fatalf("stale objects left: %v", objs)
	}
}

func TestPDF_FlagOff_QueuedFailsRendererOff(t *testing.T) {
	f := newPreviewJobFixture(t)
	r := &fakePDF{res: renderedPages(t, 1, 1)}
	_, p := f.pdfPreview(t, r, pdfBody)
	f.job.WithPDF(r, false)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrRendererOff || r.calls != 0 {
		t.Fatalf("%+v %v (%d calls)", got, err, r.calls)
	}
}

// pdfServing renders, approves and publishes a pdf preview next to a published image preview.
func pdfServing(t *testing.T) (*servingFixture, *entity.Preview) {
	t.Helper()
	ctx := context.Background()
	s := newServingFixture(t)
	r := &fakePDF{res: renderedPages(t, 2, 13)}
	s.job.WithPDF(r, true)
	f := s.previewJobFixture
	a, pp := f.pdfPreview(t, r, pdfBody)
	got, err := f.run(t, pp, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewModerating {
		t.Fatalf("%+v %v", got, err)
	}
	for _, g := range got.Pages {
		got = f.verdict(t, got, g, "safe")
	}
	a.SaleStatus = entity.SaleListed
	s.uc.WithPDF(true)
	if _, err := s.uc.Publish(ctx, a.OwnerID, a.ID, got.ID, got.OutputHash, ""); err != nil {
		t.Fatal(err)
	}
	s.asset = a
	return s, got
}

func TestPDF_FlagOff_PublishedHiddenOldKey403_ImagesServed(t *testing.T) {
	ctx := context.Background()
	s, p := pdfServing(t)
	key, _, err := s.uc.Session(ctx, nil, false, s.asset.ID, p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(ctx, s.asset.ID, p.ID, PreviewPage, 1, "lg", key); err != nil {
		t.Fatalf("pdf page with the flag on: %v", err)
	}
	s.uc.WithPDF(false)
	list, err := s.uc.List(ctx, nil, false, s.asset.ID)
	if err != nil || slices.ContainsFunc(list.Previews, func(v PreviewView) bool { return v.Strategy == entity.PreviewPDF }) {
		t.Fatalf("pdf listed with the flag off: %+v %v", list, err)
	}
	if _, _, err := s.uc.Session(ctx, nil, false, s.asset.ID, p.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("session with the flag off: %v", err)
	}
	if _, err := s.uc.Page(ctx, s.asset.ID, p.ID, PreviewPage, 1, "lg", key); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("old key with the flag off: %v", err)
	}
	// the image preview of the fixture's own asset is untouched
	img, _, err := s.uc.Session(ctx, nil, false, s.p.AssetID, s.p.ID)
	if err != nil {
		t.Fatalf("image session with the pdf flag off: %v", err)
	}
	if _, err := s.uc.Page(ctx, s.p.AssetID, s.p.ID, PreviewPage, 1, "lg", img); err != nil {
		t.Fatalf("image page with the pdf flag off: %v", err)
	}
}

func TestPDF_P1Render_NamesTheRendererAndTheFile(t *testing.T) {
	f := newPreviewJobFixture(t)
	e := f.withEvidence()
	a, p := f.pdfPreview(t, &fakePDF{res: renderedPages(t, 2, 13)}, pdfBody)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil {
		t.Fatal(err)
	}
	got = f.publishedReady(got, nil)
	if _, err := f.run(t, got, PreviewActionReceipt); err != nil {
		t.Fatal(err)
	}
	cs := e.renderClaims(t, a.ID)
	if len(cs) != 1 {
		t.Fatalf("%d receipts", len(cs))
	}
	r := cs[0].Render
	want := evidence.RenderSource{Path: "docs/guide.pdf", Size: int64(len(pdfBody)), SHA256: sha256Hex([]byte(pdfBody))}
	if r.Strategy != entity.PreviewPDF || len(r.Sources) != 1 || r.Sources[0] != want || len(r.Outputs) != 2 ||
		r.Renderer.Name != "pdf-renderer/pdfium-wasm" || r.Renderer.Build != "go-pdfium v1.21.5" || !strings.HasPrefix(r.Watermark.Text, "PROVA PREVIEW") {
		t.Fatalf("%+v", r)
	}
}

// MinIO down while the pages are stored: an infrastructure error, retried, never a finding.
func TestPDF_StorageDown_Retried_NotFailed(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.pdfPreview(t, &fakePDF{res: renderedPages(t, 2, 13)}, pdfBody)
	f.store.putErr = errStorage // reading the bundle works, storing a page fails
	got, err := f.run(t, p, PreviewActionRender)
	if err == nil || got.Status != entity.PreviewRendering || len(got.Pages) != 0 {
		t.Fatalf("storage error became a finding: %+v %v", got, err)
	}
}
