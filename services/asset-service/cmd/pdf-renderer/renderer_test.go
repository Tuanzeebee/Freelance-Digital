package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/klippa-app/go-pdfium/requests"
)

// The test binary is also the child: the server runs os.Executable() "child" … in tests too.
var shared *server

func TestMain(m *testing.M) {
	if len(os.Args) > 1 && os.Args[1] == "child" {
		os.Exit(childMain(os.Args[2:], os.Stdin, os.Stdout))
	}
	dir, err := os.MkdirTemp("", "pdf-cache-")
	if err != nil {
		panic(err)
	}
	shared = newTestServer(dir, 20*time.Second)
	code := m.Run()
	_ = os.RemoveAll(dir)
	os.Exit(code)
}

func newTestServer(cacheDir string, deadline time.Duration) *server {
	exe, err := os.Executable()
	if err != nil {
		panic(err)
	}
	s := newServer(exe, cacheDir, deadline)
	if err := s.prepare(); err != nil {
		panic(err)
	}
	return s
}

type renderAnswer struct {
	Pages []struct {
		N, W, H int
		JPEG    []byte `json:"jpeg"`
	} `json:"pages"`
	PageCount int `json:"page_count"`
	Renderer  struct{ Name, Build string }
	Metrics   struct {
		CPUMs     int64 `json:"cpu_ms"`
		PeakRSSKB int64 `json:"peak_rss_kb"`
		WallMs    int64 `json:"wall_ms"`
	}
	Code string
}

func post(t *testing.T, s *server, body []byte) (int, renderAnswer) {
	t.Helper()
	rec := httptest.NewRecorder()
	s.routes().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/render?pages=5&width=1240", bytes.NewReader(body)))
	var a renderAnswer
	_ = json.Unmarshal(rec.Body.Bytes(), &a)
	return rec.Code, a
}

func TestPagesFor_Min5And20Percent(t *testing.T) {
	for count, want := range map[int]int{1: 1, 4: 1, 9: 1, 10: 2, 13: 2, 25: 5, 20000: 5} {
		if got := pagesFor(count, 5); got != want {
			t.Errorf("pagesFor(%d) = %d, want %d", count, got, want)
		}
	}
	if got := pagesFor(25, 2); got != 2 {
		t.Errorf("the request's cap is ignored: %d", got)
	}
}

// go-pdfium mounts the host's / into the guest by default (spec §9.4): the child must not.
func TestChild_HostFilesystem_NotReachable(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	pool, err := newPool(ctx, shared.cacheDir)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	inst, err := pool.GetInstance(time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	host := filepath.Join(t.TempDir(), "host.pdf")
	if err := os.WriteFile(host, okText, 0o600); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{host, "/etc/hostname", "/etc/passwd"} {
		if _, err := inst.OpenDocument(&requests.OpenDocument{FilePath: &p}); err == nil {
			t.Fatalf("the guest opened the host file %s", p)
		}
	}
	data := okText
	if _, err := inst.OpenDocument(&requests.OpenDocument{File: &data}); err != nil {
		t.Fatalf("the same pool cannot open bytes it is given: %v", err)
	}
}

func TestRender_Fixtures(t *testing.T) {
	fx := fixtures()
	for name, want := range map[string]struct {
		status, pages int
		code          string
	}{
		"ok_text": {200, 1, ""}, "many_pages": {200, 5, ""}, "huge_box": {200, 1, ""}, "js_action": {200, 1, ""},
		"encrypted": {422, 0, "PDF_ENCRYPTED"},
		"corrupt":   {422, 0, "PDF_CORRUPT"}, "truncated": {422, 0, "PDF_CORRUPT"}, "not_pdf": {422, 0, "PDF_CORRUPT"},
		"flate_bomb": {422, 0, "PDF_LIMIT"}, "many_ops": {422, 0, "PDF_LIMIT"}, "recursive": {422, 0, "PDF_LIMIT"},
		"billion_laughs": {422, 0, "PDF_LIMIT"},
		// a 20000 x 20000 image: drawn into the 1240 px box with a full core, cut at the deadline
		// on half a core (G0: 19.7 s); either way bounded in time and memory
		"image_bomb": {-1, 0, ""},
	} {
		t.Run(name, func(t *testing.T) {
			start := time.Now()
			status, a := post(t, shared, fx[name])
			if want.status == -1 {
				want.status, want.pages, want.code = status, len(a.Pages), a.Code
				if !(status == 200 && len(a.Pages) == 1) && !(status == 422 && a.Code == "PDF_LIMIT") {
					t.Fatalf("status %d, %d pages, code %q", status, len(a.Pages), a.Code)
				}
			}
			if status != want.status || len(a.Pages) != want.pages || a.Code != want.code {
				t.Fatalf("status %d, %d pages, code %q", status, len(a.Pages), a.Code)
			}
			if took := time.Since(start); took > 25*time.Second {
				t.Fatalf("took %s", took)
			}
			if status == 200 && (a.Pages[0].W > 1240 || a.Pages[0].W < 1 || !bytes.HasPrefix(a.Pages[0].JPEG, []byte{0xff, 0xd8}) ||
				a.Renderer.Name != "pdfium-wasm" || !strings.Contains(a.Renderer.Build, "go-pdfium") || a.Metrics.WallMs <= 0) {
				t.Fatalf("answer %+v %+v", a.Renderer, a.Metrics)
			}
		})
	}
}

func TestRender_Deck_20Percent(t *testing.T) {
	status, a := post(t, shared, deck())
	if status != 200 || a.PageCount != 13 || len(a.Pages) != 2 || a.Pages[1].N != 2 || a.Pages[0].W != 1240 {
		t.Fatalf("status %d, %d of %d pages", status, len(a.Pages), a.PageCount)
	}
}

func TestServer_SecondRequest_503(t *testing.T) {
	shared.busy <- struct{}{} // one document is being rendered
	defer func() { <-shared.busy }()
	if status, _ := post(t, shared, okText); status != http.StatusServiceUnavailable {
		t.Fatalf("status %d", status)
	}
}

func TestServer_BodyOver10MiB_413(t *testing.T) {
	big := append([]byte("%PDF-1.7\n"), make([]byte, maxInput)...)
	if status, _ := post(t, shared, big); status != http.StatusRequestEntityTooLarge {
		t.Fatalf("status %d", status)
	}
}

func TestServer_WrongMethodOrQuery_Refused(t *testing.T) {
	rec := httptest.NewRecorder()
	shared.routes().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/render", nil))
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET /render = %d", rec.Code)
	}
	for _, q := range []string{"pages=0", "pages=6", "pages=x", "width=99999"} {
		rec := httptest.NewRecorder()
		shared.routes().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/render?"+q, bytes.NewReader(okText)))
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s = %d", q, rec.Code)
		}
	}
}

// children of this test binary still alive
func children(t *testing.T) []string {
	t.Helper()
	exe, _ := os.Executable()
	var out []string
	procs, _ := filepath.Glob("/proc/[0-9]*/cmdline")
	for _, p := range procs {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		args := strings.Split(string(b), "\x00")
		if len(args) > 1 && args[0] == exe && args[1] == "child" {
			out = append(out, p)
		}
	}
	return out
}

func TestServer_Deadline_KillsChild_ParentAlive(t *testing.T) {
	s := newTestServer(t.TempDir(), time.Second) // its own cache: prepare wipes the directory
	start := time.Now()
	status, a := post(t, s, fixtures()["image_bomb"])
	if status != 422 || a.Code != "PDF_LIMIT" || time.Since(start) > 5*time.Second {
		t.Fatalf("status %d %q after %s", status, a.Code, time.Since(start))
	}
	if left := children(t); len(left) != 0 {
		t.Fatalf("child still running: %v", left)
	}
	s.deadline = 20 * time.Second // a normal render alone can pass 1 s under -race (CI)
	if status, _ := post(t, s, okText); status != 200 {
		t.Fatalf("parent cannot render after a kill: %d", status)
	}
}

func TestServer_20HostileInARow_StillHealthy(t *testing.T) {
	fx := fixtures()
	for i := 0; i < 20; i++ {
		name := []string{"recursive", "flate_bomb", "billion_laughs", "corrupt"}[i%4]
		if status, _ := post(t, shared, fx[name]); status != 422 {
			t.Fatalf("%d %s: %d", i, name, status)
		}
	}
	rec := httptest.NewRecorder()
	shared.routes().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/health", nil))
	if rec.Code != 200 {
		t.Fatalf("health %d", rec.Code)
	}
	if status, _ := post(t, shared, okText); status != 200 {
		t.Fatalf("render after 20 hostile files: %d", status)
	}
	if left := children(t); len(left) != 0 {
		t.Fatalf("children left: %v", left)
	}
}

func TestCache_Tampered_Refused(t *testing.T) {
	s := newTestServer(t.TempDir(), 20*time.Second)
	var files []string
	_ = filepath.WalkDir(s.cacheDir, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() && filepath.Base(p) != manifestName {
			files = append(files, p)
		}
		return nil
	})
	if len(files) == 0 {
		t.Fatal("no compiled module in the cache")
	}
	b, _ := os.ReadFile(files[0])
	b[len(b)/2] ^= 0xff
	if err := os.WriteFile(files[0], b, 0o600); err != nil {
		t.Fatal(err)
	}
	if status, _ := post(t, s, okText); status != http.StatusServiceUnavailable {
		t.Fatalf("tampered cache used: %d", status)
	}
	deadline := time.Now().Add(2 * time.Minute)
	for !s.isReady() && time.Now().Before(deadline) {
		time.Sleep(200 * time.Millisecond)
	}
	if status, _ := post(t, s, okText); status != 200 {
		t.Fatalf("not rebuilt: %d", status)
	}
}

func TestChild_EnvHasNoSecrets(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://secret")
	t.Setenv("EVIDENCE_SIGNING_KEY", "secret")
	got := childEnv("/cache/wasm")
	want := []string{"GOMEMLIMIT=150MiB", "GOGC=50", "PDF_CACHE_DIR=/cache/wasm"}
	if !slices.Equal(got, want) {
		t.Fatalf("child env %v", got)
	}
}

func TestHealth_NotReadyUntilPrepared(t *testing.T) {
	s := newServer(shared.exe, t.TempDir(), time.Second)
	rec := httptest.NewRecorder()
	s.routes().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/health", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("health before the cache: %d", rec.Code)
	}
	if status, _ := post(t, s, okText); status != http.StatusServiceUnavailable {
		t.Fatalf("render before the cache: %d", status)
	}
}
