package entity

import (
	"time"

	"github.com/google/uuid"
)

// Invitation is one row of job.invitations: the owner of an open job asked a freelancer to apply
// (spec 2026-10-20-dot1 D7). Status is invited | viewed | applied | declined. An invitation opens no
// access: an nda job still needs the freelancer's signature.
type Invitation struct {
	ID           uuid.UUID `json:"id"`
	JobID        uuid.UUID `json:"job_id"`
	FreelancerID uuid.UUID `json:"freelancer_id"`
	InvitedBy    uuid.UUID `json:"-"`
	Message      string    `json:"message"`
	Status       string    `json:"status"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}
