package main

import (
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/api-gateway/internal/health"
	"github.com/Tuanzeebee/Freelance-Digital/services/api-gateway/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/api-gateway/internal/proxy"
)

// appConfig: behind Caddy (ADR-039) every request arrives from the proxy, so the client IP
// (rate limits, X-Forwarded-For to the services) is read from X-Forwarded-For, but only when
// the TCP peer is in TRUSTED_PROXIES (comma-separated IPs/CIDRs). Unset keeps the peer address,
// so a direct caller cannot spoof the header.
func appConfig(trustedProxies string) fiber.Config {
	cfg := fiber.Config{AppName: "api-gateway", DisableStartupMessage: true}
	if trusted := strings.FieldsFunc(trustedProxies, func(r rune) bool { return r == ',' || r == ' ' }); len(trusted) > 0 {
		cfg.ProxyHeader = fiber.HeaderXForwardedFor
		cfg.EnableTrustedProxyCheck = true
		cfg.TrustedProxies = trusted
		cfg.EnableIPValidation = true // first valid address of the header
	}
	return cfg
}

func main() {
	app := fiber.New(appConfig(os.Getenv("TRUSTED_PROXIES")))

	middleware.Register(app)
	health.Register(app)

	requireAuth, optionalAuth := middleware.Auth()
	mcp := middleware.NewMCPGuard() // ADR-060
	proxy.Register(app, proxy.Config{RequireAuth: requireAuth, OptionalAuth: optionalAuth,
		MCP: mcp.Require, WebOrMCP: mcp.WebOr})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	go func() {
		log.Printf("api-gateway listening on :%s", port)
		if err := app.Listen(":" + port); err != nil {
			log.Fatalf("server error: %v", err)
		}
	}()

	// Without this, SIGTERM (docker stop, every deploy) killed the process as PID 1
	// with exit 2 and cut in-flight requests; now they drain first.
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	_ = app.ShutdownWithTimeout(10 * time.Second)
}
