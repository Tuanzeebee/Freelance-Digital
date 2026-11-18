// Package privy verifies Privy access and identity tokens offline (ADR-010).
// The Verifier is the trust boundary of the login and touches no network;
// Client is the separate server API used to delete users (ADR-055).
package privy

import (
	"cmp"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// ErrInvalidToken is returned (wrapped) for every verification failure.
var ErrInvalidToken = errors.New("privy: invalid token")

// Identity is what the usecase learns from a verified identity token.
type Identity struct {
	DID            string
	ContactEmail   string                // login email > Google email > GitHub email; "" if none
	DisplayName    string                // Google name > GitHub username > local part of ContactEmail
	EmbeddedWallet string                // Privy embedded wallet, lowercase 0x...; "" if none
	Methods        []entity.LinkedMethod // email / google_oauth / github_oauth only, never wallets; sorted by (Type, Label)
}

type Verifier struct {
	appID string
	key   *ecdsa.PublicKey
}

// NewVerifier takes the app's verification key as PEM; literal "\n" escapes
// (as stored in env files) are accepted. Only EC P-256 keys are allowed.
func NewVerifier(appID, verificationKeyPEM string) (*Verifier, error) {
	if appID == "" {
		return nil, errors.New("privy.NewVerifier: empty app id")
	}
	block, _ := pem.Decode([]byte(strings.ReplaceAll(verificationKeyPEM, `\n`, "\n")))
	if block == nil {
		return nil, errors.New("privy.NewVerifier: verification key is not PEM")
	}
	pub, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("privy.NewVerifier: parse key: %w", err)
	}
	ec, ok := pub.(*ecdsa.PublicKey)
	if !ok || ec.Curve != elliptic.P256() {
		return nil, errors.New("privy.NewVerifier: verification key must be EC P-256")
	}
	return &Verifier{appID: appID, key: ec}, nil
}

// VerifyAccess checks an access token and returns the user's DID. Both kinds
// share issuer, audience and key, so the claims tell them apart (R24): an
// access token has a session id and never linked_accounts.
func (v *Verifier) VerifyAccess(raw string) (string, error) {
	c, err := v.verify(raw)
	if err != nil {
		return "", err
	}
	if sid, _ := c["sid"].(string); sid == "" {
		return "", fmt.Errorf("%w: access token without sid", ErrInvalidToken)
	}
	if _, ok := c["linked_accounts"]; ok {
		return "", fmt.Errorf("%w: identity token used as access token", ErrInvalidToken)
	}
	return c["sub"].(string), nil // verify guarantees a non-empty string sub
}

// VerifyIdentity checks an identity token and extracts the linked accounts.
// The linked_accounts claim must be present, so an access token is refused.
func (v *Verifier) VerifyIdentity(raw string) (*Identity, error) {
	c, err := v.verify(raw)
	if err != nil {
		return nil, err
	}
	if c["linked_accounts"] == nil {
		return nil, fmt.Errorf("%w: no linked_accounts claim", ErrInvalidToken)
	}
	id := &Identity{DID: c["sub"].(string)}
	// An unparsable linked_accounts is treated as empty.
	s, _ := c["linked_accounts"].(string)
	var accts []linkedAccount
	if json.Unmarshal([]byte(s), &accts) != nil {
		accts = nil
	}
	id.fill(accts)
	return id, nil
}

func (v *Verifier) verify(raw string) (jwt.MapClaims, error) {
	c := jwt.MapClaims{}
	_, err := jwt.ParseWithClaims(raw, c, func(*jwt.Token) (any, error) { return v.key, nil },
		jwt.WithValidMethods([]string{"ES256"}),
		jwt.WithIssuer("privy.io"),
		jwt.WithAudience(v.appID),
		jwt.WithExpirationRequired(),
		jwt.WithLeeway(30*time.Second),
	)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}
	if sub, ok := c["sub"].(string); !ok || sub == "" {
		return nil, fmt.Errorf("%w: missing sub", ErrInvalidToken)
	}
	return c, nil
}

// linkedAccount is the lightweight entry in the linked_accounts claim. The
// real payload shape is confirmed with a live login (ADR-010 / Task 7), so
// wallet fields accept both snake_case and camelCase.
type linkedAccount struct {
	Type              string `json:"type"`
	Address           string `json:"address"`
	Email             string `json:"email"`
	Name              string `json:"name"`
	Username          string `json:"username"`
	ChainType         string `json:"chain_type"`
	ChainTypeCamel    string `json:"chainType"`
	WalletClient      string `json:"wallet_client_type"`
	WalletClientCamel string `json:"walletClientType"`
}

func first(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func (id *Identity) fill(accts []linkedAccount) {
	var loginEmail, googleEmail, githubEmail, googleName, githubUser string
	for _, a := range accts {
		switch a.Type {
		case "email":
			loginEmail = first(loginEmail, a.Address)
			id.Methods = append(id.Methods, entity.LinkedMethod{Type: a.Type, Label: a.Address})
		case "google_oauth":
			googleEmail = first(googleEmail, a.Email)
			googleName = first(googleName, a.Name)
			id.Methods = append(id.Methods, entity.LinkedMethod{Type: a.Type, Label: first(a.Email, a.Name)})
		case "github_oauth":
			githubEmail = first(githubEmail, a.Email)
			githubUser = first(githubUser, a.Username)
			id.Methods = append(id.Methods, entity.LinkedMethod{Type: a.Type, Label: first(a.Username, a.Email)})
		case "wallet":
			chain := first(a.ChainType, a.ChainTypeCamel)
			if first(a.WalletClient, a.WalletClientCamel) == "privy" && (chain == "" || chain == "ethereum") && id.EmbeddedWallet == "" {
				id.EmbeddedWallet = strings.ToLower(a.Address)
			}
		}
	}
	// Privy's linked_accounts order is not a contract; sorting keeps a
	// reordered but equal list from reading as a methods change (M1).
	slices.SortFunc(id.Methods, func(a, b entity.LinkedMethod) int {
		return cmp.Or(cmp.Compare(a.Type, b.Type), cmp.Compare(a.Label, b.Label))
	})
	id.ContactEmail = first(loginEmail, first(googleEmail, githubEmail))
	id.DisplayName = first(googleName, githubUser)
	if id.DisplayName == "" {
		id.DisplayName, _, _ = strings.Cut(id.ContactEmail, "@")
	}
}
