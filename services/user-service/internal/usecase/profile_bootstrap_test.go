package usecase

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- fake ProfileRepository ----

type fakeProfileRepo struct {
	mu   sync.Mutex
	byID map[uuid.UUID]*entity.Profile
	// reads counts GetByAccountID + ListByAccountIDs calls (N+1 checks, ADR-057).
	reads int
}

func newFakeProfileRepo() *fakeProfileRepo {
	return &fakeProfileRepo{byID: map[uuid.UUID]*entity.Profile{}}
}

func (f *fakeProfileRepo) Create(_ context.Context, p *entity.Profile) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.byID[p.ID]; ok {
		return fmt.Errorf("fakeProfileRepo.Create: duplicate id %s", p.ID)
	}
	for _, other := range f.byID {
		if strings.EqualFold(other.Username, p.Username) {
			return fmt.Errorf("fakeProfileRepo.Create: duplicate username %q", p.Username)
		}
	}
	cp := *p
	f.byID[p.ID] = &cp
	return nil
}

func (f *fakeProfileRepo) ListByAccountIDs(_ context.Context, ids []uuid.UUID) (map[uuid.UUID]*entity.Profile, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.reads++
	out := make(map[uuid.UUID]*entity.Profile, len(ids))
	for _, id := range ids {
		if p, ok := f.byID[id]; ok {
			cp := *p
			out[id] = &cp
		}
	}
	return out, nil
}

func (f *fakeProfileRepo) GetByAccountID(_ context.Context, id uuid.UUID) (*entity.Profile, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.reads++
	if p, ok := f.byID[id]; ok {
		cp := *p
		return &cp, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeProfileRepo) GetByUsername(_ context.Context, username string) (*entity.Profile, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, p := range f.byID {
		if strings.EqualFold(p.Username, username) {
			cp := *p
			return &cp, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeProfileRepo) SetEmailVerified(_ context.Context, id uuid.UUID, verified bool) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok {
		return repository.ErrNotFound
	}
	p.EmailVerified = verified
	return nil
}

func (f *fakeProfileRepo) GetForUpdate(ctx context.Context, id uuid.UUID) (*entity.Profile, error) {
	return f.GetByAccountID(ctx, id)
}

func (f *fakeProfileRepo) Update(_ context.Context, p *entity.Profile) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.byID[p.ID]; !ok {
		return repository.ErrNotFound
	}
	for id, other := range f.byID {
		if id != p.ID && strings.EqualFold(other.Username, p.Username) {
			return repository.ErrDuplicate
		}
	}
	cp := *p
	f.byID[p.ID] = &cp
	return nil
}

func (f *fakeProfileRepo) SetAvatarKey(_ context.Context, id uuid.UUID, key string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok {
		return repository.ErrNotFound
	}
	p.AvatarURL = key
	return nil
}

func (f *fakeProfileRepo) SetKYCStatus(_ context.Context, id uuid.UUID, status string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.byID[id]
	if !ok {
		return repository.ErrNotFound
	}
	p.KYCStatus = status
	return nil
}

// ---- tests (spec 02 test case 1, unit level) ----

func TestRegister_CreatesProfileInSameTx_WithDefaultUsername(t *testing.T) {
	fx := newAuthFixture(t)

	if err := fx.uc.Register(context.Background(), RegisterInput{
		Email: "profile-tc1@example.com", Password: testPassword,
	}); err != nil {
		t.Fatalf("register: %v", err)
	}

	acct, err := fx.accounts.GetByEmail(context.Background(), "profile-tc1@example.com")
	if err != nil {
		t.Fatalf("account lookup: %v", err)
	}
	p, err := fx.profiles.GetByAccountID(context.Background(), acct.ID)
	if err != nil {
		t.Fatalf("profile was not created with the account: %v", err)
	}
	hex := strings.ReplaceAll(acct.ID.String(), "-", "")
	want := "user-" + hex[len(hex)-8:]
	if p.Username != want {
		t.Errorf("default username = %q, want %q (spec 02 §4.1, last-8 due to uuid v7)", p.Username, want)
	}
	if p.EmailVerified {
		t.Error("email_verified must start false for password registration")
	}
	if p.UsernameChanged {
		t.Error("bootstrap must not consume the one D5 rename")
	}
}

func TestRegister_ProfileKeepsChosenUsername(t *testing.T) {
	fx := newAuthFixture(t)

	if err := fx.uc.Register(context.Background(), RegisterInput{
		Email: "picked@example.com", Password: testPassword, Username: "Alice-Dev",
	}); err != nil {
		t.Fatalf("register: %v", err)
	}
	p, err := fx.profiles.GetByUsername(context.Background(), "alice-dev")
	if err != nil {
		t.Fatalf("profile by username: %v", err)
	}
	if p.Username != "alice-dev" {
		t.Errorf("username = %q, want lowercased %q", p.Username, "alice-dev")
	}
}

func TestVerifyEmail_SetsProfileEmailVerified(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "verified-badge@example.com")

	p, err := fx.profiles.GetByAccountID(context.Background(), acct.ID)
	if err != nil {
		t.Fatalf("profile lookup: %v", err)
	}
	if !p.EmailVerified {
		t.Error("profiles.email_verified must flip to true in the VerifyEmail transaction")
	}
}
