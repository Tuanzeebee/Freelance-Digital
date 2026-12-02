package redisx

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

// testRedis needs a real Redis: WITH_REDIS=1 bash scripts/go-test.sh asset-service ./internal/redisx
func testRedis(t *testing.T) *redis.Client {
	t.Helper()
	url := os.Getenv("TEST_REDIS_URL")
	if url == "" {
		t.Skip("TEST_REDIS_URL not set")
	}
	opt, err := redis.ParseURL(url)
	if err != nil {
		t.Fatal(err)
	}
	rdb := redis.NewClient(opt)
	t.Cleanup(func() { _ = rdb.Close() })
	return rdb
}

func grant(preview uuid.UUID) PreviewGrant {
	return PreviewGrant{AssetID: uuid.NewString(), PreviewID: preview.String(), ContentHash: strings.Repeat("ab", 32), Attempt: 2, Resource: "pages"}
}

func TestPreviewKeys_IssueCheckRevokeAll(t *testing.T) {
	rdb := testRedis(t)
	k := NewPreviewKeys(rdb)
	ctx := context.Background()
	p, other := uuid.New(), uuid.New()
	t1, err := k.Issue(ctx, grant(p), time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	t2, _ := k.Issue(ctx, grant(p), time.Minute)
	t3, _ := k.Issue(ctx, grant(other), time.Minute)
	if t1 == t2 || len(t1) != 43 {
		t.Fatalf("tokens %q %q", t1, t2)
	}
	g, err := k.Check(ctx, t1)
	if err != nil || g.PreviewID != p.String() || g.Attempt != 2 || g.Resource != "pages" {
		t.Fatalf("%+v %v", g, err)
	}
	// Only a hash of the token is stored: the raw token is nowhere in Redis.
	keys, _ := rdb.Keys(ctx, "*").Result()
	for _, key := range keys {
		if strings.Contains(key, t1) {
			t.Fatalf("raw token stored in key %q", key)
		}
	}
	if err := k.RevokeAll(ctx, p); err != nil {
		t.Fatal(err)
	}
	for _, tok := range []string{t1, t2} {
		if _, err := k.Check(ctx, tok); !errors.Is(err, ErrPreviewKey) {
			t.Fatalf("revoked key still works: %v", err)
		}
	}
	if _, err := k.Check(ctx, t3); err != nil {
		t.Fatalf("another preview's key was revoked: %v", err)
	}
	if n, _ := rdb.Exists(ctx, previewSetKey(p.String())).Result(); n != 0 {
		t.Fatal("revocation set left behind")
	}
}

func TestPreviewKeys_ExpiredGone_MalformedRefused(t *testing.T) {
	rdb := testRedis(t)
	k := NewPreviewKeys(rdb)
	ctx := context.Background()
	tok, _ := k.Issue(ctx, grant(uuid.New()), 1100*time.Millisecond)
	time.Sleep(1500 * time.Millisecond)
	if _, err := k.Check(ctx, tok); !errors.Is(err, ErrPreviewKey) {
		t.Fatalf("expired key: %v", err)
	}
	for _, bad := range []string{"", "x", strings.Repeat("a", 44), strings.Repeat("!", 43), tok[:42]} {
		if _, err := k.Check(ctx, bad); !errors.Is(err, ErrPreviewKey) {
			t.Fatalf("%q: %v", bad, err)
		}
	}
}
