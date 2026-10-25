package usecase

import (
	"context"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"log"
	"time"
)

type PresenceCache interface {
	Change(context.Context, uuid.UUID, string, time.Time, bool) (bool, error)
	States(context.Context, []uuid.UUID) (map[uuid.UUID]entity.PresenceState, error)
	Claim(context.Context, uuid.UUID) (bool, error)
	Release(context.Context, uuid.UUID)
}
type PresencePeers interface {
	PresencePeers(context.Context, uuid.UUID) (map[uuid.UUID]uuid.UUID, error)
}
type PresencePublisher interface {
	ChatPusher
	PresenceSeen(context.Context, uuid.UUID, time.Time) error
}
type PresenceUsecase struct {
	cache PresenceCache
	peers PresencePeers
	push  PresencePublisher
}

func NewPresenceUsecase(c PresenceCache, s PresencePeers, p PresencePublisher) *PresenceUsecase {
	return &PresenceUsecase{c, s, p}
}
func (u *PresenceUsecase) Change(id uuid.UUID, connection string, leave bool) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	at := time.Now().UTC()
	changed, err := u.cache.Change(ctx, id, connection, at, leave)
	if err != nil {
		log.Printf("presence unavailable: %v", err)
		return
	}
	claim, err := u.cache.Claim(ctx, id)
	if err != nil {
		log.Printf("presence checkpoint unavailable: %v", err)
	}
	if claim || leave {
		if err := u.push.PresenceSeen(ctx, id, at); err != nil {
			if claim {
				u.cache.Release(ctx, id)
			}
			log.Printf("presence checkpoint failed: %v", err)
		}
	}
	if changed {
		peers, err := u.peers.PresencePeers(ctx, id)
		if err != nil {
			log.Printf("presence fanout failed: %v", err)
			return
		}
		for conversation, peer := range peers {
			u.push.ChatChanged(ctx, peer, conversation)
		}
	}
}
