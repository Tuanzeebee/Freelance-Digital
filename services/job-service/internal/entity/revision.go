package entity

import (
	"time"

	"github.com/google/uuid"
)

// JobRevision is one edit of an open job (job.job_revisions, spec 2026-10-20-dot1 D12): the tracked
// fields that changed as [old, new], and whether the edit asks the applicants to reconfirm. Append-only.
type JobRevision struct {
	JobID     uuid.UUID         `json:"-"`
	Revision  int               `json:"revision"`
	Changed   map[string][2]any `json:"changed"`
	Important bool              `json:"important"`
	CreatedBy uuid.UUID         `json:"-"`
	CreatedAt time.Time         `json:"created_at"`
}
