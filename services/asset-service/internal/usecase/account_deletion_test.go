package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
)

func deletionEvent(t *testing.T, account uuid.UUID) []byte {
	t.Helper()
	body, err := json.Marshal(map[string]any{"account_id": account})
	if err != nil {
		t.Fatal(err)
	}
	return body
}

func TestApplyAccountDeletion_PausesOwnListings_Repeatable(t *testing.T) {
	m, repo, _ := marketFixture(t)
	ctx := context.Background()
	mine, other := listedAsset(t, m, repo), listedAsset(t, m, repo)
	repo.outbox = nil
	body := deletionEvent(t, mine.OwnerID)
	for i := 0; i < 2; i++ {
		if err := m.ApplyAccountDeletion(ctx, body); err != nil {
			t.Fatal(err)
		}
	}
	if repo.byID[mine.ID].SaleStatus != entity.SalePaused {
		t.Fatalf("status %s", repo.byID[mine.ID].SaleStatus)
	}
	if repo.byID[other.ID].SaleStatus != entity.SaleListed {
		t.Fatal("another seller's listing changed")
	}
	if len(repo.outbox) != 1 || repo.outbox[0].RoutingKey != TopicAssetDelisted {
		t.Fatalf("events %+v", repo.outbox)
	}
}

func TestApplyAccountDeletion_LeavesPurchasesAlone(t *testing.T) {
	m, repo, _ := marketFixture(t)
	a := listedAsset(t, m, repo)
	grants, revoked := len(repo.grants), len(repo.revoked)
	if err := m.ApplyAccountDeletion(context.Background(), deletionEvent(t, a.OwnerID)); err != nil {
		t.Fatal(err)
	}
	if len(repo.grants) != grants || len(repo.revoked) != revoked {
		t.Fatal("buyer access changed")
	}
}

func TestApplyAccountDeletion_BadPayload_Permanent(t *testing.T) {
	m, _, _ := marketFixture(t)
	err := m.ApplyAccountDeletion(context.Background(), []byte(`{}`))
	if !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("got %v", err)
	}
}
