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

func TestAccountIsBanned_LazyExpiry(t *testing.T) {
	now := time.Date(2026, 11, 4, 12, 0, 0, 0, time.UTC)
	past, future := now.Add(-time.Second), now.Add(time.Hour)
	cases := map[string]struct {
		a    entity.Account
		want bool
	}{
		"NotBanned":       {entity.Account{}, false},
		"BannedForever":   {entity.Account{IsBanned: true}, true},
		"BannedUntilLate": {entity.Account{IsBanned: true, BanUntil: &future}, true},
		"BanExpired":      {entity.Account{IsBanned: true, BanUntil: &past}, false},
		"UntilWithoutBan": {entity.Account{BanUntil: &future}, false},
	}
	for name, c := range cases {
		if got := accountIsBanned(&c.a, now); got != c.want {
			t.Errorf("%s: got %v want %v", name, got, c.want)
		}
	}
}

func TestLogin_BanExpired_Allowed(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	past := time.Now().Add(-time.Minute)
	fx.accounts.accounts[acct.ID].IsBanned, fx.accounts.accounts[acct.ID].BanUntil = true, &past
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); err != nil {
		t.Fatalf("an expired ban still blocks login: %v", err)
	}
}

func TestLogin_BanActive_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	future := time.Now().Add(time.Hour)
	fx.accounts.accounts[acct.ID].IsBanned, fx.accounts.accounts[acct.ID].BanUntil = true, &future
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("want ErrAccountBanned; got %v", err)
	}
}

func TestRefresh_Banned_ErrAccountBanned(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	fx.accounts.accounts[acct.ID].IsBanned = true
	if _, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{}); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("want ErrAccountBanned; got %v", err)
	}
}

func TestRBACUsecase_CheckPermission_BanExpired_Allowed(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	past := time.Now().Add(-time.Minute)
	accts.accounts[id] = &entity.Account{ID: id, Username: "dan", IsActive: true, IsBanned: true, BanUntil: &past}
	rbac.accountRoles[id] = []string{"ADMIN"}
	got, err := uc.CheckPermission(context.Background(), id, "ADMIN_VIEW_ALL", uuid.Nil)
	if err != nil || !got.Allowed {
		t.Fatalf("expired ban still denies: %+v %v", got, err)
	}
}

type adminUserFixture struct {
	uc       *AdminUserUsecase
	accounts *fakeAccountRepo
	rbac     *fakeRBACRepo
	refresh  *fakeRefreshRepo
	audit    *fakeAudit
	admin    uuid.UUID
	user     uuid.UUID
	now      time.Time
}

func newAdminUserFixture(t *testing.T) *adminUserFixture {
	t.Helper()
	accts, rbac, refresh, audit := newFakeAccountRepo(), newFakeRBACRepo(), newFakeRefreshRepo(), &fakeAudit{}
	rbac.roles = append(rbac.roles, entity.Role{ID: 5, Code: "MODERATOR"}, entity.Role{ID: 6, Code: "GUEST"})
	fx := &adminUserFixture{accounts: accts, rbac: rbac, refresh: refresh, audit: audit,
		admin: uuid.New(), user: uuid.New(), now: time.Date(2026, 11, 4, 12, 0, 0, 0, time.UTC)}
	accts.accounts[fx.admin] = &entity.Account{ID: fx.admin, Status: entity.StatusActive}
	accts.accounts[fx.user] = &entity.Account{ID: fx.user, Status: entity.StatusActive}
	rbac.accountRoles[fx.admin] = []string{"ADMIN"}
	rbac.accountRoles[fx.user] = []string{"CLIENT", "FREELANCER"}
	tx := fakeTx{repos: repository.Repos{Accounts: accts, Refresh: refresh, RBAC: rbac}}
	fx.uc = NewAdminUserUsecase(accts, NewRBACUsecase(accts, rbac), tx, audit, func() time.Time { return fx.now })
	return fx
}

func (fx *adminUserFixture) liveRefresh(t *testing.T, id uuid.UUID) *entity.RefreshToken {
	t.Helper()
	tok := &entity.RefreshToken{ID: uuid.New(), AccountID: id, TokenHash: uuid.NewString()}
	if err := fx.refresh.Create(context.Background(), tok); err != nil {
		t.Fatal(err)
	}
	return tok
}

func TestAdminUserUsecase_Ban_RevokesRefreshTokensAndAudits(t *testing.T) {
	fx := newAdminUserFixture(t)
	tok := fx.liveRefresh(t, fx.user)
	until := fx.now.Add(24 * time.Hour)
	if err := fx.uc.Ban(context.Background(), fx.admin, fx.user, "  spam  ", &until); err != nil {
		t.Fatal(err)
	}
	a := fx.accounts.accounts[fx.user]
	if !a.IsBanned || a.BanReason != "spam" || a.BanUntil == nil || !a.BanUntil.Equal(until) {
		t.Fatalf("account %+v", a)
	}
	if fx.refresh.tokens[tok.ID].RevokedAt == nil {
		t.Fatal("refresh token still live")
	}
	if !fx.audit.has("account.banned") {
		t.Fatalf("audit %v", fx.audit.actions)
	}
}

func TestAdminUserUsecase_Ban_DoesNotChangeStatus(t *testing.T) {
	fx := newAdminUserFixture(t)
	if err := fx.uc.Ban(context.Background(), fx.admin, fx.user, "spam", nil); err != nil {
		t.Fatal(err)
	}
	if got := fx.accounts.accounts[fx.user].Status; got != entity.StatusActive {
		t.Fatalf("status %s, want active (the ban lives in is_banned/ban_until)", got)
	}
}

func TestAdminUserUsecase_Ban_Self_ErrCannotBanSelf(t *testing.T) {
	fx := newAdminUserFixture(t)
	if err := fx.uc.Ban(context.Background(), fx.admin, fx.admin, "x", nil); !errors.Is(err, ErrCannotBanSelf) {
		t.Fatalf("err %v", err)
	}
}

func TestAdminUserUsecase_Ban_StaffRoleTarget_ErrProtectedAccount(t *testing.T) {
	fx := newAdminUserFixture(t)
	fx.rbac.accountRoles[fx.user] = []string{"CLIENT", "MODERATOR"}
	if err := fx.uc.Ban(context.Background(), fx.admin, fx.user, "x", nil); !errors.Is(err, ErrProtectedAccount) {
		t.Fatalf("err %v", err)
	}
	if fx.accounts.accounts[fx.user].IsBanned {
		t.Fatal("a staff account was banned")
	}
}

func TestAdminUserUsecase_Ban_UserRolesOnly_Allowed(t *testing.T) {
	fx := newAdminUserFixture(t)
	for _, roles := range [][]string{{"GUEST"}, {"BOTH"}, {}} {
		fx.rbac.accountRoles[fx.user] = roles
		if err := fx.uc.Ban(context.Background(), fx.admin, fx.user, "x", nil); err != nil {
			t.Fatalf("roles %v: %v", roles, err)
		}
	}
}

func TestAdminUserUsecase_Ban_UnknownAccount_ErrAccountNotFound(t *testing.T) {
	fx := newAdminUserFixture(t)
	if err := fx.uc.Ban(context.Background(), fx.admin, uuid.New(), "x", nil); !errors.Is(err, ErrAccountNotFound) {
		t.Fatalf("err %v", err)
	}
	if err := fx.uc.Unban(context.Background(), fx.admin, uuid.New()); !errors.Is(err, ErrAccountNotFound) {
		t.Fatalf("unban err %v", err)
	}
}

func TestAdminUserUsecase_Ban_BadInput_ErrInvalidBan(t *testing.T) {
	fx := newAdminUserFixture(t)
	past := fx.now.Add(-time.Minute)
	long := make([]rune, 501)
	for i := range long {
		long[i] = 'a'
	}
	for name, c := range map[string]struct {
		reason string
		until  *time.Time
	}{"EmptyReason": {"   ", nil}, "LongReason": {string(long), nil}, "PastUntil": {"x", &past}} {
		if err := fx.uc.Ban(context.Background(), fx.admin, fx.user, c.reason, c.until); !errors.Is(err, ErrInvalidBan) {
			t.Errorf("%s: err %v", name, err)
		}
	}
}

func TestAdminUserUsecase_Unban_ClearsBan(t *testing.T) {
	fx := newAdminUserFixture(t)
	until := fx.now.Add(time.Hour)
	if err := fx.uc.Ban(context.Background(), fx.admin, fx.user, "spam", &until); err != nil {
		t.Fatal(err)
	}
	if err := fx.uc.Unban(context.Background(), fx.admin, fx.user); err != nil {
		t.Fatal(err)
	}
	a := fx.accounts.accounts[fx.user]
	if a.IsBanned || a.BanUntil != nil || a.BanReason != "" || a.Status != entity.StatusActive || !fx.audit.has("account.unbanned") {
		t.Fatalf("account %+v audit %v", a, fx.audit.actions)
	}
	if err := fx.uc.Unban(context.Background(), fx.admin, fx.user); err != nil {
		t.Fatalf("unban twice: %v", err)
	}
}
