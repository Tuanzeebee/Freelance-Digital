package repository

import (
	"context"
	"crypto/sha256"
	"errors"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
)

func sealedAsset(t *testing.T, repo AssetRepository, owner uuid.UUID) *entity.Asset {
	t.Helper()
	a := newAsset(entity.StatusPassed)
	a.OwnerID = owner
	if err := repo.Create(context.Background(), a, "user"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.(*pgAssetRepository).pool.Exec(context.Background(),
		`UPDATE assets SET original_key = 'k/'||id::text WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	return a
}

func file(path, content string) evidence.FileEntry {
	return evidence.FileEntry{Path: path, Size: int64(len(content)), SHA256: sha256.Sum256([]byte(content))}
}

func appendReceipt(ev EvidenceRepository, a *entity.Asset, level, dedupe string) (entity.Receipt, bool, error) {
	return ev.Append(context.Background(), a.ID, ReceiptKey{Level: level, ContentHash: a.ContentHash, Dedupe: dedupe}, receiptFor(a, level, dedupe))
}

// receiptFor builds the next chain row the way the evidence job does.
func receiptFor(a *entity.Asset, level, dedupe string) func(prev []byte, seq int) (entity.Receipt, error) {
	return func(prev []byte, seq int) (entity.Receipt, error) {
		jws := uuid.NewString()
		eh := evidence.EventHash(prev, jws)
		return entity.Receipt{ID: uuid.New(), AssetID: a.ID, Seq: seq, Level: level, ContentHash: a.ContentHash,
			Dedupe: dedupe, Kid: "k1", JWS: jws, PrevHash: prev, EventHash: eh[:], CreatedAt: time.Now().UTC()}, nil
	}
}

func TestEvidence_Append_20Concurrent_OneChain(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ev := NewEvidenceRepository(pool)
	a := sealedAsset(t, repo, uuid.New())
	var wg sync.WaitGroup
	errs := make(chan error, 20)
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, _, err := appendReceipt(ev, a, entity.LevelRender, uuid.NewString())
			errs <- err
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	list, err := ev.List(context.Background(), a.ID)
	if err != nil || len(list) != 20 {
		t.Fatalf("%d receipts, %v", len(list), err)
	}
	var prev []byte
	for i, r := range list {
		if r.Seq != i+1 || string(r.PrevHash) != string(prev) {
			t.Fatalf("chain broken at seq %d", r.Seq)
		}
		if eh := evidence.EventHash(prev, r.JWS); string(eh[:]) != string(r.EventHash) {
			t.Fatalf("event hash of seq %d does not follow", r.Seq)
		}
		prev = r.EventHash
	}
}

func TestEvidence_Append_SameKey_ReturnsExisting(t *testing.T) {
	pool := testPool(t)
	ev := NewEvidenceRepository(pool)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	first, created, err := appendReceipt(ev, a, entity.LevelChecks, "")
	if err != nil || !created {
		t.Fatalf("first: %v %v", created, err)
	}
	again, created, err := appendReceipt(ev, a, entity.LevelChecks, "")
	if err != nil || created || again.ID != first.ID {
		t.Fatalf("redelivery made a second receipt: %v %v %v", created, again.ID, err)
	}
}

func TestEvidence_UpdateOrDelete_Refused(t *testing.T) {
	pool := testPool(t)
	ev := NewEvidenceRepository(pool)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	r, _, err := appendReceipt(ev, a, entity.LevelChecks, "")
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{`UPDATE evidence_receipts SET jws = 'x' WHERE id = $1`, `DELETE FROM evidence_receipts WHERE id = $1`} {
		if _, err := pool.Exec(context.Background(), q, r.ID); err == nil {
			t.Fatalf("%s was allowed", q)
		}
	}
}

func TestEvidence_SaveFiles_Replaces(t *testing.T) {
	pool := testPool(t)
	ev := NewEvidenceRepository(pool)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	ctx := context.Background()
	if err := ev.SaveFiles(ctx, a.ID, []evidence.FileEntry{file("a", "1"), file("b", "2")}); err != nil {
		t.Fatal(err)
	}
	if err := ev.SaveFiles(ctx, a.ID, []evidence.FileEntry{file("a", "1")}); err != nil {
		t.Fatal(err)
	}
	var n int
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM asset_files WHERE asset_id = $1`, a.ID).Scan(&n)
	if n != 1 {
		t.Fatalf("%d rows after replace", n)
	}
}

// catalogueFixture: our asset with three files over the floor and one under it.
func catalogueFixture(t *testing.T, pool *pgxpool.Pool) (EvidenceRepository, *entity.Asset, string) {
	t.Helper()
	ev := NewEvidenceRepository(pool)
	repo := NewAssetRepository(pool)
	mine := sealedAsset(t, repo, uuid.New())
	tag := uuid.NewString() // keeps the hashes of this test apart from other tests
	big := func(s string) string { return s + tag + string(make([]byte, 64)) }
	if err := ev.SaveFiles(context.Background(), mine.ID, []evidence.FileEntry{
		file("a.go", big("a")), file("b.go", big("b")), file("c.go", big("c")), file("tiny", "x"+tag),
	}); err != nil {
		t.Fatal(err)
	}
	return ev, mine, tag
}

func otherAsset(t *testing.T, pool *pgxpool.Pool, owner uuid.UUID, files ...evidence.FileEntry) *entity.Asset {
	t.Helper()
	a := sealedAsset(t, NewAssetRepository(pool), owner)
	if err := NewEvidenceRepository(pool).SaveFiles(context.Background(), a.ID, files); err != nil {
		t.Fatal(err)
	}
	return a
}

func TestCatalogueMatches_OtherSellerMatch_Counted(t *testing.T) {
	pool := testPool(t)
	ev, mine, tag := catalogueFixture(t, pool)
	other := otherAsset(t, pool, uuid.New(), file("copy.go", "a"+tag+string(make([]byte, 64))))
	s, err := ev.CatalogueMatches(context.Background(), mine.ID, mine.OwnerID, 64, 5)
	if err != nil {
		t.Fatal(err)
	}
	if s.FilesChecked != 3 || s.MatchedFiles != 1 || s.MatchedBytes != int64(1+len(tag)+64) ||
		len(s.MatchedAssets) != 1 || s.MatchedAssets[0] != other.ID || s.AssetsCompared < 1 {
		t.Fatalf("%+v", s)
	}
}

func TestCatalogueMatches_CommonAtFiveOwners_Ignored(t *testing.T) {
	pool := testPool(t)
	ev, mine, tag := catalogueFixture(t, pool)
	for i := 0; i < 5; i++ {
		otherAsset(t, pool, uuid.New(), file("vendor/b.go", "b"+tag+string(make([]byte, 64))))
	}
	s, err := ev.CatalogueMatches(context.Background(), mine.ID, mine.OwnerID, 64, 5)
	if err != nil {
		t.Fatal(err)
	}
	if s.MatchedFiles != 0 || s.CommonIgnored != 1 || len(s.MatchedAssets) != 0 {
		t.Fatalf("%+v", s)
	}
}

func TestCatalogueMatches_OwnAssets_Excluded(t *testing.T) {
	pool := testPool(t)
	ev, mine, tag := catalogueFixture(t, pool)
	otherAsset(t, pool, mine.OwnerID, file("a.go", "a"+tag+string(make([]byte, 64))))
	s, err := ev.CatalogueMatches(context.Background(), mine.ID, mine.OwnerID, 64, 5)
	if err != nil || s.MatchedFiles != 0 {
		t.Fatalf("%+v %v", s, err)
	}
}

func TestCatalogueMatches_SoftDeleted_Excluded(t *testing.T) {
	pool := testPool(t)
	ev, mine, tag := catalogueFixture(t, pool)
	other := otherAsset(t, pool, uuid.New(), file("a.go", "a"+tag+string(make([]byte, 64))))
	if _, err := pool.Exec(context.Background(), `UPDATE assets SET deleted_at = now() WHERE id = $1`, other.ID); err != nil {
		t.Fatal(err)
	}
	s, err := ev.CatalogueMatches(context.Background(), mine.ID, mine.OwnerID, 64, 5)
	if err != nil || s.MatchedFiles != 0 {
		t.Fatalf("%+v %v", s, err)
	}
}

func TestCatalogueMatches_Under64Bytes_Excluded(t *testing.T) {
	pool := testPool(t)
	ev, mine, tag := catalogueFixture(t, pool)
	otherAsset(t, pool, uuid.New(), file("tiny", "x"+tag))
	s, err := ev.CatalogueMatches(context.Background(), mine.ID, mine.OwnerID, 64, 5)
	if err != nil || s.MatchedFiles != 0 || s.FilesChecked != 3 {
		t.Fatalf("%+v %v", s, err)
	}
}

func TestMissingEvidence_SkipsDraftsDeletedAndDone(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ev := NewEvidenceRepository(pool)
	ctx := context.Background()
	todo := sealedAsset(t, repo, uuid.New())
	done := sealedAsset(t, repo, uuid.New())
	if _, _, err := appendReceipt(ev, done, entity.LevelIntegrity, ""); err != nil {
		t.Fatal(err)
	}
	deleted := sealedAsset(t, repo, uuid.New())
	_, _ = pool.Exec(ctx, `UPDATE assets SET deleted_at = now() WHERE id = $1`, deleted.ID)
	draft := newAsset(entity.StatusDraft)
	if err := repo.Create(ctx, draft, "user"); err != nil {
		t.Fatal(err)
	}
	// registered after its first L1: needs a new L1 naming the on-chain record
	registered := sealedAsset(t, repo, uuid.New())
	if _, _, err := appendReceipt(ev, registered, entity.LevelIntegrity, ""); err != nil {
		t.Fatal(err)
	}
	_, _ = pool.Exec(ctx, `UPDATE assets SET onchain_asset_id = '0xabc' WHERE id = $1`, registered.ID)
	ids, err := ev.MissingEvidence(ctx, 10000)
	if err != nil {
		t.Fatal(err)
	}
	seen := map[uuid.UUID]bool{}
	for _, id := range ids {
		seen[id] = true
	}
	if !seen[registered.ID] {
		t.Fatal("registered asset without an L1 for its on-chain id was not listed")
	}
	if !seen[todo.ID] || seen[done.ID] || seen[deleted.ID] || seen[draft.ID] {
		t.Fatalf("todo %v done %v deleted %v draft %v", seen[todo.ID], seen[done.ID], seen[deleted.ID], seen[draft.ID])
	}
}

// The down migration runs inside a transaction that is always rolled back.
func runDown(t *testing.T, pool *pgxpool.Pool, before func(tx pgx.Tx)) error {
	t.Helper()
	sql, err := os.ReadFile("../../migrations/0018_evidence.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	tx, err := pool.Begin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	before(tx)
	_, err = tx.Exec(context.Background(), string(sql))
	return err
}

func TestMigration0018_DownWithRows_Refused(t *testing.T) {
	pool := testPool(t)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	if _, _, err := appendReceipt(NewEvidenceRepository(pool), a, entity.LevelChecks, ""); err != nil {
		t.Fatal(err)
	}
	if err := runDown(t, pool, func(pgx.Tx) {}); err == nil {
		t.Fatal("down migration ran over existing receipts")
	}
}

func TestMigration0018_DownEmpty_OK(t *testing.T) {
	pool := testPool(t)
	err := runDown(t, pool, func(tx pgx.Tx) {
		// leaves and receipts refuse DELETE row by row; TRUNCATE is what an empty table looks like
		if _, err := tx.Exec(context.Background(), `TRUNCATE evidence_anchor_leaves, evidence_anchor_batches, evidence_receipts`); err != nil {
			t.Fatal(err)
		}
	})
	if err != nil && !errors.Is(err, context.Canceled) {
		t.Fatalf("down on empty tables: %v", err)
	}
}
