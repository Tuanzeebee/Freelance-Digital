package entity

import (
	"time"

	"github.com/google/uuid"
)

// IssuedLicense is a license granted for a paid order (issued_licenses,
// ADR-050 D5): the certificate. Buyer and seller ids never reach the public
// verification (LicenseVerification).
type IssuedLicense struct {
	Code                string         `json:"code"`
	OrderID             uuid.UUID      `json:"order_id"`
	AssetID             uuid.UUID      `json:"asset_id"`
	AssetTitle          string         `json:"asset_title"`
	AssetVersion        int            `json:"asset_version"`
	ContentHash         string         `json:"content_hash,omitempty"`
	OnchainAssetID      string         `json:"onchain_asset_id,omitempty"`
	TxHash              string         `json:"tx_hash,omitempty"`
	BuyerID             uuid.UUID      `json:"buyer_id"`
	SellerID            uuid.UUID      `json:"seller_id"`
	Tier                string         `json:"tier"`
	Slots               *int           `json:"slots"`
	Exclusive           bool           `json:"exclusive"`
	ProjectName         *string        `json:"project_name"`
	AttributionRequired bool           `json:"attribution_required"`
	TermsVersion        *string        `json:"terms_version"`
	TermsAcceptedAt     *time.Time     `json:"terms_accepted_at"`
	PriorOnProva        map[string]int `json:"prior_on_prova,omitempty"` // exclusive only
	PriorDeclared       *string        `json:"prior_declared"`
	PriorNote           *string        `json:"prior_note"`
	IssuedAt            time.Time      `json:"issued_at"`
	RevokedAt           *time.Time     `json:"revoked_at"`
}

// License statuses on the public verification page.
const (
	LicenseActive  = "ACTIVE"
	LicenseRevoked = "REVOKED"
)

// LicenseVerification is GET /licenses/:code: what anyone holding the code
// may see. No buyer, seller, price or order data (owner decision 16/11/2026).
type LicenseVerification struct {
	Code                string     `json:"code"`
	Status              string     `json:"status"`
	AssetTitle          string     `json:"asset_title"`
	AssetVersion        int        `json:"asset_version"`
	ContentHash         string     `json:"content_hash,omitempty"`
	OnchainAssetID      string     `json:"onchain_asset_id,omitempty"`
	TxHash              string     `json:"tx_hash,omitempty"`
	Tier                string     `json:"tier"`
	Exclusive           bool       `json:"exclusive"`
	ProjectName         *string    `json:"project_name"`
	AttributionRequired bool       `json:"attribution_required"`
	TermsVersion        *string    `json:"terms_version"`
	IssuedAt            time.Time  `json:"issued_at"`
	RevokedAt           *time.Time `json:"revoked_at"`
}

// Verification projects a license for the public page.
func (l *IssuedLicense) Verification() LicenseVerification {
	status := LicenseActive
	if l.RevokedAt != nil {
		status = LicenseRevoked
	}
	return LicenseVerification{Code: l.Code, Status: status, AssetTitle: l.AssetTitle, AssetVersion: l.AssetVersion,
		ContentHash: l.ContentHash, OnchainAssetID: l.OnchainAssetID, TxHash: l.TxHash, Tier: l.Tier,
		Exclusive: l.Exclusive, ProjectName: l.ProjectName, AttributionRequired: l.AttributionRequired,
		TermsVersion: l.TermsVersion, IssuedAt: l.IssuedAt, RevokedAt: l.RevokedAt}
}
