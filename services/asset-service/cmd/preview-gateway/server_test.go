package main

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

var (
	key    = []byte("0123456789abcdef0123456789abcdef")
	now    = time.Unix(1_800_000_000, 0)
	parent = "https://provaspace.app"
	domain = "provaspace.me"
)

// memStore is the site bucket in memory; it records every key asked for.
type memStore struct {
	mu    sync.Mutex
	objs  map[string]string
	asked []string
}

func (m *memStore) Get(_ context.Context, k string) (io.ReadCloser, int64, string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.asked = append(m.asked, k)
	v, ok := m.objs[k]
	if !ok {
		return nil, 0, "", errMissing
	}
	return io.NopCloser(strings.NewReader(v)), int64(len(v)), `"etag-` + k + `"`, nil
}

type fixture struct {
	srv   *server
	store *memStore
	id    uuid.UUID
	label string
}

// newFixture publishes a site (publication 3, files at attempt 2) and makes a label for it.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	id := uuid.New()
	base := "site/" + id.String() + "/"
	st := &memStore{objs: map[string]string{
		base + "live/3":                  "2",
		base + "2/f/index.html":          "<!doctype html><h1>hi</h1>",
		base + "2/f/app.js":              "console.log(1)",
		base + "2/f/docs/index.html":     "docs",
		base + "2/f/img/logo.png":        "png",
		base + "2/f/.env":                "K=v", // never shipped by the worker; must not be served anyway
		base + "1/f/index.html":          "old attempt",
		"site/" + uuid.NewString() + "/": "other",
	}}
	s := newServer(key, domain, parent, true, st)
	s.now = func() time.Time { return now }
	return &fixture{srv: s, store: st, id: id, label: site.NewLabel(key, id, 3, now.Add(15*time.Minute))}
}

func (f *fixture) do(method, label, path string, hdr map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "http://x"+path, nil)
	req.Host = label + "." + domain + ":443"
	req.Header.Set("Sec-Fetch-Dest", "iframe")
	for k, v := range hdr {
		if v == "" {
			req.Header.Del(k)
		} else {
			req.Header.Set(k, v)
		}
	}
	rec := httptest.NewRecorder()
	f.srv.ServeHTTP(rec, req)
	return rec
}

func checkHeaders(t *testing.T, what string, rec *httptest.ResponseRecorder) {
	t.Helper()
	h := rec.Header()
	csp := h.Get("Content-Security-Policy")
	for _, part := range []string{"default-src 'self' https:", "connect-src 'self'", "form-action 'none'", "frame-ancestors " + parent,
		"frame-src 'none'", "worker-src 'none'", "object-src 'none'", "base-uri 'self'", "'wasm-unsafe-eval'"} {
		if !strings.Contains(csp, part) {
			t.Errorf("%s: CSP %q lacks %q", what, csp, part)
		}
	}
	for k, v := range map[string]string{"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow"} {
		if h.Get(k) != v {
			t.Errorf("%s: %s = %q", what, k, h.Get(k))
		}
	}
	for _, feat := range []string{"camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()", "serial=()", "bluetooth=()"} {
		if !strings.Contains(h.Get("Permissions-Policy"), feat) {
			t.Errorf("%s: Permissions-Policy lacks %s", what, feat)
		}
	}
	if h.Get("Set-Cookie") != "" || h.Get("Server") != "" {
		t.Errorf("%s: cookie or server header", what)
	}
}

func TestServe_ValidSession_FileWithFixedTypeAndHeaders(t *testing.T) {
	f := newFixture(t)
	rec := f.do(http.MethodGet, f.label, "/app.js", nil)
	if rec.Code != 200 || rec.Body.String() != "console.log(1)" || rec.Header().Get("Content-Type") != "text/javascript; charset=utf-8" ||
		rec.Header().Get("Cache-Control") != "private, max-age=300" {
		t.Fatalf("%d %q %v", rec.Code, rec.Body.String(), rec.Header())
	}
	checkHeaders(t, "200", rec)
	for path, want := range map[string]string{"/": "<!doctype html><h1>hi</h1>", "/docs/": "docs", "/img/logo.png": "png"} {
		if rec := f.do(http.MethodGet, strings.ToUpper(f.label), path, nil); rec.Code != 200 || rec.Body.String() != want {
			t.Errorf("%s: %d %q", path, rec.Code, rec.Body.String())
		}
	}
	if rec := f.do(http.MethodHead, f.label, "/app.js", nil); rec.Code != 200 || rec.Body.Len() != 0 || rec.Header().Get("Content-Length") != "14" {
		t.Fatalf("HEAD %d %d %q", rec.Code, rec.Body.Len(), rec.Header().Get("Content-Length"))
	}
}

func TestServe_IfNoneMatch_304(t *testing.T) {
	f := newFixture(t)
	etag := f.do(http.MethodGet, f.label, "/app.js", nil).Header().Get("ETag")
	rec := f.do(http.MethodGet, f.label, "/app.js", map[string]string{"If-None-Match": etag})
	if etag == "" || rec.Code != http.StatusNotModified || rec.Body.Len() != 0 {
		t.Fatalf("%q %d", etag, rec.Code)
	}
	checkHeaders(t, "304", rec)
}

// Review Focus 3: a session URL opened as a page (or by a client that says nothing) is refused;
// only GET and HEAD; the headers are on every answer.
func TestServe_TopLevelMissingDestAndMethods_Refused(t *testing.T) {
	f := newFixture(t)
	for name, c := range map[string]struct {
		method string
		hdr    map[string]string
		code   int
	}{
		"top level":     {http.MethodGet, map[string]string{"Sec-Fetch-Dest": "document"}, http.StatusForbidden},
		"no fetch dest": {http.MethodGet, map[string]string{"Sec-Fetch-Dest": ""}, http.StatusForbidden},
		"post":          {http.MethodPost, nil, http.StatusMethodNotAllowed},
		"put":           {http.MethodPut, nil, http.StatusMethodNotAllowed},
		"delete":        {http.MethodDelete, nil, http.StatusMethodNotAllowed},
	} {
		rec := f.do(c.method, f.label, "/", c.hdr)
		if rec.Code != c.code || strings.Contains(rec.Body.String(), "<h1>") {
			t.Errorf("%s: %d %q", name, rec.Code, rec.Body.String())
		}
		checkHeaders(t, name, rec)
	}
}

// Review Focus 2: path and label tampering never reaches another object.
func TestServe_PathAndLabelTampering_NeverAnotherObject(t *testing.T) {
	f := newFixture(t)
	other := uuid.New()
	flip := []byte(f.label)
	flip[3] = map[bool]byte{true: 'b', false: 'a'}[flip[3] == 'a']
	for name, c := range map[string]struct {
		label, path string
		code        int
	}{
		"dotdot":          {f.label, "/../1/f/index.html", 404},
		"encoded dots":    {f.label, "/%2e%2e/1/f/index.html", 404},
		"encoded slash":   {f.label, "/img%2flogo.png", 404},
		"backslash":       {f.label, "/img%5clogo.png", 404},
		"nul":             {f.label, "/index.html%00.png", 404},
		"double slash":    {f.label, "//index.html", 404},
		"dotfile":         {f.label, "/.env", 404},
		"not allowlisted": {f.label, "/server.php", 404},
		"missing file":    {f.label, "/nope.js", 404},
		"wrong hmac":      {string(flip), "/", 404},
		"overlong":        {f.label + "a", "/", 404},
		"expired":         {site.NewLabel(key, f.id, 3, now), "/", 403},
		"old publication": {site.NewLabel(key, f.id, 2, now.Add(time.Minute)), "/", 404},
		"other preview":   {site.NewLabel(key, other, 3, now.Add(time.Minute)), "/", 404},
		"other key":       {site.NewLabel([]byte("another key another key another k"), f.id, 3, now.Add(time.Minute)), "/", 404},
	} {
		rec := f.do(http.MethodGet, c.label, c.path, nil)
		if rec.Code != c.code {
			t.Errorf("%s: %d, want %d", name, rec.Code, c.code)
		}
		checkHeaders(t, name, rec)
	}
	for _, k := range f.store.asked {
		if !strings.HasPrefix(k, "site/"+f.id.String()+"/live/") && !strings.HasPrefix(k, "site/"+f.id.String()+"/2/f/") &&
			!strings.HasPrefix(k, "site/"+other.String()+"/live/") {
			t.Fatalf("asked for %q", k)
		}
	}
}

func TestServe_HostNotOneLabelUnderDomain_404(t *testing.T) {
	f := newFixture(t)
	for _, host := range []string{"provaspace.me", "a." + f.label + "." + domain, f.label + ".provaspace.app", f.label + ".evilprovaspace.me", f.label} {
		req := httptest.NewRequest(http.MethodGet, "http://x/", nil)
		req.Host, req.Header = host, http.Header{"Sec-Fetch-Dest": {"iframe"}}
		rec := httptest.NewRecorder()
		f.srv.ServeHTTP(rec, req)
		if rec.Code != 404 {
			t.Errorf("%s: %d", host, rec.Code)
		}
	}
}

// Review Focus 4 (gateway side): once the marker of a publication is gone, its labels stop.
func TestServe_MarkerGone_LabelStops(t *testing.T) {
	f := newFixture(t)
	if rec := f.do(http.MethodGet, f.label, "/", nil); rec.Code != 200 {
		t.Fatal(rec.Code)
	}
	delete(f.store.objs, "site/"+f.id.String()+"/live/3")
	if rec := f.do(http.MethodGet, f.label, "/", nil); rec.Code != 404 {
		t.Fatalf("after unpublish %d", rec.Code)
	}
	f.store.objs["site/"+f.id.String()+"/live/3"] = "not-a-number"
	if rec := f.do(http.MethodGet, f.label, "/", nil); rec.Code != 404 {
		t.Fatalf("bad marker %d", rec.Code)
	}
}

func TestServe_RateLimitPerLabel_429(t *testing.T) {
	f := newFixture(t)
	f.srv.burst, f.srv.rate = 3, 0
	for i := 0; i < 3; i++ {
		if rec := f.do(http.MethodGet, f.label, "/app.js", nil); rec.Code != 200 {
			t.Fatalf("request %d: %d", i, rec.Code)
		}
	}
	rec := f.do(http.MethodGet, f.label, "/app.js", nil)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("over the bucket: %d", rec.Code)
	}
	checkHeaders(t, "429", rec)
	other := site.NewLabel(key, f.id, 3, now.Add(10*time.Minute))
	if rec := f.do(http.MethodGet, other, "/app.js", nil); rec.Code != 200 {
		t.Fatalf("another session shares the bucket: %d", rec.Code)
	}
}

func TestServe_FlagOff_404Everything(t *testing.T) {
	f := newFixture(t)
	f.srv.enabled = false
	rec := f.do(http.MethodGet, f.label, "/", nil)
	if rec.Code != 404 || len(f.store.asked) != 0 {
		t.Fatalf("%d asked %v", rec.Code, f.store.asked)
	}
	checkHeaders(t, "off", rec)
}

func TestServe_StoreError_500NoDetail(t *testing.T) {
	f := newFixture(t)
	f.srv.objects = failingStore{}
	rec := f.do(http.MethodGet, f.label, "/", nil)
	if rec.Code != 500 || strings.Contains(rec.Body.String(), "boom") {
		t.Fatalf("%d %q", rec.Code, rec.Body.String())
	}
	checkHeaders(t, "500", rec)
}

type failingStore struct{}

func (failingStore) Get(context.Context, string) (io.ReadCloser, int64, string, error) {
	return nil, 0, "", io.ErrUnexpectedEOF
}

func TestMetrics_ClosedSets(t *testing.T) {
	f := newFixture(t)
	f.do(http.MethodGet, f.label, "/", nil)
	f.do(http.MethodGet, f.label, "/.env", nil)
	f.do(http.MethodGet, "zzz", "/", nil)
	var b bytes.Buffer
	f.srv.writeMetrics(&b)
	out := b.String()
	for _, want := range []string{`preview_gateway_requests_total{code="200"} 1`, `preview_gateway_requests_total{code="404"} 2`,
		`preview_gateway_refused_total{reason="path"} 1`, `preview_gateway_refused_total{reason="label"} 1`} {
		if !strings.Contains(out, want) {
			t.Errorf("metrics lack %q:\n%s", want, out)
		}
	}
	if strings.Contains(out, "zzz") || strings.Contains(out, f.label) {
		t.Fatal("a label or host reached the metrics")
	}
}
