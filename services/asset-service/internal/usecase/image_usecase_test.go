package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

type imageFixture struct {
	u     *ImageUsecase
	repo  *fakeAssetRepo
	store *fakeStore
	cache *memCache
	owner uuid.UUID
	asset *entity.Asset
	now   time.Time
}

func newImageFixture(t *testing.T, sale string) *imageFixture {
	t.Helper()
	repo, store, cache := newFakeAssetRepo(), newFakeStore(), &memCache{data: map[string][]byte{}}
	f := &imageFixture{repo: repo, store: store, cache: cache, owner: uuid.New(),
		now: time.Date(2026, 11, 3, 10, 0, 0, 0, time.UTC)}
	f.asset = &entity.Asset{ID: uuid.New(), OwnerID: f.owner, Status: entity.StatusRegistered, SaleStatus: sale,
		Images: []entity.AssetImage{}}
	if err := repo.Create(context.Background(), f.asset, "test"); err != nil {
		t.Fatal(err)
	}
	f.u = NewImageUsecase(repo, store, ImageBuckets{Staging: "asset-staging", Media: "asset-media"}, cache, 5*time.Minute)
	f.u.now = func() time.Time { return f.now }
	return f
}

func testPNG(t *testing.T, w, h int) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, w, h))); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// upload stages data like the browser PUT would and completes it.
func (f *imageFixture) upload(t *testing.T, data []byte) (uuid.UUID, *entity.Asset, error) {
	t.Helper()
	up, err := f.u.Start(context.Background(), f.owner, f.asset.ID)
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	f.store.objects["asset-staging/"+stagingImageKey(f.asset.ID, up.ImageID)] = data
	a, err := f.u.Complete(context.Background(), f.owner, f.asset.ID, up.ImageID)
	return up.ImageID, a, err
}

func (f *imageFixture) mustUpload(t *testing.T) uuid.UUID {
	t.Helper()
	id, _, err := f.upload(t, testPNG(t, 800, 600))
	if err != nil {
		t.Fatalf("upload: %v", err)
	}
	return id
}

func (f *imageFixture) moderated(t *testing.T, imageID uuid.UUID, verdict string) error {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"ref_id": imageID, "parent_id": f.asset.ID, "kind": "asset", "verdict": verdict, "score": 0.5})
	return f.u.HandleModerated(context.Background(), b)
}

func (f *imageFixture) stored() *entity.Asset { return f.repo.byID[f.asset.ID] }

func (f *imageFixture) events(key string) []map[string]any {
	var out []map[string]any
	for _, e := range f.repo.outbox {
		if e.RoutingKey == key {
			out = append(out, e.Payload.(map[string]any))
		}
	}
	return out
}

func TestImageComplete_ValidPNG_PendingStoresTwoVariantsAndEnqueuesModerate(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	id, a, err := f.upload(t, testPNG(t, 3000, 2000))
	if err != nil {
		t.Fatal(err)
	}
	if len(a.Images) != 1 || a.Images[0].ID != id || a.Images[0].Status != entity.ImagePending ||
		a.Images[0].W != 1600 || a.Images[0].H != 1067 || !a.Images[0].RequestedAt.Equal(f.now) {
		t.Fatalf("images = %+v", a.Images)
	}
	for _, size := range []string{"thumb", "lg"} {
		if _, ok := f.store.objects["asset-media/"+mediaImageKey(f.asset.ID, id, size)]; !ok {
			t.Errorf("%s variant not stored", size)
		}
	}
	if _, ok := f.store.objects["asset-staging/"+stagingImageKey(f.asset.ID, id)]; ok {
		t.Error("staging object not deleted")
	}
	ev := f.events(TopicImageModerate)
	if len(ev) != 1 {
		t.Fatalf("image.moderate events = %d", len(ev))
	}
	if ev[0]["kind"] != "asset" || ev[0]["ref_id"] != id || ev[0]["parent_id"] != f.asset.ID ||
		!strings.Contains(ev[0]["image_url"].(string), "asset-media/"+mediaImageKey(f.asset.ID, id, "thumb")) {
		t.Errorf("moderate payload = %v", ev[0])
	}
	if f.repo.outbox[0].Exchange != repository.ExchangePlatformEvents {
		t.Errorf("exchange = %s", f.repo.outbox[0].Exchange)
	}
}

func TestImageComplete_ListedAsset_NoAssetUpdatedWhilePending(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	f.mustUpload(t)
	if n := len(f.events(TopicAssetUpdated)); n != 0 {
		t.Errorf("asset.updated events = %d, want 0 while pending", n)
	}
	if f.cache.ver != 0 {
		t.Error("cache invalidated for a pending image")
	}
}

func TestApplyModeration_SafeOnListedAsset_ApprovedEnqueuesAssetUpdatedAndInvalidates(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	id := f.mustUpload(t)
	if err := f.moderated(t, id, "safe"); err != nil {
		t.Fatal(err)
	}
	if st := f.stored().Images[0].Status; st != entity.ImageApproved {
		t.Fatalf("status = %s", st)
	}
	ev := f.events(TopicAssetUpdated)
	if len(ev) != 1 || ev[0]["asset_id"] != f.asset.ID {
		t.Fatalf("asset.updated = %v", ev)
	}
	if fields, _ := ev[0]["changed_fields"].([]string); len(fields) != 1 || fields[0] != "images" {
		t.Errorf("changed_fields = %v", ev[0]["changed_fields"])
	}
	if f.cache.ver != 1 {
		t.Errorf("cache invalidations = %d, want 1", f.cache.ver)
	}
}

func TestApplyModeration_SafeOnDraftAsset_ApprovedNoAssetUpdated(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	id := f.mustUpload(t)
	if err := f.moderated(t, id, "safe"); err != nil {
		t.Fatal(err)
	}
	if f.stored().Images[0].Status != entity.ImageApproved || len(f.events(TopicAssetUpdated)) != 0 {
		t.Fatalf("images %+v, asset.updated %d", f.stored().Images, len(f.events(TopicAssetUpdated)))
	}
}

func TestApplyModeration_NSFW_RejectedAndObjectsDeleted(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	id := f.mustUpload(t)
	if err := f.moderated(t, id, "nsfw"); err != nil {
		t.Fatal(err)
	}
	if st := f.stored().Images[0].Status; st != entity.ImageRejected {
		t.Fatalf("status = %s", st)
	}
	for _, size := range []string{"thumb", "lg"} {
		if _, ok := f.store.objects["asset-media/"+mediaImageKey(f.asset.ID, id, size)]; ok {
			t.Errorf("%s still stored", size)
		}
	}
	if n := len(f.events(TopicAssetUpdated)); n != 0 {
		t.Errorf("asset.updated = %d for a never-public image", n)
	}
}

func TestApplyModeration_Error_StaysPending(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	id := f.mustUpload(t)
	for _, v := range []string{"error", "maybe", ""} {
		if err := f.moderated(t, id, v); err != nil {
			t.Fatal(err)
		}
	}
	if st := f.stored().Images[0].Status; st != entity.ImagePending {
		t.Fatalf("status = %s, want pending", st)
	}
	if _, ok := f.store.objects["asset-media/"+mediaImageKey(f.asset.ID, id, "thumb")]; !ok {
		t.Error("thumb deleted on an error verdict")
	}
}

func TestApplyModeration_SecondResult_NoChange(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	id := f.mustUpload(t)
	if err := f.moderated(t, id, "safe"); err != nil {
		t.Fatal(err)
	}
	if err := f.moderated(t, id, "nsfw"); err != nil {
		t.Fatal(err)
	}
	if st := f.stored().Images[0].Status; st != entity.ImageApproved {
		t.Fatalf("status = %s, want approved (first verdict wins)", st)
	}
	if n := len(f.events(TopicAssetUpdated)); n != 1 {
		t.Errorf("asset.updated = %d, want 1", n)
	}
}

func TestApplyModeration_UnknownImageOrDeletedAsset_Ignored(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	if err := f.moderated(t, uuid.New(), "safe"); err != nil {
		t.Fatalf("unknown image: %v", err)
	}
	delete(f.repo.byID, f.asset.ID)
	if err := f.moderated(t, uuid.New(), "nsfw"); err != nil {
		t.Fatalf("deleted asset: %v", err)
	}
	if err := f.u.HandleModerated(context.Background(), []byte(`{"ref_id":"x","parent_id":"y"}`)); err == nil {
		t.Fatal("bad ids: want a permanent error")
	}
}

func TestSweepPending_StaleImage_RepublishedWithNewURL(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	id := f.mustUpload(t)
	f.now = f.now.Add(6 * time.Minute)
	n, err := f.u.SweepPending(context.Background())
	if err != nil || n != 1 {
		t.Fatalf("SweepPending = %d, %v", n, err)
	}
	ev := f.events(TopicImageModerate)
	if len(ev) != 2 || ev[1]["ref_id"] != id {
		t.Fatalf("moderate events = %v", ev)
	}
	if !f.stored().Images[0].RequestedAt.Equal(f.now) {
		t.Errorf("requested_at = %v, want %v", f.stored().Images[0].RequestedAt, f.now)
	}
}

func TestSweepPending_FreshImage_Untouched(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	f.mustUpload(t)
	f.now = f.now.Add(time.Minute)
	if n, err := f.u.SweepPending(context.Background()); err != nil || n != 0 {
		t.Fatalf("SweepPending = %d, %v", n, err)
	}
	if n := len(f.events(TopicImageModerate)); n != 1 {
		t.Errorf("moderate events = %d, want 1", n)
	}
}

func TestPublic_OnlyApprovedImages_FirstApprovedIsCover(t *testing.T) {
	a := &entity.Asset{Images: []entity.AssetImage{
		{ID: uuid.New(), Status: entity.ImagePending},
		{ID: uuid.New(), Status: entity.ImageRejected},
		{ID: uuid.New(), W: 10, H: 5, Status: entity.ImageApproved},
		{ID: uuid.New(), Status: entity.ImageApproved},
	}}
	p := a.Public()
	if len(p.Images) != 2 || p.Images[0].ID != a.Images[2].ID || p.Images[0].W != 10 {
		t.Fatalf("public images = %+v", p.Images)
	}
	b, _ := json.Marshal(p)
	if strings.Contains(string(b), "pending") || strings.Contains(string(b), "requested_at") {
		t.Errorf("public JSON leaks moderation state: %s", b)
	}
	if empty := (&entity.Asset{}).Public(); empty.Images == nil {
		t.Error("images must be [] not null")
	}
}

func TestImageBytes_PendingOrRejected_NotFound(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	pending := f.mustUpload(t)
	if _, err := f.u.Bytes(context.Background(), f.asset.ID, pending, "thumb"); !errors.Is(err, repository.ErrNotFound) {
		t.Errorf("pending: err = %v", err)
	}
	rejected := f.mustUpload(t)
	if err := f.moderated(t, rejected, "nsfw"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.u.Bytes(context.Background(), f.asset.ID, rejected, "lg"); !errors.Is(err, repository.ErrNotFound) {
		t.Errorf("rejected: err = %v", err)
	}
	if err := f.moderated(t, pending, "safe"); err != nil {
		t.Fatal(err)
	}
	b, err := f.u.Bytes(context.Background(), f.asset.ID, pending, "thumb")
	if err != nil || len(b) == 0 {
		t.Fatalf("approved: %d bytes, %v", len(b), err)
	}
}

func TestImageComplete_NinthImage_ImageLimit(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	for i := 0; i < MaxAssetImages; i++ {
		f.mustUpload(t)
	}
	if _, err := f.u.Start(context.Background(), f.owner, f.asset.ID); !errors.Is(err, ErrImageLimit) {
		t.Fatalf("Start 9th: err = %v", err)
	}
	// A 9th that was started before the 8th finished still cannot get in.
	f.stored().Images = f.stored().Images[:MaxAssetImages-1]
	up, err := f.u.Start(context.Background(), f.owner, f.asset.ID)
	if err != nil {
		t.Fatal(err)
	}
	f.mustUpload(t)
	f.store.objects["asset-staging/"+stagingImageKey(f.asset.ID, up.ImageID)] = testPNG(t, 50, 50)
	if _, err := f.u.Complete(context.Background(), f.owner, f.asset.ID, up.ImageID); !errors.Is(err, ErrImageLimit) {
		t.Fatalf("Complete 9th: err = %v", err)
	}
	if _, ok := f.store.objects["asset-media/"+mediaImageKey(f.asset.ID, up.ImageID, "thumb")]; ok {
		t.Error("variants of the refused image were kept")
	}
}

func TestImageComplete_RejectedImagesDoNotCount(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	for i := 0; i < MaxAssetImages; i++ {
		if err := f.moderated(t, f.mustUpload(t), "nsfw"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := f.u.Start(context.Background(), f.owner, f.asset.ID); err != nil {
		t.Fatalf("Start after 8 rejected: %v", err)
	}
}

func TestImageComplete_SameImageTwice_AddedOnce(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	id := f.mustUpload(t)
	a, err := f.u.Complete(context.Background(), f.owner, f.asset.ID, id)
	if err != nil {
		t.Fatal(err)
	}
	if len(a.Images) != 1 || len(f.events(TopicImageModerate)) != 1 {
		t.Fatalf("images %d, moderate events %d", len(a.Images), len(f.events(TopicImageModerate)))
	}
}

func TestImageComplete_StagedOver5MB_TooLargeAndNotRead(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	_, _, err := f.upload(t, make([]byte, 5<<20+1))
	var ve *ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("err = %v, want ValidationError", err)
	}
	if f.store.opens != 0 {
		t.Errorf("oversized object was opened %d times", f.store.opens)
	}
}

func TestImageComplete_ExeAsImage_ValidationError(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	_, _, err := f.upload(t, append([]byte("MZ\x90\x00"), make([]byte, 100)...))
	var ve *ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("err = %v, want ValidationError", err)
	}
	if len(f.stored().Images) != 0 {
		t.Error("bad image was recorded")
	}
}

func TestImageComplete_NotUploaded_ValidationError(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	up, _ := f.u.Start(context.Background(), f.owner, f.asset.ID)
	_, err := f.u.Complete(context.Background(), f.owner, f.asset.ID, up.ImageID)
	var ve *ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("err = %v, want ValidationError", err)
	}
}

func TestImageComplete_AllSlotsBusy_ImageBusy(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	for i := 0; i < cap(f.u.slots); i++ {
		f.u.slots <- struct{}{}
	}
	if _, _, err := f.upload(t, testPNG(t, 10, 10)); !errors.Is(err, ErrImageBusy) {
		t.Fatalf("err = %v, want ErrImageBusy", err)
	}
}

func TestImageStart_NotOwner_NotFound(t *testing.T) {
	f := newImageFixture(t, entity.SaleDraft)
	if _, err := f.u.Start(context.Background(), uuid.New(), f.asset.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("Start: err = %v", err)
	}
	if _, err := f.u.Complete(context.Background(), uuid.New(), f.asset.ID, uuid.New()); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("Complete: err = %v", err)
	}
	if _, err := f.u.Remove(context.Background(), uuid.New(), f.asset.ID, uuid.New()); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("Remove: err = %v", err)
	}
}

func TestImageRemove_Cover_NextImageBecomesCoverAndObjectsDeleted(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	first, second := f.mustUpload(t), f.mustUpload(t)
	for _, id := range []uuid.UUID{first, second} {
		if err := f.moderated(t, id, "safe"); err != nil {
			t.Fatal(err)
		}
	}
	before := len(f.events(TopicAssetUpdated))
	a, err := f.u.Remove(context.Background(), f.owner, f.asset.ID, first)
	if err != nil {
		t.Fatal(err)
	}
	if len(a.Images) != 1 || a.Public().Images[0].ID != second {
		t.Fatalf("images = %+v", a.Images)
	}
	if _, ok := f.store.objects["asset-media/"+mediaImageKey(f.asset.ID, first, "lg")]; ok {
		t.Error("removed image still stored")
	}
	if n := len(f.events(TopicAssetUpdated)) - before; n != 1 {
		t.Errorf("asset.updated after remove = %d, want 1", n)
	}
	if _, err := f.u.Remove(context.Background(), f.owner, f.asset.ID, first); !errors.Is(err, repository.ErrNotFound) {
		t.Errorf("second remove: err = %v", err)
	}
}

func TestImageSetCover_MovesToFront(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	first, second := f.mustUpload(t), f.mustUpload(t)
	for _, id := range []uuid.UUID{first, second} {
		if err := f.moderated(t, id, "safe"); err != nil {
			t.Fatal(err)
		}
	}
	ver := f.cache.ver
	a, err := f.u.SetCover(context.Background(), f.owner, f.asset.ID, second)
	if err != nil {
		t.Fatal(err)
	}
	if a.Images[0].ID != second || a.Images[1].ID != first {
		t.Fatalf("order = %v, %v", a.Images[0].ID, a.Images[1].ID)
	}
	if f.cache.ver != ver+1 {
		t.Error("cache not invalidated")
	}
	if _, err := f.u.SetCover(context.Background(), f.owner, f.asset.ID, uuid.New()); !errors.Is(err, repository.ErrNotFound) {
		t.Errorf("unknown image: err = %v", err)
	}
}

func TestImageBytes_SoftDeletedAsset_NotFound(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	id := f.mustUpload(t)
	if err := f.moderated(t, id, "safe"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.repo.RemoveForViolation(context.Background(), f.asset.ID, repository.OutboxEvent{}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.u.Bytes(context.Background(), f.asset.ID, id, "thumb"); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
}

func TestImageBytes_UnknownImageID_NotFound(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	if _, err := f.u.Bytes(context.Background(), f.asset.ID, uuid.New(), "thumb"); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
}

func TestImageBytes_BadSize_NotFound(t *testing.T) {
	f := newImageFixture(t, entity.SaleListed)
	id := f.mustUpload(t)
	if err := f.moderated(t, id, "safe"); err != nil {
		t.Fatal(err)
	}
	for _, size := range []string{"original", "", "../thumb"} {
		if _, err := f.u.Bytes(context.Background(), f.asset.ID, id, size); !errors.Is(err, repository.ErrNotFound) {
			t.Errorf("size %q: err = %v", size, err)
		}
	}
}

func TestListedPayload_WithImages_ThumbnailURLIsFirstApprovedThumb(t *testing.T) {
	m := NewMarketUsecase(newFakeAssetRepo(), nil, nil)
	a := &entity.Asset{ID: uuid.New(), Images: []entity.AssetImage{
		{ID: uuid.New(), Status: entity.ImagePending},
		{ID: uuid.New(), Status: entity.ImageApproved},
	}}
	want := "/api/v1/assets/" + a.ID.String() + "/images/" + a.Images[1].ID.String() + "/thumb"
	if got := m.listedPayload(a)["thumbnail_url"]; got != want {
		t.Fatalf("thumbnail_url = %v, want %s", got, want)
	}
}

func TestListedPayload_OnlyPendingImages_NilThumbnail(t *testing.T) {
	m := NewMarketUsecase(newFakeAssetRepo(), nil, nil)
	a := &entity.Asset{ID: uuid.New(), Images: []entity.AssetImage{{ID: uuid.New(), Status: entity.ImagePending}}}
	if got := m.listedPayload(a)["thumbnail_url"]; got != nil {
		t.Fatalf("thumbnail_url = %v, want nil", got)
	}
}
