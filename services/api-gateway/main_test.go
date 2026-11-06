package main

import (
	"io"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v2"
)

// app.Test's peer address is 0.0.0.0.
func TestAppConfig_TrustedProxies_ForwardedClientOnlyFromTrustedPeer(t *testing.T) {
	for _, tc := range []struct{ trusted, want string }{
		{"", "0.0.0.0"},                              // unset: the TCP peer, header ignored
		{"10.0.0.0/8", "0.0.0.0"},                    // peer not trusted: header ignored
		{"172.16.0.0/12, 0.0.0.0/32", "203.0.113.7"}, // trusted peer: first forwarded address
	} {
		app := fiber.New(appConfig(tc.trusted))
		app.Get("/", func(c *fiber.Ctx) error { return c.SendString(c.IP()) })
		req := httptest.NewRequest("GET", "/", nil)
		req.Header.Set("X-Forwarded-For", "203.0.113.7, 10.1.2.3")
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		if string(body) != tc.want {
			t.Errorf("TRUSTED_PROXIES=%q: c.IP() = %q, want %q", tc.trusted, body, tc.want)
		}
	}
}
