package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Failing-dependency doubles exercising the degraded paths (Redis down, ...).

type failingCodeStore struct{ fakeCodeStore }

var errStoreDown = errors.New("store down")

func (f *failingCodeStore) Set(context.Context, string, string, time.Duration) error {
	return errStoreDown
}
func (f *failingCodeStore) Get(context.Context, string) (string, error) { return "", errStoreDown }

type failingOutbox struct{ fakeOutboxRepo }

func (f *failingOutbox) Insert(context.Context, string, any) error { return errStoreDown }

func TestResendOTP_StoreDown_SurfacesError(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "alice@example.com", Password: testPassword}); err != nil {
		t.Fatalf("register: %v", err)
	}
	fx.uc.codes = &failingCodeStore{}
	if err := fx.uc.ResendOTP(context.Background(), "alice@example.com"); err == nil {
		t.Fatal("OTP storage failure must surface — silently dropping codes locks users out")
	}
}

func TestIsTokenDenied_StoreDown_FailsOpen(t *testing.T) {
	fx := newAuthFixture(t)
	fx.uc.codes = &failingCodeStore{}
	if fx.uc.IsTokenDenied(context.Background(), "any-jti") {
		t.Fatal("denylist outage must fail open (availability, per D4)")
	}
}

func TestLogout_DenylistDown_SurfacesError(t *testing.T) {
	fx := newAuthFixture(t)
	fx.uc.codes = &failingCodeStore{}
	if err := fx.uc.Logout(context.Background(), "", "jti", time.Now().Add(time.Hour)); err == nil {
		t.Fatal("failed denylist write must surface")
	}
}

func TestLogoutAll_DenylistDown_SurfacesError(t *testing.T) {
	fx := newAuthFixture(t)
	fx.uc.codes = &failingCodeStore{}
	if err := fx.uc.LogoutAll(context.Background(), uuid.New(), "jti", time.Now().Add(time.Hour)); err == nil {
		t.Fatal("failed denylist write must surface")
	}
}

func TestEmitEvent_NilAndFailingOutbox_NeverPanics(t *testing.T) {
	fx := newAuthFixture(t)
	fx.uc.outbox = nil
	fx.uc.emitEvent(context.Background(), "auth.test", map[string]any{"k": "v"})
	fx.uc.outbox = &failingOutbox{}
	fx.uc.emitEvent(context.Background(), "auth.test", map[string]any{"k": "v"})
}

func TestEnqueueAudit_NilSinkAndDetail(t *testing.T) {
	fx := newAuthFixture(t)
	fx.uc.enqueueAudit(uuid.New(), "test.action", SessionMeta{IP: "1.1.1.1"}, "with detail")
	if !fx.audit.has("test.action") {
		t.Fatal("audit entry missing")
	}
	fx.uc.audit = nil
	fx.uc.enqueueAudit(uuid.New(), "ignored", SessionMeta{}, "") // must not panic
}
