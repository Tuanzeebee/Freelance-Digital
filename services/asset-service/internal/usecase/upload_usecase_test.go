package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// --- fakes ------------------------------------------------------------------

type fakeAssetRepo struct {
	byHash        map[string]*entity.Asset
	lastDetection *detectionUpdate
	lastRegistry  *registryUpdate
}

func newFakeAssetRepo() *fakeAssetRepo {
	return &fakeAssetRepo{byHash: map[string]*entity.Asset{}}
}

func (f *fakeAssetRepo) Create(_ context.Context, a *entity.Asset) error {
	if _, ok := f.byHash[a.ContentHash]; ok {
		return errors.New("unique violation: content_hash")
	}
	if a.CreatedAt.IsZero() {
		a.CreatedAt = time.Now().UTC()
	}
	cp := *a
	f.byHash[a.ContentHash] = &cp
	return nil
}

func (f *fakeAssetRepo) GetByID(_ context.Context, id uuid.UUID) (*entity.Asset, error) {
	for _, a := range f.byHash {
		if a.ID == id {
			return a, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAssetRepo) GetByContentHash(_ context.Context, hash string) (*entity.Asset, error) {
	if a, ok := f.byHash[hash]; ok {
		return a, nil
	}
	return nil, repository.ErrNotFound
}

type detectionUpdate struct {
	Status, Verdict, Level string
	Report                 []byte
}

type registryUpdate struct {
	Status, TxHash, OnchainID string
}

func (f *fakeAssetRepo) UpdateDetection(_ context.Context, id uuid.UUID, status, verdict, level string, report []byte) error {
	for _, a := range f.byHash {
		if a.ID == id {
			a.Status = status
			f.lastDetection = &detectionUpdate{status, verdict, level, report}
			return nil
		}
	}
	return repository.ErrNotFound
}

func (f *fakeAssetRepo) UpdateRegistered(_ context.Context, id uuid.UUID, status, txHash, onchainID string) error {
	for _, a := range f.byHash {
		if a.ID == id {
			a.Status = status
			f.lastRegistry = &registryUpdate{status, txHash, onchainID}
			return nil
		}
	}
	return repository.ErrNotFound
}

type fakeIPFS struct {
	cid  string
	err  error
	adds int
}

func (f *fakeIPFS) Add(context.Context, []byte) (string, error) {
	f.adds++
	return f.cid, f.err
}

type fakePublisher struct {
	published []struct {
		Topic   string
		Payload []byte
	}
	err error
}

func (f *fakePublisher) Publish(_ context.Context, topic string, payload []byte) error {
	if f.err != nil {
		return f.err
	}
	f.published = append(f.published, struct {
		Topic   string
		Payload []byte
	}{topic, payload})
	return nil
}

func newUploadFixture(t *testing.T) (*UploadUsecase, *fakeAssetRepo, *fakeIPFS, *fakePublisher) {
	t.Helper()
	repo := newFakeAssetRepo()
	ipfsC := &fakeIPFS{cid: "QmTestCID"}
	pub := &fakePublisher{}
	uc := NewUploadUsecase(repo, ipfsC, pub, testLimits)
	return uc, repo, ipfsC, pub
}

func zipFixture(t *testing.T) []byte {
	t.Helper()
	return makeZip(t, [][2]string{{"main.go", "package main"}}, time.Time{})
}

// --- tests ------------------------------------------------------------------

func TestUpload_NewAsset_CreatesPendingAndPublishes(t *testing.T) {
	uc, repo, ipfsC, pub := newUploadFixture(t)
	owner := uuid.New()

	out, err := uc.Upload(context.Background(), UploadInput{OwnerID: owner, Title: "demo", Data: zipFixture(t)})
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if out.Duplicate {
		t.Fatal("fresh upload must not be flagged duplicate")
	}
	a := out.Asset
	if a.Status != entity.StatusPending || a.OwnerID != owner || a.CID != "QmTestCID" || a.Version != 1 {
		t.Fatalf("unexpected asset: %+v", a)
	}
	if len(repo.byHash) != 1 {
		t.Fatalf("expected one row; got %d", len(repo.byHash))
	}
	if ipfsC.adds != 1 {
		t.Fatalf("expected one IPFS add; got %d", ipfsC.adds)
	}
	if len(pub.published) != 1 || pub.published[0].Topic != TopicAssetUploaded {
		t.Fatalf("expected one %s event; got %+v", TopicAssetUploaded, pub.published)
	}
	var evt map[string]any
	if err := json.Unmarshal(pub.published[0].Payload, &evt); err != nil {
		t.Fatalf("event payload not JSON: %v", err)
	}
	if evt["asset_id"] != a.ID.String() || evt["content_hash"] != a.ContentHash {
		t.Fatalf("event payload mismatch: %v", evt)
	}
}

func TestUpload_SameOwnerReupload_IsIdempotentAndRepublishes(t *testing.T) {
	uc, repo, ipfsC, pub := newUploadFixture(t)
	owner := uuid.New()
	data := zipFixture(t)

	first, err := uc.Upload(context.Background(), UploadInput{OwnerID: owner, Data: data})
	if err != nil {
		t.Fatalf("first upload: %v", err)
	}

	second, err := uc.Upload(context.Background(), UploadInput{OwnerID: owner, Data: data})
	if err != nil {
		t.Fatalf("second upload: %v", err)
	}
	if !second.Duplicate {
		t.Fatal("self re-upload must be flagged duplicate (idempotent)")
	}
	if second.Asset.ID != first.Asset.ID {
		t.Fatalf("must return the existing asset; got %s vs %s", second.Asset.ID, first.Asset.ID)
	}
	if len(repo.byHash) != 1 {
		t.Fatalf("no new row expected; got %d", len(repo.byHash))
	}
	if ipfsC.adds != 1 {
		t.Fatalf("no second IPFS pin expected; got %d adds", ipfsC.adds)
	}
	// Asset is still PENDING → the event is republished to unstick detection.
	if len(pub.published) != 2 {
		t.Fatalf("expected republish for PENDING duplicate; got %d events", len(pub.published))
	}
}

func TestUpload_SameOwnerReupload_NonPending_DoesNotRepublish(t *testing.T) {
	uc, repo, _, pub := newUploadFixture(t)
	owner := uuid.New()
	data := zipFixture(t)

	if _, err := uc.Upload(context.Background(), UploadInput{OwnerID: owner, Data: data}); err != nil {
		t.Fatalf("first upload: %v", err)
	}
	for _, a := range repo.byHash {
		a.Status = entity.StatusRegistered
	}

	out, err := uc.Upload(context.Background(), UploadInput{OwnerID: owner, Data: data})
	if err != nil {
		t.Fatalf("second upload: %v", err)
	}
	if !out.Duplicate {
		t.Fatal("expected idempotent duplicate")
	}
	if len(pub.published) != 1 {
		t.Fatalf("REGISTERED duplicate must not republish; got %d events", len(pub.published))
	}
}

func TestUpload_OtherOwnerDuplicate_ReturnsEvidence(t *testing.T) {
	uc, _, _, pub := newUploadFixture(t)
	data := zipFixture(t)

	first, err := uc.Upload(context.Background(), UploadInput{OwnerID: uuid.New(), Data: data})
	if err != nil {
		t.Fatalf("first upload: %v", err)
	}

	_, err = uc.Upload(context.Background(), UploadInput{OwnerID: uuid.New(), Data: data})
	var dup *DuplicateError
	if !errors.As(err, &dup) {
		t.Fatalf("expected DuplicateError; got %v", err)
	}
	if dup.ExistingAssetID != first.Asset.ID {
		t.Fatalf("evidence must point at existing asset %s; got %s", first.Asset.ID, dup.ExistingAssetID)
	}
	if len(pub.published) != 1 {
		t.Fatalf("rejected upload must not publish; got %d events", len(pub.published))
	}
}

func TestUpload_InvalidZip_NoSideEffects(t *testing.T) {
	uc, repo, ipfsC, pub := newUploadFixture(t)

	_, err := uc.Upload(context.Background(), UploadInput{OwnerID: uuid.New(), Data: []byte("not a zip")})
	if !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
	if len(repo.byHash) != 0 || ipfsC.adds != 0 || len(pub.published) != 0 {
		t.Fatal("invalid bundle must not touch repo, IPFS, or queue")
	}
}

func TestUpload_PublishFails_SurfacesError(t *testing.T) {
	uc, repo, _, pub := newUploadFixture(t)
	pub.err = errors.New("broker down")

	_, err := uc.Upload(context.Background(), UploadInput{OwnerID: uuid.New(), Data: zipFixture(t)})
	if err == nil {
		t.Fatal("expected error when publish fails")
	}
	// The row exists (client retry hits the idempotent branch and republishes).
	if len(repo.byHash) != 1 {
		t.Fatalf("expected row to remain; got %d", len(repo.byHash))
	}
}

func TestUpload_MissingOwner_Fails(t *testing.T) {
	uc, _, _, _ := newUploadFixture(t)
	if _, err := uc.Upload(context.Background(), UploadInput{Data: zipFixture(t)}); err == nil {
		t.Fatal("expected error for missing owner")
	}
}
