package config

import "testing"

func TestLoad_DecisionSignatureFlag(t *testing.T) {
	t.Setenv("APP_ENV", "test")
	for v, want := range map[string]bool{"": false, "off": false, "required": true} {
		t.Setenv("DISPUTE_DECISION_SIGNATURE", v)
		cfg, err := Load()
		if err != nil || cfg.RequireDecisionSignature != want {
			t.Errorf("%q: %v %v", v, cfg, err)
		}
	}
	t.Setenv("DISPUTE_DECISION_SIGNATURE", "yes")
	if _, err := Load(); err == nil {
		t.Error("an unknown value must refuse to start")
	}
}

// The demo clock needs an explicit development/test APP_ENV: unset falls back
// to "development" for other settings, but must never follow a demo clock.
func TestLoad_DevClock_OnlyExplicitDevOrTest(t *testing.T) {
	for v, want := range map[string]bool{"": false, "development": true, "test": true, "staging": false} {
		t.Setenv("APP_ENV", v)
		cfg, err := Load()
		if err != nil || cfg.DevClock != want {
			t.Errorf("APP_ENV=%q: %v %v", v, cfg.DevClock, err)
		}
	}
}

func TestLoad_EIP712ChainID_DefaultFujiOrConfigured(t *testing.T) {
	for v, want := range map[string]int64{"": 43113, "43114": 43114} {
		t.Setenv("EIP712_CHAIN_ID", v)
		cfg, err := Load()
		if err != nil || cfg.EIP712ChainID != want {
			t.Errorf("%q: %v %v", v, cfg, err)
		}
	}
	for _, v := range []string{"0", "-1", "fuji"} {
		t.Setenv("EIP712_CHAIN_ID", v)
		if _, err := Load(); err == nil {
			t.Errorf("EIP712_CHAIN_ID=%q must refuse to start", v)
		}
	}
}

// The domain salt comes from APP_ENV, so required signatures need it set.
func TestLoad_SignatureRequired_EmptyAppEnv_Refused(t *testing.T) {
	t.Setenv("DISPUTE_DECISION_SIGNATURE", "required")
	t.Setenv("APP_ENV", "")
	if _, err := Load(); err == nil {
		t.Fatal("required signatures with an empty APP_ENV must refuse to start")
	}
	t.Setenv("APP_ENV", "staging")
	if cfg, err := Load(); err != nil || !cfg.RequireDecisionSignature {
		t.Fatalf("staging: %v %v", cfg, err)
	}
	t.Setenv("DISPUTE_DECISION_SIGNATURE", "off")
	t.Setenv("APP_ENV", "")
	if _, err := Load(); err != nil {
		t.Fatalf("off with an empty APP_ENV still starts: %v", err)
	}
}
