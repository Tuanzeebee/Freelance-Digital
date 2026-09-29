package oauth

// GitHub OAuth (ADR-005). GitHub is not OIDC: there is no id_token, so the
// identity comes from GET /user (stable numeric id) and GET /user/emails —
// only the primary, GitHub-verified address counts as the email.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	githubAuthEndpoint  = "https://github.com/login/oauth/authorize"
	githubTokenEndpoint = "https://github.com/login/oauth/access_token" // #nosec G101 -- endpoint URL, not a credential
	githubAPIBase       = "https://api.github.com"
)

// GitHubProvider implements Provider against GitHub's OAuth app endpoints.
type GitHubProvider struct {
	ClientID     string
	ClientSecret string
	RedirectURL  string
	HTTPClient   *http.Client
	// TokenEndpoint and APIBase are overridable for tests.
	TokenEndpoint string
	APIBase       string
}

// NewGitHubProvider constructs a GitHubProvider.
func NewGitHubProvider(clientID, clientSecret, redirectURL string) *GitHubProvider {
	return &GitHubProvider{
		ClientID:      clientID,
		ClientSecret:  clientSecret,
		RedirectURL:   redirectURL,
		HTTPClient:    &http.Client{Timeout: 10 * time.Second},
		TokenEndpoint: githubTokenEndpoint,
		APIBase:       githubAPIBase,
	}
}

// Configured reports whether client credentials were provided.
func (g *GitHubProvider) Configured() bool {
	return g.ClientID != "" && g.ClientSecret != ""
}

// AuthURL builds the GitHub consent URL (read:user + user:email scopes).
func (g *GitHubProvider) AuthURL(state, codeChallenge string) string {
	q := url.Values{
		"client_id":             {g.ClientID},
		"redirect_uri":          {g.RedirectURL},
		"scope":                 {"read:user user:email"},
		"state":                 {state},
		"code_challenge":        {codeChallenge},
		"code_challenge_method": {"S256"},
		"allow_signup":          {"true"},
	}
	return githubAuthEndpoint + "?" + q.Encode()
}

// Exchange redeems the code for an access token, then reads the user and
// their primary verified email.
func (g *GitHubProvider) Exchange(ctx context.Context, code, codeVerifier string) (*Identity, error) {
	form := url.Values{
		"client_id":     {g.ClientID},
		"client_secret": {g.ClientSecret},
		"code":          {code},
		"code_verifier": {codeVerifier},
		"redirect_uri":  {g.RedirectURL},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.TokenEndpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, fmt.Errorf("github.Exchange: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	var tok struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
	}
	if err := g.doJSON(req, &tok); err != nil {
		return nil, fmt.Errorf("github.Exchange: token: %w", err)
	}
	// GitHub reports a bad code as 200 + {"error": ...}.
	if tok.AccessToken == "" {
		return nil, fmt.Errorf("github.Exchange: no access_token (%s)", tok.Error)
	}

	var user struct {
		ID    int64  `json:"id"`
		Login string `json:"login"`
		Name  string `json:"name"`
	}
	if err := g.api(ctx, tok.AccessToken, "/user", &user); err != nil {
		return nil, fmt.Errorf("github.Exchange: %w", err)
	}
	if user.ID == 0 {
		return nil, errors.New("github.Exchange: user without id")
	}
	var emails []struct {
		Email    string `json:"email"`
		Primary  bool   `json:"primary"`
		Verified bool   `json:"verified"`
	}
	if err := g.api(ctx, tok.AccessToken, "/user/emails", &emails); err != nil {
		return nil, fmt.Errorf("github.Exchange: %w", err)
	}

	id := &Identity{Provider: "github", Sub: strconv.FormatInt(user.ID, 10), Name: user.Name}
	if id.Name == "" {
		id.Name = user.Login
	}
	for _, e := range emails {
		if e.Primary {
			id.Email = strings.ToLower(e.Email)
			id.EmailVerified = e.Verified
			break
		}
	}
	return id, nil
}

func (g *GitHubProvider) api(ctx context.Context, accessToken, path string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.APIBase+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Accept", "application/vnd.github+json")
	if err := g.doJSON(req, dst); err != nil {
		return fmt.Errorf("GET %s: %w", path, err)
	}
	return nil
}

func (g *GitHubProvider) doJSON(req *http.Request, dst any) error {
	resp, err := g.HTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("status %d", resp.StatusCode)
	}
	return json.Unmarshal(body, dst)
}
