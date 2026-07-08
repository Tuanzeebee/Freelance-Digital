package config

import (
	"os"
	"strconv"
)

// Config holds runtime configuration for asset-service. All fields are loaded
// from environment variables with sensible local-dev defaults.
type Config struct {
	Port        string
	DatabaseURL string
	RabbitURL   string
	// PinataJWT authenticates against Pinata's pinning API. Empty means IPFS
	// pinning is disabled (local dev) — uploads proceed with an empty CID.
	PinataJWT string

	// Zip guard limits — defaults mirror module3's zip_scan.py so both gates
	// reject the same bundles.
	MaxUploadBytes   int64 // raw zip size accepted over HTTP
	MaxDeclaredBytes int64 // total uncompressed size declared by the archive
	MaxMemberBytes   int64 // uncompressed size per archive member
	MaxFiles         int   // number of file entries per archive
}

// Load reads configuration from the environment and returns it.
func Load() (*Config, error) {
	cfg := &Config{
		Port:             getEnv("PORT", "8082"),
		DatabaseURL:      getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		RabbitURL:        getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		PinataJWT:        os.Getenv("PINATA_JWT"),
		MaxUploadBytes:   getEnvInt64("MAX_UPLOAD_BYTES", 100<<20),   // 100MB
		MaxDeclaredBytes: getEnvInt64("MAX_DECLARED_BYTES", 500<<20), // 500MB
		MaxMemberBytes:   getEnvInt64("MAX_MEMBER_BYTES", 10<<20),    // 10MB
		MaxFiles:         getEnvInt("MAX_FILES", 2000),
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

func getEnvInt64(key string, fallback int64) int64 {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			return n
		}
	}
	return fallback
}
