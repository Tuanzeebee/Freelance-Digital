// Package gateway calls Prova's API Gateway with the user's own MCP access token. The MCP
// server has no credentials of its own for user data (ADR-060).
package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"time"
)

// Error is a non-2xx answer, carrying the envelope's error code.
type Error struct {
	Status  int
	Code    string
	Message string
	Data    json.RawMessage // error.details (or data) on errors that carry some, e.g. 409 with an existing draft
}

func (e *Error) Error() string { return fmt.Sprintf("gateway %d %s: %s", e.Status, e.Code, e.Message) }

// Client is a small JSON client for the gateway's /api/v1 envelope.
type Client struct {
	Base string // e.g. http://api-gateway:8080
	HTTP *http.Client
}

// New builds a client with a 30 s timeout.
func New(base string) *Client {
	return &Client{Base: base, HTTP: &http.Client{Timeout: 30 * time.Second}}
}

type envelope struct {
	Success bool            `json:"success"`
	Data    json.RawMessage `json:"data"`
	Error   *struct {
		Code    string          `json:"code"`
		Message string          `json:"message"`
		Details json.RawMessage `json:"details"`
	} `json:"error"`
}

// Do sends method path (under /api/v1) with body as JSON and decodes the envelope's data into out.
func (c *Client) Do(ctx context.Context, token, method, path string, body, out any) error {
	return c.DoWith(ctx, token, method, path, body, out, nil)
}

// DoWith is Do with extra request headers.
func (c *Client) DoWith(ctx context.Context, token, method, path string, body, out any, hdr http.Header) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return fmt.Errorf("gateway.Do: %w", err)
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.Base+"/api/v1"+path, rd)
	if err != nil {
		return fmt.Errorf("gateway.Do: %w", err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range hdr {
		req.Header[k] = v
	}
	return c.send(req, token, out)
}

// Upload posts one file as multipart field "file".
func (c *Client) Upload(ctx context.Context, token, path, fileName string, data []byte, out any) error {
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	part, err := w.CreateFormFile("file", fileName)
	if err != nil {
		return fmt.Errorf("gateway.Upload: %w", err)
	}
	if _, err := part.Write(data); err != nil {
		return fmt.Errorf("gateway.Upload: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("gateway.Upload: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.Base+"/api/v1"+path, &buf)
	if err != nil {
		return fmt.Errorf("gateway.Upload: %w", err)
	}
	req.Header.Set("Content-Type", w.FormDataContentType())
	return c.send(req, token, out)
}

func (c *Client) send(req *http.Request, token string, out any) error {
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("gateway.send: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return fmt.Errorf("gateway.send: %w", err)
	}
	var env envelope
	_ = json.Unmarshal(raw, &env)
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		e := &Error{Status: resp.StatusCode, Code: http.StatusText(resp.StatusCode), Data: env.Data}
		if env.Error != nil {
			e.Code, e.Message = env.Error.Code, env.Error.Message
			if len(env.Error.Details) > 0 && string(env.Error.Details) != "null" {
				e.Data = env.Error.Details
			}
		}
		return e
	}
	if out == nil || len(env.Data) == 0 {
		return nil
	}
	if err := json.Unmarshal(env.Data, out); err != nil {
		return fmt.Errorf("gateway.send: decode: %w", err)
	}
	return nil
}
