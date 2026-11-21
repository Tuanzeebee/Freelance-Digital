package oauthsrv

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// memStore is an in-memory ClientStore.
type memStore struct {
	mu      sync.Mutex
	clients map[string]*entity.OAuthClient
	upserts int
}

func newMemStore() *memStore { return &memStore{clients: map[string]*entity.OAuthClient{}} }

func (m *memStore) UpsertClient(_ context.Context, c *entity.OAuthClient) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cp := *c
	m.clients[c.ClientID] = &cp
	m.upserts++
	return nil
}

func (m *memStore) ClientByClientID(_ context.Context, id string) (*entity.OAuthClient, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.clients[id]
	if !ok {
		return nil, repository.ErrNotFound
	}
	cp := *c
	return &cp, nil
}

func TestValidateRedirectURI_Cases(t *testing.T) {
	ok := []string{
		"https://claude.ai/api/mcp/auth_callback",
		"https://claude.com/api/mcp/auth_callback",
		"https://chatgpt.com/connector/oauth/abc",
		"http://127.0.0.1:53111/callback",
		"http://localhost/callback",
		"http://[::1]:8080/cb",
	}
	for _, u := range ok {
		if err := ValidateRedirectURI(u); err != nil {
			t.Errorf("%s refused: %v", u, err)
		}
	}
	bad := []string{
		"myapp://cb",
		"https://*.x.com/cb",
		"https://a.com/cb#f",
		"https://u:p@a.com/cb",
		"http://example.com/cb",
		"http://10.0.0.1/cb",
		"https:///nohost",
		"",
		"https://a.com/" + strings.Repeat("x", 2000),
		"javascript:alert(1)",
	}
	for _, u := range bad {
		if err := ValidateRedirectURI(u); !errors.Is(err, ErrInvalidClientMetadata) {
			t.Errorf("%q accepted (err %v)", u, err)
		}
	}
}

func TestCleanClientName_ControlCharsAndLength(t *testing.T) {
	got, err := CleanClientName("  Claude\u0000 ‮Code\n ")
	if err != nil || got != "Claude Code" {
		t.Fatalf("got %q err %v", got, err)
	}
	if _, err := CleanClientName(strings.Repeat("a", 101)); err == nil {
		t.Fatal("101 chars accepted")
	}
	if _, err := CleanClientName(" \t "); err == nil {
		t.Fatal("blank accepted")
	}
	// NFD input comes out NFC.
	if got, _ := CleanClientName("Nguyễn"); got != "Nguyễn" {
		t.Fatalf("nfc %q", got)
	}
}

func TestClient_OpShape_PublicNativePKCEJWT(t *testing.T) {
	c := NewClient(&entity.OAuthClient{ClientID: "dcr_x", RedirectURIs: []string{"http://127.0.0.1/cb"}}, "https://provaspace.app/")
	if c.AuthMethod() != "none" || c.LoginURL("a b") != "https://provaspace.app/connect/authorize?id=a+b" {
		t.Fatalf("auth %s login %s", c.AuthMethod(), c.LoginURL("a b"))
	}
	if c.IsScopeAllowed("openid") || !c.IsScopeAllowed("drafts.create") {
		t.Fatal("scope allowlist")
	}
}

func registrar() (*Registrar, *memStore) {
	s := newMemStore()
	return &Registrar{Store: s, Salt: []byte("salt"), Now: func() time.Time { return time.Unix(1700000000, 0) }}, s
}

func validRegister() RegisterRequest {
	return RegisterRequest{ClientName: "MCP Inspector", RedirectURIs: []string{"http://localhost:6274/oauth/callback"}}
}

func TestRegister_Rules(t *testing.T) {
	cases := map[string]func(*RegisterRequest){
		"secret auth method":  func(r *RegisterRequest) { r.TokenEndpointAuthMethod = "client_secret_basic" },
		"private_key_jwt":     func(r *RegisterRequest) { r.TokenEndpointAuthMethod = "private_key_jwt" },
		"implicit grant":      func(r *RegisterRequest) { r.GrantTypes = []string{"implicit"} },
		"client credentials":  func(r *RegisterRequest) { r.GrantTypes = []string{"client_credentials"} },
		"token response type": func(r *RegisterRequest) { r.ResponseTypes = []string{"token"} },
		"custom scheme":       func(r *RegisterRequest) { r.RedirectURIs = []string{"cursor://cb"} },
		"wildcard":            func(r *RegisterRequest) { r.RedirectURIs = []string{"https://*.evil.com/cb"} },
		"fragment":            func(r *RegisterRequest) { r.RedirectURIs = []string{"https://a.com/cb#x"} },
		"userinfo":            func(r *RegisterRequest) { r.RedirectURIs = []string{"https://u@a.com/cb"} },
		"plain http":          func(r *RegisterRequest) { r.RedirectURIs = []string{"http://a.com/cb"} },
		"no redirect":         func(r *RegisterRequest) { r.RedirectURIs = nil },
		"six redirects": func(r *RegisterRequest) {
			r.RedirectURIs = []string{"https://a.com/1", "https://a.com/2", "https://a.com/3", "https://a.com/4", "https://a.com/5", "https://a.com/6"}
		},
		"control chars only": func(r *RegisterRequest) { r.ClientName = "\u0000\u0001" },
		"name too long":      func(r *RegisterRequest) { r.ClientName = strings.Repeat("n", 101) },
	}
	for name, mut := range cases {
		t.Run(name, func(t *testing.T) {
			reg, store := registrar()
			req := validRegister()
			mut(&req)
			if _, err := reg.Register(context.Background(), req, "1.2.3.4"); !errors.Is(err, ErrInvalidClientMetadata) {
				t.Fatalf("err %v, want invalid metadata", err)
			}
			if store.upserts != 0 {
				t.Fatal("stored an invalid client")
			}
		})
	}
}

func TestRegister_Valid_PublicClientNoSecretIPHashed(t *testing.T) {
	reg, store := registrar()
	req := validRegister()
	req.GrantTypes = []string{"authorization_code", "refresh_token"}
	resp, err := reg.Register(context.Background(), req, "1.2.3.4")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(resp.ClientID, "dcr_") || len(resp.ClientID) != 26 || resp.TokenEndpointAuthMethod != "none" {
		t.Fatalf("resp %+v", resp)
	}
	c := store.clients[resp.ClientID]
	if c.Kind != entity.OAuthClientDCR || len(c.RegisteredIPHash) != 32 || strings.Contains(string(c.RegisteredIPHash), "1.2.3.4") {
		t.Fatalf("stored %+v", c)
	}
}
