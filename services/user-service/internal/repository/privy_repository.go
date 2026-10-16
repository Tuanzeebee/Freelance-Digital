package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// PrivyRepository persists privy_identities rows (ADR-010 §3.2).
type PrivyRepository interface {
	GetByDID(ctx context.Context, did string) (*entity.PrivyIdentity, error)
	GetByAccount(ctx context.Context, accountID uuid.UUID) (*entity.PrivyIdentity, error)
	// Insert returns ErrDuplicate when the DID or the account is already linked.
	Insert(ctx context.Context, p *entity.PrivyIdentity) error
	UpdateSnapshot(ctx context.Context, accountID uuid.UUID, contactEmail string, methods []entity.LinkedMethod, at time.Time) error
}

type pgPrivyRepository struct {
	db Querier
}

// NewPrivyRepository returns a Postgres-backed PrivyRepository.
func NewPrivyRepository(db Querier) PrivyRepository {
	return &pgPrivyRepository{db: db}
}

const privySelect = `
	SELECT account_id, privy_did, contact_email, linked_methods, synced_at
	FROM privy_identities `

func (r *pgPrivyRepository) GetByDID(ctx context.Context, did string) (*entity.PrivyIdentity, error) {
	p, err := r.scanOne(ctx, privySelect+`WHERE privy_did = $1`, did)
	if err != nil {
		return nil, fmt.Errorf("pgPrivyRepository.GetByDID: %w", err)
	}
	return p, nil
}

func (r *pgPrivyRepository) GetByAccount(ctx context.Context, accountID uuid.UUID) (*entity.PrivyIdentity, error) {
	p, err := r.scanOne(ctx, privySelect+`WHERE account_id = $1`, accountID)
	if err != nil {
		return nil, fmt.Errorf("pgPrivyRepository.GetByAccount: %w", err)
	}
	return p, nil
}

// scanOne maps no-rows to ErrNotFound; callers wrap with %w so errors.Is works.
func (r *pgPrivyRepository) scanOne(ctx context.Context, sql string, arg any) (*entity.PrivyIdentity, error) {
	var p entity.PrivyIdentity
	var email *string
	var methods []byte
	err := r.db.QueryRow(ctx, sql, arg).Scan(&p.AccountID, &p.DID, &email, &methods, &p.SyncedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	p.ContactEmail = strPtr(email)
	if err := json.Unmarshal(methods, &p.LinkedMethods); err != nil {
		return nil, fmt.Errorf("linked_methods: %w", err)
	}
	return &p, nil
}

func marshalMethods(m []entity.LinkedMethod) ([]byte, error) {
	if m == nil {
		m = []entity.LinkedMethod{} // store [] not null (column is NOT NULL)
	}
	return json.Marshal(m)
}

func (r *pgPrivyRepository) Insert(ctx context.Context, p *entity.PrivyIdentity) error {
	methods, err := marshalMethods(p.LinkedMethods)
	if err != nil {
		return fmt.Errorf("pgPrivyRepository.Insert: marshal: %w", err)
	}
	if p.SyncedAt.IsZero() {
		p.SyncedAt = time.Now().UTC()
	}
	_, err = r.db.Exec(ctx, `
		INSERT INTO privy_identities (account_id, privy_did, contact_email, linked_methods, synced_at)
		VALUES ($1, $2, NULLIF($3,''), $4, $5)`,
		p.AccountID, p.DID, p.ContactEmail, methods, p.SyncedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return ErrDuplicate
		}
		return fmt.Errorf("pgPrivyRepository.Insert: %w", err)
	}
	return nil
}

func (r *pgPrivyRepository) UpdateSnapshot(ctx context.Context, accountID uuid.UUID, contactEmail string, methods []entity.LinkedMethod, at time.Time) error {
	raw, err := marshalMethods(methods)
	if err != nil {
		return fmt.Errorf("pgPrivyRepository.UpdateSnapshot: marshal: %w", err)
	}
	tag, err := r.db.Exec(ctx, `
		UPDATE privy_identities
		SET contact_email = NULLIF($2,''), linked_methods = $3, synced_at = $4
		WHERE account_id = $1`, accountID, contactEmail, raw, at)
	if err != nil {
		return fmt.Errorf("pgPrivyRepository.UpdateSnapshot: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("pgPrivyRepository.UpdateSnapshot: %w", ErrNotFound)
	}
	return nil
}
