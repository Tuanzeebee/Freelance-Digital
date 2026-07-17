package middleware

import (
	"errors"
	"os"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// JWT returns a Fiber middleware that verifies RS256 access tokens issued by
// user-service, using its public keys from /.well-known/jwks.json (offline —
// no per-request call to user-service). It does NOT perform a DB-backed
// permission check — that is the responsibility of downstream services that
// own the protected resource.
//
// On success it forwards the claims to upstream services via X-User-* headers
// and stashes them on c.Locals (see goauth.ClaimsFromContext).
func JWT() fiber.Handler {
	jwksURL := os.Getenv("JWKS_URL")
	if jwksURL == "" {
		jwksURL = "http://user-service:8081/.well-known/jwks.json"
	}
	verifier := goauth.NewVerifier(goauth.Config{
		JWKSURL:  jwksURL,
		Issuer:   os.Getenv("JWT_ISSUER"),   // default in goauth
		Audience: os.Getenv("JWT_AUDIENCE"), // default in goauth
	})
	return goauth.Middleware(verifier, goauth.MiddlewareOptions{ForwardHeaders: true})
}

// ErrUnauthenticated is exported for downstream callers needing a sentinel.
var ErrUnauthenticated = errors.New("unauthenticated")
