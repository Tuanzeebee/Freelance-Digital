package proxy

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
)

// streamTimeout bounds one MCP request end to end; a tool waiting on an elicitation answer
// stays well inside it.
const streamTimeout = 10 * time.Minute

// Request and response headers MCP Streamable HTTP needs (ADR-060), plus every Mcp-* header
// (2026-07-28 routes on Mcp-Method, Mcp-Name, Mcp-Param-*). Identity headers never pass:
// StripIdentityHeaders runs first, and mcp-server reads only the bearer token.
var (
	streamReqHeaders  = []string{"Authorization", "Content-Type", "Accept", "Last-Event-ID", "User-Agent"}
	streamRespHeaders = []string{"Content-Type", "Cache-Control", "WWW-Authenticate"}
)

func isMcpHeader(k string) bool { return len(k) > 4 && strings.EqualFold(k[:4], "Mcp-") }

var streamClient = &http.Client{Transport: &http.Transport{
	MaxIdleConnsPerHost:   32,
	IdleConnTimeout:       90 * time.Second,
	ResponseHeaderTimeout: streamTimeout,
	DisableCompression:    true,
}}

// streamProxy forwards to target and copies a text/event-stream answer event by event
// (fiber's proxy, on fasthttp's client, reads the whole body before answering).
func streamProxy(target string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		ctx, cancel := context.WithTimeout(context.Background(), streamTimeout)
		url := target
		if q := c.Request().URI().QueryString(); len(q) > 0 {
			url += "?" + string(q)
		}
		req, err := http.NewRequestWithContext(ctx, c.Method(), url, bytes.NewReader(c.Body()))
		if err != nil {
			cancel()
			return c.SendStatus(fiber.StatusBadGateway)
		}
		for _, h := range streamReqHeaders {
			if v := c.Get(h); v != "" {
				req.Header.Set(h, v)
			}
		}
		c.Request().Header.VisitAll(func(k, v []byte) {
			if isMcpHeader(string(k)) {
				req.Header.Add(string(k), string(v))
			}
		})
		req.Header.Set(fiber.HeaderXForwardedFor, c.IP())
		resp, err := streamClient.Do(req)
		if err != nil {
			cancel()
			return c.SendStatus(fiber.StatusBadGateway)
		}
		c.Status(resp.StatusCode)
		for _, h := range streamRespHeaders {
			if v := resp.Header.Get(h); v != "" {
				c.Set(h, v)
			}
		}
		for k, vs := range resp.Header {
			if isMcpHeader(k) && len(vs) > 0 {
				c.Set(k, vs[0])
			}
		}
		if mt, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type")); mt != "text/event-stream" {
			defer cancel()
			defer resp.Body.Close()
			body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
			if err != nil {
				return c.SendStatus(fiber.StatusBadGateway)
			}
			return c.Send(body)
		}
		c.Set("X-Accel-Buffering", "no")
		c.Context().SetBodyStreamWriter(func(w *bufio.Writer) {
			defer cancel()
			defer resp.Body.Close()
			buf := make([]byte, 4096)
			for {
				n, err := resp.Body.Read(buf)
				if n > 0 {
					if _, werr := w.Write(buf[:n]); werr != nil {
						return
					}
					if werr := w.Flush(); werr != nil {
						return // client went away
					}
				}
				if err != nil {
					return
				}
			}
		})
		return nil
	}
}
