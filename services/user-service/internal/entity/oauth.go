package entity

import (
	"time"

	"github.com/google/uuid"
)

// OAuthIdentity links an external identity-provider subject to an account
// (spec §2.4). The provider_uid is Google's stable `sub` claim — emails can
// change or be recycled, subs cannot.
type OAuthIdentity struct {
	ID          uuid.UUID `json:"id"`
	AccountID   uuid.UUID `json:"account_id"`
	Provider    string    `json:"provider"`
	ProviderUID string    `json:"provider_uid"`
	Email       string    `json:"email,omitempty"`
	LinkedAt    time.Time `json:"linked_at"`
}
