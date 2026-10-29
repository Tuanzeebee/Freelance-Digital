package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// RatingSummary is the denormalized rollup exposed to other services
// (spec §3 gRPC GetRatingSummary).
type RatingSummary struct {
	AccountID   uuid.UUID `json:"account_id"`
	RatingAvg   string    `json:"rating_avg"`
	RatingCount int       `json:"rating_count"`
}

// ReviewRepository persists reviews and the review_eligibility gate
// (profile-7, §4.4).
type ReviewRepository interface {
	// InsertEligibility is idempotent (PK escrow_id): replayed
	// escrow.completed events are no-ops.
	InsertEligibility(ctx context.Context, e *entity.ReviewEligibility) error
	// GetEligibilityForUpdate locks the gate row for the review transaction.
	GetEligibilityForUpdate(ctx context.Context, escrowID uuid.UUID) (*entity.ReviewEligibility, error)
	SetReviewedFlag(ctx context.Context, escrowID uuid.UUID, side string) error
	// ListOpenEligibilityFor returns escrows the account can still review.
	ListOpenEligibilityFor(ctx context.Context, accountID uuid.UUID, now time.Time) ([]entity.ReviewEligibility, error)

	// InsertReview maps the (escrow_id, reviewer_id) unique violation to
	// ErrDuplicate.
	InsertReview(ctx context.Context, r *entity.Review) error
	ListByReviewee(ctx context.Context, revieweeID uuid.UUID, limit, offset int) ([]entity.Review, error)
	// SetHidden flips moderation state and returns the reviewee for rollup
	// recomputation.
	SetHidden(ctx context.Context, reviewID uuid.UUID, hidden bool) (uuid.UUID, error)
	// RecomputeRating rewrites profiles.rating_avg/rating_count from visible
	// reviews — call inside the same transaction as the insert/hide (§4.3).
	RecomputeRating(ctx context.Context, revieweeID uuid.UUID) error
	RatingSummaries(ctx context.Context, accountIDs []uuid.UUID) ([]RatingSummary, error)
}

type pgReviewRepository struct {
	db Querier
}

// NewReviewRepository returns a Postgres-backed ReviewRepository.
func NewReviewRepository(db Querier) ReviewRepository {
	return &pgReviewRepository{db: db}
}

func (r *pgReviewRepository) InsertEligibility(ctx context.Context, e *entity.ReviewEligibility) error {
	_, err := r.db.Exec(ctx, `
		INSERT INTO review_eligibility (escrow_id, buyer_id, seller_id, completed_at, review_deadline, currency, amount, seller_net)
		VALUES ($1, $2, $3, $4, $5, nullif($6, ''), nullif($7, '')::numeric, nullif($8, '')::numeric)
		ON CONFLICT (escrow_id) DO NOTHING`,
		e.EscrowID, e.BuyerID, e.SellerID, e.CompletedAt, e.ReviewDeadline, e.Currency, e.Amount, e.SellerNet)
	if err != nil {
		return fmt.Errorf("pgReviewRepository.InsertEligibility: %w", err)
	}
	return nil
}

const eligibilityColumns = `escrow_id, buyer_id, seller_id, completed_at, buyer_reviewed, seller_reviewed, review_deadline,COALESCE(currency,''),COALESCE(amount::text,''),COALESCE(seller_net::text,'')`

func scanEligibility(row pgx.Row) (*entity.ReviewEligibility, error) {
	var e entity.ReviewEligibility
	err := row.Scan(&e.EscrowID, &e.BuyerID, &e.SellerID, &e.CompletedAt, &e.BuyerReviewed, &e.SellerReviewed, &e.ReviewDeadline, &e.Currency, &e.Amount, &e.SellerNet)
	if err != nil {
		return nil, err
	}
	return &e, nil
}

func (r *pgReviewRepository) GetEligibilityForUpdate(ctx context.Context, escrowID uuid.UUID) (*entity.ReviewEligibility, error) {
	row := r.db.QueryRow(ctx,
		"SELECT "+eligibilityColumns+" FROM review_eligibility WHERE escrow_id = $1 FOR UPDATE", escrowID)
	e, err := scanEligibility(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgReviewRepository.GetEligibilityForUpdate: %w", err)
	}
	return e, nil
}

func (r *pgReviewRepository) SetReviewedFlag(ctx context.Context, escrowID uuid.UUID, side string) error {
	col := "buyer_reviewed"
	if side == entity.ReviewSideSeller {
		col = "seller_reviewed"
	}
	_, err := r.db.Exec(ctx,
		"UPDATE review_eligibility SET "+col+" = TRUE WHERE escrow_id = $1", escrowID)
	if err != nil {
		return fmt.Errorf("pgReviewRepository.SetReviewedFlag: %w", err)
	}
	return nil
}

func (r *pgReviewRepository) ListOpenEligibilityFor(ctx context.Context, accountID uuid.UUID, now time.Time) ([]entity.ReviewEligibility, error) {
	rows, err := r.db.Query(ctx, `
		SELECT `+eligibilityColumns+` FROM review_eligibility
		WHERE review_deadline >= $2
		  AND ((buyer_id = $1 AND NOT buyer_reviewed) OR (seller_id = $1 AND NOT seller_reviewed))
		ORDER BY completed_at DESC`, accountID, now)
	if err != nil {
		return nil, fmt.Errorf("pgReviewRepository.ListOpenEligibilityFor: %w", err)
	}
	defer rows.Close()
	var out []entity.ReviewEligibility
	for rows.Next() {
		e, err := scanEligibility(rows)
		if err != nil {
			return nil, fmt.Errorf("pgReviewRepository.ListOpenEligibilityFor scan: %w", err)
		}
		out = append(out, *e)
	}
	return out, rows.Err()
}

func (r *pgReviewRepository) InsertReview(ctx context.Context, rv *entity.Review) error {
	if rv.CreatedAt.IsZero() {
		rv.CreatedAt = time.Now().UTC()
	}
	_, err := r.db.Exec(ctx, `
		INSERT INTO reviews (id, escrow_id, reviewer_id, reviewee_id, role_of_reviewer, rating, comment, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7,''), $8)`,
		rv.ID, rv.EscrowID, rv.ReviewerID, rv.RevieweeID, rv.RoleOfReviewer, rv.Rating, rv.Comment, rv.CreatedAt)
	if isUniqueViolation(err) {
		return fmt.Errorf("pgReviewRepository.InsertReview: %w", ErrDuplicate)
	}
	if err != nil {
		return fmt.Errorf("pgReviewRepository.InsertReview: %w", err)
	}
	return nil
}

func (r *pgReviewRepository) ListByReviewee(ctx context.Context, revieweeID uuid.UUID, limit, offset int) ([]entity.Review, error) {
	rows, err := r.db.Query(ctx, `
		SELECT rv.id, rv.escrow_id, rv.reviewer_id, rv.reviewee_id, rv.role_of_reviewer,
		       rv.rating, COALESCE(rv.comment,''), rv.created_at,
		       COALESCE(p.username::text,''), COALESCE(p.display_name,'')
		FROM reviews rv
		LEFT JOIN profiles p ON p.id = rv.reviewer_id
		WHERE rv.reviewee_id = $1 AND rv.is_hidden = FALSE
		ORDER BY rv.created_at DESC
		LIMIT $2 OFFSET $3`, revieweeID, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("pgReviewRepository.ListByReviewee: %w", err)
	}
	defer rows.Close()
	var out []entity.Review
	for rows.Next() {
		var rv entity.Review
		if err := rows.Scan(&rv.ID, &rv.EscrowID, &rv.ReviewerID, &rv.RevieweeID, &rv.RoleOfReviewer,
			&rv.Rating, &rv.Comment, &rv.CreatedAt, &rv.ReviewerUsername, &rv.ReviewerDisplayName); err != nil {
			return nil, fmt.Errorf("pgReviewRepository.ListByReviewee scan: %w", err)
		}
		out = append(out, rv)
	}
	return out, rows.Err()
}

func (r *pgReviewRepository) SetHidden(ctx context.Context, reviewID uuid.UUID, hidden bool) (uuid.UUID, error) {
	var reviewee uuid.UUID
	err := r.db.QueryRow(ctx,
		`UPDATE reviews SET is_hidden = $2 WHERE id = $1 RETURNING reviewee_id`,
		reviewID, hidden).Scan(&reviewee)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("pgReviewRepository.SetHidden: %w", err)
	}
	return reviewee, nil
}

func (r *pgReviewRepository) RecomputeRating(ctx context.Context, revieweeID uuid.UUID) error {
	_, err := r.db.Exec(ctx, `
		UPDATE profiles p SET
			rating_avg   = COALESCE(agg.avg, 0),
			rating_count = COALESCE(agg.cnt, 0),
			updated_at   = NOW()
		FROM (
			SELECT ROUND(AVG(rating)::numeric, 2) AS avg, COUNT(*) AS cnt
			FROM reviews WHERE reviewee_id = $1 AND is_hidden = FALSE
		) agg
		WHERE p.id = $1`, revieweeID)
	if err != nil {
		return fmt.Errorf("pgReviewRepository.RecomputeRating: %w", err)
	}
	return nil
}

func (r *pgReviewRepository) RatingSummaries(ctx context.Context, accountIDs []uuid.UUID) ([]RatingSummary, error) {
	if len(accountIDs) == 0 {
		return nil, nil
	}
	rows, err := r.db.Query(ctx,
		`SELECT id, rating_avg::text, rating_count FROM profiles WHERE id = ANY($1)`, accountIDs)
	if err != nil {
		return nil, fmt.Errorf("pgReviewRepository.RatingSummaries: %w", err)
	}
	defer rows.Close()
	var out []RatingSummary
	for rows.Next() {
		var s RatingSummary
		if err := rows.Scan(&s.AccountID, &s.RatingAvg, &s.RatingCount); err != nil {
			return nil, fmt.Errorf("pgReviewRepository.RatingSummaries scan: %w", err)
		}
		out = append(out, s)
	}
	return out, rows.Err()
}
