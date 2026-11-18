package usecase

import (
	"bytes"
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func demoAsset(p *pipeline) (uuid.UUID, uuid.UUID) {
	id, owner := uuid.New(), uuid.New()
	p.repo.byID[id] = &entity.Asset{ID: id, OwnerID: owner, Status: entity.StatusRegistered}
	return id, owner
}

func TestSealDemoOriginal_SandboxListing_StoresADownloadableZip(t *testing.T) {
	p := newPipeline(t)
	id, owner := demoAsset(p)

	info, err := p.worker.SealDemoOriginal(context.Background(), &fakeSandbox{on: map[uuid.UUID]bool{owner: true}}, id)
	if err != nil || info == nil {
		t.Fatalf("SealDemoOriginal: info=%v err=%v", info, err)
	}
	a := p.repo.byID[id]
	if a.OriginalKey == "" {
		t.Fatal("the original was not recorded")
	}
	dek, err := crypto.UnwrapDEK(testKEK, a.DEKEncrypted, id)
	if err != nil {
		t.Fatalf("UnwrapDEK: %v", err)
	}
	var plain bytes.Buffer
	stored := p.store.objects[testBuckets.Originals+"/"+a.OriginalKey]
	if err := crypto.Decrypt(&plain, bytes.NewReader(stored), dek, id); err != nil {
		t.Fatalf("Decrypt: %v", err)
	}
	got, err := InspectZipReader(bytes.NewReader(plain.Bytes()), int64(plain.Len()), testLimits)
	if err != nil {
		t.Fatalf("the stored file is not a valid zip: %v", err)
	}
	if got.ContentHash != info.ContentHash || got.FileCount != info.FileCount || got.SizeBytes != info.SizeBytes {
		t.Fatalf("reported %+v, stored %+v", info, got)
	}
}

func TestSealDemoOriginal_RegularSeller_Refused(t *testing.T) {
	p := newPipeline(t)
	id, _ := demoAsset(p)

	_, err := p.worker.SealDemoOriginal(context.Background(), &fakeSandbox{on: map[uuid.UUID]bool{}}, id)
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("err = %v, want ErrForbidden", err)
	}
	if p.repo.byID[id].OriginalKey != "" || len(p.store.objects) != 0 {
		t.Fatal("a regular seller's asset must stay untouched")
	}
}

func TestSealDemoOriginal_AlreadySealed_LeftAlone(t *testing.T) {
	p := newPipeline(t)
	id, owner := demoAsset(p)
	p.repo.byID[id].OriginalKey = "existing"

	info, err := p.worker.SealDemoOriginal(context.Background(), &fakeSandbox{on: map[uuid.UUID]bool{owner: true}}, id)
	if err != nil || info != nil {
		t.Fatalf("info=%v err=%v, want nothing done", info, err)
	}
	if p.repo.byID[id].OriginalKey != "existing" || len(p.store.objects) != 0 {
		t.Fatal("the sealed original was replaced")
	}
}
