package config

import "testing"

const testKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"

func clearSandbox(t *testing.T) {
	t.Helper()
	for _, k := range []string{"CRYPTO_SANDBOX_ENABLED", "ESCROW_CONTRACT_ADDRESS", "QUOTE_SIGNER_PRIVATE_KEY",
		"RELAYER_PRIVATE_KEY", "FAUCET_PRIVATE_KEY", "APP_ENV", "X402_ENABLED", "X402_PAY_TO", "X402_USDC", "X402_PRICE_ATOMIC"} {
		t.Setenv(k, "")
	}
}

func TestConfig_KeysWithSwitchOff_Refused(t *testing.T) {
	for _, k := range []string{"QUOTE_SIGNER_PRIVATE_KEY", "RELAYER_PRIVATE_KEY", "FAUCET_PRIVATE_KEY"} {
		clearSandbox(t)
		t.Setenv(k, testKey)
		if _, err := Load(); err == nil {
			t.Fatalf("%s accepted with the sandbox off", k)
		}
	}
}

func TestConfig_SandboxOff_Default(t *testing.T) {
	clearSandbox(t)
	cfg, err := Load()
	if err != nil || cfg.SandboxEnabled {
		t.Fatalf("%+v %v", cfg, err)
	}
}

func TestConfig_SandboxOn_RequiresContractAndKeys(t *testing.T) {
	clearSandbox(t)
	t.Setenv("CRYPTO_SANDBOX_ENABLED", "true")
	if _, err := Load(); err == nil {
		t.Fatal("accepted without a contract")
	}
	t.Setenv("ESCROW_CONTRACT_ADDRESS", "0x9999999999999999999999999999999999999999")
	if _, err := Load(); err == nil {
		t.Fatal("accepted without keys")
	}
	t.Setenv("QUOTE_SIGNER_PRIVATE_KEY", testKey)
	t.Setenv("RELAYER_PRIVATE_KEY", testKey)
	cfg, err := Load()
	if err != nil || cfg.FaucetMaxSend.Sign() <= 0 || cfg.FaucetFloor.Sign() <= 0 {
		t.Fatalf("%+v %v", cfg, err)
	}
}

func TestConfig_AllowedSandboxChain_TestnetsOnly(t *testing.T) {
	staging, dev := &Config{AppEnv: "staging"}, &Config{AppEnv: "development"}
	for id, want := range map[int64]bool{43113: true, 11155111: true, 31337: false, 43114: false, 1: false} {
		if got := staging.AllowedSandboxChain(id); got != want {
			t.Fatalf("staging chain %d: %v", id, got)
		}
	}
	if !dev.AllowedSandboxChain(31337) || dev.AllowedSandboxChain(43114) {
		t.Fatal("development rules")
	}
}

func TestConfig_X402On_RequiresSandboxAndPayTo(t *testing.T) {
	clearSandbox(t)
	t.Setenv("X402_ENABLED", "true")
	if _, err := Load(); err == nil {
		t.Fatal("x402 accepted without the sandbox relayer")
	}
	t.Setenv("CRYPTO_SANDBOX_ENABLED", "true")
	t.Setenv("ESCROW_CONTRACT_ADDRESS", "0x9999999999999999999999999999999999999999")
	t.Setenv("QUOTE_SIGNER_PRIVATE_KEY", testKey)
	t.Setenv("RELAYER_PRIVATE_KEY", testKey)
	if _, err := Load(); err == nil {
		t.Fatal("x402 accepted without X402_PAY_TO")
	}
	t.Setenv("X402_PAY_TO", "0x8888888888888888888888888888888888888888")
	cfg, err := Load()
	if err != nil || !cfg.X402Enabled || cfg.X402Price.Int64() != 10000 ||
		cfg.X402USDC.Hex() != "0x5425890298aed601595a70AB815c96711a31Bc65" {
		t.Fatalf("%+v %v", cfg, err)
	}
	t.Setenv("X402_PRICE_ATOMIC", "0")
	if _, err := Load(); err == nil {
		t.Fatal("zero price accepted")
	}
}
