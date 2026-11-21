package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// ErrSourceGenerationUsed: another asset already came from this AI generation (ADR-060).
var ErrSourceGenerationUsed = errors.New("repository: generation already has a draft")

// SourceAsset is the asset made from one AI generation.
type SourceAsset struct {
	ID      uuid.UUID
	Status  string
	Deleted bool
}

// DraftMeta is the listing metadata the seller confirms when the file-less draft gets its upload.
type DraftMeta struct {
	Title, Description, Category, AssetType, License, Wallet string
	Tags                                                     []string
}

// DraftRepository holds the ADR-060 draft paths: a DRAFT without a file, and its upload session
// opened later. Kept apart from AssetRepository so the usecase fakes stay as they are.
type DraftRepository interface {
	CreateFromGeneration(ctx context.Context, a *entity.Asset, gen uuid.UUID) error
	BySourceGeneration(ctx context.Context, gen uuid.UUID) (*SourceAsset, error)
	// OpenUploadSession saves meta on the owner's DRAFT and gives it session s, replacing an
	// unfinished one (returned so its multipart can be aborted). ErrNotFound: not the owner's
	// asset; ErrStaleState: no longer a DRAFT.
	OpenUploadSession(ctx context.Context, owner uuid.UUID, meta DraftMeta, s UploadSession) (*UploadSession, error)
}

// NewDraftRepository returns the Postgres DraftRepository.
func NewDraftRepository(r AssetRepository) DraftRepository { return r.(*pgAssetRepository) }

func (r *pgAssetRepository) CreateFromGeneration(ctx context.Context, a *entity.Asset, gen uuid.UUID) error {
	a.Status = entity.StatusDraft
	withDefaults(a)
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if err := createIn(ctx, r.q.WithTx(tx), a, "user", nil); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE assets SET source_generation_id = $2 WHERE id = $1`, a.ID, gen)
		return err
	})
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "uq_assets_source_generation" {
		return ErrSourceGenerationUsed
	}
	if err != nil {
		return fmt.Errorf("pgAssetRepository.CreateFromGeneration: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) BySourceGeneration(ctx context.Context, gen uuid.UUID) (*SourceAsset, error) {
	var s SourceAsset
	err := r.pool.QueryRow(ctx, `SELECT id, status, deleted_at IS NOT NULL FROM assets WHERE source_generation_id = $1`, gen).
		Scan(&s.ID, &s.Status, &s.Deleted)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.BySourceGeneration: %w", err)
	}
	return &s, nil
}

func (r *pgAssetRepository) OpenUploadSession(ctx context.Context, owner uuid.UUID, m DraftMeta, s UploadSession) (*UploadSession, error) {
	var old *UploadSession
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var status string
		err := tx.QueryRow(ctx, `SELECT status FROM assets WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL FOR UPDATE`,
			s.AssetID, owner).Scan(&status)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if status != entity.StatusDraft {
			return ErrStaleState
		}
		var o UploadSession
		err = tx.QueryRow(ctx, `DELETE FROM upload_sessions WHERE asset_id = $1 AND completed_at IS NULL
			RETURNING s3_upload_id, object_key`, s.AssetID).Scan(&o.S3UploadID, &o.ObjectKey)
		switch {
		case err == nil:
			old = &o
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE assets SET title = $2, description = nullif($3,''), category = $4, asset_type = $5,
			tags = $6, license = $7, seller_wallet = $8, updated_at = NOW() WHERE id = $1`,
			s.AssetID, m.Title, m.Description, m.Category, m.AssetType, m.Tags, m.License, m.Wallet); err != nil {
			return err
		}
		return r.q.WithTx(tx).InsertUploadSession(ctx, insertSessionParams(s))
	})
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.OpenUploadSession: %w", err)
	}
	return old, nil
}
