package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// OAuthClient is an MCP client known to Prova's authorization server (ADR-060):
// registered through DCR or described by a Client ID Metadata Document.
type OAuthClient struct {
	ID               uuid.UUID
	ClientID         string
	Kind             string // "dcr" | "cimd"
	Name             string
	RedirectURIs     []string
	Metadata         json.RawMessage
	FetchedAt        *time.Time
	TTLSeconds       int
	RegisteredIPHash []byte
	CreatedAt        time.Time
}

const (
	OAuthClientDCR  = "dcr"
	OAuthClientCIMD = "cimd"
)

// OAuthAuthRequest lives from /oauth/authorize until the code is exchanged.
type OAuthAuthRequest struct {
	ID             uuid.UUID
	ClientID       string
	RedirectURI    string
	Scopes         []string
	State          string
	Nonce          string
	ResponseMode   string
	CodeChallenge  string
	AccountID      *uuid.UUID
	ApprovedScopes []string
	GrantID        *uuid.UUID
	Done           bool
	AuthTime       *time.Time
	CreatedAt      time.Time
	ExpiresAt      time.Time
}

// OAuthGrant is a connected app: the scopes one account gave one client.
type OAuthGrant struct {
	ID         uuid.UUID
	AccountID  uuid.UUID
	ClientID   string
	ClientName string
	ClientKind string
	Scopes     []string
	CreatedAt  time.Time
	LastUsedAt *time.Time
	RevokedAt  *time.Time
}

// OAuthRefreshToken is one link of a rotation family.
type OAuthRefreshToken struct {
	ID              uuid.UUID
	FamilyID        uuid.UUID
	GrantID         uuid.UUID
	TokenHash       []byte
	ParentID        *uuid.UUID
	Status          string // active | rotated | revoked
	Scopes          []string
	AuthTime        time.Time
	FamilyExpiresAt time.Time
	CreatedAt       time.Time
	UsedAt          *time.Time
}

const (
	RefreshActive  = "active"
	RefreshRotated = "rotated"
	RefreshRevoked = "revoked"
)
