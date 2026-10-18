// Package entity holds job-service structs only (no behaviour).
package entity

import (
	"time"

	"github.com/google/uuid"
)

// Job is one row of job.jobs. Optional enums and numbers read back as ""/0
// when the column is NULL; Deadline is "YYYY-MM-DD" or "".
type Job struct {
	ID             uuid.UUID  `json:"id"`
	ClientID       uuid.UUID  `json:"client_id"`
	Status         string     `json:"status"` // draft | open | closed
	Title          string     `json:"title"`
	Category       string     `json:"category"`
	ProjectType    string     `json:"project_type"`
	Level          string     `json:"level"`
	Skills         []string   `json:"skills"`
	Description    string     `json:"description"`
	Deliverables   []string   `json:"deliverables"`
	TargetAudience string     `json:"target_audience"`
	FigmaURL       string     `json:"figma_url"`
	BudgetType     string     `json:"budget_type"`
	BudgetMinVND   int64      `json:"budget_min_vnd"`
	BudgetMaxVND   int64      `json:"budget_max_vnd"`
	DurationDays   int        `json:"duration_days"`
	Deadline       string     `json:"deadline"`
	Visibility     string     `json:"visibility"` // public | anonymous | nda
	Summary        string     `json:"summary"`
	NDAPenaltyVND  int64      `json:"nda_penalty_vnd"` // 0 = NULL
	NDAExtraTerms  string     `json:"nda_extra_terms"`
	NDATemplate    string     `json:"nda_template"` // "" | "nda-v1"
	NDAHash        []byte     `json:"-"`
	Flags          []string   `json:"flags"`
	FlaggedAt      *time.Time `json:"flagged_at"`
	CloseReason    string     `json:"close_reason"`
	PublishedAt    *time.Time `json:"published_at"`
	ClosedAt       *time.Time `json:"closed_at"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
	DeletedAt      *time.Time `json:"-"`
}

// NDAAcceptance is one row of job.nda_acceptances (append-only): the account
// accepted the NDA whose rendered text hashes to NDAHash. IP and UserAgent are
// evidence for disputes and never leave the service.
type NDAAcceptance struct {
	JobID      uuid.UUID `json:"job_id"`
	AccountID  uuid.UUID `json:"account_id"`
	NDAHash    []byte    `json:"-"`
	AcceptedAt time.Time `json:"accepted_at"`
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
	Action       string     `json:"action"` // view_details | download
	ContentHash  []byte     `json:"-"`
	At           time.Time  `json:"at"`
	IP           string     `json:"-"`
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
	RejectReason string     `json:"reject_reason"`
	StorageKey   string     `json:"-"`
	ScannedAt    *time.Time `json:"scanned_at"`
	CreatedAt    time.Time  `json:"created_at"`
	DeletedAt    *time.Time `json:"-"`
}
