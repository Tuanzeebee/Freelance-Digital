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

// OAuthRepository persists oauth_identities rows (spec §2.4).
type OAuthRepository interface {
	GetByProviderUID(ctx context.Context, provider, providerUID string) (*entity.OAuthIdentity, error)
	Insert(ctx context.Context, identity *entity.OAuthIdentity) error
}

type pgOAuthRepository struct {
	db Querier
}

// NewOAuthRepository returns a Postgres-backed OAuthRepository.
func NewOAuthRepository(db Querier) OAuthRepository {
	return &pgOAuthRepository{db: db}
}

func (r *pgOAuthRepository) GetByProviderUID(ctx context.Context, provider, providerUID string) (*entity.OAuthIdentity, error) {
	var o entity.OAuthIdentity
	var email *string
	err := r.db.QueryRow(ctx, `
		SELECT id, account_id, provider, provider_uid, email, linked_at
		FROM oauth_identities
		WHERE provider = $1 AND provider_uid = $2`, provider, providerUID).
		Scan(&o.ID, &o.AccountID, &o.Provider, &o.ProviderUID, &email, &o.LinkedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgOAuthRepository.GetByProviderUID: %w", err)
	}
	o.Email = strPtr(email)
	return &o, nil
}

func (r *pgOAuthRepository) Insert(ctx context.Context, identity *entity.OAuthIdentity) error {
	if identity.ID == uuid.Nil {
		id, err := uuid.NewV7()
		if err != nil {
			return fmt.Errorf("pgOAuthRepository.Insert: id: %w", err)
		}
		identity.ID = id
	}
	if identity.LinkedAt.IsZero() {
		identity.LinkedAt = time.Now().UTC()
	}
	_, err := r.db.Exec(ctx, `
		INSERT INTO oauth_identities (id, account_id, provider, provider_uid, email, linked_at)
		VALUES ($1, $2, $3, $4, NULLIF($5,''), $6)`,
		identity.ID, identity.AccountID, identity.Provider, identity.ProviderUID, identity.Email, identity.LinkedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return ErrDuplicate
		}
		return fmt.Errorf("pgOAuthRepository.Insert: %w", err)
	}
	return nil
}
