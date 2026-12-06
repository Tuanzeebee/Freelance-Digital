package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

const sitesBucket = "asset-previews"

// siteBundle is a bundle with a built site under dist/ and everything a seller should never ship.
func siteBundle() [][2]string {
	return [][2]string{
		{"dist/index.html", "<!doctype html><script src=app.js></script>"},
		{"dist/app.js", "console.log(1)\n//# sourceMappingURL=app.js.map\n"},
		{"dist/app.js.map", `{"sources":["../src/main.ts"]}`},
		{"dist/assets/logo.png", "png-bytes"},
		{"dist/.env", "API_KEY=not-a-real-one"},
		{"dist/certs/tls.key", "not a real key"},
		{"dist/server.php", "<?php echo 1;"},
		{"src/main.ts", "const hidden = 1"},
		{"README.md", "# site " + uuid.NewString()},
	}
}

func (f *previewJobFixture) sitePreview(t *testing.T, entries [][2]string, root string) (*entity.Asset, *entity.Preview) {
	t.Helper()
	f.job.WithSite(f.pipeline.store, sitesBucket, true)
	a := f.sealedBundle(t, entries)
	now := time.Now().UTC()
	p := &entity.Preview{ID: uuid.New(), AssetID: a.ID, ContentHash: a.ContentHash, BundleVersion: 1, Strategy: entity.PreviewSite,
		Status: entity.PreviewQueued, Labels: entity.LabelsNames, RequestedBy: a.OwnerID, SiteRoot: root,
		ConsentVersion: site.ConsentVersion, ConsentAt: &now}
	_ = f.previews.Create(context.Background(), p)
	return a, p
}

// siteObjects lists what is stored for a preview in the site bucket, by key under site/<id>/.
func (f *previewJobFixture) siteObjects(id uuid.UUID) map[string]string {
	out := map[string]string{}
	for k, v := range f.pipeline.store.objects {
		if rest, ok := strings.CutPrefix(k, sitesBucket+"/site/"+id.String()+"/"); ok {
			out[rest] = string(v)
		}
	}
	return out
}

func TestDetectOptions_Site_RootsWithIndexHTML(t *testing.T) {
	o := option(DetectOptions(tree(PreviewEntry{Path: "dist/index.html", Size: 9}, PreviewEntry{Path: "index.html", Size: 9},
		PreviewEntry{Path: "dist/app.js", Size: 9}, PreviewEntry{Path: "docs/readme.md", Size: 9})), entity.PreviewSite)
	if o.Count != 2 || !slices.Equal(o.SourcePaths, []string{"/", "dist/"}) {
		t.Fatalf("site option %+v", o)
	}
	if o := option(DetectOptions(tree(PreviewEntry{Path: "a.txt", Size: 1})), entity.PreviewSite); o.Count != 0 || o.Reason != "none_found" {
		t.Fatalf("no root: %+v", o)
	}
}

func TestSite_CreateSite_FlagConsentAndRoot(t *testing.T) {
	ctx := context.Background()
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, siteBundle())
	off := NewPreviewUsecase(f.repo, f.previews, true)
	if opts, _ := off.Options(ctx, a.OwnerID, a.ID); slices.ContainsFunc(opts, func(o PreviewOption) bool { return o.Strategy == entity.PreviewSite }) {
		t.Fatal("site offered with the flag off")
	}
	if _, err := off.CreateSite(ctx, a.OwnerID, a.ID, "dist/", site.ConsentVersion, false); !errors.Is(err, ErrNotPreviewable) {
		t.Fatalf("flag off: %v", err)
	}
	on := NewPreviewUsecase(f.repo, f.previews, true).WithSite(true)
	var ve *ValidationError
	for _, consent := range []string{"", "site-v0"} {
		if _, err := on.CreateSite(ctx, a.OwnerID, a.ID, "dist/", consent, false); !errors.As(err, &ve) || ve.Field != "consent_version" {
			t.Fatalf("consent %q: %v", consent, err)
		}
	}
	for _, root := range []string{"src/", "/", "../", "dist"} {
		if _, err := on.CreateSite(ctx, a.OwnerID, a.ID, root, site.ConsentVersion, false); !errors.Is(err, ErrSelectionInvalid) {
			t.Fatalf("root %q: %v", root, err)
		}
	}
	if _, err := on.CreateSite(ctx, uuid.New(), a.ID, "dist/", site.ConsentVersion, false); err == nil {
		t.Fatal("not the owner")
	}
	p, err := on.CreateSite(ctx, a.OwnerID, a.ID, "dist/", site.ConsentVersion, false)
	if err != nil || p.Status != entity.PreviewQueued || p.SiteRoot != "dist/" || p.ConsentVersion != site.ConsentVersion || p.ConsentAt == nil {
		t.Fatalf("create %+v %v", p, err)
	}
	if ev := f.previews.previewEvents(); !slices.Equal(ev, []string{PreviewActionRender}) {
		t.Fatalf("events %v", ev)
	}
	if _, err := on.Create(ctx, a.OwnerID, a.ID, entity.PreviewSite, "dist/", false); !errors.Is(err, ErrNotPreviewable) {
		t.Fatalf("site through Create (no consent): %v", err)
	}
}

// Review Focus 5: only allowlisted files under the root are stored, source maps are stripped,
// secrets, hidden files and anything outside the root never reach the site bucket.
func TestSite_Render_PackagesOnlyAllowlistedFilesUnderRoot(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, siteBundle(), "dist/")
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewReady {
		t.Fatalf("render %+v %v", got, err)
	}
	objs := f.siteObjects(p.ID)
	want := map[string]string{
		"1/f/index.html":      "<!doctype html><script src=app.js></script>",
		"1/f/app.js":          "console.log(1)\n",
		"1/f/assets/logo.png": "png-bytes",
	}
	if len(objs) != len(want) {
		t.Fatalf("objects %v", objs)
	}
	for k, v := range want {
		if objs[k] != v {
			t.Fatalf("object %s = %q, want %q", k, objs[k], v)
		}
	}
	var m SiteManifest
	if err := json.Unmarshal(got.Graph, &m); err != nil {
		t.Fatal(err)
	}
	if m.Root != "dist/" || len(m.Files) != 3 || got.OutputHash != previewHashGraph(got.Graph) {
		t.Fatalf("manifest %+v hash %s", m, got.OutputHash)
	}
	for _, fl := range m.Files {
		body := want["1/f/"+fl.Path]
		sum := sha256.Sum256([]byte(body))
		if fl.SHA256 != hex.EncodeToString(sum[:]) || fl.Size != int64(len(body)) {
			t.Fatalf("manifest entry %+v does not describe the shipped bytes", fl)
		}
		if ct, _ := site.ContentType(fl.Path); fl.Type != ct {
			t.Fatalf("type %+v", fl)
		}
	}
	if got.Skipped["source_map"] != 1 || got.Skipped["hidden"] != 1 || got.Skipped["secret"] != 1 || got.Skipped["not_allowed"] != 1 {
		t.Fatalf("skipped %v", got.Skipped)
	}
	dropped := map[string]string{}
	for _, d := range m.Dropped {
		dropped[d.Path] = d.Reason
	}
	if dropped[".env"] != "hidden" || dropped["certs/tls.key"] != "secret" || dropped["app.js.map"] != "source_map" || dropped["server.php"] != "not_allowed" {
		t.Fatalf("dropped %v", m.Dropped)
	}
	if f.pipeline.scanner.calls < 1+3 { // the bundle at upload, then each shipped file
		t.Fatalf("each shipped file is scanned: %d calls", f.pipeline.scanner.calls)
	}
	f.tmpEmpty(t)
}

func TestSite_Render_OverFileCap_SiteLimitAndNothingLeft(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, siteBundle(), "dist/")
	f.job.SiteMaxFiles = 2
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrSiteLimit {
		t.Fatalf("%+v %v", got, err)
	}
	if objs := f.siteObjects(p.ID); len(objs) != 0 {
		t.Fatalf("objects left %v", objs)
	}
}

func TestSite_Render_OverByteCap_SiteLimit(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, siteBundle(), "dist/")
	f.job.SiteMaxBytes = 20
	if got, err := f.run(t, p, PreviewActionRender); err != nil || got.ErrorCode != entity.PreviewErrSiteLimit || len(f.siteObjects(p.ID)) != 0 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestSite_Render_InfectedFile_SiteInfected(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, siteBundle(), "dist/")
	f.pipeline.scanner.res = filescan.Result{Infected: true, Signature: "Eicar-Test-Signature"}
	if got, err := f.run(t, p, PreviewActionRender); err != nil || got.ErrorCode != entity.PreviewErrSiteInfected || len(f.siteObjects(p.ID)) != 0 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestSite_Render_ScannerDown_RetriedNotFailed(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, siteBundle(), "dist/")
	f.pipeline.scanner.err, f.pipeline.scanner.failures = errors.New("clamd down"), -1
	got, err := f.run(t, p, PreviewActionRender)
	if err == nil || got.Status != entity.PreviewRendering {
		t.Fatalf("%+v %v", got, err)
	}
	if objs := f.siteObjects(p.ID); len(objs) != 0 {
		t.Fatalf("objects left %v", objs)
	}
}

// Build outputs often live under a dot directory (.output/public, .vercel/output/static): the seller
// picks it as the root; hidden files inside it are still left out.
func TestSite_Render_DotDirectoryRoot_HiddenInsideStillDropped(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, [][2]string{{".output/public/index.html", "x"}, {".output/public/.env", "K=v"}, {"README.md", "y"}}, ".output/public/")
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewReady || got.Skipped["hidden"] != 1 {
		t.Fatalf("%+v %v", got, err)
	}
	if objs := f.siteObjects(p.ID); len(objs) != 1 || objs["1/f/index.html"] != "x" {
		t.Fatalf("objects %v", objs)
	}
}

func TestSite_Render_IndexNotShipped_SiteEmpty(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, [][2]string{{"index.html", "x"}, {"README.md", "y"}}, "/")
	f.pipeline.scanner.err, f.pipeline.scanner.failures = filescan.ErrSizeLimit, -1 // every file "too large" for clamd
	if got, err := f.run(t, p, PreviewActionRender); err != nil || got.ErrorCode != entity.PreviewErrSiteEmpty {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestSite_Render_FlagOff_RendererOff(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, siteBundle(), "dist/")
	f.job.WithSite(f.pipeline.store, sitesBucket, false)
	if got, err := f.run(t, p, PreviewActionRender); err != nil || got.ErrorCode != entity.PreviewErrRendererOff {
		t.Fatalf("%+v %v", got, err)
	}
}

// Review Focus 4 (B1 side): publish and unpublish move publication; a disabled site's objects go
// with the sweep, the live markers included.
func TestSite_PublishMovesPublication_SweepDeletesEverything(t *testing.T) {
	ctx := context.Background()
	f := newPreviewJobFixture(t)
	a, p := f.sitePreview(t, siteBundle(), "dist/")
	got, _ := f.run(t, p, PreviewActionRender)
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithSite(true).WithServing(newMemKeys(), f.pipeline.store, mediaBucket)
	if _, err := uc.Publish(ctx, a.OwnerID, a.ID, p.ID, got.OutputHash, ""); err != nil {
		t.Fatal(err)
	}
	pub, _ := f.previews.Get(ctx, p.ID)
	if !pub.Published || pub.PreviewHash != got.OutputHash || pub.Publication != 1 || pub.PublicGraph != nil {
		t.Fatalf("published %+v", pub)
	}
	if _, err := uc.Unpublish(ctx, a.OwnerID, a.ID, p.ID); err != nil {
		t.Fatal(err)
	}
	if un, _ := f.previews.Get(ctx, p.ID); un.Publication != 2 {
		t.Fatalf("publication after unpublish %d", un.Publication)
	}
	_ = f.pipeline.store.Put(ctx, sitesBucket, "site/"+p.ID.String()+"/live/2", strings.NewReader("1"))
	if err := uc.Disable(ctx, uuid.New(), a.ID, p.ID, "abusive page"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.job.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if objs := f.siteObjects(p.ID); len(objs) != 0 {
		t.Fatalf("objects left after the sweep %v", objs)
	}
}

func TestSite_Receipt_NamesRootAndManifest(t *testing.T) {
	f := newPreviewJobFixture(t)
	e := f.withEvidence()
	a, p := f.sitePreview(t, siteBundle(), "dist/")
	got, _ := f.run(t, p, PreviewActionRender)
	f.previews.mu.Lock()
	s := f.previews.byID[p.ID]
	now := time.Now().UTC()
	s.Published, s.PublishedAt, s.PreviewHash = true, &now, s.OutputHash
	f.previews.mu.Unlock()
	if _, err := f.run(t, got, PreviewActionReceipt); err != nil {
		t.Fatal(err)
	}
	cs := e.renderClaims(t, a.ID)
	if len(cs) != 1 {
		t.Fatalf("%d receipts", len(cs))
	}
	r := cs[0].Render
	if r.Strategy != entity.PreviewSite || r.Site == nil || r.Site.Root != "dist/" || r.Site.Files != 3 ||
		r.Site.ManifestSHA256 != sha256Hex(got.Graph) || r.Site.ConsentVersion != site.ConsentVersion ||
		r.Watermark.Policy != "viewer_overlay" || r.Renderer.Name != "asset-worker/site-packager" || len(r.Sources) != 0 || r.PreviewHash != got.OutputHash {
		t.Fatalf("render claim %+v site %+v", r, r.Site)
	}
}

func TestSite_FailureLabels_ClosedSet(t *testing.T) {
	for _, code := range []string{entity.PreviewErrSiteLimit, entity.PreviewErrSiteEmpty, entity.PreviewErrSiteInfected} {
		if s, c := previewFailureLabels(entity.PreviewSite, code); s != entity.PreviewSite || c != code {
			t.Fatalf("%s → %s %s", code, s, c)
		}
	}
}
