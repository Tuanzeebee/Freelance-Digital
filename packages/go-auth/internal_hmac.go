// Internal identity propagation (02_PROFILE_PORTFOLIO.md CP0 decision D6a):
// the api-gateway verifies the JWT once, then forwards the caller's identity
// to downstream services as X-User-* headers signed with a shared-secret
// HMAC. Services verify the signature instead of re-verifying the JWT, and a
// direct call that bypasses the gateway cannot forge an identity.
package goauth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// Identity headers set by the gateway and trusted (after HMAC verification)
// by downstream services.
const (
	HeaderUserID            = "X-User-ID"
	HeaderUsername          = "X-Username"
	HeaderUserRoles         = "X-User-Roles"
	HeaderUserWallet        = "X-User-Wallet"
	HeaderInternalTimestamp = "X-Internal-Timestamp"
	HeaderInternalSignature = "X-Internal-Signature"
	// HeaderUserAMR carries the access token's amr claim (comma-joined, e.g.
	// "pwd,otp") under its own MAC, so services built before it existed keep
	// verifying the identity MAC unchanged and simply ignore it.
	HeaderUserAMR          = "X-User-AMR"
	HeaderUserAMRSignature = "X-User-AMR-Signature"
	// HeaderUserClient carries the OAuth client_id of an MCP access token (ADR-060) under
	// its own MAC, like the amr list.
	HeaderUserClient          = "X-User-Client"
	HeaderUserClientSignature = "X-User-Client-Signature"
)

// LocalIdentity is the Locals key under which InternalAuth stashes the
// verified *Identity.
const LocalIdentity = "goauth.identity"

// DefaultMaxSkew bounds |now - X-Internal-Timestamp| during verification.
const DefaultMaxSkew = 60 * time.Second

// Identity is the caller identity a downstream service receives from the
// gateway — the service-side mirror of AccessClaims.
type Identity struct {
	AccountID uuid.UUID
	Username  string
	Roles     []string
	Wallet    string
	// AMR is how the access token was obtained ("pwd", "otp", "wallet", …).
	// user-service puts "otp" only in the token issued by an MFA login (a
	// refresh re-issues "pwd"), so it proves 2FA within the access-token TTL.
	AMR []string
	// ClientID is the OAuth client of an MCP access token; empty for web tokens.
	ClientID string
}

// HasAMR reports whether the token was obtained with the given method.
func (i *Identity) HasAMR(method string) bool {
	for _, m := range i.AMR {
		if m == method {
			return true
		}
	}
	return false
}

// HeaderSigner produces and checks the X-Internal-Signature MAC.
type HeaderSigner struct {
	secret []byte
}

// NewHeaderSigner builds a HeaderSigner from the shared secret
// (INTERNAL_HMAC_SECRET). Both the gateway and every internal service must
// hold the same value.
func NewHeaderSigner(secret string) *HeaderSigner {
	return &HeaderSigner{secret: []byte(secret)}
}

// Sign returns the base64url MAC over the identity header values and a unix
// timestamp. The canonical string joins the raw header values with '\n',
// which none of them may contain (uuid, username, comma-joined role codes,
// hex wallet address, digits).
func (s *HeaderSigner) Sign(accountID, username, rolesCSV, wallet string, ts time.Time) string {
	return base64.RawURLEncoding.EncodeToString(s.mac(accountID, username, rolesCSV, wallet, strconv.FormatInt(ts.Unix(), 10)))
}

// SignAMR returns the base64url MAC binding an amr list to the account and
// the same timestamp as the identity MAC. The "amr" prefix keeps the two
// MACs from ever being interchangeable.
func (s *HeaderSigner) SignAMR(accountID, amrCSV string, ts time.Time) string {
	return base64.RawURLEncoding.EncodeToString(s.amrMAC(accountID, amrCSV, strconv.FormatInt(ts.Unix(), 10)))
}

// SignClient returns the base64url MAC binding an MCP client_id to the account.
func (s *HeaderSigner) SignClient(accountID, clientID string, ts time.Time) string {
	return base64.RawURLEncoding.EncodeToString(s.clientMAC(accountID, clientID, strconv.FormatInt(ts.Unix(), 10)))
}

func (s *HeaderSigner) clientMAC(accountID, clientID, unixTS string) []byte {
	m := hmac.New(sha256.New, s.secret)
	m.Write([]byte("client\n" + accountID + "\n" + clientID + "\n" + unixTS))
	return m.Sum(nil)
}

func (s *HeaderSigner) amrMAC(accountID, amrCSV, unixTS string) []byte {
	m := hmac.New(sha256.New, s.secret)
	m.Write([]byte("amr\n" + accountID + "\n" + amrCSV + "\n" + unixTS))
	return m.Sum(nil)
}

func (s *HeaderSigner) mac(accountID, username, rolesCSV, wallet, unixTS string) []byte {
	m := hmac.New(sha256.New, s.secret)
	m.Write([]byte(accountID + "\n" + username + "\n" + rolesCSV + "\n" + wallet + "\n" + unixTS))
	return m.Sum(nil)
}

// InternalAuthOptions tweaks InternalAuth.
type InternalAuthOptions struct {
	// Optional lets requests WITHOUT identity headers through as guests
	// (public endpoints). A present-but-invalid signature is still rejected.
	Optional bool
	// MaxSkew overrides DefaultMaxSkew.
	MaxSkew time.Duration
	// Now overrides the clock (tests).
	Now func() time.Time
}

// InternalAuth returns a Fiber middleware for downstream services: it
// verifies the gateway's HMAC over the X-User-* headers and stashes the
// resulting *Identity on c.Locals (see IdentityFromContext). Requests whose
// signature is missing (unless Optional), expired, or wrong get a 401.
func InternalAuth(secret string, opts ...InternalAuthOptions) fiber.Handler {
	var opt InternalAuthOptions
	if len(opts) > 0 {
		opt = opts[0]
	}
	if opt.MaxSkew <= 0 {
		opt.MaxSkew = DefaultMaxSkew
	}
	if opt.Now == nil {
		opt.Now = time.Now
	}
	signer := NewHeaderSigner(secret)

	return func(c *fiber.Ctx) error {
		sig := c.Get(HeaderInternalSignature)
		if sig == "" {
			if opt.Optional {
				return c.Next() // guest — no identity in Locals
			}
			return unauthorized(c, "missing internal signature")
		}

		ts, err := strconv.ParseInt(c.Get(HeaderInternalTimestamp), 10, 64)
		if err != nil {
			return unauthorized(c, "invalid internal timestamp")
		}
		age := opt.Now().Sub(time.Unix(ts, 0))
		if age > opt.MaxSkew || age < -opt.MaxSkew {
			return unauthorized(c, "stale internal signature")
		}

		id := c.Get(HeaderUserID)
		username := c.Get(HeaderUsername)
		rolesCSV := c.Get(HeaderUserRoles)
		wallet := c.Get(HeaderUserWallet)

		got, err := base64.RawURLEncoding.DecodeString(sig)
		if err != nil || !hmac.Equal(got, signer.mac(id, username, rolesCSV, wallet, c.Get(HeaderInternalTimestamp))) {
			return unauthorized(c, "invalid internal signature")
		}
		accountID, err := uuid.Parse(id)
		if err != nil {
			return unauthorized(c, "invalid account id")
		}

		ident := &Identity{AccountID: accountID, Username: username, Wallet: wallet}
		if rolesCSV != "" {
			ident.Roles = strings.Split(rolesCSV, ",")
		}
		if amr := c.Get(HeaderUserAMR); amr != "" {
			got, err := base64.RawURLEncoding.DecodeString(c.Get(HeaderUserAMRSignature))
			if err != nil || !hmac.Equal(got, signer.amrMAC(id, amr, c.Get(HeaderInternalTimestamp))) {
				return unauthorized(c, "invalid amr signature")
			}
			ident.AMR = strings.Split(amr, ",")
		}
		if client := c.Get(HeaderUserClient); client != "" {
			got, err := base64.RawURLEncoding.DecodeString(c.Get(HeaderUserClientSignature))
			if err != nil || !hmac.Equal(got, signer.clientMAC(id, client, c.Get(HeaderInternalTimestamp))) {
				return unauthorized(c, "invalid client signature")
			}
			ident.ClientID = client
		}
		c.Locals(LocalIdentity, ident)
		c.Locals(LocalAccountID, accountID)
		c.Locals(LocalRoles, ident.Roles)
		return c.Next()
	}
}

// IdentityFromContext returns the identity verified by InternalAuth; ok is
// false for guests (Optional routes without credentials).
func IdentityFromContext(c *fiber.Ctx) (*Identity, bool) {
	ident, ok := c.Locals(LocalIdentity).(*Identity)
	return ident, ok
}

// HeaderServiceToken authenticates service-to-service calls on /internal/*
// routes (no user identity involved — e.g. ai-service reading skills).
const HeaderServiceToken = "X-Internal-Token"

// ServiceAuth returns a middleware admitting only callers presenting the
// shared internal secret. Internal routes must never be exposed through the
// public gateway.
func ServiceAuth(secret string) fiber.Handler {
	want := []byte(secret)
	return func(c *fiber.Ctx) error {
		got := []byte(c.Get(HeaderServiceToken))
		if len(want) == 0 || !hmac.Equal(got, want) {
			return unauthorized(c, "invalid service token")
		}
		return c.Next()
	}
}

// StripIdentityHeaders removes any client-supplied identity headers. The
// gateway MUST apply it before routing so a caller can never smuggle
// X-User-*/X-Internal-* values past an unauthenticated (public) route.
func StripIdentityHeaders() fiber.Handler {
	headers := []string{
		HeaderUserID, HeaderUsername, HeaderUserRoles, HeaderUserWallet, HeaderUserAMR, HeaderUserAMRSignature,
		HeaderUserClient, HeaderUserClientSignature, HeaderInternalTimestamp, HeaderInternalSignature, HeaderServiceToken,
	}
	return func(c *fiber.Ctx) error {
		for _, h := range headers {
			c.Request().Header.Del(h)
		}
		return c.Next()
	}
}
