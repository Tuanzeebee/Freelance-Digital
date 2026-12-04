package config

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"log"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
)

// Config holds runtime configuration for asset-service. All fields are loaded
// from environment variables with sensible local-dev defaults.
type Config struct {
	Port string
	// WorkerMetricsPort serves asset-worker's /metrics.
	WorkerMetricsPort string
	DatabaseURL       string
	RabbitURL         string

	// Object storage (MinIO/S3). PublicEndpoint is the host browsers use for
	// presigned part uploads; Endpoint is the in-cluster host.
	MinIOEndpoint       string
	MinIOPublicEndpoint string
	MinIOAccessKey      string
	MinIOSecretKey      string
	MinIOUseSSL         bool
	BucketStaging       string
	BucketOriginals     string
	// BucketMedia holds re-encoded preview images (ADR-035 D5), plaintext.
	BucketMedia string
	// ModerationRetryAfter: a preview image still pending this long is sent
	// to ai-service again (ADR-035 D10).
	ModerationRetryAfter time.Duration

	// KEK wraps each asset's data key (envelope encryption, spec v2 §7.2).
	KEK       []byte
	ClamdAddr string

	// ExplorerBase is returned to clients for tx links (Snowtrace).
	ExplorerBase string

	RedisURL string
	MeiliURL string
	MeiliKey string

	// Zip guard limits — defaults mirror module3's zip_scan.py so both gates
	// reject the same bundles.
	MaxUploadBytes   int64 // raw zip size a seller may declare
	MaxDeclaredBytes int64 // total uncompressed size declared by the archive
	MaxMemberBytes   int64 // uncompressed size per archive member
	MaxFiles         int   // number of file entries per archive

	// InternalHMACSecret verifies the gateway-signed X-User-* identity
	// headers (packages/go-auth). Must match the gateway's value.
	InternalHMACSecret string
	// ADR-060 drafts from Prova AI results: GEN_RECEIPT_PUBLIC_KEYS ({kid: base64 Ed25519}); empty = off.
	ReceiptPublicKeys, WebBaseURL string
	AppEnv                        string

	// PE-1 evidence receipts (EVIDENCE_ENABLED, default off). Both processes load the public
	// keys; only asset-worker reads the signing key, through LoadEvidenceSigner.
	EvidenceEnabled        bool
	EvidencePublicKeys     map[string]ed25519.PublicKey
	EvidenceAnchorInterval time.Duration // how often unanchored receipts become one batch
	EvidenceAnchorRetry    time.Duration // a batch not anchored after this is requested again
	BuildSHA               string        // written into receipts as runner.build

	// PreviewEnabled turns on PE-1 Part C previews (PREVIEW_ENABLED, default false).
	PreviewEnabled bool
	// PreviewPDFEnabled turns on PDF previews (PREVIEW_PDF_ENABLED, default false, Part D); it
	// only matters with PreviewEnabled. PDFRendererURL is the isolated pdf-renderer sidecar.
	PreviewPDFEnabled bool
	PDFRendererURL    string
	// PreviewOfficeEnabled turns on Office previews (PREVIEW_OFFICE_ENABLED, default false, PE-2);
	// they also need PreviewPDFEnabled. OfficeRendererURL is the isolated office-renderer sidecar.
	PreviewOfficeEnabled bool
	OfficeRendererURL    string
	// PreviewSiteEnabled turns on interactive site previews (PREVIEW_SITE_ENABLED, default false,
	// PE-2 Part B). BucketPreviews is the private bucket of packaged sites (one bucket per trust
	// boundary, D-23 R-9): preview-gateway reads only this one.
	PreviewSiteEnabled bool
	BucketPreviews     string
	// PreviewSiteKey signs session labels (PREVIEW_SITE_KEY, hex, at least 32 bytes; shared with
	// preview-gateway only). PreviewSiteURL is the session URL with * for the label
	// (PREVIEW_SITE_URL, e.g. https://*.provaspace.me/).
	PreviewSiteKey       []byte
	PreviewSiteURL       string
	PreviewSweepInterval time.Duration // how often asset-worker runs the preview sweep
	PreviewStuckAfter    time.Duration // a scan or render not finished after this is queued again
}

// Load reads configuration from the environment and returns it.
func Load() (*Config, error) {
	cfg := &Config{
		Port:                getEnv("PORT", "8082"),
		WorkerMetricsPort:   getEnv("WORKER_METRICS_PORT", "9090"),
		DatabaseURL:         getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		RabbitURL:           getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		MinIOEndpoint:       getEnv("MINIO_ENDPOINT", "minio:9000"),
		MinIOPublicEndpoint: getEnv("MINIO_PUBLIC_ENDPOINT", "localhost:9000"),
		MinIOAccessKey:      getEnv("MINIO_ACCESS_KEY", "prova"),
		MinIOSecretKey:      getEnv("MINIO_SECRET_KEY", "prova-dev-secret"),
		MinIOUseSSL:         os.Getenv("MINIO_USE_SSL") == "true",
		BucketStaging:       getEnv("MINIO_BUCKET_STAGING", "asset-staging"),
		BucketOriginals:     getEnv("MINIO_BUCKET_ORIGINALS", "asset-originals"),
		BucketMedia:         getEnv("MINIO_BUCKET_MEDIA", "asset-media"),
		ClamdAddr:           getEnv("CLAMD_ADDR", "clamav:3310"),
		ExplorerBase:        getEnv("EXPLORER_BASE", "https://testnet.snowtrace.io"),
		RedisURL:            getEnv("REDIS_URL", "redis://redis:6379/1"),
		MeiliURL:            getEnv("MEILI_URL", "http://meilisearch:7700"),
		MeiliKey:            getEnv("MEILI_MASTER_KEY", "prova-dev-meili-key"),
		MaxUploadBytes:      getEnvInt64("MAX_UPLOAD_BYTES", 500<<20),   // 500MB
		MaxDeclaredBytes:    getEnvInt64("MAX_DECLARED_BYTES", 500<<20), // 500MB
		MaxMemberBytes:      getEnvInt64("MAX_MEMBER_BYTES", 10<<20),    // 10MB
		MaxFiles:            getEnvInt("MAX_FILES", 2000),

		InternalHMACSecret: getEnv("INTERNAL_HMAC_SECRET", "dev-internal-secret"),
		ReceiptPublicKeys:  os.Getenv("GEN_RECEIPT_PUBLIC_KEYS"),
		WebBaseURL:         strings.TrimRight(getEnv("WEB_BASE_URL", "http://localhost:3000"), "/"),
		AppEnv:             getEnv("APP_ENV", "development"),
	}
	if cfg.InternalHMACSecret == "dev-internal-secret" && cfg.AppEnv == "production" {
		return nil, fmt.Errorf("config.Load: INTERNAL_HMAC_SECRET must be set in production")
	}
	if cfg.MeiliKey == "prova-dev-meili-key" && cfg.AppEnv == "production" {
		return nil, fmt.Errorf("config.Load: MEILI_MASTER_KEY must be set in production")
	}
	if cfg.MinIOSecretKey == "prova-dev-secret" && cfg.AppEnv == "production" {
		return nil, fmt.Errorf("config.Load: MINIO_SECRET_KEY must be set in production")
	}
	retry, err := time.ParseDuration(getEnv("MODERATION_RETRY_AFTER", "5m"))
	if err != nil || retry <= 0 {
		return nil, fmt.Errorf("config.Load: MODERATION_RETRY_AFTER must be a positive duration")
	}
	cfg.ModerationRetryAfter = retry
	if err := loadEvidence(cfg); err != nil {
		return nil, err
	}
	kek, err := loadKEK(cfg.AppEnv)
	if err != nil {
		return nil, err
	}
	cfg.KEK = kek
	return cfg, nil
}

func loadEvidence(cfg *Config) error {
	cfg.EvidenceEnabled = os.Getenv("EVIDENCE_ENABLED") == "true"
	cfg.PreviewEnabled = os.Getenv("PREVIEW_ENABLED") == "true"
	cfg.PreviewPDFEnabled = os.Getenv("PREVIEW_PDF_ENABLED") == "true"
	cfg.PDFRendererURL = getEnv("PDF_RENDERER_URL", "http://pdf-renderer:8090")
	if u, err := url.Parse(cfg.PDFRendererURL); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return fmt.Errorf("config.Load: PDF_RENDERER_URL must be an http(s) URL")
	}
	cfg.PreviewOfficeEnabled = os.Getenv("PREVIEW_OFFICE_ENABLED") == "true"
	cfg.OfficeRendererURL = getEnv("OFFICE_RENDERER_URL", "http://office-renderer:8095")
	cfg.PreviewSiteEnabled = os.Getenv("PREVIEW_SITE_ENABLED") == "true"
	cfg.BucketPreviews = getEnv("MINIO_BUCKET_PREVIEWS", "asset-previews")
	cfg.PreviewSiteURL = getEnv("PREVIEW_SITE_URL", "http://*.preview.localhost:28096/")
	if u, err := url.Parse(strings.Replace(cfg.PreviewSiteURL, "*", "x", 1)); err != nil || (u.Scheme != "http" && u.Scheme != "https") ||
		strings.Count(cfg.PreviewSiteURL, "*") != 1 || !strings.HasPrefix(cfg.PreviewSiteURL, u.Scheme+"://*.") || u.Path != "/" || u.RawQuery != "" {
		return fmt.Errorf("config.Load: PREVIEW_SITE_URL must look like https://*.provaspace.me/")
	}
	if cfg.PreviewSiteEnabled {
		key, err := hex.DecodeString(os.Getenv("PREVIEW_SITE_KEY"))
		if err != nil || len(key) < 32 {
			return fmt.Errorf("config.Load: PREVIEW_SITE_KEY must be at least 32 bytes, hex, when PREVIEW_SITE_ENABLED")
		}
		cfg.PreviewSiteKey = key
	}
	if u, err := url.Parse(cfg.OfficeRendererURL); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return fmt.Errorf("config.Load: OFFICE_RENDERER_URL must be an http(s) URL")
	}
	var perr error
	if cfg.PreviewSweepInterval, perr = time.ParseDuration(getEnv("PREVIEW_SWEEP_INTERVAL", "5m")); perr != nil || cfg.PreviewSweepInterval <= 0 {
		return fmt.Errorf("config.Load: PREVIEW_SWEEP_INTERVAL must be a positive duration")
	}
	if cfg.PreviewStuckAfter, perr = time.ParseDuration(getEnv("PREVIEW_STUCK_AFTER", "15m")); perr != nil || cfg.PreviewStuckAfter <= 0 {
		return fmt.Errorf("config.Load: PREVIEW_STUCK_AFTER must be a positive duration")
	}
	cfg.BuildSHA = getEnv("BUILD_SHA", "dev")
	var err error
	if cfg.EvidenceAnchorInterval, err = time.ParseDuration(getEnv("EVIDENCE_ANCHOR_INTERVAL", "10m")); err != nil || cfg.EvidenceAnchorInterval <= 0 {
		return fmt.Errorf("config.Load: EVIDENCE_ANCHOR_INTERVAL must be a positive duration")
	}
	if cfg.EvidenceAnchorRetry, err = time.ParseDuration(getEnv("EVIDENCE_ANCHOR_RETRY", "30m")); err != nil || cfg.EvidenceAnchorRetry <= 0 {
		return fmt.Errorf("config.Load: EVIDENCE_ANCHOR_RETRY must be a positive duration")
	}
	raw := os.Getenv("EVIDENCE_PUBLIC_KEYS")
	if raw == "" {
		if cfg.EvidenceEnabled {
			return fmt.Errorf("config.Load: EVIDENCE_PUBLIC_KEYS must be set when EVIDENCE_ENABLED=true")
		}
		return nil
	}
	keys, err := goauth.ParseReceiptPublicKeys(raw)
	if err != nil {
		return fmt.Errorf("config.Load: EVIDENCE_PUBLIC_KEYS: %w", err)
	}
	cfg.EvidencePublicKeys = keys
	return nil
}

// LoadEvidenceSigner reads EVIDENCE_SIGNING_KEY for asset-worker only. With evidence off it
// returns no key. With evidence on, the key must parse and its kid must be published, or
// receipts would be signed that nobody can verify.
func LoadEvidenceSigner(cfg *Config) (ed25519.PrivateKey, string, error) {
	if !cfg.EvidenceEnabled {
		return nil, "", nil
	}
	raw := os.Getenv("EVIDENCE_SIGNING_KEY")
	if raw == "" {
		return nil, "", fmt.Errorf("config.LoadEvidenceSigner: EVIDENCE_SIGNING_KEY must be set when EVIDENCE_ENABLED=true")
	}
	priv, err := evidence.ParsePrivate(raw)
	if err != nil {
		return nil, "", fmt.Errorf("config.LoadEvidenceSigner: %w", err)
	}
	kid := goauth.ReceiptKeyID(priv.Public().(ed25519.PublicKey))
	if _, ok := cfg.EvidencePublicKeys[kid]; !ok {
		return nil, "", fmt.Errorf("config.LoadEvidenceSigner: key %s is not in EVIDENCE_PUBLIC_KEYS", kid)
	}
	return priv, kid, nil
}

// devKEK is a fixed, public development key: originals sealed with it are
// NOT protected. Production must inject ASSET_KEK (Vault).
var devKEK = []byte("prova-dev-kek-not-for-production")

func loadKEK(env string) ([]byte, error) {
	v := os.Getenv("ASSET_KEK")
	if v == "" {
		if env == "production" {
			return nil, fmt.Errorf("config.Load: ASSET_KEK must be set in production")
		}
		log.Println("WARNING: ASSET_KEK not set — using the public development key")
		return devKEK, nil
	}
	kek, err := base64.StdEncoding.DecodeString(v)
	if err != nil || len(kek) != 32 {
		return nil, fmt.Errorf("config.Load: ASSET_KEK must be base64 of 32 bytes")
	}
	return kek, nil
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

func getEnvInt64(key string, fallback int64) int64 {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			return n
		}
	}
	return fallback
}
