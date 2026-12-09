package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- Fakes ----

type fakeAccountRepo struct {
	accounts    map[uuid.UUID]*entity.Account
	tours       map[uuid.UUID][]string
	markTourErr error
	terms       map[uuid.UUID]fakeTerms
}

type fakeTerms struct {
	version string
	at      time.Time
}

func (f *fakeAccountRepo) RequestDeletion(_ context.Context, id uuid.UUID, requestedAt, purgeAt time.Time) (time.Time, bool, error) {
	a := f.accounts[id]
	if a.DeletionPurgeAt != nil {
		return *a.DeletionPurgeAt, false, nil
	}
	a.DeletionRequestedAt, a.DeletionPurgeAt = &requestedAt, &purgeAt
	return purgeAt, true, nil
}

func (f *fakeAccountRepo) AcceptTerms(_ context.Context, id uuid.UUID, version string, at time.Time) (time.Time, error) {
	if f.markTourErr != nil {
		return time.Time{}, f.markTourErr
	}
	if f.terms == nil {
		f.terms = map[uuid.UUID]fakeTerms{}
	}
	if old, ok := f.terms[id]; ok && old.version == version {
		return old.at, nil
	}
	f.terms[id] = fakeTerms{version, at}
	return at, nil
}

func (f *fakeAccountRepo) MarkTourSeen(_ context.Context, id uuid.UUID, tour string) ([]string, error) {
	if f.markTourErr != nil {
		return nil, f.markTourErr
	}
	if f.tours == nil {
		f.tours = map[uuid.UUID][]string{}
	}
	if !slices.Contains(f.tours[id], tour) {
		f.tours[id] = append(f.tours[id], tour)
	}
	return f.tours[id], nil
}

func newFakeAccountRepo() *fakeAccountRepo {
	return &fakeAccountRepo{accounts: map[uuid.UUID]*entity.Account{}}
}

func (f *fakeAccountRepo) Create(_ context.Context, a *entity.Account) error {
	if _, exists := f.accounts[a.ID]; exists {
		return errors.New("dup")
	}
	cp := *a
	f.accounts[a.ID] = &cp
	return nil
}

func (f *fakeAccountRepo) GetByID(_ context.Context, id uuid.UUID) (*entity.Account, error) {
	a, ok := f.accounts[id]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return a, nil
}

func (f *fakeAccountRepo) GetByEmail(_ context.Context, email string) (*entity.Account, error) {
	for _, a := range f.accounts {
		if a.Email == email {
			return a, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAccountRepo) GetByUsername(_ context.Context, username string) (*entity.Account, error) {
	for _, a := range f.accounts {
		if a.Username == username {
			return a, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAccountRepo) GetByWallet(_ context.Context, wallet string) (*entity.Account, error) {
	for _, a := range f.accounts {
		if a.PrimaryWallet == wallet {
			return a, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAccountRepo) UpdateLastLogin(_ context.Context, id uuid.UUID, at time.Time) error {
	if a, ok := f.accounts[id]; ok {
		a.LastLoginAt = &at
	}
	return nil
}

func (f *fakeAccountRepo) SetBanned(_ context.Context, id uuid.UUID, banned bool, reason string, until *time.Time) error {
	if a, ok := f.accounts[id]; ok {
		a.IsBanned = banned
		a.BanReason = reason
		a.BanUntil = until // the ban lives in is_banned/ban_until, status is untouched (ADR-036 D11)
	}
	return nil
}

func (f *fakeAccountRepo) Suspend(_ context.Context, id uuid.UUID) (bool, error) {
	a, ok := f.accounts[id]
	if !ok || (a.Status != entity.StatusActive && a.Status != entity.StatusPendingProfile) {
		return false, nil
	}
	a.Status = entity.StatusSuspended
	return true, nil
}

func (f *fakeAccountRepo) MarkEmailVerified(_ context.Context, id uuid.UUID, at time.Time) error {
	if a, ok := f.accounts[id]; ok && a.Status == entity.StatusPendingVerification {
		a.EmailVerifiedAt = &at
		a.Status = entity.StatusActive
	}
	return nil
}

func (f *fakeAccountRepo) SyncProfileMirror(_ context.Context, id uuid.UUID, username, displayName, bio, avatarURL string) error {
	if a, ok := f.accounts[id]; ok {
		a.Username, a.DisplayName, a.Bio, a.AvatarURL = username, displayName, bio, avatarURL
	}
	return nil
}

func (f *fakeAccountRepo) UpdatePasswordHash(_ context.Context, id uuid.UUID, hash string) error {
	if a, ok := f.accounts[id]; ok {
		a.PasswordHash = hash
	}
	return nil
}

func (f *fakeAccountRepo) SetFailedLogin(_ context.Context, id uuid.UUID, count int, lockedUntil *time.Time) error {
	if a, ok := f.accounts[id]; ok {
		a.FailedLoginCount = count
		a.LockedUntil = lockedUntil
	}
	return nil
}

func (f *fakeAccountRepo) SetPrimaryWallet(_ context.Context, id uuid.UUID, address string) error {
	if a, ok := f.accounts[id]; ok {
		a.PrimaryWallet = strings.ToLower(address)
	}
	return nil
}

func (f *fakeAccountRepo) SetTOTPEnabled(_ context.Context, id uuid.UUID, enabled bool) error {
	if a, ok := f.accounts[id]; ok {
		a.TOTPEnabled = enabled
	}
	return nil
}

func (f *fakeAccountRepo) MarkOnboarded(_ context.Context, id uuid.UUID, at time.Time) (bool, error) {
	a, ok := f.accounts[id]
	if !ok || a.OnboardingCompletedAt != nil {
		return false, nil
	}
	a.OnboardingCompletedAt = &at
	return true, nil
}

type fakeRBACRepo struct {
	roles       []entity.Role
	permissions []entity.Permission
	// role code -> permission codes
	rolePerms map[string][]string
	// account id -> role codes
	accountRoles map[uuid.UUID][]string
}

func newFakeRBACRepo() *fakeRBACRepo {
	return &fakeRBACRepo{
		roles: []entity.Role{
			{ID: 1, Code: "FREELANCER", Name: "Freelancer"},
			{ID: 2, Code: "ADMIN", Name: "Admin"},
			{ID: 3, Code: "CLIENT", Name: "Client"},
			{ID: 4, Code: "BOTH", Name: "Freelancer+Client"},
			{ID: 5, Code: "MODERATOR", Name: "Moderator"},
			{ID: 6, Code: "SUPER_ADMIN", Name: "Super admin"},
		},
		permissions: []entity.Permission{
			{ID: 1, Code: "ASSET_CREATE_OWN", Scope: entity.ScopeOwn, FunctionID: 1},
			{ID: 2, Code: "ASSET_VIEW_ALL", Scope: entity.ScopeAll, FunctionID: 1},
			{ID: 3, Code: "ADMIN_VIEW_ALL", Scope: entity.ScopeAll, FunctionID: 2},
		},
		rolePerms: map[string][]string{
			"FREELANCER": {"ASSET_CREATE_OWN", "ASSET_VIEW_ALL"},
			"ADMIN":      {"ASSET_CREATE_OWN", "ASSET_VIEW_ALL", "ADMIN_VIEW_ALL"},
			"CLIENT":     {"ASSET_VIEW_ALL"},
		},
		accountRoles: map[uuid.UUID][]string{},
	}
}

func (f *fakeRBACRepo) ListRoles(_ context.Context) ([]entity.Role, error) {
	return f.roles, nil
}

func (f *fakeRBACRepo) ListPermissions(_ context.Context) ([]entity.Permission, error) {
	return f.permissions, nil
}

func (f *fakeRBACRepo) GetRoleByCode(_ context.Context, code string) (*entity.Role, error) {
	for _, r := range f.roles {
		if r.Code == code {
			return &r, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeRBACRepo) GetPermissionByCode(_ context.Context, code string) (*entity.Permission, error) {
	for _, p := range f.permissions {
		if p.Code == code {
			return &p, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeRBACRepo) AccountRoles(_ context.Context, accountID uuid.UUID) ([]entity.Role, error) {
	codes := f.accountRoles[accountID]
	out := []entity.Role{}
	for _, c := range codes {
		for _, r := range f.roles {
			if r.Code == c {
				out = append(out, r)
			}
		}
	}
	return out, nil
}

func (f *fakeRBACRepo) AccountPermissionCodes(_ context.Context, accountID uuid.UUID) ([]string, error) {
	seen := map[string]bool{}
	out := []string{}
	for _, role := range f.accountRoles[accountID] {
		for _, p := range f.rolePerms[role] {
			if !seen[p] {
				seen[p] = true
				out = append(out, p)
			}
		}
	}
	return out, nil
}

func (f *fakeRBACRepo) AccountHasPermission(_ context.Context, accountID uuid.UUID, permCode string) (bool, error) {
	for _, role := range f.accountRoles[accountID] {
		for _, p := range f.rolePerms[role] {
			if p == permCode {
				return true, nil
			}
		}
	}
	return false, nil
}

func (f *fakeRBACRepo) AssignRole(_ context.Context, accountID uuid.UUID, roleID int, _ *uuid.UUID) error {
	for _, r := range f.roles {
		if r.ID == roleID {
			existing := f.accountRoles[accountID]
			for _, c := range existing {
				if c == r.Code {
					return nil
				}
			}
			f.accountRoles[accountID] = append(existing, r.Code)
			return nil
		}
	}
	return errors.New("role not found")
}

func (f *fakeRBACRepo) RevokeRole(_ context.Context, accountID uuid.UUID, roleID int) error {
	for _, r := range f.roles {
		if r.ID == roleID {
			existing := f.accountRoles[accountID]
			out := existing[:0]
			for _, c := range existing {
				if c != r.Code {
					out = append(out, c)
				}
			}
			f.accountRoles[accountID] = out
			return nil
		}
	}
	return nil
}

func (f *fakeRBACRepo) ReplaceRole(ctx context.Context, accountID uuid.UUID, roleID int, revoke []int, by *uuid.UUID) error {
	for _, id := range revoke {
		if id != roleID {
			_ = f.RevokeRole(ctx, accountID, id)
		}
	}
	return f.AssignRole(ctx, accountID, roleID, by)
}

// ---- Tests ----

func newRBACFixture(t *testing.T) (*RBACUsecase, *fakeAccountRepo, *fakeRBACRepo) {
	t.Helper()
	accts := newFakeAccountRepo()
	rbac := newFakeRBACRepo()
	return NewRBACUsecase(accts, rbac), accts, rbac
}

func TestCheckPermission_DBAllow_ReturnsAllowed(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "alice", IsActive: true}
	rbac.accountRoles[id] = []string{"FREELANCER"}

	got, err := uc.CheckPermission(context.Background(), id, "ASSET_VIEW_ALL", uuid.Nil)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if !got.Allowed {
		t.Fatalf("want allowed; got %+v", got)
	}
}

func TestCheckPermission_NoRoleGrantsPermission_Denied(t *testing.T) {
	uc, accts, _ := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "bob", IsActive: true}

	got, err := uc.CheckPermission(context.Background(), id, "ASSET_VIEW_ALL", uuid.Nil)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if got.Allowed {
		t.Fatalf("want denied; got %+v", got)
	}
}

func TestCheckPermission_OnChainBanned_DeniesEvenWithRole(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "carol", IsActive: true, OnChainBanned: true}
	rbac.accountRoles[id] = []string{"ADMIN"}

	got, err := uc.CheckPermission(context.Background(), id, "ADMIN_VIEW_ALL", uuid.Nil)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if got.Allowed {
		t.Fatalf("want denied (banned); got %+v", got)
	}
}

func TestCheckPermission_OWNScope_RejectsOtherAccountResource(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	caller := uuid.New()
	other := uuid.New()
	accts.accounts[caller] = &entity.Account{ID: caller, Username: "dave", IsActive: true}
	rbac.accountRoles[caller] = []string{"FREELANCER"}

	_, err := uc.CheckPermission(context.Background(), caller, "ASSET_CREATE_OWN", other)
	if !errors.Is(err, ErrScopeViolation) {
		t.Fatalf("want scope violation, got %v", err)
	}
}

func TestCheckPermission_OWNScope_AllowsSelfResource(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	caller := uuid.New()
	accts.accounts[caller] = &entity.Account{ID: caller, Username: "eve", IsActive: true}
	rbac.accountRoles[caller] = []string{"FREELANCER"}

	got, err := uc.CheckPermission(context.Background(), caller, "ASSET_CREATE_OWN", caller)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if !got.Allowed {
		t.Fatalf("want allowed (own resource); got %+v", got)
	}
}

func TestCheckPermission_UnknownPermission_ReturnsErrPermissionNotFound(t *testing.T) {
	uc, accts, _ := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "frank", IsActive: true}

	_, err := uc.CheckPermission(context.Background(), id, "NOPE", uuid.Nil)
	if !errors.Is(err, ErrPermissionNotFound) {
		t.Fatalf("want ErrPermissionNotFound; got %v", err)
	}
}

func TestAssignRole_UnknownRole_ReturnsErrRoleNotFound(t *testing.T) {
	uc, accts, _ := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "gina", IsActive: true}

	if err := uc.AssignRole(context.Background(), id, "DOES_NOT_EXIST", nil); !errors.Is(err, ErrRoleNotFound) {
		t.Fatalf("want ErrRoleNotFound; got %v", err)
	}
}

func TestAssignRole_UnknownAccount_ReturnsErrAccountNotFound(t *testing.T) {
	uc, _, _ := newRBACFixture(t)

	if err := uc.AssignRole(context.Background(), uuid.New(), "ADMIN", nil); !errors.Is(err, ErrAccountNotFound) {
		t.Fatalf("want ErrAccountNotFound; got %v", err)
	}
}

// staffCaller adds an account holding roles and returns its id for use as the caller.
func staffCaller(accts *fakeAccountRepo, rbac *fakeRBACRepo, roles ...string) *uuid.UUID {
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, IsActive: true}
	rbac.accountRoles[id] = roles
	return &id
}

// Staff roles follow a hierarchy read from the DB: an ADMIN cannot make itself (or anyone)
// SUPER_ADMIN or ADMIN, cannot strip other admins, and nobody changes their own staff roles.
func TestStaffRoles_Hierarchy(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name       string
		caller     []string // nil: no caller in context
		self       bool
		target     []string
		role       string
		revoke     bool
		wantForbid bool
	}{
		{name: "admin grants itself super admin", caller: []string{"ADMIN"}, self: true, role: "SUPER_ADMIN", wantForbid: true},
		{name: "admin grants another admin", caller: []string{"ADMIN"}, role: "ADMIN", wantForbid: true},
		{name: "admin grants super admin", caller: []string{"ADMIN"}, role: "SUPER_ADMIN", wantForbid: true},
		{name: "admin revokes another admin", caller: []string{"ADMIN"}, target: []string{"ADMIN"}, role: "ADMIN", revoke: true, wantForbid: true},
		{name: "admin revokes super admin", caller: []string{"ADMIN"}, target: []string{"SUPER_ADMIN"}, role: "SUPER_ADMIN", revoke: true, wantForbid: true},
		{name: "admin strips moderator from an admin", caller: []string{"ADMIN"}, target: []string{"ADMIN", "MODERATOR"}, role: "MODERATOR", revoke: true, wantForbid: true},
		{name: "admin makes a user moderator", caller: []string{"ADMIN"}, role: "MODERATOR"},
		{name: "admin removes a moderator", caller: []string{"ADMIN"}, target: []string{"MODERATOR"}, role: "MODERATOR", revoke: true},
		{name: "moderator makes a moderator", caller: []string{"MODERATOR"}, role: "MODERATOR", wantForbid: true},
		{name: "super admin makes an admin", caller: []string{"SUPER_ADMIN"}, role: "ADMIN"},
		{name: "super admin revokes another super admin", caller: []string{"SUPER_ADMIN"}, target: []string{"SUPER_ADMIN"}, role: "SUPER_ADMIN", revoke: true},
		{name: "super admin drops own super admin", caller: []string{"SUPER_ADMIN"}, self: true, role: "SUPER_ADMIN", revoke: true, wantForbid: true},
		{name: "no caller grants admin", role: "ADMIN", wantForbid: true},
		{name: "admin grants a persona role (not staff)", caller: []string{"ADMIN"}, role: "CLIENT"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			uc, accts, rbac := newRBACFixture(t)
			var by *uuid.UUID
			if c.caller != nil {
				by = staffCaller(accts, rbac, c.caller...)
			}
			target := uuid.New()
			if c.self {
				target = *by
			} else {
				accts.accounts[target] = &entity.Account{ID: target, IsActive: true}
				rbac.accountRoles[target] = c.target
			}
			var err error
			if c.revoke {
				err = uc.RevokeRole(ctx, target, c.role, by)
			} else {
				err = uc.AssignRole(ctx, target, c.role, by)
			}
			if c.wantForbid != errors.Is(err, ErrStaffRoleForbidden) || (!c.wantForbid && err != nil) {
				t.Fatalf("err = %v, want forbidden %v", err, c.wantForbid)
			}
		})
	}
}

func TestAssignRole_Success_AddsRoleToAccount(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "hank", IsActive: true}

	if err := uc.AssignRole(context.Background(), id, "ADMIN", staffCaller(accts, rbac, "SUPER_ADMIN")); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	roles, _ := rbac.AccountRoles(context.Background(), id)
	if len(roles) != 1 || roles[0].Code != "ADMIN" {
		t.Fatalf("want [ADMIN]; got %+v", roles)
	}
}

func TestRevokeRole_RemovesActiveRole(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "ivy", IsActive: true}
	rbac.accountRoles[id] = []string{"ADMIN", "FREELANCER"}

	if err := uc.RevokeRole(context.Background(), id, "ADMIN", staffCaller(accts, rbac, "SUPER_ADMIN")); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	roles, _ := rbac.AccountRoles(context.Background(), id)
	if len(roles) != 1 || roles[0].Code != "FREELANCER" {
		t.Fatalf("want [FREELANCER]; got %+v", roles)
	}
}

func TestListRolesAndPermissions_ReturnFixtureData(t *testing.T) {
	uc, _, _ := newRBACFixture(t)
	roles, err := uc.ListRoles(context.Background())
	if err != nil || len(roles) == 0 {
		t.Fatalf("ListRoles: err=%v len=%d", err, len(roles))
	}
	perms, err := uc.ListPermissions(context.Background())
	if err != nil || len(perms) == 0 {
		t.Fatalf("ListPermissions: err=%v len=%d", err, len(perms))
	}
}

func TestAccountRoles_ReturnsAssigned(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, IsActive: true}
	rbac.accountRoles[id] = []string{"ADMIN"}

	roles, err := uc.AccountRoles(context.Background(), id)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(roles) != 1 || roles[0].Code != "ADMIN" {
		t.Fatalf("want [ADMIN]; got %+v", roles)
	}
}

func TestRevokeRole_UnknownRole_ReturnsErrRoleNotFound(t *testing.T) {
	uc, _, _ := newRBACFixture(t)
	if err := uc.RevokeRole(context.Background(), uuid.New(), "NOPE", nil); !errors.Is(err, ErrRoleNotFound) {
		t.Fatalf("want ErrRoleNotFound; got %v", err)
	}
}

func TestAccountPermissions_DedupesAcrossRoles(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, IsActive: true}
	// Both roles include ASSET_VIEW_ALL; ensure de-duplication.
	rbac.accountRoles[id] = []string{"FREELANCER", "ADMIN"}

	perms, err := uc.AccountPermissions(context.Background(), id)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	seen := map[string]int{}
	for _, p := range perms {
		seen[p]++
	}
	if seen["ASSET_VIEW_ALL"] != 1 {
		t.Fatalf("want 1 occurrence of ASSET_VIEW_ALL; got %d (perms=%v)", seen["ASSET_VIEW_ALL"], perms)
	}
}

func TestSelectPersona_SwitchesPersona_KeepsPrivilegedRoles(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "carol", IsActive: true}
	rbac.accountRoles[id] = []string{"CLIENT", "ADMIN"}

	if err := uc.SelectPersona(context.Background(), id, " both "); err != nil {
		t.Fatalf("SelectPersona: %v", err)
	}
	got := map[string]bool{}
	for _, c := range rbac.accountRoles[id] {
		got[c] = true
	}
	if !got["BOTH"] || got["CLIENT"] || !got["ADMIN"] || len(got) != 2 {
		t.Fatalf("want BOTH+ADMIN (CLIENT revoked), got %v", rbac.accountRoles[id])
	}
}

func TestSelectPersona_PrivilegedOrUnknownRole_Rejected(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id, Username: "mallory", IsActive: true}
	rbac.accountRoles[id] = []string{"CLIENT"}
	for _, code := range []string{"ADMIN", "MODERATOR", "", "client; DROP"} {
		if err := uc.SelectPersona(context.Background(), id, code); !errors.Is(err, ErrRoleNotSelectable) {
			t.Fatalf("%q: want ErrRoleNotSelectable, got %v", code, err)
		}
	}
	if len(rbac.accountRoles[id]) != 1 || rbac.accountRoles[id][0] != "CLIENT" {
		t.Fatalf("roles must be unchanged, got %v", rbac.accountRoles[id])
	}
}

func TestSelectPersona_UnknownAccount_NotFound(t *testing.T) {
	uc, _, _ := newRBACFixture(t)
	if err := uc.SelectPersona(context.Background(), uuid.New(), "FREELANCER"); !errors.Is(err, ErrAccountNotFound) {
		t.Fatalf("want ErrAccountNotFound, got %v", err)
	}
}
