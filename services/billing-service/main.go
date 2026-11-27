// billing-service: plans, subscriptions, invoices and the AI credit wallet (ADR-048).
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

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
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
	store := repository.NewStore(pool)

	// The publisher dials on its first publish, so a dead broker never keeps billing-service from
	// serving HTTP; events wait in the outbox and the relay retries.
	pub := queue.NewRabbitPublisher(cfg.RabbitURL)
	defer pub.Close()
	relayDone := make(chan struct{})
	go func() {
		defer close(relayDone)
		queue.RunOutboxRelay(ctx, store, pub, time.Second)
	}()

	accounts := usecase.NewAccountUsecase(store, time.Now)
	wallets := usecase.NewWalletUsecase(store)
	subs := usecase.NewSubscriptionUsecase(store, time.Now, usecase.QRConfig{BankBIN: cfg.VietQRBankBIN,
		AccountNo: cfg.VietQRAccountNo, AccountName: cfg.VietQRAccountName})
	subs.Stripe = provider.NewStripe(provider.StripeConfig{SecretKey: cfg.StripeSecretKey,
		WebhookSecret: cfg.StripeWebhookSecret, SuccessURL: cfg.StripeSuccessURL, CancelURL: cfg.StripeCancelURL})
	credits := usecase.NewCreditUsecase(store, time.Now)
	if cfg.ReceiptSigningKey != "" {
		priv, kid, err := usecase.ParseReceiptKey(cfg.ReceiptSigningKey)
		if err != nil {
			log.Fatalf("billing-service: GEN_RECEIPT_SIGNING_KEY: %v", err)
		}
		credits.SetReceiptKey(priv, kid)
		log.Printf("billing-service: generation receipts on, kid %s", kid)
	}
	quotes := usecase.NewQuoteUsecase(store, credits, []byte(cfg.MCPConfirmSecret), time.Now)
	quotes.ElicitationHosts = cfg.ElicitationHosts
	go queue.RunConsumer(ctx, cfg.RabbitURL, map[string]queue.Handler{
		queue.TopicPaymentReceived:     subs.HandlePaymentReceived,
		usecase.TopicAICompleted:       credits.HandleCompleted,
		queue.TopicAccountRegistered:   accounts.HandleRegistered,
		queue.TopicKYCReviewed:         accounts.HandleKYCReviewed,
		queue.TopicProfileCompleteness: accounts.HandleProfileCompleteness,
	})
	// Lifecycle sweep, safe on many pods (SKIP LOCKED): invoice expiry, renewal reminders, grace and
	// expiry, refunds of AI generations with no result, then the monthly Free credit rollover.
	sweepDone := make(chan struct{})
	go func() {
		defer close(sweepDone)
		for {
			if err := subs.Sweep(ctx, time.Now().UTC()); err != nil {
				log.Printf("subscription sweep: %v", err)
			}
			if n, err := credits.ReleaseStale(ctx, time.Now().UTC()); err != nil {
				log.Printf("ai generation sweep: %v", err)
			} else if n > 0 {
				log.Printf("ai generation sweep: refunded %d", n)
			}
			if n, err := quotes.ExpireAndPurge(ctx); err != nil {
				log.Printf("ai quote sweep: %v", err)
			} else if n > 0 {
				log.Printf("ai quote sweep: expired %d", n)
			}
			if n, err := wallets.Rollover(ctx, time.Now().UTC()); err != nil {
				log.Printf("credit rollover: %v", err)
			} else if n > 0 {
				log.Printf("credit rollover: %d wallet(s)", n)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(cfg.SweepInterval):
			}
		}
	}()

	app := fiber.New(fiber.Config{AppName: "billing-service", DisableStartupMessage: true, BodyLimit: 64 << 10})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "billing-service"})
	})
	h := handler.New(accounts, cfg.Rails())
	h.Subs, h.Credits, h.Quotes = subs, credits, quotes
	h.Admin = usecase.NewAdminUsecase(store, time.Now, subs, accounts)
	h.Register(app, goauth.InternalAuth(cfg.InternalHMACSecret))

	go func() {
		log.Printf("billing-service listening on :%s", cfg.Port)
		if err := app.Listen(":" + cfg.Port); err != nil {
			log.Fatalf("listen: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	_ = app.ShutdownWithTimeout(10 * time.Second)
	cancel()
	for name, done := range map[string]chan struct{}{"outbox relay": relayDone, "sweep": sweepDone} {
		select {
		case <-done:
		case <-time.After(10 * time.Second):
			log.Printf("%s did not stop in time", name)
		}
	}
}
