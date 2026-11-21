// Package tools maps each MCP tool to Gateway calls made with the user's own token. No
// business rule lives here: Prova's services decide; the tools translate (ADR-060).
package tools

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Tuanzeebee/Freelance-Digital/services/mcp-server/internal/gateway"
)

// Deps are what the tools need.
type Deps struct {
	GW            *gateway.Client
	WebBaseURL    string // https://provaspace.app
	ConfirmSecret []byte // MCP_CONFIRM_SECRET, shared with billing (elicitation confirmations)
	Now           func() time.Time
}

func (d Deps) now() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

func ptr[T any](v T) *T { return &v }

var (
	readOnly  = &mcp.ToolAnnotations{ReadOnlyHint: true, OpenWorldHint: ptr(false)}
	writeOnce = &mcp.ToolAnnotations{ReadOnlyHint: false, DestructiveHint: ptr(false), IdempotentHint: true, OpenWorldHint: ptr(false)}
)

// Register adds every tool to s.
func Register(s *mcp.Server, d Deps) {
	registerSearch(s, d)
	registerCredits(s, d)
	registerAI(s, d)
	registerDrafts(s, d)
}

// errNoToken should never happen: /mcp sits behind the bearer middleware.
var errNoToken = errors.New("not connected to Prova: reconnect the app")

// token is the user's MCP access token from this HTTP request, passed through unchanged.
func token(req *mcp.CallToolRequest) (string, error) {
	if req == nil || req.Extra == nil {
		return "", errNoToken
	}
	h := req.Extra.Header.Get("Authorization")
	if len(h) < 8 || !strings.EqualFold(h[:7], "bearer ") {
		return "", errNoToken
	}
	return strings.TrimSpace(h[7:]), nil
}

// call runs one gateway request for a tool and turns failures into a sentence the user can act on.
func (d Deps) call(ctx context.Context, req *mcp.CallToolRequest, method, path string, body, out any) error {
	tok, err := token(req)
	if err != nil {
		return err
	}
	return readable(d.GW.Do(ctx, tok, method, path, body, out), d.WebBaseURL)
}

// json is call for tools that hand the service's data straight back.
func (d Deps) json(ctx context.Context, req *mcp.CallToolRequest, method, path string, body any) (Out, error) {
	var raw any
	if err := d.call(ctx, req, method, path, body, &raw); err != nil {
		return nil, err
	}
	return asOut(raw), nil
}

// asOut makes any JSON value a structured-content object (lists go under "items").
func asOut(v any) Out {
	if m, ok := v.(map[string]any); ok {
		return m
	}
	if v == nil {
		return Out{}
	}
	return Out{"items": v}
}

// readable maps a gateway error to a one-sentence next step (Vietnamese, then English).
func readable(err error, web string) error {
	if err == nil {
		return nil
	}
	var ge *gateway.Error
	if !errors.As(err, &ge) {
		return errors.New("Không kết nối được Prova, thử lại sau. / Could not reach Prova, try again later.")
	}
	msg := ge.Message
	switch {
	case ge.Status == 401:
		return errors.New("Phiên kết nối Prova đã hết hạn hoặc bị ngắt: hãy kết nối lại ứng dụng. / The Prova connection expired or was revoked: reconnect the app.")
	case ge.Code == "INSUFFICIENT_SCOPE":
		return fmt.Errorf("Kết nối này chưa được cấp quyền cần thiết (%s). Ngắt kết nối rồi kết nối lại và chọn quyền đó. / %s", msg, msg)
	case ge.Status == 402:
		return fmt.Errorf("Không đủ Credit: %s. Mua thêm tại %s/billing. / Not enough Credits: %s.", msg, web, msg)
	case ge.Status == 429:
		return errors.New("Bạn đang gửi quá nhanh, chờ một phút rồi thử lại. / Too many requests, wait a minute and retry.")
	case ge.Status >= 500:
		return errors.New("Prova đang gặp lỗi, thử lại sau. / Prova had an error, try again later.")
	}
	if msg == "" {
		msg = ge.Code
	}
	return fmt.Errorf("%s (%s)", msg, ge.Code)
}

func pathEscape(s string) string { return url.PathEscape(s) }

// LoggingMiddleware logs tool name, outcome, latency and account. Never tokens, inputs or outputs.
func LoggingMiddleware(log *slog.Logger) mcp.Middleware {
	return func(next mcp.MethodHandler) mcp.MethodHandler {
		return func(ctx context.Context, method string, req mcp.Request) (mcp.Result, error) {
			if method != "tools/call" {
				return next(ctx, method, req)
			}
			start := time.Now()
			res, err := next(ctx, method, req)
			attrs := []any{"method", method, "ms", time.Since(start).Milliseconds()}
			if ctr, ok := req.(*mcp.CallToolRequest); ok {
				attrs = append(attrs, "tool", ctr.Params.Name)
				if ctr.Extra != nil && ctr.Extra.TokenInfo != nil {
					attrs = append(attrs, "account", ctr.Extra.TokenInfo.UserID)
				}
			}
			isErr := err != nil
			if r, ok := res.(*mcp.CallToolResult); ok && r != nil && r.IsError {
				isErr = true
			}
			attrs = append(attrs, "error", isErr)
			log.Info("tool call", attrs...)
			return res, err
		}
	}
}
