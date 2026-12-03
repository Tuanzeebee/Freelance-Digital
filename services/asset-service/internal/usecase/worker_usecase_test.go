package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
)

var testKEK = bytes.Repeat([]byte{7}, 32)

type pipeline struct {
	uploads *UploadUsecase
	worker  *WorkerUsecase
	status  *StatusUsecase
	repo    *fakeAssetRepo
	store   *fakeStore
	scanner *fakeScanner
}

func newPipeline(t *testing.T) *pipeline {
	t.Helper()
	uc, repo, store := newUploadFixture(t)
	sc := &fakeScanner{}
	w := NewWorkerUsecase(repo, store, sc, testBuckets, testLimits, testKEK)
	w.Backoff = nil // no sleeping in tests
	return &pipeline{uploads: uc, worker: w, status: NewStatusUsecase(repo), repo: repo, store: store, scanner: sc}
}

func job(id uuid.UUID) []byte {
	b, _ := json.Marshal(map[string]string{"asset_id": id.String()})
	return b
}

// upload creates + completes an asset with data and runs asset.process.
func (p *pipeline) upload(t *testing.T, owner uuid.UUID, data []byte, mutate func(*CreateInput)) (uuid.UUID, error) {
	t.Helper()
	in := validInput(owner, int64(len(data)))
	if mutate != nil {
		mutate(&in)
	}
	id := uploadBundle(t, p.uploads, p.store, in, data)
	return id, p.worker.Process(context.Background(), job(id))
}

func (p *pipeline) stagingExists(id uuid.UUID) bool {
	_, ok := p.store.objects["asset-staging/"+id.String()+"/bundle.zip"]
	return ok
}

func (p *pipeline) lastEvent(topic string) map[string]any {
	for i := len(p.repo.outbox) - 1; i >= 0; i-- {
		if e := p.repo.outbox[i]; e.RoutingKey == topic {
			b, _ := json.Marshal(e.Payload)
			var m map[string]any
			_ = json.Unmarshal(b, &m)
			return m
		}
	}
	return nil
}

func bundle(t *testing.T) []byte {
	return makeZip(t, [][2]string{{"README.md", "# Kit"}, {"src/app.ts", "export {}"}}, time.Time{})
}

func TestProcess_ValidBundle_DetectingWithPreviewAndBundleURL(t *testing.T) {
	p := newPipeline(t)
	data := bundle(t)
	sum := sha256.Sum256(data)
	id, err := p.upload(t, uuid.New(), data, func(in *CreateInput) { in.SHA256 = hex.EncodeToString(sum[:]) })
	if err != nil {
		t.Fatal(err)
	}
	a := p.repo.byID[id]
	if a.Status != entity.StatusDetecting || a.ContentHash == "" || a.FileCount != 2 {
		t.Fatalf("want DETECTING with hash, got %+v", a)
	}
	if !strings.Contains(string(a.Preview), `"text":"# Kit"`) || strings.Contains(string(a.Preview), "export {}") {
		t.Fatalf("preview must hold README but no source: %s", a.Preview)
	}
	evt := p.lastEvent(TopicAssetUploaded)
	if evt == nil || evt["content_hash"] != a.ContentHash || !strings.HasPrefix(evt["bundle_url"].(string), "http://minio:9000/asset-staging/") {
		t.Fatalf("asset.uploaded missing or wrong: %+v", evt)
	}
	if p.scanner.calls != 1 {
		t.Fatalf("ClamAV must scan once, got %d", p.scanner.calls)
	}

	// Redelivery is a no-op.
	n := len(p.repo.outbox)
	if err := p.worker.Process(context.Background(), job(id)); err != nil || len(p.repo.outbox) != n {
		t.Fatalf("redelivery must be a no-op: %v", err)
	}
}

func TestProcess_BadUploads_UploadFailedAndStagingDropped(t *testing.T) {
	cases := map[string]struct {
		data   []byte
		mutate func(*CreateInput)
		infect bool
		reason string
	}{
		"size mismatch": {bundle(t), func(in *CreateInput) { in.FileSize++ }, false, "SIZE_MISMATCH"},
		"checksum":      {bundle(t), func(in *CreateInput) { in.SHA256 = strings.Repeat("0", 64) }, false, "CHECKSUM_MISMATCH"},
		"not a zip":     {[]byte("MZ this is an exe"), nil, false, "INVALID_BUNDLE"},
		"traversal":     {makeZip(t, [][2]string{{"../../etc/passwd", "x"}}, time.Time{}), nil, false, "INVALID_BUNDLE"},
		"eicar":         {bundle(t), nil, true, "MALWARE: Win.Test.EICAR_HDB-1"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			p := newPipeline(t)
			if tc.infect {
				p.scanner.res = filescan.Result{Infected: true, Signature: "Win.Test.EICAR_HDB-1"}
			}
			id, err := p.upload(t, uuid.New(), tc.data, tc.mutate)
			if err != nil {
				t.Fatal(err)
			}
			a := p.repo.byID[id]
			if a.Status != entity.StatusUploadFailed || !strings.HasPrefix(a.StatusReason, tc.reason) {
				t.Fatalf("want UPLOAD_FAILED %s, got %s %q", tc.reason, a.Status, a.StatusReason)
			}
			if p.stagingExists(id) || p.lastEvent(TopicAssetUploaded) != nil {
				t.Fatal("failed bundle must be dropped and never reach ai-service")
			}
		})
	}
}

func TestProcess_HeuristicSignature_RejectedAsHeuristic(t *testing.T) {
	p := newPipeline(t)
	p.scanner.res = filescan.Result{Infected: true, Signature: "Heuristics.Encrypted.Zip"}
	id, err := p.upload(t, uuid.New(), bundle(t), nil)
	if err != nil {
		t.Fatal(err)
	}
	a := p.repo.byID[id]
	if a.Status != entity.StatusUploadFailed || a.StatusReason != "HEURISTIC: Heuristics.Encrypted.Zip" {
		t.Fatalf("want UPLOAD_FAILED HEURISTIC, got %s %q", a.Status, a.StatusReason)
	}
	if p.stagingExists(id) || p.lastEvent(TopicAssetUploaded) != nil {
		t.Fatal("rejected bundle must be dropped and never reach ai-service")
	}
}

func TestProcess_DuplicateContent_RejectedWithEvidence(t *testing.T) {
	p := newPipeline(t)
	data := bundle(t)
	owner := uuid.New()
	first, err := p.upload(t, owner, data, nil)
	if err != nil {
		t.Fatal(err)
	}
	other, _ := p.upload(t, uuid.New(), data, nil)
	if a := p.repo.byID[other]; a.Status != entity.StatusRejected || a.StatusReason != "DUPLICATE_EXACT: "+first.String() {
		t.Fatalf("other owner: got %s %q", a.Status, a.StatusReason)
	}
	self, _ := p.upload(t, owner, data, nil)
	if a := p.repo.byID[self]; a.Status != entity.StatusRejected || a.StatusReason != "DUPLICATE_SELF: "+first.String() {
		t.Fatalf("same owner: got %s %q", a.Status, a.StatusReason)
	}
}

func TestProcess_InfraDown_RetryableAndStaysPending(t *testing.T) {
	for name, setup := range map[string]func(*pipeline){
		"minio":  func(p *pipeline) { p.store.err = errors.New("connection refused") },
		"clamav": func(p *pipeline) { p.scanner.err, p.scanner.failures = errors.New("dial clamav:3310: refused"), -1 },
	} {
		t.Run(name, func(t *testing.T) {
			p := newPipeline(t)
			setup(p)
			id, err := p.upload(t, uuid.New(), bundle(t), nil)
			if err == nil || errors.Is(err, queue.ErrPermanent) {
				t.Fatalf("want a retryable error, got %v", err)
			}
			if p.repo.byID[id].Status != entity.StatusPending {
				t.Fatal("fail closed: asset must stay PENDING")
			}
		})
	}
}

func detection(t *testing.T, id uuid.UUID, verdict string) []byte {
	return event(t, map[string]any{"asset_id": id.String(), "verdict": verdict})
}

func TestFinalize_Passed_OriginalIsCiphertextAndStagingDeleted(t *testing.T) {
	p := newPipeline(t)
	data := bundle(t)
	id, _ := p.upload(t, uuid.New(), data, nil)
	if err := p.status.ApplyDetection(context.Background(), detection(t, id, "PASS")); err != nil {
		t.Fatal(err)
	}
	if p.lastEvent(TopicAssetFinalize) == nil {
		t.Fatal("PASS must queue asset.finalize")
	}
	for i := 0; i < 2; i++ { // redelivery must not re-seal
		if err := p.worker.Finalize(context.Background(), job(id)); err != nil {
			t.Fatal(err)
		}
	}

	a := p.repo.byID[id]
	if p.stagingExists(id) || a.StagingKey != "" || a.OriginalKey == "" {
		t.Fatalf("staging must be gone and original recorded: %+v", a)
	}
	originals := 0
	for k := range p.store.objects {
		if strings.HasPrefix(k, "asset-originals/") {
			originals++
		}
	}
	ct := p.store.objects["asset-originals/"+a.OriginalKey]
	if originals != 1 || bytes.Contains(ct, []byte("# Kit")) || bytes.Contains(ct, data[:16]) {
		t.Fatalf("want exactly one ciphertext original (got %d)", originals)
	}
	dek, err := crypto.UnwrapDEK(testKEK, a.DEKEncrypted, id)
	if err != nil {
		t.Fatal(err)
	}
	var plain bytes.Buffer
	if err := crypto.Decrypt(&plain, bytes.NewReader(ct), dek, id); err != nil || !bytes.Equal(plain.Bytes(), data) {
		t.Fatalf("original must decrypt back to the upload: %v", err)
	}
}

func TestFinalize_Rejected_DropsStaging_ErrorKeepsIt(t *testing.T) {
	p := newPipeline(t)
	rejected, _ := p.upload(t, uuid.New(), bundle(t), nil)
	_ = p.status.ApplyDetection(context.Background(), detection(t, rejected, "REJECT"))
	_ = p.worker.Finalize(context.Background(), job(rejected))
	if p.stagingExists(rejected) || p.repo.byID[rejected].OriginalKey != "" {
		t.Fatal("rejected bundle must be dropped, never sealed")
	}

	failed, _ := p.upload(t, uuid.New(), makeZip(t, [][2]string{{"x.go", "package x"}}, time.Time{}), nil)
	n := len(p.repo.outbox)
	_ = p.status.ApplyDetection(context.Background(), detection(t, failed, "ERROR"))
	if len(p.repo.outbox) != n || !p.stagingExists(failed) || p.repo.byID[failed].Status != entity.StatusFailed {
		t.Fatal("ERROR → FAILED keeps staging for a retry and queues nothing")
	}
}

func TestSweep_StaleDraftAndPending_TimedOut(t *testing.T) {
	p := newPipeline(t)
	owner := uuid.New()
	draft, _, _ := p.uploads.CreateDraft(context.Background(), validInput(owner, 5))
	pending := uploadBundle(t, p.uploads, p.store, validInput(owner, 5), []byte("hello"))
	fresh, _, _ := p.uploads.CreateDraft(context.Background(), validInput(owner, 5))

	old := time.Now().Add(-25 * time.Hour)
	p.repo.byID[draft.ID].UpdatedAt = old
	p.repo.byID[pending].UpdatedAt = old
	p.repo.byID[fresh.ID].UpdatedAt = time.Now()

	if err := p.worker.Sweep(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if s := p.repo.status(draft.ID); s != entity.StatusAbandoned || len(p.store.aborted) != 1 {
		t.Fatalf("stale draft: got %s aborted=%v", s, p.store.aborted)
	}
	if a := p.repo.byID[pending]; a.Status != entity.StatusUploadFailed || a.StatusReason != "TIMEOUT" || p.stagingExists(pending) {
		t.Fatalf("stale pending: got %s %q", a.Status, a.StatusReason)
	}
	if p.repo.status(fresh.ID) != entity.StatusDraft {
		t.Fatal("fresh draft must be untouched")
	}
}

func TestSweep_Failed_RequeuesDetectionAfterDelay(t *testing.T) {
	p := newPipeline(t)
	stale, _ := p.upload(t, uuid.New(), bundle(t), nil)
	recent, _ := p.upload(t, uuid.New(), makeZip(t, [][2]string{{"y.go", "package y"}}, time.Time{}), nil)
	for _, id := range []uuid.UUID{stale, recent} {
		if err := p.status.ApplyDetection(context.Background(), detection(t, id, "ERROR")); err != nil {
			t.Fatal(err)
		}
	}
	p.repo.byID[stale].UpdatedAt = time.Now().Add(-time.Hour)
	p.repo.byID[recent].UpdatedAt = time.Now() // the fake does not stamp NOW() on transitions
	n := len(p.repo.outbox)

	if err := p.worker.Sweep(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if p.repo.status(stale) != entity.StatusDetecting || p.repo.status(recent) != entity.StatusFailed {
		t.Fatalf("only the stale FAILED asset is retried: %s / %s", p.repo.status(stale), p.repo.status(recent))
	}
	evts := p.repo.outbox[n:]
	if len(evts) != 1 || evts[0].RoutingKey != TopicAssetUploaded {
		t.Fatalf("retry must re-send asset.uploaded once, got %+v", evts)
	}
	if payload := evts[0].Payload.(map[string]any); payload["bundle_url"] == "" || payload["asset_id"] != stale {
		t.Fatalf("retry event must carry a fresh bundle URL for the asset: %+v", payload)
	}
}

func TestSweep_LostJobs_ResentForStuckPendingAndDetecting(t *testing.T) {
	p := newPipeline(t)
	owner := uuid.New()
	stuckPending := uploadBundle(t, p.uploads, p.store, validInput(owner, 5), []byte("hello"))
	freshPending := uploadBundle(t, p.uploads, p.store, validInput(owner, 5), []byte("world"))
	stuckDetecting, _ := p.upload(t, uuid.New(), bundle(t), nil)
	freshDetecting, _ := p.upload(t, uuid.New(), makeZip(t, [][2]string{{"z.go", "package z"}}, time.Time{}), nil)

	now := time.Now()
	p.repo.byID[stuckPending].UpdatedAt = now.Add(-20 * time.Minute)
	p.repo.byID[freshPending].UpdatedAt = now
	p.repo.byID[stuckDetecting].UpdatedAt = now.Add(-time.Hour)
	p.repo.byID[freshDetecting].UpdatedAt = now
	n := len(p.repo.outbox)

	if err := p.worker.Sweep(context.Background(), now); err != nil {
		t.Fatal(err)
	}
	sent := map[string]string{} // asset id -> routing key
	for _, e := range p.repo.outbox[n:] {
		var payload struct {
			AssetID string `json:"asset_id"`
		}
		raw, _ := json.Marshal(e.Payload) // job and upload events use different map types
		_ = json.Unmarshal(raw, &payload)
		sent[payload.AssetID] = e.RoutingKey
	}
	if len(sent) != 2 || sent[stuckPending.String()] != TopicAssetProcess || sent[stuckDetecting.String()] != TopicAssetUploaded {
		t.Fatalf("want asset.process for the stuck PENDING and asset.uploaded for the stuck DETECTING only, got %v", sent)
	}
	if p.repo.status(stuckPending) != entity.StatusPending || p.repo.status(stuckDetecting) != entity.StatusDetecting {
		t.Fatal("re-sending work must not change status")
	}
}

func TestJobRoutingKeys_MatchTopics(t *testing.T) {
	if len(queue.JobRoutingKeys) != 2 || queue.JobRoutingKeys[0] != TopicAssetProcess || queue.JobRoutingKeys[1] != TopicAssetFinalize {
		t.Fatalf("queue.JobRoutingKeys %v out of sync with usecase topics", queue.JobRoutingKeys)
	}
	if len(queue.EvidenceRoutingKeys) != 1 || queue.EvidenceRoutingKeys[0] != TopicAssetEvidence {
		t.Fatalf("queue.EvidenceRoutingKeys %v out of sync with TopicAssetEvidence", queue.EvidenceRoutingKeys)
	}
	if len(queue.PreviewRoutingKeys) != 1 || queue.PreviewRoutingKeys[0] != TopicAssetPreview {
		t.Fatalf("queue.PreviewRoutingKeys %v out of sync with TopicAssetPreview", queue.PreviewRoutingKeys)
	}
}

func TestProcess_TransientFailure_RetriedInProcess(t *testing.T) {
	p := newPipeline(t)
	p.worker.Backoff = []time.Duration{time.Millisecond, time.Millisecond}
	p.scanner.err, p.scanner.failures = errors.New("clamd busy"), 2
	id, err := p.upload(t, uuid.New(), bundle(t), nil)
	if err != nil || p.repo.status(id) != entity.StatusDetecting || p.scanner.calls != 3 {
		t.Fatalf("two transient failures then success: %v %s calls=%d", err, p.repo.status(id), p.scanner.calls)
	}
}
