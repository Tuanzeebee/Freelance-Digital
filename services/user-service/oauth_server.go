package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"log"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/adaptor"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauthsrv"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// mountOAuthServer wires Prova's OAuth 2.1 authorization server for MCP clients (ADR-060).
func mountOAuthServer(_ context.Context, app *fiber.App, api fiber.Router, cfg *config.Config, pool *pgxpool.Pool,
	tx repository.Tx, accounts repository.AccountRepository, rbac repository.RBACRepository, audit *usecase.AuditWriter,
	tokens *token.Service, authUC *usecase.AuthUsecase, requireAuth fiber.Handler,
	rl func(handler.RouteLimit) fiber.Handler) *usecase.OAuthConsentUsecase {
	repo := repository.NewOAuthServerRepository(pool)
	key, kid := tokens.SigningKey()
	issuer := strings.TrimRight(cfg.OAuthIssuer, "/")
	resource := cfg.MCPResourceURL
	if resource == "" {
		resource = issuer + "/mcp"
	}
	var codeKey [32]byte
	if cfg.OAuthCodeKey != "" {
		codeKey = sha256.Sum256([]byte(cfg.OAuthCodeKey))
	} else {
		if _, err := rand.Read(codeKey[:]); err != nil {
			log.Fatalf("oauth code key: %v", err)
		}
		log.Println("WARNING: OAUTH_CODE_KEY not set — authorization codes in flight die on restart")
	}
	st := &oauthsrv.Storage{
		Repo: repo, Tx: tx, Accounts: accounts, Roles: rbac, Audit: audit, Key: key, KeyID: kid,
		WebBaseURL: cfg.AppURL, CIMD: &oauthsrv.CIMDResolver{Store: repo},
	}
	provider, err := oauthsrv.NewProvider(oauthsrv.ProviderConfig{Issuer: issuer, ResourceURL: resource, CryptoKey: codeKey}, st)
	if err != nil {
		log.Fatalf("oauth provider: %v", err)
	}
	consent := &usecase.OAuthConsentUsecase{Repo: repo, Tx: tx, Accounts: accounts, Roles: rbac, MFA: authUC, Callback: provider.CallbackURL}
	salt := sha256.Sum256([]byte("oauth-dcr-ip:" + cfg.InternalHMACSecret))
	reg := &oauthsrv.Registrar{Store: repo, Salt: salt[:], Now: time.Now}
	handler.NewOAuthConsentHandler(consent, reg).Register(app, api, requireAuth, rl)

	h := adaptor.HTTPHandler(provider)
	app.All("/oauth/*", h)
	app.Get("/.well-known/oauth-authorization-server", h)
	app.Get("/.well-known/openid-configuration", h)
	return consent
}
