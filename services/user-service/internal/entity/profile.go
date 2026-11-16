package entity

import (
	"time"

	"github.com/google/uuid"
)

// Profile visibility (02_PROFILE_PORTFOLIO.md §4.2).
const (
	VisibilityPublic   = "public"
	VisibilityUnlisted = "unlisted"
	VisibilityPrivate  = "private"
)

// KYC status machine on the profile (02 spec §2.1; detail per submission
// lives in kyc_submissions).
const (
	KYCNone     = "none"
	KYCPending  = "pending"
	KYCApproved = "approved"
	KYCRejected = "rejected"
)

// Profile is the public-facing identity of an account. Mirrors the `profiles`
// table: id == accounts.id (1-1) and the row is created in the SAME
// transaction as the account (CP0 D0), so no account exists without one.
type Profile struct {
	Location        string    `json:"location"`
	Timezone        string    `json:"timezone"`
	ContactEmail    string    `json:"contact_email"`
	Github          string    `json:"github"`
	Twitter         string    `json:"twitter"`
	Telegram        string    `json:"telegram"`
	PortfolioURL    string    `json:"portfolio_url"`
	ID              uuid.UUID `json:"id"`
	Username        string    `json:"username"`
	UsernameChanged bool      `json:"-"` // D5: one rename allowed, then immutable
	DisplayName     string    `json:"display_name,omitempty"`
	AvatarURL       string    `json:"avatar_url,omitempty"`
	CoverURL        string    `json:"cover_url,omitempty"`
	Bio             string    `json:"bio,omitempty"`
	Headline        string    `json:"headline,omitempty"`
	Country         string    `json:"country,omitempty"`
	Languages       []string  `json:"languages"`
	HourlyRate      string    `json:"hourly_rate,omitempty"` // NUMERIC as string; D2: USD only
	RateCurrency    string    `json:"rate_currency"`
	Availability    string    `json:"availability,omitempty"`
	EmailVerified   bool      `json:"email_verified"`
	KYCStatus       string    `json:"kyc_status"`
	Visibility      string    `json:"visibility"`
	RatingAvg       string    `json:"rating_avg"` // NUMERIC(3,2) as string
	RatingCount     int       `json:"rating_count"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`

	// Skills is populated on read paths (JOIN profile_skills), not a column.
	Skills []ProfileSkill `json:"skills"`
}

// Skill is one entry of the admin-managed catalog (profile-5). Users pick
// from it — free-text skills are rejected.
type Skill struct {
	ID       uuid.UUID `json:"id"`
	Slug     string    `json:"slug"`
	Name     string    `json:"name"`
	Category string    `json:"category"`
	IsActive bool      `json:"is_active"`
	// Status is the review state (ADR-049): catalog rows are approved, user proposals start pending.
	Status     string     `json:"status"`
	ProposedBy *uuid.UUID `json:"-"`
	ProposedAt *time.Time `json:"-"`
}

// Skill review states (skills.status, ADR-049).
const (
	SkillApproved = "approved"
	SkillPending  = "pending"
	SkillRejected = "rejected"

	// SkillCategoryOther takes a proposal that fits no catalog category; the reviewer can move it.
	SkillCategoryOther = "other"
)

// SkillProposal is a pending skill as the admin review queue shows it.
type SkillProposal struct {
	Skill
	ProposedBy       uuid.UUID `json:"proposed_by"`
	ProposedAt       time.Time `json:"proposed_at"`
	ProposerUsername string    `json:"proposer_username"`
	UsedBy           int       `json:"used_by"`
}

// Skill levels (profile_skills.level).
const (
	SkillBeginner     = "beginner"
	SkillIntermediate = "intermediate"
	SkillExpert       = "expert"
)

// ProfileSkill links a profile to a catalog skill with self-declared
// proficiency. Mirrors the `profile_skills` table.
type ProfileSkill struct {
	ProfileID uuid.UUID `json:"-"`
	SkillID   uuid.UUID `json:"skill_id"`
	Level     string    `json:"level,omitempty"`
	Years     int16     `json:"years,omitempty"`
	// denormalized from skills for read responses
	Slug     string `json:"slug,omitempty"`
	Name     string `json:"name,omitempty"`
	Category string `json:"category,omitempty"`
	Status   string `json:"status,omitempty"` // skills.status; pending shows only to the owner
}
