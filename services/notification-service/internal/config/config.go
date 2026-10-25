package config

import (
	"fmt"
	"os"
	"strings"
)

// Config holds runtime configuration for notification-service.
type Config struct {
	Port        string
	DatabaseURL string
	AppEnv      string

	// InternalHMACSecret verifies the gateway-signed X-User-* identity headers (packages/go-auth).
	// Must match the gateway's value.
	InternalHMACSecret string

	// RabbitURL is where the consumer reads job and asset events. The service starts without a
	// reachable broker and keeps retrying; events wait in the queue (and in the producers' outboxes).
	RabbitURL string
	RedisURL  string
}

// Load reads configuration from the environment. Production refuses the dev HMAC secret and the
// default broker login (fail closed).
func Load() (*Config, error) {
	cfg := &Config{
		Port:        getEnv("PORT", "8085"),
		DatabaseURL: getEnv("DATABASE_URL", "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable"),
		AppEnv:      getEnv("APP_ENV", "development"),
		RabbitURL:   getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		RedisURL:    getEnv("REDIS_URL", "redis://redis:6379/5"),

		InternalHMACSecret: getEnv("INTERNAL_HMAC_SECRET", "dev-internal-secret"),
	}
	if cfg.AppEnv == "production" && cfg.InternalHMACSecret == "dev-internal-secret" {
		return nil, fmt.Errorf("config.Load: INTERNAL_HMAC_SECRET must be set in production")
	}
	if cfg.AppEnv == "production" && strings.Contains(cfg.RabbitURL, "guest:guest@") {
		// the message never repeats the URL: it carries the broker password
		return nil, fmt.Errorf("config.Load: RABBITMQ_URL must not use the default guest login in production")
	}
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
