package repository

import "context"

// AssetRepository persists asset metadata to PostgreSQL.
type AssetRepository interface {
	Save(ctx context.Context, id, cid, owner string) error
	Get(ctx context.Context, id string) (string, error)
}
