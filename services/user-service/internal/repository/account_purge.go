package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// AccountPurgeRepository erases the personal data of accounts past their deletion date (ADR-055).
type AccountPurgeRepository interface {
	DuePurges(ctx context.Context, now time.Time, limit int) ([]uuid.UUID, error)
	KYCImageKeys(ctx context.Context, id uuid.UUID) ([]string, error)
	// Purge must run inside a transaction; false means there was nothing left to do.
	Purge(ctx context.Context, id uuid.UUID, now time.Time) (bool, error)
}

type pgAccountPurgeRepository struct {
	db Querier
}

// NewAccountPurgeRepository returns a Postgres-backed AccountPurgeRepository.
func NewAccountPurgeRepository(db Querier) AccountPurgeRepository {
	return &pgAccountPurgeRepository{db: db}
}

func (r *pgAccountPurgeRepository) DuePurges(ctx context.Context, now time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := r.db.Query(ctx,
		`SELECT id FROM accounts WHERE deletion_purge_at <= $1 AND deleted_at IS NULL
		 ORDER BY deletion_purge_at LIMIT $2`, now, limit)
	if err != nil {
		return nil, fmt.Errorf("pgAccountPurgeRepository.DuePurges: %w", err)
	}
	defer rows.Close()
	var out []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("pgAccountPurgeRepository.DuePurges: scan: %w", err)
		}
		out = append(out, id)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("pgAccountPurgeRepository.DuePurges: %w", err)
	}
	return out, nil
}

func (r *pgAccountPurgeRepository) KYCImageKeys(ctx context.Context, id uuid.UUID) ([]string, error) {
	rows, err := r.db.Query(ctx,
		`SELECT key FROM (
		   SELECT unnest(ARRAY[front_key, back_key, selfie_key]) AS key FROM kyc_submissions WHERE profile_id = $1
		   UNION
		   SELECT selfie_key FROM kyc_challenges WHERE profile_id = $1
		 ) k WHERE key IS NOT NULL AND key <> ''`, id)
	if err != nil {
		return nil, fmt.Errorf("pgAccountPurgeRepository.KYCImageKeys: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return nil, fmt.Errorf("pgAccountPurgeRepository.KYCImageKeys: scan: %w", err)
		}
		out = append(out, key)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("pgAccountPurgeRepository.KYCImageKeys: %w", err)
	}
	return out, nil
}

// Rows that only describe the person. Orders, cases, reviews and audit logs keep the account id;
// kyc_doc_numbers keeps only a keyed hash, for fraud checks.
var purgedByAccount = []string{
	"account_wallets", "login_history", "oauth_identities", "privy_identities", "totp_secrets",
	"recovery_codes", "refresh_tokens", "account_onboarding", "account_roles",
}

var purgedByProfile = []string{
	"profile_skills", "portfolio_items", "kyc_challenges", "kyc_identities", "kyc_submissions",
}

func (r *pgAccountPurgeRepository) Purge(ctx context.Context, id uuid.UUID, now time.Time) (bool, error) {
	alias := "deleted_" + strings.ReplaceAll(id.String(), "-", "")
	var kept uuid.UUID
	err := r.db.QueryRow(ctx,
		`UPDATE accounts SET
		   email = 'deleted+' || id::text || '@deleted.invalid', username = $2,
		   password_hash = NULL, avatar_url = NULL, display_name = NULL, bio = NULL,
		   primary_wallet = NULL, nonce = NULL, email_verified_at = NULL, totp_enabled = FALSE,
		   last_login_at = NULL, last_seen_at = NULL, tours_seen = '{}',
		   status = 'deleted', is_active = FALSE, token_version = token_version + 1,
		   deleted_at = $3, updated_at = $3
		 WHERE id = $1 AND deleted_at IS NULL AND deletion_purge_at <= $3
		 RETURNING id`, id, alias, now).Scan(&kept)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("pgAccountPurgeRepository.Purge: account: %w", err)
	}
	if _, err := r.db.Exec(ctx,
		`UPDATE profiles SET
		   username = $2, display_name = NULL, avatar_url = NULL, cover_url = NULL, bio = NULL,
		   headline = NULL, country = NULL, languages = '{}', hourly_rate = NULL, availability = NULL,
		   location = '', timezone = '', contact_email = '', github = '', twitter = '', telegram = '',
		   portfolio_url = '', email_verified = FALSE, kyc_status = 'none', visibility = 'private',
		   updated_at = $3
		 WHERE id = $1`, id, alias, now); err != nil {
		return false, fmt.Errorf("pgAccountPurgeRepository.Purge: profile: %w", err)
	}
	for _, table := range purgedByAccount {
		if _, err := r.db.Exec(ctx, "DELETE FROM "+table+" WHERE account_id = $1", id); err != nil {
			return false, fmt.Errorf("pgAccountPurgeRepository.Purge: %s: %w", table, err)
		}
	}
	for _, table := range purgedByProfile {
		if _, err := r.db.Exec(ctx, "DELETE FROM "+table+" WHERE profile_id = $1", id); err != nil {
			return false, fmt.Errorf("pgAccountPurgeRepository.Purge: %s: %w", table, err)
		}
	}
	return true, nil
}
