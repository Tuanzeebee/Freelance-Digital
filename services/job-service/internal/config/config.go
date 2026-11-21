package config

import (
	"encoding/base64"
	"fmt"
	"log"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds runtime configuration for job-service. Limits marked
// [GIẢ ĐỊNH] are research parameters fixed in ADR-008.
type Config struct {
	Port        string
	DatabaseURL string
	RedisURL    string
	AppEnv      string

	// InternalHMACSecret verifies the gateway-signed X-User-* identity
	// headers (packages/go-auth). Must match the gateway's value.
	InternalHMACSecret string

	// ReceiptPublicKeys is GEN_RECEIPT_PUBLIC_KEYS ({kid: base64 Ed25519}): billing's generation
	// receipts for MCP drafts (ADR-060). Empty = drafts from AI results off. WebBaseURL is where a
	// draft's edit link points.
	ReceiptPublicKeys, WebBaseURL string

	// RabbitURL is where the outbox relay publishes events. job-service starts without a reachable
	// broker; events wait in the outbox.
	RabbitURL string

	// Anchoring of the hash chain (spec 2026-10-21-dot2 D14): how often a round runs, when an
	// unanchored batch is requested again, and the explorer the proof links to.
	AnchorInterval   time.Duration
	AnchorRetryAfter time.Duration
	ExplorerURL      string

	// Reminder round (plan 2026-10-22-dot3-phan-c, Q5, Q10): how often it runs and the delays of the
	// levels, the same for every contract.
	ReminderInterval        time.Duration
	ReminderPlanAfter       time.Duration
	ReminderOverdueAfter    time.Duration
	ReminderFinalAfter      time.Duration
	// ModerationRetryAfter: an image still pending this long gets a new moderation request (ADR-035).
	ModerationRetryAfter time.Duration
	ReminderMilestoneBefore time.Duration
	// ReviewReminderBefore: the client is reminded this long before a delivery's review deadline (D3).
	ReviewReminderBefore time.Duration

	// Retention of delivery files (D13): how often the round runs, how long an unsubmitted file and a
	// delivered one (from its contract's close) are kept, and whether the round only counts (dry run).
	RetentionInterval    time.Duration
	PendingFileRetention time.Duration
	DeliveryRetention    time.Duration
	RetentionDryRun      bool

	// Attachments: MinIO buckets, clamd, sealing key.
	MinIOEndpoint       string
	MinIOPublicEndpoint string // host browsers reach; presigned URLs bind it
	MinIOAccessKey      string
	MinIOSecretKey      string
	MinIOUseSSL         bool
	StagingBucket       string
	AttachBucket        string
	ClamdAddr           string
	AttachMaxBytes      int64
	AttachMaxFiles      int
	UploadTTL           time.Duration
	RescanAfter         time.Duration // re-scan a file whose last scan is older than this
	DataKey             []byte

	// Posting lock: StrikeLimit rejected-as-malicious files within
	// StrikeWindow block a client from posting. JobsPerDay caps new jobs per
	// client per 24h.
	StrikeLimit  int
	StrikeWindow time.Duration
	JobsPerDay   int
}

// Load reads configuration from the environment. Production refuses dev
// defaults for secrets (fail closed).
func Load() (*Config, error) {
	cfg := &Config{
		Port:                getEnv("PORT", "8088"),
		DatabaseURL:         getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		RedisURL:            getEnv("REDIS_URL", "redis://redis:6379/4"),
		AppEnv:              getEnv("APP_ENV", "development"),
		InternalHMACSecret:  getEnv("INTERNAL_HMAC_SECRET", "dev-internal-secret"),
		MinIOEndpoint:       getEnv("MINIO_ENDPOINT", "minio:9000"),
		MinIOPublicEndpoint: os.Getenv("MINIO_PUBLIC_ENDPOINT"),
		MinIOAccessKey:      getEnv("MINIO_ACCESS_KEY", "prova"),
		MinIOSecretKey:      getEnv("MINIO_SECRET_KEY", "prova-dev-secret"),
		MinIOUseSSL:         os.Getenv("MINIO_USE_SSL") == "true",
		StagingBucket:       getEnv("JOB_STAGING_BUCKET", "job-staging"),
		AttachBucket:        getEnv("JOB_ATTACH_BUCKET", "job-attachments"),
		ClamdAddr:           getEnv("CLAMD_ADDR", "clamav:3310"),
		RabbitURL:           getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
	}
	if cfg.StagingBucket == cfg.AttachBucket {
		// Staging holds unscanned uploads and expires; sharing it would mix them with sealed files.
		return nil, fmt.Errorf("config.Load: JOB_ATTACH_BUCKET must differ from JOB_STAGING_BUCKET")
	}
	var err error
	if cfg.UploadTTL, err = duration("ATTACH_UPLOAD_TTL", "15m"); err != nil {
		return nil, err
	}
	if cfg.RescanAfter, err = duration("RESCAN_AFTER", "168h"); err != nil {
		return nil, err
	}
	if cfg.StrikeWindow, err = duration("STRIKE_WINDOW", "720h"); err != nil {
		return nil, err
	}
	if cfg.AnchorInterval, err = duration("ANCHOR_INTERVAL", "10m"); err != nil {
		return nil, err
	}
	if cfg.AnchorRetryAfter, err = duration("ANCHOR_RETRY_AFTER", "15m"); err != nil {
		return nil, err
	}
	cfg.ExplorerURL = getEnv("EXPLORER_URL", "https://testnet.snowtrace.io")
	cfg.ReceiptPublicKeys = os.Getenv("GEN_RECEIPT_PUBLIC_KEYS")
	cfg.WebBaseURL = strings.TrimRight(getEnv("WEB_BASE_URL", "http://localhost:3000"), "/")
	for _, d := range []struct {
		to            *time.Duration
		key, fallback string
	}{
		{&cfg.ReminderInterval, "REMINDER_INTERVAL", "15m"},
		{&cfg.ReminderPlanAfter, "REMINDER_PLAN_AFTER", "24h"},
		{&cfg.ReminderOverdueAfter, "REMINDER_OVERDUE_AFTER", "24h"},
		{&cfg.ReminderFinalAfter, "REMINDER_FINAL_AFTER", "48h"},
		{&cfg.ReminderMilestoneBefore, "REMINDER_MILESTONE_BEFORE", "24h"},
		{&cfg.ReviewReminderBefore, "REVIEW_REMINDER_BEFORE", "24h"},
		{&cfg.ModerationRetryAfter, "MODERATION_RETRY_AFTER", "5m"},
		{&cfg.RetentionInterval, "RETENTION_INTERVAL", "1h"},
		{&cfg.PendingFileRetention, "PENDING_FILE_RETENTION", "720h"},
		{&cfg.DeliveryRetention, "DELIVERY_RETENTION", "8760h"},
	} {
		if *d.to, err = duration(d.key, d.fallback); err != nil {
			return nil, err
		}
	}
	if cfg.AttachMaxBytes, err = strconv.ParseInt(getEnv("ATTACH_MAX_BYTES", "52428800"), 10, 64); err != nil || cfg.AttachMaxBytes <= 0 {
		return nil, fmt.Errorf("config.Load: ATTACH_MAX_BYTES must be a positive integer")
	}
	for _, n := range []struct {
		dst           *int
		key, fallback string
	}{{&cfg.AttachMaxFiles, "ATTACH_MAX_FILES", "10"}, {&cfg.StrikeLimit, "STRIKE_LIMIT", "2"},
		{&cfg.JobsPerDay, "JOBS_PER_DAY", "10"}} {
		if *n.dst, err = strconv.Atoi(getEnv(n.key, n.fallback)); err != nil || *n.dst <= 0 {
			return nil, fmt.Errorf("config.Load: %s must be a positive integer", n.key)
		}
	}
	// one malicious-looking file never locks an account out of posting and delivering (D16)
	if cfg.StrikeLimit < 2 {
		return nil, fmt.Errorf("config.Load: STRIKE_LIMIT must be at least 2")
	}
	prod := cfg.AppEnv == "production"
	if cfg.RetentionDryRun, err = strconv.ParseBool(getEnv("RETENTION_DRY_RUN", "true")); err != nil {
		return nil, fmt.Errorf("config.Load: RETENTION_DRY_RUN must be true or false")
	}
	// R10: until legal holds exist (D21), a real purge could delete evidence of a dispute
	if prod && !cfg.RetentionDryRun {
		return nil, fmt.Errorf("config.Load: RETENTION_DRY_RUN=false needs retention holds (D21) first")
	}
	if prod && cfg.InternalHMACSecret == "dev-internal-secret" {
		return nil, fmt.Errorf("config.Load: INTERNAL_HMAC_SECRET must be set in production")
	}
	if prod && cfg.MinIOSecretKey == "prova-dev-secret" {
		return nil, fmt.Errorf("config.Load: MINIO_SECRET_KEY must be set in production")
	}
	if cfg.DataKey, err = loadDataKey(prod); err != nil {
		return nil, err
	}
	if prod && strings.Contains(cfg.RabbitURL, "guest:guest@") {
		// the message never repeats the URL: it carries the broker password
		return nil, fmt.Errorf("config.Load: RABBITMQ_URL must not use the default guest login in production")
	}
	if prod && (cfg.ReceiptPublicKeys == "" || !strings.HasPrefix(cfg.WebBaseURL, "https://")) {
		return nil, fmt.Errorf("config.Load: GEN_RECEIPT_PUBLIC_KEYS and an https WEB_BASE_URL must be set in production")
	}
	return cfg, nil
}

// devDataKey is public: attachments sealed with it are NOT protected.
// Exactly 32 bytes (AES-256).
var devDataKey = []byte("prova-dev-job-key-not-for-prod!!")

func loadDataKey(prod bool) ([]byte, error) {
	v := os.Getenv("JOB_DATA_KEY")
	if v == "" {
		if prod {
			return nil, fmt.Errorf("config.Load: JOB_DATA_KEY must be set in production")
		}
		log.Println("WARNING: JOB_DATA_KEY not set — using the public development key")
		return devDataKey, nil
	}
	key, err := base64.StdEncoding.DecodeString(v)
	if err != nil || len(key) != 32 {
		return nil, fmt.Errorf("config.Load: JOB_DATA_KEY must be base64 of 32 bytes")
	}
	return key, nil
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
