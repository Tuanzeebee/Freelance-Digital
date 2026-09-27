package redisx

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"
)

// ErrTokenGone means the download token expired or ran out of uses (410).
var ErrTokenGone = errors.New("download token expired or used up")

// DownloadGrant is what a token lets its holder fetch.
type DownloadGrant struct {
	AssetID, AccountID, Reason string
}

// DownloadTokens issues short-lived, few-use download tokens. Only a hash of
// the token is stored, so a Redis dump does not leak working links.
type DownloadTokens struct {
	rdb *redis.Client
}

// NewDownloadTokens wraps a Redis client.
func NewDownloadTokens(rdb *redis.Client) *DownloadTokens { return &DownloadTokens{rdb: rdb} }

func tokenKey(token string) string {
	h := sha256.Sum256([]byte(token))
	return "asset:dl:" + hex.EncodeToString(h[:])
}

// Issue creates a token valid for ttl.
func (d *DownloadTokens) Issue(ctx context.Context, g DownloadGrant, ttl time.Duration) (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", fmt.Errorf("DownloadTokens.Issue: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	key := tokenKey(token)
	pipe := d.rdb.TxPipeline()
	pipe.HSet(ctx, key, "asset_id", g.AssetID, "account_id", g.AccountID, "reason", g.Reason, "uses", 0)
	pipe.Expire(ctx, key, ttl)
	if _, err := pipe.Exec(ctx); err != nil {
		return "", fmt.Errorf("DownloadTokens.Issue: %w", err)
	}
	return token, nil
}

// redeem counts one use atomically; nil when the token is missing or spent.
var redeem = redis.NewScript(`
if redis.call('EXISTS', KEYS[1]) == 0 then return false end
local uses = redis.call('HINCRBY', KEYS[1], 'uses', 1)
if uses > tonumber(ARGV[1]) then return false end
return redis.call('HMGET', KEYS[1], 'asset_id', 'account_id', 'reason')
`)

// Redeem spends one use of token (at most maxUses in total).
func (d *DownloadTokens) Redeem(ctx context.Context, token string, maxUses int) (*DownloadGrant, error) {
	res, err := redeem.Run(ctx, d.rdb, []string{tokenKey(token)}, strconv.Itoa(maxUses)).Slice()
	if errors.Is(err, redis.Nil) {
		return nil, ErrTokenGone
	}
	if err != nil {
		return nil, fmt.Errorf("DownloadTokens.Redeem: %w", err)
	}
	if len(res) != 3 {
		return nil, ErrTokenGone
	}
	s := func(v any) string { str, _ := v.(string); return str }
	return &DownloadGrant{AssetID: s(res[0]), AccountID: s(res[1]), Reason: s(res[2])}, nil
}

// Traffic is one asset-day of counters.
type Traffic struct {
	AssetID                                 string
	Views, Unique, PreviewClicks, BuyClicks int
}

// Tracker counts marketplace traffic per asset and day. A viewer counts once
// per event per 30 minutes (reload spam doesn't inflate numbers); unique
// viewers use HyperLogLog.
type Tracker struct {
	rdb *redis.Client
}

// NewTracker wraps a Redis client.
func NewTracker(rdb *redis.Client) *Tracker { return &Tracker{rdb: rdb} }

const trackTTL = 72 * time.Hour // long enough for the rollup to catch up

// Hit records event ("view", "preview_click", "buy_click") of viewer on asset.
func (t *Tracker) Hit(ctx context.Context, day, assetID, event, viewer string) error {
	fresh, err := t.rdb.SetNX(ctx, fmt.Sprintf("asset:trk:seen:%s:%s:%s", assetID, event, viewer), 1, 30*time.Minute).Result()
	if err != nil {
		return fmt.Errorf("Tracker.Hit: %w", err)
	}
	if !fresh {
		return nil
	}
	prefix := fmt.Sprintf("asset:trk:%s:%s:", day, assetID)
	touched := "asset:trk:" + day + ":touched"
	pipe := t.rdb.Pipeline()
	pipe.Incr(ctx, prefix+event)
	pipe.Expire(ctx, prefix+event, trackTTL)
	if event == "view" {
		pipe.PFAdd(ctx, prefix+"uv", viewer)
		pipe.Expire(ctx, prefix+"uv", trackTTL)
	}
	pipe.SAdd(ctx, touched, assetID)
	pipe.Expire(ctx, touched, trackTTL)
	if _, err := pipe.Exec(ctx); err != nil {
		return fmt.Errorf("Tracker.Hit: %w", err)
	}
	return nil
}

// Snapshot returns the absolute counters of every asset touched on day.
func (t *Tracker) Snapshot(ctx context.Context, day string) ([]Traffic, error) {
	ids, err := t.rdb.SMembers(ctx, "asset:trk:"+day+":touched").Result()
	if err != nil {
		return nil, fmt.Errorf("Tracker.Snapshot: %w", err)
	}
	out := make([]Traffic, 0, len(ids))
	for _, id := range ids {
		prefix := fmt.Sprintf("asset:trk:%s:%s:", day, id)
		vals, err := t.rdb.MGet(ctx, prefix+"view", prefix+"preview_click", prefix+"buy_click").Result()
		if err != nil {
			return nil, fmt.Errorf("Tracker.Snapshot: %w", err)
		}
		uv, err := t.rdb.PFCount(ctx, prefix+"uv").Result()
		if err != nil {
			return nil, fmt.Errorf("Tracker.Snapshot: %w", err)
		}
		n := func(v any) int { s, _ := v.(string); i, _ := strconv.Atoi(s); return i }
		out = append(out, Traffic{AssetID: id, Views: n(vals[0]), PreviewClicks: n(vals[1]), BuyClicks: n(vals[2]), Unique: int(uv)})
	}
	return out, nil
}
