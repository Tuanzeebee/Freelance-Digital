package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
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

	rabbit, err := queue.NewRabbitPublisher(cfg.RabbitURL)
	if err != nil {
		log.Fatalf("rabbitmq: %v", err)
	}
	defer rabbit.Close()

	rdb, err := redisx.New(ctx, cfg.RedisURL)
	if err != nil {
		log.Fatalf("redis: %v", err)
	}
	defer rdb.Close()

	store := repository.NewStore(pool)
	if cfg.DevRoutes() { // POST /dev/clock moves this clock; must be set before any usecase is built
		usecase.Clock = usecase.NewDevClock(store).Now
	}
	sandbox := provider.NewSandbox(cfg.SandboxSecret, cfg.VietQRBankBIN, cfg.VietQRAccountNo, cfg.VietQRAccountName)
	offers := usecase.NewOfferUsecase(store)
	orders := usecase.NewOrderUsecase(store, sandbox, usecase.OrderSettings{
		FeeBps: cfg.FeeBps, QRTTL: cfg.QRTTL, WalletTTL: cfg.WalletTTL, ChainID: cfg.ChainID, Treasury: cfg.Treasury,
		RiskHoldbackBps: cfg.RiskHoldbackBps, ClaimDays: cfg.PostReleaseClaimDays,
		Sandbox: usecase.SandboxSettings{Enabled: cfg.SandboxEnabled, ChainID: cfg.SandboxChainID, Contract: cfg.EscrowContract}})
	funding := usecase.NewFundingUsecase(store, cfg.DataKey, cfg.ChainID, cfg.Treasury)
	settle := usecase.NewSettleUsecase(store, cfg.ReserveBps)
	settle.SetClaimDays(cfg.PostReleaseClaimDays)
	anchors := usecase.NewAnchorUsecase(store, cfg.AnchorRetryAfter, cfg.ExplorerURL)
	payouts := usecase.NewPayoutUsecase(store, cfg.DataKey)
	chainSettle := usecase.NewChainSettleUsecase(store)
	sandboxCfg := usecase.SandboxSettings{Enabled: cfg.SandboxEnabled, ChainID: cfg.SandboxChainID, Contract: cfg.EscrowContract}
	topups := usecase.NewTopupUsecase(store, usecase.TopupSettings{Sandbox: sandboxCfg, DailyMax: cfg.TopupQuotaDaily, PublicURL: cfg.TopupPublicURL})
	chainSettle.OnFaucetResult = topups.ApplyResult
	payouts.SetProviderManaged(cfg.EscrowProvider != config.ProviderManual)
	if p := provider.New(cfg.EscrowProvider, store); p != nil { // admin Lookup before approving "not transferred"
		payouts.SetProvider(p, cfg.ProviderCallTimeout)
	}

	// Offer projection: prices are snapshotted from here, never fetched from
	// asset-service (ADR-004 P2). The outbox relay runs in escrow-worker.
	go rabbit.ConsumeForever(ctx, queue.CatalogQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAssetListed, Handle: offers.ApplyListed},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAssetPriceChanged, Handle: offers.ApplyListed},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAssetDelisted, Handle: offers.ApplyDelisted},
		// ADR-054: a seller's SANDBOX role is not in the buyer's token.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicSandboxChanged, Handle: usecase.NewSandboxUsecase(store).Apply},
	})
	// Wallet rail outcomes from blockchain-service (ADR-004 P13).
	go rabbit.ConsumeForever(ctx, queue.PaymentsQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicChainConfirmed, Handle: funding.ApplyChainConfirmed},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicChainRejected, Handle: funding.ApplyChainRejected},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAnchorConfirmed, Handle: anchors.ApplyConfirmed},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAnchorFailed, Handle: anchors.ApplyFailed},
		// ADR-054: quotes, deposits and on-chain settlement of contract orders.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicQuoteSigned, Handle: usecase.NewQuoteUsecase(store).ApplySigned},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicDealFunded, Handle: funding.ApplyEscrowFunded},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicChainCommandDone, Handle: chainSettle.ApplyResult},
	})
	// Dispute decisions from dispute-service (ADR-006 Q3/Q6).
	go rabbit.ConsumeForever(ctx, queue.DisputesQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicDisputeResolved, Handle: settle.ApplyDisputeResolved},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicDisputeWithdrawn, Handle: settle.ApplyDisputeWithdrawn},
		// Enforcement (ADR-006 Phase 6): the removed asset's orders, the seller's holdback.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicViolationEnforced, Handle: settle.ApplyViolationEnforced},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicViolationClosed, Handle: settle.ApplyViolationClosed},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicViolationRestored, Handle: settle.ApplyViolationRestored},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicSellerRiskRaised, Handle: orders.ApplySellerRisk},
	})

	// Never build SePay with an empty secret: an empty HMAC key accepts forged signatures.
	var sepay *provider.SePay
	if cfg.SePaySecret != "" {
		sepay = provider.NewSePay(cfg.SePaySecret, cfg.VietQRAccountNo)
	}

	// BehindGateway: per-IP rate limits (the SePay webhook included) key on the real client,
	// not the gateway container that every request comes from.
	app := fiber.New(goauth.BehindGateway(fiber.Config{
		AppName:               "escrow-service",
		DisableStartupMessage: true,
		BodyLimit:             64 << 10,
	}))
	app.Get("/health", func(c *fiber.Ctx) error {
		wallet := "disabled"
		if cfg.Treasury != "" {
			wallet = "enabled"
		}
		railQR := "sandbox"
		if sepay != nil {
			railQR = "sepay"
		}
		return c.JSON(fiber.Map{"status": "ok", "service": "escrow-service", "rail_qr": railQR, "rail_wallet": wallet,
			"escrow_provider": cfg.EscrowProvider})
	})
	app.Get("/metrics", handler.MetricsEndpoint)
	app.Use(handler.Metrics)
	(&handler.Handler{
		Orders: orders, Funding: funding, Settle: settle, Payouts: payouts, Anchors: anchors,
		Dev:     usecase.NewDevUsecase(store),
		Topups:  topupsRoute(cfg.SandboxEnabled, topups),
		Sandbox: sandbox, SePay: sepay, SandboxWebhook: cfg.SandboxWebhook(), Limiter: redisx.NewRateLimiter(rdb),
		DevRoute: cfg.DevRoutes(), ChainID: cfg.ChainID, Treasury: cfg.Treasury,
	}).Register(app, goauth.InternalAuth(cfg.InternalHMACSecret))
	if cfg.Treasury == "" {
		log.Println("PAYMENT_TREASURY_ADDRESS not set — wallet rail disabled (QR only)")
	}

	go func() {
		log.Printf("escrow-service listening on :%s", cfg.Port)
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

// topupsRoute keeps the wallet routes unregistered while the sandbox is off.
func topupsRoute(enabled bool, t *usecase.TopupUsecase) *usecase.TopupUsecase {
	if !enabled {
		return nil
	}
	return t
}
