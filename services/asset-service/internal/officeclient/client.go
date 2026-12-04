// Package officeclient calls office-renderer (PE-2, ADR-065), the isolated sidecar that turns one
// Office file into a PDF with LibreOffice. The renderer parsed hostile input, so its answer is
// untrusted: the PDF's magic and size and the build string are checked here, and the PDF then
// goes to pdf-renderer like any other.
package officeclient

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
)

// MaxPDFBytes is pdf-renderer's input limit; a larger PDF is OFFICE_LIMIT.
const MaxPDFBytes = 10 << 20

var (
	ErrEncrypted = errors.New("officeclient: OFFICE_ENCRYPTED")
	ErrCorrupt   = errors.New("officeclient: OFFICE_CORRUPT") // also: an answer that breaks the contract
	ErrLimit     = errors.New("officeclient: OFFICE_LIMIT")
	ErrBusy      = errors.New("officeclient: renderer busy")
	ErrDown      = errors.New("officeclient: renderer unreachable")
)

// Result is a checked answer.
type Result struct {
	PDF      []byte
	Renderer string // LibreOffice version, for P1_RENDER
}

// Client talks to one office-renderer.
type Client struct {
	base string
	http *http.Client
}

// New returns a client for baseURL (e.g. http://office-renderer:8095).
func New(baseURL string, httpClient *http.Client) *Client {
	return &Client{base: baseURL, http: httpClient}
}

// printable: the build goes into a signed receipt; only short printable ASCII is accepted.
func printable(s string) bool {
	if s == "" || len(s) > 100 {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < 0x20 || s[i] > 0x7e {
			return false
		}
	}
	return true
}

// Convert sends one file of type typ (pptx docx xlsx odp odt ppt doc) and returns its PDF.
func (c *Client) Convert(ctx context.Context, typ string, file []byte) (*Result, error) {
	const op = "officeclient.Convert"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+"/convert?type="+url.QueryEscape(typ), bytes.NewReader(file))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	req.Header.Set("Content-Type", "application/octet-stream")
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%s: %w: %w", op, ErrDown, err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, MaxPDFBytes+1))
	if err != nil {
		return nil, fmt.Errorf("%s: %w: %w", op, ErrDown, err)
	}
	switch {
	case resp.StatusCode == http.StatusServiceUnavailable:
		return nil, fmt.Errorf("%s: %w", op, ErrBusy)
	case resp.StatusCode == http.StatusRequestEntityTooLarge:
		return nil, fmt.Errorf("%s: %w", op, ErrLimit)
	case resp.StatusCode == http.StatusUnprocessableEntity:
		var a struct{ Code string }
		_ = json.Unmarshal(body, &a)
		switch a.Code {
		case "OFFICE_ENCRYPTED":
			return nil, fmt.Errorf("%s: %w", op, ErrEncrypted)
		case "OFFICE_LIMIT":
			return nil, fmt.Errorf("%s: %w", op, ErrLimit)
		}
		return nil, fmt.Errorf("%s: %w", op, ErrCorrupt)
	case resp.StatusCode != http.StatusOK:
		return nil, fmt.Errorf("%s: %w: status %d", op, ErrDown, resp.StatusCode)
	case len(body) > MaxPDFBytes:
		return nil, fmt.Errorf("%s: %w: PDF over %d bytes", op, ErrLimit, MaxPDFBytes)
	case !bytes.HasPrefix(body, []byte("%PDF-")):
		return nil, fmt.Errorf("%s: %w: answer is not a PDF", op, ErrCorrupt)
	}
	build := resp.Header.Get("X-Renderer-Build")
	if !printable(build) {
		return nil, fmt.Errorf("%s: %w: renderer build %q", op, ErrCorrupt, build)
	}
	return &Result{PDF: body, Renderer: build}, nil
}
