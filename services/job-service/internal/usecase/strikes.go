package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

const maxStrikeReason = 500

// MarkFalsePositive records a moderator's finding that a file ClamAV called infected is clean (D16b): a
// reason of 1-500 characters is required, the mark is append-only and the file stops being a strike at
// once (CountStrikes skips it). The uploader is not told. Only moderators, never on their own file; a file
// that is no strike (not 'infected') is ErrInvalidState, a second mark ErrStrikeReviewed.
func (u *AttachmentUsecase) MarkFalsePositive(ctx context.Context, v Viewer, id uuid.UUID, reason string) (*entity.StrikeReview, error) {
	const op = "AttachmentUsecase.MarkFalsePositive"
	if !v.isModerator() {
		return nil, ErrForbidden
	}
	reason = strings.TrimSpace(reason)
	ch := &checker{f: map[string]string{}, publish: true}
	if ch.signed("reason", reason, 1, maxStrikeReason); len(ch.f) > 0 {
		return nil, fmt.Errorf(op+": %w", &ValidationError{Fields: ch.f})
	}
	a, err := u.store.AnyAttachment(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	switch {
	case a.UploadedBy == v.AccountID:
		return nil, ErrForbidden // nobody clears their own strike
	case a.RejectReason != "infected":
		return nil, ErrInvalidState
	}
	r := &entity.StrikeReview{ID: uuid.New(), AttachmentID: a.ID, Decision: "false_positive", Reason: reason,
		ReviewerID: v.AccountID, At: u.now()}
	err = u.store.InsertStrikeReview(ctx, r)
	if errors.Is(err, repository.ErrStrikeReviewed) {
		return nil, ErrStrikeReviewed
	}
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	return r, nil
}
