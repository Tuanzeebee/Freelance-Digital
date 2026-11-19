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

var deletionNow = time.Date(2026, 11, 19, 2, 0, 0, 0, time.UTC)

type deletionFixture struct {
	*authFixture
	uc   *AccountDeletionUsecase
	acct *entity.Account
	now  time.Time
}

func newDeletionFixture(t *testing.T) *deletionFixture {
	t.Helper()
	fx := newAuthFixture(t)
	f := &deletionFixture{authFixture: fx, acct: fx.registerAndVerify(t, "alice@example.com"), now: deletionNow}
	tx := fakeTx{repos: repository.Repos{Accounts: fx.accounts, Refresh: fx.refresh, Outbox: fx.outbox}}
	f.uc = NewAccountDeletionUsecase(tx, fx.accounts, fx.rbac, fx.codes, func() time.Time { return f.now })
	fx.outbox.events = nil
	return f
}

func (f *deletionFixture) request(email string) (time.Time, error) {
	return f.uc.Request(context.Background(), f.acct.ID, email, "jti-1", f.now.Add(10*time.Minute))
}

func TestDeletionRequest_EmailMatches_SetsPurgeIn30Days(t *testing.T) {
	f := newDeletionFixture(t)
	purge, err := f.request("  ALICE@example.com ")
	if err != nil {
		t.Fatal(err)
	}
	if want := deletionNow.Add(30 * 24 * time.Hour); !purge.Equal(want) {
		t.Fatalf("purge %v want %v", purge, want)
	}
	stored := f.accounts.accounts[f.acct.ID]
	if stored.DeletionRequestedAt == nil || !stored.DeletionPurgeAt.Equal(purge) {
		t.Fatalf("stored %+v", stored)
	}
	if len(f.outbox.events) != 1 || f.outbox.events[0].RoutingKey != "auth.account.deletion_requested" {
		t.Fatalf("events %+v", f.outbox.events)
	}
}

func TestDeletionRequest_WrongEmail_NoChange(t *testing.T) {
	f := newDeletionFixture(t)
	if _, err := f.request("bob@example.com"); !errors.Is(err, ErrDeletionEmailMismatch) {
		t.Fatalf("got %v", err)
	}
	if f.accounts.accounts[f.acct.ID].DeletionPurgeAt != nil || len(f.outbox.events) != 0 {
		t.Fatal("changed on a wrong email")
	}
}

func TestDeletionRequest_RevokesSessionsAndDenylistsToken(t *testing.T) {
	f := newDeletionFixture(t)
	login, err := f.authFixture.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.request("alice@example.com"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.authFixture.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{}); err == nil {
		t.Fatal("refresh still works")
	}
	if f.codes.m[denylistKey("jti-1")] == "" {
		t.Fatal("access token not denylisted")
	}
}

func TestDeletionRequest_Repeat_KeepsPurgeDate(t *testing.T) {
	f := newDeletionFixture(t)
	first, err := f.request("alice@example.com")
	if err != nil {
		t.Fatal(err)
	}
	f.now = f.now.Add(48 * time.Hour)
	again, err := f.request("alice@example.com")
	if err != nil || !again.Equal(first) {
		t.Fatalf("again %v first %v err %v", again, first, err)
	}
	if len(f.outbox.events) != 1 {
		t.Fatalf("events %d", len(f.outbox.events))
	}
}

func TestDeletionRequest_StaffRole_Refused(t *testing.T) {
	for _, role := range staffRoles {
		f := newDeletionFixture(t)
		f.rbac.roles = append(f.rbac.roles, entity.Role{ID: 90, Code: role})
		f.rbac.accountRoles[f.acct.ID] = []string{"CLIENT", role}
		if _, err := f.request("alice@example.com"); !errors.Is(err, ErrDeletionStaffAccount) {
			t.Fatalf("%s: got %v", role, err)
		}
		if f.accounts.accounts[f.acct.ID].DeletionPurgeAt != nil {
			t.Fatalf("%s: scheduled", role)
		}
	}
}

func TestDeletionRequest_UnknownAccount_NotFound(t *testing.T) {
	f := newDeletionFixture(t)
	_, err := f.uc.Request(context.Background(), uuid.New(), "alice@example.com", "", time.Time{})
	if !errors.Is(err, ErrAccountNotFound) {
		t.Fatalf("got %v", err)
	}
}

func TestLogin_PendingDeletion_ReturnsPending(t *testing.T) {
	f := newDeletionFixture(t)
	if _, err := f.request("alice@example.com"); err != nil {
		t.Fatal(err)
	}
	_, err := f.authFixture.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	if !errors.Is(err, ErrAccountDeletionPending) {
		t.Fatalf("got %v", err)
	}
}

func TestRefresh_PendingDeletion_Rejected(t *testing.T) {
	f := newDeletionFixture(t)
	login, err := f.authFixture.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	if err != nil {
		t.Fatal(err)
	}
	at := deletionNow
	f.accounts.accounts[f.acct.ID].DeletionRequestedAt = &at
	if _, err := f.authFixture.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{}); !errors.Is(err, ErrAccountDeletionPending) {
		t.Fatalf("got %v", err)
	}
}

func TestRBACUsecase_CheckPermission_PendingDeletion_Denied(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	id := uuid.New()
	at := deletionNow
	accts.accounts[id] = &entity.Account{ID: id, Username: "dan", IsActive: true, DeletionRequestedAt: &at}
	rbac.accountRoles[id] = []string{"ADMIN"}
	got, err := uc.CheckPermission(context.Background(), id, "ADMIN_VIEW_ALL", uuid.Nil)
	if err != nil || got.Allowed {
		t.Fatalf("got %+v %v", got, err)
	}
}
