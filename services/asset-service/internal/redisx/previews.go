package redisx

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

// ErrPreviewKey: the preview key is unknown, expired, revoked or malformed (403 PREVIEW_TOKEN).
var ErrPreviewKey = errors.New("preview key invalid")

// PreviewGrant is what a preview page key opens (D-17 C-1): pages of one preview of one asset,
// rendered from one bundle at one attempt. The caller still re-checks the live preview row.
type PreviewGrant struct {
	AssetID     string `json:"asset_id"`
	PreviewID   string `json:"preview_id"`
	ContentHash string `json:"content_hash"`
	Attempt     int    `json:"attempt"`
	Resource    string `json:"resource"`  // pages (published) or review (owner, moderator)
	Viewer      string `json:"viewer"`    // account id, "" for a guest: access is re-checked as them
	Moderator   bool   `json:"moderator"` // issued to a moderator
	// Published is the publication a pages key was issued for (published_at, Unix ns): a key from
	// before an unpublish whose revoke failed (Redis down) cannot open the next publication.
	Published int64 `json:"published,omitempty"`
}

// PreviewKeys issues random 15-minute preview keys. Like download tokens, only a hash of the
// key is stored; each preview keeps the set of its key hashes so RevokeAll can drop them at once.
type PreviewKeys struct{ rdb *redis.Client }

// NewPreviewKeys wraps a Redis client.
func NewPreviewKeys(rdb *redis.Client) *PreviewKeys { return &PreviewKeys{rdb: rdb} }

func hashOf(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

func previewKeyKey(hash string) string      { return "asset:pv:key:" + hash }
func previewSetKey(previewID string) string { return "asset:pv:set:" + previewID }

// Issue creates a key valid for ttl and records it under its preview.
func (k *PreviewKeys) Issue(ctx context.Context, g PreviewGrant, ttl time.Duration) (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", fmt.Errorf("PreviewKeys.Issue: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	body, err := json.Marshal(g)
	if err != nil {
		return "", fmt.Errorf("PreviewKeys.Issue: %w", err)
	}
	h, set := hashOf(token), previewSetKey(g.PreviewID)
	_, err = k.rdb.TxPipelined(ctx, func(p redis.Pipeliner) error {
		p.Set(ctx, previewKeyKey(h), body, ttl)
		p.SAdd(ctx, set, h)
		p.Expire(ctx, set, ttl) // the set lives as long as its newest key
		return nil
	})
	if err != nil {
		return "", fmt.Errorf("PreviewKeys.Issue: %w", err)
	}
	return token, nil
}

// Check returns the grant of a live key; ErrPreviewKey otherwise.
func (k *PreviewKeys) Check(ctx context.Context, token string) (*PreviewGrant, error) {
	if raw, err := base64.RawURLEncoding.DecodeString(token); err != nil || len(raw) != 32 {
		return nil, ErrPreviewKey
	}
	body, err := k.rdb.Get(ctx, previewKeyKey(hashOf(token))).Bytes()
	if errors.Is(err, redis.Nil) {
		return nil, ErrPreviewKey
	}
	if err != nil {
		return nil, fmt.Errorf("PreviewKeys.Check: %w", err)
	}
	var g PreviewGrant
	if err := json.Unmarshal(body, &g); err != nil {
		return nil, ErrPreviewKey
	}
	return &g, nil
}

// RevokeAll deletes every key of a preview (disable, unpublish, delete, supersede). A key issued
// at the same moment can survive this call; page requests also re-check the preview row, which
// the revoking change has already updated.
func (k *PreviewKeys) RevokeAll(ctx context.Context, previewID uuid.UUID) error {
	set := previewSetKey(previewID.String())
	hashes, err := k.rdb.SMembers(ctx, set).Result()
	if err != nil {
		return fmt.Errorf("PreviewKeys.RevokeAll: %w", err)
	}
	keys := []string{set}
	for _, h := range hashes {
		keys = append(keys, previewKeyKey(h))
	}
	if err := k.rdb.Del(ctx, keys...).Err(); err != nil {
		return fmt.Errorf("PreviewKeys.RevokeAll: %w", err)
	}
	return nil
}
