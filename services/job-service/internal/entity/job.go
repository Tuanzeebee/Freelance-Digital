// Package entity holds job-service structs only (no behaviour).
package entity

import (
	"time"

	"github.com/google/uuid"
)

// Job is one row of job.jobs. Optional enums and numbers read back as ""/0
// when the column is NULL; Deadline is "YYYY-MM-DD" or "".
type Job struct {
	ID             uuid.UUID    `json:"id"`
	ClientID       uuid.UUID    `json:"client_id"`
	Status         string       `json:"status"` // draft | open | closed
	Title          string       `json:"title"`
	Category       string       `json:"category"`
	ProjectType    string       `json:"project_type"`
	Level          string       `json:"level"`
	Skills         []string     `json:"skills"`
	Description    string       `json:"description"`
	Deliverables   []string     `json:"deliverables"`
	TargetAudience string       `json:"target_audience"`
	FigmaURL       string       `json:"figma_url"`
	BudgetType     string       `json:"budget_type"`
	BudgetMinVND   int64        `json:"budget_min_vnd"`
	BudgetMaxVND   int64        `json:"budget_max_vnd"`
	DurationDays   int          `json:"duration_days"`
	EffortDays     int          `json:"effort_days"` // the client's work-day estimate (ADR-013), 0 = not set
	Deadline       string       `json:"deadline"`
	Visibility     string       `json:"visibility"` // public | anonymous | nda
	Summary        string       `json:"summary"`
	NDAPenaltyVND  int64        `json:"nda_penalty_vnd"` // 0 = NULL
	NDAExtraTerms  string       `json:"nda_extra_terms"`
	NDATemplate    string       `json:"nda_template"` // "" | "nda-v1" | a template code (ADR-014)
	NDAHash        []byte       `json:"-"`
	NDAMode        string       `json:"nda_mode"` // "" (P0 nda-v1) | template | file
	NDAArticles    []NDAArticle `json:"nda_articles"`
	NDAFileID      *uuid.UUID   `json:"nda_file_id"`
	NDAVersion     int          `json:"nda_version"` // the current published version, 0 before publish
	// LogoID is the approved logo (ADR-035). It reads as nil unless the job is public, so no view leaks it.
	LogoID      *uuid.UUID `json:"logo_id"`
	Flags       []string   `json:"flags"`
	FlaggedAt   *time.Time `json:"flagged_at"`
	CloseReason string     `json:"close_reason"`
	PublishedAt *time.Time `json:"published_at"`
	ClosedAt    *time.Time `json:"closed_at"`
	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
	DeletedAt   *time.Time `json:"-"`
}

// JobStats counts a client's live jobs by status. NewApplicants (proposals still "new" to the client)
// and PendingInvitations (invited or viewed) count on open jobs only.
type JobStats struct {
	Draft              int `json:"draft"`
	Open               int `json:"open"`
	Closed             int `json:"closed"`
	NewApplicants      int `json:"new_applicants"`
	PendingInvitations int `json:"pending_invitations"`
	NDAOpen            int `json:"nda_open"`
}

// NDAArticle is one article (Điều) of a template-mode NDA. Locked articles are the
// template's own text and cannot be edited.
type NDAArticle struct {
	Title  string `json:"title"`
	Body   string `json:"body"`
	Locked bool   `json:"locked"`
}

// NDAVersion is one row of job.nda_versions (append-only): a published NDA exactly as
// it was confirmed. Hash is what freelancers sign; the confirmation fields are evidence
// of who confirmed it, when and from where, and never leave the service except the time.
type NDAVersion struct {
	JobID        uuid.UUID    `json:"job_id"`
	Version      int          `json:"version"`
	Mode         string       `json:"mode"` // template | file
	Template     string       `json:"template"`
	PenaltyVND   int64        `json:"penalty_vnd"` // 0 = NULL (file mode)
	ExtraTerms   string       `json:"-"`           // nda-v1 only
	Articles     []NDAArticle `json:"articles"`
	FileID       *uuid.UUID   `json:"file_id"`
	Hash         []byte       `json:"-"`
	CreatedBy    uuid.UUID    `json:"-"`
	ConfirmedAt  time.Time    `json:"confirmed_at"`
	ConfirmedIP  string       `json:"-"`
	ConfirmedUA  string       `json:"-"`
	Confirmation string       `json:"-"` // explicit | backfill_p0
}

// NDAAcceptance is one row of job.nda_acceptances (append-only): the account
// accepted the NDA whose rendered text hashes to NDAHash. IP and UserAgent are
// evidence for disputes and never leave the service.
type NDAAcceptance struct {
	JobID      uuid.UUID `json:"job_id"`
	AccountID  uuid.UUID `json:"account_id"`
	NDAHash    []byte    `json:"-"`
	AcceptedAt time.Time `json:"accepted_at"`
	Version    int       `json:"version"` // not a column: the version whose hash this is (ADR-014)
	IP         string    `json:"-"`
	UserAgent  string    `json:"-"`
}

// AccessEntry is one row of job.access_log (append-only): who viewed the
// details or downloaded a file of a confidential job, and when.
type AccessEntry struct {
	ID           uuid.UUID  `json:"id"`
	JobID        uuid.UUID  `json:"job_id"`
	AccountID    uuid.UUID  `json:"account_id"`
	AttachmentID *uuid.UUID `json:"attachment_id"`
	Action       string     `json:"action"` // view_details | download | download_nda | download_delivery
	ContentHash  []byte     `json:"-"`
	At           time.Time  `json:"at"`
	IP           string     `json:"-"`
	// ReasonCode and ReasonText: why a moderator downloaded a delivery file (D6b); empty otherwise.
	ReasonCode string `json:"-"`
	ReasonText string `json:"-"`
}

// Attachment is one row of job.attachments. The storage key, content hash,
// uploader and deletion mark never leave the service.
type Attachment struct {
	ID           uuid.UUID  `json:"id"`
	JobID        uuid.UUID  `json:"job_id"`
	UploadedBy   uuid.UUID  `json:"-"`
	Filename     string     `json:"filename"`
	SizeBytes    int64      `json:"size_bytes"`
	ContentHash  []byte     `json:"-"`
	MimeType     string     `json:"mime_type"`
	ScanStatus   string     `json:"scan_status"` // pending | clean | rejected
	Purpose      string     `json:"purpose"`     // brief | nda | logo | delivery
	RejectReason string     `json:"reject_reason"`
	StorageKey   string     `json:"-"`
	ScannedAt    *time.Time `json:"scanned_at"`
	CreatedAt    time.Time  `json:"created_at"`
	DeletedAt    *time.Time `json:"-"`
	// Moderation is the AI image check of ADR-035: "" (not an image), pending, approved or rejected.
	Moderation            string     `json:"moderation,omitempty"`
	ModerationRequestedAt *time.Time `json:"-"`
	// ContractID and MilestoneSeq place a delivery file; DeliveryID is set once it is submitted, then never changes.
	ContractID   *uuid.UUID `json:"-"`
	MilestoneSeq int        `json:"milestone_seq,omitempty"`
	DeliveryID   *uuid.UUID `json:"delivery_id,omitempty"`
	// Expired: a delivered file's object was purged at the end of retention (D13); the row and hash stay.
	Expired bool `json:"expired,omitempty"`
}

// StrikeReview is a moderator's false positive mark on a file ClamAV called infected (D16b): it is no
// strike from then on. Append-only.
type StrikeReview struct {
	ID           uuid.UUID `json:"id"`
	AttachmentID uuid.UUID `json:"attachment_id"`
	Decision     string    `json:"decision"` // false_positive
	Reason       string    `json:"reason"`
	ReviewerID   uuid.UUID `json:"reviewer_id"`
	At           time.Time `json:"at"`
}
