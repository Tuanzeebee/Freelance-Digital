package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	recoverer "github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/gofiber/fiber/v2/middleware/requestid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/event"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/nftsync"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/privy"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/storage"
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
	privyRepo := repository.NewPrivyRepository(pool)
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
	githubOAuth := oauth.NewGitHubProvider(cfg.GitHubClientID, cfg.GitHubClientSecret, cfg.GitHubRedirectURL)
	if !githubOAuth.Configured() {
		log.Println("WARNING: GITHUB_CLIENT_ID/SECRET not set — /auth/oauth/github returns 503")
	}

	// Privy login (ADR-010): nil verifier => /auth/privy/* returns 503. A key
	// that does not parse is a deploy error, so stop at startup.
	var privyVerifier *privy.Verifier
	if cfg.PrivyAppID != "" && cfg.PrivyVerificationKey != "" {
		if privyVerifier, err = privy.NewVerifier(cfg.PrivyAppID, cfg.PrivyVerificationKey); err != nil {
			log.Fatalf("privy verifier: %v", err)
		}
	} else {
		log.Println("WARNING: PRIVY_APP_ID/PRIVY_VERIFICATION_KEY not set — /auth/privy/* returns 503")
	}

	auditWriter := usecase.NewAuditWriter(auditRepo, cfg.AuditQueueSize)
	go usecase.MaintainAuditPartitions(ctx, auditRepo, 3, 24*time.Hour)
	defer func() {
		shutdownCtx, c := context.WithTimeout(context.Background(), 5*time.Second)
		defer c()
		auditWriter.Stop(shutdownCtx)
	}()

	authUC := usecase.NewAuthUsecase(usecase.AuthDeps{
		Accounts:       accountRepo,
		Refresh:        refreshRepo,
		RBAC:           rbacRepo,
		Outbox:         outboxRepo,
		Wallets:        walletRepo,
		TOTP:           totpRepo,
		OAuth:          oauthRepo,
		Tx:             txRunner,
		Tokens:         tokens,
		Codes:          codes,
		Mail:           mail,
		Audit:          auditWriter,
		TOTPCipher:     totpCipher,
		OAuthProviders: map[string]oauth.Provider{"google": googleOAuth, "github": githubOAuth},
		Privy:          privyVerifier,
		PrivyRepo:      privyRepo,
		RefreshTTL:     cfg.JWTRefreshTTL,
		DefaultRole:    cfg.DefaultRole,
		AppURL:         cfg.AppURL,
		SIWEDomain:     cfg.SIWEDomain,
		SIWEURI:        cfg.SIWEURI,
		SIWEChainIDs:   cfg.SIWEChainIDs,
	})
	rbacUC := usecase.NewRBACUsecase(accountRepo, rbacRepo)
	rbacUC.SetTx(txRunner)

	// Module 02: profile storage + usecase
	mediaStore, err := storage.NewDisk(cfg.MediaDir, cfg.MediaBaseURL)
	if err != nil {
		log.Fatalf("media storage: %v", err)
	}
	profileRepo := repository.NewProfileRepository(pool)
	profileUC := usecase.NewProfileUsecase(usecase.ProfileDeps{
		Profiles: profileRepo,
		Skills:   repository.NewSkillRepository(pool),
		Tx:       txRunner,
		Store:    mediaStore,
		Cache:    codes, // §1: Redis cache for guest public-profile views
		CacheTTL: time.Minute,
	})
	reviewUC := usecase.NewReviewUsecase(usecase.ReviewDeps{
		Reviews:  repository.NewReviewRepository(pool),
		Profiles: profileRepo,
		Tx:       txRunner,
		Window:   cfg.ReviewWindow,
	})
	portfolioUC := usecase.NewPortfolioUsecase(usecase.PortfolioDeps{
		Portfolio: repository.NewPortfolioRepository(pool),
		Profiles:  profileRepo,
		Wallets:   walletRepo,
		Tx:        txRunner,
	})

	// Module 02 §6.4: KYC documents — separate PRIVATE store, encrypted at rest.
	kycKey := cfg.KYCEncKey
	if kycKey == "" {
		kycKey, err = crypto.GenerateAEADKey()
		if err != nil {
			log.Fatalf("kyc key: %v", err)
		}
		log.Println("WARNING: KYC_ENC_KEY not set — using an ephemeral key (dev only, stored KYC docs unreadable after restart)")
	}
	kycCipher, err := crypto.NewAEAD(kycKey)
	if err != nil {
		log.Fatalf("kyc cipher: %v", err)
	}
	kycStore, err := newKYCStore(cfg)
	if err != nil {
		log.Fatalf("kyc storage: %v", err)
	}
	kycUC := usecase.NewKYCUsecase(usecase.KYCDeps{
		KYC:           repository.NewKYCRepository(pool),
		Profiles:      profileRepo,
		Tx:            txRunner,
		Store:         kycStore,
		Cipher:        kycCipher,
		NumberKey:     deriveKYCNumberKey(kycKey),
		AppURL:        cfg.AppURL,
		Audit:         auditWriter,
		ConfThreshold: cfg.KYCConfThreshold,
		MaxPerDay:     cfg.KYCMaxPerDay,
	})

	// --- Transactional outbox worker (spec §9)
	if cfg.RabbitMQURL != "" {
		publisher := event.NewPublisher(cfg.RabbitMQURL)
		defer publisher.Close()
		worker := event.NewWorker(outboxRepo, publisher, time.Second)
		go worker.Run(ctx)

		// Module 02 §5: consume cross-service events (idempotent handlers).
		consumer := event.NewConsumer(cfg.RabbitMQURL, "user-service.profile")
		consumer.Handle("user.presence_seen", usecase.NewPresenceUsecase(repository.NewPresenceRepository(pool)).HandleSeen)
		consumer.Handle("escrow.completed", reviewUC.HandleEscrowCompleted)
		consumer.Handle("moderation.review_hidden", reviewUC.HandleReviewHidden)
		consumer.Handle("asset.listed", portfolioUC.HandleAssetListed)
		consumer.Handle("asset.delisted", portfolioUC.HandleAssetDelisted)
		consumer.Handle("nft.transferred", portfolioUC.HandleNFTTransferred)
		consumer.Handle("asset.registered", portfolioUC.HandleAssetRegistered)
		consumer.Handle("kyc.ocr_completed", kycUC.HandleOCRCompleted)
		// Module 06 (ADR-006 Q9): strikes reached the threshold.
		consumer.Handle("account.suspend_requested", authUC.HandleSuspendRequested)
		go consumer.Run(ctx)
	} else {
		log.Println("WARNING: RABBITMQ_URL not set — outbox events accumulate unpublished, review gate never opens")
	}

	// --- HTTP
	// BehindGateway: per-IP rate limits key on the real client, not the gateway container.
	app := fiber.New(goauth.BehindGateway(fiber.Config{
		AppName:               "user-service",
		DisableStartupMessage: true,
		BodyLimit:             8 << 20, // avatar/KYC multipart: 5MB file + form overhead
	}))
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
	purgeDeps := usecase.AccountPurgeDeps{Purge: repository.NewAccountPurgeRepository(pool), Privy: privyRepo, Store: kycStore}
	if cfg.PrivyAppID != "" && cfg.PrivyAppSecret != "" {
		purgeDeps.Client = privy.NewClient(cfg.PrivyAppID, cfg.PrivyAppSecret)
	}
	deletionUC := usecase.NewAccountDeletionUsecase(txRunner, accountRepo, rbacRepo, codes, time.Now).WithPurge(purgeDeps)
	handler.NewMeHandler(accountRepo, rbacUC, walletRepo, usecase.NewOnboardingUsecase(txRunner, time.Now), usecase.NewTourUsecase(accountRepo), usecase.NewTermsUsecase(accountRepo, time.Now), deletionUC).Register(api, requireAuth, rl)
	handler.NewRBACHandler(rbacUC).Register(api, requireAuth, requireAdmin)
	// Prova Admin (ADR-036): queries over the admin_read views and shared dashboards.
	handler.NewAdminHandler(usecase.NewAdminQueryUsecase(repository.NewAdminRepository(pool), time.Now), auditWriter).
		Register(api, requireAuth, requireAdmin)
	requireBan := middleware.RequirePermission("ADMIN_BAN_USER_ALL", middleware.RequirePermissionOptions{
		RBAC:   rbacUC,
		Audit:  auditWriter,
		Action: "ADMIN_BAN_USER",
	})
	handler.NewAdminUserHandler(usecase.NewAdminUserUsecase(accountRepo, rbacUC, txRunner, auditWriter, time.Now)).
		Register(api, requireAuth, requireBan)

	// Module 02: profile routes trust the gateway-verified identity (D6 HMAC
	// headers), NOT a locally re-verified JWT — direct calls must come signed.
	requireIdentity := goauth.InternalAuth(cfg.InternalHMACSecret)
	optionalIdentity := goauth.InternalAuth(cfg.InternalHMACSecret, goauth.InternalAuthOptions{Optional: true})
	requireService := goauth.ServiceAuth(cfg.InternalHMACSecret)
	handler.RegisterProfileOverview(api, requireIdentity, usecase.NewOverviewUsecase(repository.NewOverviewRepository(pool)))
	handler.NewProfileHandler(profileUC, reviewUC, portfolioUC, kycUC).Register(api, requireIdentity, optionalIdentity, requireService)
	requireKYCReview := middleware.RequirePermission("KYC_REVIEW_ALL", middleware.RequirePermissionOptions{
		RBAC:   rbacUC,
		Audit:  auditWriter,
		Action: "KYC_REVIEW",
	})
	kycAdmin := handler.NewKYCAdminHandler(kycUC)
	kycAdmin.Register(api, requireAuth, requireKYCReview)
	kycAdmin.RegisterHandoff(api, rl)
	// ADR-049: admin review of skill proposals.
	requireSkillReview := middleware.RequirePermission("SKILL_CATALOG_MANAGE_ALL", middleware.RequirePermissionOptions{
		RBAC:   rbacUC,
		Audit:  auditWriter,
		Action: "SKILL_REVIEW",
	})
	handler.NewSkillAdminHandler(profileUC).Register(api, requireAuth, requireSkillReview)

	// §6.1 TEMPORARY cron fallback for portfolio NFTs. TODO(M13): delete when
	// the indexer publishes nft.transferred — never run both.
	if cfg.NFTFallbackEnabled {
		syncer := nftsync.NewSyncer(nftsync.Deps{
			Fetch: &nftsync.GlacierFetcher{BaseURL: cfg.GlacierBaseURL},
			ListWallets: func(ctx context.Context, limit, offset int) ([]nftsync.Wallet, error) {
				rows, err := walletRepo.ListAll(ctx, limit, offset)
				if err != nil {
					return nil, err
				}
				out := make([]nftsync.Wallet, len(rows))
				for i, w := range rows {
					chain := w.ChainID
					if chain == 0 {
						chain = cfg.NFTFallbackChainID
					}
					out[i] = nftsync.Wallet{AccountID: w.AccountID, Address: w.WalletAddress, ChainID: chain}
				}
				return out, nil
			},
			Upsert: portfolioUC.UpsertOwnedNFT,
		}, cfg.NFTFallbackInterval)
		go syncer.Run(ctx)
	}
	go kycUC.RunSweep(ctx)
	go deletionUC.RunSweep(ctx)

	// MCP authorization server (ADR-060): /oauth/* and the discovery documents.
	oauthConsent := mountOAuthServer(ctx, app, api, cfg, pool, txRunner, accountRepo, rbacRepo, auditWriter, tokens, authUC, requireAuth, rl)
	go oauthConsent.RunSweep(ctx)
	app.Static("/media", cfg.MediaDir) // public media (avatars); KYC docs never land here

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

// newKYCStore picks the private document store. Neither has a public URL.
func newKYCStore(cfg *config.Config) (storage.Private, error) {
	if cfg.KYCStorage == "minio" {
		return storage.NewMinIO(storage.MinIOConfig{
			Endpoint: cfg.MinIOEndpoint, AccessKey: cfg.MinIOAccessKey, SecretKey: cfg.MinIOSecretKey,
			Bucket: cfg.KYCBucket, UseSSL: cfg.MinIOUseSSL,
		})
	}
	return storage.NewDisk(cfg.KYCDir, "")
}

// deriveKYCNumberKey gives document-number hashing its own key, so a leak of
// the hashes reveals nothing about the key encrypting the documents.
func deriveKYCNumberKey(encKey string) []byte {
	mac := hmac.New(sha256.New, []byte(encKey))
	mac.Write([]byte("kyc-doc-number-hmac"))
	return mac.Sum(nil)
}
