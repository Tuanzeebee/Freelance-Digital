package pdfclient

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

var pdf = []byte("%PDF-1.7\n...")

func renderer(t *testing.T, h http.HandlerFunc) *Client {
	t.Helper()
	s := httptest.NewServer(h)
	t.Cleanup(s.Close)
	return New(s.URL, s.Client())
}

func fakeAnswer(pages int, pageCount int) map[string]any {
	ps := []map[string]any{}
	for i := 1; i <= pages; i++ {
		ps = append(ps, map[string]any{"n": i, "w": 1240, "h": 1754, "jpeg": base64.StdEncoding.EncodeToString([]byte{0xff, 0xd8, byte(i)})})
	}
	return map[string]any{"pages": ps, "page_count": pageCount, "renderer": map[string]any{"name": "pdfium-wasm", "build": "go-pdfium v1.21.5"},
		"metrics": map[string]any{"cpu_ms": 4100, "peak_rss_kb": 187000, "wall_ms": 4200}}
}

func TestClient_Render_SendsPDFAndDecodesPages(t *testing.T) {
	var got []byte
	var query, ctype string
	c := renderer(t, func(w http.ResponseWriter, r *http.Request) {
		got, _ = io.ReadAll(r.Body)
		query, ctype = r.URL.RawQuery, r.Header.Get("Content-Type")
		_ = json.NewEncoder(w).Encode(fakeAnswer(2, 13))
	})
	res, err := c.Render(context.Background(), pdf, 5)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, pdf) || query != "pages=5&width=1240" || ctype != "application/pdf" {
		t.Fatalf("request %q %q %q", got, query, ctype)
	}
	if res.PageCount != 13 || len(res.Pages) != 2 || res.Pages[1].N != 2 || !bytes.Equal(res.Pages[1].JPEG, []byte{0xff, 0xd8, 2}) ||
		res.Renderer != "go-pdfium v1.21.5" || res.Metrics.PeakRSSKB != 187000 {
		t.Fatalf("result %+v", res)
	}
}

func TestClient_422Codes_Mapped(t *testing.T) {
	for code, want := range map[string]error{"PDF_ENCRYPTED": ErrEncrypted, "PDF_CORRUPT": ErrCorrupt, "PDF_LIMIT": ErrLimit, "WHATEVER": ErrCorrupt} {
		c := renderer(t, func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusUnprocessableEntity)
			_ = json.NewEncoder(w).Encode(map[string]string{"code": code})
		})
		if _, err := c.Render(context.Background(), pdf, 5); !errors.Is(err, want) {
			t.Fatalf("%s: %v", code, err)
		}
	}
}

func TestClient_413_ErrLimit(t *testing.T) {
	c := renderer(t, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusRequestEntityTooLarge) })
	if _, err := c.Render(context.Background(), pdf, 5); !errors.Is(err, ErrLimit) {
		t.Fatal(err)
	}
}

func TestClient_503_ErrBusy(t *testing.T) {
	c := renderer(t, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusServiceUnavailable) })
	if _, err := c.Render(context.Background(), pdf, 5); !errors.Is(err, ErrBusy) {
		t.Fatal(err)
	}
}

func TestClient_Refused_ErrDown(t *testing.T) {
	s := httptest.NewServer(http.NotFoundHandler())
	s.Close()
	if _, err := New(s.URL, http.DefaultClient).Render(context.Background(), pdf, 5); !errors.Is(err, ErrDown) {
		t.Fatal(err)
	}
	c := renderer(t, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusInternalServerError) })
	if _, err := c.Render(context.Background(), pdf, 5); !errors.Is(err, ErrDown) {
		t.Fatal(err)
	}
}

// The renderer parses hostile input: whatever it answers is untrusted.
func TestClient_UntrustedAnswers_ErrCorrupt(t *testing.T) {
	big := strings.Repeat("A", MaxAnswerBytes+10)
	six := fakeAnswer(6, 13)
	badNumber := fakeAnswer(2, 13)
	badNumber["pages"].([]map[string]any)[1]["n"] = 7
	fewerThanPages := fakeAnswer(3, 2)
	notBase64 := fakeAnswer(1, 1)
	notBase64["pages"].([]map[string]any)[0]["jpeg"] = "%%%"
	for name, body := range map[string]string{
		"oversized":        `{"pages":[{"n":1,"jpeg":"` + big + `"}],"page_count":1}`,
		"not json":         "<html>",
		"six pages":        mustJSON(six),
		"page numbers":     mustJSON(badNumber),
		"count below list": mustJSON(fewerThanPages),
		"not base64":       mustJSON(notBase64),
		"page too large":   `{"pages":[{"n":1,"w":1,"h":1,"jpeg":"` + base64.StdEncoding.EncodeToString(make([]byte, MaxPageBytes+1)) + `"}],"page_count":1}`,
	} {
		c := renderer(t, func(w http.ResponseWriter, r *http.Request) { _, _ = io.WriteString(w, body) })
		if _, err := c.Render(context.Background(), pdf, 5); !errors.Is(err, ErrCorrupt) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}

func mustJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}
