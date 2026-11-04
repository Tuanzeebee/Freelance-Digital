package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/redis/go-redis/v9"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/consumer"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/storage"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/websocket"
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

	hub := websocket.NewHub()
	redisOptions, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		log.Fatal("invalid presence REDIS_URL")
	}
	redisOptions.DialTimeout = 2 * time.Second
	redisOptions.ReadTimeout = time.Second
	redisOptions.WriteTimeout = time.Second
	redisOptions.ContextTimeoutEnabled = true
	rdb := redis.NewClient(redisOptions)
	defer rdb.Close()
	store := repository.NewStore(pool)
	cache := repository.NewPresenceCache(rdb)
	publisher := consumer.NewFanoutPublisher(cfg.RabbitURL)
	presence := usecase.NewPresenceUsecase(cache, store, publisher)
	// Stored notifications go out as notification.created; every pod's RunFanout pushes them to the
	// sockets it holds (spec D9).
	uc := usecase.NewNotificationUsecase(repository.NewStore(pool), consumer.NewFanoutPublisher(cfg.RabbitURL))
	ingestDone := make(chan struct{})
	go func() {
		defer close(ingestDone)
		// Run returns only when ctx is cancelled; it reconnects by itself after a broker outage.
		_ = consumer.Run(ctx, cfg.RabbitURL, uc.Ingest)
	}()
	go consumer.RunFanout(ctx, cfg.RabbitURL, hub)

	app := fiber.New(fiber.Config{
		AppName:               "notification-service",
		DisableStartupMessage: true,
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "notification-service"})
	})
	handler.New(uc, hub).WithPresence(presence).Register(app, goauth.InternalAuth(cfg.InternalHMACSecret))
	chat := usecase.NewChatUsecase(store, publisher).WithPresence(cache).WithNotifications(publisher).WithSignals(publisher)
	if cfg.MinioEndpoint != "" && cfg.ClamdAddr != "" {
		blob, err := storage.New(storage.Config{Endpoint: cfg.MinioEndpoint, PublicEndpoint: cfg.MinioPublicEndpoint, AccessKey: cfg.MinioAccessKey, SecretKey: cfg.MinioSecretKey, UseSSL: cfg.MinioUseSSL})
		if err != nil {
			log.Fatalf("storage: %v", err)
		}
		chat.WithAttachments(blob, &filescan.Clamd{Addr: cfg.ClamdAddr, Timeout: 60 * time.Second}, usecase.AttachmentConfig{
			StagingBucket: cfg.ChatStagingBucket, Bucket: cfg.ChatAttachmentBucket, MaxBytes: cfg.ChatAttachmentMaxBytes, UploadTTL: 15 * time.Minute})
	} else {
		log.Println("chat attachments off: MINIO_ENDPOINT or CLAMD_ADDR not set")
	}
	chat.WithCalls(usecase.CallConfig{STUNURLs: cfg.ChatSTUNURLs, TURNURLs: cfg.ChatTURNURLs, TURNSecret: cfg.ChatTURNSecret})
	if len(cfg.ChatTURNURLs) == 0 || cfg.ChatTURNSecret == "" {
		log.Println("chat calls without TURN: peers behind strict NAT may not connect")
	}
	handler.RegisterChat(app, goauth.InternalAuth(cfg.InternalHMACSecret), chat)

	go func() {
		log.Printf("notification-service listening on :%s", cfg.Port)
		if err := app.Listen(":" + cfg.Port); err != nil {
			log.Fatalf("listen: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	_ = app.ShutdownWithTimeout(10 * time.Second)
	cancel() // stop the consumer before the deferred pool.Close runs under it
	select {
	case <-ingestDone:
	case <-time.After(10 * time.Second):
		log.Println("event consumer did not stop in time")
	}
}
