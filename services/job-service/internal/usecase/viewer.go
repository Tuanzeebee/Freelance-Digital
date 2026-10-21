package usecase

import (
	"slices"

	"github.com/google/uuid"
)

// Viewer is the caller, from the gateway-signed identity (goauth.Identity).
type Viewer struct {
	AccountID uuid.UUID
	Roles     []string
	// IP is the caller's address from the gateway (X-Forwarded-For), "" when unknown or invalid.
	// The usecase checks it again before it reaches the database.
	IP string
}

func (v Viewer) has(roles ...string) bool {
	return slices.ContainsFunc(roles, func(r string) bool { return slices.Contains(v.Roles, r) })
}

// isClient may create, edit, close and delete jobs.
func (v Viewer) isClient() bool { return v.has("CLIENT", "BOTH") }

// isFreelancer may apply to jobs.
func (v Viewer) isFreelancer() bool { return v.has("FREELANCER", "BOTH") }

// isModerator may read the moderation queue and close any job.
// SUPER_ADMIN counts as ADMIN, like dispute-service.
func (v Viewer) isModerator() bool { return v.has("MODERATOR", "ADMIN", "SUPER_ADMIN") }

// IsModerator is isModerator for the handler, which hides moderation signals from everyone else.
func (v Viewer) IsModerator() bool { return v.isModerator() }
