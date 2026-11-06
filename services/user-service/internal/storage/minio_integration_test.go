package storage

import (
	"bytes"
	"context"
	"os"
	"testing"

	"github.com/google/uuid"
)

// Runs against a real MinIO when MINIO_TEST_ENDPOINT is set (make up publishes localhost:9000).
func TestMinIO_PutGetDelete_RoundTrip(t *testing.T) {
	endpoint := os.Getenv("MINIO_TEST_ENDPOINT")
	if endpoint == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("MINIO_TEST_ENDPOINT not set")
		}
		t.Skip("MINIO_TEST_ENDPOINT not set")
	}
	store, err := NewMinIO(MinIOConfig{
		Endpoint: endpoint, AccessKey: os.Getenv("MINIO_TEST_ACCESS_KEY"), SecretKey: os.Getenv("MINIO_TEST_SECRET_KEY"),
		Bucket: "kyc-documents",
	})
	if err != nil {
		t.Fatalf("new: %v", err)
	}
	ctx := context.Background()
	key := "test/" + uuid.NewString()
	payload := []byte("ciphertext")
	if err := store.Put(ctx, key, "application/octet-stream", payload); err != nil {
		t.Fatalf("put: %v", err)
	}
	got, err := store.Get(ctx, key)
	if err != nil || !bytes.Equal(got, payload) {
		t.Fatalf("get: %q err=%v", got, err)
	}
	if err := store.Delete(ctx, key); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if err := store.Delete(ctx, key); err != nil {
		t.Fatalf("deleting a missing object must not fail: %v", err)
	}
	if _, err := store.Get(ctx, key); err == nil {
		t.Fatal("a deleted object must not read back")
	}
}
