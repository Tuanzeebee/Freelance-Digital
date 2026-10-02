package handler

import (
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/metrics"
)

// Metrics records count and latency per route template (never the raw path:
// case numbers would explode label cardinality).
func Metrics(c *fiber.Ctx) error {
	start := time.Now()
	err := c.Next()
	status := c.Response().StatusCode()
	if fe, ok := err.(*fiber.Error); ok {
		status = fe.Code
	}
	route := c.Route().Path
	if route == "/" && c.Path() != "/" {
		route = "unmatched"
	}
	metrics.HTTPRequests.Inc(c.Method(), route, strconv.Itoa(status))
	metrics.HTTPDuration.Observe(time.Since(start).Seconds(), c.Method(), route)
	return err
}

// MetricsEndpoint serves the Prometheus scrape (internal port only; the
// gateway never proxies it).
func MetricsEndpoint(c *fiber.Ctx) error {
	c.Set(fiber.HeaderContentType, "text/plain; version=0.0.4; charset=utf-8")
	metrics.Write(c)
	return nil
}
