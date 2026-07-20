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

// KYCRepository persists KYC submissions (profile-6, §6.4).
type KYCRepository interface {
	Insert(ctx context.Context, s *entity.KYCSubmission) error
	GetByID(ctx context.Context, id uuid.UUID) (*entity.KYCSubmission, error)
	LatestByProfile(ctx context.Context, profileID uuid.UUID) (*entity.KYCSubmission, error)
	// CountSince backs the 3-per-24h submission limit (§6.4) — DB-based so a
	// cache restart can't reset it.
	CountSince(ctx context.Context, profileID uuid.UUID, since time.Time) (int, error)
	// SetOCRResult transitions pending → ai_passed/ai_flagged. Idempotent: a
	// replayed kyc.ocr_completed hits zero rows once the status moved on.
	SetOCRResult(ctx context.Context, id uuid.UUID, result []byte, confidence float64, status string) error
	// SetReviewed finalizes approved/rejected and returns the fresh row (the
	// caller deletes the images afterwards). Idempotent like SetOCRResult.
	SetReviewed(ctx context.Context, id uuid.UUID, status string, reviewedBy uuid.UUID, reason string, at time.Time) (*entity.KYCSubmission, error)
	// ListPending pages submissions awaiting an admin decision (M11 queue).
	ListPending(ctx context.Context, limit, offset int) ([]entity.KYCSubmission, error)
}

type pgKYCRepository struct {
	db Querier
}

// NewKYCRepository returns a Postgres-backed KYCRepository.
func NewKYCRepository(db Querier) KYCRepository {
	return &pgKYCRepository{db: db}
}

const kycColumns = `
	id, profile_id, doc_type, front_key, COALESCE(back_key,''), COALESCE(selfie_key,''),
	ocr_result, ocr_confidence::float8, status, reviewed_by, COALESCE(reject_reason,''),
	submitted_at, reviewed_at, doc_hashes`

func scanKYC(row pgx.Row) (*entity.KYCSubmission, error) {
	var s entity.KYCSubmission
	err := row.Scan(
		&s.ID, &s.ProfileID, &s.DocType, &s.FrontKey, &s.BackKey, &s.SelfieKey,
		&s.OCRResult, &s.OCRConfidence, &s.Status, &s.ReviewedBy, &s.RejectReason,
		&s.SubmittedAt, &s.ReviewedAt, &s.DocHashes,
	)
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *pgKYCRepository) Insert(ctx context.Context, s *entity.KYCSubmission) error {
	if s.SubmittedAt.IsZero() {
		s.SubmittedAt = time.Now().UTC()
	}
	hashes := s.DocHashes
	if len(hashes) == 0 {
		hashes = []byte("{}")
	}
	_, err := r.db.Exec(ctx, `
		INSERT INTO kyc_submissions
			(id, profile_id, doc_type, front_key, back_key, selfie_key, status, submitted_at, doc_hashes)
		VALUES ($1, $2, $3, $4, NULLIF($5,''), NULLIF($6,''), $7, $8, $9)`,
		s.ID, s.ProfileID, s.DocType, s.FrontKey, s.BackKey, s.SelfieKey,
		entity.KYCSubPending, s.SubmittedAt, hashes)
	if err != nil {
		return fmt.Errorf("pgKYCRepository.Insert: %w", err)
	}
	s.Status = entity.KYCSubPending
	return nil
}

func (r *pgKYCRepository) getBy(ctx context.Context, where string, args ...any) (*entity.KYCSubmission, error) {
	row := r.db.QueryRow(ctx, "SELECT "+kycColumns+" FROM kyc_submissions WHERE "+where, args...)
	s, err := scanKYC(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.getBy: %w", err)
	}
	return s, nil
}

func (r *pgKYCRepository) GetByID(ctx context.Context, id uuid.UUID) (*entity.KYCSubmission, error) {
	return r.getBy(ctx, "id = $1", id)
}

func (r *pgKYCRepository) LatestByProfile(ctx context.Context, profileID uuid.UUID) (*entity.KYCSubmission, error) {
	return r.getBy(ctx, "profile_id = $1 ORDER BY submitted_at DESC LIMIT 1", profileID)
}

func (r *pgKYCRepository) CountSince(ctx context.Context, profileID uuid.UUID, since time.Time) (int, error) {
	var n int
	err := r.db.QueryRow(ctx,
		`SELECT COUNT(*) FROM kyc_submissions WHERE profile_id = $1 AND submitted_at >= $2`,
		profileID, since).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("pgKYCRepository.CountSince: %w", err)
	}
	return n, nil
}

func (r *pgKYCRepository) SetOCRResult(ctx context.Context, id uuid.UUID, result []byte, confidence float64, status string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE kyc_submissions SET ocr_result = $2, ocr_confidence = $3, status = $4
		WHERE id = $1 AND status = $5`,
		id, result, confidence, status, entity.KYCSubPending)
	if err != nil {
		return fmt.Errorf("pgKYCRepository.SetOCRResult: %w", err)
	}
	return nil
}

func (r *pgKYCRepository) SetReviewed(ctx context.Context, id uuid.UUID, status string, reviewedBy uuid.UUID, reason string, at time.Time) (*entity.KYCSubmission, error) {
	row := r.db.QueryRow(ctx, `
		UPDATE kyc_submissions SET status = $2, reviewed_by = $3, reject_reason = NULLIF($4,''), reviewed_at = $5
		WHERE id = $1 AND status IN ($6, $7, $8)
		RETURNING `+kycColumns,
		id, status, reviewedBy, reason, at,
		entity.KYCSubPending, entity.KYCSubAIPassed, entity.KYCSubAIFlagged)
	s, err := scanKYC(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound // already finalized or unknown — idempotent path
	}
	if isFKViolation(err) {
		// reviewed_by must reference a real account (M11 sends its admin id)
		return nil, fmt.Errorf("pgKYCRepository.SetReviewed: reviewer: %w", ErrInvalidRef)
	}
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.SetReviewed: %w", err)
	}
	return s, nil
}

func (r *pgKYCRepository) ListPending(ctx context.Context, limit, offset int) ([]entity.KYCSubmission, error) {
	rows, err := r.db.Query(ctx, `
		SELECT `+kycColumns+` FROM kyc_submissions
		WHERE status IN ($1, $2, $3)
		ORDER BY submitted_at
		LIMIT $4 OFFSET $5`,
		entity.KYCSubPending, entity.KYCSubAIPassed, entity.KYCSubAIFlagged, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.ListPending: %w", err)
	}
	defer rows.Close()
	var out []entity.KYCSubmission
	for rows.Next() {
		s, err := scanKYC(rows)
		if err != nil {
			return nil, fmt.Errorf("pgKYCRepository.ListPending scan: %w", err)
		}
		out = append(out, *s)
	}
	return out, rows.Err()
}
