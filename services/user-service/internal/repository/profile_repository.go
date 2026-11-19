package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// ProfileRepository persists Profile rows (Module 02). Create runs inside the
// account-creation transaction (CP0 D0) so the 1-1 invariant can never break.
type ProfileRepository interface {
	Create(ctx context.Context, p *entity.Profile) error
	GetByAccountID(ctx context.Context, id uuid.UUID) (*entity.Profile, error)
	// ListByAccountIDs reads many profiles in one query; unknown ids are absent from the map.
	ListByAccountIDs(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*entity.Profile, error)
	// GetForUpdate locks the row for the current transaction (PATCH flow).
	GetForUpdate(ctx context.Context, id uuid.UUID) (*entity.Profile, error)
	GetByUsername(ctx context.Context, username string) (*entity.Profile, error)
	SetEmailVerified(ctx context.Context, id uuid.UUID, verified bool) error
	// Update writes every user-editable field from p (merge happens in the
	// usecase under GetForUpdate).
	Update(ctx context.Context, p *entity.Profile) error
	SetAvatarKey(ctx context.Context, id uuid.UUID, key string) error
	// SetKYCStatus mirrors the submission outcome onto the profile badge
	// (§6.4 step 6) — called in the same transaction as the review.
	SetKYCStatus(ctx context.Context, id uuid.UUID, status string) error
}

type pgProfileRepository struct {
	db Querier
}

// NewProfileRepository returns a Postgres-backed ProfileRepository.
func NewProfileRepository(db Querier) ProfileRepository {
	return &pgProfileRepository{db: db}
}

const profileColumns = `
	id, username, username_changed, display_name, avatar_url, cover_url, bio,
	headline, country, languages, hourly_rate::text, rate_currency, availability,
	email_verified, kyc_status, visibility, rating_avg::text, rating_count,
	created_at, updated_at, location, timezone, contact_email, github, twitter, telegram, portfolio_url`

func (r *pgProfileRepository) scan(row pgx.Row) (*entity.Profile, error) {
	var p entity.Profile
	var (
		displayName, avatarURL, coverURL, bio *string
		headline, country, hourlyRate, avail  *string
	)
	err := row.Scan(
		&p.ID, &p.Username, &p.UsernameChanged, &displayName, &avatarURL, &coverURL, &bio,
		&headline, &country, &p.Languages, &hourlyRate, &p.RateCurrency, &avail,
		&p.EmailVerified, &p.KYCStatus, &p.Visibility, &p.RatingAvg, &p.RatingCount,
		&p.CreatedAt, &p.UpdatedAt, &p.Location, &p.Timezone, &p.ContactEmail, &p.Github, &p.Twitter, &p.Telegram, &p.PortfolioURL,
	)
	if err != nil {
		return nil, err
	}
	p.DisplayName = strPtr(displayName)
	p.AvatarURL = strPtr(avatarURL)
	p.CoverURL = strPtr(coverURL)
	p.Bio = strPtr(bio)
	p.Headline = strPtr(headline)
	p.Country = strPtr(country)
	p.HourlyRate = strPtr(hourlyRate)
	p.Availability = strPtr(avail)
	if p.Languages == nil {
		p.Languages = []string{}
	}
	return &p, nil
}

func (r *pgProfileRepository) Create(ctx context.Context, p *entity.Profile) error {
	now := time.Now().UTC()
	if p.CreatedAt.IsZero() {
		p.CreatedAt = now
	}
	p.UpdatedAt = p.CreatedAt
	if p.Visibility == "" {
		p.Visibility = entity.VisibilityPublic
	}
	if p.KYCStatus == "" {
		p.KYCStatus = entity.KYCNone
	}
	_, err := r.db.Exec(ctx, `
		INSERT INTO profiles (
			id, username, display_name, email_verified, visibility, kyc_status,
			created_at, updated_at
		) VALUES ($1, $2, NULLIF($3,''), $4, $5, $6, $7, $8)`,
		p.ID, p.Username, p.DisplayName, p.EmailVerified, p.Visibility, p.KYCStatus,
		p.CreatedAt, p.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("pgProfileRepository.Create: %w", err)
	}
	return nil
}

func (r *pgProfileRepository) getBy(ctx context.Context, where string, args ...any) (*entity.Profile, error) {
	row := r.db.QueryRow(ctx, "SELECT "+profileColumns+" FROM profiles WHERE "+where, args...)
	p, err := r.scan(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgProfileRepository.getBy: %w", err)
	}
	return p, nil
}

func (r *pgProfileRepository) GetByAccountID(ctx context.Context, id uuid.UUID) (*entity.Profile, error) {
	return r.getBy(ctx, "id = $1", id)
}

func (r *pgProfileRepository) ListByAccountIDs(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*entity.Profile, error) {
	out := make(map[uuid.UUID]*entity.Profile, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := r.db.Query(ctx, "SELECT "+profileColumns+" FROM profiles WHERE id = ANY($1)", ids)
	if err != nil {
		return nil, fmt.Errorf("pgProfileRepository.ListByAccountIDs: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		p, err := r.scan(rows)
		if err != nil {
			return nil, fmt.Errorf("pgProfileRepository.ListByAccountIDs: %w", err)
		}
		out[p.ID] = p
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("pgProfileRepository.ListByAccountIDs: %w", err)
	}
	return out, nil
}

func (r *pgProfileRepository) GetForUpdate(ctx context.Context, id uuid.UUID) (*entity.Profile, error) {
	return r.getBy(ctx, "id = $1 FOR UPDATE", id)
}

func (r *pgProfileRepository) GetByUsername(ctx context.Context, username string) (*entity.Profile, error) {
	return r.getBy(ctx, "username = $1", username) // CITEXT: case-insensitive equality
}

func (r *pgProfileRepository) Update(ctx context.Context, p *entity.Profile) error {
	_, err := r.db.Exec(ctx, `
		UPDATE profiles SET
			username         = $2,
			username_changed = $3,
			display_name     = NULLIF($4,''),
			bio              = NULLIF($5,''),
			headline         = NULLIF($6,''),
			country          = NULLIF($7,''),
			languages        = $8,
			hourly_rate      = NULLIF($9,'')::numeric,
			availability     = NULLIF($10,''),
			visibility       = $11,
location = $12,
timezone = $13,
contact_email = $14,
github = $15,
twitter = $16,
telegram = $17,
portfolio_url = $18,
			updated_at       = NOW()
		WHERE id = $1`,
		p.ID, p.Username, p.UsernameChanged, p.DisplayName, p.Bio, p.Headline,
		p.Country, p.Languages, p.HourlyRate, p.Availability, p.Visibility, p.Location, p.Timezone, p.ContactEmail, p.Github, p.Twitter, p.Telegram, p.PortfolioURL,
	)
	if isUniqueViolation(err) {
		return fmt.Errorf("pgProfileRepository.Update: %w", ErrDuplicate)
	}
	if err != nil {
		return fmt.Errorf("pgProfileRepository.Update: %w", err)
	}
	return nil
}

func (r *pgProfileRepository) SetAvatarKey(ctx context.Context, id uuid.UUID, key string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE profiles SET avatar_url = NULLIF($1,''), updated_at = NOW() WHERE id = $2`,
		key, id)
	if err != nil {
		return fmt.Errorf("pgProfileRepository.SetAvatarKey: %w", err)
	}
	return nil
}

// ErrInvalidRef is returned when a write references a row that doesn't exist
// (Postgres 23503 foreign-key violation) — caller input, not a server fault.
var ErrInvalidRef = errors.New("repository: referenced row does not exist")

// isUniqueViolation reports Postgres error 23505.
func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// isFKViolation reports Postgres error 23503.
func isFKViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23503"
}

func (r *pgProfileRepository) SetKYCStatus(ctx context.Context, id uuid.UUID, status string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE profiles SET kyc_status = $1, updated_at = NOW() WHERE id = $2`,
		status, id)
	if err != nil {
		return fmt.Errorf("pgProfileRepository.SetKYCStatus: %w", err)
	}
	return nil
}

func (r *pgProfileRepository) SetEmailVerified(ctx context.Context, id uuid.UUID, verified bool) error {
	_, err := r.db.Exec(ctx,
		`UPDATE profiles SET email_verified = $1, updated_at = NOW() WHERE id = $2`,
		verified, id)
	if err != nil {
		return fmt.Errorf("pgProfileRepository.SetEmailVerified: %w", err)
	}
	return nil
}
