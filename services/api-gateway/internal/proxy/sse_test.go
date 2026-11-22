package proxy

import (
	"bufio"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
)

// MCP Streamable HTTP answers a POST with text/event-stream and writes events while a tool
// runs (elicitation). The gateway must pass each event on as it comes, not after the end.
func TestProxy_SSEUpstream_EventsArriveBeforeStreamEnds(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(200)
		_, _ = w.Write([]byte("event: a\ndata: 1\n\n"))
		w.(http.Flusher).Flush()
		time.Sleep(800 * time.Millisecond)
		_, _ = w.Write([]byte("event: b\ndata: 2\n\n"))
	}))
	defer up.Close()

	app := fiber.New(fiber.Config{StreamRequestBody: true})
	app.Post("/mcp", streamProxy(up.URL+"/mcp"))
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go func() { _ = app.Listener(ln) }()
	defer func() { _ = app.Shutdown() }()

	start := time.Now()
	resp, err := http.Post("http://"+ln.Addr().String()+"/mcp", "application/json", strings.NewReader(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
		t.Fatalf("content type %q", ct)
	}
	line, err := bufio.NewReader(resp.Body).ReadString('\n')
	if err != nil || line != "event: a\n" {
		t.Fatalf("first line %q err %v", line, err)
	}
	if took := time.Since(start); took > 500*time.Millisecond {
		t.Fatalf("first event after %v: the proxy buffered the stream", took)
	}
}

// A plain JSON answer still passes through unchanged, with its status.
func TestProxy_StreamProxy_JSONAndStatusPassThrough(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("WWW-Authenticate", `Bearer resource_metadata="x"`)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(401)
		_, _ = w.Write([]byte(`{"error":"unauthorized","auth":"` + r.Header.Get("Authorization") + `"}`))
	}))
	defer up.Close()
	app := fiber.New()
	app.Post("/mcp", streamProxy(up.URL+"/mcp"))
	req := httptest.NewRequest("POST", "/mcp", strings.NewReader(`{}`))
	req.Header.Set("Authorization", "Bearer abc")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	b := new(strings.Builder)
	_, _ = bufio.NewReader(resp.Body).WriteTo(b)
	if resp.StatusCode != 401 || resp.Header.Get("WWW-Authenticate") == "" || !strings.Contains(b.String(), "Bearer abc") {
		t.Fatalf("%d %v %s", resp.StatusCode, resp.Header, b)
	}
}

// MCP 2026-07-28 routes on Mcp-Method, Mcp-Name and Mcp-Param-* (SEP-2575): every Mcp-* header
// passes both ways, identity headers still never do.
func TestProxy_StreamProxy_ForwardsAllMcpHeaders(t *testing.T) {
	var got http.Header
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = r.Header.Clone()
		w.Header().Set("Mcp-Future-Header", "v")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
	}))
	defer up.Close()
	app := fiber.New()
	app.Post("/mcp", streamProxy(up.URL+"/mcp"))
	req := httptest.NewRequest("POST", "/mcp", strings.NewReader(`{}`))
	req.Header.Set("Mcp-Method", "tools/call")
	req.Header.Set("Mcp-Name", "search_jobs")
	req.Header.Set("Mcp-Param-Query", "logo")
	req.Header.Set("User-Agent", "openai-mcp/1.0")
	req.Header.Set("X-User-Id", "spoofed")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	if got.Get("Mcp-Method") != "tools/call" || got.Get("Mcp-Name") != "search_jobs" || got.Get("Mcp-Param-Query") != "logo" ||
		got.Get("User-Agent") != "openai-mcp/1.0" || got.Get("X-User-Id") != "" {
		t.Fatalf("upstream headers %v", got)
	}
	if resp.Header.Get("Mcp-Future-Header") != "v" {
		t.Fatalf("response headers %v", resp.Header)
	}
}
