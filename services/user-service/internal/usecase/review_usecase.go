package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// profile-7 errors (§4.4 exact status mapping in the handler).
var (
	ErrReviewNotEligible      = errors.New("not eligible to review this escrow") // 403
	ErrReviewAlreadySubmitted = errors.New("review already submitted")           // 409
	ErrReviewWindowClosed     = errors.New("review window closed")               // 410
)

const maxReviewComment = 2000

// ReviewDeps wires ReviewUsecase.
type ReviewDeps struct {
	Reviews  repository.ReviewRepository
	Profiles repository.ProfileRepository
	Tx       repository.Tx
	// Window is D3: how long after escrow completion a review may be created.
	Window time.Duration
}

// ReviewUsecase implements profile-7: the eligibility gate, rating rollup and
// the escrow.completed / moderation.review_hidden consumers.
type ReviewUsecase struct {
	reviews  repository.ReviewRepository
	profiles repository.ProfileRepository
	tx       repository.Tx
	window   time.Duration
	now      func() time.Time
}

// NewReviewUsecase builds a ReviewUsecase.
func NewReviewUsecase(d ReviewDeps) *ReviewUsecase {
	if d.Window <= 0 {
		d.Window = 14 * 24 * time.Hour // D3 default
	}
	return &ReviewUsecase{
		reviews: d.Reviews, profiles: d.Profiles, tx: d.Tx, window: d.Window,
		now: func() time.Time { return time.Now().UTC() },
	}
}

// CreateReview enforces the §4.4 gate — nothing from the client is trusted
// beyond {escrow_id, rating, comment}:
//  1. escrow_id must exist in review_eligibility (escrow.completed happened)
//  2. the caller must be that escrow's buyer or seller
//  3. their side must not have reviewed yet
//  4. now() must be within the review window
//
// Insert, reviewed-flag, rating rollup and the outbox event share ONE
// transaction (§4.3: the rollup is read immediately, no eventual consistency).
func (u *ReviewUsecase) CreateReview(ctx context.Context, reviewerID, escrowID uuid.UUID, rating int16, comment string) (*entity.Review, error) {
	if rating < 1 || rating > 5 {
		return nil, fmt.Errorf("%w: rating must be 1-5", ErrValidation)
	}
	if len([]rune(comment)) > maxReviewComment {
		return nil, fmt.Errorf("%w: comment over %d chars", ErrValidation, maxReviewComment)
	}
	if escrowID == uuid.Nil {
		return nil, ErrReviewNotEligible
	}

	var created *entity.Review
	err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
		e, err := r.Reviews.GetEligibilityForUpdate(ctx, escrowID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrReviewNotEligible // gate 1
		}
		if err != nil {
			return fmt.Errorf("load eligibility: %w", err)
		}

		var side string
		var reviewee uuid.UUID
		switch reviewerID { // gate 2
		case e.BuyerID:
			side, reviewee = entity.ReviewSideBuyer, e.SellerID
		case e.SellerID:
			side, reviewee = entity.ReviewSideSeller, e.BuyerID
		default:
			return ErrReviewNotEligible
		}
		if (side == entity.ReviewSideBuyer && e.BuyerReviewed) ||
			(side == entity.ReviewSideSeller && e.SellerReviewed) { // gate 3
			return ErrReviewAlreadySubmitted
		}
		if u.now().After(e.ReviewDeadline) { // gate 4
			return ErrReviewWindowClosed
		}

		id, err := uuid.NewV7()
		if err != nil {
			return fmt.Errorf("review id: %w", err)
		}
		rv := &entity.Review{
			ID: id, EscrowID: escrowID, ReviewerID: reviewerID, RevieweeID: reviewee,
			RoleOfReviewer: side, Rating: rating, Comment: comment, CreatedAt: u.now(),
		}
		if err := r.Reviews.InsertReview(ctx, rv); err != nil {
			if errors.Is(err, repository.ErrDuplicate) {
				return ErrReviewAlreadySubmitted // race backstop (unique escrow+reviewer)
			}
			return err
		}
		if err := r.Reviews.SetReviewedFlag(ctx, escrowID, side); err != nil {
			return err
		}
		if err := r.Reviews.RecomputeRating(ctx, reviewee); err != nil {
			return err
		}
		if err := r.Outbox.Insert(ctx, "profile.review_created", map[string]any{
			"reviewee_id": reviewee, "rating": rating, "escrow_id": escrowID, "at": u.now(),
		}); err != nil {
			return err
		}
		created = rv
		return nil
	})
	if err != nil {
		return nil, err
	}
	return created, nil
}

// ListMyEligibility returns escrows the caller may still review.
func (u *ReviewUsecase) ListMyEligibility(ctx context.Context, accountID uuid.UUID) ([]entity.ReviewEligibility, error) {
	out, err := u.reviews.ListOpenEligibilityFor(ctx, accountID, u.now())
	if err != nil {
		return nil, fmt.Errorf("ReviewUsecase.ListMyEligibility: %w", err)
	}
	if out == nil {
		out = []entity.ReviewEligibility{}
	}
	return out, nil
}

// ListReviews resolves a username and returns its visible reviews. Visibility
// follows §4.2: a private profile 404s for everyone but its owner.
func (u *ReviewUsecase) ListReviews(ctx context.Context, username string, viewerID uuid.UUID, limit, offset int) ([]entity.Review, error) {
	p, err := u.profiles.GetByUsername(ctx, username)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrProfileNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("ReviewUsecase.ListReviews: %w", err)
	}
	if p.Visibility == entity.VisibilityPrivate && viewerID != p.ID {
		return nil, ErrProfileNotFound
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	out, err := u.reviews.ListByReviewee(ctx, p.ID, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("ReviewUsecase.ListReviews: %w", err)
	}
	if out == nil {
		out = []entity.Review{}
	}
	return out, nil
}

// RatingSummary serves other services (spec §3 GetRatingSummary — internal
// HTTP until a gRPC stack exists).
func (u *ReviewUsecase) RatingSummary(ctx context.Context, accountIDs []uuid.UUID) ([]repository.RatingSummary, error) {
	out, err := u.reviews.RatingSummaries(ctx, accountIDs)
	if err != nil {
		return nil, fmt.Errorf("ReviewUsecase.RatingSummary: %w", err)
	}
	return out, nil
}

// ---- event consumers (§5) ----

// EscrowCompletedEvent is the M05 contract (02 spec §12): all five fields are
// required for the gate + portfolio to work.
type EscrowCompletedEvent struct {
	Currency    string    `json:"currency"`
	Amount      string    `json:"amount"`
	SellerNet   string    `json:"seller_net"`
	EscrowID    uuid.UUID `json:"escrow_id"`
	BuyerID     uuid.UUID `json:"buyer_id"`
	SellerID    uuid.UUID `json:"seller_id"`
	AssetID     uuid.UUID `json:"asset_id"`
	CompletedAt time.Time `json:"completed_at"`
}

// HandleEscrowCompleted opens the review gate and materializes the seller's
// asset_sold portfolio row — idempotent (PK escrow_id / partial unique index),
// so redelivered events are no-ops.
func (u *ReviewUsecase) HandleEscrowCompleted(ctx context.Context, body []byte) error {
	var evt EscrowCompletedEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return fmt.Errorf("HandleEscrowCompleted: decode: %w", err)
	}
	if evt.EscrowID == uuid.Nil || evt.BuyerID == uuid.Nil || evt.SellerID == uuid.Nil {
		return fmt.Errorf("HandleEscrowCompleted: missing ids in payload (M05 contract §12)")
	}
	if err := validateEscrowAmounts(evt); err != nil {
		return err
	}
	if evt.CompletedAt.IsZero() {
		evt.CompletedAt = u.now()
	}

	return u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Reviews.InsertEligibility(ctx, &entity.ReviewEligibility{
			EscrowID: evt.EscrowID, BuyerID: evt.BuyerID, SellerID: evt.SellerID, Currency: evt.Currency, Amount: evt.Amount, SellerNet: evt.SellerNet,
			CompletedAt: evt.CompletedAt, ReviewDeadline: evt.CompletedAt.Add(u.window),
		}); err != nil {
			return err
		}
		var assetID *uuid.UUID
		if evt.AssetID != uuid.Nil {
			assetID = &evt.AssetID
		}
		occurred := evt.CompletedAt
		if err := r.Portfolio.Insert(ctx, &entity.PortfolioItem{
			ProfileID: evt.SellerID, Kind: entity.PortfolioAssetSold,
			AssetID: assetID, OccurredAt: &occurred,
		}); err != nil {
			return err
		}
		return nil
	})
}

// ReviewHiddenEvent is the M10 moderation contract.
type ReviewHiddenEvent struct {
	ReviewID uuid.UUID `json:"review_id"`
	Hidden   *bool     `json:"hidden,omitempty"` // absent = true
}

// HandleReviewHidden flips moderation state and recomputes the reviewee's
// rollup in the same transaction (§4.3). Unknown review ids are logged and
// acked — the event may be a replay.
func (u *ReviewUsecase) HandleReviewHidden(ctx context.Context, body []byte) error {
	var evt ReviewHiddenEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return fmt.Errorf("HandleReviewHidden: decode: %w", err)
	}
	if evt.ReviewID == uuid.Nil {
		return fmt.Errorf("HandleReviewHidden: missing review_id")
	}
	hidden := true
	if evt.Hidden != nil {
		hidden = *evt.Hidden
	}

	err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
		reviewee, err := r.Reviews.SetHidden(ctx, evt.ReviewID, hidden)
		if err != nil {
			return err
		}
		return r.Reviews.RecomputeRating(ctx, reviewee)
	})
	if errors.Is(err, repository.ErrNotFound) {
		log.Printf("review_hidden: unknown review %s — acked", evt.ReviewID)
		return nil
	}
	return err
}
