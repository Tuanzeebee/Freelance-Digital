package config

import (
	"encoding/base64"
	"testing"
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
