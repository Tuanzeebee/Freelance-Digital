// Package config loads billing-service settings from the environment.
package config

import (
	"fmt"
	"os"
	"strings"
	"time"
)

// Config is billing-service's runtime configuration.
type Config struct {
	AppEnv              string
	Port                string
	DatabaseURL         string
	RabbitURL           string
	InternalHMACSecret  string
	MCPConfirmSecret    string        // MCP_CONFIRM_SECRET: mcp-server's elicitation signature (ADR-060); never logged
	ReceiptSigningKey   string        // GEN_RECEIPT_SIGNING_KEY: Ed25519 PKCS#8 (PEM or base64 DER); empty = no receipts; never logged
	SweepInterval       time.Duration // lifecycle sweep (Part B)
	StripeSecretKey     string        // empty = Stripe rail off (ADR-048 R1); test mode only; never logged
	StripeWebhookSecret string        // whsec_…, required with StripeSecretKey
	// Where Stripe Checkout sends the buyer back.
	StripeSuccessURL, StripeCancelURL string
	// VietQR receiving account: must be escrow-service's account, which owns the bank webhook.
	VietQRBankBIN, VietQRAccountNo, VietQRAccountName string
	// ElicitationHosts (MCP_ELICITATION_HOSTS, comma-separated, default claude.ai): CIMD client hosts
	// whose in-app Credit confirmation counts. Every other MCP client confirms on Prova Web.
	ElicitationHosts []string
}

func hostList(raw string) []string {
	out := []string{}
	for _, h := range strings.Split(raw, ",") {
		if h = strings.ToLower(strings.TrimSpace(h)); h != "" {
			out = append(out, h)
		}
	}
	return out
}

// Rails lists the payment rails this deployment accepts: VietQR always, Stripe only with a key.
func (c *Config) Rails() []string {
	if c.StripeSecretKey != "" {
		return []string{"vietqr", "stripe"}
	}
	return []string{"vietqr"}
}

// Load reads the environment and refuses unsafe production defaults.
func Load() (*Config, error) {
	cfg := &Config{
		AppEnv:              getEnv("APP_ENV", "development"),
		Port:                getEnv("PORT", "8089"),
		DatabaseURL:         os.Getenv("DATABASE_URL"),
		RabbitURL:           getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		InternalHMACSecret:  getEnv("INTERNAL_HMAC_SECRET", "dev-internal-secret"),
		MCPConfirmSecret:    getEnv("MCP_CONFIRM_SECRET", "dev-mcp-confirm-secret"),
		ReceiptSigningKey:   os.Getenv("GEN_RECEIPT_SIGNING_KEY"),
		StripeSecretKey:     strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY")),
		StripeWebhookSecret: strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET")),
		StripeSuccessURL:    getEnv("STRIPE_SUCCESS_URL", "http://localhost:3000/?v=dashboard&tab=billing&stripe=success"),
		StripeCancelURL:     getEnv("STRIPE_CANCEL_URL", "http://localhost:3000/?v=dashboard&tab=billing&stripe=cancel"),
		VietQRBankBIN:       getEnv("VIETQR_BANK_BIN", "970422"),
		VietQRAccountNo:     strings.TrimSpace(getEnv("VIETQR_ACCOUNT_NO", "0000000000")),
		VietQRAccountName:   getEnv("VIETQR_ACCOUNT_NAME", "FDASMART SANDBOX"),
		ElicitationHosts:    hostList(getEnv("MCP_ELICITATION_HOSTS", "claude.ai")),
	}
	var err error
	if cfg.SweepInterval, err = duration("BILLING_SWEEP_INTERVAL", "1m"); err != nil {
		return nil, err
	}
	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("config.Load: DATABASE_URL is required")
	}
	if cfg.StripeSecretKey != "" {
		// ADR-048 §1/R1: the Stripe rail is test mode only until a new ADR allows real money.
		if !strings.HasPrefix(cfg.StripeSecretKey, "sk_test_") && !strings.HasPrefix(cfg.StripeSecretKey, "rk_test_") {
			return nil, fmt.Errorf("config.Load: STRIPE_SECRET_KEY must be a test-mode key")
		}
		if cfg.StripeWebhookSecret == "" {
			return nil, fmt.Errorf("config.Load: STRIPE_WEBHOOK_SECRET is required with STRIPE_SECRET_KEY")
		}
	}
	if cfg.AppEnv == "production" {
		if cfg.InternalHMACSecret == "dev-internal-secret" {
			return nil, fmt.Errorf("config.Load: INTERNAL_HMAC_SECRET must be set in production")
		}
		if cfg.MCPConfirmSecret == "dev-mcp-confirm-secret" || len(cfg.MCPConfirmSecret) < 32 {
			return nil, fmt.Errorf("config.Load: MCP_CONFIRM_SECRET must be set (32+ chars) in production")
		}
		if cfg.ReceiptSigningKey == "" {
			return nil, fmt.Errorf("config.Load: GEN_RECEIPT_SIGNING_KEY must be set in production")
		}
		if cfg.VietQRAccountNo == "0000000000" || cfg.VietQRAccountName == "FDASMART SANDBOX" {
			return nil, fmt.Errorf("config.Load: VIETQR_ACCOUNT_NO and VIETQR_ACCOUNT_NAME must be the real receiving account in production")
		}
		if strings.Contains(cfg.RabbitURL, "guest:guest@") {
			return nil, fmt.Errorf("config.Load: RABBITMQ_URL must not use the default guest login in production")
		}
	}
	return cfg, nil
}

func duration(key, fallback string) (time.Duration, error) {
	d, err := time.ParseDuration(getEnv(key, fallback))
	if err != nil || d <= 0 {
		return 0, fmt.Errorf("config.Load: %s must be a positive duration", key)
	}
	return d, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
