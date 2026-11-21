// mcp-server exposes Prova to MCP clients (Claude, ChatGPT, …) over Streamable HTTP
// (ADR-060). It is stateless (no database, no business logic): every tool calls the API
// Gateway with the user's own OAuth access token.
package main

import (
	"context"
	"errors"
	"log"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/modelcontextprotocol/go-sdk/oauthex"

	"github.com/Tuanzeebee/Freelance-Digital/services/mcp-server/internal/gateway"
	"github.com/Tuanzeebee/Freelance-Digital/services/mcp-server/internal/tokens"
	"github.com/Tuanzeebee/Freelance-Digital/services/mcp-server/internal/tools"
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

// Config is read from the environment.
type Config struct {
	Port, GatewayURL, JWKSURL, Issuer, ResourceURL, WebBaseURL string
	ConfirmSecret                                              []byte
}

func loadConfig() Config {
	issuer := strings.TrimRight(env("OAUTH_ISSUER", "http://localhost:8080"), "/")
	secret := os.Getenv("MCP_CONFIRM_SECRET")
	if secret == "" {
		if os.Getenv("APP_ENV") == "production" {
			log.Fatal("MCP_CONFIRM_SECRET must be set in production")
		}
		secret = "dev-mcp-confirm-secret" // #nosec G101 -- dev-only fallback, refused in production
	}
	return Config{
		Port:          env("PORT", "8090"),
		GatewayURL:    strings.TrimRight(env("GATEWAY_URL", "http://api-gateway:8080"), "/"),
		JWKSURL:       env("JWKS_URL", "http://user-service:8081/.well-known/jwks.json"),
		Issuer:        issuer,
		ResourceURL:   env("MCP_RESOURCE_URL", issuer+"/mcp"),
		WebBaseURL:    strings.TrimRight(env("WEB_BASE_URL", "http://localhost:3000"), "/"),
		ConfirmSecret: []byte(secret),
	}
}

// Scopes the server advertises.
var Scopes = []string{"search", "credits", "ai.generate", "drafts.create"}

// NewHandler builds the HTTP surface: /mcp behind the bearer check, the RFC 9728 metadata, /health.
func NewHandler(cfg Config, checker tokens.Checker, logger *slog.Logger) http.Handler {
	server := mcp.NewServer(&mcp.Implementation{Name: "prova", Title: "Prova", Version: "1.0.0",
		WebsiteURL: cfg.WebBaseURL}, &mcp.ServerOptions{
		Instructions: "Prova: search jobs and freelancers, run Prova's AI (each paid run needs the user's own " +
			"confirmation of its Credit cost) and create drafts. Drafts are reviewed, edited and published only on Prova Web.",
	})
	server.AddReceivingMiddleware(tools.LoggingMiddleware(logger))
	tools.Register(server, tools.Deps{GW: gateway.New(cfg.GatewayURL), WebBaseURL: cfg.WebBaseURL, ConfirmSecret: cfg.ConfirmSecret})

	metaURL := cfg.Issuer + "/.well-known/oauth-protected-resource/mcp"
	streamable := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server },
		&mcp.StreamableHTTPOptions{SessionTimeout: 30 * time.Minute, Logger: logger})
	bearer := auth.RequireBearerToken(tokens.Verifier(checker), &auth.RequireBearerTokenOptions{ResourceMetadataURL: metaURL})

	prm := auth.ProtectedResourceMetadataHandler(&oauthex.ProtectedResourceMetadata{
		Resource:               cfg.ResourceURL,
		AuthorizationServers:   []string{cfg.Issuer},
		ScopesSupported:        Scopes,
		BearerMethodsSupported: []string{"header"},
		ResourceName:           "Prova",
	})
	mux := http.NewServeMux()
	mux.Handle("/mcp", bearer(streamable))
	mux.Handle("/.well-known/oauth-protected-resource", prm)
	mux.Handle("/.well-known/oauth-protected-resource/mcp", prm)
	mux.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok","service":"mcp-server"}`))
	})
	return mux
}

func main() {
	cfg := loadConfig()
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	srv := &http.Server{Addr: ":" + cfg.Port, Handler: NewHandler(cfg, tokens.New(cfg.JWKSURL, cfg.Issuer), logger),
		ReadHeaderTimeout: 10 * time.Second}
	go func() {
		logger.Info("mcp-server listening", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("listen: %v", err)
		}
	}()
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}
