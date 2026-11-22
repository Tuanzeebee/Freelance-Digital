package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

const goodToken = "good-mcp-token"

type fakeChecker struct{}

func (fakeChecker) Verify(_ context.Context, raw string) (*goauth.AccessClaims, error) {
	if raw != goodToken {
		return nil, errors.New("bad token")
	}
	return &goauth.AccessClaims{AccountID: uuid.MustParse("11111111-1111-1111-1111-111111111111"),
		Scope: "search credits ai.generate drafts.create", ClientID: "dcr_t",
		RegisteredClaims: jwt.RegisteredClaims{ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour))}}, nil
}

// fakeGateway records calls and answers from a route table.
type fakeGateway struct {
	mu     sync.Mutex
	calls  []recorded
	routes map[string]func(body []byte) (int, string)
}

type recorded struct {
	Method, Path, Auth string
	Body               []byte
	Header             http.Header
}

func (g *fakeGateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	b, _ := io.ReadAll(r.Body)
	g.mu.Lock()
	g.calls = append(g.calls, recorded{r.Method, r.URL.RequestURI(), r.Header.Get("Authorization"), b, r.Header.Clone()})
	h := g.routes[r.Method+" "+r.URL.Path]
	g.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	if h == nil {
		w.WriteHeader(404)
		_, _ = w.Write([]byte(`{"success":false,"error":{"code":"NOT_FOUND","message":"no route"}}`))
		return
	}
	status, data := h(b)
	w.WriteHeader(status)
	_, _ = w.Write([]byte(data))
}

func ok(data string) func([]byte) (int, string) {
	return func([]byte) (int, string) { return 200, `{"success":true,"data":` + data + `}` }
}

type testEnv struct {
	srv  *httptest.Server
	gw   *fakeGateway
	logs *lockedBuffer
}

func newEnv(t *testing.T) *testEnv {
	t.Helper()
	gw := &fakeGateway{routes: map[string]func([]byte) (int, string){}}
	gws := httptest.NewServer(gw)
	t.Cleanup(gws.Close)
	logs := &lockedBuffer{}
	cfg := Config{GatewayURL: gws.URL, Issuer: "https://provaspace.app", ResourceURL: "https://provaspace.app/mcp",
		WebBaseURL: "https://provaspace.app", ConfirmSecret: []byte("s")}
	srv := httptest.NewServer(NewHandler(cfg, fakeChecker{}, slog.New(slog.NewJSONHandler(logs, nil))))
	t.Cleanup(srv.Close)
	return &testEnv{srv: srv, gw: gw, logs: logs}
}

// lockedBuffer: the server logs from its own goroutines, sometimes after the response is sent.
type lockedBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *lockedBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *lockedBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}

// waitFor returns the logs once they contain want, or after a second.
func (l *lockedBuffer) waitFor(want string) string {
	for range 100 {
		if s := l.String(); strings.Contains(s, want) {
			return s
		}
		time.Sleep(10 * time.Millisecond)
	}
	return l.String()
}

type bearerRT struct{ tok string }

func (b bearerRT) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+b.tok)
	return http.DefaultTransport.RoundTrip(r)
}

// session connects like a client on the session-based protocol (2025-11-25: Claude Code, Inspector).
func (e *testEnv) session(t *testing.T, opts *mcp.ClientOptions) *mcp.ClientSession {
	t.Helper()
	return e.sessionAt(t, opts, "2025-11-25")
}

// sessionAt connects with the given protocol version; 2026-07-28 is the sessionless one ChatGPT uses.
func (e *testEnv) sessionAt(t *testing.T, opts *mcp.ClientOptions, version string) *mcp.ClientSession {
	t.Helper()
	c := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, opts)
	s, err := c.Connect(context.Background(), &mcp.StreamableClientTransport{Endpoint: e.srv.URL + "/mcp",
		HTTPClient: &http.Client{Transport: bearerRT{goodToken}}}, &mcp.ClientSessionOptions{ProtocolVersion: version})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func callTool(t *testing.T, s *mcp.ClientSession, name string, args any) *mcp.CallToolResult {
	t.Helper()
	res, err := s.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	return res
}

func text(r *mcp.CallToolResult) string {
	var b strings.Builder
	for _, c := range r.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			b.WriteString(tc.Text)
		}
	}
	return b.String()
}

func TestPRM_Document_ExactFields(t *testing.T) {
	e := newEnv(t)
	for _, p := range []string{"/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"} {
		resp, err := http.Get(e.srv.URL + p)
		if err != nil {
			t.Fatal(err)
		}
		var d map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&d)
		if d["resource"] != "https://provaspace.app/mcp" || d["authorization_servers"].([]any)[0] != "https://provaspace.app" ||
			len(d["scopes_supported"].([]any)) != 4 || d["bearer_methods_supported"].([]any)[0] != "header" {
			t.Fatalf("%s: %v", p, d)
		}
	}
}

func TestMCP_NoToken_401WWWAuthenticate(t *testing.T) {
	e := newEnv(t)
	resp, err := http.Post(e.srv.URL+"/mcp", "application/json", strings.NewReader(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != 401 || !strings.Contains(resp.Header.Get("WWW-Authenticate"),
		`resource_metadata="https://provaspace.app/.well-known/oauth-protected-resource/mcp"`) {
		t.Fatalf("%d %q", resp.StatusCode, resp.Header.Get("WWW-Authenticate"))
	}
}

// Every /mcp response is logged (method, status, client) so a failing client can be diagnosed,
// never with its token.
func TestMCP_AccessLog_StatusWithoutToken(t *testing.T) {
	e := newEnv(t)
	req, _ := http.NewRequest(http.MethodPost, e.srv.URL+"/mcp", strings.NewReader(`{}`))
	req.Header.Set("Authorization", "Bearer secret-bad-token")
	req.Header.Set("User-Agent", "openai-mcp/1.0")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	logs := e.logs.waitFor(`"msg":"mcp request"`)
	if !strings.Contains(logs, `"msg":"mcp request"`) || !strings.Contains(logs, `"status":401`) ||
		!strings.Contains(logs, `"user_agent":"openai-mcp/1.0"`) {
		t.Fatalf("no access log: %s", logs)
	}
	if strings.Contains(logs, "secret-bad-token") {
		t.Fatalf("token logged: %s", logs)
	}
}

func TestMCP_WebToken_401(t *testing.T) {
	e := newEnv(t)
	req, _ := http.NewRequest("POST", e.srv.URL+"/mcp", strings.NewReader(`{}`))
	req.Header.Set("Authorization", "Bearer a-web-token")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != 401 {
		t.Fatalf("%d", resp.StatusCode)
	}
}

// ChatGPT speaks 2026-07-28 only and gives up on the stateful server's rejection: it is served
// by the stateless handler.
func TestMCP_Protocol20260728_ToolCallServed(t *testing.T) {
	e := newEnv(t)
	e.gw.routes["POST /api/v1/matching/match"] = ok(`{"freelancers":[],"retrieval_method":"bm25"}`)
	s := e.sessionAt(t, nil, "2026-07-28")
	if v := s.InitializeResult().ProtocolVersion; v != "2026-07-28" {
		t.Fatalf("negotiated %q", v)
	}
	if res := callTool(t, s, "search_freelancers", map[string]any{"query": "logo"}); res.IsError {
		t.Fatalf("tool error: %s", text(res))
	}
}

func TestSearchFreelancers_MapsToMatchingMatch(t *testing.T) {
	e := newEnv(t)
	e.gw.routes["POST /api/v1/matching/match"] = ok(`{"freelancers":[{"id":"f1","score":0.9}],"retrieval_method":"bm25"}`)
	s := e.session(t, nil)
	res := callTool(t, s, "search_freelancers", map[string]any{"query": "Cần thiết kế logo cho quán cà phê", "skills": []string{"Figma"}, "top_k": 50})
	if res.IsError {
		t.Fatalf("tool error: %s", text(res))
	}
	c := e.gw.calls[0]
	var body map[string]any
	_ = json.Unmarshal(c.Body, &body)
	if c.Auth != "Bearer "+goodToken || body["title"] != "Cần thiết kế logo cho quán cà phê" || body["top_k"].(float64) != 20 ||
		body["required_skills"].([]any)[0] != "Figma" {
		t.Fatalf("call %+v body %v", c, body)
	}
	if res.StructuredContent.(map[string]any)["retrieval_method"] != "bm25" {
		t.Fatalf("structured %v", res.StructuredContent)
	}
}

func TestSearchJobs_UseMySkills_ReadsProfileThenFilters(t *testing.T) {
	e := newEnv(t)
	e.gw.routes["GET /api/v1/profiles/me"] = ok(`{"skills":[{"name":"Go"},{"name":"React"}]}`)
	e.gw.routes["GET /api/v1/jobs"] = ok(`{"items":[],"next_cursor":""}`)
	s := e.session(t, nil)
	res := callTool(t, s, "search_jobs", map[string]any{"query": "web", "use_my_skills": true})
	if res.IsError {
		t.Fatal(text(res))
	}
	if len(e.gw.calls) != 2 || e.gw.calls[1].Path != "/api/v1/jobs?q=web&skills=Go%2CReact" {
		t.Fatalf("calls %+v", e.gw.calls)
	}
}

func TestTools_GatewayError402_ReadableToolError(t *testing.T) {
	e := newEnv(t)
	e.gw.routes["GET /api/v1/billing/me"] = func([]byte) (int, string) {
		return 402, `{"success":false,"error":{"code":"INSUFFICIENT_CREDITS","message":"need 50, have 10"}}`
	}
	res := callTool(t, e.session(t, nil), "get_credit_balance", map[string]any{})
	if !res.IsError || !strings.Contains(text(res), "Không đủ Credit") || !strings.Contains(text(res), "need 50, have 10") {
		t.Fatalf("%v %s", res.IsError, text(res))
	}
}

func TestTools_ListResponse_WrappedInItems(t *testing.T) {
	e := newEnv(t)
	e.gw.routes["GET /api/v1/billing/credits/transactions"] = ok(`[{"kind":"hold","amount":-50}]`)
	res := callTool(t, e.session(t, nil), "list_credit_transactions", map[string]any{})
	if res.IsError || res.StructuredContent.(map[string]any)["items"] == nil {
		t.Fatalf("%v %s", res.StructuredContent, text(res))
	}
}

func TestTools_UnknownArgumentField_Rejected(t *testing.T) {
	e := newEnv(t)
	e.gw.routes["GET /api/v1/jobs/j1"] = ok(`{"id":"j1"}`)
	s := e.session(t, nil)
	res, err := s.CallTool(context.Background(), &mcp.CallToolParams{Name: "get_job",
		Arguments: map[string]any{"job_id": "j1", "confirmed": true}})
	if err == nil && !res.IsError {
		t.Fatal("unknown argument accepted")
	}
	if len(e.gw.calls) != 0 {
		t.Fatal("gateway called with an invalid argument")
	}
}

func TestLogs_NoTokenOrInput(t *testing.T) {
	e := newEnv(t)
	e.gw.routes["POST /api/v1/matching/match"] = ok(`{"freelancers":[]}`)
	callTool(t, e.session(t, nil), "search_freelancers", map[string]any{"query": "secret-brief-content"})
	logs := e.logs.String()
	if !strings.Contains(logs, `"tool":"search_freelancers"`) {
		t.Fatalf("no tool log: %s", logs)
	}
	if strings.Contains(logs, goodToken) || strings.Contains(logs, "secret-brief-content") {
		t.Fatalf("token or input logged: %s", logs)
	}
}
