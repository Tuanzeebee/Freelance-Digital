package officeclient

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func serve(t *testing.T, h http.HandlerFunc) *Client {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return New(srv.URL, srv.Client())
}

func TestConvert_OK_ReturnsPDFAndBuild(t *testing.T) {
	var gotType string
	var gotBody []byte
	c := serve(t, func(w http.ResponseWriter, r *http.Request) {
		gotType = r.URL.Query().Get("type")
		gotBody, _ = io.ReadAll(r.Body)
		w.Header().Set("X-Renderer-Build", "LibreOffice 26.8.3.1")
		_, _ = w.Write([]byte("%PDF-1.7 converted"))
	})
	res, err := c.Convert(context.Background(), "pptx", []byte("deck"))
	if err != nil || string(res.PDF) != "%PDF-1.7 converted" || res.Renderer != "LibreOffice 26.8.3.1" {
		t.Fatalf("%+v %v", res, err)
	}
	if gotType != "pptx" || string(gotBody) != "deck" {
		t.Fatalf("sent type %q body %q", gotType, gotBody)
	}
}

func TestConvert_StatusAndCodes_MapToErrors(t *testing.T) {
	for name, c := range map[string]struct {
		status int
		body   string
		want   error
	}{
		"busy":         {503, "busy", ErrBusy},
		"too large":    {413, "", ErrLimit},
		"encrypted":    {422, `{"code":"OFFICE_ENCRYPTED"}`, ErrEncrypted},
		"limit":        {422, `{"code":"OFFICE_LIMIT"}`, ErrLimit},
		"corrupt":      {422, `{"code":"OFFICE_CORRUPT"}`, ErrCorrupt},
		"unknown code": {422, `{"code":"PWNED"}`, ErrCorrupt},
		"server error": {500, "", ErrDown},
		"bad request":  {400, "", ErrDown},
	} {
		t.Run(name, func(t *testing.T) {
			cl := serve(t, func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(c.status)
				_, _ = w.Write([]byte(c.body))
			})
			if _, err := cl.Convert(context.Background(), "docx", []byte("x")); !errors.Is(err, c.want) {
				t.Fatalf("got %v, want %v", err, c.want)
			}
		})
	}
}

// The renderer parsed hostile input: what it sends back is checked like any untrusted answer.
func TestConvert_UntrustedAnswer_Refused(t *testing.T) {
	for name, c := range map[string]struct {
		build, body string
		want        error
	}{
		"not a pdf":           {"LibreOffice 26.8", "<html>", ErrCorrupt},
		"empty":               {"LibreOffice 26.8", "", ErrCorrupt},
		"over 10 MiB":         {"LibreOffice 26.8", "%PDF-" + strings.Repeat("x", MaxPDFBytes), ErrLimit},
		"no build":            {"", "%PDF-1.7", ErrCorrupt},
		"build with controls": {"LibreOffice 26.8 ‮", "%PDF-1.7", ErrCorrupt}, // control bytes never get this far: net/http refuses them
		"build too long":      {strings.Repeat("L", 101), "%PDF-1.7", ErrCorrupt},
	} {
		t.Run(name, func(t *testing.T) {
			cl := serve(t, func(w http.ResponseWriter, r *http.Request) {
				w.Header()["X-Renderer-Build"] = []string{c.build}
				_, _ = w.Write([]byte(c.body))
			})
			if _, err := cl.Convert(context.Background(), "docx", []byte("x")); !errors.Is(err, c.want) {
				t.Fatalf("got %v, want %v", err, c.want)
			}
		})
	}
}

func TestConvert_Unreachable_Down(t *testing.T) {
	c := New("http://127.0.0.1:1", http.DefaultClient)
	if _, err := c.Convert(context.Background(), "docx", []byte("x")); !errors.Is(err, ErrDown) {
		t.Fatalf("got %v", err)
	}
}
