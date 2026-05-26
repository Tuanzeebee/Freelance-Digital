package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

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
}

type pgAccountRepository struct {
	pool *pgxpool.Pool
}

// NewAccountRepository returns a Postgres-backed AccountRepository.
func NewAccountRepository(pool *pgxpool.Pool) AccountRepository {
	return &pgAccountRepository{pool: pool}
}

const accountColumns = `
	id, username, email, password_hash, avatar_url, display_name, bio,
	primary_wallet, nonce, is_active, is_banned, ban_reason, ban_until,
	on_chain_banned, violation_count, stake_amount,
	created_at, updated_at, last_login_at, deleted_at`

func (r *pgAccountRepository) scan(row pgx.Row) (*entity.Account, error) {
	var a entity.Account
	var (
		passwordHash, avatarURL, displayName, bio  *string
		primaryWallet, nonce, banReason, stakeAmt  *string
		banUntil, lastLogin, deletedAt             *time.Time
	)
	err := row.Scan(
		&a.ID, &a.Username, &a.Email, &passwordHash, &avatarURL, &displayName, &bio,
		&primaryWallet, &nonce, &a.IsActive, &a.IsBanned, &banReason, &banUntil,
		&a.OnChainBanned, &a.ViolationCnt, &stakeAmt,
		&a.CreatedAt, &a.UpdatedAt, &lastLogin, &deletedAt,
	)
	if err != nil {
		return nil, err
	}
	a.PasswordHash = strPtr(passwordHash)
	a.AvatarURL = strPtr(avatarURL)
	a.DisplayName = strPtr(displayName)
	a.Bio = strPtr(bio)
	a.PrimaryWallet = strPtr(primaryWallet)
	a.Nonce = strPtr(nonce)
	a.BanReason = strPtr(banReason)
	a.StakeAmount = strPtr(stakeAmt)
	a.BanUntil = banUntil
	a.LastLoginAt = lastLogin
	a.DeletedAt = deletedAt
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
	a.UpdatedAt = a.CreatedAt
	_, err := r.pool.Exec(ctx, `
		INSERT INTO accounts (
			id, username, email, password_hash, display_name,
			primary_wallet, is_active, created_at, updated_at
		) VALUES ($1, $2, $3, NULLIF($4,''), NULLIF($5,''), NULLIF($6,''), $7, $8, $9)`,
		a.ID, a.Username, a.Email, a.PasswordHash, a.DisplayName,
		a.PrimaryWallet, true, a.CreatedAt, a.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.Create: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) getBy(ctx context.Context, where string, args ...any) (*entity.Account, error) {
	q := "SELECT " + accountColumns + " FROM accounts WHERE " + where + " AND deleted_at IS NULL"
	row := r.pool.QueryRow(ctx, q, args...)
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
	_, err := r.pool.Exec(ctx,
		`UPDATE accounts SET last_login_at = $1, updated_at = NOW() WHERE id = $2`,
		at, id)
	if err != nil {
		return fmt.Errorf("pgAccountRepository.UpdateLastLogin: %w", err)
	}
	return nil
}

func (r *pgAccountRepository) SetBanned(ctx context.Context, id uuid.UUID, banned bool, reason string, until *time.Time) error {
	_, err := r.pool.Exec(ctx, `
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
