package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

// These paths are decided before any usecase runs, so no DB is needed.
func newApp(dev bool) *fiber.App {
	app := fiber.New()
	(&Handler{Sandbox: provider.NewSandbox("secret", "970422", "1", "X"), DevRoute: dev, ChainID: 43113}).
		Register(app, goauth.InternalAuth("hmac"))
	return app
}

func do(t *testing.T, app *fiber.App, method, path, body string, hdr map[string]string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(resp.Body)
	var env map[string]any
	_ = json.Unmarshal(raw, &env)
	return resp.StatusCode, env
}

func errCode(env map[string]any) string {
	if e, ok := env["error"].(map[string]any); ok {
		return e["code"].(string)
	}
	return ""
}

func TestWebhook_BadSignatureOrProvider_RejectedBeforeAnyWrite(t *testing.T) {
	app := newApp(false)
	body := `{"txn_id":"T","amount":1,"content":"x","received_at":"2026-09-28T10:00:00Z"}`
	if code, env := do(t, app, "POST", "/api/v1/payments/webhook/sandbox", body,
		map[string]string{provider.SignatureHeader: "00"}); code != 401 || errCode(env) != "BAD_SIGNATURE" {
		t.Fatalf("bad signature: %d %v", code, env)
	}
	if code, _ := do(t, app, "POST", "/api/v1/payments/webhook/sandbox", body, nil); code != 401 {
		t.Fatalf("unsigned: %d", code)
	}
	if code, env := do(t, app, "POST", "/api/v1/payments/webhook/momo", body, nil); code != 404 || errCode(env) != "UNKNOWN_PROVIDER" {
		t.Fatalf("unknown provider: %d %v", code, env)
	}
	bad := `{"txn_id":""}`
	sig := provider.NewSandbox("secret", "", "", "").Sign([]byte(bad))
	if code, env := do(t, app, "POST", "/api/v1/payments/webhook/sandbox", bad,
		map[string]string{provider.SignatureHeader: sig}); code != 400 || errCode(env) != "BAD_PAYLOAD" {
		t.Fatalf("signed bad payload: %d %v", code, env)
	}
}

func TestOrders_WithoutSignedIdentity_Unauthorized(t *testing.T) {
	app := newApp(true)
	// forged raw identity header without the gateway HMAC
	if code, _ := do(t, app, "POST", "/api/v1/orders", `{}`, map[string]string{"X-User-ID": "6f1c1f5e-0b0a-4c1e-9a53-0b1d2f3a4b5c"}); code != 401 {
		t.Fatalf("forged identity: %d", code)
	}
}

// signed returns gateway-signed identity headers, with amr when given.
func signed(account, roles, amr string) map[string]string {
	s, ts := goauth.NewHeaderSigner("hmac"), time.Now()
	h := map[string]string{goauth.HeaderUserID: account, goauth.HeaderUserRoles: roles,
		goauth.HeaderInternalTimestamp: strconv.FormatInt(ts.Unix(), 10),
		goauth.HeaderInternalSignature: s.Sign(account, "", roles, "", ts)}
	if amr != "" {
		h[goauth.HeaderUserAMR], h[goauth.HeaderUserAMRSignature] = amr, s.SignAMR(account, amr, ts)
	}
	return h
}

// Step-up and id parsing are decided before any DB access.
func TestPayoutAccount_StepUpFromSignedAMR(t *testing.T) {
	app := fiber.New()
	(&Handler{Payouts: usecase.NewPayoutUsecase(nil, make([]byte, 32))}).Register(app, goauth.InternalAuth("hmac"))
	seller := uuid.NewString()
	body := `{"kind":"BANK","bank_bin":"970422","account_number":"0123456789","account_name":"A B"}`
	if code, env := do(t, app, "POST", "/api/v1/me/payout-accounts", body, signed(seller, "FREELANCER", "")); code != 403 || errCode(env) != "STEP_UP_REQUIRED" {
		t.Fatalf("password-only token: %d %v", code, env)
	}
	if code, env := do(t, app, "POST", "/api/v1/me/payout-accounts", body, signed(seller, "FREELANCER", "pwd")); code != 403 || errCode(env) != "STEP_UP_REQUIRED" {
		t.Fatalf("amr without otp: %d %v", code, env)
	}
	forged := signed(seller, "FREELANCER", "pwd")
	forged[goauth.HeaderUserAMR] = "pwd,otp"
	if code, _ := do(t, app, "POST", "/api/v1/me/payout-accounts", body, forged); code != 401 {
		t.Fatalf("amr edited after signing: %d", code)
	}
	if code, env := do(t, app, "POST", "/api/v1/admin/payouts/not-a-uuid/mark-executed", `{"executed_ref":"x"}`,
		signed(uuid.NewString(), "ADMIN", "")); code != 404 || errCode(env) != "NOT_FOUND" {
		t.Fatalf("bad id: %d %v", code, env)
	}
}

// ADR-011: QR is always offered; the wallet demo only where a treasury is configured.
func TestPaymentMethods_WalletOnlyWithTreasury(t *testing.T) {
	for treasury, want := range map[string]string{
		"": "[vietqr]",
		"0x00000000000000000000000000000000000000aa": "[vietqr avalanche_fuji_native]",
	} {
		app := fiber.New()
		(&Handler{ChainID: 43113, Treasury: treasury}).Register(app, goauth.InternalAuth("hmac"))
		code, env := do(t, app, "GET", "/api/v1/orders/payment-methods", "", signed(uuid.NewString(), "CLIENT", ""))
		data, _ := env["data"].(map[string]any)
		if got := fmt.Sprint(data["methods"]); code != 200 || got != want {
			t.Fatalf("treasury %q: %d %s, want %s", treasury, code, got, want)
		}
	}
}

func TestSimulatePayment_OnlyOutsideProduction(t *testing.T) {
	if code, _ := do(t, newApp(false), "POST", "/api/v1/dev/simulate-payment", `{}`, nil); code != 404 {
		t.Fatalf("production must not serve /dev: %d", code)
	}
	if code, _ := do(t, newApp(true), "POST", "/api/v1/dev/simulate-payment", `{}`, nil); code != 401 {
		t.Fatalf("dev route still needs identity: %d", code)
	}
}
