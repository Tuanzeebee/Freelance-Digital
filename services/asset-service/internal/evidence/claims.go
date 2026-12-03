package evidence

import "github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"

// Receipt payload (spec 2026-12-01 §6). Field names are the public format: the web app and
// scripts/verify_asset.mjs read them.
const (
	Issuer        = "prova/asset-worker"
	SchemaVersion = 1
	Type          = "prova-evidence+jwt"
)

// Claims is what one receipt says. The signature means "Prova's worker recorded this"; it does
// not prove the code is safe, original or written by the seller.
type Claims struct {
	V          int            `json:"v"`
	JTI        string         `json:"jti"`
	Iss        string         `json:"iss"`
	Iat        int64          `json:"iat"`
	Level      string         `json:"level"`
	Subject    Subject        `json:"subject"`
	Checks     []entity.Check `json:"checks"`
	NotChecked []string       `json:"not_checked"`
	Runner     Runner         `json:"runner"`
	Prev       string         `json:"prev"` // hex event hash of the previous receipt, "" for the first
}

// Subject is the exact bundle a receipt talks about.
type Subject struct {
	AssetID     string   `json:"asset_id"`
	Version     int      `json:"version"`
	ContentHash string   `json:"content_hash"`
	FileRoot    string   `json:"file_root"`
	FileCount   int      `json:"file_count"`
	SizeBytes   int64    `json:"size_bytes"`
	Onchain     *Onchain `json:"onchain"` // nil until the asset is registered
}

// Onchain names the AssetRegistry record of the bundle.
type Onchain struct {
	ChainID  int64  `json:"chain_id"`
	Contract string `json:"contract"`
	AssetID  string `json:"asset_id"`
}

// Runner is the program that produced the receipt.
type Runner struct {
	Name  string `json:"name"`
	Build string `json:"build"`
}
