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

// ErrNotFound is returned when a lookup matches zero rows.
var ErrNotFound = errors.New("repository: not found")

// AccountRepository persists Account aggregates.
type AccountRepository interface {
	Create(ctx context.Context, a *entity.Account) error
	GetByID(ctx context.Context, id uuid.UUID) (*entity.Account, error)
	GetByEmail(ctx context.Context, email string) (*entity.Account, error)
	GetByUsername(ctx context.Context, username string) (*entity.Account, error)
	GetByWallet(ctx context.Context, wallet string) (*entity.Account, error)
	UpdateLastLogin(ctx context.Context, id uuid.UUID, at time.Time) error
	SetBanned(ctx context.Context, id uuid.UUID, banned bool, reason string, until *time.Time) error
	// Suspend moves an active account to suspended (Module 06 enforcement);
	// false when it was not active (already suspended, banned, deleted).
	Suspend(ctx context.Context, id uuid.UUID) (bool, error)

	MarkEmailVerified(ctx context.Context, id uuid.UUID, at time.Time) error
	// SyncProfileMirror keeps the legacy accounts.{username,display_name,bio,
	// avatar_url} columns in step with the Module 02 profiles row (source of
	// truth) so pre-M02 readers like /auth/me never go stale. Called in the
	// same transaction as the profile update.
	SyncProfileMirror(ctx context.Context, id uuid.UUID, username, displayName, bio, avatarURL string) error
	UpdatePasswordHash(ctx context.Context, id uuid.UUID, hash string) error
	SetFailedLogin(ctx context.Context, id uuid.UUID, count int, lockedUntil *time.Time) error
	SetPrimaryWallet(ctx context.Context, id uuid.UUID, address string) error
	SetTOTPEnabled(ctx context.Context, id uuid.UUID, enabled bool) error
	// MarkOnboarded records the first-sign-in survey as done; false when it
	// already was (a second submit, or another tab won the race).
	MarkOnboarded(ctx context.Context, id uuid.UUID, at time.Time) (bool, error)
	// RequestDeletion schedules the purge once and returns its date; first is false on a repeat.
	RequestDeletion(ctx context.Context, id uuid.UUID, requestedAt, purgeAt time.Time) (stored time.Time, first bool, err error)
	// AcceptTerms stores the accepted terms version and returns when it was first accepted.
	AcceptTerms(ctx context.Context, id uuid.UUID, version string, at time.Time) (time.Time, error)
	// MarkTourSeen adds a product tour id to tours_seen once and returns the list (ADR-052).
	MarkTourSeen(ctx context.Context, id uuid.UUID, tour string) ([]string, error)
}

type pgAccountRepository struct {
	db Querier
}

// NewAccountRepository returns a Postgres-backed AccountRepository. Accepts a
// pool for normal use or a pgx.Tx via repository.NewRepos for transactions.
func NewAccountRepository(db Querier) AccountRepository {
	return &pgAccountRepository{db: db}
}

const accountColumns = `
	id, username, email, password_hash, avatar_url, display_name, bio,
	primary_wallet, nonce, is_active, is_banned, ban_reason, ban_until,
	on_chain_banned, violation_count, stake_amount,
	status, email_verified_at, totp_enabled, failed_login_count, locked_until, token_version,
	created_at, updated_at, last_login_at, deleted_at, onboarding_completed_at, tours_seen,
	terms_accepted_version, terms_accepted_at, deletion_requested_at, deletion_purge_at`

func (r *pgAccountRepository) scan(row pgx.Row) (*entity.Account, error) {
	var a entity.Account
	var (
		username, email                           *string
		passwordHash, avatarURL, displayName, bio *string
		primaryWallet, nonce, banReason, stakeAmt *string
		banUntil, lastLogin, deletedAt            *time.Time
		emailVerifiedAt, lockedUntil, onboardedAt *time.Time
		termsVersion                              *string
	)
	err := row.Scan(
		&a.ID, &username, &email, &passwordHash, &avatarURL, &displayName, &bio,
		&primaryWallet, &nonce, &a.IsActive, &a.IsBanned, &banReason, &banUntil,
		&a.OnChainBanned, &a.ViolationCnt, &stakeAmt,
		&a.Status, &emailVerifiedAt, &a.TOTPEnabled, &a.FailedLoginCount, &lockedUntil, &a.TokenVersion,
		&a.CreatedAt, &a.UpdatedAt, &lastLogin, &deletedAt, &onboardedAt, &a.ToursSeen,
		&termsVersion, &a.TermsAcceptedAt, &a.DeletionRequestedAt, &a.DeletionPurgeAt,
	)
	if err != nil {
		return nil, err
	}
	a.Username = strPtr(username)
	a.Email = strPtr(email)
	a.PasswordHash = strPtr(passwordHash)
	a.AvatarURL = strPtr(avatarURL)
	a.DisplayName = strPtr(displayName)
	a.Bio = strPtr(bio)
	a.PrimaryWallet = strPtr(primaryWallet)
	a.Nonce = strPtr(nonce)
	a.BanReason = strPtr(banReason)
	a.StakeAmount = strPtr(stakeAmt)
	a.BanUntil = banUntil
	a.EmailVerifiedAt = emailVerifiedAt
	a.LockedUntil = lockedUntil
	a.LastLoginAt = lastLogin
	a.DeletedAt = deletedAt
	a.OnboardingCompletedAt = onboardedAt
	a.TermsAcceptedVersion = strPtr(termsVersion)
	if a.ToursSeen == nil {
		a.ToursSeen = []string{}
	}
	return &a, nil
}

func strPtr(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func (r *pgAccountRepository) Create(ctx context.Context, a *entity.Account) error {
	if a.ID == uuid.Nil {
		a.ID = uuid.New()
	}
	if a.CreatedAt.IsZero() {
		a.CreatedAt = time.Now().UTC()
	}
	if a.Status == "" {
		a.Status = entity.StatusActive
	}
	if a.TokenVersion == 0 {
		a.TokenVersion = 1
	}
	a.UpdatedAt = a.CreatedAt
	_, err := r.db.Exec(ctx, `
		INSERT INTO accounts (
			id, username, email, password_hash, display_name,
			primary_wallet, is_active, status, email_verified_at, token_version,
			created_at, updated_at
		) VALUES (
			$1, NULLIF($2,''), NULLIF($3,''), NULLIF($4,''), NULLIF($5,''),
			NULLIF($6,''), $7, $8, $9, $10, $11, $12
		)`,
		a.ID, a.Username, a.Email, a.PasswordHash, a.DisplayName,
		a.PrimaryWallet, true, a.Status, a.EmailVerifiedAt, a.TokenVersion,
		a.CreatedAt, a.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.Create: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) getBy(ctx context.Context, where string, args ...any) (*entity.Account, error) {
	q := "SELECT " + accountColumns + " FROM accounts WHERE " + where + " AND deleted_at IS NULL"
	row := r.db.QueryRow(ctx, q, args...)
	a, err := r.scan(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgAccountRepository.getBy: %w", err)
	}
	return a, nil
}

func (r *pgAccountRepository) GetByID(ctx context.Context, id uuid.UUID) (*entity.Account, error) {
	return r.getBy(ctx, "id = $1", id)
}

func (r *pgAccountRepository) GetByEmail(ctx context.Context, email string) (*entity.Account, error) {
	return r.getBy(ctx, "LOWER(email) = LOWER($1)", email)
}

func (r *pgAccountRepository) GetByUsername(ctx context.Context, username string) (*entity.Account, error) {
	return r.getBy(ctx, "LOWER(username) = LOWER($1)", username)
}

func (r *pgAccountRepository) GetByWallet(ctx context.Context, wallet string) (*entity.Account, error) {
	return r.getBy(ctx, "LOWER(primary_wallet) = LOWER($1)", wallet)
}

func (r *pgAccountRepository) UpdateLastLogin(ctx context.Context, id uuid.UUID, at time.Time) error {
	_, err := r.db.Exec(ctx,
		`UPDATE accounts SET last_login_at = $1, updated_at = NOW() WHERE id = $2`,
		at, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.UpdateLastLogin: %w", err)
	}
	return nil
}

// SetBanned writes the ban fields only. status is left alone so a ban with a
// ban_until expires by itself (ADR-036 D11, accountIsBanned) and unbanning
// never reactivates a suspended account.
func (r *pgAccountRepository) SetBanned(ctx context.Context, id uuid.UUID, banned bool, reason string, until *time.Time) error {
	_, err := r.db.Exec(ctx, `
		UPDATE accounts SET
			is_banned  = $1,
			ban_reason = NULLIF($2, ''),
			ban_until  = $3,
			updated_at = NOW()
		WHERE id = $4`,
		banned, reason, until, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.SetBanned: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) Suspend(ctx context.Context, id uuid.UUID) (bool, error) {
	tag, err := r.db.Exec(ctx, `UPDATE accounts SET status = 'suspended', updated_at = NOW()
		WHERE id = $1 AND status IN ('active','pending_profile')`, id)
	if err != nil {
		return false, fmt.Errorf("pgAccountRepository.Suspend: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgAccountRepository) MarkEmailVerified(ctx context.Context, id uuid.UUID, at time.Time) error {
	_, err := r.db.Exec(ctx, `
		UPDATE accounts SET
			email_verified_at = $1,
			status = $2,
			updated_at = NOW()
		WHERE id = $3 AND status = $4`,
		at, entity.StatusActive, id, entity.StatusPendingVerification)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.MarkEmailVerified: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) SyncProfileMirror(ctx context.Context, id uuid.UUID, username, displayName, bio, avatarURL string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE accounts SET
			username     = NULLIF($1, ''),
			display_name = NULLIF($2, ''),
			bio          = NULLIF($3, ''),
			avatar_url   = NULLIF($4, ''),
			updated_at   = NOW()
		WHERE id = $5`,
		username, displayName, bio, avatarURL, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.SyncProfileMirror: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) UpdatePasswordHash(ctx context.Context, id uuid.UUID, hash string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE accounts SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
		hash, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.UpdatePasswordHash: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) SetFailedLogin(ctx context.Context, id uuid.UUID, count int, lockedUntil *time.Time) error {
	_, err := r.db.Exec(ctx,
		`UPDATE accounts SET failed_login_count = $1, locked_until = $2, updated_at = NOW() WHERE id = $3`,
		count, lockedUntil, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.SetFailedLogin: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) SetPrimaryWallet(ctx context.Context, id uuid.UUID, address string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE accounts SET primary_wallet = NULLIF(LOWER($1),''), updated_at = NOW() WHERE id = $2`,
		address, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.SetPrimaryWallet: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) SetTOTPEnabled(ctx context.Context, id uuid.UUID, enabled bool) error {
	_, err := r.db.Exec(ctx,
		`UPDATE accounts SET totp_enabled = $1, updated_at = NOW() WHERE id = $2`,
		enabled, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.SetTOTPEnabled: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) MarkOnboarded(ctx context.Context, id uuid.UUID, at time.Time) (bool, error) {
	tag, err := r.db.Exec(ctx,
		`UPDATE accounts SET onboarding_completed_at = $2, updated_at = NOW()
		 WHERE id = $1 AND onboarding_completed_at IS NULL AND deleted_at IS NULL`,
		id, at)
	if err != nil {
		return false, fmt.Errorf("pgAccountRepository.MarkOnboarded: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgAccountRepository) RequestDeletion(ctx context.Context, id uuid.UUID, requestedAt, purgeAt time.Time) (time.Time, bool, error) {
	var stored time.Time
	err := r.db.QueryRow(ctx,
		`UPDATE accounts SET deletion_requested_at = $2, deletion_purge_at = $3, updated_at = NOW()
		 WHERE id = $1 AND deleted_at IS NULL AND deletion_purge_at IS NULL
		 RETURNING deletion_purge_at`, id, requestedAt, purgeAt).Scan(&stored)
	first := err == nil
	if errors.Is(err, pgx.ErrNoRows) {
		err = r.db.QueryRow(ctx,
			`SELECT deletion_purge_at FROM accounts WHERE id = $1 AND deleted_at IS NULL AND deletion_purge_at IS NOT NULL`,
			id).Scan(&stored)
	}
	if err != nil {
		return time.Time{}, false, fmt.Errorf("pgAccountRepository.RequestDeletion: %w", err)
	}
	return stored, first, nil
}

func (r *pgAccountRepository) AcceptTerms(ctx context.Context, id uuid.UUID, version string, at time.Time) (time.Time, error) {
	// The same version matches no row, so its first acceptance time stays.
	var stored time.Time
	err := r.db.QueryRow(ctx,
		`UPDATE accounts SET terms_accepted_version = $2::text, terms_accepted_at = $3, updated_at = NOW()
		 WHERE id = $1 AND deleted_at IS NULL AND terms_accepted_version IS DISTINCT FROM $2::text
		 RETURNING terms_accepted_at`, id, version, at).Scan(&stored)
	if errors.Is(err, pgx.ErrNoRows) {
		err = r.db.QueryRow(ctx,
			`SELECT terms_accepted_at FROM accounts WHERE id = $1 AND deleted_at IS NULL AND terms_accepted_version = $2`,
			id, version).Scan(&stored)
	}
	if err != nil {
		return time.Time{}, fmt.Errorf("pgAccountRepository.AcceptTerms: %w", err)
	}
	return stored, nil
}

func (r *pgAccountRepository) MarkTourSeen(ctx context.Context, id uuid.UUID, tour string) ([]string, error) {
	// Append only when absent; an already-seen id matches no row, so read the list instead.
	var seen []string
	err := r.db.QueryRow(ctx,
		`UPDATE accounts SET tours_seen = array_append(tours_seen, $2), updated_at = NOW()
		 WHERE id = $1 AND deleted_at IS NULL AND NOT ($2 = ANY(tours_seen))
		 RETURNING tours_seen`, id, tour).Scan(&seen)
	if errors.Is(err, pgx.ErrNoRows) {
		err = r.db.QueryRow(ctx, `SELECT tours_seen FROM accounts WHERE id = $1 AND deleted_at IS NULL`, id).Scan(&seen)
	}
	if err != nil {
		return nil, fmt.Errorf("pgAccountRepository.MarkTourSeen: %w", err)
	}
	return seen, nil
}
