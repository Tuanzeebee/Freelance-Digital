package config

import "testing"

func TestLoad_StripeKeys_TestModeOnly(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	for _, c := range []struct {
		key, whsec string
		ok         bool
	}{
		{"", "", true},
		{"sk_test_abc", "whsec_x", true},
		{"sk_live_abc", "whsec_x", false}, // ADR-048: no real money on Stripe
		{"rk_live_abc", "whsec_x", false},
		{"sk_test_abc", "", false}, // webhooks could not be verified
	} {
		t.Setenv("STRIPE_SECRET_KEY", c.key)
		t.Setenv("STRIPE_WEBHOOK_SECRET", c.whsec)
		cfg, err := Load()
		if (err == nil) != c.ok {
			t.Fatalf("key %q whsec %q: err=%v", c.key, c.whsec, err)
		}
		if c.ok && c.key != "" && len(cfg.Rails()) != 2 {
			t.Fatalf("rails = %v", cfg.Rails())
		}
	}
}
