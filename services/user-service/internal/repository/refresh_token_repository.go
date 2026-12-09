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

// RefreshTokenRepository persists refresh-token hashes and their rotation
// families (spec §2.3/§3.2).
type RefreshTokenRepository interface {
	Create(ctx context.Context, t *entity.RefreshToken) error
	GetByHash(ctx context.Context, tokenHash string) (*entity.RefreshToken, error)
	MarkUsed(ctx context.Context, id uuid.UUID, at time.Time) error
	// SuccessorUsed reports whether any token rotated from id was used or revoked since.
	SuccessorUsed(ctx context.Context, id uuid.UUID) (bool, error)
	Revoke(ctx context.Context, id uuid.UUID) error
	RevokeFamily(ctx context.Context, familyID uuid.UUID) error
	RevokeAllForAccount(ctx context.Context, accountID uuid.UUID) error
	// RevokeOtherFamilies signs out every session of the account but keepFamily.
	RevokeOtherFamilies(ctx context.Context, accountID, keepFamily uuid.UUID) error
}

type pgRefreshTokenRepository struct {
	db Querier
}

// NewRefreshTokenRepository returns a Postgres-backed RefreshTokenRepository.
func NewRefreshTokenRepository(db Querier) RefreshTokenRepository {
	return &pgRefreshTokenRepository{db: db}
}

func (r *pgRefreshTokenRepository) Create(ctx context.Context, t *entity.RefreshToken) error {
	if t.ID == uuid.Nil {
		t.ID = uuid.New()
	}
	if t.FamilyID == uuid.Nil {
		t.FamilyID = t.ID
	}
	if t.TokenVersion == 0 {
		t.TokenVersion = 1
	}
	if t.CreatedAt.IsZero() {
		t.CreatedAt = time.Now().UTC()
	}
	_, err := r.db.Exec(ctx, `
		INSERT INTO refresh_tokens (
			id, account_id, token_hash, family_id, prev_id, token_version,
			device_info, ip_address, user_agent, expires_at, created_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8,'')::inet, NULLIF($9,''), $10, $11)`,
		t.ID, t.AccountID, t.TokenHash, t.FamilyID, t.PrevID, t.TokenVersion,
		t.DeviceInfo, t.IPAddress, t.UserAgent, t.ExpiresAt, t.CreatedAt)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.Create: %w", err)
	}
	return nil
}

func (r *pgRefreshTokenRepository) GetByHash(ctx context.Context, tokenHash string) (*entity.RefreshToken, error) {
	var t entity.RefreshToken
	var ip, userAgent *string
	var device []byte
	err := r.db.QueryRow(ctx, `
		SELECT id, account_id, token_hash, family_id, prev_id, token_version,
		       device_info, ip_address::text, user_agent, expires_at, used_at, revoked_at, created_at
		FROM refresh_tokens
		WHERE token_hash = $1`, tokenHash).
		Scan(&t.ID, &t.AccountID, &t.TokenHash, &t.FamilyID, &t.PrevID, &t.TokenVersion,
			&device, &ip, &userAgent, &t.ExpiresAt, &t.UsedAt, &t.RevokedAt, &t.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgRefreshTokenRepository.GetByHash: %w", err)
	}
	t.DeviceInfo = device
	t.IPAddress = strPtr(ip)
	t.UserAgent = strPtr(userAgent)
	return &t, nil
}

func (r *pgRefreshTokenRepository) MarkUsed(ctx context.Context, id uuid.UUID, at time.Time) error {
	_, err := r.db.Exec(ctx,
		`UPDATE refresh_tokens SET used_at = $1 WHERE id = $2 AND used_at IS NULL`, at, id)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.MarkUsed: %w", err)
	}
	return nil
}

func (r *pgRefreshTokenRepository) SuccessorUsed(ctx context.Context, id uuid.UUID) (bool, error) {
	var used bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM refresh_tokens
			WHERE prev_id = $1 AND (used_at IS NOT NULL OR revoked_at IS NOT NULL))`, id).Scan(&used)
	if err != nil {
		return false, fmt.Errorf("pgRefreshTokenRepository.SuccessorUsed: %w", err)
	}
	return used, nil
}

func (r *pgRefreshTokenRepository) Revoke(ctx context.Context, id uuid.UUID) error {
	_, err := r.db.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`, id)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.Revoke: %w", err)
	}
	return nil
}

func (r *pgRefreshTokenRepository) RevokeFamily(ctx context.Context, familyID uuid.UUID) error {
	_, err := r.db.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = NOW()
		 WHERE family_id = $1 AND revoked_at IS NULL`, familyID)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.RevokeFamily: %w", err)
	}
	return nil
}

func (r *pgRefreshTokenRepository) RevokeAllForAccount(ctx context.Context, accountID uuid.UUID) error {
	_, err := r.db.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = NOW()
		 WHERE account_id = $1 AND revoked_at IS NULL`, accountID)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.RevokeAllForAccount: %w", err)
	}
	return nil
}

func (r *pgRefreshTokenRepository) RevokeOtherFamilies(ctx context.Context, accountID, keepFamily uuid.UUID) error {
	_, err := r.db.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = NOW()
		 WHERE account_id = $1 AND family_id <> $2 AND revoked_at IS NULL`, accountID, keepFamily)
	if err != nil {
		return fmt.Errorf("pgRefreshTokenRepository.RevokeOtherFamilies: %w", err)
	}
	return nil
}
