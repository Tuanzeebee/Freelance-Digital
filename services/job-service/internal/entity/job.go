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
	Flags          []string   `json:"flags"`
	FlaggedAt      *time.Time `json:"flagged_at"`
	CloseReason    string     `json:"close_reason"`
	PublishedAt    *time.Time `json:"published_at"`
	ClosedAt       *time.Time `json:"closed_at"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
	DeletedAt      *time.Time `json:"-"`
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
