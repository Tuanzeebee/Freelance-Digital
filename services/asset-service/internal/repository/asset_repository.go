package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// ErrNotFound is returned when a lookup matches zero rows.
var ErrNotFound = errors.New("repository: not found")

// AssetRepository persists asset metadata to PostgreSQL.
type AssetRepository interface {
	Create(ctx context.Context, a *entity.Asset) error
	GetByID(ctx context.Context, id uuid.UUID) (*entity.Asset, error)
	GetByContentHash(ctx context.Context, hash string) (*entity.Asset, error)
}

type pgAssetRepository struct {
	pool *pgxpool.Pool
}

// NewAssetRepository returns a Postgres-backed AssetRepository.
func NewAssetRepository(pool *pgxpool.Pool) AssetRepository {
	return &pgAssetRepository{pool: pool}
}

const assetColumns = `
	id, owner_id, content_hash, cid, title, status, version, parent_hash,
	size_bytes, file_count, created_at, updated_at, deleted_at`

func (r *pgAssetRepository) scan(row pgx.Row) (*entity.Asset, error) {
	var a entity.Asset
	var cid, title, parentHash *string
	err := row.Scan(
		&a.ID, &a.OwnerID, &a.ContentHash, &cid, &title, &a.Status, &a.Version,
		&parentHash, &a.SizeBytes, &a.FileCount, &a.CreatedAt, &a.UpdatedAt, &a.DeletedAt,
	)
	if err != nil {
		return nil, err
	}
	a.CID = strPtr(cid)
	a.Title = strPtr(title)
	a.ParentHash = strPtr(parentHash)
	return &a, nil
}

func strPtr(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func (r *pgAssetRepository) Create(ctx context.Context, a *entity.Asset) error {
	if a.ID == uuid.Nil {
		a.ID = uuid.New()
	}
	if a.CreatedAt.IsZero() {
		a.CreatedAt = time.Now().UTC()
	}
	a.UpdatedAt = a.CreatedAt
	if a.Status == "" {
		a.Status = entity.StatusPending
	}
	if a.Version == 0 {
		a.Version = 1
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO assets (
			id, owner_id, content_hash, cid, title, status, version,
			parent_hash, size_bytes, file_count, created_at, updated_at
		) VALUES ($1, $2, $3, NULLIF($4,''), NULLIF($5,''), $6, $7,
		          NULLIF($8,''), $9, $10, $11, $12)`,
		a.ID, a.OwnerID, a.ContentHash, a.CID, a.Title, a.Status, a.Version,
		a.ParentHash, a.SizeBytes, a.FileCount, a.CreatedAt, a.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("pgAssetRepository.Create: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) getBy(ctx context.Context, where string, args ...any) (*entity.Asset, error) {
	q := "SELECT " + assetColumns + " FROM assets WHERE " + where + " AND deleted_at IS NULL"
	row := r.pool.QueryRow(ctx, q, args...)
	a, err := r.scan(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.getBy: %w", err)
	}
	return a, nil
}

func (r *pgAssetRepository) GetByID(ctx context.Context, id uuid.UUID) (*entity.Asset, error) {
	return r.getBy(ctx, "id = $1", id)
}

func (r *pgAssetRepository) GetByContentHash(ctx context.Context, hash string) (*entity.Asset, error) {
	return r.getBy(ctx, "content_hash = $1", hash)
}
