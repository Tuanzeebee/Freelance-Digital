package oauthsrv

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// ClientStore is the part of the repository client resolution needs.
type ClientStore interface {
	UpsertClient(ctx context.Context, c *entity.OAuthClient) error
	ClientByClientID(ctx context.Context, clientID string) (*entity.OAuthClient, error)
}

// RegisterRequest is the subset of RFC 7591 client metadata Prova accepts. Other fields
// are ignored and never echoed.
type RegisterRequest struct {
	ClientName              string   `json:"client_name"`
	RedirectURIs            []string `json:"redirect_uris"`
	GrantTypes              []string `json:"grant_types"`
	ResponseTypes           []string `json:"response_types"`
	TokenEndpointAuthMethod string   `json:"token_endpoint_auth_method"`
	Scope                   string   `json:"scope"`
	ClientURI               string   `json:"client_uri"`
	LogoURI                 string   `json:"logo_uri"`
}

// RegisterResponse is the RFC 7591 answer: no secret, no registration access token.
type RegisterResponse struct {
	ClientID                string   `json:"client_id"`
	ClientIDIssuedAt        int64    `json:"client_id_issued_at"`
	ClientName              string   `json:"client_name"`
	RedirectURIs            []string `json:"redirect_uris"`
	GrantTypes              []string `json:"grant_types"`
	ResponseTypes           []string `json:"response_types"`
	TokenEndpointAuthMethod string   `json:"token_endpoint_auth_method"`
}

// Registrar handles Dynamic Client Registration (spec §6.3). The per-IP rate limit sits
// on the route.
type Registrar struct {
	Store ClientStore
	Salt  []byte // for the registering IP's hash
	Now   func() time.Time
}

// Register validates req and stores a new public client.
func (r *Registrar) Register(ctx context.Context, req RegisterRequest, ip string) (*RegisterResponse, error) {
	name, err := CleanClientName(req.ClientName)
	if err != nil {
		return nil, err
	}
	if err := validateRedirectURIs(req.RedirectURIs); err != nil {
		return nil, err
	}
	if err := validateAuthMethod(req.TokenEndpointAuthMethod); err != nil {
		return nil, err
	}
	if err := validateGrantTypes(req.GrantTypes); err != nil {
		return nil, err
	}
	if err := validateResponseTypes(req.ResponseTypes); err != nil {
		return nil, err
	}
	id := make([]byte, 16)
	if _, err := rand.Read(id); err != nil {
		return nil, fmt.Errorf("Registrar.Register: %w", err)
	}
	meta, err := json.Marshal(map[string]string{"client_uri": trimURL(req.ClientURI), "logo_uri": trimURL(req.LogoURI)})
	if err != nil {
		return nil, fmt.Errorf("Registrar.Register: %w", err)
	}
	h := sha256.Sum256(append(append([]byte{}, r.Salt...), ip...))
	c := &entity.OAuthClient{
		ClientID:         "dcr_" + base64.RawURLEncoding.EncodeToString(id),
		Kind:             entity.OAuthClientDCR,
		Name:             name,
		RedirectURIs:     req.RedirectURIs,
		Metadata:         meta,
		RegisteredIPHash: h[:],
	}
	if err := r.Store.UpsertClient(ctx, c); err != nil {
		return nil, fmt.Errorf("Registrar.Register: %w", err)
	}
	return &RegisterResponse{
		ClientID:                c.ClientID,
		ClientIDIssuedAt:        r.Now().Unix(),
		ClientName:              name,
		RedirectURIs:            req.RedirectURIs,
		GrantTypes:              []string{"authorization_code", "refresh_token"},
		ResponseTypes:           []string{"code"},
		TokenEndpointAuthMethod: "none",
	}, nil
}

// trimURL keeps a short informational URL; it is stored, never fetched or rendered as an image.
func trimURL(s string) string {
	if len(s) > 300 {
		return ""
	}
	return s
}
