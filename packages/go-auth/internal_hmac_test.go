package goauth

import (
	"io"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

const testSecret = "internal-test-secret"

func internalApp(t *testing.T, opts ...InternalAuthOptions) *fiber.App {
	t.Helper()
	app := fiber.New()
	app.Get("/echo", InternalAuth(testSecret, opts...), func(c *fiber.Ctx) error {
		ident, ok := IdentityFromContext(c)
		if !ok {
			return c.SendString("guest")
		}
		return c.SendString(ident.AccountID.String() + "|" + ident.Username + "|" + ident.Wallet)
	})
	return app
}

func TestInternalAuth_ValidSignature_PassesIdentity(t *testing.T) {
	app := internalApp(t)
	id := uuid.New()
	ts := time.Now()
	signer := NewHeaderSigner(testSecret)

	req := httptest.NewRequest("GET", "/echo", nil)
	req.Header.Set(HeaderUserID, id.String())
	req.Header.Set(HeaderUsername, "alice")
	req.Header.Set(HeaderUserRoles, "CLIENT")
	req.Header.Set(HeaderUserWallet, "0xabc")
	req.Header.Set(HeaderInternalTimestamp, strconv.FormatInt(ts.Unix(), 10))
	req.Header.Set(HeaderInternalSignature, signer.Sign(id.String(), "alice", "CLIENT", "0xabc", ts))

	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	body, _ := io.ReadAll(resp.Body)
	want := id.String() + "|alice|0xabc"
	if string(body) != want {
		t.Errorf("identity = %q, want %q", body, want)
	}
}

func TestInternalAuth_TamperedAccountID_Rejected(t *testing.T) {
	app := internalApp(t)
	id := uuid.New()
	ts := time.Now()
	signer := NewHeaderSigner(testSecret)

	req := httptest.NewRequest("GET", "/echo", nil)
	// Signature covers the real id, header carries a different one.
	req.Header.Set(HeaderUserID, uuid.NewString())
	req.Header.Set(HeaderInternalTimestamp, strconv.FormatInt(ts.Unix(), 10))
	req.Header.Set(HeaderInternalSignature, signer.Sign(id.String(), "", "", "", ts))

	resp, _ := app.Test(req)
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 for tampered X-User-ID", resp.StatusCode)
	}
}

func TestInternalAuth_WrongSecret_Rejected(t *testing.T) {
	app := internalApp(t)
	id := uuid.New()
	ts := time.Now()
	evil := NewHeaderSigner("some-other-secret")

	req := httptest.NewRequest("GET", "/echo", nil)
	req.Header.Set(HeaderUserID, id.String())
	req.Header.Set(HeaderInternalTimestamp, strconv.FormatInt(ts.Unix(), 10))
	req.Header.Set(HeaderInternalSignature, evil.Sign(id.String(), "", "", "", ts))

	resp, _ := app.Test(req)
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 for wrong secret", resp.StatusCode)
	}
}

func TestInternalAuth_StaleTimestamp_Rejected(t *testing.T) {
	now := time.Now()
	app := internalApp(t, InternalAuthOptions{Now: func() time.Time { return now }})
	id := uuid.New()
	old := now.Add(-2 * DefaultMaxSkew)
	signer := NewHeaderSigner(testSecret)

	req := httptest.NewRequest("GET", "/echo", nil)
	req.Header.Set(HeaderUserID, id.String())
	req.Header.Set(HeaderInternalTimestamp, strconv.FormatInt(old.Unix(), 10))
	req.Header.Set(HeaderInternalSignature, signer.Sign(id.String(), "", "", "", old))

	resp, _ := app.Test(req)
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 for stale timestamp (replay window)", resp.StatusCode)
	}
}

func TestInternalAuth_MissingSignature_RequiredRoute_401(t *testing.T) {
	app := internalApp(t)
	req := httptest.NewRequest("GET", "/echo", nil)
	req.Header.Set(HeaderUserID, uuid.NewString()) // spoof attempt without MAC

	resp, _ := app.Test(req)
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 for unsigned identity headers", resp.StatusCode)
	}
}

func TestInternalAuth_MissingSignature_OptionalRoute_Guest(t *testing.T) {
	app := internalApp(t, InternalAuthOptions{Optional: true})
	req := httptest.NewRequest("GET", "/echo", nil)

	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("status = %d, want 200 guest passthrough", resp.StatusCode)
	}
	body, _ := io.ReadAll(resp.Body)
	if string(body) != "guest" {
		t.Errorf("body = %q, want guest (no identity)", body)
	}
}

func TestInternalAuth_OptionalRoute_InvalidSignatureStillRejected(t *testing.T) {
	app := internalApp(t, InternalAuthOptions{Optional: true})
	req := httptest.NewRequest("GET", "/echo", nil)
	req.Header.Set(HeaderUserID, uuid.NewString())
	req.Header.Set(HeaderInternalTimestamp, strconv.FormatInt(time.Now().Unix(), 10))
	req.Header.Set(HeaderInternalSignature, "not-a-mac")

	resp, _ := app.Test(req)
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 — Optional must not accept a bad signature", resp.StatusCode)
	}
}

func TestStripIdentityHeaders_RemovesSpoofedValues(t *testing.T) {
	app := fiber.New()
	app.Get("/h", StripIdentityHeaders(), func(c *fiber.Ctx) error {
		return c.SendString(c.Get(HeaderUserID) + "|" + c.Get(HeaderInternalSignature))
	})
	req := httptest.NewRequest("GET", "/h", nil)
	req.Header.Set(HeaderUserID, "spoof")
	req.Header.Set(HeaderInternalSignature, "spoof")

	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test: %v", err)
	}
	body, _ := io.ReadAll(resp.Body)
	if string(body) != "|" {
		t.Errorf("headers survived stripping: %q", body)
	}
}
