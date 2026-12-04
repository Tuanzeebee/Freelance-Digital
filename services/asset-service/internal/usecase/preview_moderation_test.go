package usecase

import (
	"context"
	"crypto/ed25519"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	imaging "github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
)

type fakePreviewKeys struct{ revoked []uuid.UUID }

func (k *fakePreviewKeys) RevokeAll(_ context.Context, previewID uuid.UUID) error {
	k.revoked = append(k.revoked, previewID)
	return nil
}

// rendered returns a preview in MODERATING with n pages from a real sealed bundle.
func (f *previewJobFixture) rendered(t *testing.T, n int) (*entity.Asset, *entity.Preview) {
	t.Helper()
	entries := imageEntries(t, n)
	a := f.sealedBundle(t, entries)
	var sel []string
	for _, e := range entries {
		sel = append(sel, e[0])
	}
	p, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewQueued, sel...), PreviewActionRender)
	if err != nil || p.Status != entity.PreviewModerating {
		t.Fatalf("%+v %v", p, err)
	}
	return a, p
}

func (f *previewJobFixture) verdict(t *testing.T, p *entity.Preview, page entity.PreviewPage, verdict string) *entity.Preview {
	t.Helper()
	body, _ := json.Marshal(map[string]any{"ref_id": page.ID, "parent_id": p.ID, "kind": "preview", "verdict": verdict})
	if err := f.job.HandleModerated(context.Background(), body); err != nil {
		t.Fatal(err)
	}
	got, _ := f.previews.Get(context.Background(), p.ID)
	return got
}

func (f *previewJobFixture) object(p *entity.Preview, attempt int, name string) bool {
	_, ok := f.pipeline.store.objects[fmt.Sprintf("%s/previews/%s/%d/%s", mediaBucket, p.ID, attempt, name)]
	return ok
}

func TestModerated_AllApproved_ReadyWithOutputHash(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 2)
	got := f.verdict(t, p, p.Pages[0], "safe")
	if got.Status != entity.PreviewModerating {
		t.Fatalf("ready with a page pending: %s", got.Status)
	}
	got = f.verdict(t, p, p.Pages[1], "safe")
	if got.Status != entity.PreviewReady || got.OutputHash != previewHashPages(got.Pages) || got.Published || got.RenderedAt == nil {
		t.Fatalf("%+v", got)
	}
}

func TestModerated_SomeRejected_ReadyWithApprovedOnly(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 2)
	f.verdict(t, p, p.Pages[0], "nsfw")
	got := f.verdict(t, p, p.Pages[1], "safe")
	var approved []entity.PreviewPage
	for _, g := range got.Pages {
		if g.Status == entity.PageApproved {
			approved = append(approved, g)
		}
	}
	if got.Status != entity.PreviewReady || len(approved) != 1 || got.OutputHash != previewHashPages(approved) {
		t.Fatalf("%+v", got)
	}
	if f.object(p, 1, "01-thumb.jpg") || f.object(p, 1, "01-lg.jpg") || !f.object(p, 1, "02-lg.jpg") {
		t.Fatal("rejected page bytes kept, or approved ones lost")
	}
}

func TestModerated_AllRejected_Failed(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 1)
	got := f.verdict(t, p, p.Pages[0], "nsfw")
	if got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrModerationReject {
		t.Fatalf("%+v", got)
	}
}

func TestModerated_ErrorVerdict_StaysPending(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 1)
	got := f.verdict(t, p, p.Pages[0], "error")
	if got.Status != entity.PreviewModerating || got.Pages[0].Status != entity.PagePending {
		t.Fatalf("%+v", got)
	}
}

func TestModerated_OldAttempt_Ignored(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 1)
	old := p.Pages[0]
	f.previews.mu.Lock()
	f.previews.byID[p.ID].Attempt++ // a newer render owns the preview now
	f.previews.byID[p.ID].Pages = nil
	f.previews.mu.Unlock()
	got := f.verdict(t, p, old, "safe")
	if got.Status != entity.PreviewModerating {
		t.Fatalf("an old attempt's verdict moved the preview: %+v", got)
	}
}

type evidenceSetup struct {
	ev   *fakeEvidenceRepo
	keys map[string]ed25519.PublicKey
}

func (f *previewJobFixture) withEvidence() *evidenceSetup {
	priv := ed25519.NewKeyFromSeed(make([]byte, ed25519.SeedSize))
	pub := priv.Public().(ed25519.PublicKey)
	repo := newFakeEvidenceRepo()
	f.job.Evidence = NewEvidenceUsecase(f.worker, f.repo, repo, priv, "test-build")
	return &evidenceSetup{ev: repo, keys: map[string]ed25519.PublicKey{goauth.ReceiptKeyID(pub): pub}}
}

// publishedReady marks p as the seller's publish does (C4): READY, published, preview_hash set.
func (f *previewJobFixture) publishedReady(p *entity.Preview, public []byte) *entity.Preview {
	f.previews.mu.Lock()
	defer f.previews.mu.Unlock()
	s := f.previews.byID[p.ID]
	s.Status, s.Published = entity.PreviewReady, true
	now := time.Now().UTC()
	s.PublishedAt = &now
	var approved []entity.PreviewPage
	for i := range s.Pages {
		s.Pages[i].Status = entity.PageApproved
		approved = append(approved, s.Pages[i])
	}
	if public != nil {
		s.PublicGraph, s.PreviewHash = public, previewHashGraph(public)
	} else {
		s.PreviewHash = previewHashPages(approved)
	}
	if s.RenderedAt == nil {
		s.RenderedAt = &now
	}
	return clonePreview(s)
}

func (e *evidenceSetup) renderClaims(t *testing.T, assetID uuid.UUID) []*evidence.Claims {
	t.Helper()
	var out []*evidence.Claims
	for _, r := range e.ev.receipts[assetID] {
		if r.Level != entity.LevelRender {
			continue
		}
		c, err := evidence.Verify(e.keys, r.JWS)
		if err != nil {
			t.Fatal(err)
		}
		out = append(out, c)
	}
	return out
}

func TestIssueRender_BindsEveryField(t *testing.T) {
	f := newPreviewJobFixture(t)
	e := f.withEvidence()
	a, p := f.rendered(t, 2)
	p = f.publishedReady(p, nil)
	if _, err := f.run(t, p, PreviewActionReceipt); err != nil {
		t.Fatal(err)
	}
	cs := e.renderClaims(t, a.ID)
	if len(cs) != 1 {
		t.Fatalf("%d render receipts", len(cs))
	}
	c := cs[0]
	r := c.Render
	if c.Level != entity.LevelRender || c.Subject.AssetID != a.ID.String() || c.Subject.Version != p.BundleVersion || c.Subject.ContentHash != a.ContentHash || r == nil {
		t.Fatalf("%+v", c)
	}
	if r.PreviewID != p.ID.String() || r.Strategy != entity.PreviewImages || r.PreviewHash != p.PreviewHash || len(r.Sources) != 2 || len(r.Outputs) != 2 ||
		r.Sources[0].Path != p.Pages[0].SourcePath || r.Sources[0].SHA256 != p.Pages[0].SourceSHA256 || r.Sources[0].Size != p.Pages[0].SourceSize ||
		r.Outputs[1].LgSHA256 != p.Pages[1].LgSHA256 || r.Renderer.Build != "test-build" || r.RenderedAt == "" ||
		r.Watermark.Policy != imaging.WatermarkPolicy || r.Watermark.Opacity != imaging.WatermarkOpacity || r.Watermark.Text != previewLabel(a.ID) {
		t.Fatalf("%+v", r)
	}
	if want := previewHashPages(p.Pages); r.PreviewHash != want {
		t.Fatalf("preview hash %s, want %s", r.PreviewHash, want)
	}
}

func TestIssueRender_Duplicate_OneReceipt(t *testing.T) {
	f := newPreviewJobFixture(t)
	e := f.withEvidence()
	a, p := f.rendered(t, 1)
	p = f.publishedReady(p, nil)
	f.run(t, p, PreviewActionReceipt)
	f.run(t, p, PreviewActionReceipt)
	if n := len(e.renderClaims(t, a.ID)); n != 1 {
		t.Fatalf("%d receipts", n)
	}
}

func TestIssueRender_EvidenceOff_NoReceipt(t *testing.T) {
	f := newPreviewJobFixture(t) // no Evidence set
	_, p := f.rendered(t, 1)
	p = f.publishedReady(p, nil)
	if _, err := f.run(t, p, PreviewActionReceipt); err != nil {
		t.Fatal(err)
	}
}

func TestIssueRender_Unpublished_BeforeIssue_NoReceipt(t *testing.T) {
	f := newPreviewJobFixture(t)
	e := f.withEvidence()
	a, p := f.rendered(t, 1)
	p = f.publishedReady(p, nil)
	f.previews.mu.Lock()
	f.previews.byID[p.ID].Published = false // the seller unpublished before the worker got to it
	f.previews.mu.Unlock()
	f.run(t, p, PreviewActionReceipt)
	if n := len(e.renderClaims(t, a.ID)); n != 0 {
		t.Fatalf("%d receipts for an unpublished preview", n)
	}
}

func TestIssueRender_Workflow_BindsSourceAndGraph_NoSecrets(t *testing.T) {
	f := newPreviewJobFixture(t)
	e := f.withEvidence()
	a := f.sealedBundle(t, [][2]string{{"flow.json", string(secretWorkflow())}})
	p, _ := f.run(t, f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json"), PreviewActionRender)
	var g Graph
	_ = json.Unmarshal(p.Graph, &g)
	public, _ := json.Marshal(g.WithLabels(entity.LabelsGeneric))
	p = f.publishedReady(p, public)
	f.run(t, p, PreviewActionReceipt)
	cs := e.renderClaims(t, a.ID)
	if len(cs) != 1 {
		t.Fatalf("%d receipts", len(cs))
	}
	r := cs[0].Render
	if len(r.Sources) != 1 || r.Sources[0].Path != "flow.json" || r.Sources[0].SHA256 != sha256Hex(secretWorkflow()) ||
		r.Sources[0].Size != int64(len(secretWorkflow())) || r.GraphSHA256 != sha256Hex(public) || r.PreviewHash != previewHashGraph(public) || r.Watermark.Policy != "none" {
		t.Fatalf("%+v", r)
	}
	for _, rec := range e.ev.receipts[a.ID] {
		payload := rec.JWS
		for _, s := range plantedSecrets {
			if strings.Contains(payload, s) {
				t.Fatalf("secret %q in the receipt", s)
			}
		}
	}
}

// childVersion uploads and seals a new version of parent owned by owner.
func (f *previewJobFixture) childVersion(t *testing.T, parent *entity.Asset, owner uuid.UUID) *entity.Asset {
	t.Helper()
	id, err := f.upload(t, owner, makeZip(t, imageEntries(t, 5), time.Time{}), func(in *CreateInput) { in.ParentAssetID = &parent.ID })
	if err != nil {
		t.Fatal(err)
	}
	if err := f.status.ApplyDetection(context.Background(), detection(t, id, "PASS")); err != nil {
		t.Fatal(err)
	}
	if err := f.worker.Finalize(context.Background(), job(id)); err != nil {
		t.Fatal(err)
	}
	return f.repo.byID[id]
}

// deliverSupersede hands every asset.preview supersede the worker queued to the job.
func (f *previewJobFixture) deliverSupersede(t *testing.T) int {
	t.Helper()
	n := 0
	for _, e := range f.repo.outbox {
		if e.RoutingKey != TopicAssetPreview {
			continue
		}
		b, _ := json.Marshal(e.Payload)
		if !strings.Contains(string(b), `"supersede"`) {
			continue
		}
		n++
		if err := f.job.Handle(context.Background(), b); err != nil {
			t.Fatal(err)
		}
	}
	return n
}

func TestSupersede_ChildSealed_ParentPreviewsFailedAndUnpublished(t *testing.T) {
	f := newPreviewJobFixture(t)
	f.worker.PreviewEnabled = true
	keys := &fakePreviewKeys{}
	f.job.Keys = keys
	parent, p := f.rendered(t, 1)
	p = f.publishedReady(p, nil)
	w := f.preview(parent, entity.PreviewWorkflow, entity.PreviewQueued, "x.json")
	f.childVersion(t, parent, parent.OwnerID)
	if n := f.deliverSupersede(t); n != 1 {
		t.Fatalf("%d supersede events", n)
	}
	for _, id := range []uuid.UUID{p.ID, w.ID} {
		got, _ := f.previews.Get(context.Background(), id)
		if got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrSuperseded || got.Published {
			t.Fatalf("%+v", got)
		}
	}
	if len(keys.revoked) != 2 {
		t.Fatalf("revoked %v", keys.revoked)
	}
}

func TestSupersede_FlagOff_NothingQueued(t *testing.T) {
	f := newPreviewJobFixture(t)
	parent, _ := f.rendered(t, 1)
	f.childVersion(t, parent, parent.OwnerID)
	if n := f.deliverSupersede(t); n != 0 {
		t.Fatalf("%d supersede events with previews off", n)
	}
}

func TestSupersede_OtherOwnerParent_Untouched(t *testing.T) {
	f := newPreviewJobFixture(t)
	parent, p := f.rendered(t, 1)
	body, _ := json.Marshal(map[string]any{"action": PreviewActionSupersede, "asset_id": parent.ID, "child_id": uuid.New()})
	if err := f.job.Handle(context.Background(), body); err != nil {
		t.Fatal(err)
	}
	other := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), ParentAssetID: &parent.ID}
	f.repo.byID[other.ID] = other
	body, _ = json.Marshal(map[string]any{"action": PreviewActionSupersede, "asset_id": parent.ID, "child_id": other.ID})
	if err := f.job.Handle(context.Background(), body); err != nil {
		t.Fatal(err)
	}
	got, _ := f.previews.Get(context.Background(), p.ID)
	if got.Status != entity.PreviewModerating {
		t.Fatalf("superseded by an unknown or foreign child: %+v", got)
	}
}

func TestSweep_PendingPages_AskedAgain(t *testing.T) {
	f := newPreviewJobFixture(t)
	f.job.RetryAfter = time.Minute
	_, p := f.rendered(t, 2)
	before := len(f.moderateEvents())
	f.job.now = func() time.Time { return time.Now().Add(2 * time.Minute) }
	if _, err := f.job.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := len(f.moderateEvents()) - before; got != 2 {
		t.Fatalf("%d pages asked again", got)
	}
	if _, err := f.job.Sweep(context.Background()); err != nil { // asked just now: not again
		t.Fatal(err)
	}
	if got := len(f.moderateEvents()) - before; got != 2 {
		t.Fatalf("asked again too soon: %d", got)
	}
	_ = p
}

func TestSweep_StuckRendering_RequeuedMax3(t *testing.T) {
	f := newPreviewJobFixture(t)
	f.job.StuckAfter = time.Minute
	a := f.sealedBundle(t, imageEntries(t, 1))
	p := f.preview(a, entity.PreviewImages, entity.PreviewRendering, "shots/00.png")
	gaveUp := previewFailures(t, "images", "INTERNAL")
	later := time.Now()
	for attempt := 1; attempt <= 3; attempt++ {
		later = later.Add(2 * time.Minute)
		f.job.now = func() time.Time { return later }
		f.previews.mu.Lock()
		f.previews.byID[p.ID].Attempt = attempt
		f.previews.byID[p.ID].UpdatedAt = later.Add(-2 * time.Minute)
		f.previews.mu.Unlock()
		if _, err := f.job.Sweep(context.Background()); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := f.previews.Get(context.Background(), p.ID)
	if got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrInternal {
		t.Fatalf("%+v", got)
	}
	if n := strings.Count(strings.Join(f.previews.previewEvents(), ","), PreviewActionRender); n != 2 {
		t.Fatalf("%d render re-queues, want 2 before failing", n)
	}
	if d := previewFailures(t, "images", "INTERNAL") - gaveUp; d != 1 {
		t.Fatalf("giving up counted %v times, want 1", d)
	}
}

func TestSweep_SelectingOver24h_Expired(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 1))
	p := f.preview(a, entity.PreviewImages, entity.PreviewSelecting)
	f.job.now = func() time.Time { return time.Now().Add(25 * time.Hour) }
	if _, err := f.job.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	got, _ := f.previews.Get(context.Background(), p.ID)
	if got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrSelectionExpired {
		t.Fatalf("%+v", got)
	}
}

func TestSweep_OldAttemptObjectsDeleted(t *testing.T) {
	f := newPreviewJobFixture(t)
	entries := imageEntries(t, 2)
	a := f.sealedBundle(t, entries)
	uc := NewPreviewUsecase(f.repo, f.previews, true)
	p := f.preview(a, entity.PreviewImages, entity.PreviewScanning)
	p, _ = f.run(t, p, PreviewActionScan) // attempt 1: candidates
	if !f.object(p, 1, "cand-00.jpg") {
		t.Fatal("no candidate")
	}
	if _, err := uc.Select(context.Background(), a.OwnerID, a.ID, p.ID, []string{entries[0][0]}); err != nil {
		t.Fatal(err)
	}
	p, _ = f.run(t, p, PreviewActionRender) // attempt 2: pages
	if _, err := f.job.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	if f.object(p, 1, "cand-00.jpg") || f.object(p, 1, "cand-01.jpg") || !f.object(p, 2, "01-lg.jpg") {
		t.Fatal("old attempt kept or current lost")
	}
	if len(p.Candidates) != 0 {
		t.Fatalf("candidate rows kept after the selection: %+v", p.Candidates)
	}
	// A failed preview loses every object.
	f.verdict(t, p, p.Pages[0], "nsfw")
	if _, err := f.job.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	if f.object(p, 2, "01-thumb.jpg") {
		t.Fatal("failed preview objects kept")
	}
}

func TestSweep_ViewsOlderThan90Days_Deleted(t *testing.T) {
	f := newPreviewJobFixture(t)
	old, fresh := uuid.New(), uuid.New()
	f.previews.views = map[uuid.UUID]time.Time{old: time.Now().Add(-91 * 24 * time.Hour), fresh: time.Now().Add(-89 * 24 * time.Hour)}
	if _, err := f.job.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	if _, ok := f.previews.views[old]; ok {
		t.Fatal("91-day-old view kept")
	}
	if _, ok := f.previews.views[fresh]; !ok {
		t.Fatal("89-day-old view deleted")
	}
}
