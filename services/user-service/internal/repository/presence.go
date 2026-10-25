package repository

import (
	"context"
	"fmt"
	"github.com/google/uuid"
	"time"
)

type PresenceRepository struct{ db Querier }

func NewPresenceRepository(db Querier) *PresenceRepository { return &PresenceRepository{db: db} }
func (r *PresenceRepository) Seen(ctx context.Context, id uuid.UUID, at time.Time) error {
	_, err := r.db.Exec(ctx, `UPDATE accounts SET last_seen_at=GREATEST(last_seen_at,$2) WHERE id=$1 AND deleted_at IS NULL AND (last_seen_at IS NULL OR last_seen_at<$2)`, id, at)
	if err != nil {
		return fmt.Errorf("repository.Presence.Seen: %w", err)
	}
	return nil
}
