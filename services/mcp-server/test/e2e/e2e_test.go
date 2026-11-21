//go:build e2e

// Package e2e drives the whole MCP flow against a running stack (run.sh): DCR, authorize with
// consent, token, tools, quote confirmed on the web, run, draft, refresh rotation and reuse,
// revocation. ai-service is played by publishing ai.generate.completed, like e2e_billing.py.
package e2e

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

var (
	gw      = env("E2E_GATEWAY", "http://localhost:8080")
	mailhog = env("E2E_MAILHOG", "http://localhost:8025")
	rabbit  = env("E2E_RABBIT", "http://localhost:15672")
	noRedir = &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
)

const redirectURI = "http://127.0.0.1:9999/callback"

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

type resp struct {
	Status int
	Body   map[string]any
	Header http.Header
}

func do(t *testing.T, method, u string, body any, hdr map[string]string) resp {
	t.Helper()
	var rd io.Reader
	ct := ""
	switch b := body.(type) {
	case nil:
	case url.Values:
		rd, ct = strings.NewReader(b.Encode()), "application/x-www-form-urlencoded"
	default:
		raw, _ := json.Marshal(b)
		rd, ct = bytes.NewReader(raw), "application/json"
	}
	req, _ := http.NewRequest(method, u, rd)
	if ct != "" {
		req.Header.Set("Content-Type", ct)
	}
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	r, err := noRedir.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, u, err)
	}
	defer r.Body.Close()
	raw, _ := io.ReadAll(r.Body)
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	return resp{r.StatusCode, m, r.Header}
}

func data(r resp) map[string]any { d, _ := r.Body["data"].(map[string]any); return d }

func bearer(tok string) map[string]string { return map[string]string{"Authorization": "Bearer " + tok} }

// webAccount registers a CLIENT through the API with Mailhog's OTP and returns a web access token.
func webAccount(t *testing.T) string {
	t.Helper()
	email := fmt.Sprintf("mcp-e2e-%d@example.com", time.Now().UnixNano())
	pw := "E2E-Password-2026"
	if r := do(t, "POST", gw+"/api/v1/auth/register", map[string]string{"email": email, "password": pw, "display_name": "MCP E2E"}, nil); r.Status >= 300 {
		t.Fatalf("register %d %v", r.Status, r.Body)
	}
	code := ""
	for i := 0; i < 30 && code == ""; i++ {
		r := do(t, "GET", mailhog+"/api/v2/search?kind=to&query="+url.QueryEscape(email), nil, nil)
		items, _ := r.Body["items"].([]any)
		if len(items) > 0 {
			bodyText := fmt.Sprint(items[0].(map[string]any)["Content"].(map[string]any)["Body"])
			if m := regexp.MustCompile(`:\s*(\d{6})\b`).FindStringSubmatch(bodyText); m != nil {
				code = m[1]
			}
		}
		if code == "" {
			time.Sleep(time.Second)
		}
	}
	if code == "" {
		t.Fatal("no OTP mail")
	}
	if r := do(t, "POST", gw+"/api/v1/auth/verify-email", map[string]string{"email": email, "otp": code}, nil); r.Status != 200 {
		t.Fatalf("verify %d %v", r.Status, r.Body)
	}
	login := func() (string, string) {
		r := do(t, "POST", gw+"/api/v1/auth/login", map[string]string{"email": email, "password": pw}, nil)
		tok, _ := data(r)["access_token"].(string)
		return tok, strings.Split(r.Header.Get("Set-Cookie"), ";")[0]
	}
	tok, cookie := login()
	if tok == "" {
		t.Fatal("login failed")
	}
	if r := do(t, "PUT", gw+"/api/v1/me/role", map[string]string{"role": "CLIENT"}, bearer(tok)); r.Status != 200 {
		t.Fatalf("role %d %v", r.Status, r.Body)
	}
	r := do(t, "POST", gw+"/api/v1/auth/refresh", nil, map[string]string{"Cookie": cookie})
	if nt, _ := data(r)["access_token"].(string); nt != "" {
		tok = nt
	}
	return tok
}

func pkce() (verifier, challenge string) {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	verifier = base64.RawURLEncoding.EncodeToString(b)
	sum := sha256.Sum256([]byte(verifier))
	return verifier, base64.RawURLEncoding.EncodeToString(sum[:])
}

type tokens struct{ Access, Refresh string }

func tokenCall(t *testing.T, form url.Values) (resp, tokens) {
	t.Helper()
	r := do(t, "POST", gw+"/oauth/token", form, nil)
	a, _ := r.Body["access_token"].(string)
	rf, _ := r.Body["refresh_token"].(string)
	return r, tokens{a, rf}
}

type bearerRT struct{ tok string }

func (b bearerRT) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+b.tok)
	return http.DefaultTransport.RoundTrip(r)
}

func tool(t *testing.T, s *mcp.ClientSession, name string, args map[string]any) map[string]any {
	t.Helper()
	res, err := s.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	if res.IsError {
		var txt strings.Builder
		for _, c := range res.Content {
			if tc, ok := c.(*mcp.TextContent); ok {
				txt.WriteString(tc.Text)
			}
		}
		t.Fatalf("%s tool error: %s", name, txt.String())
	}
	raw, _ := json.Marshal(res.StructuredContent)
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	return m
}

const importOut = `{"title":{"value":"Landing page cho quán cà phê","status":"found","reason":""},
"category":{"value":"programming","status":"found","reason":""},
"project_type":{"value":null,"status":"unclear","reason":""},"level":{"value":null,"status":"unclear","reason":""},
"skills":{"value":["React","Tailwind"],"status":"found","reason":""},
"description":{"value":"Quán cà phê cần landing page giới thiệu menu, giờ mở cửa và bản đồ, chạy tốt trên điện thoại.","status":"found","reason":""},
"deliverables":[{"name":"Landing page","explanation":"","expected_result":"","status":"found"}],
"target_audience":{"value":null,"status":"unclear","reason":""},
"budget_min_vnd":{"value":null,"status":"unclear","reason":""},"budget_max_vnd":{"value":null,"status":"unclear","reason":""},
"effort_days":{"value":null,"status":"unclear","reason":""},"duration_days":{"value":null,"status":"unclear","reason":""},
"nda_required":{"value":false,"status":"found","reason":""},"missing":["budget"]}`

func publishCompleted(t *testing.T, genID string) {
	t.Helper()
	payload, _ := json.Marshal(map[string]any{"generation_id": genID, "ok": true, "output": importOut, "error_code": ""})
	body := map[string]any{"properties": map[string]any{"delivery_mode": 2, "content_type": "application/json", "message_id": genID},
		"routing_key": "ai.generate.completed", "payload": string(payload), "payload_encoding": "string"}
	r := do(t, "POST", rabbit+"/api/exchanges/%2F/fdasmart.events/publish", body,
		map[string]string{"Authorization": "Basic " + base64.StdEncoding.EncodeToString([]byte("guest:guest"))})
	if r.Status != 200 || r.Body["routed"] != true {
		t.Fatalf("publish %d %v", r.Status, r.Body)
	}
}

func TestE2E_FullFlow(t *testing.T) {
	web := webAccount(t)

	// 1. Dynamic client registration.
	reg := do(t, "POST", gw+"/oauth/register", map[string]any{"client_name": "MCP E2E", "redirect_uris": []string{redirectURI},
		"token_endpoint_auth_method": "none", "grant_types": []string{"authorization_code", "refresh_token"}, "response_types": []string{"code"}}, nil)
	clientID, _ := reg.Body["client_id"].(string)
	if reg.Status != 201 || clientID == "" {
		t.Fatalf("DCR %d %v", reg.Status, reg.Body)
	}

	// 2. Authorize: redirect to the consent page, approve with the web token, follow back to the client.
	verifier, challenge := pkce()
	q := url.Values{"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {redirectURI}, "state": {"st8"},
		"scope": {"search credits ai.generate drafts.create"}, "code_challenge": {challenge}, "code_challenge_method": {"S256"},
		"resource": {gw + "/mcp"}}
	a := do(t, "GET", gw+"/oauth/authorize?"+q.Encode(), nil, nil)
	loc, _ := url.Parse(a.Header.Get("Location"))
	if a.Status != 302 || loc == nil || !strings.HasSuffix(loc.Path, "/connect/authorize") {
		t.Fatalf("authorize %d %q", a.Status, a.Header.Get("Location"))
	}
	consentID := loc.Query().Get("id")
	if r := do(t, "GET", gw+"/api/v1/oauth/consent/"+consentID, nil, bearer(web)); r.Status != 200 || data(r)["client_name"] != "MCP E2E" {
		t.Fatalf("consent view %d %v", r.Status, r.Body)
	}
	dec := do(t, "POST", gw+"/api/v1/oauth/consent/"+consentID, map[string]any{"decision": "approve",
		"scopes": []string{"search", "credits", "ai.generate", "drafts.create"}}, bearer(web))
	cb, _ := data(dec)["redirect_url"].(string)
	if dec.Status != 200 || cb == "" {
		t.Fatalf("consent %d %v", dec.Status, dec.Body)
	}
	cbURL, _ := url.Parse(cb)
	back := do(t, "GET", gw+cbURL.RequestURI(), nil, nil)
	final, _ := url.Parse(back.Header.Get("Location"))
	if back.Status != 302 || final == nil || final.Query().Get("state") != "st8" || final.Query().Get("code") == "" {
		t.Fatalf("callback %d %q", back.Status, back.Header.Get("Location"))
	}

	// 3. Token.
	tr, tk := tokenCall(t, url.Values{"grant_type": {"authorization_code"}, "code": {final.Query().Get("code")},
		"redirect_uri": {redirectURI}, "client_id": {clientID}, "code_verifier": {verifier}, "resource": {gw + "/mcp"}})
	if tr.Status != 200 || tk.Access == "" || tk.Refresh == "" {
		t.Fatalf("token %d %v", tr.Status, tr.Body)
	}
	if r := do(t, "GET", gw+"/api/v1/me", nil, bearer(tk.Access)); r.Status != 401 {
		t.Fatalf("MCP token on a web route: %d", r.Status)
	}

	// 4. MCP session and search.
	c := mcp.NewClient(&mcp.Implementation{Name: "e2e", Version: "1"}, nil)
	s, err := c.Connect(context.Background(), &mcp.StreamableClientTransport{Endpoint: gw + "/mcp",
		HTTPClient: &http.Client{Transport: bearerRT{tk.Access}, Timeout: 30 * time.Second}}, nil)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer s.Close()
	tool(t, s, "search_jobs", map[string]any{"query": "logo"})
	if bal := tool(t, s, "get_credit_balance", nil); bal == nil {
		t.Fatal("no balance")
	}

	// 5. Quote: no elicitation in this client, so it stays pending until the web confirm.
	qt := tool(t, s, "quote_ai_generation", map[string]any{"action": "job_import", "input": "Cần landing page cho quán cà phê ở Đà Lạt", "lang": "vi"})
	quoteID, _ := qt["quote_id"].(string)
	if qt["status"] != "pending" || qt["cost"] != float64(50) {
		t.Fatalf("quote %v", qt)
	}
	if res, _ := s.CallTool(context.Background(), &mcp.CallToolParams{Name: "run_ai_generation", Arguments: map[string]any{"quote_id": quoteID}}); res == nil || !res.IsError {
		t.Fatal("ran before confirmation")
	}
	if r := do(t, "POST", gw+"/api/v1/billing/ai/quotes/"+quoteID+"/confirm", nil, bearer(tk.Access)); r.Status != 401 {
		t.Fatalf("MCP token confirmed its own quote: %d", r.Status)
	}
	if r := do(t, "POST", gw+"/api/v1/billing/ai/quotes/"+quoteID+"/confirm", nil, bearer(web)); r.Status != 200 {
		t.Fatalf("web confirm %d %v", r.Status, r.Body)
	}

	// 6. Run, play ai-service, poll.
	run := tool(t, s, "run_ai_generation", map[string]any{"quote_id": quoteID})
	genID, _ := run["generation_id"].(string)
	if again := tool(t, s, "run_ai_generation", map[string]any{"quote_id": quoteID}); again["generation_id"] != genID {
		t.Fatalf("second run %v", again)
	}
	publishCompleted(t, genID)
	var g map[string]any
	for i := 0; i < 30; i++ {
		if g = tool(t, s, "get_ai_generation", map[string]any{"generation_id": genID}); g["status"] == "succeeded" {
			break
		}
		time.Sleep(time.Second)
	}
	if g["status"] != "succeeded" || g["receipt"] != nil {
		t.Fatalf("generation %v", g)
	}

	// 7. Draft, then the same generation again.
	d1 := tool(t, s, "create_job_draft", map[string]any{"generation_id": genID})
	if d1["status"] != "draft" || !strings.Contains(fmt.Sprint(d1["url"]), "tab=post-job&job=") {
		t.Fatalf("draft %v", d1)
	}
	if d2 := tool(t, s, "create_job_draft", map[string]any{"generation_id": genID}); d2["draft_id"] != d1["draft_id"] || d2["already_existed"] != true {
		t.Fatalf("second draft %v", d2)
	}

	// 8–9. Refresh rotates; replaying the old refresh token revokes the family.
	refresh := func(rt string) (resp, tokens) {
		return tokenCall(t, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {rt}, "client_id": {clientID}})
	}
	r1, tk2 := refresh(tk.Refresh)
	if r1.Status != 200 || tk2.Refresh == "" || tk2.Refresh == tk.Refresh {
		t.Fatalf("refresh %d %v", r1.Status, r1.Body)
	}
	if r, _ := refresh(tk.Refresh); r.Status != 400 || r.Body["error"] != "invalid_grant" {
		t.Fatalf("replay %d %v", r.Status, r.Body)
	}
	if r, _ := refresh(tk2.Refresh); r.Status != 400 {
		t.Fatalf("family not revoked: %d %v", r.Status, r.Body)
	}

	// 10. Connect again, then revoke the app on the web: its refresh token stops working.
	verifier, challenge = pkce()
	q.Set("code_challenge", challenge)
	a = do(t, "GET", gw+"/oauth/authorize?"+q.Encode(), nil, nil)
	loc, _ = url.Parse(a.Header.Get("Location"))
	dec = do(t, "POST", gw+"/api/v1/oauth/consent/"+loc.Query().Get("id"), map[string]any{"decision": "approve", "scopes": []string{"search"}}, bearer(web))
	cbURL, _ = url.Parse(fmt.Sprint(data(dec)["redirect_url"]))
	back = do(t, "GET", gw+cbURL.RequestURI(), nil, nil)
	final, _ = url.Parse(back.Header.Get("Location"))
	_, tk3 := tokenCall(t, url.Values{"grant_type": {"authorization_code"}, "code": {final.Query().Get("code")},
		"redirect_uri": {redirectURI}, "client_id": {clientID}, "code_verifier": {verifier}, "resource": {gw + "/mcp"}})
	if tk3.Refresh == "" {
		t.Fatal("reconnect gave no tokens")
	}
	apps := do(t, "GET", gw+"/api/v1/me/connected-apps", nil, bearer(web))
	list, _ := apps.Body["data"].([]any)
	if len(list) != 1 {
		t.Fatalf("connected apps %v", apps.Body)
	}
	grant := list[0].(map[string]any)
	if fmt.Sprint(grant["scopes"]) != "[search]" {
		t.Fatalf("grant scopes %v", grant["scopes"])
	}
	if r := do(t, "DELETE", gw+"/api/v1/me/connected-apps/"+fmt.Sprint(grant["grant_id"]), nil, bearer(web)); r.Status != 200 {
		t.Fatalf("revoke %d %v", r.Status, r.Body)
	}
	if r, _ := refresh(tk3.Refresh); r.Status != 400 {
		t.Fatalf("refresh after revoke %d %v", r.Status, r.Body)
	}
	t.Logf("quote %s generation %s draft %v", quoteID, genID, d1["draft_id"])
}
