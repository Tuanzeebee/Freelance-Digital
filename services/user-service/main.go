package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	recoverer "github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/gofiber/fiber/v2/middleware/requestid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/event"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	pool, err := db.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer pool.Close()

	rdb, err := redisx.New(ctx, cfg.RedisURL)
	if err != nil {
		log.Fatalf("redis: %v", err)
	}
	defer rdb.Close()
	codes := redisx.NewCodeStore(rdb)
	limiter := redisx.NewRateLimiter(rdb)

	// --- Repositories
	accountRepo := repository.NewAccountRepository(pool)
	rbacRepo := repository.NewRBACRepository(pool)
	refreshRepo := repository.NewRefreshTokenRepository(pool)
	auditRepo := repository.NewAuditRepository(pool)
	outboxRepo := repository.NewOutboxRepository(pool)
	walletRepo := repository.NewWalletRepository(pool)
	totpRepo := repository.NewTOTPRepository(pool)
	oauthRepo := repository.NewOAuthRepository(pool)
	txRunner := repository.NewTx(pool)

	// --- Domain services
	var extraPub []string
	if cfg.JWTPublicKeyPEMSecondary != "" {
		extraPub = append(extraPub, cfg.JWTPublicKeyPEMSecondary)
	}
	tokens, generatedKey, err := token.NewService(token.Config{
		PrivateKeyPEM:      cfg.JWTPrivateKeyPEM,
		ExtraPublicKeyPEMs: extraPub,
		Issuer:             cfg.JWTIssuer,
		Audience:           cfg.JWTAudience,
		AccessTTL:          cfg.JWTAccessTTL,
	})
	if err != nil {
		log.Fatalf("token service: %v", err)
	}
	if generatedKey {
		log.Println("WARNING: JWT_PRIVATE_KEY_PEM not set — using an ephemeral RSA keypair (dev only, sessions die on restart)")
	}

	var mail email.Sender = email.NoopSender{}
	if cfg.SMTPHost != "" {
		mail = email.NewSMTPSender(cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPFrom, cfg.SMTPUser, cfg.SMTPPass)
	} else {
		log.Println("WARNING: SMTP_HOST not set — OTP/reset emails are dropped (noop sender)")
	}

	totpKey := cfg.TOTPEncKey
	if totpKey == "" {
		totpKey, err = crypto.GenerateAEADKey()
		if err != nil {
			log.Fatalf("totp key: %v", err)
		}
		log.Println("WARNING: TOTP_ENC_KEY not set — using an ephemeral key (dev only, enrolled 2FA secrets die on restart)")
	}
	totpCipher, err := crypto.NewAEAD(totpKey)
	if err != nil {
		log.Fatalf("totp cipher: %v", err)
	}

	googleOAuth := oauth.NewGoogleProvider(cfg.GoogleClientID, cfg.GoogleClientSecret, cfg.OAuthRedirectURL)
	if !googleOAuth.Configured() {
		log.Println("WARNING: GOOGLE_CLIENT_ID/SECRET not set — /auth/oauth/google returns 503")
	}

	auditWriter := usecase.NewAuditWriter(auditRepo, cfg.AuditQueueSize)
	defer func() {
		shutdownCtx, c := context.WithTimeout(context.Background(), 5*time.Second)
		defer c()
		auditWriter.Stop(shutdownCtx)
	}()

	authUC := usecase.NewAuthUsecase(usecase.AuthDeps{
		Accounts:      accountRepo,
		Refresh:       refreshRepo,
		RBAC:          rbacRepo,
		Outbox:        outboxRepo,
		Wallets:       walletRepo,
		TOTP:          totpRepo,
		OAuth:         oauthRepo,
		Tx:            txRunner,
		Tokens:        tokens,
		Codes:         codes,
		Mail:          mail,
		Audit:         auditWriter,
		TOTPCipher:    totpCipher,
		OAuthProvider: googleOAuth,
		RefreshTTL:    cfg.JWTRefreshTTL,
		DefaultRole:   cfg.DefaultRole,
		AppURL:        cfg.AppURL,
		SIWEDomain:    cfg.SIWEDomain,
		SIWEURI:       cfg.SIWEURI,
		SIWEChainIDs:  cfg.SIWEChainIDs,
	})
	rbacUC := usecase.NewRBACUsecase(accountRepo, rbacRepo)

	// --- Transactional outbox worker (spec §9)
	if cfg.RabbitMQURL != "" {
		publisher := event.NewPublisher(cfg.RabbitMQURL)
		defer publisher.Close()
		worker := event.NewWorker(outboxRepo, publisher, time.Second)
		go worker.Run(ctx)
	} else {
		log.Println("WARNING: RABBITMQ_URL not set — outbox events accumulate unpublished")
	}

	// --- HTTP
	app := fiber.New(fiber.Config{
		AppName:               "user-service",
		DisableStartupMessage: true,
	})
	app.Use(requestid.New())
	app.Use(recoverer.New()) // a panicking handler must never kill the process
	app.Use(cors.New(cors.Config{
		AllowOrigins:     cfg.CORSOrigins, // §6.6: explicit allowlist, never "*"
		AllowCredentials: true,
		AllowHeaders:     "Origin, Content-Type, Accept, Authorization, X-Client-Type",
	}))
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "user-service"})
	})
	// Offline JWT verification for every other service (spec §1 rule 2).
	app.Get("/.well-known/jwks.json", func(c *fiber.Ctx) error {
		doc, err := tokens.JWKS()
		if err != nil {
			return c.SendStatus(fiber.StatusInternalServerError)
		}
		c.Set(fiber.HeaderCacheControl, "public, max-age=600")
		c.Type("json")
		return c.Send(doc)
	})

	api := app.Group("/api/v1")

	requireAuth := middleware.JWT(tokens, authUC)
	requireAdmin := middleware.RequirePermission("ADMIN_VIEW_ALL", middleware.RequirePermissionOptions{
		RBAC:   rbacUC,
		Audit:  auditWriter,
		Action: "ADMIN_ACCESS",
	})
	var rlBackend middleware.Limiter
	if cfg.RateLimitEnabled {
		rlBackend = limiter
	} else {
		log.Println("WARNING: RATE_LIMIT_ENABLED=false — public endpoints are UNTHROTTLED (dev/load-test only)")
	}
	rl := func(l handler.RouteLimit) fiber.Handler {
		return middleware.RateLimit(rlBackend, l.Scope, l.Limit, l.Window)
	}

	// rlBackend (not limiter) so the per-key handler limits honor the knob too.
	handler.NewAuthHandler(authUC, rlBackend, cfg.AppURL).Register(api, requireAuth, rl)
	handler.NewMeHandler(accountRepo, rbacUC, walletRepo).Register(api, requireAuth)
	handler.NewRBACHandler(rbacUC).Register(api, requireAuth, requireAdmin)

	// --- Run with graceful shutdown
	go func() {
		log.Printf("user-service listening on :%s", cfg.Port)
		if err := app.Listen(":" + cfg.Port); err != nil {
			log.Fatalf("listen: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	_ = app.ShutdownWithTimeout(10 * time.Second)
}
