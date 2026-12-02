package repository

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func newPreview(a *entity.Asset, strategy string) *entity.Preview {
	return &entity.Preview{ID: uuid.New(), AssetID: a.ID, ContentHash: a.ContentHash, BundleVersion: 1, Strategy: strategy,
		Status: entity.PreviewScanning, Labels: entity.LabelsNames, RequestedBy: a.OwnerID}
}

func TestPreviewRepo_CreateGet_RoundTripAndOutbox(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewWorkflow)
	p.Status, p.Selection = entity.PreviewQueued, []string{"flow.json"}
	key := uuid.NewString()
	if err := pr.Create(context.Background(), p, OutboxEvent{Exchange: ExchangeAssetEvents, RoutingKey: "asset.preview", Payload: map[string]string{"k": key}}); err != nil {
		t.Fatal(err)
	}
	got, err := pr.Get(context.Background(), p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != entity.PreviewQueued || got.ContentHash != a.ContentHash || !slices.Equal(got.Selection, []string{"flow.json"}) ||
		got.Labels != entity.LabelsNames || got.RequestedBy != a.OwnerID || got.CreatedAt.IsZero() {
		t.Fatalf("%+v", got)
	}
	if pendingOutbox(t, pool, key) != 1 {
		t.Fatal("event not written with the preview")
	}
	list, err := pr.ListByAsset(context.Background(), a.ID)
	if err != nil || len(list) != 1 || list[0].ID != p.ID {
		t.Fatalf("list %v %v", list, err)
	}
	if n, err := pr.CountCreatedSince(context.Background(), a.OwnerID, time.Now().Add(-time.Hour)); err != nil || n != 1 {
		t.Fatalf("count %d %v", n, err)
	}
	if _, err := pr.Get(context.Background(), uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing: %v", err)
	}
}

func TestPreviewRepo_PartialUnique_AfterFailedAllowed(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	first := newPreview(a, entity.PreviewImages)
	if err := pr.Create(context.Background(), first); err != nil {
		t.Fatal(err)
	}
	if err := pr.Create(context.Background(), newPreview(a, entity.PreviewImages)); !errors.Is(err, ErrPreviewExists) {
		t.Fatalf("second live preview: %v", err)
	}
	ok, err := pr.Move(context.Background(), PreviewMove{ID: first.ID, From: []string{entity.PreviewScanning}, To: entity.PreviewFailed,
		ErrorCode: entity.PreviewErrInternal, ErrorDetail: "x"})
	if err != nil || !ok {
		t.Fatalf("fail: %v %v", ok, err)
	}
	if err := pr.Create(context.Background(), newPreview(a, entity.PreviewImages)); err != nil {
		t.Fatalf("after FAILED: %v", err)
	}
	got, _ := pr.Get(context.Background(), first.ID)
	if got.ErrorCode != entity.PreviewErrInternal || got.ErrorDetail != "x" {
		t.Fatalf("%+v", got)
	}
}

func TestPreviewRepo_CAS_OneWinner(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	wins := make(chan bool, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewScanning}, Attempt: 0,
				To: entity.PreviewScanning, NextAttempt: true})
			if err != nil {
				t.Error(err)
			}
			wins <- ok
		}()
	}
	wg.Wait()
	close(wins)
	n := 0
	for ok := range wins {
		if ok {
			n++
		}
	}
	got, _ := pr.Get(context.Background(), p.ID)
	if n != 1 || got.Attempt != 1 {
		t.Fatalf("%d winners, attempt %d", n, got.Attempt)
	}
}

func TestPreviewRepo_WrongAttempt_NoWrite(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	p.Status, p.Attempt = entity.PreviewSelecting, 2
	key := uuid.NewString()
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	ok, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewSelecting}, Attempt: 1, To: entity.PreviewQueued,
		Selection: []string{"a.png"}, Events: []OutboxEvent{{Exchange: ExchangeAssetEvents, RoutingKey: "asset.preview", Payload: map[string]string{"k": key}}}})
	if err != nil || ok {
		t.Fatalf("stale attempt moved: %v %v", ok, err)
	}
	got, _ := pr.Get(context.Background(), p.ID)
	if got.Status != entity.PreviewSelecting || len(got.Selection) != 0 || pendingOutbox(t, pool, key) != 0 {
		t.Fatalf("stale write leaked: %+v", got)
	}
	if _, err := pr.Move(context.Background(), PreviewMove{ID: p.ID, From: []string{entity.PreviewSelecting}, Attempt: 2, To: entity.PreviewRendering}); err == nil {
		t.Fatal("a move the state table refuses was accepted")
	}
}

func TestPreviewRepo_TerminalRowsNeverChange(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	pr := NewPreviewRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	p := newPreview(a, entity.PreviewImages)
	now := time.Now().UTC()
	p.Status, p.DisabledAt, p.DisabledBy, p.DisabledReason = entity.PreviewDisabled, &now, &a.OwnerID, "test reason"
	if err := pr.Create(context.Background(), p); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE asset_previews SET status = 'READY' WHERE id = $1`, p.ID); err == nil {
		t.Fatal("a DISABLED preview was revived by SQL")
	}
}
