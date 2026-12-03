package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/netip"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// ErrNotFound is returned when a lookup matches zero rows.
var ErrNotFound = errors.New("repository: not found")

// ErrStaleState is returned by Transition when the asset is no longer in the
// expected "from" status (concurrent update or duplicate event).
var ErrStaleState = errors.New("repository: asset status changed concurrently")

// ErrDuplicateHash is returned when a transition would store a content hash
// another live asset already holds (race between two identical uploads).
var ErrDuplicateHash = errors.New("repository: content hash already exists")

// Exchanges (ADR-003 Q7): pipeline events vs business events.
const (
	ExchangeAssetEvents    = "asset.events"
	ExchangePlatformEvents = "fdasmart.events"
)

// OutboxEvent is written in the same transaction as the state change that
// caused it; the relay publishes it later (at-least-once).
type OutboxEvent struct {
	Exchange   string
	RoutingKey string
	Payload    any
}

// Transition describes one state-machine move plus the fields it records.
// Nil pointers leave the column unchanged.
type Transition struct {
	ID               uuid.UUID
	From, To         string
	Cause, Detail    string
	StatusReason     *string
	DetectionVerdict *string
	DetectionLevel   *string
	DetectionReport  []byte
	TxHash           *string
	OnchainAssetID   *string
	SetRegisteredAt  bool
	ContentHash      *string
	SizeBytes        *int64
	FileCount        *int
	Preview          []byte
	Events           []OutboxEvent
}

// UploadSession is the multipart upload behind a DRAFT asset.
type UploadSession struct {
	AssetID        uuid.UUID
	S3UploadID     string
	ObjectKey      string
	DeclaredSize   int64
	DeclaredSHA256 string
	ExpiresAt      time.Time
	CompletedAt    *time.Time
}

// AssetRepository persists assets, their status history and outbox events.
type AssetRepository interface {
	// Create inserts the asset, its first history row and events atomically.
	Create(ctx context.Context, a *entity.Asset, cause string, events ...OutboxEvent) error
	GetByID(ctx context.Context, id uuid.UUID) (*entity.Asset, error)
	GetByContentHash(ctx context.Context, hash string) (*entity.Asset, error)
	// Transition applies a compare-and-set status change (ErrStaleState when
	// the asset is not in t.From), a history row and events atomically.
	Transition(ctx context.Context, t Transition) error
	// LastTransitionAt is when the asset last moved to a status for a cause, or
	// nil when its history has no such row.
	LastTransitionAt(ctx context.Context, id uuid.UUID, to, cause string) (*time.Time, error)

	// CreateDraft inserts a DRAFT asset with its upload session atomically.
	CreateDraft(ctx context.Context, a *entity.Asset, s UploadSession) error
	GetUploadSession(ctx context.Context, assetID uuid.UUID) (*UploadSession, error)
	CompleteUploadSession(ctx context.Context, assetID uuid.UUID) error
	SetStagingKey(ctx context.Context, id uuid.UUID, key string) error
	CategoryExists(ctx context.Context, slug string) (bool, error)
	// Seal records the encrypted original; false when it was already sealed.
	Seal(ctx context.Context, id uuid.UUID, originalKey string, dekEncrypted []byte) (bool, error)
	ClearStagingKey(ctx context.Context, id uuid.UUID) error
	// SetAttestation stores a registrar attestation for a PASSED asset bound
	// to wallet; false when the asset moved on or the wallet differs.
	SetAttestation(ctx context.Context, id uuid.UUID, wallet string, attestation []byte) (bool, error)
	// Enqueue writes events to the outbox without a state change.
	Enqueue(ctx context.Context, events ...OutboxEvent) error

	// UpdateMetadata applies an owner edit if the row is still at expected
	// updated_at (ETag); ErrStaleState otherwise.
	UpdateMetadata(ctx context.Context, id, ownerID uuid.UUID, expected time.Time, p MetadataPatch, events ...OutboxEvent) error
	// SetSaleStatus moves sale_status from → to (CAS); ErrStaleState otherwise
	// (also when relisting a frozen asset).
	SetSaleStatus(ctx context.Context, id, ownerID uuid.UUID, from, to string, events ...OutboxEvent) error
	// Freeze takes an asset off sale for a violation case (Module 06); the
	// event is written only if it was listed. False: already frozen or gone.
	// ListedAssetIDs lists an owner's assets currently on sale.
	ListedAssetIDs(ctx context.Context, ownerID uuid.UUID) ([]uuid.UUID, error)
	// PauseListed takes one asset off sale and writes delisted; false if it was not listed.
	PauseListed(ctx context.Context, assetID uuid.UUID, delisted OutboxEvent) (bool, error)
	Freeze(ctx context.Context, assetID, caseID uuid.UUID, delisted OutboxEvent) (bool, error)
	// Unfreeze lifts caseID's freeze and relists the asset if the freeze had
	// taken it off sale; true when it went back on sale.
	Unfreeze(ctx context.Context, assetID, caseID uuid.UUID, listed OutboxEvent) (bool, error)
	IsFrozen(ctx context.Context, assetID uuid.UUID) (bool, error)
	// RemoveForViolation soft-deletes an asset for an enforced violation
	// (Module 06), keeping its content hash and dropping its freeze; the
	// event is written only if it was listed. False: already removed.
	RemoveForViolation(ctx context.Context, assetID uuid.UUID, delisted OutboxEvent) (bool, error)
	// RestoreAfterAppeal undoes RemoveForViolation (sale stays PAUSED); false
	// when there was nothing to restore.
	RestoreAfterAppeal(ctx context.Context, assetID uuid.UUID) (bool, error)
	ListListed(ctx context.Context, q ListQuery) ([]*entity.Asset, error)
	ListOwner(ctx context.Context, ownerID uuid.UUID, status *string, afterCreated *time.Time, afterID uuid.UUID, limit int32) ([]*entity.Asset, error)
	ListAllListed(ctx context.Context, afterID uuid.UUID, limit int32) ([]*entity.Asset, error)
	ListCategories(ctx context.Context) ([]entity.Category, error)

	// GrantEntitlement stores a paid order's download right + the sale; false
	// when that order was already granted.
	GrantEntitlement(ctx context.Context, g Grant) (bool, error)
	HasEntitlement(ctx context.Context, assetID, accountID uuid.UUID) (bool, error)
	// RevokeEntitlement ends an order's download right; false when there was
	// no active one (unknown order or already revoked).
	RevokeEntitlement(ctx context.Context, orderID uuid.UUID) (bool, error)
	// IssuedSummary reports the asset's sold Extended licenses (ADR-050 D3).
	IssuedSummary(ctx context.Context, assetID uuid.UUID) (IssuedSummary, error)
	// OwnsLicense: the account holds this license tier of the asset already.
	OwnsLicense(ctx context.Context, assetID, accountID uuid.UUID, tier string) (bool, error)
	ListIssuedLicenses(ctx context.Context, accountID uuid.UUID, asSeller bool) ([]entity.IssuedLicense, error)
	GetIssuedLicense(ctx context.Context, code string) (*entity.IssuedLicense, error)
	AuditDownload(ctx context.Context, assetID, accountID uuid.UUID, reason string, ip *netip.Addr) error
	UpsertTraffic(ctx context.Context, rows []DailyTraffic) error
	// RefreshPopularity recomputes the 30-day score; returns changed ids.
	RefreshPopularity(ctx context.Context) ([]uuid.UUID, error)
	OwnerStats(ctx context.Context, ownerID uuid.UUID, from, to time.Time, assetID *uuid.UUID) ([]entity.DailyStats, error)
	ListHold(ctx context.Context, limit int32) ([]*entity.Asset, error)
	// SoftDelete hides an owner's asset before registration; ErrNotFound when
	// it does not exist, is not theirs, or is (being) registered.
	SoftDelete(ctx context.Context, id, ownerID uuid.UUID) error
	ListStale(ctx context.Context, status string, olderThan time.Time, limit int32) ([]*entity.Asset, error)

	// UpdateImages locks a live asset, lets fn edit a.Images and pick the
	// events, then stores both in one transaction (ADR-035). An error from fn
	// rolls back; ErrNotFound when the asset is gone.
	UpdateImages(ctx context.Context, id uuid.UUID, fn func(a *entity.Asset) ([]OutboxEvent, error)) (*entity.Asset, error)
	// ListPendingImages returns live assets with an image awaiting moderation.
	ListPendingImages(ctx context.Context, limit int32) ([]*entity.Asset, error)
}

type pgAssetRepository struct {
	pool *pgxpool.Pool
	q    *sqlcdb.Queries
}

// NewAssetRepository returns a Postgres-backed AssetRepository.
func NewAssetRepository(pool *pgxpool.Pool) AssetRepository {
	return &pgAssetRepository{pool: pool, q: sqlcdb.New(pool)}
}

func (r *pgAssetRepository) inTx(ctx context.Context, fn func(q *sqlcdb.Queries) error) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error { return fn(r.q.WithTx(tx)) })
}

func (r *pgAssetRepository) Create(ctx context.Context, a *entity.Asset, cause string, events ...OutboxEvent) error {
	withDefaults(a)
	if err := r.inTx(ctx, func(q *sqlcdb.Queries) error { return createIn(ctx, q, a, cause, events) }); err != nil {
		return fmt.Errorf("pgAssetRepository.Create: %w", err)
	}
	return nil
}

func withDefaults(a *entity.Asset) {
	if a.ID == uuid.Nil {
		a.ID = uuid.New()
	}
	if a.CreatedAt.IsZero() {
		a.CreatedAt = time.Now().UTC()
	}
	a.UpdatedAt = a.CreatedAt
	if a.Status == "" {
		a.Status = entity.StatusDraft
	}
	if a.Version == 0 {
		a.Version = 1
	}
	if a.License == "" {
		a.License = "personal"
	}
	if a.SaleStatus == "" {
		a.SaleStatus = entity.SaleDraft
	}
	if a.Tags == nil {
		a.Tags = []string{}
	}
	if a.Images == nil {
		a.Images = []entity.AssetImage{}
	}
}

// createIn inserts asset + first history row + events inside a transaction.
func createIn(ctx context.Context, q *sqlcdb.Queries, a *entity.Asset, cause string, events []OutboxEvent) error {
	if err := q.InsertAsset(ctx, sqlcdb.InsertAssetParams{
		ID: a.ID, OwnerID: a.OwnerID,
		ContentHash: nz(a.ContentHash), Cid: nz(a.CID), Title: nz(a.Title),
		Status: a.Status, Version: i32(a.Version), ParentHash: nz(a.ParentHash),
		SizeBytes: a.SizeBytes, FileCount: i32(a.FileCount),
		SellerWallet: nz(a.SellerWallet), Description: nz(a.Description),
		Category: nz(a.Category), AssetType: nz(a.AssetType),
		Tags: a.Tags, License: a.License, ParentAssetID: a.ParentAssetID,
		CreatedAt: a.CreatedAt,
	}); err != nil {
		return err
	}
	if err := q.InsertStatusHistory(ctx, sqlcdb.InsertStatusHistoryParams{
		AssetID: a.ID, ToStatus: a.Status, Cause: cause,
	}); err != nil {
		return err
	}
	return insertEvents(ctx, q, events)
}

func (r *pgAssetRepository) GetByID(ctx context.Context, id uuid.UUID) (*entity.Asset, error) {
	row, err := r.q.GetAsset(ctx, id)
	return toEntity(row, err, "GetByID")
}

func (r *pgAssetRepository) GetByContentHash(ctx context.Context, hash string) (*entity.Asset, error) {
	row, err := r.q.GetAssetByContentHash(ctx, &hash)
	return toEntity(row, err, "GetByContentHash")
}

func (r *pgAssetRepository) Transition(ctx context.Context, t Transition) error {
	id := t.ID
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		n, err := q.TransitionAsset(ctx, sqlcdb.TransitionAssetParams{
			ID: id, FromStatus: t.From, ToStatus: t.To,
			StatusReason: t.StatusReason, DetectionVerdict: t.DetectionVerdict,
			DetectionLevel: t.DetectionLevel, DetectionReport: t.DetectionReport,
			TxHash: t.TxHash, OnchainAssetID: t.OnchainAssetID,
			SetRegisteredAt: t.SetRegisteredAt,
			ContentHash:     t.ContentHash, SizeBytes: t.SizeBytes, FileCount: int32Ptr(t.FileCount),
			Preview: t.Preview,
		})
		if isUniqueViolation(err, "assets_content_hash_key") {
			return ErrDuplicateHash
		}
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrStaleState
		}
		if err := q.InsertStatusHistory(ctx, sqlcdb.InsertStatusHistoryParams{
			AssetID: id, FromStatus: &t.From, ToStatus: t.To, Cause: t.Cause, Detail: nz(t.Detail),
		}); err != nil {
			return err
		}
		return insertEvents(ctx, q, t.Events)
	})
	if err != nil {
		return fmt.Errorf("pgAssetRepository.Transition %s→%s: %w", t.From, t.To, err)
	}
	return nil
}

func (r *pgAssetRepository) LastTransitionAt(ctx context.Context, id uuid.UUID, to, cause string) (*time.Time, error) {
	var at *time.Time
	err := r.pool.QueryRow(ctx, `SELECT max(created_at) FROM asset_status_history WHERE asset_id = $1 AND to_status = $2 AND cause = $3`,
		id, to, cause).Scan(&at)
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.LastTransitionAt: %w", err)
	}
	return at, nil
}

func insertEvents(ctx context.Context, q *sqlcdb.Queries, events []OutboxEvent) error {
	for _, e := range events {
		payload, err := json.Marshal(e.Payload)
		if err != nil {
			return fmt.Errorf("marshal %s: %w", e.RoutingKey, err)
		}
		if err := q.InsertOutbox(ctx, sqlcdb.InsertOutboxParams{
			ID: uuid.New(), Exchange: e.Exchange, RoutingKey: e.RoutingKey, Payload: payload,
		}); err != nil {
			return err
		}
	}
	return nil
}

func toEntity(r sqlcdb.AssetRow, err error, op string) (*entity.Asset, error) {
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.%s: %w", op, err)
	}
	tags := r.Tags
	if tags == nil {
		tags = []string{}
	}
	images := []entity.AssetImage{}
	if len(r.Images) > 0 {
		if err := json.Unmarshal(r.Images, &images); err != nil {
			return nil, fmt.Errorf("pgAssetRepository.%s: images: %w", op, err)
		}
	}
	licenses := []entity.AssetLicense{}
	if len(r.Licenses) > 0 {
		if err := json.Unmarshal(r.Licenses, &licenses); err != nil {
			return nil, fmt.Errorf("pgAssetRepository.%s: licenses: %w", op, err)
		}
	}
	return &entity.Asset{
		ID: r.ID, OwnerID: r.OwnerID,
		ContentHash: str(r.ContentHash), CID: str(r.Cid), Title: str(r.Title),
		Status: r.Status, Version: int(r.Version), ParentHash: str(r.ParentHash),
		SizeBytes: r.SizeBytes, FileCount: int(r.FileCount),
		SellerWallet: str(r.SellerWallet), Description: str(r.Description),
		Category: str(r.Category), AssetType: str(r.AssetType), Tags: tags,
		License: r.License, PriceVND: r.PriceVnd, PriceAVAXWei: r.PriceAvaxWei,
		SaleStatus: r.SaleStatus, ListedAt: r.ListedAt, StatusReason: str(r.StatusReason),
		ParentAssetID:    r.ParentAssetID,
		DetectionVerdict: entity.EffectiveVerdict(str(r.DetectionVerdict), r.DetectionReport), DetectionLevel: str(r.DetectionLevel),
		DetectionReport: r.DetectionReport, Preview: r.Preview,
		TxHash: str(r.TxHash), OnchainAssetID: str(r.OnchainAssetID), RegisteredAt: r.RegisteredAt,
		Images: images, Licenses: licenses,
		CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, DeletedAt: r.DeletedAt,
		StagingKey: str(r.StagingKey), OriginalKey: str(r.OriginalKey),
		DEKEncrypted: r.DekEncrypted, Attestation: r.Attestation, Popularity: r.Popularity,
	}, nil
}

func (r *pgAssetRepository) CreateDraft(ctx context.Context, a *entity.Asset, s UploadSession) error {
	a.Status = entity.StatusDraft
	withDefaults(a)
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		if err := createIn(ctx, q, a, "user", nil); err != nil {
			return err
		}
		s.AssetID = a.ID
		return q.InsertUploadSession(ctx, insertSessionParams(s))
	})
	if err != nil {
		return fmt.Errorf("pgAssetRepository.CreateDraft: %w", err)
	}
	return nil
}

func insertSessionParams(s UploadSession) sqlcdb.InsertUploadSessionParams {
	return sqlcdb.InsertUploadSessionParams{AssetID: s.AssetID, S3UploadID: s.S3UploadID, ObjectKey: s.ObjectKey,
		DeclaredSize: s.DeclaredSize, DeclaredSha256: nz(s.DeclaredSHA256), ExpiresAt: s.ExpiresAt}
}

func (r *pgAssetRepository) GetUploadSession(ctx context.Context, assetID uuid.UUID) (*UploadSession, error) {
	s, err := r.q.GetUploadSession(ctx, assetID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.GetUploadSession: %w", err)
	}
	return &UploadSession{AssetID: s.AssetID, S3UploadID: s.S3UploadID, ObjectKey: s.ObjectKey,
		DeclaredSize: s.DeclaredSize, DeclaredSHA256: str(s.DeclaredSha256), ExpiresAt: s.ExpiresAt,
		CompletedAt: s.CompletedAt}, nil
}

func (r *pgAssetRepository) CompleteUploadSession(ctx context.Context, assetID uuid.UUID) error {
	if err := r.q.CompleteUploadSession(ctx, assetID); err != nil {
		return fmt.Errorf("pgAssetRepository.CompleteUploadSession: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) SetStagingKey(ctx context.Context, id uuid.UUID, key string) error {
	if err := r.q.SetStagingKey(ctx, sqlcdb.SetStagingKeyParams{ID: id, StagingKey: &key}); err != nil {
		return fmt.Errorf("pgAssetRepository.SetStagingKey: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) CategoryExists(ctx context.Context, slug string) (bool, error) {
	ok, err := r.q.CategoryExists(ctx, slug)
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.CategoryExists: %w", err)
	}
	return ok, nil
}

func (r *pgAssetRepository) Seal(ctx context.Context, id uuid.UUID, originalKey string, dekEncrypted []byte) (bool, error) {
	n, err := r.q.SealAsset(ctx, sqlcdb.SealAssetParams{ID: id, OriginalKey: &originalKey, DekEncrypted: dekEncrypted})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.Seal: %w", err)
	}
	return n > 0, nil
}

func (r *pgAssetRepository) SetAttestation(ctx context.Context, id uuid.UUID, wallet string, attestation []byte) (bool, error) {
	n, err := r.q.SetAttestation(ctx, sqlcdb.SetAttestationParams{ID: id, SellerWallet: wallet, Attestation: attestation})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.SetAttestation: %w", err)
	}
	return n > 0, nil
}

func (r *pgAssetRepository) Enqueue(ctx context.Context, events ...OutboxEvent) error {
	if err := r.inTx(ctx, func(q *sqlcdb.Queries) error { return insertEvents(ctx, q, events) }); err != nil {
		return fmt.Errorf("pgAssetRepository.Enqueue: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) ClearStagingKey(ctx context.Context, id uuid.UUID) error {
	if err := r.q.ClearStagingKey(ctx, id); err != nil {
		return fmt.Errorf("pgAssetRepository.ClearStagingKey: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) SoftDelete(ctx context.Context, id, ownerID uuid.UUID) error {
	n, err := r.q.SoftDeleteAsset(ctx, sqlcdb.SoftDeleteAssetParams{ID: id, OwnerID: ownerID})
	if err != nil {
		return fmt.Errorf("pgAssetRepository.SoftDelete: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *pgAssetRepository) ListStale(ctx context.Context, status string, olderThan time.Time, limit int32) ([]*entity.Asset, error) {
	rows, err := r.q.ListStaleAssets(ctx, sqlcdb.ListStaleAssetsParams{Status: status, OlderThan: olderThan, BatchSize: limit})
	return toEntities(rows, err, "ListStale")
}

func (r *pgAssetRepository) UpdateImages(ctx context.Context, id uuid.UUID,
	fn func(a *entity.Asset) ([]OutboxEvent, error)) (*entity.Asset, error) {
	var out *entity.Asset
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		if _, err := q.LockAsset(ctx, id); err != nil {
			return err
		}
		row, err := q.GetAsset(ctx, id)
		a, err := toEntity(row, err, "UpdateImages")
		if err != nil {
			return err
		}
		events, err := fn(a)
		if err != nil {
			return err
		}
		if a.Images == nil {
			a.Images = []entity.AssetImage{}
		}
		b, err := json.Marshal(a.Images)
		if err != nil {
			return err
		}
		if err := q.SetAssetImages(ctx, sqlcdb.SetAssetImagesParams{ID: id, Images: b}); err != nil {
			return err
		}
		out = a
		return insertEvents(ctx, q, events)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.UpdateImages: %w", err)
	}
	return out, nil
}

func (r *pgAssetRepository) ListPendingImages(ctx context.Context, limit int32) ([]*entity.Asset, error) {
	rows, err := r.q.ListAssetsWithPendingImages(ctx, limit)
	return toEntities(rows, err, "ListPendingImages")
}

func isUniqueViolation(err error, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == constraint
}

func int32Ptr(v *int) *int32 {
	if v == nil {
		return nil
	}
	n := i32(*v)
	return &n
}

// i32 narrows an int for an INTEGER column, saturating instead of wrapping.
func i32(v int) int32 {
	switch {
	case v > math.MaxInt32:
		return math.MaxInt32
	case v < math.MinInt32:
		return math.MinInt32
	}
	return int32(v) // #nosec G115 -- range checked above
}

// nz maps "" to NULL.
func nz(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func str(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
