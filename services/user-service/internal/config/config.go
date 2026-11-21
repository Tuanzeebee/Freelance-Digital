package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds runtime configuration for user-service. All fields are loaded
// from environment variables with sensible local-dev defaults.
type Config struct {
	Port        string
	AppEnv      string
	DatabaseURL string
	RedisURL    string
	RabbitMQURL string // empty disables the outbox publisher worker

	// JWT (RS256 — spec §3.1). Empty private key => ephemeral dev keypair.
	JWTPrivateKeyPEM         string // raw PEM or base64(PEM)
	JWTPublicKeyPEMSecondary string // previous public key kept valid during rotation
	JWTIssuer                string
	JWTAudience              string
	JWTAccessTTL             time.Duration
	JWTRefreshTTL            time.Duration

	// Outbound email (D6: SMTP for Mailhog/local relay; empty host => noop).
	SMTPHost string
	SMTPPort string
	SMTPFrom string
	SMTPUser string
	SMTPPass string

	// AppURL is the web app base used in password-reset links.
	AppURL string
	// CORSOrigins is the comma-separated CORS allowlist (§6.6 — never "*").
	CORSOrigins string
	// DefaultRole granted on registration (spec §15: CLIENT).
	DefaultRole string

	// SIWE (spec §5): domain shown in the message, app URI, chain allowlist
	// (D5: Fuji 43113 dev, Avalanche mainnet 43114 prod).
	SIWEDomain   string
	SIWEURI      string
	SIWEChainIDs []int64

	// TOTPEncKey seals TOTP secrets with AES-256-GCM (§6.5): 32 bytes, base64.
	TOTPEncKey string

	// InternalHMACSecret verifies the gateway-signed X-User-* identity headers
	// on Module 02 profile routes (CP0 decision D6a). Must match the gateway's
	// INTERNAL_HMAC_SECRET.
	InternalHMACSecret string

	// MCP authorization server (ADR-060). OAuthIssuer is the public origin clients see
	// (https://provaspace.app); MCPResourceURL is the protected MCP endpoint. OAuthCodeKey
	// (32+ chars) encrypts authorization codes; empty = random per start, which only drops
	// codes still in flight across a restart.
	OAuthIssuer    string
	MCPResourceURL string
	OAuthCodeKey   string

	// Media storage (02 spec §6.3). Disk-backed for dev; served under /media.
	MediaDir     string
	MediaBaseURL string

	// ReviewWindow is 02 spec D3: how long after escrow.completed a review
	// may still be created (default 14 days).
	ReviewWindow time.Duration

	// KYC (02 spec §6.4). Documents live in a separate PRIVATE dir, encrypted
	// with AES-256-GCM under KYCEncKey (32 bytes, base64) — never served by
	// the /media static route.
	KYCDir string
	// KYCStorage is "minio", or "disk" for local work without MinIO.
	KYCStorage       string
	KYCBucket        string
	MinIOEndpoint    string
	MinIOAccessKey   string
	MinIOSecretKey   string
	MinIOUseSSL      bool
	KYCEncKey        string
	KYCConfThreshold float64
	KYCMaxPerDay     int

	// NFT sync fallback (02 spec §6.1) — TEMPORARY until the M13 indexer.
	// Disabled by default; never enable alongside the indexer.
	NFTFallbackEnabled  bool
	NFTFallbackInterval time.Duration
	NFTFallbackChainID  int64
	GlacierBaseURL      string

	// Google OAuth (auth-4). Empty client ID disables the /auth/oauth/*
	// endpoints (503 OAUTH_NOT_CONFIGURED).
	GoogleClientID     string
	GoogleClientSecret string
	OAuthRedirectURL   string

	// GitHub OAuth (ADR-005). Empty client ID disables /auth/oauth/github.
	GitHubClientID     string
	GitHubClientSecret string
	GitHubRedirectURL  string

	// Privy login (ADR-010). Both empty/unset => /auth/privy/* answers 503.
	PrivyAppID           string
	PrivyVerificationKey string // PEM; literal backslash-n escapes accepted
	// Server secret, only used to delete users when an account is purged (ADR-055).
	PrivyAppSecret string

	AuditQueueSize int

	// RateLimitEnabled disables the per-IP/per-key limiters when false — ONLY
	// for local dev and staging k6 load tests (single-IP traffic would 429
	// instantly). Refused in production.
	RateLimitEnabled bool
}

// Load reads configuration from the environment and returns it, or an error
// describing the first missing required value.
func Load() (*Config, error) {
	cfg := &Config{
		Port:        getEnv("PORT", "8081"),
		AppEnv:      getEnv("APP_ENV", "development"),
		DatabaseURL: getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		RedisURL:    getEnv("REDIS_URL", "redis://redis:6379/0"),
		RabbitMQURL: os.Getenv("RABBITMQ_URL"),

		JWTPrivateKeyPEM:         os.Getenv("JWT_PRIVATE_KEY_PEM"),
		JWTPublicKeyPEMSecondary: os.Getenv("JWT_PUBLIC_KEY_PEM_SECONDARY"),
		JWTIssuer:                getEnv("JWT_ISSUER", "freelance-digital/user-service"),
		JWTAudience:              getEnv("JWT_AUDIENCE", "fdasmart-api"),
		JWTAccessTTL:             getEnvDuration("JWT_ACCESS_TTL", 15*time.Minute),
		JWTRefreshTTL:            getEnvDuration("JWT_REFRESH_TTL", 7*24*time.Hour),

		SMTPHost: os.Getenv("SMTP_HOST"),
		SMTPPort: getEnv("SMTP_PORT", "1025"),
		SMTPFrom: getEnv("SMTP_FROM", "no-reply@fdasmart.local"),
		SMTPUser: os.Getenv("SMTP_USER"),
		SMTPPass: os.Getenv("SMTP_PASS"),

		AppURL:      getEnv("APP_URL", "http://localhost:3000"),
		CORSOrigins: getEnv("CORS_ORIGINS", "http://localhost:3000"),
		DefaultRole: getEnv("DEFAULT_ROLE", "CLIENT"),

		SIWEDomain:   getEnv("SIWE_DOMAIN", "localhost:3000"),
		SIWEURI:      getEnv("SIWE_URI", "http://localhost:3000"),
		SIWEChainIDs: getEnvInt64s("SIWE_CHAIN_IDS", []int64{43113, 43114}),

		TOTPEncKey: os.Getenv("TOTP_ENC_KEY"),

		InternalHMACSecret: getEnv("INTERNAL_HMAC_SECRET", "dev-internal-secret"),

		OAuthIssuer:    getEnv("OAUTH_ISSUER", "http://localhost:8080"),
		MCPResourceURL: os.Getenv("MCP_RESOURCE_URL"),
		OAuthCodeKey:   os.Getenv("OAUTH_CODE_KEY"),

		MediaDir:     getEnv("MEDIA_DIR", "./data/media"),
		MediaBaseURL: getEnv("MEDIA_BASE_URL", "http://localhost:8081/media"),

		ReviewWindow: getEnvDuration("REVIEW_WINDOW", 14*24*time.Hour),

		KYCDir:           getEnv("KYC_DIR", "./data/kyc-docs"),
		KYCStorage:       getEnv("KYC_STORAGE", "disk"),
		KYCBucket:        getEnv("KYC_BUCKET", "kyc-documents"),
		MinIOEndpoint:    os.Getenv("MINIO_ENDPOINT"),
		MinIOAccessKey:   os.Getenv("MINIO_ACCESS_KEY"),
		MinIOSecretKey:   os.Getenv("MINIO_SECRET_KEY"),
		MinIOUseSSL:      os.Getenv("MINIO_USE_SSL") == "true",
		KYCEncKey:        os.Getenv("KYC_ENC_KEY"),
		KYCConfThreshold: getEnvFloat("KYC_CONF_THRESHOLD", 0.85),
		KYCMaxPerDay:     getEnvInt("KYC_MAX_PER_DAY", 3),

		NFTFallbackEnabled:  getEnv("NFT_FALLBACK_ENABLED", "false") == "true",
		NFTFallbackInterval: getEnvDuration("NFT_FALLBACK_INTERVAL", 5*time.Minute),
		NFTFallbackChainID:  int64(getEnvInt("NFT_FALLBACK_CHAIN_ID", 43113)),
		GlacierBaseURL:      getEnv("GLACIER_BASE_URL", "https://glacier-api.avax.network"),

		GoogleClientID:     os.Getenv("GOOGLE_CLIENT_ID"),
		GoogleClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET"),
		OAuthRedirectURL:   getEnv("OAUTH_REDIRECT_URL", "http://localhost:8081/api/v1/auth/oauth/google/callback"),

		GitHubClientID:     os.Getenv("GITHUB_CLIENT_ID"),
		GitHubClientSecret: os.Getenv("GITHUB_CLIENT_SECRET"),
		GitHubRedirectURL:  getEnv("GITHUB_REDIRECT_URL", "http://localhost:8081/api/v1/auth/oauth/github/callback"),

		PrivyAppID:           os.Getenv("PRIVY_APP_ID"),
		PrivyVerificationKey: os.Getenv("PRIVY_VERIFICATION_KEY"),
		PrivyAppSecret:       os.Getenv("PRIVY_APP_SECRET"),

		AuditQueueSize: getEnvInt("AUDIT_QUEUE_SIZE", 1024),

		RateLimitEnabled: getEnv("RATE_LIMIT_ENABLED", "true") != "false",
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("config.Load: DATABASE_URL is required")
	}
	if cfg.RedisURL == "" {
		return nil, fmt.Errorf("config.Load: REDIS_URL is required")
	}
	// RS256 keys are mandatory outside development — an ephemeral keypair
	// would silently invalidate every session on restart.
	if cfg.JWTPrivateKeyPEM == "" && cfg.AppEnv != "development" {
		return nil, fmt.Errorf("config.Load: JWT_PRIVATE_KEY_PEM is required outside development")
	}
	// Same reasoning: an ephemeral TOTP key would brick every enrolled 2FA
	// secret on restart.
	if cfg.TOTPEncKey == "" && cfg.AppEnv != "development" {
		return nil, fmt.Errorf("config.Load: TOTP_ENC_KEY is required outside development")
	}
	// An ephemeral KYC key would brick every stored document on restart.
	if cfg.KYCEncKey == "" && cfg.AppEnv != "development" {
		return nil, fmt.Errorf("config.Load: KYC_ENC_KEY is required outside development")
	}
	// A container disk is neither backed up nor shared between replicas.
	if cfg.KYCStorage != "minio" && cfg.AppEnv == "production" {
		return nil, fmt.Errorf("config.Load: KYC_STORAGE must be minio in production")
	}
	if cfg.KYCStorage == "minio" && (cfg.MinIOEndpoint == "" || cfg.MinIOAccessKey == "" || cfg.MinIOSecretKey == "") {
		return nil, fmt.Errorf("config.Load: KYC_STORAGE=minio needs MINIO_ENDPOINT, MINIO_ACCESS_KEY and MINIO_SECRET_KEY")
	}
	// The dev default would let anyone forge identity headers in production.
	if cfg.InternalHMACSecret == "dev-internal-secret" && cfg.AppEnv == "production" {
		return nil, fmt.Errorf("config.Load: INTERNAL_HMAC_SECRET must be set in production")
	}
	// §6 rule 5: every public endpoint stays rate-limited in production.
	// Dev and staging may disable it for k6 load tests (single-IP traffic).
	if !cfg.RateLimitEnabled && cfg.AppEnv == "production" {
		return nil, fmt.Errorf("config.Load: RATE_LIMIT_ENABLED=false is not allowed in production")
	}
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}

func getEnvFloat(key string, fallback float64) float64 {
	if v := os.Getenv(key); v != "" {
		if f, err := strconv.ParseFloat(v, 64); err == nil {
			return f
		}
	}
	return fallback
}

func getEnvDuration(key string, fallback time.Duration) time.Duration {
	if v := os.Getenv(key); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return fallback
}

// getEnvInt64s parses a comma-separated list of int64s, e.g. "43113,43114".
func getEnvInt64s(key string, fallback []int64) []int64 {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	var out []int64
	for _, part := range strings.Split(v, ",") {
		n, err := strconv.ParseInt(strings.TrimSpace(part), 10, 64)
		if err != nil {
			return fallback
		}
		out = append(out, n)
	}
	if len(out) == 0 {
		return fallback
	}
	return out
}
