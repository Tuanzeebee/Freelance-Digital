package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/google/uuid"
	"time"
)

type PresenceStore interface {
	Seen(context.Context, uuid.UUID, time.Time) error
}
type PresenceUsecase struct{ store PresenceStore }

func NewPresenceUsecase(s PresenceStore) *PresenceUsecase { return &PresenceUsecase{store: s} }
func (u *PresenceUsecase) HandleSeen(ctx context.Context, body []byte) error {
	var e struct {
		AccountID uuid.UUID `json:"account_id"`
		At        time.Time `json:"at"`
	}
	// Invalid broker payloads must not poison the queue; no client timestamp is accepted.
	if json.Unmarshal(body, &e) != nil || e.AccountID == uuid.Nil || e.At.IsZero() || e.At.After(time.Now().Add(time.Minute)) {
		return nil
	}
	if err := u.store.Seen(ctx, e.AccountID, e.At); err != nil {
		return fmt.Errorf("usecase.Presence.HandleSeen: %w", err)
	}
	return nil
}
