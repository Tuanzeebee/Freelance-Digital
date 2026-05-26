package config

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

// Config holds runtime configuration for user-service. All fields are loaded
// from environment variables with sensible local-dev defaults.
type Config struct {
	Port           string
	DatabaseURL    string
	JWTSecret      string
	JWTAccessTTL   time.Duration
	JWTRefreshTTL  time.Duration
	BcryptCost     int
	AuditQueueSize int
}

// Load reads configuration from the environment and returns it, or an error
// describing the first missing required value.
func Load() (*Config, error) {
	cfg := &Config{
		Port:           getEnv("PORT", "8081"),
		DatabaseURL:    getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		JWTSecret:      os.Getenv("JWT_SECRET"),
		JWTAccessTTL:   getEnvDuration("JWT_ACCESS_TTL", 15*time.Minute),
		JWTRefreshTTL:  getEnvDuration("JWT_REFRESH_TTL", 7*24*time.Hour),
		BcryptCost:     getEnvInt("BCRYPT_COST", 12),
		AuditQueueSize: getEnvInt("AUDIT_QUEUE_SIZE", 1024),
	}

	if cfg.JWTSecret == "" {
		// Fall back to a non-empty deterministic value ONLY in non-prod so the
		// service still boots locally; production deployments must set
		// JWT_SECRET explicitly (the deploy scripts validate this).
		if getEnv("APP_ENV", "development") == "development" {
			cfg.JWTSecret = "dev-secret-do-not-use-in-prod-please-replace"
		} else {
			return nil, fmt.Errorf("config.Load: JWT_SECRET is required outside development")
		}
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("config.Load: DATABASE_URL is required")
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

func getEnvDuration(key string, fallback time.Duration) time.Duration {
	if v := os.Getenv(key); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return fallback
}
