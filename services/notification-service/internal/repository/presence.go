package repository

import (
	"context"
	"fmt"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
	"strconv"
	"time"
)

// A score is the last confirmed heartbeat of one socket, shared across all pods.
// Pruning and membership changes are atomic; no process-local online flag is authoritative.
const presenceMutation = `
local now=tonumber(ARGV[1]); local cutoff=now-90000
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',cutoff)
local before=redis.call('ZCARD',KEYS[1])
if ARGV[3]=='touch' then redis.call('ZADD',KEYS[1],now,ARGV[2])
else redis.call('ZREM',KEYS[1],ARGV[2]) end
redis.call('PEXPIRE',KEYS[1],180000)
local old=tonumber(redis.call('GET',KEYS[2]) or '0')
if now>old then redis.call('SET',KEYS[2],now,'EX',604800) end
local after=redis.call('ZCARD',KEYS[1])
if (before==0 and after>0) or (before>0 and after==0) then return 1 end
return 0`

const presenceRead = `
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',tonumber(ARGV[1])-90000)
return {redis.call('ZCARD',KEYS[1]),redis.call('GET',KEYS[2]) or '0'}`

type PresenceCache struct{ client *redis.Client }

func NewPresenceCache(client *redis.Client) *PresenceCache { return &PresenceCache{client: client} }
func presenceKeys(id uuid.UUID) []string {
	base := "chat:presence:{" + id.String() + "}"
	return []string{base + ":sockets", base + ":seen"}
}
func (r *PresenceCache) Change(ctx context.Context, id uuid.UUID, connection string, at time.Time, leave bool) (bool, error) {
	op := "touch"
	if leave {
		op = "leave"
	}
	n, err := r.client.Eval(ctx, presenceMutation, presenceKeys(id), at.UnixMilli(), connection, op).Int()
	if err != nil {
		return false, fmt.Errorf("repository.Presence.Change: %w", err)
	}
	return n == 1, nil
}

func (r *PresenceCache) States(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]entity.PresenceState, error) {
	pipe := r.client.Pipeline()
	cmds := make([]*redis.Cmd, len(ids))
	for i, id := range ids {
		cmds[i] = pipe.Eval(ctx, presenceRead, presenceKeys(id), time.Now().UnixMilli())
	}
	if _, err := pipe.Exec(ctx); err != nil {
		return nil, fmt.Errorf("repository.Presence.States: %w", err)
	}
	out := make(map[uuid.UUID]entity.PresenceState, len(ids))
	for i, cmd := range cmds {
		v, err := cmd.Slice()
		if err != nil {
			return nil, fmt.Errorf("repository.Presence.States: %w", err)
		}
		ms, err := strconv.ParseInt(fmt.Sprint(v[1]), 10, 64)
		if err != nil {
			return nil, fmt.Errorf("repository.Presence.States: timestamp: %w", err)
		}
		s := entity.PresenceState{Online: v[0].(int64) > 0}
		if ms > 0 {
			s.Seen = time.UnixMilli(ms).UTC()
		}
		out[ids[i]] = s
	}
	return out, nil
}

// Only one pod checkpoints an account per minute. A failed publish releases the claim.
func (r *PresenceCache) Claim(ctx context.Context, id uuid.UUID) (bool, error) {
	ok, err := r.client.SetNX(ctx, "chat:presence:checkpoint:"+id.String(), "1", time.Minute).Result()
	if err != nil {
		return false, fmt.Errorf("repository.Presence.Claim: %w", err)
	}
	return ok, nil
}
func (r *PresenceCache) Release(ctx context.Context, id uuid.UUID) {
	r.client.Del(ctx, "chat:presence:checkpoint:"+id.String())
}

func (s *Store) PresencePeers(ctx context.Context, id uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id,CASE WHEN first_user=$1 THEN second_user ELSE first_user END FROM chat.conversations WHERE first_user=$1 OR second_user=$1`, id)
	if err != nil {
		return nil, fmt.Errorf("repository.PresencePeers: %w", err)
	}
	defer rows.Close()
	out := map[uuid.UUID]uuid.UUID{}
	for rows.Next() {
		var conversation, peer uuid.UUID
		if err := rows.Scan(&conversation, &peer); err != nil {
			return nil, fmt.Errorf("repository.PresencePeers: %w", err)
		}
		out[conversation] = peer
	}
	return out, wrapChat("PresencePeers", rows.Err())
}
