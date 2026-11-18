package config

import (
	"encoding/base64"
	"fmt"
	"log"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var addressRe = regexp.MustCompile(`^0x[0-9a-fA-F]{40}$`)

const (
	fujiChainID    = 43113
	sepoliaChainID = 11155111
	localChainID   = 31337
)

// Config holds runtime configuration for escrow-service and escrow-worker.
type Config struct {
	Port        string
	DatabaseURL string
	RabbitURL   string
	RedisURL    string

	// InternalHMACSecret verifies the gateway-signed X-User-* identity
	// headers (packages/go-auth). Must match the gateway's value.
	InternalHMACSecret string
	AppEnv             string

	// Money policy (ADR-004 P11) — research parameters, never hardcoded.
	FeeBps     int64 // platform fee, basis points of the order amount
	ReserveBps int64 // reserve fund, basis points of the platform fee
	// RiskHoldbackBps: holdback on orders from a seller with an enforced
	// violation (ADR-006 Phase 6, M05 D5b).
	RiskHoldbackBps int64
	// PostReleaseClaimDays: how long after COMPLETED a buyer may still claim
	// against the holdback (ADR-053, DECISION-Q7).
	PostReleaseClaimDays int
	QRTTL                time.Duration
	WalletTTL            time.Duration

	// FIAT_QR: the platform's receiving account, rendered as a VietQR Quick
	// Link image. SandboxSecret signs sandbox webhooks (and /dev/simulate-payment).
	VietQRBankBIN     string
	VietQRAccountNo   string
	VietQRAccountName string
	SandboxSecret     string

	// SePaySecret verifies SePay bank-transfer webhooks (HMAC). Empty disables the
	// route. Test mode only until a new ADR allows real money.
	SePaySecret string

	// ONCHAIN_WALLET (demo only, ADR-011): public treasury address on Fuji.
	// Empty disables the rail; keep it empty wherever real users pay.
	ChainID  int64
	Treasury string

	// Testnet wallet sandbox (ADR-054), off by default. Holds no key.
	SandboxEnabled  bool
	SandboxChainID  int64
	EscrowContract  string
	TopupQuotaDaily int
	TopupPublicURL  string

	// DataKey seals payer bank data (AES-256-GCM, needed for refunds).
	DataKey []byte

	// Anchoring (spec §8): how often event hashes are batched, when an
	// unanchored batch is requested again, and the explorer proofs link to.
	AnchorInterval   time.Duration
	AnchorRetryAfter time.Duration
	ExplorerURL      string

	// WorkerMetricsPort serves escrow-worker's /metrics (ops gauges).
	WorkerMetricsPort string

	// EscrowProvider executes payouts and refunds (ADR-038 D4): manual (default,
	// admin transfers by hand and marks them executed), sandbox (development/test
	// only, moves no money) or licensed (stub until a licensed custodian).
	EscrowProvider string
	// Executor (01_DESIGN §4.4): one provider call must end before its lease,
	// so a command is never sent twice by two workers.
	ProviderCallTimeout time.Duration
	ProviderLease       time.Duration
	ProviderMaxSends    int
	ProviderMaxLookups  int
}

// Escrow provider modes (ADR-038 D4).
const (
	ProviderManual   = "manual"
	ProviderSandbox  = "sandbox"
	ProviderLicensed = "licensed"
)

// DevRoutes reports whether /dev/* endpoints (simulate payment) are served:
// same allow-list as the sandbox webhook, because /dev/simulate-payment funds
// an order without a provider-signed webhook.
func (c *Config) DevRoutes() bool { return c.SandboxWebhook() }

// SandboxWebhook reports whether the sandbox webhook is served: only in
// development and test, so a leaked sandbox secret can never fund an order
// anywhere else.
func (c *Config) SandboxWebhook() bool { return c.AppEnv == "development" || c.AppEnv == "test" }

// Load reads configuration from the environment. Production refuses dev
// defaults for secrets (fail closed).
func Load() (*Config, error) {
	// AppEnv is the raw APP_ENV on purpose: unset/empty must NOT mean development,
	// or the sandbox webhook (public default secret) and /dev routes would be on by default.
	cfg := &Config{
		Port:               getEnv("PORT", "8086"),
		DatabaseURL:        getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		RabbitURL:          getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		RedisURL:           getEnv("REDIS_URL", "redis://redis:6379/2"),
		InternalHMACSecret: getEnv("INTERNAL_HMAC_SECRET", "dev-internal-secret"),
		AppEnv:             os.Getenv("APP_ENV"),
		VietQRBankBIN:      getEnv("VIETQR_BANK_BIN", "970422"),
		VietQRAccountNo:    strings.TrimSpace(getEnv("VIETQR_ACCOUNT_NO", "0000000000")),
		VietQRAccountName:  getEnv("VIETQR_ACCOUNT_NAME", "FDASMART SANDBOX"),
		SandboxSecret:      getEnv("SANDBOX_WEBHOOK_SECRET", "dev-sandbox-webhook-secret"),
		SePaySecret:        os.Getenv("SEPAY_WEBHOOK_SECRET"),
		Treasury:           os.Getenv("PAYMENT_TREASURY_ADDRESS"),
		ExplorerURL:        getEnv("EXPLORER_URL", "https://testnet.snowtrace.io"),
		WorkerMetricsPort:  getEnv("WORKER_METRICS_PORT", "9090"),
		EscrowProvider:     getEnv("ESCROW_PROVIDER", ProviderManual),
	}
	var err error
	if cfg.FeeBps, err = bps("PLATFORM_FEE_BPS", 800); err != nil {
		return nil, err
	}
	if cfg.ReserveBps, err = bps("RESERVE_BPS", 100); err != nil {
		return nil, err
	}
	if cfg.RiskHoldbackBps, err = bps("RISK_HOLDBACK_BPS", 3000); err != nil {
		return nil, err
	}
	if cfg.PostReleaseClaimDays, err = strconv.Atoi(getEnv("POST_RELEASE_CLAIM_DAYS", "14")); err != nil || cfg.PostReleaseClaimDays <= 0 {
		return nil, fmt.Errorf("config.Load: POST_RELEASE_CLAIM_DAYS must be a positive integer")
	}
	if cfg.FeeBps+cfg.RiskHoldbackBps > 10000 {
		return nil, fmt.Errorf("config: PLATFORM_FEE_BPS + RISK_HOLDBACK_BPS must not exceed 10000")
	}
	if cfg.ChainID, err = strconv.ParseInt(getEnv("PAYMENT_CHAIN_ID", "43113"), 10, 64); err != nil {
		return nil, fmt.Errorf("config.Load: PAYMENT_CHAIN_ID: %w", err)
	}
	if cfg.QRTTL, err = time.ParseDuration(getEnv("QR_TTL", "15m")); err != nil {
		return nil, fmt.Errorf("config.Load: QR_TTL: %w", err)
	}
	if cfg.WalletTTL, err = time.ParseDuration(getEnv("WALLET_TTL", "30m")); err != nil {
		return nil, fmt.Errorf("config.Load: WALLET_TTL: %w", err)
	}
	if cfg.AnchorInterval, err = time.ParseDuration(getEnv("ANCHOR_INTERVAL", "10m")); err != nil || cfg.AnchorInterval <= 0 {
		return nil, fmt.Errorf("config.Load: ANCHOR_INTERVAL must be a positive duration")
	}
	if cfg.AnchorRetryAfter, err = time.ParseDuration(getEnv("ANCHOR_RETRY_AFTER", "15m")); err != nil || cfg.AnchorRetryAfter <= 0 {
		return nil, fmt.Errorf("config.Load: ANCHOR_RETRY_AFTER must be a positive duration")
	}
	if cfg.Treasury != "" && !addressRe.MatchString(cfg.Treasury) {
		return nil, fmt.Errorf("config.Load: PAYMENT_TREASURY_ADDRESS is not an address")
	}
	switch cfg.EscrowProvider {
	case ProviderManual, ProviderLicensed:
	case ProviderSandbox:
		// The sandbox marks payouts paid without moving money: refuse to start
		// anywhere it could be mistaken for real settlement (fail closed, O5).
		if !cfg.SandboxWebhook() {
			return nil, fmt.Errorf("config.Load: ESCROW_PROVIDER=sandbox is only allowed with APP_ENV development or test, got %q", cfg.AppEnv)
		}
	default:
		return nil, fmt.Errorf("config.Load: ESCROW_PROVIDER must be manual, sandbox or licensed")
	}
	if cfg.ProviderCallTimeout, err = time.ParseDuration(getEnv("PROVIDER_CALL_TIMEOUT", "30s")); err != nil || cfg.ProviderCallTimeout <= 0 {
		return nil, fmt.Errorf("config.Load: PROVIDER_CALL_TIMEOUT must be a positive duration")
	}
	if cfg.ProviderLease, err = time.ParseDuration(getEnv("PROVIDER_LEASE", "60s")); err != nil || cfg.ProviderLease <= 0 {
		return nil, fmt.Errorf("config.Load: PROVIDER_LEASE must be a positive duration")
	}
	if cfg.ProviderCallTimeout >= cfg.ProviderLease {
		return nil, fmt.Errorf("config.Load: PROVIDER_CALL_TIMEOUT must be shorter than PROVIDER_LEASE")
	}
	if cfg.ProviderMaxSends, err = count("PROVIDER_MAX_SENDS", 5); err != nil {
		return nil, err
	}
	if cfg.ProviderMaxLookups, err = count("PROVIDER_MAX_LOOKUPS", 10); err != nil {
		return nil, err
	}
	prod := cfg.AppEnv == "production"
	if prod && cfg.InternalHMACSecret == "dev-internal-secret" {
		return nil, fmt.Errorf("config.Load: INTERNAL_HMAC_SECRET must be set in production")
	}
	if cfg.SePaySecret != "" {
		// getEnv would turn an unset account into the placeholder; SePay must be told which account it guards.
		if strings.TrimSpace(os.Getenv("VIETQR_ACCOUNT_NO")) == "" {
			return nil, fmt.Errorf("config.Load: VIETQR_ACCOUNT_NO must be set when SEPAY_WEBHOOK_SECRET is set")
		}
		if prod && (cfg.VietQRAccountNo == "0000000000" || cfg.VietQRAccountName == "FDASMART SANDBOX") {
			return nil, fmt.Errorf("config.Load: VIETQR_ACCOUNT_NO and VIETQR_ACCOUNT_NAME must be the real receiving account in production")
		}
	}
	// ADR-011 D4/D5: the wallet rail is a demo; mainnet needs a new ADR, not an env change.
	if prod && cfg.ChainID != fujiChainID {
		return nil, fmt.Errorf("config.Load: PAYMENT_CHAIN_ID must be %d (Fuji) in production, see ADR-011", fujiChainID)
	}
	if err := cfg.loadSandbox(); err != nil {
		return nil, err
	}
	if cfg.DataKey, err = loadDataKey(prod); err != nil {
		return nil, err
	}
	return cfg, nil
}

// loadSandbox reads the testnet wallet module (ADR-054): testnets only, and a
// local chain only where the dev routes are on.
func (c *Config) loadSandbox() error {
	c.SandboxEnabled = os.Getenv("CRYPTO_SANDBOX_ENABLED") == "true"
	if !c.SandboxEnabled {
		return nil
	}
	var err error
	if c.SandboxChainID, err = strconv.ParseInt(getEnv("ESCROW_CHAIN_ID", "43113"), 10, 64); err != nil {
		return fmt.Errorf("config.Load: ESCROW_CHAIN_ID: %w", err)
	}
	switch c.SandboxChainID {
	case fujiChainID, sepoliaChainID:
	case localChainID:
		if !c.SandboxWebhook() {
			return fmt.Errorf("config.Load: ESCROW_CHAIN_ID %d is only allowed with APP_ENV development or test", localChainID)
		}
	default:
		return fmt.Errorf("config.Load: ESCROW_CHAIN_ID must be a testnet (ADR-054), got %d", c.SandboxChainID)
	}
	c.EscrowContract = os.Getenv("ESCROW_CONTRACT_ADDRESS")
	if !addressRe.MatchString(c.EscrowContract) {
		return fmt.Errorf("config.Load: ESCROW_CONTRACT_ADDRESS must be set when CRYPTO_SANDBOX_ENABLED=true")
	}
	if c.TopupQuotaDaily, err = count("TOPUP_QUOTA_PER_DAY", 5); err != nil {
		return err
	}
	c.TopupPublicURL = strings.TrimRight(getEnv("TOPUP_PUBLIC_URL", "http://localhost:3000"), "/")
	return nil
}

// devDataKey is public: payer data sealed with it is NOT protected.
var devDataKey = []byte("prova-dev-escrow-key-not-for-prod")[:32]

func loadDataKey(prod bool) ([]byte, error) {
	v := os.Getenv("ESCROW_DATA_KEY")
	if v == "" {
		if prod {
			return nil, fmt.Errorf("config.Load: ESCROW_DATA_KEY must be set in production")
		}
		log.Println("WARNING: ESCROW_DATA_KEY not set — using the public development key")
		return devDataKey, nil
	}
	key, err := base64.StdEncoding.DecodeString(v)
	if err != nil || len(key) != 32 {
		return nil, fmt.Errorf("config.Load: ESCROW_DATA_KEY must be base64 of 32 bytes")
	}
	return key, nil
}

func bps(key string, fallback int64) (int64, error) {
	v, err := strconv.ParseInt(getEnv(key, strconv.FormatInt(fallback, 10)), 10, 64)
	if err != nil || v < 0 || v > 10000 {
		return 0, fmt.Errorf("config.Load: %s must be basis points in [0, 10000]", key)
	}
	return v, nil
}

func count(key string, fallback int) (int, error) {
	v, err := strconv.Atoi(getEnv(key, strconv.Itoa(fallback)))
	if err != nil || v < 1 || v > 100 {
		return 0, fmt.Errorf("config.Load: %s must be an integer in [1, 100]", key)
	}
	return v, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
