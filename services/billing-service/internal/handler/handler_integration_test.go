package handler

import (
	"context"
	"encoding/json"
	"io"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

const testSecret = "hmac"

func newTestApp(t *testing.T, rails []string) (*fiber.App, *pgxpool.Pool) {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	store := repository.NewStore(pool)
	h := New(usecase.NewAccountUsecase(store, time.Now), rails)
	h.Subs = usecase.NewSubscriptionUsecase(store, time.Now, usecase.QRConfig{BankBIN: "970422", AccountNo: "0000000000", AccountName: "FDASMART SANDBOX"})
	h.Credits = usecase.NewCreditUsecase(store, time.Now)
	h.Quotes = usecase.NewQuoteUsecase(store, h.Credits, testConfirmSecret, time.Now)
	h.Quotes.ElicitationHosts = []string{"claude.ai"}
	h.Admin = usecase.NewAdminUsecase(store, time.Now, h.Subs, h.accounts)
	app := fiber.New()
	h.Register(app, goauth.InternalAuth(testSecret))
	return app, pool
}

// signed returns gateway-signed identity headers.
func signed(account string) map[string]string {
	s, ts := goauth.NewHeaderSigner(testSecret), time.Now()
	return map[string]string{goauth.HeaderUserID: account,
		goauth.HeaderInternalTimestamp: strconv.FormatInt(ts.Unix(), 10),
		goauth.HeaderInternalSignature: s.Sign(account, "", "", "", ts)}
}

func call(t *testing.T, app *fiber.App, path string, headers map[string]string) (int, map[string]any) {
	t.Helper()
	return send(t, app, "GET", path, "", headers)
}

func send(t *testing.T, app *fiber.App, method, path, body string, headers map[string]string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := app.Test(req, 5000)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(resp.Body)
	var env map[string]any
	if err := json.Unmarshal(raw, &env); err != nil {
		t.Fatalf("%s: body %s", path, raw)
	}
	return resp.StatusCode, env
}

func data(env map[string]any) map[string]any { d, _ := env["data"].(map[string]any); return d }

func TestPlans_NoToken_ThreePlansAndActions(t *testing.T) {
	app, _ := newTestApp(t, []string{"vietqr"})
	st, env := call(t, app, "/api/v1/billing/plans", nil)
	if st != 200 {
		t.Fatalf("status %d %v", st, env)
	}
	plans, _ := data(env)["plans"].([]any)
	actions, _ := data(env)["ai_actions"].([]any)
	rails, _ := data(env)["rails"].([]any)
	if len(plans) != 3 || len(actions) != 6 || len(rails) != 1 || rails[0] != "vietqr" {
		t.Fatalf("plans=%d actions=%d rails=%v", len(plans), len(actions), rails)
	}
	plus := plans[1].(map[string]any)
	if plus["code"] != "plus" || plus["price_vnd"] != float64(130000) || plus["intro_price_vnd"] != float64(26000) {
		t.Errorf("plus = %v", plus)
	}
	if _, leaked := plus["stripe_price_id"]; leaked {
		t.Error("stripe_price_id must not leave the service")
	}
}

func TestPlans_StripeEnabled_ListsStripeRail(t *testing.T) {
	app, _ := newTestApp(t, []string{"vietqr", "stripe"})
	_, env := call(t, app, "/api/v1/billing/plans", nil)
	if rails, _ := data(env)["rails"].([]any); len(rails) != 2 {
		t.Fatalf("rails = %v", rails)
	}
}

func TestMe_NoIdentity_401(t *testing.T) {
	app, _ := newTestApp(t, nil)
	if st, _ := call(t, app, "/api/v1/billing/me", nil); st != 401 {
		t.Fatalf("status %d, want 401", st)
	}
}

func TestMe_NewAccount_FreeLimit3Wallet50(t *testing.T) {
	app, pool := newTestApp(t, nil)
	id := uuid.NewString()
	st, env := call(t, app, "/api/v1/billing/me", signed(id))
	if st != 200 {
		t.Fatalf("status %d %v", st, env)
	}
	d := data(env)
	wallet, _ := d["wallet"].(map[string]any)
	if d["plan"] != "free" || d["project_limit"] != float64(3) || d["subscription"] != nil || d["intro_available"] != true ||
		wallet["balance"] != float64(50) || wallet["held"] != float64(0) || wallet["period_granted"] != float64(50) {
		t.Fatalf("me = %v", d)
	}
	var n int
	_ = pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.accounts WHERE account_id=$1`, id).Scan(&n)
	if n != 1 {
		t.Error("account not created lazily")
	}
}

func TestCreditTransactions_NewAccount_OneGrant(t *testing.T) {
	app, _ := newTestApp(t, nil)
	id := uuid.NewString()
	call(t, app, "/api/v1/billing/me", signed(id))
	st, env := call(t, app, "/api/v1/billing/credits/transactions", signed(id))
	items, _ := data(env)["items"].([]any)
	if st != 200 || len(items) != 1 || items[0].(map[string]any)["kind"] != "grant" || data(env)["total"] != float64(1) ||
		data(env)["page"] != float64(1) || data(env)["size"] != float64(20) {
		t.Fatalf("status %d data %v", st, data(env))
	}
}

func TestCreditTransactions_BadQuery_400(t *testing.T) {
	app, _ := newTestApp(t, nil)
	for _, q := range []string{"page=abc", "page=0", "size=500", "from=15/11/2026", "to=2026-13-01", "order=up",
		"from=2026-11-15&to=2026-11-01"} {
		if st, _ := call(t, app, "/api/v1/billing/credits/transactions?"+q, signed(uuid.NewString())); st != 400 {
			t.Errorf("%s: status %d, want 400", q, st)
		}
	}
}

func TestCreditTransactions_DateRangeAndOrder_200(t *testing.T) {
	app, _ := newTestApp(t, nil)
	id := uuid.NewString()
	call(t, app, "/api/v1/billing/me", signed(id))
	today := time.Now().In(time.FixedZone("ICT", 7*3600)).Format("2006-01-02")
	st, env := call(t, app, "/api/v1/billing/credits/transactions?from="+today+"&to="+today+"&order=asc&size=10", signed(id))
	if items, _ := data(env)["items"].([]any); st != 200 || len(items) != 1 || data(env)["size"] != float64(10) {
		t.Fatalf("status %d data %v", st, data(env))
	}
	if st, env := call(t, app, "/api/v1/billing/credits/transactions?to=2020-01-01", signed(id)); st != 200 || data(env)["total"] != float64(0) {
		t.Fatalf("status %d data %v", st, data(env))
	}
}

func withKey(h map[string]string, key string) map[string]string {
	out := map[string]string{"Idempotency-Key": key}
	for k, v := range h {
		out[k] = v
	}
	return out
}

func errCode(env map[string]any) string {
	e, _ := env["error"].(map[string]any)
	c, _ := e["code"].(string)
	return c
}

func TestCheckout_NoIdempotencyKey_400(t *testing.T) {
	app, _ := newTestApp(t, nil)
	st, env := send(t, app, "POST", "/api/v1/billing/checkout", `{"plan":"plus","kind":"new","rail":"vietqr"}`, signed(uuid.NewString()))
	if st != 400 || errCode(env) != "VALIDATION_ERROR" {
		t.Fatalf("status %d %v", st, env)
	}
}

func TestCheckout_Plus_201WithQR(t *testing.T) {
	app, _ := newTestApp(t, nil)
	id := uuid.NewString()
	st, env := send(t, app, "POST", "/api/v1/billing/checkout", `{"plan":"plus","kind":"new","rail":"vietqr"}`, withKey(signed(id), uuid.NewString()))
	inv, _ := data(env)["invoice"].(map[string]any)
	qr, _ := data(env)["qr"].(map[string]any)
	if st != 201 || inv["amount_vnd"] != float64(26000) || qr["content"] != inv["payment_code"] || qr["image_url"] == "" {
		t.Fatalf("status %d %v", st, env)
	}
	st, env = call(t, app, "/api/v1/billing/invoices?size=7", signed(id))
	if items, _ := data(env)["items"].([]any); st != 200 || len(items) != 1 || data(env)["total"] != float64(1) || data(env)["size"] != float64(7) {
		t.Fatalf("list status %d %v", st, env)
	}
	if st, _ := call(t, app, "/api/v1/billing/invoices?order=up", signed(id)); st != 400 {
		t.Fatalf("bad order status %d, want 400", st)
	}
	// another account cannot read it
	if st, _ := call(t, app, "/api/v1/billing/invoices/"+inv["id"].(string), signed(uuid.NewString())); st != 404 {
		t.Fatalf("other account status %d, want 404", st)
	}
	// still payable: refresh is a conflict
	if st, env := send(t, app, "POST", "/api/v1/billing/invoices/"+inv["id"].(string)+"/refresh", "", signed(id)); st != 409 || errCode(env) != "INVOICE_NOT_EXPIRED" {
		t.Fatalf("refresh status %d %v", st, env)
	}
}

func TestCheckout_RenewalWithoutPlan_409(t *testing.T) {
	app, _ := newTestApp(t, nil)
	st, env := send(t, app, "POST", "/api/v1/billing/checkout", `{"plan":"plus","kind":"renewal","rail":"vietqr"}`, withKey(signed(uuid.NewString()), "k1"))
	if st != 409 || errCode(env) != "KIND_NOT_ALLOWED" {
		t.Fatalf("status %d %v", st, env)
	}
}

func TestInvoice_BadID_400(t *testing.T) {
	app, _ := newTestApp(t, nil)
	if st, _ := call(t, app, "/api/v1/billing/invoices/not-a-uuid", signed(uuid.NewString())); st != 400 {
		t.Fatalf("status %d, want 400", st)
	}
}

func signedRoles(account, roles string) map[string]string {
	s, ts := goauth.NewHeaderSigner(testSecret), time.Now()
	return map[string]string{goauth.HeaderUserID: account, goauth.HeaderUserRoles: roles,
		goauth.HeaderInternalTimestamp: strconv.FormatInt(ts.Unix(), 10),
		goauth.HeaderInternalSignature: s.Sign(account, "", roles, "", ts)}
}

func TestAdminMismatches_NonAdmin_403(t *testing.T) {
	app, _ := newTestApp(t, nil)
	acct := uuid.NewString()
	if st, env := call(t, app, "/api/v1/billing/admin/mismatches", signedRoles(acct, "USER")); st != 403 || errCode(env) != "FORBIDDEN" {
		t.Fatalf("status %d env %v", st, env)
	}
	if st, _ := send(t, app, "POST", "/api/v1/billing/admin/mismatches/1/resolve", `{"note":"x"}`, signed(acct)); st != 403 {
		t.Fatalf("resolve status %d", st)
	}
	if st, env := call(t, app, "/api/v1/billing/admin/mismatches", signedRoles(acct, "USER,ADMIN")); st != 200 {
		t.Fatalf("admin status %d env %v", st, env)
	}
}

func TestAdminResolve_UnknownID_404(t *testing.T) {
	app, _ := newTestApp(t, nil)
	if st, _ := send(t, app, "POST", "/api/v1/billing/admin/mismatches/999999999/resolve", `{"note":"x"}`,
		signedRoles(uuid.NewString(), "ADMIN")); st != 404 {
		t.Fatalf("status %d", st)
	}
}

func TestRenew_FreeAccount_409_MissingBody_400(t *testing.T) {
	app, _ := newTestApp(t, nil)
	h := signed(uuid.NewString())
	if st, env := send(t, app, "POST", "/api/v1/billing/subscription/renew", `{"renew":false}`, h); st != 409 || errCode(env) != "NO_LIVE_PLAN" {
		t.Fatalf("status %d env %v", st, env)
	}
	if st, _ := send(t, app, "POST", "/api/v1/billing/subscription/renew", `{}`, h); st != 400 {
		t.Fatalf("missing renew status %d", st)
	}
}

func TestHistory_NewAccount_EmptyAndBadQuery(t *testing.T) {
	app, _ := newTestApp(t, nil)
	h := signed(uuid.NewString())
	st, env := call(t, app, "/api/v1/billing/history?from=2026-11-01&to=2026-11-15&order=asc", h)
	if items, _ := data(env)["items"].([]any); st != 200 || len(items) != 0 || data(env)["total"] != float64(0) {
		t.Fatalf("status %d env %v", st, env)
	}
	for _, q := range []string{"page=abc", "to=2026-02-30", "from=2026-11-15&to=2026-11-01"} {
		if st, _ := call(t, app, "/api/v1/billing/history?"+q, h); st != 400 {
			t.Errorf("%s: status %d, want 400", q, st)
		}
	}
}
