package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"os/exec"
	"runtime/debug"
	"strconv"
	"strings"
	"sync"
	"time"
)

const maxAnswer = 16 << 20 // what a child may print (5 pages)

type metrics struct {
	CPUMs     int64 `json:"cpu_ms"`
	PeakRSSKB int64 `json:"peak_rss_kb"`
	WallMs    int64 `json:"wall_ms"`
}

// server is the parent process: one document at a time, each in a child process that exits.
type server struct {
	exe      string // this binary, run as "child"
	cacheDir string // compilation cache (tmpfs in the container)
	deadline time.Duration
	busy     chan struct{} // capacity 1
	build    string

	mu    sync.Mutex
	ready bool
	sums  map[string]string // sha256 of every cache file, taken right after the cache was built
}

func newServer(exe, cacheDir string, deadline time.Duration) *server {
	return &server{exe: exe, cacheDir: cacheDir, deadline: deadline, busy: make(chan struct{}, 1), build: buildInfo()}
}

// buildInfo names the renderer for P1_RENDER, e.g. "go-pdfium v1.21.5, wazero v1.12.0".
func buildInfo() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "unknown"
	}
	var parts []string
	for _, d := range info.Deps {
		switch d.Path {
		case "github.com/klippa-app/go-pdfium":
			parts = append([]string{"go-pdfium " + d.Version}, parts...)
		case "github.com/tetratelabs/wazero":
			parts = append(parts, "wazero "+d.Version)
		}
	}
	if len(parts) == 0 {
		return "unknown"
	}
	return strings.Join(parts, ", ")
}

// childEnv is the whole environment of a child: no secret of the parent can reach it.
func childEnv(cacheDir string) []string {
	return []string{"GOMEMLIMIT=150MiB", "GOGC=50", "PDF_CACHE_DIR=" + cacheDir}
}

func (s *server) isReady() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.ready
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		if !s.isReady() {
			http.Error(w, "cache not ready", http.StatusServiceUnavailable)
			return
		}
		_, _ = io.WriteString(w, "ok")
	})
	mux.HandleFunc("/render", s.render)
	return mux
}

func intParam(q url.Values, key string, def, lo, hi int) (int, bool) {
	v := q.Get(key)
	if v == "" {
		return def, true
	}
	n, err := strconv.Atoi(v)
	return n, err == nil && n >= lo && n <= hi
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *server) render(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "POST only", http.StatusMethodNotAllowed)
		return
	}
	pages, ok1 := intParam(r.URL.Query(), "pages", maxPages, 1, maxPages)
	width, ok2 := intParam(r.URL.Query(), "width", 1240, 100, 2480)
	if !ok1 || !ok2 {
		http.Error(w, "pages 1..5, width 100..2480", http.StatusBadRequest)
		return
	}
	select {
	case s.busy <- struct{}{}:
		defer func() { <-s.busy }()
	default:
		http.Error(w, "busy", http.StatusServiceUnavailable)
		return
	}
	if !s.isReady() {
		http.Error(w, "cache not ready", http.StatusServiceUnavailable)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxInput))
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		http.Error(w, "PDF over 10 MiB", http.StatusRequestEntityTooLarge)
		return
	}
	if err != nil {
		http.Error(w, "read error", http.StatusBadRequest)
		return
	}
	if err := s.verify(); err != nil {
		log.Printf("pdf-renderer: compilation cache refused, rebuilding: %v", err)
		go s.rebuild()
		http.Error(w, "cache rebuilding", http.StatusServiceUnavailable)
		return
	}
	out, code, m := s.runChild(r.Context(), s.deadline, body, pages, width)
	log.Printf("pdf-renderer: bytes=%d exit=%d wall_ms=%d cpu_ms=%d peak_rss_kb=%d", len(body), code, m.WallMs, m.CPUMs, m.PeakRSSKB)
	switch code {
	case exitOK:
		var a childAnswer
		if err := json.Unmarshal(out, &a); err != nil {
			http.Error(w, "child answer unreadable", http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"pages": a.Pages, "page_count": a.PageCount,
			"renderer": map[string]string{"name": "pdfium-wasm", "build": s.build}, "metrics": m})
	case exitEncrypted:
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"code": "PDF_ENCRYPTED", "metrics": m})
	case exitCorrupt:
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"code": "PDF_CORRUPT", "metrics": m})
	case exitInternal:
		http.Error(w, "renderer error", http.StatusInternalServerError)
	default: // trapped, out of memory, killed at the deadline, answer too large
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"code": "PDF_LIMIT", "metrics": m})
	}
}

// capped keeps the first max bytes and drops the rest, so a child can never block on its pipe.
type capped struct {
	buf  bytes.Buffer
	max  int
	over bool
}

func (c *capped) Write(p []byte) (int, error) {
	if c.buf.Len()+len(p) > c.max {
		c.over = true
		return len(p), nil
	}
	return c.buf.Write(p)
}

// runChild renders one document in a fresh child process, killed at the deadline.
func (s *server) runChild(ctx context.Context, deadline time.Duration, pdf []byte, pages, width int) ([]byte, int, metrics) {
	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	// #nosec G204 G702 -- s.exe is this binary (os.Executable); pages and width are integers checked by
	// the handler; the untrusted PDF only reaches the child on stdin.
	cmd := exec.CommandContext(ctx, s.exe, "child", strconv.Itoa(pages), strconv.Itoa(width))
	cmd.Env = childEnv(s.cacheDir)
	cmd.Stdin = bytes.NewReader(pdf)
	out, errOut := &capped{max: maxAnswer}, &capped{max: 4 << 10}
	cmd.Stdout, cmd.Stderr = out, errOut
	cmd.WaitDelay = time.Second
	start := time.Now()
	_ = cmd.Run()
	m := metrics{WallMs: max(time.Since(start).Milliseconds(), 1)}
	code := exitLimit
	if ps := cmd.ProcessState; ps != nil {
		m.CPUMs, m.PeakRSSKB = usage(ps)
		if ps.Exited() {
			code = ps.ExitCode()
		}
	}
	if out.over {
		code = exitLimit
	}
	if code == exitInternal && errOut.buf.Len() > 0 {
		log.Printf("pdf-renderer: child: %s", strings.TrimSpace(errOut.buf.String()))
	}
	return out.buf.Bytes(), code, m
}
