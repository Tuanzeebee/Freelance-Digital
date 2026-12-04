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
	// Render is set on P1_RENDER only (PE-1 Part C, spec §6): which published bytes came from
	// which files of this bundle version, with which renderer and watermark policy.
	Render *Render `json:"render,omitempty"`
}

// Render binds a published preview to its input. It claims nothing about the content itself.
type Render struct {
	PreviewID   string         `json:"preview_id"`
	Strategy    string         `json:"strategy"`
	PreviewHash string         `json:"preview_hash"`
	Labels      string         `json:"labels,omitempty"` // workflow: names or generic
	Sources     []RenderSource `json:"sources"`
	Outputs     []RenderOutput `json:"outputs,omitempty"`      // images
	GraphSHA256 string         `json:"graph_sha256,omitempty"` // workflow: the exact published graph bytes
	Renderer    Runner         `json:"renderer"`
	Watermark   Watermark      `json:"watermark"`
	RenderedAt  string         `json:"rendered_at"`
	// Intermediate: office, the PDF office-renderer made from the source; pdf-renderer drew the
	// pages from it (PE-2, ADR-065).
	Intermediate *Intermediate `json:"intermediate,omitempty"`
	// Site: an interactive static-site preview (PE-2 Part B): the shipped files are listed in a
	// manifest whose exact bytes give preview_hash; the manifest is not published, its hash is.
	Site *Site `json:"site,omitempty"`
}

// Site describes a packaged site: the directory shipped, how many files and bytes, the manifest's
// sha256, and the opt-in text version the seller ticked.
type Site struct {
	Root           string `json:"root"`
	Files          int    `json:"files"`
	Bytes          int64  `json:"bytes"`
	ManifestSHA256 string `json:"manifest_sha256"`
	ConsentVersion string `json:"consent_version"`
}

// Intermediate is a file Prova made between the source and the published outputs.
type Intermediate struct {
	Format string `json:"format"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

// RenderSource is one selected file of the bundle (the seller chose to show it).
type RenderSource struct {
	Path   string `json:"path"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

// RenderOutput is one published page.
type RenderOutput struct {
	N           int    `json:"n"`
	ThumbSHA256 string `json:"thumb_sha256"`
	LgSHA256    string `json:"lg_sha256"`
}

// Watermark is the policy burned into the outputs ("none" for a workflow graph).
type Watermark struct {
	Policy   string   `json:"policy"`
	Text     string   `json:"text,omitempty"`
	Opacity  float64  `json:"opacity,omitempty"`
	Pattern  string   `json:"pattern,omitempty"`
	Variants []string `json:"variants,omitempty"`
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
