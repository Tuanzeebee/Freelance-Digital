package config

import (
	"strings"
	"testing"
)

func clearEnv(t *testing.T) {
	t.Helper()
	for _, k := range []string{"PORT", "DATABASE_URL", "APP_ENV", "RABBITMQ_URL"} {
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
		cfg.RabbitURL != "amqp://guest:guest@rabbitmq:5672/" {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
}

func TestLoad_ProductionWithGuestBroker_Refused(t *testing.T) {
	clearEnv(t)
	t.Setenv("APP_ENV", "production")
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
