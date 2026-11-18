package repository

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
)

func assetUpdated(id uuid.UUID) OutboxEvent {
	return OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "asset.updated", Payload: map[string]any{"asset_id": id, "k": "sandbox-" + id.String()}}
}

func isPublic(t *testing.T, repo AssetRepository, id uuid.UUID) bool {
	t.Helper()
	rows, err := repo.ListListed(context.Background(), ListQuery{Sort: SortNewest, Limit: 500})
	if err != nil {
		t.Fatal(err)
	}
	for _, a := range rows {
		if a.ID == id {
			return true
		}
	}
	return false
}

func TestListListed_SandboxSeller_HiddenThenBack(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	repo := NewAssetRepository(pool)
	sb := repo.(*pgAssetRepository)
	a := listedAsset(t, pool, repo)
	if !isPublic(t, repo, a.ID) {
		t.Fatal("listed asset missing before the role")
	}
	now := time.Now().UTC()
	if ok, err := sb.SetSandboxAccount(ctx, a.OwnerID, true, now, assetUpdated); err != nil || !ok {
		t.Fatalf("grant: %v %v", ok, err)
	}
	if isPublic(t, repo, a.ID) {
		t.Fatal("sandbox listing visible in the public marketplace")
	}
	withDemo, err := repo.ListListed(ctx, ListQuery{Sort: SortNewest, Limit: 500, IncludeDemo: true})
	if err != nil {
		t.Fatal(err)
	}
	seen := false
	for _, r := range withDemo {
		seen = seen || r.ID == a.ID
	}
	if !seen {
		t.Fatal("a sandbox viewer must see the demo listing")
	}
	if n := pendingOutbox(t, pool, "sandbox-"+a.ID.String()); n != 1 {
		t.Fatalf("search refresh events = %d", n)
	}
	rows, err := sb.ListSandboxListed(ctx, 500)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, r := range rows {
		found = found || r.ID == a.ID
	}
	if !found {
		t.Fatal("demo catalogue misses the listing")
	}
	if ok, _ := sb.SetSandboxAccount(ctx, a.OwnerID, false, now.Add(-time.Minute), assetUpdated); ok {
		t.Fatal("an older event was applied")
	}
	if ok, _ := sb.IsSandboxAccount(ctx, a.OwnerID); !ok {
		t.Fatal("older event changed the role")
	}
	if ok, err := sb.SetSandboxAccount(ctx, a.OwnerID, false, now.Add(time.Minute), assetUpdated); err != nil || !ok {
		t.Fatalf("revoke: %v %v", ok, err)
	}
	if !isPublic(t, repo, a.ID) {
		t.Fatal("listing did not come back after the revoke")
	}
}
