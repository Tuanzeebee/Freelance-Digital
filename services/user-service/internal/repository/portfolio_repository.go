package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// PortfolioRepository materializes portfolio facts written by event
// consumers/the indexer (profile-3, §6.1). The request path only reads.
type PortfolioRepository interface {
	// Insert is idempotent: replayed events hit the partial unique indexes
	// (nft / asset) and become no-ops.
	Insert(ctx context.Context, it *entity.PortfolioItem) error
	ListByProfile(ctx context.Context, profileID uuid.UUID, limit, offset int) ([]entity.PortfolioItem, error)
	// List is ListByProfile restricted to one kind; an empty kind lists every kind.
	List(ctx context.Context, profileID uuid.UUID, kind string, limit, offset int) ([]entity.PortfolioItem, error)
	// CountByKind returns the number of items per kind (kinds without items are absent).
	CountByKind(ctx context.Context, profileID uuid.UUID) (map[string]int, error)
	// DeleteAsset removes an asset-kind row (asset.delisted). Idempotent.
	DeleteAsset(ctx context.Context, profileID, assetID uuid.UUID, kind string) error
	// DeleteNFT removes an nft_owned row when the token leaves the wallet.
	DeleteNFT(ctx context.Context, profileID uuid.UUID, contract, tokenID string) error
}

type pgPortfolioRepository struct {
	db Querier
}

// NewPortfolioRepository returns a Postgres-backed PortfolioRepository.
func NewPortfolioRepository(db Querier) PortfolioRepository {
	return &pgPortfolioRepository{db: db}
}

func (r *pgPortfolioRepository) Insert(ctx context.Context, it *entity.PortfolioItem) error {
	if it.ID == uuid.Nil {
		id, err := uuid.NewV7()
		if err != nil {
			return fmt.Errorf("pgPortfolioRepository.Insert: id: %w", err)
		}
		it.ID = id
	}
	meta := it.Metadata
	if len(meta) == 0 {
		meta = []byte("{}")
	}
	// Targetless ON CONFLICT DO NOTHING covers both partial unique indexes.
	_, err := r.db.Exec(ctx, `
		INSERT INTO portfolio_items
			(id, profile_id, kind, asset_id, nft_contract, token_id, title, thumbnail_url, tx_hash, chain_id, occurred_at, metadata)
		VALUES ($1, $2, $3, $4, NULLIF($5,''), NULLIF($6,''), NULLIF($7,''), NULLIF($8,''), NULLIF($9,''), NULLIF($10,0), $11, $12)
		ON CONFLICT DO NOTHING`,
		it.ID, it.ProfileID, it.Kind, it.AssetID, it.NFTContract, it.TokenID,
		it.Title, it.ThumbnailURL, it.TxHash, it.ChainID, it.OccurredAt, meta)
	if err != nil {
		return fmt.Errorf("pgPortfolioRepository.Insert: %w", err)
	}
	return nil
}

func (r *pgPortfolioRepository) DeleteAsset(ctx context.Context, profileID, assetID uuid.UUID, kind string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM portfolio_items WHERE profile_id = $1 AND asset_id = $2 AND kind = $3`,
		profileID, assetID, kind)
	if err != nil {
		return fmt.Errorf("pgPortfolioRepository.DeleteAsset: %w", err)
	}
	return nil
}

func (r *pgPortfolioRepository) DeleteNFT(ctx context.Context, profileID uuid.UUID, contract, tokenID string) error {
	_, err := r.db.Exec(ctx, `
		DELETE FROM portfolio_items
		WHERE profile_id = $1 AND kind = 'nft_owned' AND nft_contract = $2 AND token_id = $3`,
		profileID, contract, tokenID)
	if err != nil {
		return fmt.Errorf("pgPortfolioRepository.DeleteNFT: %w", err)
	}
	return nil
}

func (r *pgPortfolioRepository) ListByProfile(ctx context.Context, profileID uuid.UUID, limit, offset int) ([]entity.PortfolioItem, error) {
	return r.List(ctx, profileID, "", limit, offset)
}

func (r *pgPortfolioRepository) CountByKind(ctx context.Context, profileID uuid.UUID) (map[string]int, error) {
	rows, err := r.db.Query(ctx, `SELECT kind, count(*) FROM portfolio_items WHERE profile_id = $1 GROUP BY kind`, profileID)
	if err != nil {
		return nil, fmt.Errorf("pgPortfolioRepository.CountByKind: %w", err)
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var kind string
		var n int
		if err := rows.Scan(&kind, &n); err != nil {
			return nil, fmt.Errorf("pgPortfolioRepository.CountByKind scan: %w", err)
		}
		out[kind] = n
	}
	return out, rows.Err()
}

func (r *pgPortfolioRepository) List(ctx context.Context, profileID uuid.UUID, kind string, limit, offset int) ([]entity.PortfolioItem, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, profile_id, kind, asset_id, COALESCE(nft_contract,''), COALESCE(token_id,''),
		       COALESCE(title,''), COALESCE(thumbnail_url,''), COALESCE(tx_hash,''),
		       COALESCE(chain_id,0), occurred_at, metadata
		FROM portfolio_items
		WHERE profile_id = $1 AND ($4 = '' OR kind = $4)
		ORDER BY occurred_at DESC NULLS LAST, id DESC
		LIMIT $2 OFFSET $3`, profileID, limit, offset, kind)
	if err != nil {
		return nil, fmt.Errorf("pgPortfolioRepository.List: %w", err)
	}
	defer rows.Close()
	var out []entity.PortfolioItem
	for rows.Next() {
		var it entity.PortfolioItem
		var occurred *time.Time
		if err := rows.Scan(&it.ID, &it.ProfileID, &it.Kind, &it.AssetID, &it.NFTContract, &it.TokenID,
			&it.Title, &it.ThumbnailURL, &it.TxHash, &it.ChainID, &occurred, &it.Metadata); err != nil {
			return nil, fmt.Errorf("pgPortfolioRepository.List scan: %w", err)
		}
		it.OccurredAt = occurred
		out = append(out, it)
	}
	return out, rows.Err()
}
