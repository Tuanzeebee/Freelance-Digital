package storage

import (
	"context"
	"strings"
	"testing"
	"time"
)

// Behind a TLS proxy (ADR-039) browsers must get https URLs although the service talks plain
// http to minio:9000; an http URL on an https page is blocked as mixed content.
func TestNew_HTTPSPublicEndpoint_SignsHTTPSURLs(t *testing.T) {
	for _, tc := range []struct{ public, want string }{
		{"https://files.example", "https://files.example/bucket/k?"},
		{"localhost:9000", "http://localhost:9000/bucket/k?"},
		{"", "http://minio:9000/bucket/k?"},
	} {
		m, err := New(Config{Endpoint: "minio:9000", PublicEndpoint: tc.public, AccessKey: "a", SecretKey: "s"})
		if err != nil {
			t.Fatal(err)
		}
		u, err := m.PresignPut(context.Background(), "bucket", "k", time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(u, tc.want) {
			t.Errorf("public %q: got %s, want prefix %s", tc.public, u, tc.want)
		}
	}
}
