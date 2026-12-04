package usecase

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

var siteKey = []byte("0123456789abcdef0123456789abcdef")

const siteURL = "https://*.provaspace.me/"

type siteSessionFixture struct {
	*previewJobFixture
	uc    *PreviewUsecase
	asset *entity.Asset
	p     *entity.Preview
}

// newSiteSessionFixture: a listed asset with a packaged site, published unless draft.
func newSiteSessionFixture(t *testing.T, publish bool) *siteSessionFixture {
	t.Helper()
	ctx := context.Background()
	f := newPreviewJobFixture(t)
	a, p := f.sitePreview(t, siteBundle(), "dist/")
	if _, err := f.run(t, p, PreviewActionRender); err != nil {
		t.Fatal(err)
	}
	a.SaleStatus = entity.SaleListed
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithSite(true).WithServing(newMemKeys(), f.pipeline.store, mediaBucket).
		WithSiteSessions(f.pipeline.store, sitesBucket, siteKey, siteURL)
	p, _ = f.previews.Get(ctx, p.ID)
	if publish {
		if _, err := uc.Publish(ctx, a.OwnerID, a.ID, p.ID, p.OutputHash, ""); err != nil {
			t.Fatal(err)
		}
		p, _ = f.previews.Get(ctx, p.ID)
	}
	return &siteSessionFixture{previewJobFixture: f, uc: uc, asset: a, p: p}
}

func (s *siteSessionFixture) markers() []string {
	var out []string
	for k := range s.pipeline.store.objects {
		if rest, ok := strings.CutPrefix(k, sitesBucket+"/"+siteLivePrefix(s.p.ID)); ok {
			out = append(out, rest)
		}
	}
	return out
}

func (s *siteSessionFixture) outcomes() []string {
	var out []string
	for _, r := range s.previews.siteViews {
		out = append(out, r.outcome)
	}
	return out
}

func TestSiteSession_Published_LabelMarkerAndView(t *testing.T) {
	s := newSiteSessionFixture(t, true)
	buyer := uuid.New()
	u, exp, err := s.uc.SiteSession(context.Background(), buyer, false, s.asset.ID, s.p.ID)
	if err != nil {
		t.Fatal(err)
	}
	label, ok := strings.CutPrefix(u, "https://")
	label, ok2 := strings.CutSuffix(label, ".provaspace.me/")
	if !ok || !ok2 {
		t.Fatalf("url %q", u)
	}
	g, err := site.ParseLabel(siteKey, label, time.Now())
	if err != nil || g.PreviewID != s.p.ID || int(g.Publication) != s.p.Publication || !g.Expires.Equal(exp.Truncate(time.Second)) ||
		exp.Sub(time.Now()) > 15*time.Minute || exp.Sub(time.Now()) < 14*time.Minute {
		t.Fatalf("grant %+v %v exp %v", g, err, exp)
	}
	m := s.markers()
	if len(m) != 1 || m[0] != "1" || string(s.pipeline.store.objects[sitesBucket+"/"+siteLivePrefix(s.p.ID)+"1"]) != "1" {
		t.Fatalf("markers %v", m)
	}
	if got := s.outcomes(); len(got) != 1 || got[0] != "opened" || *s.previews.siteViews[0].account != buyer {
		t.Fatalf("views %v", got)
	}
}

func TestSiteSession_UnpublishedReady_OwnerAndModeratorOnly(t *testing.T) {
	s := newSiteSessionFixture(t, false)
	ctx := context.Background()
	if _, _, err := s.uc.SiteSession(ctx, uuid.New(), false, s.asset.ID, s.p.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("buyer before publish: %v", err)
	}
	if _, _, err := s.uc.SiteSession(ctx, s.asset.OwnerID, false, s.asset.ID, s.p.ID); err != nil {
		t.Fatalf("owner review: %v", err)
	}
	if _, _, err := s.uc.SiteSession(ctx, uuid.New(), true, s.asset.ID, s.p.ID); err != nil {
		t.Fatalf("moderator review: %v", err)
	}
}

func TestSiteSession_FlagOff_404AndRefusedFlagLogged(t *testing.T) {
	s := newSiteSessionFixture(t, true)
	s.uc.WithSite(false)
	if _, _, err := s.uc.SiteSession(context.Background(), uuid.New(), false, s.asset.ID, s.p.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("%v", err)
	}
	if got := s.outcomes(); len(got) != 1 || got[0] != "refused_flag" || len(s.markers()) != 0 {
		t.Fatalf("views %v markers %v", got, s.markers())
	}
}

func TestSiteSession_DailyQuota_429AndLogged_OwnerExempt(t *testing.T) {
	s := newSiteSessionFixture(t, true)
	ctx := context.Background()
	buyer := uuid.New()
	for i := 0; i < siteSessionDailyQuota; i++ {
		if _, _, err := s.uc.SiteSession(ctx, buyer, false, s.asset.ID, s.p.ID); err != nil {
			t.Fatalf("session %d: %v", i, err)
		}
	}
	if _, _, err := s.uc.SiteSession(ctx, buyer, false, s.asset.ID, s.p.ID); !errors.Is(err, ErrSiteQuota) {
		t.Fatalf("over quota: %v", err)
	}
	if got := s.outcomes(); got[len(got)-1] != "refused_quota" {
		t.Fatalf("last outcome %v", got[len(got)-1])
	}
	if _, _, err := s.uc.SiteSession(ctx, uuid.New(), false, s.asset.ID, s.p.ID); err != nil {
		t.Fatalf("another buyer: %v", err)
	}
	for i := 0; i < siteSessionDailyQuota+2; i++ {
		if _, _, err := s.uc.SiteSession(ctx, s.asset.OwnerID, false, s.asset.ID, s.p.ID); err != nil {
			t.Fatalf("owner %d: %v", i, err)
		}
	}
}

func TestSiteSession_NotASiteOrGone_404(t *testing.T) {
	s := newSiteSessionFixture(t, true)
	ctx := context.Background()
	if _, _, err := s.uc.SiteSession(ctx, uuid.New(), false, uuid.New(), s.p.ID); err == nil {
		t.Fatal("other asset")
	}
	if err := s.uc.Disable(ctx, uuid.New(), s.asset.ID, s.p.ID, "abusive page"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.uc.SiteSession(ctx, uuid.New(), true, s.asset.ID, s.p.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("disabled: %v", err)
	}
	img := newServingFixture(t)
	img.uc.WithSite(true).WithSiteSessions(img.pipeline.store, sitesBucket, siteKey, siteURL)
	if _, _, err := img.uc.SiteSession(ctx, uuid.New(), false, img.asset.ID, img.p.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("image preview: %v", err)
	}
}

// Review Focus 4: publish, unpublish, disable, delete and supersede stop every label at once.
func TestSiteSession_StateChangesDeleteMarkers(t *testing.T) {
	ctx := context.Background()
	for name, stop := range map[string]func(s *siteSessionFixture) error{
		"unpublish": func(s *siteSessionFixture) error {
			_, err := s.uc.Unpublish(ctx, s.asset.OwnerID, s.asset.ID, s.p.ID)
			return err
		},
		"disable": func(s *siteSessionFixture) error {
			return s.uc.Disable(ctx, uuid.New(), s.asset.ID, s.p.ID, "abusive page")
		},
		"delete": func(s *siteSessionFixture) error { return s.uc.Delete(ctx, s.asset.OwnerID, s.asset.ID, s.p.ID) },
	} {
		s := newSiteSessionFixture(t, true)
		if _, _, err := s.uc.SiteSession(ctx, uuid.New(), false, s.asset.ID, s.p.ID); err != nil || len(s.markers()) != 1 {
			t.Fatalf("%s: session %v markers %v", name, err, s.markers())
		}
		if err := stop(s); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if m := s.markers(); len(m) != 0 {
			t.Fatalf("%s: markers left %v", name, m)
		}
	}
	// publishing again moves publication: the owner's review label of the draft dies too
	s := newSiteSessionFixture(t, false)
	if _, _, err := s.uc.SiteSession(ctx, s.asset.OwnerID, false, s.asset.ID, s.p.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Publish(ctx, s.asset.OwnerID, s.asset.ID, s.p.ID, s.p.OutputHash, ""); err != nil {
		t.Fatal(err)
	}
	if m := s.markers(); len(m) != 0 {
		t.Fatalf("publish left the review marker %v", m)
	}
}

func TestSiteSession_SupersedeDeletesMarkers(t *testing.T) {
	ctx := context.Background()
	s := newSiteSessionFixture(t, true)
	if _, _, err := s.uc.SiteSession(ctx, uuid.New(), false, s.asset.ID, s.p.ID); err != nil {
		t.Fatal(err)
	}
	child := *s.asset
	child.ID, child.ParentAssetID, child.Version = uuid.New(), &s.asset.ID, 2
	s.repo.byID[child.ID] = &child
	body := []byte(`{"action":"supersede","asset_id":"` + s.asset.ID.String() + `","child_id":"` + child.ID.String() + `"}`)
	if err := s.job.Handle(ctx, body); err != nil {
		t.Fatal(err)
	}
	if m := s.markers(); len(m) != 0 {
		t.Fatalf("markers left after supersede %v", m)
	}
}

// putHook unpublishes the preview while its marker is being written: the session must not hand out
// a label for a publication that is already gone, and must not leave that marker behind.
type putHook struct {
	SiteStore
	before func()
}

func (h putHook) Put(ctx context.Context, bucket, key string, r io.Reader) error {
	if h.before != nil {
		h.before()
	}
	return h.SiteStore.Put(ctx, bucket, key, r)
}

func TestSiteSession_PublicationMovesMeanwhile_NoLabelNoMarker(t *testing.T) {
	ctx := context.Background()
	s := newSiteSessionFixture(t, true)
	once := false
	s.uc.WithSiteSessions(putHook{SiteStore: s.pipeline.store, before: func() {
		if !once {
			once = true
			_, _ = s.previews.Unpublish(ctx, s.p.ID)
		}
	}}, sitesBucket, siteKey, siteURL)
	if _, _, err := s.uc.SiteSession(ctx, uuid.New(), false, s.asset.ID, s.p.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("%v", err)
	}
	if m := s.markers(); len(m) != 0 {
		t.Fatalf("marker of a dead publication left %v", m)
	}
}
