package goauth

import (
	"os"
	"strings"

	"github.com/gofiber/fiber/v2"
)

// DefaultGatewayNetworks are the peers a service accepts X-Forwarded-For from: the private and
// loopback ranges the API gateway reaches it over (one Docker network; prod binds 127.0.0.1).
const DefaultGatewayNetworks = "127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,::1/128,fc00::/7"

// BehindGateway makes c.IP() the real client for a service that only the gateway calls. The
// gateway overwrites X-Forwarded-For with the client address; without this every request comes
// from the gateway container, so per-IP rate limits become one bucket shared by all users (and a
// single caller can lock everyone out, the payment webhook included). The header is read only
// from GATEWAY_TRUSTED_PROXIES peers (default DefaultGatewayNetworks), so a public caller cannot
// spoof it.
func BehindGateway(cfg fiber.Config) fiber.Config {
	raw := os.Getenv("GATEWAY_TRUSTED_PROXIES")
	if raw == "" {
		raw = DefaultGatewayNetworks
	}
	trusted := strings.FieldsFunc(raw, func(r rune) bool { return r == ',' || r == ' ' })
	cfg.ProxyHeader = fiber.HeaderXForwardedFor
	cfg.EnableTrustedProxyCheck = true
	cfg.TrustedProxies = trusted
	cfg.EnableIPValidation = true // first valid address of the header
	return cfg
}
