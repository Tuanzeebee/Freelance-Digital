package config

import (
	"encoding/base64"
	"fmt"
	"log"
	"math/big"
	"os"
	"strconv"
	"time"
)

// Config holds runtime configuration for dispute-service and dispute-worker.
type Config struct {
	Port        string
	DatabaseURL string
	RabbitURL   string
	RedisURL    string
	AppEnv      string

	// InternalHMACSecret verifies the gateway-signed X-User-* identity
	// headers (packages/go-auth). Must match the gateway's value.
	InternalHMACSecret string

	// Case deadlines and authority ([GIẢ ĐỊNH], ADR-006): seller/buyer answer
	// (72h), analysis before review (30'), review target (48h), appeal window
	// (7 days), claim lock (2h), moderator decision limit (2.000.000 VND).
	ResponseWindow  time.Duration
	AnalysisTimeout time.Duration
	ReviewSLA       time.Duration
	AppealWindow    time.Duration
	ClaimTTL        time.Duration
	ModeratorMaxVND *big.Int

	// Evidence (ADR-006 [GIẢ ĐỊNH] limits): MinIO buckets, clamd, sealing key.
	MinIOEndpoint       string
	MinIOPublicEndpoint string // host browsers reach; presigned URLs bind it
	MinIOAccessKey      string
	MinIOSecretKey      string
	MinIOUseSSL         bool
	StagingBucket       string
	EvidenceBucket      string
	ClamdAddr           string
	EvidenceMaxBytes    int64
	EvidenceMaxFiles    int
	UploadTTL           time.Duration
	DataKey             []byte
}

// Load reads configuration from the environment. Production refuses dev
// defaults for secrets (fail closed).
func Load() (*Config, error) {
	cfg := &Config{
		Port:                getEnv("PORT", "8087"),
		DatabaseURL:         getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		RabbitURL:           getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		RedisURL:            getEnv("REDIS_URL", "redis://redis:6379/3"),
		AppEnv:              getEnv("APP_ENV", "development"),
		InternalHMACSecret:  getEnv("INTERNAL_HMAC_SECRET", "dev-internal-secret"),
		MinIOEndpoint:       getEnv("MINIO_ENDPOINT", "minio:9000"),
		MinIOPublicEndpoint: os.Getenv("MINIO_PUBLIC_ENDPOINT"),
		MinIOAccessKey:      getEnv("MINIO_ACCESS_KEY", "prova"),
		MinIOSecretKey:      getEnv("MINIO_SECRET_KEY", "prova-dev-secret"),
		MinIOUseSSL:         os.Getenv("MINIO_USE_SSL") == "true",
		StagingBucket:       getEnv("EVIDENCE_STAGING_BUCKET", "dispute-staging"),
		EvidenceBucket:      getEnv("EVIDENCE_BUCKET", "dispute-evidence"),
		ClamdAddr:           getEnv("CLAMD_ADDR", "clamav:3310"),
	}
	var err error
	for _, d := range []struct {
		dst           *time.Duration
		key, fallback string
	}{{&cfg.ResponseWindow, "RESPONSE_WINDOW", "72h"}, {&cfg.AnalysisTimeout, "ANALYSIS_TIMEOUT", "30m"},
		{&cfg.ReviewSLA, "REVIEW_SLA", "48h"}, {&cfg.AppealWindow, "APPEAL_WINDOW", "168h"}, {&cfg.ClaimTTL, "CLAIM_TTL", "2h"}} {
		if *d.dst, err = duration(d.key, d.fallback); err != nil {
			return nil, err
		}
	}
	var ok bool
	if cfg.ModeratorMaxVND, ok = new(big.Int).SetString(getEnv("MODERATOR_MAX_VND", "2000000"), 10); !ok || cfg.ModeratorMaxVND.Sign() < 0 {
		return nil, fmt.Errorf("config.Load: MODERATOR_MAX_VND must be a non-negative integer")
	}
	if cfg.UploadTTL, err = duration("EVIDENCE_UPLOAD_TTL", "15m"); err != nil {
		return nil, err
	}
	if cfg.EvidenceMaxBytes, err = strconv.ParseInt(getEnv("EVIDENCE_MAX_BYTES", "52428800"), 10, 64); err != nil || cfg.EvidenceMaxBytes <= 0 {
		return nil, fmt.Errorf("config.Load: EVIDENCE_MAX_BYTES must be a positive integer")
	}
	if cfg.EvidenceMaxFiles, err = strconv.Atoi(getEnv("EVIDENCE_MAX_FILES", "10")); err != nil || cfg.EvidenceMaxFiles <= 0 {
		return nil, fmt.Errorf("config.Load: EVIDENCE_MAX_FILES must be a positive integer")
	}
	prod := cfg.AppEnv == "production"
	if prod && cfg.InternalHMACSecret == "dev-internal-secret" {
		return nil, fmt.Errorf("config.Load: INTERNAL_HMAC_SECRET must be set in production")
	}
	if prod && cfg.MinIOSecretKey == "prova-dev-secret" {
		return nil, fmt.Errorf("config.Load: MINIO_SECRET_KEY must be set in production")
	}
	if cfg.DataKey, err = loadDataKey(prod); err != nil {
		return nil, err
	}
	return cfg, nil
}

// devDataKey is public: evidence sealed with it is NOT protected.
var devDataKey = []byte("prova-dev-dispute-key-not-for-pr")

func loadDataKey(prod bool) ([]byte, error) {
	v := os.Getenv("DISPUTE_DATA_KEY")
	if v == "" {
		if prod {
			return nil, fmt.Errorf("config.Load: DISPUTE_DATA_KEY must be set in production")
		}
		log.Println("WARNING: DISPUTE_DATA_KEY not set — using the public development key")
		return devDataKey, nil
	}
	key, err := base64.StdEncoding.DecodeString(v)
	if err != nil || len(key) != 32 {
		return nil, fmt.Errorf("config.Load: DISPUTE_DATA_KEY must be base64 of 32 bytes")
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
