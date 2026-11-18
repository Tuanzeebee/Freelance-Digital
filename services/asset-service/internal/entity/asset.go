package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Asset status values — spec v2 §3.2 (extends ADR-001 §2.5).
const (
	StatusDraft        = "DRAFT"
	StatusPending      = "PENDING"
	StatusDetecting    = "DETECTING"
	StatusPassed       = "PASSED"
	StatusHold         = "HOLD"
	StatusRejected     = "REJECTED"
	StatusFailed       = "FAILED"
	StatusUploadFailed = "UPLOAD_FAILED"
	StatusRegistering  = "REGISTERING"
	StatusRegistered   = "REGISTERED"
	StatusAbandoned    = "ABANDONED"
)

// Sale status values — independent of the verification state machine.
const (
	SaleDraft  = "DRAFT"
	SaleListed = "LISTED"
	SalePaused = "PAUSED"
)

// Preview image moderation states (ADR-035 D10): only approved images are
// shown to anyone but the owner.
const (
	ImagePending  = "pending"
	ImageApproved = "approved"
	ImageRejected = "rejected"
)

// AssetImage is one preview image (assets.images, ordered; ADR-035 D4).
type AssetImage struct {
	ID          uuid.UUID `json:"id"`
	W           int       `json:"w"`
	H           int       `json:"h"`
	Status      string    `json:"status"`
	RequestedAt time.Time `json:"requested_at"` // last moderation request
}

// PublicImage is an approved image as non-owners see it.
type PublicImage struct {
	ID uuid.UUID `json:"id"`
	W  int       `json:"w"`
	H  int       `json:"h"`
}

// License tiers (ADR-050), cheapest rights first.
const (
	LicensePersonal   = "personal"
	LicenseCommercial = "commercial"
	LicenseExtended   = "extended"
)

// Prior-license declarations for an exclusive Extended license (ADR-050 D3).
const (
	PriorLicensesNone = "none"
	PriorLicensesSome = "some"
)

// AssetLicense is one license an asset offers (asset_licenses, ADR-050).
type AssetLicense struct {
	Tier                string     `json:"tier"`
	PriceVND            int64      `json:"price_vnd"`
	PriceAVAXWei        string     `json:"price_avax_wei"` // decimal string, never float
	Slots               *int       `json:"slots"`          // extended only: 1 = exclusive; nil = unlimited
	AttributionRequired bool       `json:"attribution_required"`
	PriorLicenses       *string    `json:"prior_licenses"` // exclusive only: none | some
	PriorLicensesNote   *string    `json:"prior_licenses_note"`
	WarrantyAt          *time.Time `json:"warranty_at"` // nil = legacy single license, no recorded warranty
}

// Asset is a digital asset on the platform (bảng assets). Fields tagged
// json:"-" never leave the service (storage keys, key material, raw reports).
type Asset struct {
	ID          uuid.UUID `json:"id"`
	OwnerID     uuid.UUID `json:"owner_id"`
	ContentHash string    `json:"content_hash,omitempty"`
	CID         string    `json:"cid,omitempty"`
	Title       string    `json:"title,omitempty"`
	Status      string    `json:"status"`
	Version     int       `json:"version"`
	ParentHash  string    `json:"parent_hash,omitempty"`
	SizeBytes   int64     `json:"size_bytes"`
	FileCount   int       `json:"file_count"`

	SellerWallet  string     `json:"seller_wallet,omitempty"`
	Description   string     `json:"description,omitempty"`
	Category      string     `json:"category,omitempty"`
	AssetType     string     `json:"asset_type,omitempty"`
	Tags          []string   `json:"tags"`
	License       string     `json:"license"`
	PriceVND      *int64     `json:"price_vnd"`
	PriceAVAXWei  *string    `json:"price_avax_wei"` // decimal string, never float
	SaleStatus    string     `json:"sale_status"`
	ListedAt      *time.Time `json:"listed_at,omitempty"`
	StatusReason  string     `json:"status_reason,omitempty"`
	ParentAssetID *uuid.UUID `json:"parent_asset_id,omitempty"`

	DetectionVerdict string          `json:"detection_verdict,omitempty"`
	DetectionLevel   string          `json:"detection_level,omitempty"`
	Preview          json.RawMessage `json:"preview,omitempty"`
	TxHash           string          `json:"tx_hash,omitempty"`
	OnchainAssetID   string          `json:"onchain_asset_id,omitempty"`
	RegisteredAt     *time.Time      `json:"registered_at,omitempty"`
	Images           []AssetImage    `json:"images"`
	// Licenses are the asset_licenses rows the owner set; empty for a legacy
	// asset, which sells License at its prices. Read sales through EffectiveLicenses.
	Licenses []AssetLicense `json:"licenses"`

	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	DeletedAt *time.Time `json:"-"`

	DetectionReport json.RawMessage `json:"-"`
	StagingKey      string          `json:"-"`
	OriginalKey     string          `json:"-"`
	DEKEncrypted    []byte          `json:"-"`
	Attestation     json.RawMessage `json:"-"`
	Popularity      int64           `json:"-"`
}

// Category is a marketplace category (asset_categories).
type Category struct {
	Slug       string  `json:"slug"`
	NameVI     string  `json:"name_vi"`
	NameEN     string  `json:"name_en"`
	ParentSlug *string `json:"parent_slug,omitempty"`
}

// PublicAsset is what anyone may see of a LISTED asset (spec v2 §9): no
// status internals, detection report, storage keys or attestation.
type PublicAsset struct {
	ID             uuid.UUID       `json:"id"`
	Title          string          `json:"title"`
	Description    string          `json:"description,omitempty"`
	Category       string          `json:"category"`
	AssetType      string          `json:"asset_type"`
	Tags           []string        `json:"tags"`
	License        string          `json:"license"`
	PriceVND       *int64          `json:"price_vnd"`
	PriceAVAXWei   *string         `json:"price_avax_wei"`
	Preview        json.RawMessage `json:"preview,omitempty"`
	FileCount      int             `json:"file_count"`
	SizeBytes      int64           `json:"size_bytes"`
	DetectionLevel string          `json:"detection_level,omitempty"`
	SellerID       uuid.UUID       `json:"seller_id"`
	SellerWallet   string          `json:"seller_wallet,omitempty"`
	OnchainAssetID string          `json:"onchain_asset_id,omitempty"`
	RegisteredAt   *time.Time      `json:"registered_at,omitempty"`
	ListedAt       *time.Time      `json:"listed_at,omitempty"`
	Version        int             `json:"version"`
	ParentAssetID  *uuid.UUID      `json:"parent_asset_id,omitempty"`
	Demo           bool            `json:"demo,omitempty"` // sold by a sandbox account, testnet price only (ADR-054)
	Images         []PublicImage   `json:"images"`         // approved only, first = cover
	Licenses       []AssetLicense  `json:"licenses"`       // what a buyer can pick, cheapest tier first
}

// EffectiveLicenses is what the asset sells (never nil): its asset_licenses
// rows, or else one license from the legacy columns, or nothing while unpriced.
func (a *Asset) EffectiveLicenses() []AssetLicense {
	if len(a.Licenses) > 0 {
		return a.Licenses
	}
	if a.PriceVND == nil {
		return []AssetLicense{}
	}
	l := AssetLicense{Tier: a.License, PriceVND: *a.PriceVND}
	if a.PriceAVAXWei != nil {
		l.PriceAVAXWei = *a.PriceAVAXWei
	}
	return []AssetLicense{l}
}

// LicenseFor returns the offered license of a tier, or nil.
func (a *Asset) LicenseFor(tier string) *AssetLicense {
	for _, l := range a.EffectiveLicenses() {
		if l.Tier == tier {
			return &l
		}
	}
	return nil
}

// PublicImages returns the approved images in order (never nil).
func (a *Asset) PublicImages() []PublicImage {
	out := []PublicImage{}
	for _, img := range a.Images {
		if img.Status == ImageApproved {
			out = append(out, PublicImage{ID: img.ID, W: img.W, H: img.H})
		}
	}
	return out
}

// Public projects the asset for non-owners.
func (a *Asset) Public() PublicAsset {
	return PublicAsset{
		ID: a.ID, Title: a.Title, Description: a.Description, Category: a.Category,
		AssetType: a.AssetType, Tags: a.Tags, License: a.License, PriceVND: a.PriceVND,
		PriceAVAXWei: a.PriceAVAXWei, Preview: a.Preview, FileCount: a.FileCount,
		SizeBytes: a.SizeBytes, DetectionLevel: a.DetectionLevel, SellerID: a.OwnerID,
		SellerWallet: a.SellerWallet, OnchainAssetID: a.OnchainAssetID,
		RegisteredAt: a.RegisteredAt, ListedAt: a.ListedAt, Version: a.Version,
		ParentAssetID: a.ParentAssetID, Images: a.PublicImages(), Licenses: a.EffectiveLicenses(),
	}
}

// DailyStats is one asset-day of seller analytics (asset_stats_daily).
type DailyStats struct {
	AssetID       uuid.UUID `json:"asset_id"`
	Day           string    `json:"day"` // YYYY-MM-DD
	Views         int       `json:"views"`
	UniqueViewers int       `json:"unique_viewers"`
	PreviewClicks int       `json:"preview_clicks"`
	BuyClicks     int       `json:"buy_clicks"`
	Sales         int       `json:"sales"`
	RevenueVND    int64     `json:"revenue_vnd"`
	RevenueWei    string    `json:"revenue_wei"` // decimal string
}
