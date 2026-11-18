package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

// These paths are decided before any usecase runs, so no DB is needed.
func newApp(dev bool, sepay *provider.SePay) *fiber.App {
	return newAppSandbox(dev, true, sepay)
}

func newAppSandbox(dev, sandboxWebhook bool, sepay *provider.SePay) *fiber.App {
	app := fiber.New()
	(&Handler{Sandbox: provider.NewSandbox("secret", "970422", "1", "X"), SePay: sepay, SandboxWebhook: sandboxWebhook,
		DevRoute: dev, ChainID: 43113}).Register(app, goauth.InternalAuth("hmac"))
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
	app := newApp(false, nil)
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
	app := newApp(true, nil)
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

// N5: the web shows the sandbox banner exactly where money is simulated.
func TestPaymentMethods_SandboxFlagFollowsDevRoute(t *testing.T) {
	for _, dev := range []bool{false, true} {
		code, env := do(t, newApp(dev, nil), "GET", "/api/v1/orders/payment-methods", "", signed(uuid.NewString(), "CLIENT", ""))
		data, _ := env["data"].(map[string]any)
		if code != 200 || data["sandbox"] != dev {
			t.Fatalf("DevRoute %v: %d sandbox=%v", dev, code, data["sandbox"])
		}
	}
}

func TestSimulatePayment_OnlyWhenDevRouteEnabled(t *testing.T) {
	if code, _ := do(t, newApp(false, nil), "POST", "/api/v1/dev/simulate-payment", `{}`, nil); code != 404 {
		t.Fatalf("DevRoute off must not serve /dev: %d", code)
	}
	if code, _ := do(t, newApp(true, nil), "POST", "/api/v1/dev/simulate-payment", `{}`, nil); code != 401 {
		t.Fatalf("dev route still needs identity: %d", code)
	}
}

const sepayAccount = "0123456789"

// sepayHeaders signs body the way SePay does, now.
func sepayHeaders(sp *provider.SePay, body string) map[string]string {
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	return map[string]string{provider.SePaySignatureHeader: sp.Sign(ts, []byte(body)), provider.SePayTimestampHeader: ts}
}

const sepayOutgoing = `{"id":1,"accountNumber":"` + sepayAccount + `","transactionDate":"2026-10-29 10:00:00","content":"x","transferType":"out","transferAmount":1000}`

func TestWebhook_SePayDisabled_NotFound(t *testing.T) {
	code, env := do(t, newApp(false, nil), "POST", "/api/v1/payments/webhook/sepay", sepayOutgoing, nil)
	if code != 404 || errCode(env) != "UNKNOWN_PROVIDER" {
		t.Fatalf("sepay not configured: %d %v", code, env)
	}
}

func TestWebhook_SePayBadSignature_Unauthorized(t *testing.T) {
	app := newApp(false, provider.NewSePay("s3cret", sepayAccount))
	hdr := map[string]string{provider.SePaySignatureHeader: "sha256=00", provider.SePayTimestampHeader: strconv.FormatInt(time.Now().Unix(), 10)}
	if code, env := do(t, app, "POST", "/api/v1/payments/webhook/sepay", sepayOutgoing, hdr); code != 401 || errCode(env) != "BAD_SIGNATURE" {
		t.Fatalf("bad signature: %d %v", code, env)
	}
	if code, _ := do(t, app, "POST", "/api/v1/payments/webhook/sepay", sepayOutgoing, nil); code != 401 {
		t.Fatalf("unsigned: %d", code)
	}
}

// Funding is nil: reaching Fund would panic.
func TestWebhook_SePayOutgoing_200IgnoredBeforeAnyWrite(t *testing.T) {
	sp := provider.NewSePay("s3cret", sepayAccount)
	code, env := do(t, newApp(false, sp), "POST", "/api/v1/payments/webhook/sepay", sepayOutgoing, sepayHeaders(sp, sepayOutgoing))
	data, _ := env["data"].(map[string]any)
	if code != 200 || env["success"] != true || data["ignored"] != true {
		t.Fatalf("outgoing: %d %v", code, env)
	}
}

func TestWebhook_SePayOutgoingBadSignature_Unauthorized(t *testing.T) {
	sp := provider.NewSePay("s3cret", sepayAccount)
	hdr := sepayHeaders(provider.NewSePay("other", sepayAccount), sepayOutgoing)
	if code, env := do(t, newApp(false, sp), "POST", "/api/v1/payments/webhook/sepay", sepayOutgoing, hdr); code != 401 || errCode(env) != "BAD_SIGNATURE" {
		t.Fatalf("outgoing with a bad signature must not look ignored: %d %v", code, env)
	}
}

func TestWebhook_SePaySignedBadPayload_BadRequest(t *testing.T) {
	sp := provider.NewSePay("s3cret", sepayAccount)
	body := `not json`
	if code, env := do(t, newApp(false, sp), "POST", "/api/v1/payments/webhook/sepay", body, sepayHeaders(sp, body)); code != 400 || errCode(env) != "BAD_PAYLOAD" {
		t.Fatalf("signed garbage: %d %v", code, env)
	}
}

func TestWebhook_SandboxInStagingProductionOrUnknownEnv_NotFound(t *testing.T) {
	body := `{"txn_id":"T","amount":1,"content":"x","received_at":"2026-09-28T10:00:00Z"}`
	sig := provider.NewSandbox("secret", "", "", "").Sign([]byte(body))
	hdr := map[string]string{provider.SignatureHeader: sig}
	// The Config.SandboxWebhook table covers which envs turn this off; here the handler honours the flag.
	if code, env := do(t, newAppSandbox(false, false, nil), "POST", "/api/v1/payments/webhook/sandbox", body, hdr); code != 404 || errCode(env) != "UNKNOWN_PROVIDER" {
		t.Fatalf("sandbox off: %d %v", code, env)
	}
}

// Sandbox off must not take SePay down with it; "out" is answered without a DB.
func TestWebhook_SePayWorksWhenSandboxOff(t *testing.T) {
	sp := provider.NewSePay("s3cret", sepayAccount)
	code, env := do(t, newAppSandbox(false, false, sp), "POST", "/api/v1/payments/webhook/sepay", sepayOutgoing, sepayHeaders(sp, sepayOutgoing))
	if data, _ := env["data"].(map[string]any); code != 200 || data["ignored"] != true {
		t.Fatalf("sepay with sandbox off: %d %v", code, env)
	}
}

// ADR-053: requested_amount is an integer string, checked before any usecase runs.
func TestClaimOrder_BadAmount_Returns400(t *testing.T) {
	app := fiber.New()
	(&Handler{Settle: usecase.NewSettleUsecase(nil, 100)}).Register(app, goauth.InternalAuth("hmac"))
	path := "/api/v1/orders/" + uuid.NewString() + "/claims"
	for _, amount := range []string{`"12.5"`, `"abc"`, `""`, `1000`} {
		body := `{"category":"not_working","reason":"The API returns 500 in my project","requested_amount":` + amount + `}`
		if code, env := do(t, app, "POST", path, body, signed(uuid.NewString(), "CLIENT", "")); code != 400 || errCode(env) != "VALIDATION_ERROR" {
			t.Fatalf("amount %s: %d %v", amount, code, env)
		}
	}
}

// ADR-053: every order says how long a problem can still be reported after completion,
// so the web never hard-codes the 14 days.
func TestToJSON_CarriesPostReleaseClaimDays(t *testing.T) {
	o := &entity.Order{ID: uuid.New(), BuyerID: uuid.New(), SellerID: uuid.New(), AssetID: uuid.New(),
		Status: entity.StatusClaimWindow, Rail: entity.RailFiatQR, Currency: entity.CurrencyVND, Amount: big.NewInt(1)}
	if j := toJSON(&usecase.OrderView{Order: o, ClaimDays: 14}); j.PostReleaseClaimDays != 14 {
		t.Fatalf("post_release_claim_days = %d", j.PostReleaseClaimDays)
	}
}

// ADR-054: a regular account never sees the contract rail; a sandbox account
// pays through it instead of the treasury.
func TestHandler_PaymentMethods_NonSandbox_NoEVMEscrow(t *testing.T) {
	app := fiber.New()
	(&Handler{ChainID: 43113, Treasury: "0x7777777777777777777777777777777777777777",
		Orders: usecase.NewOrderUsecase(nil, nil, usecase.OrderSettings{Sandbox: usecase.SandboxSettings{Enabled: true}})}).
		Register(app, goauth.InternalAuth("hmac"))
	_, env := do(t, app, "GET", "/api/v1/orders/payment-methods", "", signed(uuid.NewString(), "CLIENT", ""))
	if got := fmt.Sprint(env["data"].(map[string]any)["methods"]); got != "[vietqr avalanche_fuji_native]" {
		t.Fatalf("methods = %s", got)
	}
}

func TestHandler_PaymentMethods_SandboxEnabled_HasEVMEscrow(t *testing.T) {
	app := fiber.New()
	(&Handler{ChainID: 43113, Treasury: "0x7777777777777777777777777777777777777777",
		Orders: usecase.NewOrderUsecase(nil, nil, usecase.OrderSettings{Sandbox: usecase.SandboxSettings{Enabled: true}})}).
		Register(app, goauth.InternalAuth("hmac"))
	_, env := do(t, app, "GET", "/api/v1/orders/payment-methods", "", signed(uuid.NewString(), "CLIENT,SANDBOX", ""))
	if got := fmt.Sprint(env["data"].(map[string]any)["methods"]); got != "[vietqr evm_escrow]" {
		t.Fatalf("methods = %s", got)
	}
}

func TestHandler_PaymentMethods_SwitchOff_NoEVMEscrow(t *testing.T) {
	app := fiber.New()
	(&Handler{ChainID: 43113, Orders: usecase.NewOrderUsecase(nil, nil, usecase.OrderSettings{})}).
		Register(app, goauth.InternalAuth("hmac"))
	_, env := do(t, app, "GET", "/api/v1/orders/payment-methods", "", signed(uuid.NewString(), "SANDBOX", ""))
	if got := fmt.Sprint(env["data"].(map[string]any)["methods"]); got != "[vietqr]" {
		t.Fatalf("methods = %s", got)
	}
}

func TestHandler_PaymentMethods_BadAssetID_400(t *testing.T) {
	app := fiber.New()
	(&Handler{Orders: usecase.NewOrderUsecase(nil, nil, usecase.OrderSettings{Sandbox: usecase.SandboxSettings{Enabled: true}})}).
		Register(app, goauth.InternalAuth("hmac"))
	if code, _ := do(t, app, "GET", "/api/v1/orders/payment-methods?asset_id=nope", "", signed(uuid.NewString(), "SANDBOX", "")); code != 400 {
		t.Fatalf("code = %d", code)
	}
}

// ADR-054: every failure on the public Sandbox Bank routes looks the same.
func TestSandboxBank_BadLink_SameError(t *testing.T) {
	app := fiber.New()
	(&Handler{Topups: usecase.NewTopupUsecase(nil, usecase.TopupSettings{})}).Register(app, goauth.InternalAuth("hmac"))
	id := "11111111-1111-1111-1111-111111111111"
	for _, c := range []struct{ path, body string }{
		{"/api/v1/sandbox/topups/" + id + "/confirm", `{"token":"abc"}`},
		{"/api/v1/sandbox/topups/" + id + "/preview", `{"token":"abc"}`},
		{"/api/v1/sandbox/topups/" + id + "/confirm", `{}`},
		{"/api/v1/sandbox/topups/not-a-uuid/confirm", `{"token":"abc"}`},
		{"/api/v1/sandbox/topups/" + id + "/confirm", `{"token":"` + strings.Repeat("a", 65) + `"}`},
	} {
		if code, env := do(t, app, "POST", c.path, c.body, nil); code != 400 || errCode(env) != "TOPUP_INVALID" {
			t.Fatalf("%s %s: %d %v", c.path, c.body, code, env)
		}
	}
}

func TestSandboxBank_SwitchOff_RoutesAbsent(t *testing.T) {
	app := fiber.New()
	(&Handler{}).Register(app, goauth.InternalAuth("hmac"))
	if code, _ := do(t, app, "POST", "/api/v1/sandbox/topups/11111111-1111-1111-1111-111111111111/confirm", `{"token":"abc"}`, nil); code != 404 {
		t.Fatalf("code = %d", code)
	}
}
