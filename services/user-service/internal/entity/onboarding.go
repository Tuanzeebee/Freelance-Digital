package entity

import (
	"time"

	"github.com/google/uuid"
)

// Onboarding holds the answers of the first-sign-in survey (table
// account_onboarding). The ids match apps/web OnboardingPageView.
type Onboarding struct {
	AccountID   uuid.UUID `json:"account_id"`
	Persona     string    `json:"persona"`
	Source      string    `json:"source"`
	Domains     []string  `json:"domains"`
	PrimaryGoal string    `json:"primary_goal"`
	CreatedAt   time.Time `json:"created_at"`
}

// Accepted answer ids. The migration's CHECK constraints mirror these lists.
var (
	OnboardingPersonas = []string{"client", "freelancer", "creator", "enterprise"}
	OnboardingSources  = []string{"youtube", "tiktok", "facebook_x", "google", "friend_referral", "tech_news", "other"}
	OnboardingDomains  = []string{
		"web3_blockchain", "fullstack_dev", "ui_ux_design", "ai_ml", "mobile_app", "templates_no_code",
		"audio_3d", "audio_music", "digital_marketing", "writing_translation", "education_coaching", "other",
	}
	OnboardingGoals = []string{"smart_escrow", "ai_matching", "nft_copyright", "instant_payout"}
)
