package entity

import (
	"slices"
	"time"

	"github.com/google/uuid"
)

// Preview strategies (PE-1 Part C, spec §8; Part D adds pdf, §9.7).
const (
	PreviewImages   = "images"
	PreviewWorkflow = "workflow"
	PreviewPDF      = "pdf"
)

// Preview states (spec §8, D-17). FAILED and DISABLED are terminal; `published` is a separate
// flag the seller sets on a READY preview.
const (
	PreviewScanning   = "SCANNING"   // images: owner-only candidate thumbnails being made
	PreviewSelecting  = "SELECTING"  // images: waiting for the seller's confirmed selection
	PreviewQueued     = "QUEUED"     // waiting for the render
	PreviewRendering  = "RENDERING"  // claimed by a worker (attempt fenced)
	PreviewModerating = "MODERATING" // images: pages wait for the NSFW verdicts
	PreviewReady      = "READY"      // the seller can review and publish
	PreviewFailed     = "FAILED"
	PreviewDisabled   = "DISABLED"
)

// Workflow label modes (D-17 C-6): generic replaces every node name with "Step n".
const (
	LabelsNames   = "names"
	LabelsGeneric = "generic"
)

// Page moderation states.
const (
	PagePending  = "pending"
	PageApproved = "approved"
	PageRejected = "rejected"
)

// Limits (spec §8).
const (
	MaxPreviewImages     = 12
	MaxPreviewCandidates = 48
	MaxWorkflowBytes     = 2 << 20
	MaxPDFBytes          = 10 << 20 // pdf-renderer's request limit (spec §9.5)
)

// Preview error codes (spec §8); the web app has VN and EN text for each.
const (
	PreviewErrNotPreviewable   = "NOT_PREVIEWABLE"
	PreviewErrSelectionInvalid = "SELECTION_INVALID"
	PreviewErrSelectionExpired = "SELECTION_EXPIRED"
	PreviewErrSuperseded       = "SUPERSEDED"
	PreviewErrChanged          = "PREVIEW_CHANGED"
	PreviewErrHashMismatch     = "HASH_MISMATCH"
	PreviewErrNoUsableImage    = "NO_USABLE_IMAGE"
	PreviewErrImageTooLarge    = "IMAGE_TOO_LARGE"
	PreviewErrWorkflowInvalid  = "WORKFLOW_INVALID"
	PreviewErrWorkflowTooLarge = "WORKFLOW_TOO_LARGE"
	PreviewErrModerationReject = "MODERATION_REJECTED"
	PreviewErrInternal         = "INTERNAL"
	PreviewErrDeleted          = "DELETED" // the owner deleted it
	PreviewErrPDFEncrypted     = "PDF_ENCRYPTED"
	PreviewErrPDFCorrupt       = "PDF_CORRUPT"
	PreviewErrPDFLimit         = "PDF_LIMIT"
	PreviewErrRendererOff      = "RENDERER_OFF"
)

// previewMoves is the state table: from → allowed targets. A worker re-claiming its own
// working state (SCANNING, RENDERING) is a move to itself with the next attempt.
var previewMoves = map[string][]string{
	PreviewScanning:   {PreviewScanning, PreviewSelecting, PreviewFailed, PreviewDisabled},
	PreviewSelecting:  {PreviewQueued, PreviewFailed, PreviewDisabled},
	PreviewQueued:     {PreviewRendering, PreviewFailed, PreviewDisabled},
	PreviewRendering:  {PreviewRendering, PreviewModerating, PreviewReady, PreviewFailed, PreviewDisabled},
	PreviewModerating: {PreviewReady, PreviewFailed, PreviewDisabled},
	PreviewReady:      {PreviewReady, PreviewFailed, PreviewDisabled},
}

// PreviewMoveAllowed reports whether a preview may go from one state to another.
func PreviewMoveAllowed(from, to string) bool {
	return slices.Contains(previewMoves[from], to)
}

// Preview is one preview of an asset, bound to the bundle it was rendered from.
type Preview struct {
	ID             uuid.UUID
	AssetID        uuid.UUID
	ContentHash    string // input bundle
	BundleVersion  int
	Strategy       string
	Status         string
	Attempt        int // fencing counter: every claim increments it, every write checks it
	ErrorCode      string
	ErrorDetail    string
	Selection      []string       // confirmed entry names (normalised)
	Skipped        map[string]int // files left out by the worker, by reason
	Labels         string
	Graph          []byte // workflow review graph, exact bytes
	PublicGraph    []byte // published graph, exact bytes
	OutputHash     string // what the seller reviews
	PreviewHash    string // what was published
	Published      bool
	PublishedAt    *time.Time
	RequestedBy    uuid.UUID
	DisabledBy     *uuid.UUID
	DisabledAt     *time.Time
	DisabledReason string
	RenderedAt     *time.Time // when the last render finished (P1 receipt)
	SourceSHA256   string     // workflow: the selected JSON file; pdf: the PDF
	SourceSize     int64
	RendererBuild  string // pdf: build of the pdf-renderer that made the pages (P1_RENDER)
	PurgedBelow    int    // objects of attempts below this are deleted
	CreatedAt      time.Time
	UpdatedAt      time.Time
	Pages          []PreviewPage      // of the current attempt
	Candidates     []PreviewCandidate // SELECTING only
}

// PreviewPage is one rendered image of a preview.
type PreviewPage struct {
	ID           uuid.UUID
	Attempt      int
	N            int
	SourcePath   string
	SourceSize   int64
	SourceSHA256 string
	W, H         int
	Status       string
	RequestedAt  time.Time
	ThumbSHA256  string
	LgSHA256     string
}

// PreviewCandidate is one owner-only candidate thumbnail (D-17 C-3).
type PreviewCandidate struct {
	K          int
	SourcePath string
	W, H       int
}
