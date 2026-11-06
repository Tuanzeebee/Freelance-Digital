package repository

import (
	"context"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
	"os"
	"testing"
	"time"
)

func TestPresenceRedis_MultipleConnectionsExpiryAndCheckpoint(t *testing.T) {
	raw := os.Getenv("PRESENCE_TEST_REDIS_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("PRESENCE_TEST_REDIS_URL not set")
		}
		t.Skip("PRESENCE_TEST_REDIS_URL not set")
	}
	opts, err := redis.ParseURL(raw)
	if err != nil {
		t.Fatal(err)
	}
	client := redis.NewClient(opts)
	defer client.Close()
	ctx := context.Background()
	id := uuid.New()
	keys := append(presenceKeys(id), "chat:presence:checkpoint:"+id.String())
	defer client.Del(ctx, keys...)
	cache := NewPresenceCache(client)
	now := time.Now().UTC().Truncate(time.Millisecond)
	for _, tc := range []struct {
		socket         string
		leave, changed bool
	}{{"tab-a", false, true}, {"tab-b", false, false}, {"tab-a", true, false}} {
		changed, err := cache.Change(ctx, id, tc.socket, now, tc.leave)
		if err != nil || changed != tc.changed {
			t.Fatalf("%+v: %v %v", tc, changed, err)
		}
	}
	states, err := cache.States(ctx, []uuid.UUID{id})
	if err != nil || !states[id].Online {
		t.Fatalf("second tab lost presence: %v %v", states, err)
	}
	if states[id].Seen.Sub(now) != 0 {
		t.Fatal("wrong heartbeat timestamp")
	}
	// Simulate a dead pod: no disconnect callback. Expired socket scores must not count.
	if err := client.ZAdd(ctx, keys[0], redis.Z{Score: float64(now.Add(-91 * time.Second).UnixMilli()), Member: "tab-b"}).Err(); err != nil {
		t.Fatal(err)
	}
	states, err = cache.States(ctx, []uuid.UUID{id})
	if err != nil || states[id].Online || states[id].Seen.IsZero() {
		t.Fatalf("stale connection still online: %v %v", states, err)
	}
	ttl := client.TTL(ctx, keys[0]).Val()
	if ttl > 180*time.Second {
		t.Fatal("socket TTL missing")
	}
	for _, want := range []bool{true, false} {
		got, err := cache.Claim(ctx, id)
		if err != nil || got != want {
			t.Fatalf("checkpoint claim: %v %v", got, err)
		}
	}
	cache.Release(ctx, id)
	if ok, err := cache.Claim(ctx, id); err != nil || !ok {
		t.Fatal("failed publish could not retry")
	}
	if _, err := cache.Change(ctx, id, "new", now, false); err != nil {
		t.Fatal(err)
	}
	if changed, err := cache.Change(ctx, id, "new", now.Add(time.Second), true); err != nil || !changed {
		t.Fatal("last disconnect failed")
	}
	// A delayed event from another pod cannot move the Redis timestamp backwards.
	cache.Change(ctx, id, "old", now.Add(-time.Minute), true)
	states, err = cache.States(ctx, []uuid.UUID{id, uuid.New()})
	if err != nil || !states[id].Seen.Equal(now.Add(time.Second)) {
		t.Fatal("timestamp regressed")
	}
}
