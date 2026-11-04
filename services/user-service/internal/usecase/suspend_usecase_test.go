package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func suspendEvent(id any) []byte {
	b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "account_id": id, "case_id": uuid.NewString(),
		"case_no": "VR-1", "reason": "strike threshold reached"})
	return b
}

// spec test 23 (user side): strikes at the threshold suspend the seller — no
// new tokens, refresh revoked, permissions denied; redelivery is a no-op.
func TestHandleSuspendRequested_SuspendsRevokesOnce(t *testing.T) {
	fx := newAuthFixture(t)
	ctx := context.Background()
	acct := fx.registerAndVerify(t, "seller@example.com")
	out, err := fx.uc.Login(ctx, "seller@example.com", testPassword, SessionMeta{})
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := fx.uc.HandleSuspendRequested(ctx, suspendEvent(acct.ID)); err != nil {
			t.Fatal(err)
		}
	}
	if fx.accounts.accounts[acct.ID].Status != entity.StatusSuspended {
		t.Fatalf("status %s", fx.accounts.accounts[acct.ID].Status)
	}
	if _, err := fx.uc.Refresh(ctx, out.RefreshToken, SessionMeta{}); err == nil {
		t.Fatal("refresh after suspension must fail")
	}
	if _, err := fx.uc.Login(ctx, "seller@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrAccountSuspended) {
		t.Fatalf("login: %v", err)
	}
	n := 0
	for _, a := range fx.audit.actions {
		if a == "account.suspended" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("one audit entry, got %d", n)
	}

	fx.rbac.accountRoles[acct.ID] = []string{"FREELANCER"}
	if d, _ := NewRBACUsecase(fx.accounts, fx.rbac).CheckPermission(ctx, acct.ID, "ASSET_VIEW_ALL", uuid.Nil); d.Allowed || d.Reason != "account suspended" {
		t.Fatalf("a suspended account holds no permission: %+v", d)
	}
}

func TestHandleSuspendRequested_BannedOrUnknown_Untouched(t *testing.T) {
	fx := newAuthFixture(t)
	ctx := context.Background()
	acct := fx.registerAndVerify(t, "banned@example.com")
	// a legacy status=banned account; SetBanned no longer touches status (ADR-036 D11)
	fx.accounts.accounts[acct.ID].Status = entity.StatusBanned
	for _, p := range [][]byte{suspendEvent(acct.ID), suspendEvent(uuid.New()), suspendEvent("x"), []byte("{")} {
		if err := fx.uc.HandleSuspendRequested(ctx, p); err != nil {
			t.Fatalf("%s: %v", p, err)
		}
	}
	if fx.accounts.accounts[acct.ID].Status != entity.StatusBanned || fx.audit.has("account.suspended") {
		t.Fatal("a banned account stays banned")
	}
}
