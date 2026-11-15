package handler

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/provider/stripetest"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

func newStripeApp(t *testing.T) (*fiber.App, *pgxpool.Pool) {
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
	f := stripetest.New(t)
	h := New(usecase.NewAccountUsecase(store, time.Now), []string{"vietqr", "stripe"})
	h.Subs = usecase.NewSubscriptionUsecase(store, time.Now, usecase.QRConfig{BankBIN: "970422", AccountNo: "0000000000",
		AccountName: "FDASMART SANDBOX"})
	h.Subs.Stripe = provider.NewStripe(provider.StripeConfig{SecretKey: "sk_test_x", WebhookSecret: stripetest.WebhookSecret,
		SuccessURL: "https://ok", CancelURL: "https://cancel", BackendURL: f.URL})
	app := fiber.New()
	h.Register(app, goauth.InternalAuth(testSecret))
	return app, pool
}

func postEvent(t *testing.T, app *fiber.App, body []byte, sig string) (int, map[string]any) {
	t.Helper()
	return send(t, app, "POST", "/api/v1/billing/webhook/stripe", string(body), map[string]string{"Stripe-Signature": sig})
}

// stripeCheckout opens a Stripe Plus invoice over HTTP and returns its id and checkout URL.
func stripeCheckout(t *testing.T, app *fiber.App, acct string) (string, string) {
	t.Helper()
	st, env := send(t, app, "POST", "/api/v1/billing/checkout", `{"plan":"plus","kind":"new","rail":"stripe"}`,
		withKey(signed(acct), uuid.NewString()))
	if st != 201 {
		t.Fatalf("checkout %d %v", st, env)
	}
	inv, _ := data(env)["invoice"].(map[string]any)
	url, _ := data(env)["checkout_url"].(string)
	return inv["id"].(string), url
}

func planOf(t *testing.T, app *fiber.App, acct string) string {
	t.Helper()
	_, env := call(t, app, "/api/v1/billing/me", signed(acct))
	p, _ := data(env)["plan"].(string)
	return p
}

func TestStripeWebhook_BadSignature_400(t *testing.T) {
	app, _ := newStripeApp(t)
	body, _ := stripetest.Event("evt_bad", "checkout.session.completed", map[string]any{"id": "cs"}, time.Now())
	if st, env := postEvent(t, app, body, "t=1,v1=deadbeef"); st != 400 || errCode(env) != "INVALID_SIGNATURE" {
		t.Fatalf("status %d env %v", st, env)
	}
}

func TestStripeWebhook_OldTimestamp_400(t *testing.T) {
	app, _ := newStripeApp(t)
	body, sig := stripetest.SignedAt("evt_old", "customer.created", map[string]any{"id": "cus"}, time.Now(),
		time.Now().Add(-6*time.Minute))
	if st, _ := postEvent(t, app, body, sig); st != 400 {
		t.Fatalf("status %d", st)
	}
}

func TestStripeWebhook_SessionCompleted_ActivatesPlus(t *testing.T) {
	app, _ := newStripeApp(t)
	acct := uuid.NewString()
	inv, url := stripeCheckout(t, app, acct)
	if url == "" {
		t.Fatal("no checkout_url")
	}
	body, sig := stripetest.Event("evt_"+uuid.NewString()[:10], "checkout.session.completed",
		stripetest.SessionCompleted(inv, "sub_"+uuid.NewString()[:8], 26000), time.Now())
	if st, env := postEvent(t, app, body, sig); st != 200 {
		t.Fatalf("status %d env %v", st, env)
	}
	if p := planOf(t, app, acct); p != "plus" {
		t.Fatalf("plan = %s", p)
	}
}

func TestStripeWebhook_SameEventTwice_Once(t *testing.T) {
	app, pool := newStripeApp(t)
	acct := uuid.NewString()
	inv, _ := stripeCheckout(t, app, acct)
	body, sig := stripetest.Event("evt_"+uuid.NewString()[:10], "checkout.session.completed",
		stripetest.SessionCompleted(inv, "sub_"+uuid.NewString()[:8], 26000), time.Now())
	for i := 0; i < 2; i++ {
		if st, _ := postEvent(t, app, body, sig); st != 200 {
			t.Fatalf("delivery %d status %d", i, st)
		}
	}
	var n int
	_ = pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.subscription_transactions
		WHERE account_id=$1 AND kind IN ('activated','payment_mismatch')`, acct).Scan(&n)
	if n != 1 {
		t.Fatalf("activated+mismatch rows = %d, want 1", n)
	}
}

func TestStripeWebhook_PaymentFailed_StaysActive(t *testing.T) {
	app, _ := newStripeApp(t)
	acct := uuid.NewString()
	inv, _ := stripeCheckout(t, app, acct)
	sub := "sub_" + uuid.NewString()[:8]
	body, sig := stripetest.Event("evt_"+uuid.NewString()[:10], "checkout.session.completed",
		stripetest.SessionCompleted(inv, sub, 26000), time.Now())
	postEvent(t, app, body, sig)
	body, sig = stripetest.Event("evt_"+uuid.NewString()[:10], "invoice.payment_failed",
		stripetest.Invoice("in_"+sub, sub, "subscription_cycle", 0), time.Now())
	if st, _ := postEvent(t, app, body, sig); st != 200 {
		t.Fatalf("status %d", st)
	}
	if p := planOf(t, app, acct); p != "plus" {
		t.Fatalf("plan = %s", p)
	}
}

func TestStripeWebhook_UnknownType_200(t *testing.T) {
	app, _ := newStripeApp(t)
	body, sig := stripetest.Event("evt_unknown", "customer.created", map[string]any{"id": "cus_1"}, time.Now())
	if st, _ := postEvent(t, app, body, sig); st != 200 {
		t.Fatalf("status %d", st)
	}
}

func TestStripeWebhook_RailOff_404(t *testing.T) {
	app, _ := newTestApp(t, nil)
	body, sig := stripetest.Event("evt_off", "customer.created", map[string]any{"id": "cus_1"}, time.Now())
	if st, _ := postEvent(t, app, body, sig); st != 404 {
		t.Fatalf("status %d", st)
	}
}

func TestPlans_NoStripeKey_RailsOnlyVietQR(t *testing.T) {
	app, _ := newTestApp(t, []string{"vietqr"})
	_, env := call(t, app, "/api/v1/billing/plans", nil)
	if rails, _ := data(env)["rails"].([]any); len(rails) != 1 || rails[0] != "vietqr" {
		t.Fatalf("rails = %v", data(env)["rails"])
	}
}
