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

// RefreshTokenRepository persists refresh-token hashes.
type RefreshTokenRepository interface {
	Create(ctx context.Context, t *entity.RefreshToken) error
	GetByHash(ctx context.Context, tokenHash string) (*entity.RefreshToken, error)
	Revoke(ctx context.Context, id uuid.UUID) error
	RevokeAllForAccount(ctx context.Context, accountID uuid.UUID) error
}

type pgRefreshTokenRepository struct {
	pool *pgxpool.Pool
}

// NewRefreshTokenRepository returns a Postgres-backed RefreshTokenRepository.
func NewRefreshTokenRepository(pool *pgxpool.Pool) RefreshTokenRepository {
	return &pgRefreshTokenRepository{pool: pool}
}

func (r *pgRefreshTokenRepository) Create(ctx context.Context, t *entity.RefreshToken) error {
	if t.ID == uuid.Nil {
		t.ID = uuid.New()
	}
	if t.CreatedAt.IsZero() {
		t.CreatedAt = time.Now().UTC()
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO refresh_tokens (id, account_id, token_hash, device_info, ip_address, expires_at, created_at)
		VALUES ($1, $2, $3, $4, NULLIF($5,'')::inet, $6, $7)`,
		t.ID, t.AccountID, t.TokenHash, t.DeviceInfo, t.IPAddress, t.ExpiresAt, t.CreatedAt)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.Create: %w", err)
	}
	return nil
}

func (r *pgRefreshTokenRepository) GetByHash(ctx context.Context, tokenHash string) (*entity.RefreshToken, error) {
	var t entity.RefreshToken
	var ip *string
	var device []byte
	err := r.pool.QueryRow(ctx, `
		SELECT id, account_id, token_hash, device_info, ip_address::text, expires_at, revoked_at, created_at
		FROM refresh_tokens
		WHERE token_hash = $1`, tokenHash).
		Scan(&t.ID, &t.AccountID, &t.TokenHash, &device, &ip, &t.ExpiresAt, &t.RevokedAt, &t.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgRefreshTokenRepository.GetByHash: %w", err)
	}
	t.DeviceInfo = device
	t.IPAddress = strPtr(ip)
	return &t, nil
}

func (r *pgRefreshTokenRepository) Revoke(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`, id)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.Revoke: %w", err)
	}
	return nil
}

func (r *pgRefreshTokenRepository) RevokeAllForAccount(ctx context.Context, accountID uuid.UUID) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = NOW()
		 WHERE account_id = $1 AND revoked_at IS NULL`, accountID)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.RevokeAllForAccount: %w", err)
	}
	return nil
}
