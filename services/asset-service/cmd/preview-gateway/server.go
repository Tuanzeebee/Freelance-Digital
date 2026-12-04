package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

// errMissing: the object does not exist.
var errMissing = errors.New("object missing")

// objects is the read-only view of the site bucket the gateway has.
type objects interface {
	// Get opens an object: body, size, ETag; errMissing when it does not exist.
	Get(ctx context.Context, key string) (io.ReadCloser, int64, string, error)
}

// server answers <label>.<domain> requests from the parent page's iframe with the files a seller
// shipped (PE-2 Part B, ADR-065). It holds the label key and a read-only storage user, nothing else:
// no database, no cookie, no Prova data.
type server struct {
	key     []byte
	domain  string // PREVIEW_SITE_DOMAIN, lower case
	csp     string
	enabled bool
	objects objects
	now     func() time.Time

	// per-label token bucket: burst requests, refilled at rate per second
	burst, rate float64
	mu          sync.Mutex
	buckets     map[string]*bucket

	cmu     sync.Mutex
	codes   map[int]float64
	refused map[string]float64
}

type bucket struct {
	tokens  float64
	at      time.Time
	expires time.Time
}

// Closed label sets of the metrics: codes the server writes, reasons it refuses.
var (
	metricCodes   = []int{200, 304, 403, 404, 405, 429, 500}
	refuseReasons = []string{"off", "method", "host", "label", "expired", "top_level", "rate", "path", "revoked", "missing"}
)

func newServer(key []byte, domain, parentOrigin string, enabled bool, objs objects) *server {
	csp := "default-src 'self' https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https:; " +
		"style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; " +
		"media-src 'self' blob: https:; connect-src 'self'; form-action 'none'; frame-ancestors " + parentOrigin + "; " +
		"frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'self'"
	return &server{key: key, domain: strings.ToLower(domain), csp: csp, enabled: enabled, objects: objs, now: time.Now,
		burst: 300, rate: 30, buckets: map[string]*bucket{}, codes: map[int]float64{}, refused: map[string]float64{}}
}

// fixed headers on every answer, whatever its status
func (s *server) headers(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Content-Security-Policy", s.csp)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Robots-Tag", "noindex, nofollow")
	h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), display-capture=()")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
}

func (s *server) count(code int, reason string) {
	s.cmu.Lock()
	defer s.cmu.Unlock()
	s.codes[code]++
	if reason != "" {
		s.refused[reason]++
	}
}

// refuse answers a short plain text with no detail of why beyond the status.
func (s *server) refuse(w http.ResponseWriter, code int, reason string) {
	s.count(code, reason)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	if code == http.StatusMethodNotAllowed {
		w.Header().Set("Allow", "GET, HEAD")
	}
	w.WriteHeader(code)
	msg := map[int]string{403: "Phiên xem đã hết hạn hoặc không mở được ở đây. / This session has expired or cannot be opened here.\n"}[code]
	if msg == "" {
		msg = http.StatusText(code) + "\n"
	}
	_, _ = io.WriteString(w, msg)
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.headers(w)
	if !s.enabled {
		s.refuse(w, http.StatusNotFound, "off")
		return
	}
	host := strings.ToLower(r.Host)
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	label, ok := strings.CutSuffix(host, "."+s.domain)
	if !ok || label == "" || strings.Contains(label, ".") {
		s.refuse(w, http.StatusNotFound, "host")
		return
	}
	g, err := site.ParseLabel(s.key, label, s.now())
	switch {
	case errors.Is(err, site.ErrExpired):
		s.refuse(w, http.StatusForbidden, "expired")
		return
	case err != nil:
		s.refuse(w, http.StatusNotFound, "label")
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.refuse(w, http.StatusMethodNotAllowed, "method")
		return
	}
	// only ever inside the parent page's iframe: a top-level visit, or a client that does not say
	// what it fetches, is refused
	if d := r.Header.Get("Sec-Fetch-Dest"); d == "" || d == "document" {
		s.refuse(w, http.StatusForbidden, "top_level")
		return
	}
	if !s.take(label, g.Expires) {
		s.refuse(w, http.StatusTooManyRequests, "rate")
		return
	}
	rel, ok := site.CleanPath(r.URL.EscapedPath())
	if !ok {
		s.refuse(w, http.StatusNotFound, "path")
		return
	}
	base := "site/" + g.PreviewID.String() + "/"
	attempt, err := s.marker(r.Context(), base+"live/"+strconv.FormatUint(uint64(g.Publication), 10))
	if errors.Is(err, errMissing) {
		s.refuse(w, http.StatusNotFound, "revoked")
		return
	}
	if err != nil {
		log.Printf("preview-gateway: marker of %s: %v", g.PreviewID, err)
		s.refuse(w, http.StatusInternalServerError, "")
		return
	}
	body, size, etag, err := s.objects.Get(r.Context(), base+strconv.Itoa(attempt)+"/f/"+rel)
	if errors.Is(err, errMissing) {
		s.refuse(w, http.StatusNotFound, "missing")
		return
	}
	if err != nil {
		log.Printf("preview-gateway: object of %s: %v", g.PreviewID, err)
		s.refuse(w, http.StatusInternalServerError, "")
		return
	}
	defer body.Close()
	typ, _ := site.ContentType(rel) // CleanPath only lets allowlisted names through
	h := w.Header()
	h.Set("Cache-Control", "private, max-age=300")
	h.Set("ETag", etag)
	if etag != "" && r.Header.Get("If-None-Match") == etag {
		s.count(http.StatusNotModified, "")
		w.WriteHeader(http.StatusNotModified)
		return
	}
	h.Set("Content-Type", typ)
	h.Set("Content-Length", strconv.FormatInt(size, 10))
	s.count(http.StatusOK, "")
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodGet {
		_, _ = io.Copy(w, body)
	}
}

// marker reads which attempt a publication serves; a marker that is not a small number is missing.
func (s *server) marker(ctx context.Context, key string) (int, error) {
	body, _, _, err := s.objects.Get(ctx, key)
	if err != nil {
		return 0, err
	}
	defer body.Close()
	b, err := io.ReadAll(io.LimitReader(body, 16))
	if err != nil {
		return 0, err
	}
	n, err := strconv.Atoi(strings.TrimSpace(string(b)))
	if err != nil || n < 1 {
		return 0, errMissing
	}
	return n, nil
}

// take spends one token of the label's bucket. Buckets of expired labels are dropped as the map
// grows (ponytail: one map under one lock; shard it if a load run shows contention).
func (s *server) take(label string, expires time.Time) bool {
	now := s.now()
	s.mu.Lock()
	defer s.mu.Unlock()
	b, ok := s.buckets[label]
	if !ok {
		if len(s.buckets) >= 10000 {
			for k, v := range s.buckets {
				if !now.Before(v.expires) {
					delete(s.buckets, k)
				}
			}
		}
		b = &bucket{tokens: s.burst, at: now, expires: expires}
		s.buckets[label] = b
	}
	b.tokens = min(s.burst, b.tokens+now.Sub(b.at).Seconds()*s.rate)
	b.at = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

// writeMetrics writes the two counters in the Prometheus text format, closed label sets only.
func (s *server) writeMetrics(w io.Writer) {
	s.cmu.Lock()
	defer s.cmu.Unlock()
	fmt.Fprintln(w, "# HELP preview_gateway_requests_total Requests answered, by status.")
	fmt.Fprintln(w, "# TYPE preview_gateway_requests_total counter")
	for _, c := range metricCodes {
		fmt.Fprintf(w, "preview_gateway_requests_total{code=\"%d\"} %g\n", c, s.codes[c])
	}
	fmt.Fprintln(w, "# HELP preview_gateway_refused_total Requests refused, by reason.")
	fmt.Fprintln(w, "# TYPE preview_gateway_refused_total counter")
	reasons := append([]string(nil), refuseReasons...)
	sort.Strings(reasons)
	for _, r := range reasons {
		fmt.Fprintf(w, "preview_gateway_refused_total{reason=%q} %g\n", r, s.refused[r])
	}
}
