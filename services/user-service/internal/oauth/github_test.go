package oauth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// fakeGitHub serves the token endpoint and the two API calls.
func fakeGitHub(t *testing.T, emailsJSON string) *GitHubProvider {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("/token", func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("code") != "good" || r.Form.Get("code_verifier") != "v" {
			_, _ = w.Write([]byte(`{"error":"bad_verification_code"}`))
			return
		}
		_, _ = w.Write([]byte(`{"access_token":"gho_x","token_type":"bearer"}`))
	})
	mux.HandleFunc("/user", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer gho_x" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = w.Write([]byte(`{"id":42,"login":"octo","name":""}`))
	})
	mux.HandleFunc("/user/emails", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(emailsJSON))
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	g := NewGitHubProvider("id", "secret", "http://localhost/cb")
	g.TokenEndpoint = srv.URL + "/token"
	g.APIBase = srv.URL
	return g
}

func TestGitHubExchange_PrimaryVerifiedEmail_ReturnsIdentity(t *testing.T) {
	g := fakeGitHub(t, `[{"email":"alt@x.io","primary":false,"verified":true},{"email":"Octo@X.io","primary":true,"verified":true}]`)
	id, err := g.Exchange(context.Background(), "good", "v")
	if err != nil {
		t.Fatalf("exchange: %v", err)
	}
	if id.Provider != "github" || id.Sub != "42" || id.Email != "octo@x.io" || !id.EmailVerified || id.Name != "octo" {
		t.Fatalf("unexpected identity: %+v", id)
	}
}

func TestGitHubExchange_PrimaryUnverified_NotVerified(t *testing.T) {
	g := fakeGitHub(t, `[{"email":"octo@x.io","primary":true,"verified":false}]`)
	id, err := g.Exchange(context.Background(), "good", "v")
	if err != nil {
		t.Fatalf("exchange: %v", err)
	}
	if id.EmailVerified {
		t.Fatal("unverified primary email must not be marked verified")
	}
}

func TestGitHubExchange_BadCode_Errors(t *testing.T) {
	g := fakeGitHub(t, `[]`)
	if _, err := g.Exchange(context.Background(), "bad", "v"); err == nil {
		t.Fatal("bad code must fail")
	}
}

func TestGitHubAuthURL_CarriesStateAndPKCE(t *testing.T) {
	u := NewGitHubProvider("cid", "s", "http://localhost/cb").AuthURL("st", "ch")
	for _, want := range []string{"github.com/login/oauth/authorize", "client_id=cid", "state=st", "code_challenge=ch", "user%3Aemail"} {
		if !strings.Contains(u, want) {
			t.Fatalf("auth url missing %q: %s", want, u)
		}
	}
}
