package usecase

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
)

const testWallet = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01"

var testBuckets = Buckets{Staging: "asset-staging", Originals: "asset-originals"}

func newUploadFixture(t *testing.T) (*UploadUsecase, *fakeAssetRepo, *fakeStore) {
	t.Helper()
	repo, store := newFakeAssetRepo(), newFakeStore()
	return NewUploadUsecase(repo, store, testBuckets, 500<<20), repo, store
}

func validInput(owner uuid.UUID, size int64) CreateInput {
	return CreateInput{
		OwnerID: owner, Wallet: testWallet, Title: "  Landing page kit ", Category: "web-template",
		AssetType: "template_web", Tags: []string{" React ", "tailwind"}, FileName: "kit.ZIP", FileSize: size,
	}
}

// uploadBundle runs create → client upload → complete and returns the asset id.
func uploadBundle(t *testing.T, uc *UploadUsecase, store *fakeStore, in CreateInput, data []byte) uuid.UUID {
	t.Helper()
	a, plan, err := uc.CreateDraft(context.Background(), in)
	if err != nil {
		t.Fatalf("CreateDraft: %v", err)
	}
	store.pending[a.ID.String()+"/bundle.zip"] = data
	parts := make([]storage.Part, len(plan.Parts))
	for i := range parts {
		parts[i] = storage.Part{Number: i + 1, ETag: "etag"}
	}
	if _, err := uc.CompleteUpload(context.Background(), in.OwnerID, a.ID, parts); err != nil {
		t.Fatalf("CompleteUpload: %v", err)
	}
	return a.ID
}

func TestCreateDraft_Valid_DraftWithPresignedParts(t *testing.T) {
	uc, repo, _ := newUploadFixture(t)
	a, plan, err := uc.CreateDraft(context.Background(), validInput(uuid.New(), 40<<20))
	if err != nil {
		t.Fatal(err)
	}
	if a.Status != entity.StatusDraft || a.Title != "Landing page kit" || a.License != "personal" ||
		a.SellerWallet != strings.ToLower(testWallet) || a.Tags[0] != "react" {
		t.Fatalf("unexpected asset %+v", a)
	}
	if len(plan.Parts) != 3 || plan.PartSize != 16<<20 || plan.Parts[2].N != 3 {
		t.Fatalf("40MB must be 3 parts of 16MB, got %+v", plan)
	}
	if s := repo.sessions[a.ID]; s == nil || s.DeclaredSize != 40<<20 || s.ObjectKey != a.ID.String()+"/bundle.zip" {
		t.Fatalf("upload session not stored: %+v", s)
	}
}

func TestCreateDraft_InvalidInput_ValidationErrorNothingStored(t *testing.T) {
	cases := map[string]func(*CreateInput){
		"short title":     func(in *CreateInput) { in.Title = "abc" },
		"bad type":        func(in *CreateInput) { in.AssetType = "video" },
		"unknown cat":     func(in *CreateInput) { in.Category = "nope" },
		"not zip":         func(in *CreateInput) { in.FileName = "kit.rar" },
		"empty file":      func(in *CreateInput) { in.FileSize = 0 },
		"too big":         func(in *CreateInput) { in.FileSize = 501 << 20 },
		"bad sha":         func(in *CreateInput) { in.SHA256 = "XYZ" },
		"bad license":     func(in *CreateInput) { in.License = "gpl" },
		"too many tags":   func(in *CreateInput) { in.Tags = strings.Split("a,b,c,d,e,f,g,h,i,j,k", ",") },
		"long tag":        func(in *CreateInput) { in.Tags = []string{strings.Repeat("x", 33)} },
		"long desc":       func(in *CreateInput) { in.Description = strings.Repeat("x", 5001) },
		"title too long":  func(in *CreateInput) { in.Title = strings.Repeat("x", 121) },
		"blank tag":       func(in *CreateInput) { in.Tags = []string{"  "} },
		"sha uppercase":   func(in *CreateInput) { in.SHA256 = strings.Repeat("A", 64) },
		"zip in the name": func(in *CreateInput) { in.FileName = "kit.zip.exe" },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			uc, repo, _ := newUploadFixture(t)
			in := validInput(uuid.New(), 1024)
			mutate(&in)
			_, _, err := uc.CreateDraft(context.Background(), in)
			var ve *ValidationError
			if !errors.As(err, &ve) {
				t.Fatalf("want ValidationError, got %v", err)
			}
			if len(repo.byID) != 0 {
				t.Fatal("nothing may be stored on validation failure")
			}
		})
	}
}

func TestCreateDraft_NoWallet_WalletRequired(t *testing.T) {
	uc, _, _ := newUploadFixture(t)
	in := validInput(uuid.New(), 1024)
	in.Wallet = ""
	if _, _, err := uc.CreateDraft(context.Background(), in); !errors.Is(err, ErrWalletRequired) {
		t.Fatalf("want ErrWalletRequired, got %v", err)
	}
}

func TestCreateDraft_NewVersionOfOwnAsset_LinksParent(t *testing.T) {
	uc, repo, _ := newUploadFixture(t)
	owner := uuid.New()
	parent := &entity.Asset{ID: uuid.New(), OwnerID: owner, Status: entity.StatusRegistered, Version: 2, ContentHash: "h1"}
	repo.byID[parent.ID] = parent
	in := validInput(owner, 1024)
	in.ParentAssetID = &parent.ID
	a, _, err := uc.CreateDraft(context.Background(), in)
	if err != nil {
		t.Fatal(err)
	}
	if a.Version != 3 || a.ParentHash != "h1" || *a.ParentAssetID != parent.ID {
		t.Fatalf("parent not linked: %+v", a)
	}
}

func TestCompleteUpload_Valid_PendingWithProcessJob(t *testing.T) {
	uc, repo, store := newUploadFixture(t)
	owner := uuid.New()
	id := uploadBundle(t, uc, store, validInput(owner, 5), []byte("hello"))

	a := repo.byID[id]
	if a.Status != entity.StatusPending || a.StagingKey != id.String()+"/bundle.zip" {
		t.Fatalf("want PENDING with staging key, got %s %q", a.Status, a.StagingKey)
	}
	if len(repo.outbox) != 1 || repo.outbox[0].RoutingKey != TopicAssetProcess {
		t.Fatalf("want one asset.process job, got %+v", repo.outbox)
	}

	// Repeating the call is idempotent.
	again, err := uc.CompleteUpload(context.Background(), owner, id, []storage.Part{{Number: 1, ETag: "etag"}})
	if err != nil || again.Status != entity.StatusPending || len(repo.outbox) != 1 {
		t.Fatalf("repeat must be a no-op: %v %+v", err, repo.outbox)
	}
}

func TestCompleteUpload_BadParts_UploadIncomplete(t *testing.T) {
	uc, repo, _ := newUploadFixture(t)
	owner := uuid.New()
	a, _, err := uc.CreateDraft(context.Background(), validInput(owner, 20<<20)) // 2 parts
	if err != nil {
		t.Fatal(err)
	}
	for name, parts := range map[string][]storage.Part{
		"missing part":   {{Number: 1, ETag: "e"}},
		"out of order":   {{Number: 2, ETag: "e"}, {Number: 1, ETag: "e"}},
		"empty etag":     {{Number: 1, ETag: "e"}, {Number: 2, ETag: ""}},
		"never uploaded": {{Number: 1, ETag: "e"}, {Number: 2, ETag: "e"}}, // store has no bytes
	} {
		if _, err := uc.CompleteUpload(context.Background(), owner, a.ID, parts); !errors.Is(err, ErrUploadIncomplete) {
			t.Fatalf("%s: want ErrUploadIncomplete, got %v", name, err)
		}
	}
	if repo.byID[a.ID].Status != entity.StatusDraft {
		t.Fatal("asset must stay DRAFT")
	}
}

func TestCompleteUpload_OtherOwnerOrExpired_Rejected(t *testing.T) {
	uc, repo, _ := newUploadFixture(t)
	owner := uuid.New()
	a, _, _ := uc.CreateDraft(context.Background(), validInput(owner, 5))
	parts := []storage.Part{{Number: 1, ETag: "e"}}
	if _, err := uc.CompleteUpload(context.Background(), uuid.New(), a.ID, parts); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("other owner: want ErrNotFound, got %v", err)
	}
	repo.sessions[a.ID].ExpiresAt = time.Now().Add(-time.Minute)
	if _, err := uc.CompleteUpload(context.Background(), owner, a.ID, parts); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("expired: want ErrInvalidState, got %v", err)
	}
}

func TestDelete_Draft_AbortsUploadAndHides(t *testing.T) {
	uc, repo, store := newUploadFixture(t)
	owner := uuid.New()
	a, _, _ := uc.CreateDraft(context.Background(), validInput(owner, 5))
	if err := uc.Delete(context.Background(), owner, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, ok := repo.byID[a.ID]; ok || len(store.aborted) != 1 {
		t.Fatalf("draft must be soft-deleted and its upload aborted (aborted=%v)", store.aborted)
	}
}

func TestDelete_Registered_InvalidState(t *testing.T) {
	uc, repo, _ := newUploadFixture(t)
	owner := uuid.New()
	a := &entity.Asset{ID: uuid.New(), OwnerID: owner, Status: entity.StatusRegistered}
	repo.byID[a.ID] = a
	if err := uc.Delete(context.Background(), owner, a.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("want ErrInvalidState, got %v", err)
	}
}
