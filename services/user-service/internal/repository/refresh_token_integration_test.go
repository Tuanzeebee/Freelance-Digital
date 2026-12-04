package repository

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func TestRefreshTokenRepository_SuccessorUsed_TracksTheRotatedChild(t *testing.T) {
	pool := oauthPool(t)
	accountID := oauthAccount(t, pool)
	ctx := context.Background()
	repo := NewRefreshTokenRepository(pool)
	t.Cleanup(func() { _, _ = pool.Exec(ctx, `DELETE FROM refresh_tokens WHERE account_id=$1`, accountID) })

	exp := time.Now().Add(time.Hour)
	parent := &entity.RefreshToken{AccountID: accountID, TokenHash: "p" + uuid.NewString(), ExpiresAt: exp}
	if err := repo.Create(ctx, parent); err != nil {
		t.Fatal(err)
	}
	used := func() bool {
		t.Helper()
		ok, err := repo.SuccessorUsed(ctx, parent.ID)
		if err != nil {
			t.Fatal(err)
		}
		return ok
	}
	if used() {
		t.Fatal("a token without successors has none used")
	}

	child := &entity.RefreshToken{AccountID: accountID, TokenHash: "c" + uuid.NewString(), FamilyID: parent.FamilyID, PrevID: &parent.ID, ExpiresAt: exp}
	if err := repo.Create(ctx, child); err != nil {
		t.Fatal(err)
	}
	if used() {
		t.Fatal("an issued but unused successor does not count")
	}
	if err := repo.MarkUsed(ctx, child.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	if !used() {
		t.Fatal("a used successor counts")
	}

	sibling := &entity.RefreshToken{AccountID: accountID, TokenHash: "s" + uuid.NewString(), FamilyID: parent.FamilyID, PrevID: &child.ID, ExpiresAt: exp}
	if err := repo.Create(ctx, sibling); err != nil {
		t.Fatal(err)
	}
	if err := repo.Revoke(ctx, sibling.ID); err != nil {
		t.Fatal(err)
	}
	if ok, err := repo.SuccessorUsed(ctx, child.ID); err != nil || !ok {
		t.Fatalf("a revoked successor (sign-out) counts too: %v %v", ok, err)
	}
}
