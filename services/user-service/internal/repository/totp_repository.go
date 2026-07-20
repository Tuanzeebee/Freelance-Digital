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

// TOTPRepository persists totp_secrets and recovery_codes (spec §2.5).
type TOTPRepository interface {
	UpsertSecret(ctx context.Context, accountID uuid.UUID, secretEnc, nonce []byte) error
	GetSecret(ctx context.Context, accountID uuid.UUID) (*entity.TOTPSecret, error)
	ConfirmSecret(ctx context.Context, accountID uuid.UUID, at time.Time) error
	SetLastUsedStep(ctx context.Context, accountID uuid.UUID, step int64) error
	DeleteSecret(ctx context.Context, accountID uuid.UUID) error

	InsertRecoveryCodes(ctx context.Context, accountID uuid.UUID, hashes []string) error
	ListUnusedRecoveryCodes(ctx context.Context, accountID uuid.UUID) ([]entity.RecoveryCode, error)
	MarkRecoveryCodeUsed(ctx context.Context, id uuid.UUID, at time.Time) error
	DeleteRecoveryCodes(ctx context.Context, accountID uuid.UUID) error
}

type pgTOTPRepository struct {
	db Querier
}

// NewTOTPRepository returns a Postgres-backed TOTPRepository.
func NewTOTPRepository(db Querier) TOTPRepository {
	return &pgTOTPRepository{db: db}
}

func (r *pgTOTPRepository) UpsertSecret(ctx context.Context, accountID uuid.UUID, secretEnc, nonce []byte) error {
	// Re-running setup before confirmation replaces the pending secret.
	_, err := r.db.Exec(ctx, `
		INSERT INTO totp_secrets (account_id, secret_encrypted, nonce)
		VALUES ($1, $2, $3)
		ON CONFLICT (account_id) DO UPDATE SET
			secret_encrypted = EXCLUDED.secret_encrypted,
			nonce            = EXCLUDED.nonce,
			confirmed_at     = NULL,
			last_used_step   = NULL,
			created_at       = NOW()`,
		accountID, secretEnc, nonce)
	if err != nil {
		return fmt.Errorf("pgTOTPRepository.UpsertSecret: %w", err)
	}
	return nil
}

func (r *pgTOTPRepository) GetSecret(ctx context.Context, accountID uuid.UUID) (*entity.TOTPSecret, error) {
	var s entity.TOTPSecret
	err := r.db.QueryRow(ctx, `
		SELECT account_id, secret_encrypted, nonce, confirmed_at, last_used_step, created_at
		FROM totp_secrets WHERE account_id = $1`, accountID).
		Scan(&s.AccountID, &s.SecretEncrypted, &s.Nonce, &s.ConfirmedAt, &s.LastUsedStep, &s.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgTOTPRepository.GetSecret: %w", err)
	}
	return &s, nil
}

func (r *pgTOTPRepository) ConfirmSecret(ctx context.Context, accountID uuid.UUID, at time.Time) error {
	_, err := r.db.Exec(ctx,
		`UPDATE totp_secrets SET confirmed_at = $1 WHERE account_id = $2 AND confirmed_at IS NULL`,
		at, accountID)
	if err != nil {
		return fmt.Errorf("pgTOTPRepository.ConfirmSecret: %w", err)
	}
	return nil
}

func (r *pgTOTPRepository) SetLastUsedStep(ctx context.Context, accountID uuid.UUID, step int64) error {
	_, err := r.db.Exec(ctx,
		`UPDATE totp_secrets SET last_used_step = $1 WHERE account_id = $2`,
		step, accountID)
	if err != nil {
		return fmt.Errorf("pgTOTPRepository.SetLastUsedStep: %w", err)
	}
	return nil
}

func (r *pgTOTPRepository) DeleteSecret(ctx context.Context, accountID uuid.UUID) error {
	_, err := r.db.Exec(ctx, `DELETE FROM totp_secrets WHERE account_id = $1`, accountID)
	if err != nil {
		return fmt.Errorf("pgTOTPRepository.DeleteSecret: %w", err)
	}
	return nil
}

func (r *pgTOTPRepository) InsertRecoveryCodes(ctx context.Context, accountID uuid.UUID, hashes []string) error {
	for _, hash := range hashes {
		id, err := uuid.NewV7()
		if err != nil {
			return fmt.Errorf("pgTOTPRepository.InsertRecoveryCodes: id: %w", err)
		}
		if _, err := r.db.Exec(ctx,
			`INSERT INTO recovery_codes (id, account_id, code_hash) VALUES ($1, $2, $3)`,
			id, accountID, hash); err != nil {
			return fmt.Errorf("pgTOTPRepository.InsertRecoveryCodes: %w", err)
		}
	}
	return nil
}

func (r *pgTOTPRepository) ListUnusedRecoveryCodes(ctx context.Context, accountID uuid.UUID) ([]entity.RecoveryCode, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, account_id, code_hash, used_at
		FROM recovery_codes
		WHERE account_id = $1 AND used_at IS NULL
		ORDER BY id`, accountID)
	if err != nil {
		return nil, fmt.Errorf("pgTOTPRepository.ListUnusedRecoveryCodes: %w", err)
	}
	defer rows.Close()
	var out []entity.RecoveryCode
	for rows.Next() {
		var c entity.RecoveryCode
		if err := rows.Scan(&c.ID, &c.AccountID, &c.CodeHash, &c.UsedAt); err != nil {
			return nil, fmt.Errorf("pgTOTPRepository.ListUnusedRecoveryCodes scan: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *pgTOTPRepository) MarkRecoveryCodeUsed(ctx context.Context, id uuid.UUID, at time.Time) error {
	_, err := r.db.Exec(ctx,
		`UPDATE recovery_codes SET used_at = $1 WHERE id = $2 AND used_at IS NULL`, at, id)
	if err != nil {
		return fmt.Errorf("pgTOTPRepository.MarkRecoveryCodeUsed: %w", err)
	}
	return nil
}

func (r *pgTOTPRepository) DeleteRecoveryCodes(ctx context.Context, accountID uuid.UUID) error {
	_, err := r.db.Exec(ctx, `DELETE FROM recovery_codes WHERE account_id = $1`, accountID)
	if err != nil {
		return fmt.Errorf("pgTOTPRepository.DeleteRecoveryCodes: %w", err)
	}
	return nil
}
