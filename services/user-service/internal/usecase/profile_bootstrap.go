package usecase

import (
	"strings"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// bootstrapProfile builds the Module 02 profile row that is inserted in the
// SAME transaction as its account (CP0 decision D0 — the spec's
// auth.account.registered consumer collapsed into an in-process call, so no
// account can ever exist without a profile).
//
// Picking a username at registration does not consume the one rename allowed
// by D5 — username_changed stays false until the first PATCH.
func bootstrapProfile(acct *entity.Account) *entity.Profile {
	username := strings.ToLower(strings.TrimSpace(acct.Username))
	if username == "" {
		username = defaultUsername(acct.ID)
	}
	return &entity.Profile{
		ID:            acct.ID,
		Username:      username,
		DisplayName:   acct.DisplayName,
		EmailVerified: acct.EmailVerifiedAt != nil,
	}
}

// defaultUsername derives the spec 02 §4.1 default handle from the account
// id. DEVIATION from the literal "first8ofUUID": ids are uuid v7, whose first
// 48 bits are a millisecond timestamp — accounts created within the same
// ~65s window would all collide on the first 8 hex chars. The LAST 8 chars
// sit in the random section, so those stay unique in practice (the profiles
// UNIQUE constraint still backstops the residual 32-bit birthday risk).
func defaultUsername(id uuid.UUID) string {
	hex := strings.ReplaceAll(id.String(), "-", "")
	return "user-" + hex[len(hex)-8:]
}
