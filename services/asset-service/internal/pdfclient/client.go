// Package pdfclient calls pdf-renderer (PE-1 Part D, spec §9.5), the isolated sidecar that turns
// a PDF into page JPEGs. The renderer parses hostile input, so its answer is untrusted: sizes,
// counts and page numbers are checked here and every JPEG is decoded again by the caller.
package pdfclient

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
)

const (
	MaxPages       = 5        // spec §9.5: at most 5 pages per document
	MaxAnswerBytes = 16 << 20 // whole JSON answer
	MaxPageBytes   = 5 << 20  // one decoded JPEG (go-imaging's input limit)
	Width          = 1240     // page width in pixels
)

var (
	ErrEncrypted = errors.New("pdfclient: PDF_ENCRYPTED")
	ErrCorrupt   = errors.New("pdfclient: PDF_CORRUPT") // also: an answer that breaks the contract
	ErrLimit     = errors.New("pdfclient: PDF_LIMIT")
	ErrBusy      = errors.New("pdfclient: renderer busy")
	ErrDown      = errors.New("pdfclient: renderer unreachable")
)

// Page is one rendered page.
type Page struct {
	N, W, H int
	JPEG    []byte
}

// Metrics are the renderer's own numbers for one document (D18-7: logged only).
type Metrics struct {
	CPUMs     int64 `json:"cpu_ms"`
	PeakRSSKB int64 `json:"peak_rss_kb"`
	WallMs    int64 `json:"wall_ms"`
}

// Result is a checked answer.
type Result struct {
	Pages     []Page
	PageCount int
	Renderer  string // build of the renderer that made the pages, for P1_RENDER
	Metrics   Metrics
}

// Client talks to one pdf-renderer.
type Client struct {
	base string
	http *http.Client
}

// New returns a client for baseURL (e.g. http://pdf-renderer:8090).
func New(baseURL string, httpClient *http.Client) *Client {
	return &Client{base: baseURL, http: httpClient}
}

type answer struct {
	Pages []struct {
		N    int    `json:"n"`
		W    int    `json:"w"`
		H    int    `json:"h"`
		JPEG []byte `json:"jpeg"` // base64 in JSON
	} `json:"pages"`
	PageCount int `json:"page_count"`
	Renderer  struct {
		Build string `json:"build"`
	} `json:"renderer"`
	Metrics Metrics `json:"metrics"`
	Code    string  `json:"code"`
}

// Render sends pdf and asks for at most pages pages (the renderer applies the 20 % rule).
func (c *Client) Render(ctx context.Context, pdf []byte, pages int) (*Result, error) {
	const op = "pdfclient.Render"
	url := c.base + "/render?pages=" + strconv.Itoa(min(max(pages, 1), MaxPages)) + "&width=" + strconv.Itoa(Width)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(pdf))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	req.Header.Set("Content-Type", "application/pdf")
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%s: %w: %w", op, ErrDown, err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, MaxAnswerBytes+1))
	if err != nil {
		return nil, fmt.Errorf("%s: %w: %w", op, ErrDown, err)
	}
	switch {
	case resp.StatusCode == http.StatusServiceUnavailable:
		return nil, fmt.Errorf("%s: %w", op, ErrBusy)
	case resp.StatusCode == http.StatusRequestEntityTooLarge:
		return nil, fmt.Errorf("%s: %w", op, ErrLimit)
	case resp.StatusCode == http.StatusUnprocessableEntity:
		var a answer
		_ = json.Unmarshal(body, &a)
		switch a.Code {
		case "PDF_ENCRYPTED":
			return nil, fmt.Errorf("%s: %w", op, ErrEncrypted)
		case "PDF_LIMIT":
			return nil, fmt.Errorf("%s: %w", op, ErrLimit)
		}
		return nil, fmt.Errorf("%s: %w", op, ErrCorrupt)
	case resp.StatusCode != http.StatusOK:
		return nil, fmt.Errorf("%s: %w: status %d", op, ErrDown, resp.StatusCode)
	case len(body) > MaxAnswerBytes:
		return nil, fmt.Errorf("%s: %w: answer over %d bytes", op, ErrCorrupt, MaxAnswerBytes)
	}
	var a answer
	if err := json.Unmarshal(body, &a); err != nil {
		return nil, fmt.Errorf("%s: %w: %w", op, ErrCorrupt, err)
	}
	if len(a.Pages) > MaxPages || a.PageCount < len(a.Pages) {
		return nil, fmt.Errorf("%s: %w: %d pages of %d", op, ErrCorrupt, len(a.Pages), a.PageCount)
	}
	out := &Result{PageCount: a.PageCount, Renderer: a.Renderer.Build, Metrics: a.Metrics}
	for i, p := range a.Pages {
		if p.N != i+1 || len(p.JPEG) == 0 || len(p.JPEG) > MaxPageBytes {
			return nil, fmt.Errorf("%s: %w: page %d", op, ErrCorrupt, i+1)
		}
		out.Pages = append(out.Pages, Page{N: p.N, W: p.W, H: p.H, JPEG: p.JPEG})
	}
	return out, nil
}
