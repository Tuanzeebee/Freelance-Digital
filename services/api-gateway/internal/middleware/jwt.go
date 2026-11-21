package middleware

import (
	"errors"
	"log"
	"os"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// Auth builds the two JWT middlewares used by the proxy routing table. Both
// verify RS256 access tokens offline via user-service's JWKS (no per-request
// call), then forward the caller identity to upstream services as X-User-*
// headers signed with INTERNAL_HMAC_SECRET (Module 02 D6) so services can
// verify the headers weren't forged.
//
//   - require: no/invalid token → 401.
//   - optional: no token → passes through as guest (identity headers already
//     stripped globally); an invalid token is still rejected.
func Auth() (require fiber.Handler, optional fiber.Handler) {
	jwksURL := os.Getenv("JWKS_URL")
	if jwksURL == "" {
		jwksURL = "http://user-service:8081/.well-known/jwks.json"
	}
	verifier := goauth.NewVerifier(goauth.Config{
		JWKSURL:  jwksURL,
		Issuer:   os.Getenv("JWT_ISSUER"),   // default in goauth
		Audience: os.Getenv("JWT_AUDIENCE"), // default in goauth
	})

	signer := goauth.NewHeaderSigner(internalSecret())

	require = goauth.Middleware(verifier, goauth.MiddlewareOptions{ForwardHeaders: true, Signer: signer})
	optional = goauth.Middleware(verifier, goauth.MiddlewareOptions{ForwardHeaders: true, Signer: signer, Optional: true})
	return require, optional
}

// internalSecret is the HMAC secret shared with every service.
func internalSecret() string {
	secret := os.Getenv("INTERNAL_HMAC_SECRET")
	if secret == "" {
		// Services verify with the same secret; a guessable default in
		// production would let anyone forge identity headers.
		if os.Getenv("APP_ENV") == "production" {
			log.Fatal("INTERNAL_HMAC_SECRET must be set in production")
		}
		secret = "dev-internal-secret" // #nosec G101 -- dev-only fallback, refused in production
		log.Println("WARNING: INTERNAL_HMAC_SECRET not set — using the dev default (never in production)")
	}
	return secret
}

// ErrUnauthenticated is exported for downstream callers needing a sentinel.
var ErrUnauthenticated = errors.New("unauthenticated")
