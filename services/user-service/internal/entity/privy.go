package entity

import (
	"time"

	"github.com/google/uuid"
)

// LinkedMethod is one login method Privy reports for a user.
// Type is one of: email | google_oauth | github_oauth.
type LinkedMethod struct {
	Type  string `json:"type"`
	Label string `json:"label"`
}

// PrivyIdentity links a Privy DID to an account (ADR-010 §3.2). The DID is the
// stable key; ContactEmail is a snapshot and never the account's login email.
type PrivyIdentity struct {
	AccountID     uuid.UUID      `json:"account_id"`
	DID           string         `json:"did"`
	ContactEmail  string         `json:"contact_email,omitempty"`
	LinkedMethods []LinkedMethod `json:"linked_methods"`
	SyncedAt      time.Time      `json:"synced_at"`
}
