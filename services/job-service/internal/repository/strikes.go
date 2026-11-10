package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// ErrStrikeReviewed: the file already has a false positive mark (UNIQUE attachment_id).
var ErrStrikeReviewed = errors.New("repository: strike already reviewed")

// AnyAttachment reads one attachment by id alone, removed ones included: a removed malicious file is
// still a strike.
func (s *Store) AnyAttachment(ctx context.Context, id uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(s.pool.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments WHERE id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("Store.AnyAttachment: %w", err)
	}
	return a, nil
}

// InsertStrikeReview appends a false positive mark; a second mark of the same file is ErrStrikeReviewed.
func (s *Store) InsertStrikeReview(ctx context.Context, r *entity.StrikeReview) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO job.strike_reviews (id, attachment_id, decision, reason, reviewer_id, at)
		VALUES ($1,$2,$3,$4,$5,$6)`, r.ID, r.AttachmentID, r.Decision, r.Reason, r.ReviewerID, r.At)
	var pe *pgconn.PgError
	if errors.As(err, &pe) && pe.Code == "23505" {
		return ErrStrikeReviewed
	}
	if err != nil {
		return fmt.Errorf("Store.InsertStrikeReview: %w", err)
	}
	return nil
}
