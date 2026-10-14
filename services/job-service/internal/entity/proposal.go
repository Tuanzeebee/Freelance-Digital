package entity

import (
	"time"

	"github.com/google/uuid"
)

// Proposal is one row of job.proposals: a freelancer's offer on an open job.
// Flags are the risk marks of the cover letter; the handler shows them to moderators only.
type Proposal struct {
	ID           uuid.UUID  `json:"id"`
	JobID        uuid.UUID  `json:"job_id"`
	FreelancerID uuid.UUID  `json:"freelancer_id"`
	PriceVND     int64      `json:"price_vnd"`
	Days         int        `json:"days"`
	CoverLetter  string     `json:"cover_letter"`
	Flags        []string   `json:"flags"`
	Status       string     `json:"status"` // submitted | withdrawn
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	WithdrawnAt  *time.Time `json:"withdrawn_at"`
}
