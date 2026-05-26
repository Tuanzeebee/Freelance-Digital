package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// fakeRefreshRepo is an in-memory RefreshTokenRepository used by auth tests.
type fakeRefreshRepo struct {
	tokens map[uuid.UUID]*entity.RefreshToken
	byHash map[string]uuid.UUID
}

func newFakeRefreshRepo() *fakeRefreshRepo {
	return &fakeRefreshRepo{
		tokens: map[uuid.UUID]*entity.RefreshToken{},
		byHash: map[string]uuid.UUID{},
	}
}

func (f *fakeRefreshRepo) Create(_ context.Context, t *entity.RefreshToken) error {
	if t.ID == uuid.Nil {
		t.ID = uuid.New()
	}
	if t.CreatedAt.IsZero() {
		t.CreatedAt = time.Now().UTC()
	}
	cp := *t
	f.tokens[t.ID] = &cp
	f.byHash[t.TokenHash] = t.ID
	return nil
}

func (f *fakeRefreshRepo) GetByHash(_ context.Context, hash string) (*entity.RefreshToken, error) {
	id, ok := f.byHash[hash]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return f.tokens[id], nil
}

func (f *fakeRefreshRepo) Revoke(_ context.Context, id uuid.UUID) error {
	if t, ok := f.tokens[id]; ok {
		now := time.Now().UTC()
		t.RevokedAt = &now
	}
	return nil
}

func (f *fakeRefreshRepo) RevokeAllForAccount(_ context.Context, accountID uuid.UUID) error {
	now := time.Now().UTC()
	for _, t := range f.tokens {
		if t.AccountID == accountID && t.RevokedAt == nil {
			rev := now
			t.RevokedAt = &rev
		}
	}
	return nil
}

func newAuthFixture(t *testing.T) (*AuthUsecase, *fakeAccountRepo, *fakeRBACRepo, *fakeRefreshRepo) {
	t.Helper()
	accts := newFakeAccountRepo()
	rbac := newFakeRBACRepo()
	refresh := newFakeRefreshRepo()
	tokens := NewTokenService("test-secret-must-be-long-enough-32b!", 15*time.Minute)
	uc := NewAuthUsecase(accts, refresh, rbac, tokens, 4 /* bcrypt cost for tests */, 7*24*time.Hour, "FREELANCER")
	return uc, accts, rbac, refresh
}

func TestRegister_Success_IssuesTokensAndAssignsDefaultRole(t *testing.T) {
	uc, accts, rbac, refresh := newAuthFixture(t)

	out, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice",
		Email:    "alice@example.com",
		Password: "supersecret",
	})
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if out.AccessToken == "" || out.RefreshToken == "" {
		t.Fatalf("expected non-empty tokens; got %+v", out)
	}
	if len(accts.accounts) != 1 {
		t.Fatalf("expected one account created; got %d", len(accts.accounts))
	}
	if len(rbac.accountRoles[out.Account.ID]) != 1 || rbac.accountRoles[out.Account.ID][0] != "FREELANCER" {
		t.Fatalf("expected FREELANCER role; got %+v", rbac.accountRoles[out.Account.ID])
	}
	if len(refresh.tokens) != 1 {
		t.Fatalf("expected one refresh token; got %d", len(refresh.tokens))
	}
}

func TestRegister_DuplicateEmail_ReturnsErrEmailTaken(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)

	_, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	})
	if err != nil {
		t.Fatalf("first register failed: %v", err)
	}

	_, err = uc.Register(context.Background(), RegisterInput{
		Username: "alice2", Email: "alice@example.com", Password: "supersecret",
	})
	if !errors.Is(err, ErrEmailTaken) {
		t.Fatalf("want ErrEmailTaken; got %v", err)
	}
}

func TestRegister_DuplicateUsername_ReturnsErrUsernameTaken(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)

	if _, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	}); err != nil {
		t.Fatalf("first register failed: %v", err)
	}

	_, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice2@example.com", Password: "supersecret",
	})
	if !errors.Is(err, ErrUsernameTaken) {
		t.Fatalf("want ErrUsernameTaken; got %v", err)
	}
}

func TestRegister_ShortPassword_ReturnsErrInvalidCredentials(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)

	_, err := uc.Register(context.Background(), RegisterInput{
		Username: "bob", Email: "bob@example.com", Password: "short",
	})
	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("want ErrInvalidCredentials; got %v", err)
	}
}

func TestLoginWithPassword_Success_ReturnsTokens(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)

	reg, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	})
	if err != nil {
		t.Fatalf("register failed: %v", err)
	}

	login, err := uc.LoginWithPassword(context.Background(), "alice@example.com", "supersecret")
	if err != nil {
		t.Fatalf("login failed: %v", err)
	}
	if login.Account.ID != reg.Account.ID {
		t.Fatalf("account mismatch: reg=%s login=%s", reg.Account.ID, login.Account.ID)
	}
}

func TestLoginWithPassword_WrongPassword_ReturnsErrInvalidCredentials(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)

	if _, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	}); err != nil {
		t.Fatalf("register failed: %v", err)
	}

	_, err := uc.LoginWithPassword(context.Background(), "alice@example.com", "wrongpass")
	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("want ErrInvalidCredentials; got %v", err)
	}
}

func TestLoginWithPassword_BannedAccount_ReturnsErrAccountBanned(t *testing.T) {
	uc, accts, _, _ := newAuthFixture(t)

	reg, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	})
	if err != nil {
		t.Fatalf("register failed: %v", err)
	}
	accts.accounts[reg.Account.ID].IsBanned = true

	_, err = uc.LoginWithPassword(context.Background(), "alice@example.com", "supersecret")
	if !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("want ErrAccountBanned; got %v", err)
	}
}

func TestRefresh_RotatesAndRevokesOldToken(t *testing.T) {
	uc, _, _, refresh := newAuthFixture(t)

	reg, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	})
	if err != nil {
		t.Fatalf("register failed: %v", err)
	}

	out, err := uc.Refresh(context.Background(), reg.RefreshToken)
	if err != nil {
		t.Fatalf("refresh failed: %v", err)
	}
	if out.RefreshToken == reg.RefreshToken {
		t.Fatal("expected new refresh token after rotation")
	}

	// Old token must now be revoked.
	oldID := refresh.byHash[HashRefreshToken(reg.RefreshToken)]
	if refresh.tokens[oldID].RevokedAt == nil {
		t.Fatal("expected old token to be revoked")
	}

	// Old token cannot be used again.
	if _, err := uc.Refresh(context.Background(), reg.RefreshToken); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("want ErrInvalidToken on reuse; got %v", err)
	}
}

func TestRefresh_UnknownToken_ReturnsErrInvalidToken(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)

	_, err := uc.Refresh(context.Background(), "not-a-real-token")
	if !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("want ErrInvalidToken; got %v", err)
	}
}

func TestLogoutAll_RevokesEveryActiveTokenForAccount(t *testing.T) {
	uc, _, _, refresh := newAuthFixture(t)

	reg, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	})
	if err != nil {
		t.Fatalf("register failed: %v", err)
	}
	// Issue a second login session so there are multiple active refresh tokens.
	if _, err := uc.LoginWithPassword(context.Background(), "alice@example.com", "supersecret"); err != nil {
		t.Fatalf("second login failed: %v", err)
	}

	if err := uc.LogoutAll(context.Background(), reg.Account.ID); err != nil {
		t.Fatalf("logout all failed: %v", err)
	}
	for _, tok := range refresh.tokens {
		if tok.AccountID == reg.Account.ID && tok.RevokedAt == nil {
			t.Fatalf("expected token %s to be revoked", tok.ID)
		}
	}
}

func TestLogout_UnknownTokenIsNoop(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)
	if err := uc.Logout(context.Background(), "not-a-real-token"); err != nil {
		t.Fatalf("expected nil error for unknown token; got %v", err)
	}
}

func TestRegister_MissingFields_ReturnsErrInvalidCredentials(t *testing.T) {
	uc, _, _, _ := newAuthFixture(t)
	_, err := uc.Register(context.Background(), RegisterInput{Username: "", Email: "x@y.z", Password: "supersecret"})
	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("want ErrInvalidCredentials for missing username; got %v", err)
	}
}

func TestLogout_RevokesGivenToken(t *testing.T) {
	uc, _, _, refresh := newAuthFixture(t)

	reg, err := uc.Register(context.Background(), RegisterInput{
		Username: "alice", Email: "alice@example.com", Password: "supersecret",
	})
	if err != nil {
		t.Fatalf("register failed: %v", err)
	}

	if err := uc.Logout(context.Background(), reg.RefreshToken); err != nil {
		t.Fatalf("logout failed: %v", err)
	}
	id := refresh.byHash[HashRefreshToken(reg.RefreshToken)]
	if refresh.tokens[id].RevokedAt == nil {
		t.Fatal("expected token to be revoked")
	}
}

func TestTokenService_RoundTrip(t *testing.T) {
	ts := NewTokenService("secret", time.Minute)
	id := uuid.New()
	tok, _, err := ts.IssueAccessToken(id, "alice", []string{"FREELANCER"}, []string{"ASSET_VIEW_ALL"})
	if err != nil {
		t.Fatalf("issue failed: %v", err)
	}
	got, err := ts.ParseAccessToken(tok)
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	if got.AccountID != id || got.Username != "alice" {
		t.Fatalf("claims mismatch: %+v", got)
	}
	if len(got.Permissions) != 1 || got.Permissions[0] != "ASSET_VIEW_ALL" {
		t.Fatalf("permissions mismatch: %+v", got.Permissions)
	}
}

func TestTokenService_RejectsWrongSecret(t *testing.T) {
	signer := NewTokenService("real-secret", time.Minute)
	tok, _, err := signer.IssueAccessToken(uuid.New(), "alice", nil, nil)
	if err != nil {
		t.Fatalf("issue failed: %v", err)
	}
	verifier := NewTokenService("different-secret", time.Minute)
	if _, err := verifier.ParseAccessToken(tok); err == nil {
		t.Fatal("expected parse to fail with different secret")
	}
}

func TestHashRefreshToken_Deterministic(t *testing.T) {
	a := HashRefreshToken("hello")
	b := HashRefreshToken("hello")
	if a != b || a == "" {
		t.Fatalf("hash not deterministic: a=%q b=%q", a, b)
	}
}
