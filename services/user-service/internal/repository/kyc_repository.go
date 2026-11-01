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
	SetReviewed(ctx context.Context, id uuid.UUID, d entity.KYCDecision) (*entity.KYCSubmission, error)
	// ListPending pages submissions awaiting a reviewer: clean ones first, then
	// flagged ones, each oldest first.
	ListPending(ctx context.Context, limit, offset int) ([]entity.KYCSubmission, error)
	// RejectionsSince counts rejections a user earned (not overdue ones) and the latest.
	RejectionsSince(ctx context.Context, profileID uuid.UUID, since time.Time) (int, *time.Time, error)
	// ImageReusedByOther reports a photo already submitted from another account.
	ImageReusedByOther(ctx context.Context, profileID uuid.UUID, hash string) (bool, error)
	// DocNumberOwner returns the account holding a document number, or uuid.Nil.
	DocNumberOwner(ctx context.Context, numberHMAC string) (uuid.UUID, error)
	// ClaimDocNumber gives the number to the account; false when another account holds it.
	ClaimDocNumber(ctx context.Context, numberHMAC string, profileID uuid.UUID) (bool, error)
	// IdentityOwners returns the verified accounts with this name and birth date.
	IdentityOwners(ctx context.Context, identityHMAC string) ([]uuid.UUID, error)
	// RecordIdentity notes a verified account's name and birth date. Idempotent.
	RecordIdentity(ctx context.Context, identityHMAC string, profileID uuid.UUID) error
	// ListOverdue returns submissions still undecided since before `before`.
	ListOverdue(ctx context.Context, before time.Time, limit int) ([]entity.KYCSubmission, error)
	// ListUndeleted returns decided submissions whose images may still exist.
	ListUndeleted(ctx context.Context, limit int) ([]entity.KYCSubmission, error)
	MarkImagesDeleted(ctx context.Context, id uuid.UUID, at time.Time) error

	CreateChallenge(ctx context.Context, c *entity.KYCChallenge) error
	GetChallenge(ctx context.Context, id uuid.UUID) (*entity.KYCChallenge, error)
	GetChallengeByHandoff(ctx context.Context, handoffHash string) (*entity.KYCChallenge, error)
	CountChallengesSince(ctx context.Context, profileID uuid.UUID, since time.Time) (int, error)
	// SetChallengeSelfie stores the selfie once; false when it is already taken.
	SetChallengeSelfie(ctx context.Context, id uuid.UUID, key, hash string, at time.Time) (bool, error)
	// ConsumeChallenge spends a captured challenge; false when it was already used.
	ConsumeChallenge(ctx context.Context, id uuid.UUID, at time.Time) (bool, error)
	ListStaleChallenges(ctx context.Context, before time.Time, limit int) ([]entity.KYCChallenge, error)
	DeleteChallenge(ctx context.Context, id uuid.UUID) error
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
	submitted_at, reviewed_at, doc_hashes,
	COALESCE(reject_code,''), COALESCE(verified_name,''), doc_expires_on, COALESCE(consent_version,''), consent_at,
	COALESCE(challenge_code,''), review_data, COALESCE(doc_number_hmac,''), flags, images_deleted_at`

func scanKYC(row pgx.Row) (*entity.KYCSubmission, error) {
	var s entity.KYCSubmission
	err := row.Scan(
		&s.ID, &s.ProfileID, &s.DocType, &s.FrontKey, &s.BackKey, &s.SelfieKey,
		&s.OCRResult, &s.OCRConfidence, &s.Status, &s.ReviewedBy, &s.RejectReason,
		&s.SubmittedAt, &s.ReviewedAt, &s.DocHashes,
		&s.RejectCode, &s.VerifiedName, &s.DocExpiresOn, &s.ConsentVersion, &s.ConsentAt,
		&s.ChallengeCode, &s.ReviewData, &s.DocNumberHMAC, &s.Flags, &s.ImagesDeletedAt,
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
	flags := s.Flags
	if flags == nil {
		flags = []string{}
	}
	_, err := r.db.Exec(ctx, `
		INSERT INTO kyc_submissions
			(id, profile_id, doc_type, front_key, back_key, selfie_key, status, submitted_at, doc_hashes, consent_version, consent_at,
			 challenge_code, review_data, doc_number_hmac, flags)
		VALUES ($1, $2, $3, $4, NULLIF($5,''), NULLIF($6,''), $7, $8, $9, $10, $11, $12, $13, NULLIF($14,''), $15)`,
		s.ID, s.ProfileID, s.DocType, s.FrontKey, s.BackKey, s.SelfieKey,
		entity.KYCSubPending, s.SubmittedAt, hashes, s.ConsentVersion, s.ConsentAt,
		s.ChallengeCode, s.ReviewData, s.DocNumberHMAC, flags)
	if isUniqueViolation(err) {
		// idx_kyc_one_live: a concurrent submit won the race.
		return fmt.Errorf("pgKYCRepository.Insert: %w", ErrDuplicate)
	}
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

func (r *pgKYCRepository) SetReviewed(ctx context.Context, id uuid.UUID, d entity.KYCDecision) (*entity.KYCSubmission, error) {
	var reviewer any // the sweep decides without a reviewer
	if d.ReviewedBy != uuid.Nil {
		reviewer = d.ReviewedBy
	}
	row := r.db.QueryRow(ctx, `
		UPDATE kyc_submissions SET status = $2, reviewed_by = $3, reject_reason = NULLIF($4,''), reviewed_at = $5,
			reject_code = NULLIF($6,''), verified_name = NULLIF($7,''), doc_expires_on = $8,
			doc_number_hmac = COALESCE(NULLIF($9,''), doc_number_hmac), review_data = NULL
		WHERE id = $1 AND status IN ($10, $11, $12)
		RETURNING `+kycColumns,
		id, d.Status, reviewer, d.Reason, d.At, d.RejectCode, d.VerifiedName, d.DocExpiresOn, d.DocNumberHMAC,
		entity.KYCSubPending, entity.KYCSubAIPassed, entity.KYCSubAIFlagged)
	s, err := scanKYC(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound // already finalized or unknown — idempotent path
	}
	if isFKViolation(err) {
		// reviewed_by must reference a real account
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
		ORDER BY cardinality(flags) > 0, submitted_at
		LIMIT $4 OFFSET $5`,
		entity.KYCSubPending, entity.KYCSubAIPassed, entity.KYCSubAIFlagged, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.ListPending: %w", err)
	}
	return collectKYC(rows)
}

func collectKYC(rows pgx.Rows) ([]entity.KYCSubmission, error) {
	defer rows.Close()
	var out []entity.KYCSubmission
	for rows.Next() {
		s, err := scanKYC(rows)
		if err != nil {
			return nil, fmt.Errorf("pgKYCRepository.collectKYC: %w", err)
		}
		out = append(out, *s)
	}
	return out, rows.Err()
}

func (r *pgKYCRepository) RejectionsSince(ctx context.Context, profileID uuid.UUID, since time.Time) (int, *time.Time, error) {
	var n int
	var last *time.Time
	err := r.db.QueryRow(ctx, `
		SELECT COUNT(*), MAX(reviewed_at) FROM kyc_submissions
		WHERE profile_id = $1 AND status = $2 AND reviewed_at >= $3 AND reject_code IS DISTINCT FROM $4`,
		profileID, entity.KYCSubRejected, since, entity.KYCRejectExpired).Scan(&n, &last)
	if err != nil {
		return 0, nil, fmt.Errorf("pgKYCRepository.RejectionsSince: %w", err)
	}
	return n, last, nil
}

func (r *pgKYCRepository) ImageReusedByOther(ctx context.Context, profileID uuid.UUID, hash string) (bool, error) {
	var reused bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM kyc_submissions
		 WHERE profile_id <> $1 AND (doc_hashes->>'front' = $2 OR doc_hashes->>'back' = $2))`,
		profileID, hash).Scan(&reused)
	if err != nil {
		return false, fmt.Errorf("pgKYCRepository.ImageReusedByOther: %w", err)
	}
	return reused, nil
}

func (r *pgKYCRepository) DocNumberOwner(ctx context.Context, numberHMAC string) (uuid.UUID, error) {
	var owner uuid.UUID
	err := r.db.QueryRow(ctx, `SELECT profile_id FROM kyc_doc_numbers WHERE doc_number_hmac = $1`, numberHMAC).Scan(&owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, nil
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("pgKYCRepository.DocNumberOwner: %w", err)
	}
	return owner, nil
}

func (r *pgKYCRepository) ClaimDocNumber(ctx context.Context, numberHMAC string, profileID uuid.UUID) (bool, error) {
	var owner uuid.UUID
	err := r.db.QueryRow(ctx, `
		INSERT INTO kyc_doc_numbers (doc_number_hmac, profile_id) VALUES ($1, $2)
		ON CONFLICT (doc_number_hmac) DO UPDATE SET doc_number_hmac = EXCLUDED.doc_number_hmac
		RETURNING profile_id`, numberHMAC, profileID).Scan(&owner)
	if err != nil {
		return false, fmt.Errorf("pgKYCRepository.ClaimDocNumber: %w", err)
	}
	return owner == profileID, nil
}

func (r *pgKYCRepository) IdentityOwners(ctx context.Context, identityHMAC string) ([]uuid.UUID, error) {
	rows, err := r.db.Query(ctx, `SELECT profile_id FROM kyc_identities WHERE identity_hmac = $1 ORDER BY recorded_at`, identityHMAC)
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.IdentityOwners: %w", err)
	}
	defer rows.Close()
	var owners []uuid.UUID
	for rows.Next() {
		var owner uuid.UUID
		if err := rows.Scan(&owner); err != nil {
			return nil, fmt.Errorf("pgKYCRepository.IdentityOwners: %w", err)
		}
		owners = append(owners, owner)
	}
	return owners, rows.Err()
}

func (r *pgKYCRepository) RecordIdentity(ctx context.Context, identityHMAC string, profileID uuid.UUID) error {
	_, err := r.db.Exec(ctx, `
		INSERT INTO kyc_identities (identity_hmac, profile_id) VALUES ($1, $2)
		ON CONFLICT DO NOTHING`, identityHMAC, profileID)
	if err != nil {
		return fmt.Errorf("pgKYCRepository.RecordIdentity: %w", err)
	}
	return nil
}

func (r *pgKYCRepository) ListOverdue(ctx context.Context, before time.Time, limit int) ([]entity.KYCSubmission, error) {
	rows, err := r.db.Query(ctx, `
		SELECT `+kycColumns+` FROM kyc_submissions
		WHERE status IN ($1, $2, $3) AND submitted_at < $4
		ORDER BY submitted_at LIMIT $5`,
		entity.KYCSubPending, entity.KYCSubAIPassed, entity.KYCSubAIFlagged, before, limit)
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.ListOverdue: %w", err)
	}
	return collectKYC(rows)
}

func (r *pgKYCRepository) ListUndeleted(ctx context.Context, limit int) ([]entity.KYCSubmission, error) {
	rows, err := r.db.Query(ctx, `
		SELECT `+kycColumns+` FROM kyc_submissions
		WHERE images_deleted_at IS NULL AND status IN ($1, $2)
		ORDER BY reviewed_at LIMIT $3`,
		entity.KYCSubApproved, entity.KYCSubRejected, limit)
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.ListUndeleted: %w", err)
	}
	return collectKYC(rows)
}

func (r *pgKYCRepository) MarkImagesDeleted(ctx context.Context, id uuid.UUID, at time.Time) error {
	if _, err := r.db.Exec(ctx, `UPDATE kyc_submissions SET images_deleted_at = $2 WHERE id = $1`, id, at); err != nil {
		return fmt.Errorf("pgKYCRepository.MarkImagesDeleted: %w", err)
	}
	return nil
}

const kycChallengeColumns = `
	id, profile_id, code, handoff_hash, consent_version, COALESCE(selfie_key,''), COALESCE(selfie_hash,''),
	expires_at, captured_at, used_at, created_at`

func scanChallenge(row pgx.Row) (*entity.KYCChallenge, error) {
	var c entity.KYCChallenge
	err := row.Scan(&c.ID, &c.ProfileID, &c.Code, &c.HandoffHash, &c.ConsentVersion, &c.SelfieKey, &c.SelfieHash,
		&c.ExpiresAt, &c.CapturedAt, &c.UsedAt, &c.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (r *pgKYCRepository) CreateChallenge(ctx context.Context, c *entity.KYCChallenge) error {
	_, err := r.db.Exec(ctx, `
		INSERT INTO kyc_challenges (id, profile_id, code, handoff_hash, consent_version, expires_at, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		c.ID, c.ProfileID, c.Code, c.HandoffHash, c.ConsentVersion, c.ExpiresAt, c.CreatedAt)
	if err != nil {
		return fmt.Errorf("pgKYCRepository.CreateChallenge: %w", err)
	}
	return nil
}

func (r *pgKYCRepository) challengeBy(ctx context.Context, where string, arg any) (*entity.KYCChallenge, error) {
	c, err := scanChallenge(r.db.QueryRow(ctx, "SELECT "+kycChallengeColumns+" FROM kyc_challenges WHERE "+where, arg))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.challengeBy: %w", err)
	}
	return c, nil
}

func (r *pgKYCRepository) GetChallenge(ctx context.Context, id uuid.UUID) (*entity.KYCChallenge, error) {
	return r.challengeBy(ctx, "id = $1", id)
}

func (r *pgKYCRepository) GetChallengeByHandoff(ctx context.Context, handoffHash string) (*entity.KYCChallenge, error) {
	return r.challengeBy(ctx, "handoff_hash = $1", handoffHash)
}

func (r *pgKYCRepository) CountChallengesSince(ctx context.Context, profileID uuid.UUID, since time.Time) (int, error) {
	var n int
	err := r.db.QueryRow(ctx,
		`SELECT COUNT(*) FROM kyc_challenges WHERE profile_id = $1 AND created_at >= $2`,
		profileID, since).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("pgKYCRepository.CountChallengesSince: %w", err)
	}
	return n, nil
}

func (r *pgKYCRepository) SetChallengeSelfie(ctx context.Context, id uuid.UUID, key, hash string, at time.Time) (bool, error) {
	tag, err := r.db.Exec(ctx, `
		UPDATE kyc_challenges SET selfie_key = $2, selfie_hash = $3, captured_at = $4
		WHERE id = $1 AND captured_at IS NULL AND used_at IS NULL`, id, key, hash, at)
	if err != nil {
		return false, fmt.Errorf("pgKYCRepository.SetChallengeSelfie: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgKYCRepository) ConsumeChallenge(ctx context.Context, id uuid.UUID, at time.Time) (bool, error) {
	tag, err := r.db.Exec(ctx, `
		UPDATE kyc_challenges SET used_at = $2
		WHERE id = $1 AND used_at IS NULL AND captured_at IS NOT NULL`, id, at)
	if err != nil {
		return false, fmt.Errorf("pgKYCRepository.ConsumeChallenge: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgKYCRepository) ListStaleChallenges(ctx context.Context, before time.Time, limit int) ([]entity.KYCChallenge, error) {
	rows, err := r.db.Query(ctx, `
		SELECT `+kycChallengeColumns+` FROM kyc_challenges
		WHERE expires_at < $1 ORDER BY expires_at LIMIT $2`, before, limit)
	if err != nil {
		return nil, fmt.Errorf("pgKYCRepository.ListStaleChallenges: %w", err)
	}
	defer rows.Close()
	var out []entity.KYCChallenge
	for rows.Next() {
		c, err := scanChallenge(rows)
		if err != nil {
			return nil, fmt.Errorf("pgKYCRepository.ListStaleChallenges: %w", err)
		}
		out = append(out, *c)
	}
	return out, rows.Err()
}

func (r *pgKYCRepository) DeleteChallenge(ctx context.Context, id uuid.UUID) error {
	if _, err := r.db.Exec(ctx, `DELETE FROM kyc_challenges WHERE id = $1`, id); err != nil {
		return fmt.Errorf("pgKYCRepository.DeleteChallenge: %w", err)
	}
	return nil
}
