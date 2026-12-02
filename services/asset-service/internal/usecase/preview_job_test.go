package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

var previewLimits = ZipLimits{MaxDeclaredBytes: 64 << 20, MaxMemberBytes: 16 << 20, MaxFiles: 100}

const mediaBucket = "asset-media"

func pngBytes(t *testing.T, w, h int, shade uint8) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{shade, uint8(x), uint8(y), 0xff})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.String()
}

// bombPNG is a valid PNG header claiming 50000×50000 pixels.
func bombPNG() string {
	var b bytes.Buffer
	b.WriteString("\x89PNG\r\n\x1a\n")
	ihdr := make([]byte, 13)
	binary.BigEndian.PutUint32(ihdr[0:], 50000)
	binary.BigEndian.PutUint32(ihdr[4:], 50000)
	ihdr[8], ihdr[9] = 8, 6
	chunk := append([]byte("IHDR"), ihdr...)
	_ = binary.Write(&b, binary.BigEndian, uint32(13))
	b.Write(chunk)
	_ = binary.Write(&b, binary.BigEndian, crc32.ChecksumIEEE(chunk))
	return b.String()
}

// hookStore runs before each Put: it stands in for "something else happened meanwhile".
type hookStore struct {
	ObjectStore
	beforePut func()
	putErr    error // every Put fails with it (storage down while pages are stored)
}

func (h *hookStore) Put(ctx context.Context, bucket, key string, r io.Reader) error {
	if h.beforePut != nil {
		h.beforePut()
	}
	if h.putErr != nil {
		return h.putErr
	}
	return h.ObjectStore.Put(ctx, bucket, key, r)
}

type previewJobFixture struct {
	*pipeline
	previews *fakePreviewRepo
	store    *hookStore
	job      *PreviewJob
	tmp      string
}

func newPreviewJobFixture(t *testing.T) *previewJobFixture {
	t.Helper()
	p := newPipeline(t)
	p.worker = NewWorkerUsecase(p.repo, p.store, p.scanner, testBuckets, previewLimits, testKEK)
	p.worker.Backoff = nil
	p.worker.TempDir = t.TempDir()
	f := &previewJobFixture{pipeline: p, previews: newFakePreviewRepo(), store: &hookStore{ObjectStore: p.store}, tmp: p.worker.TempDir}
	f.job = NewPreviewJob(p.worker, p.repo, f.previews, f.store, mediaBucket, true)
	return f
}

// sealedBundle uploads and seals a zip made of entries and returns the asset.
func (f *previewJobFixture) sealedBundle(t *testing.T, entries [][2]string) *entity.Asset {
	t.Helper()
	id, err := f.upload(t, uuid.New(), makeZip(t, entries, time.Time{}), nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.status.ApplyDetection(context.Background(), detection(t, id, "PASS")); err != nil {
		t.Fatal(err)
	}
	if err := f.worker.Finalize(context.Background(), job(id)); err != nil || f.repo.byID[id].OriginalKey == "" {
		t.Fatalf("seal: %v", err)
	}
	return f.repo.byID[id]
}

func (f *previewJobFixture) preview(a *entity.Asset, strategy, status string, selection ...string) *entity.Preview {
	p := &entity.Preview{ID: uuid.New(), AssetID: a.ID, ContentHash: a.ContentHash, BundleVersion: 1, Strategy: strategy,
		Status: status, Labels: entity.LabelsNames, RequestedBy: a.OwnerID, Selection: selection}
	_ = f.previews.Create(context.Background(), p)
	return p
}

func (f *previewJobFixture) run(t *testing.T, p *entity.Preview, action string) (*entity.Preview, error) {
	t.Helper()
	body, _ := json.Marshal(map[string]any{"preview_id": p.ID.String(), "asset_id": p.AssetID.String(), "action": action})
	err := f.job.Handle(context.Background(), body)
	got, _ := f.previews.Get(context.Background(), p.ID)
	return got, err
}

func (f *previewJobFixture) tmpEmpty(t *testing.T) {
	t.Helper()
	left, _ := os.ReadDir(f.tmp)
	if len(left) != 0 {
		t.Fatalf("temp files left: %v", left)
	}
}

func (f *previewJobFixture) moderateEvents() []map[string]any {
	var out []map[string]any
	for _, e := range f.previews.events {
		if e.RoutingKey == TopicImageModerate {
			b, _ := json.Marshal(e.Payload)
			var m map[string]any
			_ = json.Unmarshal(b, &m)
			out = append(out, m)
		}
	}
	return out
}

func imageEntries(t *testing.T, n int) [][2]string {
	var out [][2]string
	for i := 0; i < n; i++ {
		out = append(out, [2]string{fmt.Sprintf("shots/%02d.png", i), pngBytes(t, 60, 40, uint8(i*10))})
	}
	return out
}

func TestPreviewJob_Scan_CandidatesOwnerOnly_NotModerated(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, append(imageEntries(t, 3), [2]string{"README.md", "# kit"}))
	p, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	if err != nil {
		t.Fatal(err)
	}
	if p.Status != entity.PreviewSelecting || p.Attempt != 1 || len(p.Candidates) != 3 || len(p.Selection) != 0 {
		t.Fatalf("%+v", p)
	}
	for _, c := range p.Candidates {
		if _, ok := f.pipeline.store.objects[fmt.Sprintf("%s/previews/%s/1/cand-%02d.jpg", mediaBucket, p.ID, c.K)]; !ok || c.W != 60 || c.H != 40 {
			t.Fatalf("candidate %+v not stored", c)
		}
	}
	if len(f.moderateEvents()) != 0 {
		t.Fatal("owner-only candidates were sent to moderation")
	}
	f.tmpEmpty(t)
}

func TestPreviewJob_Scan_SVGRenamedPNG_Skipped(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, append(imageEntries(t, 1), [2]string{"fake.png", "<svg xmlns='http://www.w3.org/2000/svg'><script>x</script></svg>"}))
	p, _ := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	if len(p.Candidates) != 1 || p.Candidates[0].SourcePath != "shots/00.png" || p.Skipped["not_image"] != 1 {
		t.Fatalf("%+v", p)
	}
}

func TestPreviewJob_Scan_BombHeaderAndOversize_Skipped(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, append(imageEntries(t, 1), [2]string{"bomb.png", bombPNG()}, [2]string{"big.png", strings.Repeat("\x00", 5<<20+1)}))
	p, _ := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	if len(p.Candidates) != 1 || p.Skipped["too_large"] != 2 {
		t.Fatalf("%+v", p)
	}
}

func TestPreviewJob_Render_Max12(t *testing.T) {
	f := newPreviewJobFixture(t)
	entries := imageEntries(t, 13)
	a := f.sealedBundle(t, entries)
	var sel []string
	for _, e := range entries[:12] {
		sel = append(sel, e[0])
	}
	p, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewQueued, sel...), PreviewActionRender)
	if err != nil {
		t.Fatal(err)
	}
	if p.Status != entity.PreviewModerating || p.Attempt != 1 || len(p.Pages) != 12 {
		t.Fatalf("%s attempt %d, %d pages", p.Status, p.Attempt, len(p.Pages))
	}
	mods := f.moderateEvents()
	if len(mods) != 12 || mods[0]["kind"] != "preview" || mods[0]["parent_id"] != p.ID.String() || !strings.Contains(mods[0]["image_url"].(string), "/1/01-thumb.jpg") {
		t.Fatalf("%v", mods)
	}
	first := p.Pages[0]
	src := sha256.Sum256([]byte(entries[0][1]))
	thumb := f.pipeline.store.objects[fmt.Sprintf("%s/previews/%s/1/01-thumb.jpg", mediaBucket, p.ID)]
	if first.N != 1 || first.Status != entity.PagePending || first.SourcePath != entries[0][0] || first.SourceSHA256 != hex.EncodeToString(src[:]) ||
		first.SourceSize != int64(len(entries[0][1])) || first.ThumbSHA256 != sha256Hex(thumb) || first.LgSHA256 == "" || mods[0]["ref_id"] != first.ID.String() {
		t.Fatalf("%+v", first)
	}
	f.tmpEmpty(t)
}

func TestPreviewJob_Render_NoUsableImage_Failed(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, append(imageEntries(t, 1), [2]string{"fake.png", "<svg/>"}))
	p, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewQueued, "fake.png"), PreviewActionRender)
	if err != nil || p.Status != entity.PreviewFailed || p.ErrorCode != entity.PreviewErrNoUsableImage || len(f.moderateEvents()) != 0 {
		t.Fatalf("%+v %v", p, err)
	}
}

func TestPreviewJob_HashMismatch_Failed(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 2))
	f.sealAs(t, a.ID, makeZip(t, imageEntries(t, 3), time.Time{})) // another bundle under the same key
	p, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	if err != nil || p.Status != entity.PreviewFailed || p.ErrorCode != entity.PreviewErrHashMismatch {
		t.Fatalf("%+v %v", p, err)
	}
	f.tmpEmpty(t)
	// A ciphertext changed after sealing fails the same way.
	b := f.sealedBundle(t, imageEntries(t, 4))
	key := testBuckets.Originals + "/" + f.repo.byID[b.ID].OriginalKey
	f.pipeline.store.objects[key][len(f.pipeline.store.objects[key])-1] ^= 1
	q, err := f.run(t, f.preview(b, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	if err != nil || q.ErrorCode != entity.PreviewErrHashMismatch {
		t.Fatalf("%+v %v", q, err)
	}
	f.tmpEmpty(t)
}

func TestPreviewJob_Redelivered_NoDuplicatePages(t *testing.T) {
	f := newPreviewJobFixture(t)
	entries := imageEntries(t, 2)
	a := f.sealedBundle(t, entries)
	p := f.preview(a, entity.PreviewImages, entity.PreviewQueued, entries[0][0], entries[1][0])
	f.run(t, p, PreviewActionRender)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Attempt != 1 || len(got.Pages) != 2 || len(f.moderateEvents()) != 2 {
		t.Fatalf("attempt %d, %d pages, %d moderation requests, %v", got.Attempt, len(got.Pages), len(f.moderateEvents()), err)
	}
}

func TestPreviewJob_StaleAttempt_WritesNothing(t *testing.T) {
	f := newPreviewJobFixture(t)
	entries := imageEntries(t, 2)
	a := f.sealedBundle(t, entries)
	p := f.preview(a, entity.PreviewImages, entity.PreviewQueued, entries[0][0])
	once := false
	f.store.beforePut = func() { // the sweep re-queued it and another worker claimed attempt 2
		if !once {
			once = true
			f.previews.mu.Lock()
			f.previews.byID[p.ID].Attempt++
			f.previews.mu.Unlock()
		}
	}
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewRendering || got.Attempt != 2 || len(got.Pages) != 0 || len(f.moderateEvents()) != 0 {
		t.Fatalf("stale worker wrote: %+v %v", got, err)
	}
	// The sweep may already have purged attempt 1 (purged_below = 2) before these uploads landed:
	// the worker that lost its claim removes its own objects, or nothing ever would (E2E 02/12).
	if left := f.objectsOf(p.ID, 1); len(left) != 0 {
		t.Fatalf("stale attempt left objects: %v", left)
	}
	f.tmpEmpty(t)
}

func TestPreviewJob_StaleScan_RemovesItsCandidates(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 3))
	p := f.preview(a, entity.PreviewImages, entity.PreviewScanning)
	once := false
	f.store.beforePut = func() {
		if !once {
			once = true
			f.previews.mu.Lock()
			f.previews.byID[p.ID].Attempt++
			f.previews.mu.Unlock()
		}
	}
	got, err := f.run(t, p, PreviewActionScan)
	if err != nil || got.Status != entity.PreviewScanning || len(got.Candidates) != 0 {
		t.Fatalf("stale scan wrote: %+v %v", got, err)
	}
	if left := f.objectsOf(p.ID, 1); len(left) != 0 {
		t.Fatalf("stale scan left candidates: %v", left)
	}
}

// objectsOf lists the media objects of one attempt of a preview.
func (f *previewJobFixture) objectsOf(id uuid.UUID, attempt int) []string {
	var out []string
	prefix := fmt.Sprintf("%s/previews/%s/%d/", mediaBucket, id, attempt)
	for k := range f.pipeline.store.objects {
		if strings.HasPrefix(k, prefix) {
			out = append(out, k)
		}
	}
	return out
}

func TestPreviewJob_Disabled_WhileRendering_StaysDisabled(t *testing.T) {
	f := newPreviewJobFixture(t)
	entries := imageEntries(t, 1)
	a := f.sealedBundle(t, entries)
	p := f.preview(a, entity.PreviewImages, entity.PreviewQueued, entries[0][0])
	f.store.beforePut = func() {
		f.previews.mu.Lock()
		f.previews.byID[p.ID].Status = entity.PreviewDisabled
		f.previews.mu.Unlock()
	}
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewDisabled || len(got.Pages) != 0 || len(f.moderateEvents()) != 0 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestPreviewJob_Workflow_ReadyForReview(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"flow.json", string(secretWorkflow())}, {"README.md", "# flow"}})
	p, err := f.run(t, f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json"), PreviewActionRender)
	if err != nil || p.Status != entity.PreviewReady || len(p.Graph) == 0 || p.OutputHash != previewHashGraph(p.Graph) || p.Published {
		t.Fatalf("%+v %v", p, err)
	}
	for _, s := range plantedSecrets {
		if bytes.Contains(p.Graph, []byte(s)) {
			t.Fatalf("secret %q in the stored graph", s)
		}
	}
	if len(f.moderateEvents()) != 0 {
		t.Fatal("a workflow went to image moderation")
	}
	f.tmpEmpty(t)
}

func TestPreviewJob_Workflow_Invalid_Failed(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"flow.json", `{"nodes":[]}`}})
	p, err := f.run(t, f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json"), PreviewActionRender)
	if err != nil || p.Status != entity.PreviewFailed || p.ErrorCode != entity.PreviewErrWorkflowInvalid {
		t.Fatalf("%+v %v", p, err)
	}
}

func TestPreviewJob_FlagOff_Acked(t *testing.T) {
	f := newPreviewJobFixture(t)
	f.job = NewPreviewJob(f.worker, f.repo, f.previews, f.store, mediaBucket, false)
	a := f.sealedBundle(t, imageEntries(t, 1))
	p, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	if err != nil || p.Status != entity.PreviewScanning || p.Attempt != 0 {
		t.Fatalf("%+v %v", p, err)
	}
}

func TestPreviewJob_StorageDown_Retried(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 1))
	f.pipeline.store.err = errStorage
	p, err := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	if err == nil || p.Status != entity.PreviewScanning {
		t.Fatalf("infrastructure error became a finding: %+v %v", p, err)
	}
}

var errStorage = fmt.Errorf("minio unavailable")
