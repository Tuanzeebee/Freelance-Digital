package repository

import (
	"context"
	"crypto/rand"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func oauthPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		raw = os.Getenv("PROFILE_TEST_DATABASE_URL")
	}
	if raw == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func oauthAccount(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	id := uuid.New()
	short := id.String()[:8]
	if _, err := pool.Exec(context.Background(),
		`INSERT INTO accounts (id, username, email) VALUES ($1, $2, $3)`, id, "oa"+short, "oa"+short+"@t.test"); err != nil {
		t.Fatal(err)
	}
	return id
}

func randHash(t *testing.T) []byte {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return b
}

func oauthFamily(t *testing.T, pool *pgxpool.Pool) (*entity.OAuthRefreshToken, OAuthServerRepository) {
	t.Helper()
	ctx := context.Background()
	repo := NewOAuthServerRepository(pool)
	acct := oauthAccount(t, pool)
	grant, err := repo.UpsertGrant(ctx, acct, "dcr_test_"+acct.String()[:6], []string{"search"}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	tok := &entity.OAuthRefreshToken{GrantID: grant, TokenHash: randHash(t), Status: entity.RefreshActive,
		Scopes: []string{"search"}, AuthTime: now, FamilyExpiresAt: now.Add(7 * 24 * time.Hour), CreatedAt: now}
	if err := repo.InsertRefresh(ctx, tok); err != nil {
		t.Fatal(err)
	}
	return tok, repo
}

func TestOAuthRepo_RefreshByHashForUpdate_SecondTxBlocksUntilFirstCommits(t *testing.T) {
	pool := oauthPool(t)
	tok, _ := oauthFamily(t, pool)
	ctx := context.Background()

	tx1, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := NewOAuthServerRepository(tx1).RefreshByHashForUpdate(ctx, tok.TokenHash); err != nil {
		t.Fatal(err)
	}
	done := make(chan string, 1)
	go func() {
		tx2, err := pool.Begin(ctx)
		if err != nil {
			done <- "begin: " + err.Error()
			return
		}
		defer func() { _ = tx2.Rollback(ctx) }()
		got, err := NewOAuthServerRepository(tx2).RefreshByHashForUpdate(ctx, tok.TokenHash)
		if err != nil {
			done <- err.Error()
			return
		}
		done <- got.Status
	}()
	select {
	case s := <-done:
		t.Fatalf("second tx did not block, saw %q", s)
	case <-time.After(300 * time.Millisecond):
	}
	if err := NewOAuthServerRepository(tx1).MarkRotated(ctx, tok.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	if err := tx1.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if s := <-done; s != entity.RefreshRotated {
		t.Fatalf("second tx saw %q, want rotated", s)
	}
}

func TestOAuthRepo_RevokeFamily_AllRowsRevoked(t *testing.T) {
	pool := oauthPool(t)
	parent, repo := oauthFamily(t, pool)
	ctx := context.Background()
	if err := repo.MarkRotated(ctx, parent.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	child := &entity.OAuthRefreshToken{FamilyID: parent.FamilyID, GrantID: parent.GrantID, TokenHash: randHash(t),
		ParentID: &parent.ID, Status: entity.RefreshActive, Scopes: parent.Scopes, AuthTime: parent.AuthTime,
		FamilyExpiresAt: parent.FamilyExpiresAt, CreatedAt: time.Now().UTC()}
	if err := repo.InsertRefresh(ctx, child); err != nil {
		t.Fatal(err)
	}
	n, err := repo.RevokeFamily(ctx, parent.FamilyID)
	if err != nil || n != 2 {
		t.Fatalf("revoked %d, err %v; want 2", n, err)
	}
	for _, h := range [][]byte{parent.TokenHash, child.TokenHash} {
		got, err := repo.RefreshByHash(ctx, h)
		if err != nil || got.Status != entity.RefreshRevoked {
			t.Fatalf("status %v err %v", got, err)
		}
	}
}

func TestOAuthRepo_UpsertGrant_SameClientReplacesScopes(t *testing.T) {
	pool := oauthPool(t)
	ctx := context.Background()
	repo := NewOAuthServerRepository(pool)
	acct := oauthAccount(t, pool)
	a, err := repo.UpsertGrant(ctx, acct, "dcr_same", []string{"search"}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	b, err := repo.UpsertGrant(ctx, acct, "dcr_same", []string{"search", "credits"}, time.Now())
	if err != nil || a != b {
		t.Fatalf("ids %s %s err %v", a, b, err)
	}
	if ok, err := repo.RevokeGrant(ctx, a, uuid.New(), time.Now()); ok || err != nil {
		t.Fatalf("other account revoked: %v %v", ok, err)
	}
	if ok, err := repo.RevokeGrant(ctx, a, acct, time.Now()); !ok || err != nil {
		t.Fatalf("revoke: %v %v", ok, err)
	}
	c, err := repo.UpsertGrant(ctx, acct, "dcr_same", []string{"search"}, time.Now())
	if err != nil || c == a {
		t.Fatalf("new grant after revoke: %s err %v", c, err)
	}
}
