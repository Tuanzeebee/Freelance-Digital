package config

import (
	"strings"
	"testing"
)

func clearEnv(t *testing.T) {
	t.Helper()
	for _, k := range []string{"PORT", "DATABASE_URL", "APP_ENV", "RABBITMQ_URL", "INTERNAL_HMAC_SECRET"} {
		t.Setenv(k, "")
	}
}

func TestLoad_Defaults_Applied(t *testing.T) {
	clearEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if cfg.Port != "8085" || cfg.AppEnv != "development" ||
		cfg.DatabaseURL != "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable" ||
		cfg.RabbitURL != "amqp://guest:guest@rabbitmq:5672/" || cfg.InternalHMACSecret != "dev-internal-secret" {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
}

func TestLoad_ProductionWithoutHMACSecret_Refused(t *testing.T) {
	clearEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("RABBITMQ_URL", "amqp://svc:s3cret@rabbitmq:5672/")
	_, err := Load()
	if err == nil || !strings.Contains(err.Error(), "INTERNAL_HMAC_SECRET") {
		t.Fatalf("got %v, want a refusal naming INTERNAL_HMAC_SECRET", err)
	}
	t.Setenv("INTERNAL_HMAC_SECRET", "a-real-secret")
	cfg, err := Load()
	if err != nil || cfg.InternalHMACSecret != "a-real-secret" {
		t.Fatalf("a real secret must load: %v, %v", cfg, err)
	}
}

func TestLoad_ProductionWithGuestBroker_Refused(t *testing.T) {
	clearEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("INTERNAL_HMAC_SECRET", "a-real-secret")
	_, err := Load()
	if err == nil || !strings.Contains(err.Error(), "RABBITMQ_URL") {
		t.Fatalf("got %v, want a refusal naming RABBITMQ_URL", err)
	}
	t.Setenv("RABBITMQ_URL", "amqp://svc:s3cret@rabbitmq:5672/")
	cfg, err := Load()
	if err != nil || cfg.RabbitURL != "amqp://svc:s3cret@rabbitmq:5672/" {
		t.Fatalf("a real login must load: %v, %v", cfg, err)
	}
}
