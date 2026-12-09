package goauth

import (
	"io"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v2"
)

func ipApp(t *testing.T, trusted string) *fiber.App {
	t.Helper()
	t.Setenv("GATEWAY_TRUSTED_PROXIES", trusted)
	app := fiber.New(BehindGateway(fiber.Config{}))
	app.Get("/", func(c *fiber.Ctx) error { return c.SendString(c.IP()) })
	return app
}

func ipOf(t *testing.T, app *fiber.App, xff string) string {
	t.Helper()
	req := httptest.NewRequest("GET", "/", nil)
	if xff != "" {
		req.Header.Set("X-Forwarded-For", xff)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(resp.Body)
	return string(b)
}

// app.Test connects from 0.0.0.0: trust it to stand in for the gateway.
func TestBehindGateway_TrustedPeer_UsesForwardedClient(t *testing.T) {
	app := ipApp(t, "0.0.0.0/32")
	if got := ipOf(t, app, "203.0.113.7"); got != "203.0.113.7" {
		t.Fatalf("got %q", got)
	}
	if got := ipOf(t, app, "198.51.100.1"); got != "198.51.100.1" {
		t.Fatalf("two clients must get two addresses, got %q", got)
	}
}

func TestBehindGateway_UntrustedPeer_IgnoresHeader(t *testing.T) {
	app := ipApp(t, "10.0.0.0/8")
	if got := ipOf(t, app, "203.0.113.7"); got == "203.0.113.7" {
		t.Fatal("spoofed X-Forwarded-For accepted from an untrusted peer")
	}
}

func TestBehindGateway_DefaultNetworks(t *testing.T) {
	t.Setenv("GATEWAY_TRUSTED_PROXIES", "")
	cfg := BehindGateway(fiber.Config{AppName: "x", BodyLimit: 1})
	if cfg.AppName != "x" || cfg.BodyLimit != 1 || cfg.ProxyHeader != fiber.HeaderXForwardedFor || !cfg.EnableTrustedProxyCheck || len(cfg.TrustedProxies) != 6 {
		t.Fatalf("%+v", cfg)
	}
}
