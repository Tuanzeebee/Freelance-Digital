package entity

import (
	"time"

	"github.com/google/uuid"
)

// Proposal is one row of job.proposals: a freelancer's offer on an open job.
// Flags are the risk marks of the cover letter; the handler shows them to moderators only.
type Proposal struct {
	ID           uuid.UUID `json:"id"`
	JobID        uuid.UUID `json:"job_id"`
	FreelancerID uuid.UUID `json:"freelancer_id"`
	PriceVND     int64     `json:"price_vnd"`
	Days         int       `json:"days"`
	CoverLetter  string    `json:"cover_letter"`
	Flags        []string  `json:"flags"`
	Status       string    `json:"status"` // submitted | withdrawn
	// ClientStatus is the owner's triage: new | viewed | shortlisted | rejected. The freelancer's own
	// list never carries it, only whether it is rejected (spec 2026-10-20-dot1 D4).
	ClientStatus   string     `json:"client_status"`
	ClientStatusAt *time.Time `json:"client_status_at"`
	// ReconfirmRevision is the job revision an important edit asks the freelancer to confirm the proposal
	// against (spec D13); nil when nothing is pending. Both the owner and the freelancer see it.
	ReconfirmRevision *int       `json:"reconfirm_revision"`
	ReconfirmedAt     *time.Time `json:"reconfirmed_at"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
	WithdrawnAt       *time.Time `json:"withdrawn_at"`
}
