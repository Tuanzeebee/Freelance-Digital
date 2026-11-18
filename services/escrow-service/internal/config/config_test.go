package config

import (
	"encoding/base64"
	"os"
	"testing"
	"time"
)

// ADR-011 D4: the wallet rail is a Fuji demo, so production refuses any other chain.
func TestLoad_PaymentChain_ProductionFujiOnly(t *testing.T) {
	t.Setenv("INTERNAL_HMAC_SECRET", "s")
	t.Setenv("SANDBOX_WEBHOOK_SECRET", "s")
	t.Setenv("ESCROW_DATA_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))

	t.Setenv("APP_ENV", "production")
	t.Setenv("PAYMENT_CHAIN_ID", "43114")
	if _, err := Load(); err == nil {
		t.Fatal("production accepted mainnet 43114")
	}
	t.Setenv("PAYMENT_CHAIN_ID", "43113")
	if _, err := Load(); err != nil {
		t.Fatalf("production rejected Fuji: %v", err)
	}

	t.Setenv("APP_ENV", "development")
	t.Setenv("PAYMENT_CHAIN_ID", "31337") // a local Anvil
	if _, err := Load(); err != nil {
		t.Fatalf("development rejected a local chain: %v", err)
	}
}

// prodEnv sets the minimum environment production needs to start.
func prodEnv(t *testing.T) {
	t.Helper()
	t.Setenv("APP_ENV", "production")
	t.Setenv("INTERNAL_HMAC_SECRET", "s")
	t.Setenv("ESCROW_DATA_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
}

func TestLoad_ProductionSePayWithPlaceholderAccount_Refused(t *testing.T) {
	prodEnv(t)
	t.Setenv("SEPAY_WEBHOOK_SECRET", "x")
	t.Setenv("VIETQR_ACCOUNT_NAME", "Cong Ty ABC")
	t.Setenv("VIETQR_ACCOUNT_NO", "0000000000")
	if _, err := Load(); err == nil {
		t.Fatal("production accepted the placeholder account number")
	}
	t.Setenv("VIETQR_ACCOUNT_NO", "123456789")
	if _, err := Load(); err != nil {
		t.Fatalf("production rejected a real account: %v", err)
	}
}

func TestLoad_ProductionSePayWithDefaultAccountName_Refused(t *testing.T) {
	prodEnv(t)
	t.Setenv("SEPAY_WEBHOOK_SECRET", "x")
	t.Setenv("VIETQR_ACCOUNT_NO", "123456789")
	t.Setenv("VIETQR_ACCOUNT_NAME", "FDASMART SANDBOX")
	if _, err := Load(); err == nil {
		t.Fatal("production accepted the default account name")
	}
}

func TestLoad_SePayWithEmptyAccount_Refused(t *testing.T) {
	// A SePay provider built with an empty account would match any payload's empty accountNumber.
	for _, env := range []string{"development", "production"} {
		prodEnv(t)
		t.Setenv("APP_ENV", env)
		t.Setenv("SEPAY_WEBHOOK_SECRET", "x")
		t.Setenv("VIETQR_ACCOUNT_NAME", "Cong Ty ABC")
		t.Setenv("VIETQR_ACCOUNT_NO", "") // unset must not fall back to the placeholder
		if _, err := Load(); err == nil {
			t.Fatalf("%s: SePay started with a blank account", env)
		}
	}
}

func TestLoad_ProductionWithoutSandboxSecret_Starts(t *testing.T) {
	prodEnv(t)
	t.Setenv("SANDBOX_WEBHOOK_SECRET", "")
	if _, err := Load(); err != nil {
		t.Fatalf("production needs no sandbox secret: %v", err)
	}
}

func TestConfig_SandboxWebhook_OnlyDevelopmentOrTest(t *testing.T) {
	for env, want := range map[string]bool{"development": true, "test": true,
		"staging": false, "production": false, "": false, "prod": false, "dev2": false} {
		c := &Config{AppEnv: env}
		if got := c.SandboxWebhook(); got != want {
			t.Errorf("SandboxWebhook APP_ENV=%q: %v, want %v", env, got, want)
		}
		// /dev/simulate-payment funds an order unsigned, so it shares the allow-list.
		if got := c.DevRoutes(); got != want {
			t.Errorf("DevRoutes APP_ENV=%q: %v, want %v", env, got, want)
		}
	}
}

// FI1: unset or empty APP_ENV must not enable the sandbox webhook (public default
// secret) or /dev/simulate-payment, and must not stop the service from starting.
func TestLoad_AppEnvUnset_SandboxAndDevRoutesOff(t *testing.T) {
	t.Setenv("ESCROW_DATA_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	for name, set := range map[string]func(){
		"empty": func() { t.Setenv("APP_ENV", "") },
		"unset": func() { t.Setenv("APP_ENV", "x"); os.Unsetenv("APP_ENV") },
	} {
		set()
		c, err := Load()
		if err != nil {
			t.Fatalf("%s: Load failed: %v", name, err)
		}
		if c.SandboxWebhook() || c.DevRoutes() {
			t.Errorf("%s APP_ENV: sandbox=%v dev=%v, want both off", name, c.SandboxWebhook(), c.DevRoutes())
		}
	}
	t.Setenv("APP_ENV", "development")
	if c, err := Load(); err != nil || !c.SandboxWebhook() || !c.DevRoutes() {
		t.Fatalf("explicit development must enable both: %v", err)
	}
}

// FI3: trailing whitespace on the account would make every credit "not our account".
func TestLoad_SePayAccountWithWhitespace_Trimmed(t *testing.T) {
	prodEnv(t)
	t.Setenv("SEPAY_WEBHOOK_SECRET", "x")
	t.Setenv("VIETQR_ACCOUNT_NAME", "Cong Ty ABC")
	t.Setenv("VIETQR_ACCOUNT_NO", "123456789 \t")
	c, err := Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if c.VietQRAccountNo != "123456789" {
		t.Errorf("account = %q, want trimmed", c.VietQRAccountNo)
	}
}

// ADR-038 D4 / O5: the sandbox escrow provider marks payouts paid without
// moving money, so production refuses to start with it.
func TestLoad_ProductionWithSandboxProvider_Refused(t *testing.T) {
	prodEnv(t)
	t.Setenv("ESCROW_PROVIDER", "sandbox")
	if _, err := Load(); err == nil {
		t.Fatal("production started with ESCROW_PROVIDER=sandbox")
	}
	for _, mode := range []string{"manual", "licensed"} {
		t.Setenv("ESCROW_PROVIDER", mode)
		if cfg, err := Load(); err != nil || cfg.EscrowProvider != mode {
			t.Fatalf("production with %s: %v", mode, err)
		}
	}
}

func TestLoad_StagingOrUnknownEnvWithSandboxProvider_Refused(t *testing.T) {
	t.Setenv("ESCROW_DATA_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	t.Setenv("ESCROW_PROVIDER", "sandbox")
	for _, env := range []string{"staging", "", "prod", "dev", "Development", "test2"} {
		t.Setenv("APP_ENV", env)
		if _, err := Load(); err == nil {
			t.Fatalf("APP_ENV=%q started with ESCROW_PROVIDER=sandbox", env)
		}
	}
	for _, env := range []string{"development", "test"} {
		t.Setenv("APP_ENV", env)
		if _, err := Load(); err != nil {
			t.Fatalf("APP_ENV=%q refused the sandbox provider: %v", env, err)
		}
	}
}

func TestLoad_EscrowProvider_DefaultManualUnknownRefused(t *testing.T) {
	t.Setenv("APP_ENV", "development")
	t.Setenv("ESCROW_PROVIDER", "")
	if cfg, err := Load(); err != nil || cfg.EscrowProvider != ProviderManual {
		t.Fatalf("default provider: %v %v", cfg, err)
	}
	for _, bad := range []string{"Sandbox", "sepay", "bank"} {
		t.Setenv("ESCROW_PROVIDER", bad)
		if _, err := Load(); err == nil {
			t.Fatalf("ESCROW_PROVIDER=%q accepted", bad)
		}
	}
}

// 01_DESIGN §4.4: a provider call that outlives its lease could be sent again
// by another worker, so the timeout must be shorter than the lease.
func TestLoad_ProviderTimeoutNotBelowLease_Refused(t *testing.T) {
	t.Setenv("APP_ENV", "development")
	for _, tc := range [][2]string{{"60s", "60s"}, {"90s", "60s"}, {"0s", "60s"}, {"x", "60s"}, {"30s", "-1s"}} {
		t.Setenv("PROVIDER_CALL_TIMEOUT", tc[0])
		t.Setenv("PROVIDER_LEASE", tc[1])
		if _, err := Load(); err == nil {
			t.Fatalf("timeout %s lease %s accepted", tc[0], tc[1])
		}
	}
	t.Setenv("PROVIDER_CALL_TIMEOUT", "")
	t.Setenv("PROVIDER_LEASE", "")
	cfg, err := Load()
	if err != nil || cfg.ProviderCallTimeout != 30*time.Second || cfg.ProviderLease != 60*time.Second ||
		cfg.ProviderMaxSends != 5 || cfg.ProviderMaxLookups != 10 {
		t.Fatalf("defaults: %+v %v", cfg, err)
	}
	for _, bad := range []string{"0", "101", "x"} {
		t.Setenv("PROVIDER_MAX_SENDS", bad)
		if _, err := Load(); err == nil {
			t.Fatalf("PROVIDER_MAX_SENDS=%s accepted", bad)
		}
	}
}

func sandboxEnv(t *testing.T, appEnv, chain, contract string) {
	t.Helper()
	t.Setenv("INTERNAL_HMAC_SECRET", "s")
	t.Setenv("SANDBOX_WEBHOOK_SECRET", "s")
	t.Setenv("ESCROW_DATA_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	t.Setenv("APP_ENV", appEnv)
	t.Setenv("CRYPTO_SANDBOX_ENABLED", "true")
	t.Setenv("ESCROW_CHAIN_ID", chain)
	t.Setenv("ESCROW_CONTRACT_ADDRESS", contract)
}

const testContract = "0x9999999999999999999999999999999999999999"

// ADR-054: the sandbox runs on testnets only.
func TestConfig_SandboxMainnetChain_Refused(t *testing.T) {
	for _, chain := range []string{"43114", "1"} {
		sandboxEnv(t, "staging", chain, testContract)
		if _, err := Load(); err == nil {
			t.Fatalf("accepted mainnet chain %s", chain)
		}
	}
}

func TestConfig_SandboxLocalChain_OnlyInDevelopment(t *testing.T) {
	sandboxEnv(t, "staging", "31337", testContract)
	if _, err := Load(); err == nil {
		t.Fatal("staging accepted the local chain")
	}
	sandboxEnv(t, "development", "31337", testContract)
	if _, err := Load(); err != nil {
		t.Fatalf("development refused the local chain: %v", err)
	}
}

func TestConfig_SandboxEnabledWithoutContract_Refused(t *testing.T) {
	sandboxEnv(t, "staging", "43113", "")
	if _, err := Load(); err == nil {
		t.Fatal("accepted a missing contract address")
	}
}

func TestConfig_SandboxTestnets_Accepted(t *testing.T) {
	for _, chain := range []string{"43113", "11155111"} {
		sandboxEnv(t, "staging", chain, testContract)
		cfg, err := Load()
		if err != nil || !cfg.SandboxEnabled || cfg.TopupQuotaDaily != 5 {
			t.Fatalf("chain %s: %+v %v", chain, cfg, err)
		}
	}
}

func TestConfig_SandboxOffByDefault(t *testing.T) {
	sandboxEnv(t, "staging", "43114", "")
	t.Setenv("CRYPTO_SANDBOX_ENABLED", "")
	cfg, err := Load()
	if err != nil || cfg.SandboxEnabled {
		t.Fatalf("%+v %v", cfg, err)
	}
}
