package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

type previewFixture struct {
	assets   *fakeAssetRepo
	previews *fakePreviewRepo
	uc       *PreviewUsecase
	owner    uuid.UUID
	asset    *entity.Asset
}

// newPreviewFixture: one sealed asset whose stored tree holds 3 images and an n8n-looking JSON.
func newPreviewFixture(t *testing.T, enabled bool) *previewFixture {
	t.Helper()
	f := &previewFixture{assets: newFakeAssetRepo(), previews: newFakePreviewRepo(), owner: uuid.New()}
	raw, err := json.Marshal(Preview{Tree: []PreviewEntry{
		{Path: "README.md", Size: 20}, {Path: "flow.json", Size: 900}, {Path: `shots\a.png`, Size: 100},
		{Path: "shots/b.jpg", Size: 100}, {Path: "shots/c.webp", Size: 100},
	}})
	if err != nil {
		t.Fatal(err)
	}
	f.asset = &entity.Asset{ID: uuid.New(), OwnerID: f.owner, ContentHash: "ab" + fmt.Sprintf("%062d", 1), Status: entity.StatusPassed,
		Version: 1, OriginalKey: "originals/x", Preview: raw}
	f.assets.byID[f.asset.ID] = f.asset
	f.uc = NewPreviewUsecase(f.assets, f.previews, enabled)
	return f
}

func (f *previewFixture) create(t *testing.T, strategy, source string) *entity.Preview {
	t.Helper()
	p, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, strategy, source, false)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// scanned moves an images preview to SELECTING with the given candidates, as the worker would.
func (f *previewFixture) scanned(p *entity.Preview, paths ...string) {
	f.previews.mu.Lock()
	defer f.previews.mu.Unlock()
	stored := f.previews.byID[p.ID]
	stored.Status = entity.PreviewSelecting
	for i, path := range paths {
		stored.Candidates = append(stored.Candidates, entity.PreviewCandidate{K: i, SourcePath: path, W: 10, H: 10})
	}
}

func TestOptions_NotOwner_404(t *testing.T) {
	f := newPreviewFixture(t, true)
	if _, err := f.uc.Options(context.Background(), uuid.New(), f.asset.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
	opts, err := f.uc.Options(context.Background(), f.owner, f.asset.ID)
	if err != nil {
		t.Fatal(err)
	}
	if img := option(opts, entity.PreviewImages); img.Count != 3 || !slices.Contains(img.SourcePaths, "shots/a.png") {
		t.Fatalf("%+v", opts)
	}
}

func TestCreate_Images_StartsScanning_NothingSelected(t *testing.T) {
	f := newPreviewFixture(t, true)
	p := f.create(t, entity.PreviewImages, "")
	if p.Status != entity.PreviewScanning || len(p.Selection) != 0 || p.ContentHash != f.asset.ContentHash ||
		p.BundleVersion != 1 || p.RequestedBy != f.owner || p.Attempt != 0 {
		t.Fatalf("%+v", p)
	}
	if got := f.previews.previewEvents(); !slices.Equal(got, []string{"scan"}) {
		t.Fatalf("events %v", got)
	}
}

func TestCreate_Workflow_NeedsSourcePath(t *testing.T) {
	f := newPreviewFixture(t, true)
	for _, src := range []string{"", "README.md", "shots/a.png", "../flow.json"} {
		if _, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, entity.PreviewWorkflow, src, false); !errors.Is(err, ErrSelectionInvalid) {
			t.Fatalf("%q: err = %v", src, err)
		}
	}
	p := f.create(t, entity.PreviewWorkflow, "flow.json")
	if p.Status != entity.PreviewQueued || !slices.Equal(p.Selection, []string{"flow.json"}) {
		t.Fatalf("%+v", p)
	}
	if got := f.previews.previewEvents(); !slices.Equal(got, []string{"render"}) {
		t.Fatalf("events %v", got)
	}
}

func TestCreate_UnknownStrategy_NotPreviewable(t *testing.T) {
	f := newPreviewFixture(t, true)
	if _, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, "pdf", "", false); !errors.Is(err, ErrNotPreviewable) {
		t.Fatalf("err = %v", err)
	}
}

func TestCreate_Twice_409(t *testing.T) {
	f := newPreviewFixture(t, true)
	f.create(t, entity.PreviewImages, "")
	if _, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, entity.PreviewImages, "", false); !errors.Is(err, ErrPreviewExists) {
		t.Fatalf("err = %v", err)
	}
	f.create(t, entity.PreviewWorkflow, "flow.json") // another strategy is fine
}

func TestCreate_NotSealed_422(t *testing.T) {
	for _, mutate := range []func(a *entity.Asset){
		func(a *entity.Asset) { a.OriginalKey = "" },
		func(a *entity.Asset) { a.Status = entity.StatusHold },
		func(a *entity.Asset) { a.Status = entity.StatusDetecting },
		func(a *entity.Asset) { a.Preview = nil },
	} {
		f := newPreviewFixture(t, true)
		mutate(f.asset)
		if _, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, entity.PreviewImages, "", false); !errors.Is(err, ErrNotPreviewable) {
			t.Fatalf("err = %v", err)
		}
	}
	f := newPreviewFixture(t, true)
	f.asset.Status = entity.StatusRegistered
	f.create(t, entity.PreviewImages, "")
}

func TestCreate_NoImages_NotPreviewable(t *testing.T) {
	f := newPreviewFixture(t, true)
	raw, _ := json.Marshal(Preview{Tree: []PreviewEntry{{Path: "main.go", Size: 10}}})
	f.asset.Preview = raw
	if _, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, entity.PreviewImages, "", false); !errors.Is(err, ErrNotPreviewable) {
		t.Fatalf("err = %v", err)
	}
}

func TestCreate_FlagOff_404(t *testing.T) {
	f := newPreviewFixture(t, false)
	if _, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, entity.PreviewImages, "", false); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
	if _, err := f.uc.Options(context.Background(), f.owner, f.asset.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
	if len(f.previews.events) != 0 {
		t.Fatal("event queued with the flag off")
	}
}

func TestCreate_RateLimit20PerDay(t *testing.T) {
	f := newPreviewFixture(t, true)
	for i := 0; i < 20; i++ {
		f.previews.byID[uuid.New()] = &entity.Preview{RequestedBy: f.owner, AssetID: uuid.New(), Status: entity.PreviewFailed, CreatedAt: f.uc.now().Add(-23 * time.Hour)}
	}
	if _, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, entity.PreviewImages, "", false); !errors.Is(err, ErrPreviewQuota) {
		t.Fatalf("err = %v", err)
	}
}

func TestSelect_Empty_Or13_422(t *testing.T) {
	f := newPreviewFixture(t, true)
	p := f.create(t, entity.PreviewImages, "")
	var many []string
	for i := 0; i < 13; i++ {
		many = append(many, fmt.Sprintf("img/%02d.png", i))
	}
	f.scanned(p, many...)
	for _, sel := range [][]string{nil, {}, many, {"img/00.png", "img/00.png"}} {
		if _, err := f.uc.Select(context.Background(), f.owner, f.asset.ID, p.ID, sel); !errors.Is(err, ErrSelectionInvalid) {
			t.Fatalf("%v: err = %v", sel, err)
		}
	}
	got, err := f.uc.Select(context.Background(), f.owner, f.asset.ID, p.ID, many[:12])
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != entity.PreviewQueued || !slices.Equal(got.Selection, many[:12]) {
		t.Fatalf("%+v", got)
	}
	if ev := f.previews.previewEvents(); !slices.Equal(ev, []string{"scan", "render"}) {
		t.Fatalf("events %v", ev)
	}
}

func TestSelect_NotACandidate_422(t *testing.T) {
	f := newPreviewFixture(t, true)
	p := f.create(t, entity.PreviewImages, "")
	f.scanned(p, "shots/a.png")
	if _, err := f.uc.Select(context.Background(), f.owner, f.asset.ID, p.ID, []string{"shots/b.jpg"}); !errors.Is(err, ErrSelectionInvalid) {
		t.Fatalf("err = %v", err)
	}
}

func TestSelect_NotSelecting_409(t *testing.T) {
	f := newPreviewFixture(t, true)
	p := f.create(t, entity.PreviewImages, "") // still SCANNING
	if _, err := f.uc.Select(context.Background(), f.owner, f.asset.ID, p.ID, []string{"shots/a.png"}); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("err = %v", err)
	}
}

func TestSelect_OtherOwnerOrAsset_404(t *testing.T) {
	f := newPreviewFixture(t, true)
	p := f.create(t, entity.PreviewImages, "")
	f.scanned(p, "shots/a.png")
	if _, err := f.uc.Select(context.Background(), uuid.New(), f.asset.ID, p.ID, []string{"shots/a.png"}); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
	other := &entity.Asset{ID: uuid.New(), OwnerID: f.owner}
	f.assets.byID[other.ID] = other
	if _, err := f.uc.Select(context.Background(), f.owner, other.ID, p.ID, []string{"shots/a.png"}); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("wrong asset: %v", err)
	}
}
