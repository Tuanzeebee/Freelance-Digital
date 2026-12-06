package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/officeclient"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/pdfclient"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

const officePDF = "%PDF-1.7\n% converted by office-renderer\n%%EOF"

// pptxBytes is a minimal OOXML package that officedoc accepts as a .pptx.
func pptxBytes(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	for _, n := range []string{"[Content_Types].xml", "ppt/presentation.xml", "ppt/slides/slide1.xml"} {
		w, _ := zw.Create(n)
		_, _ = w.Write([]byte("<x>" + uuid.NewString() + "</x>"))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// fakeOffice stands in for office-renderer.
type fakeOffice struct {
	mu    sync.Mutex
	res   *officeclient.Result
	err   error
	seq   []error
	calls int
	typ   string
	got   []byte
}

func (r *fakeOffice) Convert(_ context.Context, typ string, file []byte) (*officeclient.Result, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls++
	r.typ, r.got = typ, file
	if len(r.seq) > 0 {
		e := r.seq[0]
		r.seq = r.seq[1:]
		if e != nil {
			return nil, e
		}
	}
	return r.res, r.err
}

func converted() *officeclient.Result {
	return &officeclient.Result{PDF: []byte(officePDF), Renderer: "LibreOffice 26.8.3.1"}
}

func (f *previewJobFixture) officePreview(t *testing.T, o *fakeOffice, r *fakePDF, name string, member []byte) (*entity.Asset, *entity.Preview) {
	t.Helper()
	f.job.WithPDF(r, true).WithOffice(o, true)
	a := f.sealedBundle(t, [][2]string{{name, string(member)}, {"README.md", "# deck " + uuid.NewString()}})
	return a, f.preview(a, entity.PreviewOffice, entity.PreviewQueued, name)
}

func TestDetectOptions_Office_ByExtensionAndSize(t *testing.T) {
	opts := DetectOptions(tree(
		PreviewEntry{Path: "slides/Deck.PPTX", Size: 900},
		PreviewEntry{Path: "docs/spec.docx", Size: 900},
		PreviewEntry{Path: "data/sheet.xlsx", Size: 900},
		PreviewEntry{Path: "a.odp", Size: 9}, PreviewEntry{Path: "b.odt", Size: 9},
		PreviewEntry{Path: "old.ppt", Size: 9}, PreviewEntry{Path: "old.doc", Size: 9},
		PreviewEntry{Path: "big.docx", Size: entity.MaxOfficeBytes + 1},
		PreviewEntry{Path: "x.xls", Size: 9}, PreviewEntry{Path: "x.ods", Size: 9}, PreviewEntry{Path: "x.rtf", Size: 9}, PreviewEntry{Path: "x.key", Size: 9},
		PreviewEntry{Path: "macro.docm", Size: 9},
	))
	o := option(opts, entity.PreviewOffice)
	want := []string{"a.odp", "b.odt", "data/sheet.xlsx", "docs/spec.docx", "old.doc", "old.ppt", "slides/Deck.PPTX"}
	if o.Count != 7 || !slices.Equal(o.SourcePaths, want) || o.Skipped["too_large"] != 1 {
		t.Fatalf("office = %+v", o)
	}
}

func TestOffice_Create_NeedsBothFlags(t *testing.T) {
	ctx := context.Background()
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"slides/deck.pptx", string(pptxBytes(t))}, {"README.md", "x"}})
	for name, uc := range map[string]*PreviewUsecase{
		"both off":          NewPreviewUsecase(f.repo, f.previews, true),
		"office on pdf off": NewPreviewUsecase(f.repo, f.previews, true).WithOffice(true),
		"pdf on office off": NewPreviewUsecase(f.repo, f.previews, true).WithPDF(true),
	} {
		opts, err := uc.Options(ctx, a.OwnerID, a.ID)
		if err != nil || slices.ContainsFunc(opts, func(o PreviewOption) bool { return o.Strategy == entity.PreviewOffice }) {
			t.Fatalf("%s: office offered: %+v %v", name, opts, err)
		}
		if _, err := uc.Create(ctx, a.OwnerID, a.ID, entity.PreviewOffice, "slides/deck.pptx", false); !errors.Is(err, ErrNotPreviewable) {
			t.Fatalf("%s: create: %v", name, err)
		}
	}
	on := NewPreviewUsecase(f.repo, f.previews, true).WithPDF(true).WithOffice(true)
	opts, _ := on.Options(ctx, a.OwnerID, a.ID)
	if o := option(opts, entity.PreviewOffice); o.Count != 1 || o.SourcePaths[0] != "slides/deck.pptx" {
		t.Fatalf("office option %+v", o)
	}
	if _, err := on.Create(ctx, a.OwnerID, a.ID, entity.PreviewOffice, "README.md", false); !errors.Is(err, ErrSelectionInvalid) {
		t.Fatalf("not an office candidate: %v", err)
	}
	p, err := on.Create(ctx, a.OwnerID, a.ID, entity.PreviewOffice, "slides/deck.pptx", false)
	if err != nil || p.Status != entity.PreviewQueued || !slices.Equal(p.Selection, []string{"slides/deck.pptx"}) {
		t.Fatalf("%+v %v", p, err)
	}
}

func TestOffice_Render_ConvertedThenPagesModerated(t *testing.T) {
	f := newPreviewJobFixture(t)
	o, r := &fakeOffice{res: converted()}, &fakePDF{res: renderedPages(t, 2, 13)}
	deck := pptxBytes(t)
	_, p := f.officePreview(t, o, r, "slides/Deck.PPTX", deck)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewModerating || len(got.Pages) != 2 {
		t.Fatalf("%+v %v", got, err)
	}
	if o.typ != "pptx" || !bytes.Equal(o.got, deck) {
		t.Fatalf("office-renderer got type %q, %d bytes", o.typ, len(o.got))
	}
	if string(r.got) != officePDF {
		t.Fatalf("pdf-renderer got %q, want the converted PDF", r.got)
	}
	src := sha256Hex(deck)
	for _, g := range got.Pages {
		if g.SourcePath != "slides/Deck.PPTX" || g.SourceSHA256 != src || g.SourceSize != int64(len(deck)) {
			t.Fatalf("page source %+v", g)
		}
	}
	if got.SourceSHA256 != src || got.IntermediateSHA256 != sha256Hex([]byte(officePDF)) || got.IntermediateSize != int64(len(officePDF)) ||
		got.RendererBuild != "LibreOffice 26.8.3.1; go-pdfium v1.21.5" {
		t.Fatalf("source/intermediate/build %+v", got)
	}
	if evs := f.moderateEvents(); len(evs) != 2 {
		t.Fatalf("moderation %v", evs)
	}
	f.tmpEmpty(t)
}

func TestOffice_Failures_MapToCodes(t *testing.T) {
	encrypted := append([]byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}, []byte("E\x00n\x00c\x00r\x00y\x00p\x00t\x00i\x00o\x00n\x00I\x00n\x00f\x00o\x00")...)
	for name, c := range map[string]struct {
		member              []byte
		oerr, perr          error
		ores                *officeclient.Result
		pres                *pdfclient.Result
		code                string
		officeCalled, pdfOK bool
	}{
		"html renamed .pptx":       {member: []byte("<html>"), code: entity.PreviewErrOfficeCorrupt},
		"encrypted OOXML":          {member: encrypted, code: entity.PreviewErrOfficeEncrypted},
		"renderer: encrypted":      {oerr: officeclient.ErrEncrypted, code: entity.PreviewErrOfficeEncrypted, officeCalled: true},
		"renderer: corrupt":        {oerr: officeclient.ErrCorrupt, code: entity.PreviewErrOfficeCorrupt, officeCalled: true},
		"renderer: limit":          {oerr: officeclient.ErrLimit, code: entity.PreviewErrOfficeLimit, officeCalled: true},
		"pdf-renderer: limit":      {ores: converted(), perr: pdfclient.ErrLimit, code: entity.PreviewErrOfficeLimit, officeCalled: true},
		"pdf-renderer: corrupt":    {ores: converted(), perr: pdfclient.ErrCorrupt, code: entity.PreviewErrOfficeCorrupt, officeCalled: true},
		"pdf-renderer: encrypted":  {ores: converted(), perr: pdfclient.ErrEncrypted, code: entity.PreviewErrOfficeCorrupt, officeCalled: true},
		"pdf-renderer: zero pages": {ores: converted(), pres: &pdfclient.Result{}, code: entity.PreviewErrOfficeCorrupt, officeCalled: true},
	} {
		t.Run(name, func(t *testing.T) {
			f := newPreviewJobFixture(t)
			member := c.member
			if member == nil {
				member = pptxBytes(t)
			}
			o, r := &fakeOffice{res: c.ores, err: c.oerr}, &fakePDF{res: c.pres, err: c.perr}
			_, p := f.officePreview(t, o, r, "slides/deck.pptx", member)
			got, err := f.run(t, p, PreviewActionRender)
			if err != nil || got.Status != entity.PreviewFailed || got.ErrorCode != c.code {
				t.Fatalf("%+v %v", got, err)
			}
			if (o.calls > 0) != c.officeCalled {
				t.Fatalf("office-renderer called %d times", o.calls)
			}
			if objs := f.objectsOf(p.ID, got.Attempt); len(objs) != 0 {
				t.Fatalf("objects left: %v", objs)
			}
			f.tmpEmpty(t)
		})
	}
}

func TestOffice_BusyThenFree_RetriedInTheSameJob(t *testing.T) {
	f := newPreviewJobFixture(t)
	f.worker.Backoff = []time.Duration{time.Millisecond, time.Millisecond, time.Hour}
	o := &fakeOffice{res: converted(), seq: []error{officeclient.ErrBusy, officeclient.ErrDown}}
	_, p := f.officePreview(t, o, &fakePDF{res: renderedPages(t, 1, 3)}, "slides/deck.pptx", pptxBytes(t))
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewModerating || o.calls != 3 || got.Attempt != 1 {
		t.Fatalf("%+v %v (%d calls)", got, err, o.calls)
	}
}

func TestOffice_RendererDown_ThirdAttempt_RendererOff(t *testing.T) {
	f := newPreviewJobFixture(t)
	o := &fakeOffice{err: officeclient.ErrDown}
	_, p := f.officePreview(t, o, &fakePDF{res: renderedPages(t, 1, 3)}, "slides/deck.pptx", pptxBytes(t))
	for i := 1; i <= 2; i++ {
		if got, err := f.run(t, p, PreviewActionRender); err == nil || got.Status != entity.PreviewRendering {
			t.Fatalf("attempt %d: %+v %v", i, got, err)
		}
	}
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrRendererOff || o.calls != 3 {
		t.Fatalf("third attempt: %+v %v (%d calls)", got, err, o.calls)
	}
}

func TestOffice_FlagOff_QueuedFailsRendererOff(t *testing.T) {
	for name, set := range map[string]func(j *PreviewJob, o *fakeOffice, r *fakePDF){
		"office off": func(j *PreviewJob, o *fakeOffice, r *fakePDF) { j.WithOffice(o, false) },
		"pdf off":    func(j *PreviewJob, o *fakeOffice, r *fakePDF) { j.WithPDF(r, false) },
	} {
		t.Run(name, func(t *testing.T) {
			f := newPreviewJobFixture(t)
			o, r := &fakeOffice{res: converted()}, &fakePDF{res: renderedPages(t, 1, 1)}
			_, p := f.officePreview(t, o, r, "slides/deck.pptx", pptxBytes(t))
			set(f.job, o, r)
			got, err := f.run(t, p, PreviewActionRender)
			if err != nil || got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrRendererOff || o.calls != 0 {
				t.Fatalf("%+v %v (%d calls)", got, err, o.calls)
			}
		})
	}
}

func TestOffice_FlagOff_PublishedHidden_OldKey403(t *testing.T) {
	ctx := context.Background()
	s := newServingFixture(t)
	f := s.previewJobFixture
	o, r := &fakeOffice{res: converted()}, &fakePDF{res: renderedPages(t, 2, 13)}
	a, pp := f.officePreview(t, o, r, "slides/deck.pptx", pptxBytes(t))
	got, err := f.run(t, pp, PreviewActionRender)
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range got.Pages {
		got = f.verdict(t, got, g, "safe")
	}
	a.SaleStatus = entity.SaleListed
	s.uc.WithPDF(true).WithOffice(true)
	if _, err := s.uc.Publish(ctx, a.OwnerID, a.ID, got.ID, got.OutputHash, ""); err != nil {
		t.Fatal(err)
	}
	key, _, err := s.uc.Session(ctx, nil, false, a.ID, got.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(ctx, a.ID, got.ID, PreviewPage, 1, "lg", key); err != nil {
		t.Fatalf("office page with the flags on: %v", err)
	}
	for name, set := range map[string]func(){"office off": func() { s.uc.WithOffice(false) }, "pdf off": func() { s.uc.WithOffice(true).WithPDF(false) }} {
		set()
		list, err := s.uc.List(ctx, nil, false, a.ID)
		if err != nil || slices.ContainsFunc(list.Previews, func(v PreviewView) bool { return v.Strategy == entity.PreviewOffice }) {
			t.Fatalf("%s: office listed: %+v %v", name, list, err)
		}
		if _, _, err := s.uc.Session(ctx, nil, false, a.ID, got.ID); !errors.Is(err, repository.ErrNotFound) {
			t.Fatalf("%s: session: %v", name, err)
		}
		if _, err := s.uc.Page(ctx, a.ID, got.ID, PreviewPage, 1, "lg", key); !errors.Is(err, ErrPreviewToken) {
			t.Fatalf("%s: old key: %v", name, err)
		}
	}
}

func TestOffice_P1Render_NamesBothRenderersAndTheIntermediate(t *testing.T) {
	f := newPreviewJobFixture(t)
	e := f.withEvidence()
	deck := pptxBytes(t)
	a, p := f.officePreview(t, &fakeOffice{res: converted()}, &fakePDF{res: renderedPages(t, 2, 13)}, "slides/deck.pptx", deck)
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
	want := evidence.RenderSource{Path: "slides/deck.pptx", Size: int64(len(deck)), SHA256: sha256Hex(deck)}
	mid := &evidence.Intermediate{Format: "pdf", Size: int64(len(officePDF)), SHA256: sha256Hex([]byte(officePDF))}
	if r.Strategy != entity.PreviewOffice || len(r.Sources) != 1 || r.Sources[0] != want || len(r.Outputs) != 2 ||
		r.Intermediate == nil || *r.Intermediate != *mid ||
		r.Renderer.Name != "office-renderer/libreoffice+pdf-renderer/pdfium-wasm" || r.Renderer.Build != "LibreOffice 26.8.3.1; go-pdfium v1.21.5" {
		t.Fatalf("%+v intermediate %+v", r, r.Intermediate)
	}
}

func TestPreviewFailureLabels_Office(t *testing.T) {
	for _, code := range []string{entity.PreviewErrOfficeCorrupt, entity.PreviewErrOfficeEncrypted, entity.PreviewErrOfficeLimit, entity.PreviewErrRendererOff} {
		if s, c := previewFailureLabels(entity.PreviewOffice, code); s != entity.PreviewOffice || c != code {
			t.Errorf("%s → %s %s", code, s, c)
		}
	}
}
