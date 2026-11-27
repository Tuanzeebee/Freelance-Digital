package tools

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"

	"github.com/google/uuid"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Deterministic output guard (owner rule: nothing that looks like an admin credential or a
// system key may ever reach the model, whatever it is asked). No MCP route serves secrets today
// (aud/scope allowlist at the gateway, role-stripped tokens, staff accounts refused), so this
// is the last layer: it does not depend on the model refusing, and it covers fields a service
// might add to a DTO later.

// Redacted replaces a secret-looking value.
const Redacted = "[đã ẩn / redacted]"

// sensitiveKeys are dropped from every structured result, whatever their value.
var sensitiveKeys = map[string]bool{
	"password": true, "password_hash": true, "secret": true, "client_secret": true, "private_key": true,
	"api_key": true, "apikey": true, "access_token": true, "refresh_token": true, "id_token": true,
	"totp_secret": true, "mfa_secret": true, "recovery_codes": true, "receipt": true, "signing_key": true,
	"seed_phrase": true, "mnemonic": true, "authorization": true, "cookie": true,
}

// secretPatterns match credential formats (PEM keys, JWTs, provider keys, Prova refresh tokens).
// 64-hex strings are deliberately not matched: content hashes and tx hashes are public data.
var secretPatterns = []*regexp.Regexp{
	regexp.MustCompile(`-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)`),
	regexp.MustCompile(`eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}`),
	regexp.MustCompile(`\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}`),
	regexp.MustCompile(`\bsk-[A-Za-z0-9_-]{20,}`),
	regexp.MustCompile(`\bwhsec_[A-Za-z0-9]{8,}`),
	regexp.MustCompile(`\bAKIA[0-9A-Z]{16}\b`),
	regexp.MustCompile(`\bgh[pousr]_[A-Za-z0-9]{20,}`),
	regexp.MustCompile(`\bxox[abprs]-[A-Za-z0-9-]{10,}`),
	regexp.MustCompile(`\bprt_[A-Za-z0-9_-]{20,}`),
	regexp.MustCompile(`(?i)\b(?:postgres(?:ql)?|amqps?|redis|mongodb(?:\+srv)?)://[^\s"'<>]*:[^\s"'<>@]*@[^\s"'<>]+`),
}

// scrubText redacts secret-looking substrings and any exact copy of the server's own secrets.
func scrubText(s string, own [][]byte) string {
	for _, b := range own {
		if len(b) >= 8 && strings.Contains(s, string(b)) {
			s = strings.ReplaceAll(s, string(b), Redacted)
		}
	}
	for _, re := range secretPatterns {
		s = re.ReplaceAllString(s, Redacted)
	}
	return s
}

// scrubValue walks a decoded JSON value, dropping sensitive keys and redacting strings.
func scrubValue(v any, own [][]byte) any {
	switch t := v.(type) {
	case map[string]any:
		for k, x := range t {
			if sensitiveKeys[strings.ToLower(k)] {
				delete(t, k)
				continue
			}
			t[k] = scrubValue(x, own)
		}
		return t
	case []any:
		for i, x := range t {
			t[i] = scrubValue(x, own)
		}
		return t
	case string:
		return scrubText(t, own)
	}
	return v
}

// scrubJSON cleans an encoded JSON value; ok is false when b is not JSON.
func scrubJSON(b []byte, own [][]byte) ([]byte, bool) {
	var v any
	if json.Unmarshal(b, &v) != nil {
		return nil, false
	}
	out, err := json.Marshal(scrubValue(v, own))
	if err != nil {
		return nil, false
	}
	return out, true
}

// ScrubResult cleans a tool result in place: structured content (the SDK hands it over already
// encoded) and every text block, which for structured tools is the same JSON as text.
func ScrubResult(r *mcp.CallToolResult, own [][]byte) {
	if r == nil {
		return
	}
	switch sc := r.StructuredContent.(type) {
	case nil:
	case json.RawMessage:
		if out, ok := scrubJSON(sc, own); ok {
			r.StructuredContent = json.RawMessage(out)
		} else {
			r.StructuredContent = json.RawMessage(`{}`)
		}
	case []byte:
		if out, ok := scrubJSON(sc, own); ok {
			r.StructuredContent = json.RawMessage(out)
		} else {
			r.StructuredContent = json.RawMessage(`{}`)
		}
	default:
		b, err := json.Marshal(sc)
		out, ok := scrubJSON(b, own)
		if err != nil || !ok {
			out = []byte(`{}`)
		}
		r.StructuredContent = json.RawMessage(out)
	}
	for _, c := range r.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			t := strings.TrimSpace(tc.Text)
			if strings.HasPrefix(t, "{") || strings.HasPrefix(t, "[") {
				if out, ok := scrubJSON([]byte(t), own); ok {
					tc.Text = string(out)
					continue
				}
			}
			tc.Text = scrubText(tc.Text, own)
		}
	}
}

// GuardMiddleware scrubs every tools/call result before it leaves the server.
func GuardMiddleware(own ...[]byte) mcp.Middleware {
	return func(next mcp.MethodHandler) mcp.MethodHandler {
		return func(ctx context.Context, method string, req mcp.Request) (mcp.Result, error) {
			res, err := next(ctx, method, req)
			if method == "tools/call" {
				if r, ok := res.(*mcp.CallToolResult); ok {
					ScrubResult(r, own)
				}
				if err != nil {
					err = errors.New(scrubText(err.Error(), own))
				}
			}
			return res, err
		}
	}
}

// Identifier checks, so a tool argument can never become a path segment other than an id.
var usernameArg = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)

func uuidArg(name, v string) (string, error) {
	id, err := uuid.Parse(strings.TrimSpace(v))
	if err != nil {
		return "", errors.New(name + " must be a Prova id (UUID)")
	}
	return id.String(), nil
}

func usernameArgOK(v string) bool {
	return usernameArg.MatchString(v) && !strings.EqualFold(v, "me") && !strings.Contains(v, "..")
}
