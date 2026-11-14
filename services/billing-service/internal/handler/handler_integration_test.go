package handler

import (
	"context"
	"encoding/json"
	"io"
	"net/http/httptest"
	"os"
	"strconv"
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
	req := httptest.NewRequest("GET", path, nil)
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
	st, env := call(t, app, "/billing/plans", nil)
	if st != 200 {
		t.Fatalf("status %d %v", st, env)
	}
	plans, _ := data(env)["plans"].([]any)
	actions, _ := data(env)["ai_actions"].([]any)
	rails, _ := data(env)["rails"].([]any)
	if len(plans) != 3 || len(actions) != 2 || len(rails) != 1 || rails[0] != "vietqr" {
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
	_, env := call(t, app, "/billing/plans", nil)
	if rails, _ := data(env)["rails"].([]any); len(rails) != 2 {
		t.Fatalf("rails = %v", rails)
	}
}

func TestMe_NoIdentity_401(t *testing.T) {
	app, _ := newTestApp(t, nil)
	if st, _ := call(t, app, "/billing/me", nil); st != 401 {
		t.Fatalf("status %d, want 401", st)
	}
}

func TestMe_NewAccount_FreeLimit3Wallet50(t *testing.T) {
	app, pool := newTestApp(t, nil)
	id := uuid.NewString()
	st, env := call(t, app, "/billing/me", signed(id))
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
	call(t, app, "/billing/me", signed(id))
	st, env := call(t, app, "/billing/credits/transactions", signed(id))
	items, _ := data(env)["items"].([]any)
	if st != 200 || len(items) != 1 || items[0].(map[string]any)["kind"] != "grant" || data(env)["next_cursor"] != nil {
		t.Fatalf("status %d data %v", st, data(env))
	}
}

func TestCreditTransactions_BadCursor_400(t *testing.T) {
	app, _ := newTestApp(t, nil)
	if st, _ := call(t, app, "/billing/credits/transactions?cursor=abc", signed(uuid.NewString())); st != 400 {
		t.Fatalf("status %d, want 400", st)
	}
}
