package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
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

	// --- Repositories
	accountRepo := repository.NewAccountRepository(pool)
	rbacRepo := repository.NewRBACRepository(pool)
	refreshRepo := repository.NewRefreshTokenRepository(pool)
	auditRepo := repository.NewAuditRepository(pool)

	// --- Domain services
	tokens := usecase.NewTokenService(cfg.JWTSecret, cfg.JWTAccessTTL)
	auditWriter := usecase.NewAuditWriter(auditRepo, cfg.AuditQueueSize)
	defer func() {
		shutdownCtx, c := context.WithTimeout(context.Background(), 5*time.Second)
		defer c()
		auditWriter.Stop(shutdownCtx)
	}()

	authUC := usecase.NewAuthUsecase(accountRepo, refreshRepo, rbacRepo, tokens, cfg.BcryptCost, cfg.JWTRefreshTTL, "FREELANCER")
	rbacUC := usecase.NewRBACUsecase(accountRepo, rbacRepo)

	// --- HTTP
	app := fiber.New(fiber.Config{
		AppName:               "user-service",
		DisableStartupMessage: true,
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "user-service"})
	})

	api := app.Group("/api/v1")

	requireAuth := middleware.JWT(tokens)
	requireAdmin := middleware.RequirePermission("ADMIN_VIEW_ALL", middleware.RequirePermissionOptions{
		RBAC:   rbacUC,
		Audit:  auditWriter,
		Action: "ADMIN_ACCESS",
	})

	handler.NewAuthHandler(authUC).Register(api)
	handler.NewMeHandler(accountRepo, rbacUC).Register(api, requireAuth)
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
