package config

import (
	"fmt"
	"os"
	"strconv"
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

	// Chat attachments (ADR-034). An empty MinioEndpoint or ClamdAddr turns file sharing off (503):
	// a file is never accepted unscanned.
	MinioEndpoint, MinioPublicEndpoint, MinioAccessKey, MinioSecretKey string
	MinioUseSSL                                                        bool
	ChatStagingBucket, ChatAttachmentBucket                            string
	ChatAttachmentMaxBytes                                             int64
	ClamdAddr                                                          string

	// Calls (ADR-034): comma-separated ICE URLs. TURN needs both CHAT_TURN_URLS and the coturn
	// static-auth-secret (Vault in production); without TURN, calls behind strict NAT cannot connect.
	ChatSTUNURLs, ChatTURNURLs []string
	ChatTURNSecret             string

	// Firebase service-account key for phone push (ADR-046): the JSON itself (one line, as in .env)
	// or a file path. Neither set turns push off.
	FCMServiceAccountJSON, FCMServiceAccountFile string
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

		MinioEndpoint:        os.Getenv("MINIO_ENDPOINT"),
		MinioPublicEndpoint:  os.Getenv("MINIO_PUBLIC_ENDPOINT"),
		MinioAccessKey:       os.Getenv("MINIO_ACCESS_KEY"),
		MinioSecretKey:       os.Getenv("MINIO_SECRET_KEY"),
		MinioUseSSL:          os.Getenv("MINIO_USE_SSL") == "true",
		ChatStagingBucket:    getEnv("CHAT_STAGING_BUCKET", "chat-staging"),
		ChatAttachmentBucket: getEnv("CHAT_ATTACHMENT_BUCKET", "chat-attachments"),
		ClamdAddr:            os.Getenv("CLAMD_ADDR"),
		FCMServiceAccountJSON: os.Getenv("FCM_SERVICE_ACCOUNT_JSON"),
		FCMServiceAccountFile: os.Getenv("FCM_SERVICE_ACCOUNT_FILE"),
		ChatSTUNURLs:         splitList(getEnv("CHAT_STUN_URLS", "stun:stun.l.google.com:19302")),
		ChatTURNURLs:         splitList(os.Getenv("CHAT_TURN_URLS")),
		ChatTURNSecret:       os.Getenv("CHAT_TURN_SECRET"),
	}
	max, err := strconv.ParseInt(getEnv("CHAT_ATTACHMENT_MAX_BYTES", "26214400"), 10, 64) // 25 MiB
	if err != nil || max <= 0 {
		return nil, fmt.Errorf("config.Load: CHAT_ATTACHMENT_MAX_BYTES must be a positive integer")
	}
	cfg.ChatAttachmentMaxBytes = max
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

// splitList splits a comma-separated value, dropping blanks.
func splitList(s string) []string {
	out := []string{}
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
