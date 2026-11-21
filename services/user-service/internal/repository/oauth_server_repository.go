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

// OAuthServerRepository persists Prova's OAuth authorization server state (ADR-060):
// clients, authorization requests, grants (connected apps) and refresh-token families.
type OAuthServerRepository interface {
	UpsertClient(ctx context.Context, c *entity.OAuthClient) error
	ClientByClientID(ctx context.Context, clientID string) (*entity.OAuthClient, error)
	DeleteUnusedDCRClients(ctx context.Context, before time.Time) (int64, error)

	InsertAuthRequest(ctx context.Context, r *entity.OAuthAuthRequest) error
	AuthRequest(ctx context.Context, id uuid.UUID) (*entity.OAuthAuthRequest, error)
	AuthRequestForUpdate(ctx context.Context, id uuid.UUID) (*entity.OAuthAuthRequest, error)
	SetAuthRequestCode(ctx context.Context, id uuid.UUID, codeHash []byte) error
	AuthRequestByCodeHash(ctx context.Context, codeHash []byte) (*entity.OAuthAuthRequest, error)
	ApproveAuthRequest(ctx context.Context, id, account, grantID uuid.UUID, scopes []string, at time.Time) error
	DeleteAuthRequest(ctx context.Context, id uuid.UUID) error
	ConsumeAuthRequest(ctx context.Context, id uuid.UUID) (bool, error)
	DeleteExpiredAuthRequests(ctx context.Context, before time.Time) (int64, error)

	UpsertGrant(ctx context.Context, account uuid.UUID, clientID string, scopes []string, at time.Time) (uuid.UUID, error)
	Grant(ctx context.Context, id uuid.UUID) (*entity.OAuthGrant, error)
	GrantsByAccount(ctx context.Context, account uuid.UUID) ([]entity.OAuthGrant, error)
	RevokeGrant(ctx context.Context, id, account uuid.UUID, at time.Time) (bool, error)
	TouchGrant(ctx context.Context, id uuid.UUID, at time.Time) error

	InsertRefresh(ctx context.Context, t *entity.OAuthRefreshToken) error
	RefreshByHash(ctx context.Context, hash []byte) (*entity.OAuthRefreshToken, error)
	RefreshByHashForUpdate(ctx context.Context, hash []byte) (*entity.OAuthRefreshToken, error)
	RefreshByID(ctx context.Context, id uuid.UUID) (*entity.OAuthRefreshToken, error)
	MarkRotated(ctx context.Context, id uuid.UUID, at time.Time) error
	RevokeFamily(ctx context.Context, familyID uuid.UUID) (int64, error)
	RevokeFamiliesOfGrant(ctx context.Context, grantID uuid.UUID) (int64, error)
}

type pgOAuthServerRepository struct{ db Querier }

// NewOAuthServerRepository binds the repository to a pool or a transaction.
func NewOAuthServerRepository(db Querier) OAuthServerRepository {
	return &pgOAuthServerRepository{db: db}
}

func (r *pgOAuthServerRepository) UpsertClient(ctx context.Context, c *entity.OAuthClient) error {
	if c.ID == uuid.Nil {
		c.ID = uuid.New()
	}
	meta := c.Metadata
	if len(meta) == 0 {
		meta = []byte("{}")
	}
	err := r.db.QueryRow(ctx, `
		INSERT INTO oauth_clients (id, client_id, kind, name, redirect_uris, metadata, fetched_at, ttl_seconds, registered_ip_hash)
		VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, 0), $9)
		ON CONFLICT (client_id) DO UPDATE SET
			name = EXCLUDED.name, redirect_uris = EXCLUDED.redirect_uris, metadata = EXCLUDED.metadata,
			fetched_at = EXCLUDED.fetched_at, ttl_seconds = EXCLUDED.ttl_seconds
		RETURNING id, created_at`,
		c.ID, c.ClientID, c.Kind, c.Name, c.RedirectURIs, meta, c.FetchedAt, c.TTLSeconds, c.RegisteredIPHash).
		Scan(&c.ID, &c.CreatedAt)
	if err != nil {
		return fmt.Errorf("pgOAuthServerRepository.UpsertClient: %w", err)
	}
	return nil
}

func (r *pgOAuthServerRepository) ClientByClientID(ctx context.Context, clientID string) (*entity.OAuthClient, error) {
	var c entity.OAuthClient
	var ttl *int
	err := r.db.QueryRow(ctx, `
		SELECT id, client_id, kind, name, redirect_uris, metadata, fetched_at, ttl_seconds, registered_ip_hash, created_at
		FROM oauth_clients WHERE client_id = $1`, clientID).
		Scan(&c.ID, &c.ClientID, &c.Kind, &c.Name, &c.RedirectURIs, &c.Metadata, &c.FetchedAt, &ttl, &c.RegisteredIPHash, &c.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgOAuthServerRepository.ClientByClientID: %w", err)
	}
	if ttl != nil {
		c.TTLSeconds = *ttl
	}
	return &c, nil
}

// DeleteUnusedDCRClients removes self-registered clients that never got a grant.
func (r *pgOAuthServerRepository) DeleteUnusedDCRClients(ctx context.Context, before time.Time) (int64, error) {
	tag, err := r.db.Exec(ctx, `
		DELETE FROM oauth_clients c
		WHERE c.kind = 'dcr' AND c.created_at < $1
		  AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = c.client_id)`, before)
	if err != nil {
		return 0, fmt.Errorf("pgOAuthServerRepository.DeleteUnusedDCRClients: %w", err)
	}
	return tag.RowsAffected(), nil
}

const authRequestCols = `id, client_id, redirect_uri, scopes, state, nonce, response_mode, code_challenge,
	account_id, approved_scopes, grant_id, done, auth_time, created_at, expires_at`

func scanAuthRequest(row pgx.Row) (*entity.OAuthAuthRequest, error) {
	var a entity.OAuthAuthRequest
	err := row.Scan(&a.ID, &a.ClientID, &a.RedirectURI, &a.Scopes, &a.State, &a.Nonce, &a.ResponseMode, &a.CodeChallenge,
		&a.AccountID, &a.ApprovedScopes, &a.GrantID, &a.Done, &a.AuthTime, &a.CreatedAt, &a.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (r *pgOAuthServerRepository) InsertAuthRequest(ctx context.Context, a *entity.OAuthAuthRequest) error {
	_, err := r.db.Exec(ctx, `
		INSERT INTO oauth_auth_requests (id, client_id, redirect_uri, scopes, state, nonce, response_mode, code_challenge, created_at, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		a.ID, a.ClientID, a.RedirectURI, a.Scopes, a.State, a.Nonce, a.ResponseMode, a.CodeChallenge, a.CreatedAt, a.ExpiresAt)
	if err != nil {
		return fmt.Errorf("pgOAuthServerRepository.InsertAuthRequest: %w", err)
	}
	return nil
}

func (r *pgOAuthServerRepository) AuthRequest(ctx context.Context, id uuid.UUID) (*entity.OAuthAuthRequest, error) {
	a, err := scanAuthRequest(r.db.QueryRow(ctx, `SELECT `+authRequestCols+` FROM oauth_auth_requests WHERE id = $1`, id))
	if err != nil && !errors.Is(err, ErrNotFound) {
		return nil, fmt.Errorf("pgOAuthServerRepository.AuthRequest: %w", err)
	}
	return a, err
}

func (r *pgOAuthServerRepository) AuthRequestForUpdate(ctx context.Context, id uuid.UUID) (*entity.OAuthAuthRequest, error) {
	a, err := scanAuthRequest(r.db.QueryRow(ctx, `SELECT `+authRequestCols+` FROM oauth_auth_requests WHERE id = $1 FOR UPDATE`, id))
	if err != nil && !errors.Is(err, ErrNotFound) {
		return nil, fmt.Errorf("pgOAuthServerRepository.AuthRequestForUpdate: %w", err)
	}
	return a, err
}

func (r *pgOAuthServerRepository) SetAuthRequestCode(ctx context.Context, id uuid.UUID, codeHash []byte) error {
	tag, err := r.db.Exec(ctx, `UPDATE oauth_auth_requests SET code_hash = $2 WHERE id = $1 AND done`, id, codeHash)
	if err != nil {
		return fmt.Errorf("pgOAuthServerRepository.SetAuthRequestCode: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *pgOAuthServerRepository) AuthRequestByCodeHash(ctx context.Context, codeHash []byte) (*entity.OAuthAuthRequest, error) {
	a, err := scanAuthRequest(r.db.QueryRow(ctx,
		`SELECT `+authRequestCols+` FROM oauth_auth_requests WHERE code_hash = $1`, codeHash))
	if err != nil && !errors.Is(err, ErrNotFound) {
		return nil, fmt.Errorf("pgOAuthServerRepository.AuthRequestByCodeHash: %w", err)
	}
	return a, err
}

func (r *pgOAuthServerRepository) ApproveAuthRequest(ctx context.Context, id, account, grantID uuid.UUID, scopes []string, at time.Time) error {
	tag, err := r.db.Exec(ctx, `
		UPDATE oauth_auth_requests SET account_id = $2, grant_id = $3, approved_scopes = $4, done = TRUE, auth_time = $5
		WHERE id = $1 AND NOT done AND expires_at > $5`, id, account, grantID, scopes, at)
	if err != nil {
		return fmt.Errorf("pgOAuthServerRepository.ApproveAuthRequest: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *pgOAuthServerRepository) DeleteAuthRequest(ctx context.Context, id uuid.UUID) error {
	if _, err := r.db.Exec(ctx, `DELETE FROM oauth_auth_requests WHERE id = $1`, id); err != nil {
		return fmt.Errorf("pgOAuthServerRepository.DeleteAuthRequest: %w", err)
	}
	return nil
}

// ConsumeAuthRequest deletes an approved request once; false means it was already used.
func (r *pgOAuthServerRepository) ConsumeAuthRequest(ctx context.Context, id uuid.UUID) (bool, error) {
	tag, err := r.db.Exec(ctx, `DELETE FROM oauth_auth_requests WHERE id = $1 AND done`, id)
	if err != nil {
		return false, fmt.Errorf("pgOAuthServerRepository.ConsumeAuthRequest: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgOAuthServerRepository) DeleteExpiredAuthRequests(ctx context.Context, before time.Time) (int64, error) {
	tag, err := r.db.Exec(ctx, `DELETE FROM oauth_auth_requests WHERE expires_at < $1`, before)
	if err != nil {
		return 0, fmt.Errorf("pgOAuthServerRepository.DeleteExpiredAuthRequests: %w", err)
	}
	return tag.RowsAffected(), nil
}

// UpsertGrant creates the account's active grant for the client, or replaces its scopes.
func (r *pgOAuthServerRepository) UpsertGrant(ctx context.Context, account uuid.UUID, clientID string, scopes []string, at time.Time) (uuid.UUID, error) {
	var id uuid.UUID
	err := r.db.QueryRow(ctx, `
		INSERT INTO oauth_grants (account_id, client_id, scopes, created_at) VALUES ($1, $2, $3, $4)
		ON CONFLICT (account_id, client_id) WHERE revoked_at IS NULL DO UPDATE SET scopes = EXCLUDED.scopes
		RETURNING id`, account, clientID, scopes, at).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("pgOAuthServerRepository.UpsertGrant: %w", err)
	}
	return id, nil
}

const grantCols = `g.id, g.account_id, g.client_id, COALESCE(c.name, g.client_id), COALESCE(c.kind, ''), g.scopes,
	g.created_at, g.last_used_at, g.revoked_at`

func scanGrant(row pgx.Row) (*entity.OAuthGrant, error) {
	var g entity.OAuthGrant
	if err := row.Scan(&g.ID, &g.AccountID, &g.ClientID, &g.ClientName, &g.ClientKind, &g.Scopes,
		&g.CreatedAt, &g.LastUsedAt, &g.RevokedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &g, nil
}

func (r *pgOAuthServerRepository) Grant(ctx context.Context, id uuid.UUID) (*entity.OAuthGrant, error) {
	g, err := scanGrant(r.db.QueryRow(ctx, `SELECT `+grantCols+`
		FROM oauth_grants g LEFT JOIN oauth_clients c ON c.client_id = g.client_id WHERE g.id = $1`, id))
	if err != nil && !errors.Is(err, ErrNotFound) {
		return nil, fmt.Errorf("pgOAuthServerRepository.Grant: %w", err)
	}
	return g, err
}

func (r *pgOAuthServerRepository) GrantsByAccount(ctx context.Context, account uuid.UUID) ([]entity.OAuthGrant, error) {
	rows, err := r.db.Query(ctx, `SELECT `+grantCols+`
		FROM oauth_grants g LEFT JOIN oauth_clients c ON c.client_id = g.client_id
		WHERE g.account_id = $1 AND g.revoked_at IS NULL ORDER BY g.created_at DESC`, account)
	if err != nil {
		return nil, fmt.Errorf("pgOAuthServerRepository.GrantsByAccount: %w", err)
	}
	defer rows.Close()
	out := []entity.OAuthGrant{}
	for rows.Next() {
		g, err := scanGrant(rows)
		if err != nil {
			return nil, fmt.Errorf("pgOAuthServerRepository.GrantsByAccount: %w", err)
		}
		out = append(out, *g)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("pgOAuthServerRepository.GrantsByAccount: %w", err)
	}
	return out, nil
}

func (r *pgOAuthServerRepository) RevokeGrant(ctx context.Context, id, account uuid.UUID, at time.Time) (bool, error) {
	tag, err := r.db.Exec(ctx, `UPDATE oauth_grants SET revoked_at = $3
		WHERE id = $1 AND account_id = $2 AND revoked_at IS NULL`, id, account, at)
	if err != nil {
		return false, fmt.Errorf("pgOAuthServerRepository.RevokeGrant: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgOAuthServerRepository) TouchGrant(ctx context.Context, id uuid.UUID, at time.Time) error {
	if _, err := r.db.Exec(ctx, `UPDATE oauth_grants SET last_used_at = $2 WHERE id = $1`, id, at); err != nil {
		return fmt.Errorf("pgOAuthServerRepository.TouchGrant: %w", err)
	}
	return nil
}

func (r *pgOAuthServerRepository) InsertRefresh(ctx context.Context, t *entity.OAuthRefreshToken) error {
	if t.ID == uuid.Nil {
		t.ID = uuid.New()
	}
	if t.FamilyID == uuid.Nil {
		t.FamilyID = t.ID
	}
	_, err := r.db.Exec(ctx, `
		INSERT INTO oauth_refresh_tokens (id, family_id, grant_id, token_hash, parent_id, status, scopes, auth_time, family_expires_at, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		t.ID, t.FamilyID, t.GrantID, t.TokenHash, t.ParentID, t.Status, t.Scopes, t.AuthTime, t.FamilyExpiresAt, t.CreatedAt)
	if err != nil {
		return fmt.Errorf("pgOAuthServerRepository.InsertRefresh: %w", err)
	}
	return nil
}

const refreshCols = `id, family_id, grant_id, token_hash, parent_id, status, scopes, auth_time, family_expires_at, created_at, used_at`

func (r *pgOAuthServerRepository) RefreshByID(ctx context.Context, id uuid.UUID) (*entity.OAuthRefreshToken, error) {
	return r.refreshBy(ctx, `SELECT `+refreshCols+` FROM oauth_refresh_tokens WHERE id = $1`, id)
}

func (r *pgOAuthServerRepository) refreshBy(ctx context.Context, q string, arg any) (*entity.OAuthRefreshToken, error) {
	var t entity.OAuthRefreshToken
	err := r.db.QueryRow(ctx, q, arg).Scan(&t.ID, &t.FamilyID, &t.GrantID, &t.TokenHash, &t.ParentID, &t.Status,
		&t.Scopes, &t.AuthTime, &t.FamilyExpiresAt, &t.CreatedAt, &t.UsedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgOAuthServerRepository.refreshBy: %w", err)
	}
	return &t, nil
}

func (r *pgOAuthServerRepository) RefreshByHash(ctx context.Context, hash []byte) (*entity.OAuthRefreshToken, error) {
	return r.refreshBy(ctx, `SELECT `+refreshCols+` FROM oauth_refresh_tokens WHERE token_hash = $1`, hash)
}

func (r *pgOAuthServerRepository) RefreshByHashForUpdate(ctx context.Context, hash []byte) (*entity.OAuthRefreshToken, error) {
	return r.refreshBy(ctx, `SELECT `+refreshCols+` FROM oauth_refresh_tokens WHERE token_hash = $1 FOR UPDATE`, hash)
}

func (r *pgOAuthServerRepository) MarkRotated(ctx context.Context, id uuid.UUID, at time.Time) error {
	tag, err := r.db.Exec(ctx, `UPDATE oauth_refresh_tokens SET status = 'rotated', used_at = $2
		WHERE id = $1 AND status = 'active'`, id, at)
	if err != nil {
		return fmt.Errorf("pgOAuthServerRepository.MarkRotated: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *pgOAuthServerRepository) RevokeFamily(ctx context.Context, familyID uuid.UUID) (int64, error) {
	tag, err := r.db.Exec(ctx, `UPDATE oauth_refresh_tokens SET status = 'revoked'
		WHERE family_id = $1 AND status <> 'revoked'`, familyID)
	if err != nil {
		return 0, fmt.Errorf("pgOAuthServerRepository.RevokeFamily: %w", err)
	}
	return tag.RowsAffected(), nil
}

func (r *pgOAuthServerRepository) RevokeFamiliesOfGrant(ctx context.Context, grantID uuid.UUID) (int64, error) {
	tag, err := r.db.Exec(ctx, `UPDATE oauth_refresh_tokens SET status = 'revoked'
		WHERE grant_id = $1 AND status <> 'revoked'`, grantID)
	if err != nil {
		return 0, fmt.Errorf("pgOAuthServerRepository.RevokeFamiliesOfGrant: %w", err)
	}
	return tag.RowsAffected(), nil
}
