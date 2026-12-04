package repository

import (
	"context"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// Integration tests run against a real, already-migrated Postgres:
//
//	TEST_DATABASE_URL=postgres://... go test ./internal/repository/
//
// They are skipped when the variable is unset (plain `go test ./...`).
func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func newAsset(status string) *entity.Asset {
	return &entity.Asset{
		ID: uuid.New(), OwnerID: uuid.New(), ContentHash: uuid.NewString()[:32] + uuid.NewString()[:32],
		Title: "it", Status: status, Tags: []string{"react", "next"},
	}
}

func pendingOutbox(t *testing.T, pool *pgxpool.Pool, key string) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(),
		`SELECT count(*) FROM asset_outbox WHERE published_at IS NULL AND payload->>'k' = $1`, key).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestRepository_CreateAndGet_RoundTripsAllFields(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusDetecting)
	a.AssetType, a.Category, a.SellerWallet = "template_web", "landing-page", "0xabc"

	if err := repo.Create(ctx, a, "user"); err != nil {
		t.Fatalf("create: %v", err)
	}
	got, err := repo.GetByID(ctx, a.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if got.Status != entity.StatusDetecting || got.AssetType != "template_web" || got.License != "personal" ||
		got.SaleStatus != entity.SaleDraft || len(got.Tags) != 2 || got.PriceAVAXWei != nil || got.SellerWallet != "0xabc" {
		t.Fatalf("round trip mismatch: %+v", got)
	}
	byHash, err := repo.GetByContentHash(ctx, a.ContentHash)
	if err != nil || byHash.ID != a.ID {
		t.Fatalf("by hash: %v %+v", err, byHash)
	}
	if _, err := repo.GetByID(ctx, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("want ErrNotFound, got %v", err)
	}
}

func TestRepository_Create_RollsBackAssetWhenOutboxFails(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	a := newAsset(entity.StatusDetecting)

	// A channel cannot be marshalled: the outbox insert fails inside the tx.
	err := repo.Create(context.Background(), a, "user", OutboxEvent{Exchange: "x", RoutingKey: "y", Payload: make(chan int)})
	if err == nil {
		t.Fatal("expected error")
	}
	if _, err := repo.GetByID(context.Background(), a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("asset must not exist after rollback; got %v", err)
	}
}

func TestRepository_Transition_CompareAndSetWithHistoryAndOutbox(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusDetecting)
	if err := repo.Create(ctx, a, "user"); err != nil {
		t.Fatal(err)
	}
	key := uuid.NewString()
	verdict := "PASS"

	err := repo.Transition(ctx, Transition{
		ID: a.ID, From: entity.StatusDetecting, To: entity.StatusPassed, Cause: "ai",
		DetectionVerdict: &verdict, DetectionReport: []byte(`{"verdict":"PASS","summary":{"files_scanned":1}}`),
		Events: []OutboxEvent{{Exchange: ExchangeAssetEvents, RoutingKey: "t", Payload: map[string]string{"k": key}}},
	})
	if err != nil {
		t.Fatalf("transition: %v", err)
	}
	// Same move again: the asset is no longer DETECTING.
	err = repo.Transition(ctx, Transition{ID: a.ID, From: entity.StatusDetecting, To: entity.StatusPassed, Cause: "ai",
		Events: []OutboxEvent{{Exchange: ExchangeAssetEvents, RoutingKey: "t", Payload: map[string]string{"k": key}}}})
	if !errors.Is(err, ErrStaleState) {
		t.Fatalf("second transition: want ErrStaleState, got %v", err)
	}

	got, _ := repo.GetByID(ctx, a.ID)
	if got.Status != entity.StatusPassed || got.DetectionVerdict != "PASS" {
		t.Fatalf("not applied: %+v", got)
	}
	hist, err := sqlcdb.New(pool).ListStatusHistory(ctx, a.ID)
	if err != nil || len(hist) != 2 || hist[1].ToStatus != entity.StatusPassed || *hist[1].FromStatus != entity.StatusDetecting {
		t.Fatalf("history: %v %+v", err, hist)
	}
	if n := pendingOutbox(t, pool, key); n != 1 {
		t.Fatalf("exactly one outbox row expected (stale transition rolled back); got %d", n)
	}
}

// Rows written before D-12 hold PASS with nothing compared; no reader of this repository sees a PASS.
func TestRepository_OldPassRow_ReadAsNotCovered(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusDetecting)
	if err := repo.Create(ctx, a, "user"); err != nil {
		t.Fatal(err)
	}
	verdict, level := "PASS", "safe"
	if err := repo.Transition(ctx, Transition{ID: a.ID, From: entity.StatusDetecting, To: entity.StatusPassed, Cause: "ai",
		DetectionVerdict: &verdict, DetectionLevel: &level,
		DetectionReport: []byte(`{"verdict":"PASS","level":"safe","summary":{"files_scanned":0,"files_skipped":18}}`)}); err != nil {
		t.Fatal(err)
	}
	got, err := repo.GetByID(ctx, a.ID)
	if err != nil || got.DetectionVerdict != entity.VerdictNotCovered {
		t.Fatalf("%v %+v", err, got)
	}
	mine, err := repo.ListOwner(ctx, a.OwnerID, nil, nil, uuid.Nil, 10)
	if err != nil || len(mine) != 1 || mine[0].DetectionVerdict != entity.VerdictNotCovered {
		t.Fatalf("%v %+v", err, mine)
	}
}

func TestRepository_LastTransitionAt_OnlyThatAssetStatusAndCause(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a, other := newAsset(entity.StatusPending), newAsset(entity.StatusPending)
	for _, x := range []*entity.Asset{a, other} {
		if err := repo.Create(ctx, x, "user"); err != nil {
			t.Fatal(err)
		}
	}
	if at, err := repo.LastTransitionAt(ctx, a.ID, entity.StatusDetecting, "worker"); err != nil || at != nil {
		t.Fatalf("no row yet: %v %v", at, err)
	}
	if err := repo.Transition(ctx, Transition{ID: a.ID, From: entity.StatusPending, To: entity.StatusDetecting, Cause: "worker"}); err != nil {
		t.Fatal(err)
	}
	at, err := repo.LastTransitionAt(ctx, a.ID, entity.StatusDetecting, "worker")
	if err != nil || at == nil || time.Since(*at) > time.Minute || time.Since(*at) < -time.Minute {
		t.Fatalf("%v %v", at, err)
	}
	for _, q := range []struct {
		id        uuid.UUID
		to, cause string
	}{{other.ID, entity.StatusDetecting, "worker"}, {a.ID, entity.StatusDetecting, "cron"}, {a.ID, entity.StatusPassed, "worker"}} {
		if at, err := repo.LastTransitionAt(ctx, q.id, q.to, q.cause); err != nil || at != nil {
			t.Errorf("%+v: %v %v", q, at, err)
		}
	}
}

func TestRepository_Transition_ConcurrentMovesOnlyOneWins(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusDetecting)
	if err := repo.Create(ctx, a, "user"); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	results := make(chan error, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results <- repo.Transition(ctx, Transition{ID: a.ID, From: entity.StatusDetecting, To: entity.StatusPassed, Cause: "ai"})
		}()
	}
	wg.Wait()
	close(results)
	wins := 0
	for err := range results {
		switch {
		case err == nil:
			wins++
		case !errors.Is(err, ErrStaleState):
			t.Errorf("unexpected error: %v", err)
		}
	}
	if wins != 1 {
		t.Fatalf("exactly one concurrent transition must win; got %d", wins)
	}
}

func TestOutbox_PublishPending_StopsAtFirstFailureAndKeepsPrefix(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	outbox := NewOutboxRepository(pool)
	ctx := context.Background()
	// Drain leftovers from other tests so this run sees only its own rows.
	if _, err := outbox.PublishPending(ctx, 1000, func(uuid.UUID, string, string, []byte) error { return nil }); err != nil {
		t.Fatal(err)
	}
	keys := []string{uuid.NewString(), uuid.NewString(), uuid.NewString()}
	for _, k := range keys {
		if err := repo.Create(ctx, newAsset(entity.StatusDetecting), "user",
			OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "t", Payload: map[string]string{"k": k}}); err != nil {
			t.Fatal(err)
		}
	}

	calls := 0
	n, err := outbox.PublishPending(ctx, 100, func(_ uuid.UUID, ex, _ string, _ []byte) error {
		calls++
		if ex != ExchangePlatformEvents {
			t.Errorf("exchange not carried: %s", ex)
		}
		if calls == 2 {
			return errors.New("broker down")
		}
		return nil
	})
	if err == nil || n != 1 {
		t.Fatalf("want 1 published + error; got %d, %v", n, err)
	}
	if pendingOutbox(t, pool, keys[0]) != 0 || pendingOutbox(t, pool, keys[1]) != 1 || pendingOutbox(t, pool, keys[2]) != 1 {
		t.Fatal("only the prefix before the failure may be marked published")
	}

	n, err = outbox.PublishPending(ctx, 100, func(uuid.UUID, string, string, []byte) error { return nil })
	if err != nil || n != 2 {
		t.Fatalf("retry must publish the remaining 2; got %d, %v", n, err)
	}
}

func TestSchema_ListedRequiresRegisteredAndVNDPrice(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusPassed)
	if err := repo.Create(ctx, a, "user"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET sale_status='LISTED', price_vnd=1000, price_avax_wei=1 WHERE id=$1`, a.ID); err == nil {
		t.Fatal("PASSED asset must not be LISTED")
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET status='REGISTERED', sale_status='LISTED', price_avax_wei=1 WHERE id=$1`, a.ID); err == nil {
		t.Fatal("LISTED needs a VND price")
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET status='REGISTERED', sale_status='LISTED', price_vnd=1000,
		price_avax_wei=12345678901234567890123 WHERE id=$1`, a.ID); err != nil {
		t.Fatalf("valid listing rejected: %v", err)
	}
	got, _ := repo.GetByID(ctx, a.ID)
	if got.PriceAVAXWei == nil || *got.PriceAVAXWei != "12345678901234567890123" {
		t.Fatalf("wei must round-trip exactly as a decimal string; got %v", got.PriceAVAXWei)
	}
}

func TestMarketQueries_SaleStatusETagAndKeysetPages(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `TRUNCATE evidence_anchor_leaves, evidence_anchor_batches, evidence_receipts, asset_files, preview_views, preview_pages, preview_candidates, asset_previews; DELETE FROM cart_items; DELETE FROM asset_licenses; DELETE FROM issued_licenses; DELETE FROM entitlements; DELETE FROM asset_stats_daily;
		DELETE FROM asset_status_history; DELETE FROM asset_outbox; DELETE FROM assets`); err != nil {
		t.Fatal(err)
	}

	// 30 registered assets with tied prices, then listed through the real query.
	owner := uuid.New()
	for i := 0; i < 30; i++ {
		a := newAsset(entity.StatusRegistered)
		a.OwnerID, a.Category, a.AssetType = owner, []string{"web-app", "ui-kit"}[i%2], "template_web"
		if err := repo.Create(ctx, a, "seed"); err != nil {
			t.Fatal(err)
		}
		got, _ := repo.GetByID(ctx, a.ID)
		vnd, wei := int64(1000*(i%4+1)), "123456789012345678901234567890"
		if err := repo.UpdateMetadata(ctx, a.ID, owner, got.UpdatedAt.Add(time.Microsecond), MetadataPatch{PriceVND: &vnd}); !errors.Is(err, ErrStaleState) {
			t.Fatalf("wrong ETag must be stale, got %v", err)
		}
		if err := repo.UpdateMetadata(ctx, a.ID, owner, got.UpdatedAt, MetadataPatch{PriceVND: &vnd, PriceAVAXWei: &wei, Tags: []string{"x"}}); err != nil {
			t.Fatalf("UpdateMetadata: %v", err)
		}
		if err := repo.SetSaleStatus(ctx, a.ID, owner, entity.SaleDraft, entity.SaleListed,
			OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "asset.listed", Payload: map[string]string{"k": "it-listed"}}); err != nil {
			t.Fatalf("SetSaleStatus: %v", err)
		}
	}
	if err := repo.SetSaleStatus(ctx, uuid.New(), owner, entity.SaleDraft, entity.SaleListed); !errors.Is(err, ErrStaleState) {
		t.Fatalf("unknown asset must be stale, got %v", err)
	}
	if n := pendingOutbox(t, pool, "it-listed"); n != 30 {
		t.Fatalf("want 30 listed events in the outbox, got %d", n)
	}

	for _, sort := range []string{SortNewest, SortPriceAsc, SortPriceDesc} {
		seen := map[uuid.UUID]bool{}
		q := ListQuery{Sort: sort, Limit: 7}
		for {
			rows, err := repo.ListListed(ctx, q)
			if err != nil {
				t.Fatalf("%s: %v", sort, err)
			}
			for _, r := range rows {
				if seen[r.ID] {
					t.Fatalf("%s: duplicate", sort)
				}
				seen[r.ID] = true
			}
			if len(rows) < int(q.Limit) {
				break
			}
			last := rows[len(rows)-1]
			q.AfterListedAt, q.AfterPrice, q.AfterID = last.ListedAt, last.PriceVND, last.ID
		}
		if len(seen) != 30 {
			t.Fatalf("%s: paged %d of 30", sort, len(seen))
		}
	}
	cat := "ui-kit"
	if rows, _ := repo.ListListed(ctx, ListQuery{Sort: SortNewest, Category: &cat, Limit: 48}); len(rows) != 15 {
		t.Fatalf("category filter: %d", len(rows))
	}
	if rows, _ := repo.ListOwner(ctx, owner, nil, nil, uuid.Nil, 48); len(rows) != 30 {
		t.Fatalf("ListOwner: %d", len(rows))
	}
	if rows, _ := repo.ListAllListed(ctx, uuid.Nil, 500); len(rows) != 30 || *rows[0].PriceAVAXWei != "123456789012345678901234567890" {
		t.Fatalf("ListAllListed: %d", len(rows))
	}
	if cats, err := repo.ListCategories(ctx); err != nil || len(cats) != 10 {
		t.Fatalf("ListCategories: %d %v", len(cats), err)
	}

	// Unlist, and attestation only sticks to PASSED assets of the same wallet.
	one, _ := repo.ListAllListed(ctx, uuid.Nil, 1)
	if err := repo.SetSaleStatus(ctx, one[0].ID, owner, entity.SaleListed, entity.SalePaused); err != nil {
		t.Fatal(err)
	}
	p := newAsset(entity.StatusPassed)
	p.SellerWallet = "0xabcdef0123456789abcdef0123456789abcdef01"
	if err := repo.Create(ctx, p, "seed"); err != nil {
		t.Fatal(err)
	}
	if ok, err := repo.SetAttestation(ctx, p.ID, "0xABCDEF0123456789abcdef0123456789ABCDEF01", []byte(`{"a":1}`)); err != nil || !ok {
		t.Fatalf("SetAttestation (case-insensitive wallet): %v %v", ok, err)
	}
	if ok, _ := repo.SetAttestation(ctx, p.ID, "0x"+strings.Repeat("1", 40), []byte(`{}`)); ok {
		t.Fatal("attestation for another wallet must not stick")
	}
}

// Module 06 (ADR-006 Q8): the freeze SQL — pause + event only if listed, one
// freeze per asset, the owner cannot relist, only the freezing case lifts it.
func TestFreezeQueries_PauseBlockRelist(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, a, "seed"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET sale_status='LISTED', price_vnd=1000, price_avax_wei=1 WHERE id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	ev := func(k string) OutboxEvent {
		return OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "asset." + k, Payload: map[string]string{"k": k + "-" + a.ID.String()}}
	}
	caseID := uuid.New()
	if ok, err := repo.Freeze(ctx, a.ID, caseID, ev("delisted")); err != nil || !ok {
		t.Fatalf("freeze: %v %v", ok, err)
	}
	if ok, err := repo.Freeze(ctx, a.ID, uuid.New(), ev("delisted")); err != nil || ok {
		t.Fatalf("second freeze: %v %v", ok, err)
	}
	got, _ := repo.GetByID(ctx, a.ID)
	if got.SaleStatus != entity.SalePaused || pendingOutbox(t, pool, "delisted-"+a.ID.String()) != 1 {
		t.Fatalf("frozen asset: %s", got.SaleStatus)
	}
	if frozen, _ := repo.IsFrozen(ctx, a.ID); !frozen {
		t.Fatal("IsFrozen")
	}
	if err := repo.SetSaleStatus(ctx, a.ID, a.OwnerID, entity.SalePaused, entity.SaleListed); !errors.Is(err, ErrStaleState) {
		t.Fatalf("owner relisting a frozen asset: %v", err)
	}
	if ok, err := repo.Unfreeze(ctx, a.ID, uuid.New(), ev("listed")); err != nil || ok {
		t.Fatalf("another case lifting: %v %v", ok, err)
	}
	if ok, err := repo.Unfreeze(ctx, a.ID, caseID, ev("listed")); err != nil || !ok {
		t.Fatalf("unfreeze: %v %v", ok, err)
	}
	got, _ = repo.GetByID(ctx, a.ID)
	if got.SaleStatus != entity.SaleListed || pendingOutbox(t, pool, "listed-"+a.ID.String()) != 1 {
		t.Fatalf("relisted: %s", got.SaleStatus)
	}
	if frozen, _ := repo.IsFrozen(ctx, a.ID); frozen {
		t.Fatal("freeze row left behind")
	}
	if ok, err := repo.Freeze(ctx, uuid.New(), caseID, ev("delisted")); err != nil || ok {
		t.Fatalf("unknown asset: %v %v", ok, err)
	}
}

// Module 06 Phase 6: removal for an enforced violation — soft delete that keeps
// the content hash, drops the freeze, writes asset.delisted only if listed, once.
func TestRemoveForViolation_SoftDeleteKeepsHashOnce(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, a, "seed"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET sale_status='LISTED', price_vnd=1000, price_avax_wei=1 WHERE id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	ev := OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "asset.delisted", Payload: map[string]string{"k": "removed-" + a.ID.String()}}
	if ok, err := repo.Freeze(ctx, a.ID, uuid.New(), OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "asset.delisted",
		Payload: map[string]string{"k": "frozen-" + a.ID.String()}}); err != nil || !ok {
		t.Fatalf("freeze: %v %v", ok, err)
	}
	for i, want := range []bool{true, false} {
		if ok, err := repo.RemoveForViolation(ctx, a.ID, ev); err != nil || ok != want {
			t.Fatalf("remove #%d: %v %v", i, ok, err)
		}
	}
	if _, err := repo.GetByID(ctx, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("removed asset still visible: %v", err)
	}
	var hash *string
	var sale string
	if err := pool.QueryRow(ctx, `SELECT content_hash, sale_status FROM assets WHERE id = $1`, a.ID).Scan(&hash, &sale); err != nil {
		t.Fatal(err)
	}
	if hash == nil || *hash != a.ContentHash || sale != entity.SalePaused {
		t.Fatalf("hash must be kept, sale paused: %v %s", hash, sale)
	}
	if frozen, _ := repo.IsFrozen(ctx, a.ID); frozen || pendingOutbox(t, pool, "removed-"+a.ID.String()) != 0 {
		t.Fatal("frozen asset was already delisted: no second event, no freeze row")
	}

	b := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, b, "seed"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET sale_status='LISTED', price_vnd=1000, price_avax_wei=1 WHERE id=$1`, b.ID); err != nil {
		t.Fatal(err)
	}
	ev.Payload = map[string]string{"k": "removed-" + b.ID.String()}
	if ok, err := repo.RemoveForViolation(ctx, b.ID, ev); err != nil || !ok || pendingOutbox(t, pool, "removed-"+b.ID.String()) != 1 {
		t.Fatalf("listed asset: one asset.delisted: %v %v", ok, err)
	}
	// Phase 8: overturned on appeal → back, paused; an owner-deleted asset (hash cleared) is not resurrected.
	for i, want := range []bool{true, false} {
		if ok, err := repo.RestoreAfterAppeal(ctx, b.ID); err != nil || ok != want {
			t.Fatalf("restore #%d: %v %v", i, ok, err)
		}
	}
	if got, err := repo.GetByID(ctx, b.ID); err != nil || got.SaleStatus != entity.SalePaused {
		t.Fatalf("restored asset: %v %+v", err, got)
	}
	c := newAsset(entity.StatusPassed)
	if err := repo.Create(ctx, c, "seed"); err != nil {
		t.Fatal(err)
	}
	if err := repo.SoftDelete(ctx, c.ID, c.OwnerID); err != nil {
		t.Fatal(err)
	}
	if ok, err := repo.RestoreAfterAppeal(ctx, c.ID); err != nil || ok {
		t.Fatalf("owner-deleted asset must stay deleted: %v %v", ok, err)
	}
}

func TestRepository_UpdateImages_StoresImagesAndEventsWithoutBumpingETag(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, a, "user"); err != nil {
		t.Fatal(err)
	}
	before, _ := repo.GetByID(ctx, a.ID)
	if before.Images == nil || len(before.Images) != 0 {
		t.Fatalf("new asset images = %#v, want []", before.Images)
	}
	img := entity.AssetImage{ID: uuid.New(), W: 800, H: 600, Status: entity.ImagePending, RequestedAt: time.Now().UTC().Truncate(time.Microsecond)}
	got, err := repo.UpdateImages(ctx, a.ID, func(x *entity.Asset) ([]OutboxEvent, error) {
		x.Images = append(x.Images, img)
		return []OutboxEvent{{Exchange: ExchangePlatformEvents, RoutingKey: "image.moderate", Payload: map[string]string{"k": "img-" + a.ID.String()}}}, nil
	})
	if err != nil || len(got.Images) != 1 {
		t.Fatalf("UpdateImages: %v %+v", err, got)
	}
	after, _ := repo.GetByID(ctx, a.ID)
	if len(after.Images) != 1 || after.Images[0] != img {
		t.Fatalf("stored images = %+v, want %+v", after.Images, img)
	}
	if !after.UpdatedAt.Equal(before.UpdatedAt) {
		t.Error("UpdateImages bumped updated_at (the PATCH ETag)")
	}
	if n := pendingOutbox(t, pool, "img-"+a.ID.String()); n != 1 {
		t.Errorf("outbox rows = %d, want 1", n)
	}

	pending, err := repo.ListPendingImages(ctx, 1000)
	if err != nil || !containsAsset(pending, a.ID) {
		t.Fatalf("ListPendingImages: %v, found=%v", err, containsAsset(pending, a.ID))
	}

	// An error from fn rolls everything back.
	boom := errors.New("boom")
	if _, err := repo.UpdateImages(ctx, a.ID, func(x *entity.Asset) ([]OutboxEvent, error) {
		x.Images[0].Status = entity.ImageApproved
		return nil, boom
	}); !errors.Is(err, boom) {
		t.Fatalf("err = %v, want boom", err)
	}
	if again, _ := repo.GetByID(ctx, a.ID); again.Images[0].Status != entity.ImagePending {
		t.Error("failed update was not rolled back")
	}

	if _, err := repo.UpdateImages(ctx, a.ID, func(x *entity.Asset) ([]OutboxEvent, error) {
		x.Images[0].Status = entity.ImageApproved
		return nil, nil
	}); err != nil {
		t.Fatal(err)
	}
	if pending, _ := repo.ListPendingImages(ctx, 1000); containsAsset(pending, a.ID) {
		t.Error("approved-only asset still listed as pending")
	}
	if _, err := repo.UpdateImages(ctx, uuid.New(), func(*entity.Asset) ([]OutboxEvent, error) { return nil, nil }); !errors.Is(err, ErrNotFound) {
		t.Errorf("missing asset: err = %v", err)
	}
}

func containsAsset(rows []*entity.Asset, id uuid.UUID) bool {
	for _, r := range rows {
		if r.ID == id {
			return true
		}
	}
	return false
}
