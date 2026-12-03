package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// VerdictNotCovered: detection answered but compared nothing. The asset moves on
// as it would on PASS (it stays listable), but no one may call it checked.
const (
	VerdictPass       = "PASS"
	VerdictNotCovered = "NOT_COVERED"
)

// CheckStatus is what a check found. A check without stored data is not_run.
type CheckStatus string

// Check statuses.
const (
	CheckPassed     CheckStatus = "passed"
	CheckAttention  CheckStatus = "attention" // a finding to read, never an accusation
	CheckFailed     CheckStatus = "failed"
	CheckNotCovered CheckStatus = "not_covered" // ran, compared nothing
	CheckNotRun     CheckStatus = "not_run"
)

// Coverage is how much of the subject a check looked at.
type Coverage string

// Coverage values. Only passed + full may be shown as green.
const (
	CoverageFull    Coverage = "full"
	CoveragePartial Coverage = "partial"
	CoverageNone    Coverage = "none"
)

// Check is one line of a verification report. Every check says what it looked
// at, what it did not, where its evidence comes from and what it does not prove.
type Check struct {
	ID           string            `json:"id"`
	Status       CheckStatus       `json:"status"`
	Coverage     Coverage          `json:"coverage"`
	Checked      map[string]int64  `json:"checked"`
	Skipped      map[string]int64  `json:"skipped"`     // not looked at, by reason
	NotChecked   []string          `json:"not_checked"` // limits that are not a count
	Reference    map[string]any    `json:"reference,omitempty"`
	Tool         map[string]string `json:"tool,omitempty"`
	Evidence     string            `json:"evidence"` // status_history | database_constraint | detection_report | none
	PerformedAt  *time.Time        `json:"performed_at,omitempty"`
	DoesNotProve []string          `json:"does_not_prove"`
	Legacy       bool              `json:"legacy"`               // derived from older records, not from a signed receipt
	ReceiptID    string            `json:"receipt_id,omitempty"` // the signed receipt this line comes from
}

// Verification is the report of one asset. It has no total score and no badge.
type Verification struct {
	AssetID        uuid.UUID        `json:"asset_id"`
	ContentHash    string           `json:"content_hash"`
	FileCount      int              `json:"file_count"`
	EvidenceStatus string           `json:"evidence_status"`     // available | pending (sealed, receipts not yet made) | unavailable
	FileRoot       string           `json:"file_root,omitempty"` // Merkle root of the files, from the latest integrity receipt
	Checks         []Check          `json:"checks"`
	NotChecked     []string         `json:"not_checked"` // never checked for any asset
	Receipts       []ReceiptSummary `json:"receipts"`
	// CatalogueMatches: other assets holding byte-identical files; moderators only (B-4).
	CatalogueMatches []uuid.UUID `json:"catalogue_matches,omitempty"`
}

// ReceiptSummary lists one receipt of the asset and where its anchoring stands.
type ReceiptSummary struct {
	ID           string    `json:"id"`
	Level        string    `json:"level"`
	Seq          int       `json:"seq"`
	CreatedAt    time.Time `json:"created_at"`
	AnchorStatus string    `json:"anchor_status"` // unanchored | pending | anchored | failed
	TxHash       string    `json:"tx_hash,omitempty"`
}

// Detection is the part of a detection.completed payload the report uses.
type Detection struct {
	Verdict  string
	Compared int64
	Total    int64
	Suspects int64
	// Full: ai-service says every file of the bundle was compared.
	Full      bool
	Skipped   map[string]int64
	Reference map[string]any
	Legacy    bool // no coverage in the payload: counts come from the old summary
}

// ParseDetection reads a stored detection report. Anything missing or malformed
// reads as "compared nothing": absence of data is never a comparison.
func ParseDetection(report json.RawMessage) Detection {
	var r struct {
		Verdict string `json:"verdict"`
		Summary struct {
			FilesScanned int64 `json:"files_scanned"`
			FilesSkipped int64 `json:"files_skipped"`
			Suspects     int64 `json:"suspects"`
			Coverage     *struct {
				Status        string           `json:"status"`
				FilesTotal    int64            `json:"files_total"`
				FilesCompared int64            `json:"files_compared"`
				Skipped       map[string]int64 `json:"skipped"`
				Reference     map[string]any   `json:"reference"`
			} `json:"coverage"`
		} `json:"summary"`
	}
	if json.Unmarshal(report, &r) != nil {
		return Detection{Skipped: map[string]int64{}}
	}
	d := Detection{Verdict: r.Verdict, Suspects: r.Summary.Suspects, Skipped: map[string]int64{}}
	if c := r.Summary.Coverage; c != nil {
		d.Compared, d.Total, d.Full, d.Reference = c.FilesCompared, c.FilesTotal, c.Status == string(CoverageFull), c.Reference
		if c.Skipped != nil {
			d.Skipped = c.Skipped
		}
	} else {
		d.Legacy = true
		d.Compared, d.Total = r.Summary.FilesScanned, r.Summary.FilesScanned+r.Summary.FilesSkipped
		if r.Summary.FilesSkipped > 0 {
			d.Skipped["reason_not_recorded"] = r.Summary.FilesSkipped
		}
	}
	return d
}

// EffectiveVerdict is the verdict to store and show: a PASS needs at least one
// compared file, whatever the producer or an old row says (D-12).
func EffectiveVerdict(verdict string, report json.RawMessage) string {
	if verdict == VerdictPass && ParseDetection(report).Compared <= 0 {
		return VerdictNotCovered
	}
	return verdict
}
