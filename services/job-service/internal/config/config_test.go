package config

import (
	"strings"
	"testing"
	"time"
)

// clearEnv blanks every variable Load reads so the host environment cannot
// leak into a test.
func clearEnv(t *testing.T) {
	t.Helper()
	for _, k := range []string{"PORT", "DATABASE_URL", "REDIS_URL", "INTERNAL_HMAC_SECRET", "APP_ENV",
		"MINIO_ENDPOINT", "MINIO_PUBLIC_ENDPOINT", "MINIO_ACCESS_KEY", "MINIO_SECRET_KEY", "MINIO_USE_SSL",
		"CLAMD_ADDR", "JOB_DATA_KEY", "JOB_STAGING_BUCKET", "JOB_ATTACH_BUCKET", "ATTACH_MAX_BYTES",
		"ATTACH_MAX_FILES", "ATTACH_UPLOAD_TTL", "RESCAN_AFTER", "STRIKE_LIMIT", "STRIKE_WINDOW", "JOBS_PER_DAY", "RABBITMQ_URL",
		"ANCHOR_INTERVAL", "ANCHOR_RETRY_AFTER", "EXPLORER_URL", "REMINDER_INTERVAL", "REMINDER_PLAN_AFTER",
		"REMINDER_OVERDUE_AFTER", "REMINDER_FINAL_AFTER", "REMINDER_MILESTONE_BEFORE", "REVIEW_REMINDER_BEFORE", "MODERATION_RETRY_AFTER",
		"RETENTION_DRY_RUN", "RETENTION_INTERVAL", "PENDING_FILE_RETENTION", "DELIVERY_RETENTION", "GEN_RECEIPT_PUBLIC_KEYS", "WEB_BASE_URL"} {
		t.Setenv(k, "")
	}
}

func TestConfig_ModerationRetryAfter_DefaultAndPositive(t *testing.T) {
	clearEnv(t)
	cfg, err := Load()
	if err != nil || cfg.ModerationRetryAfter != 5*time.Minute {
		t.Fatalf("ModerationRetryAfter = %v %v, want 5m", cfg, err)
	}
	t.Setenv("MODERATION_RETRY_AFTER", "0s")
	if _, err := Load(); err == nil {
		t.Fatal("MODERATION_RETRY_AFTER=0s accepted")
	}
}

func TestLoad_Defaults_Applied(t *testing.T) {
	clearEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if cfg.Port != "8088" {
		t.Errorf("Port = %q, want 8088", cfg.Port)
	}
	if cfg.AttachMaxBytes != 52428800 {
		t.Errorf("AttachMaxBytes = %d, want 52428800", cfg.AttachMaxBytes)
	}
	if cfg.AttachMaxFiles != 10 {
		t.Errorf("AttachMaxFiles = %d, want 10", cfg.AttachMaxFiles)
	}
	if cfg.UploadTTL != 15*time.Minute {
		t.Errorf("UploadTTL = %v, want 15m", cfg.UploadTTL)
	}
	if cfg.RescanAfter != 168*time.Hour {
		t.Errorf("RescanAfter = %v, want 168h", cfg.RescanAfter)
	}
	if cfg.StrikeLimit != 2 {
		t.Errorf("StrikeLimit = %d, want 2", cfg.StrikeLimit)
	}
	if cfg.StrikeWindow != 720*time.Hour {
		t.Errorf("StrikeWindow = %v, want 720h", cfg.StrikeWindow)
	}
	if cfg.JobsPerDay != 10 {
		t.Errorf("JobsPerDay = %d, want 10", cfg.JobsPerDay)
	}
	if cfg.StagingBucket != "job-staging" || cfg.AttachBucket != "job-attachments" {
		t.Errorf("buckets = %q / %q", cfg.StagingBucket, cfg.AttachBucket)
	}
	if cfg.ClamdAddr != "clamav:3310" || cfg.RedisURL != "redis://redis:6379/4" {
		t.Errorf("clamd/redis = %q / %q", cfg.ClamdAddr, cfg.RedisURL)
	}
	if cfg.RabbitURL != "amqp://guest:guest@rabbitmq:5672/" {
		t.Errorf("RabbitURL = %q", cfg.RabbitURL)
	}
	// AES-256 needs exactly 32 bytes; the dev fallback must satisfy it.
	if len(cfg.DataKey) != 32 {
		t.Errorf("dev DataKey is %d bytes, want 32", len(cfg.DataKey))
	}
}

func TestLoad_ProductionWithoutDataKey_Error(t *testing.T) {
	clearEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("INTERNAL_HMAC_SECRET", "a-real-secret")
	t.Setenv("MINIO_SECRET_KEY", "a-real-minio-secret")
	_, err := Load()
	if err == nil || !strings.Contains(err.Error(), "JOB_DATA_KEY") {
		t.Fatalf("err = %v, want JOB_DATA_KEY error", err)
	}
}

func TestLoad_ProductionWithDevHMACSecret_Error(t *testing.T) {
	clearEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("JOB_DATA_KEY", "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=")
	_, err := Load()
	if err == nil || !strings.Contains(err.Error(), "INTERNAL_HMAC_SECRET") {
		t.Fatalf("err = %v, want INTERNAL_HMAC_SECRET error", err)
	}
}

func TestLoad_BadDataKey_Error(t *testing.T) {
	clearEnv(t)
	t.Setenv("JOB_DATA_KEY", "not-base64-32-bytes")
	if _, err := Load(); err == nil {
		t.Fatal("want error for a malformed JOB_DATA_KEY")
	}
}

func TestLoad_NonPositiveLimit_Error(t *testing.T) {
	clearEnv(t)
	t.Setenv("ATTACH_MAX_FILES", "0")
	if _, err := Load(); err == nil {
		t.Fatal("want error for ATTACH_MAX_FILES=0")
	}
}

func TestLoad_StrikeLimitOne_Error(t *testing.T) {
	clearEnv(t)
	t.Setenv("STRIKE_LIMIT", "1")
	if _, err := Load(); err == nil {
		t.Fatal("want error for STRIKE_LIMIT=1 (D16: one strike never locks an account)")
	}
}

func TestLoad_Retention_DefaultsDryRun_ProductionAllowsRealPurge(t *testing.T) {
	clearEnv(t)
	cfg, err := Load()
	if err != nil || !cfg.RetentionDryRun || cfg.RetentionInterval != time.Hour ||
		cfg.PendingFileRetention != 30*24*time.Hour || cfg.DeliveryRetention != 365*24*time.Hour {
		t.Fatalf("defaults: %+v %v", cfg, err)
	}
	t.Setenv("RETENTION_DRY_RUN", "maybe")
	if _, err := Load(); err == nil {
		t.Fatal("RETENTION_DRY_RUN=maybe accepted")
	}
	t.Setenv("RETENTION_DRY_RUN", "false")
	if cfg, err := Load(); err != nil || cfg.RetentionDryRun {
		t.Fatalf("development, false: %+v %v", cfg, err)
	}
	t.Setenv("APP_ENV", "production") // legal holds exist (ADR-062 G5): a real purge is allowed
	if _, err := Load(); err != nil && strings.Contains(err.Error(), "RETENTION_DRY_RUN") {
		t.Fatalf("production, false: %v", err)
	}
}

func TestLoad_SameStagingAndAttachBucket_Error(t *testing.T) {
	clearEnv(t)
	t.Setenv("JOB_STAGING_BUCKET", "job-files")
	t.Setenv("JOB_ATTACH_BUCKET", "job-files")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "JOB_ATTACH_BUCKET") {
		t.Fatalf("err = %v, want an error naming JOB_ATTACH_BUCKET", err)
	}
}

func TestConfig_ProductionGuestRabbitURL_Refused(t *testing.T) {
	clearEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("INTERNAL_HMAC_SECRET", "a-real-secret")
	t.Setenv("MINIO_SECRET_KEY", "a-real-minio-secret")
	t.Setenv("JOB_DATA_KEY", "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=")
	// RABBITMQ_URL unset: the default carries guest:guest
	_, err := Load()
	if err == nil || !strings.Contains(err.Error(), "RABBITMQ_URL") {
		t.Fatalf("err = %v, want RABBITMQ_URL error", err)
	}
	if strings.Contains(err.Error(), "guest:guest@") {
		t.Fatalf("the error leaks the broker credentials: %v", err)
	}

	t.Setenv("RABBITMQ_URL", "amqp://job:s3cret@rabbitmq:5672/")
	t.Setenv("GEN_RECEIPT_PUBLIC_KEYS", `{"k":"x"}`)
	t.Setenv("WEB_BASE_URL", "https://provaspace.app")
	cfg, err := Load()
	if err != nil || cfg.RabbitURL != "amqp://job:s3cret@rabbitmq:5672/" {
		t.Fatalf("Load with a real broker login: %v", err)
	}
}

func TestConfig_AnchorDefaults_Applied(t *testing.T) {
	clearEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AnchorInterval != 10*time.Minute || cfg.AnchorRetryAfter != 15*time.Minute || cfg.ExplorerURL != "https://testnet.snowtrace.io" {
		t.Fatalf("anchor settings = %v / %v / %q", cfg.AnchorInterval, cfg.AnchorRetryAfter, cfg.ExplorerURL)
	}
}

func TestConfig_ReminderDefaults_Applied(t *testing.T) {
	clearEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ReminderInterval != 15*time.Minute || cfg.ReminderPlanAfter != 24*time.Hour || cfg.ReminderOverdueAfter != 24*time.Hour ||
		cfg.ReminderFinalAfter != 48*time.Hour || cfg.ReminderMilestoneBefore != 24*time.Hour ||
		cfg.ReviewReminderBefore != 24*time.Hour {
		t.Fatalf("reminder settings = %+v", cfg)
	}
}

func TestConfig_AnchorDurations_MustBePositive(t *testing.T) {
	for _, key := range []string{"ANCHOR_INTERVAL", "ANCHOR_RETRY_AFTER", "REMINDER_INTERVAL", "REMINDER_PLAN_AFTER",
		"REMINDER_OVERDUE_AFTER", "REMINDER_FINAL_AFTER", "REMINDER_MILESTONE_BEFORE"} {
		clearEnv(t)
		t.Setenv(key, "0s")
		if _, err := Load(); err == nil {
			t.Fatalf("%s=0s accepted", key)
		}
	}
}

func TestConfig_ProductionWithoutReceiptKeys_Refused(t *testing.T) {
	clearEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("INTERNAL_HMAC_SECRET", "a-real-secret")
	t.Setenv("MINIO_SECRET_KEY", "a-real-minio-secret")
	t.Setenv("JOB_DATA_KEY", "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=")
	t.Setenv("RABBITMQ_URL", "amqp://prova:pw@rabbitmq:5672/")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "GEN_RECEIPT_PUBLIC_KEYS") {
		t.Fatalf("err = %v, want GEN_RECEIPT_PUBLIC_KEYS error", err)
	}
	t.Setenv("GEN_RECEIPT_PUBLIC_KEYS", `{"k":"x"}`)
	t.Setenv("WEB_BASE_URL", "https://provaspace.app/")
	cfg, err := Load()
	if err != nil || cfg.WebBaseURL != "https://provaspace.app" {
		t.Fatalf("cfg=%v err=%v", cfg, err)
	}
}
